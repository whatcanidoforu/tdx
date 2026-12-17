/**
 * 深挖 5 分钟历史数据 —— 支持断点续传
 *
 * 断点续传设计：
 *   1. 进度文件 records/progress.json 记录每只标的的状态
 *      - done: 已完成（含新增条数、最终范围）
 *      - failed: 失败（含原因，下次重试）
 *   2. 启动时自动读取，跳过 done 的标的
 *   3. 每完成一只立即写盘（不是批量写），断网不丢进度
 *   4. 写文件是原子的（tmp → 校验 → rename），断电也不会损坏
 *   5. --retry-failed 只重试失败的
 *
 * 用法：
 *   node tools/deepen-5min-resume.mjs --all-sh --all-sz --all-bj --backup
 *   node tools/deepen-5min-resume.mjs --all-sh --resume          # 继续上次的
 *   node tools/deepen-5min-resume.mjs --all-sh --retry-failed    # 只重试失败
 *   node tools/deepen-5min-resume.mjs --all-sh --status          # 只看进度
 */

import fs from 'node:fs';
import path from 'node:path';
import { BarsClient, PERIOD } from '../market-bars.js';
import { splitKindArgs, makeAccept } from './kinds-filter.mjs';

const TDX = 'D:\\MyTools\\new_tdx';
const RECORD_BYTES = 32;
const PAGE_SIZE = 800;
const MAX_PAGES = 40;
const PROGRESS_DIR = 'records';
const PROGRESS_FILE = path.join(PROGRESS_DIR, 'progress.json');
/** 每处理多少只保存一次进度（1 = 每只都存，最安全） */
const SAVE_EVERY = 1;
/** 网络失败重试次数 */
const MAX_RETRY = 3;
/** 网络重试等待基数（毫秒），实际按 基数 × 次数 递增 */
const RETRY_DELAY = 2000;
/** 断网时的最长等待（毫秒）——断网可能持续很久，等到超时就放弃本轮 */
const OFFLINE_WAIT_MAX = 120000;
/** 断网检测：连续多少只失败判定为断网 */
const OFFLINE_THRESHOLD = 5;

/* ---------------------------------------------------------- 参数 */

function parseArgs(argv) {
  const o = {
    dryRun: false, backup: false, list: null, symbols: null,
    markets: [], limit: null, onlyIfShorter: true,
    resume: false, retryFailed: false, status: false,
    backupDirName: null,
  };
  for (const arg of argv) {
    if (arg === '--dry-run') o.dryRun = true;
    else if (arg === '--backup') o.backup = true;
    else if (arg.startsWith('--list=')) o.list = arg.slice(7);
    else if (arg.startsWith('--symbols=')) o.symbols = arg.slice(10).split(',');
    else if (arg === '--all-sh') o.markets.push('sh');
    else if (arg === '--all-sz') o.markets.push('sz');
    else if (arg === '--all-bj') o.markets.push('bj');
    else if (arg.startsWith('--limit=')) o.limit = Number(arg.slice(8));
    else if (arg === '--force') o.onlyIfShorter = false;
    else if (arg === '--resume') o.resume = true;
    else if (arg === '--retry-failed') { o.retryFailed = true; o.resume = true; }
    else if (arg === '--status') o.status = true;
    else if (arg.startsWith('--backup-dir=')) o.backupDirName = arg.slice(13);
  }
  return o;
}

/* ---------------------------------------------------------- 日期 */

const pad2 = (n) => String(n).padStart(2, '0');

function decodeZipDate(zip) {
  const year = (zip >> 11) + 2004;
  const month = Math.trunc((zip % 2048) / 100);
  const day = (zip % 2048) % 100;
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}${pad2(month)}${pad2(day)}`;
}

function encodeZipDate(dateStr) {
  return ((Number(dateStr.slice(0, 4)) - 2004) << 11)
    | (Number(dateStr.slice(4, 6)) * 100 + Number(dateStr.slice(6, 8)));
}

/**
 * 把错误信息归类成 ASCII 代码（进度文件里不用中文，避免编码问题）。
 *
 * 分类要点：
 *   'rejected'   主站明确拒绝该代码（错误码 0x0）→ 退市/停牌，重试无意义
 *   'network'    真正的网络问题 → 应等待重连
 *   'no-server-data'  服务端返回空但不是拒绝
 *
 * @param {string} msg
 * @returns {string}
 */
function errorCode(msg) {
  const s = String(msg ?? '');
  // 【关键】主站拒绝：K线请求被拒绝，错误码 0x0
  //   这类代码是退市/长期停牌的，主站永久拒绝，重试毫无意义
  if (/K线请求被拒绝|BARS_REJECTED/i.test(s)) {
    return /0x0\b|0x00\b/.test(s) ? 'rejected' : 'server-rejected';
  }
  if (/网络中断|无法连接主站|network|ECONN|timeout|socket/i.test(s)) return 'network';
  if (/主站无数据/.test(s)) return 'no-server-data';
  if (/order-error/.test(s)) return 'order-error';
  if (/bad-price/.test(s)) return 'bad-price';
  if (/no-records/.test(s)) return 'no-records';
  if (/校验失败/.test(s)) return 'validation-failed';
  if (/写入校验失败|写入后校验失败/.test(s)) return 'write-verify-failed';
  if (/ENOENT|no such file/i.test(s)) return 'file-not-found';
  return 'other';
}

/**
 * 该错误是否算作「网络中断」候选。
 *
 * 只有真正可能导致断网的错误才计入连续失败计数；
 * 主站拒绝（退市股）不算，否则 8 只退市股连在一起会误判成断网。
 *
 * @param {string} msg
 * @returns {boolean}
 */
function isNetworkError(msg) {
  const code = errorCode(msg);
  return code === 'network' || code === 'no-server-data';
}

/**
 * 该错误是否值得重试。
 *
 * · 主站拒绝（rejected）→ 不重试（永久失败）
 * · 校验失败         → 不重试（数据本身有问题）
 * · 网络问题         → 重试
 *
 * @param {string} msg
 * @returns {boolean}
 */
function isRetryable(msg) {
  const code = errorCode(msg);
  if (code === 'rejected' || code === 'server-rejected') return false;
  if (code === 'validation-failed' || code === 'write-verify-failed') return false;
  return true;
}

/* ---------------------------------------------------------- 进度管理 */

function loadProgress() {
  try {
    const txt = fs.readFileSync(PROGRESS_FILE, 'utf8');
    return JSON.parse(txt);
  } catch {
    return { version: 1, startedAt: new Date().toISOString(), items: {} };
  }
}

function saveProgress(progress) {
  fs.mkdirSync(PROGRESS_DIR, { recursive: true });
  progress.updatedAt = new Date().toISOString();
  // 原子写入：先写 tmp 再 rename，避免写到一半断电损坏
  const tmp = `${PROGRESS_FILE}.tmp`;
  // 全部非 ASCII 字符转义成 \uXXXX：保证文件在任何编码环境下都能正确解析
  const json = JSON.stringify(progress, null, 1).replace(
    /[\u007f-\uffff]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  fs.writeFileSync(tmp, json, 'ascii');
  fs.renameSync(tmp, PROGRESS_FILE);
}

/* ---------------------------------------------------------- 读写 lc5 */

function readLc5Records(file) {
  const buf = fs.readFileSync(file);
  const count = Math.floor(buf.length / RECORD_BYTES);
  const records = [];
  for (let i = 0; i < count; i += 1) {
    const off = i * RECORD_BYTES;
    const date = decodeZipDate(buf.readUInt16LE(off));
    if (date === null) continue;
    const minutes = buf.readUInt16LE(off + 2);
    records.push({
      date, time: `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`, minutes,
      open: buf.readFloatLE(off + 4), high: buf.readFloatLE(off + 8),
      low: buf.readFloatLE(off + 12), close: buf.readFloatLE(off + 16),
      amount: buf.readFloatLE(off + 20), volume: buf.readUInt32LE(off + 24),
    });
  }
  return { records };
}

function encodeLc5Records(records) {
  const buf = Buffer.alloc(records.length * RECORD_BYTES);
  records.forEach((rec, i) => {
    const off = i * RECORD_BYTES;
    buf.writeUInt16LE(encodeZipDate(rec.date), off);
    buf.writeUInt16LE(rec.minutes, off + 2);
    buf.writeFloatLE(rec.open, off + 4);
    buf.writeFloatLE(rec.high, off + 8);
    buf.writeFloatLE(rec.low, off + 12);
    buf.writeFloatLE(rec.close, off + 16);
    buf.writeFloatLE(rec.amount, off + 20);
    buf.writeUInt32LE(rec.volume >>> 0, off + 24);
  });
  return buf;
}

function fromServerBar(bar) {
  const [h, m] = bar.time.split(':').map(Number);
  return {
    date: bar.date, time: bar.time, minutes: h * 60 + m,
    open: bar.open, high: bar.high, low: bar.low, close: bar.close,
    amount: bar.amount ?? 0, volume: Math.round(bar.volume ?? 0),
  };
}

function mergeRecords(local, server) {
  const map = new Map();
  for (const rec of local) map.set(`${rec.date}${rec.time}`, rec);
  let added = 0;
  for (const rec of server) {
    const key = `${rec.date}${rec.time}`;
    if (!map.has(key)) added += 1;
    map.set(key, rec);
  }
  const merged = [...map.values()].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.minutes - b.minutes;
  });
  return { merged, added };
}

/**
 * 校验记录合理性。
 *
 * 注意：只检查「明显损坏」，不检查 OHLC 严格关系。
 * 原因：主站对某些品种（国债逆回购 519xxx、货币基金等）返回的数据
 *       本身就存在 C 略小于 L 或 H 略小于 O 的情况，这是数据源特性，
 *       不是我们要修复的问题。严格校验会把这类标的全部拒掉。
 *
 * @param {object[]} records
 * @returns {string[]}
 */
function validateRecords(records) {
  const issues = [];
  if (records.length === 0) return ['no-records'];
  // 1) 排序
  let orderErr = 0;
  for (let i = 1; i < records.length; i += 1) {
    const a = records[i - 1]; const b = records[i];
    if (b.date * 10000 + b.minutes <= a.date * 10000 + a.minutes) orderErr += 1;
  }
  if (orderErr > 0) issues.push(`order-error:${orderErr}`);
  // 2) 只查「不可能」的值：非正数、NaN、无穷
  let bad = 0;
  for (const r of records) {
    for (const k of ['open', 'high', 'low', 'close']) {
      const v = r[k];
      if (!Number.isFinite(v) || v <= 0) { bad += 1; break; }
    }
  }
  if (bad > 0) issues.push(`bad-price:${bad}`);
  return issues;
}

/* ---------------------------------------------------------- 主站 */

/**
 * 检查并恢复连接。
 *
 * 断网后 socket 会变成 destroyed，此时必须重建连接。
 * BarsClient.destroy() 会清空 connection，重新 connect() 即可。
 *
 * @param {BarsClient} client
 * @returns {Promise<boolean>} 是否可用
 */
async function ensureConnected(client) {
  const conn = client.connection;
  const socket = conn?.socket;
  const alive = socket && !socket.destroyed && socket.readyState === 'open';
  if (alive) return true;
  // 连接已断，重建
  client.destroy();
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await client.connect();
      return true;
    } catch (error) {
      if (attempt === 5) return false;
      // 等待后重试：断网恢复需要一些时间
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  return false;
}

/**
 * 拉取一只股票的全部 5 分钟历史。
 *
 * 错误处理（关键）：
 *   · 连接类错误 → 抛「网络错误」，外层会重试整只股票
 *   · 【主站拒绝】（错误码 0x0）→ 抛「主站拒绝」，外层标记永久失败、不重试
 *   · 其它错误（如标的不支持深翻）→ 当作到此为止，break
 *
 * 改动前的问题：主站拒绝被 break 静默吞掉 → bars 为空 →
 *   外层报「主站无数据（可能网络中断）」→ 误判断网，白等 2 分钟。
 */
async function fetchAll5min(client, market, code) {
  const marketId = market === 'sh' ? 1 : market === 'sz' ? 0 : 2;
  const all = [];
  let earliest = '99999999';
  for (let page = 0; page < MAX_PAGES; page += 1) {
    // 每页前确保连接可用（断网后可自动重连）
    const connected = await ensureConnected(client);
    if (!connected) {
      throw new Error('无法连接主站（网络中断）');
    }
    let bars;
    try {
      bars = await client.fetchBars(marketId, code, {
        category: PERIOD.MIN5, start: page * PAGE_SIZE, count: PAGE_SIZE,
      });
    } catch (error) {
      const msg = String(error.message ?? '');
      // 连接类错误向上抛，让外层重试整只股票
      if (/timeout|ECONN|socket|closed|reset|EPIPE|ALL_HOSTS/i.test(msg)) {
        client.destroy();
        throw new Error(`网络错误：${msg}`);
      }
      // 主站明确拒绝：这是退市/停牌代码，永久失败
      if (/K线请求被拒绝|BARS_REJECTED/i.test(msg)) {
        throw new Error(`主站拒绝：${msg}`);
      }
      break;   // 其它错误当作到此为止
    }
    if (!bars || bars.length === 0) break;
    all.push(...bars);
    const ds = bars.map((b) => b.date).sort();
    if (ds[0] < earliest) earliest = ds[0];
    if (bars.length < PAGE_SIZE) break;
  }
  return { bars: all, earliest };
}

/* ---------------------------------------------------------- 收集目标 */

function collectTargets(opt, accept) {
  let targets = [];
  if (opt.symbols) {
    targets = opt.symbols.map((s) => ({ market: s.slice(0, 2), code: s.slice(2) }));
  } else if (opt.list) {
    const text = fs.readFileSync(opt.list, 'utf8').replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/).filter(Boolean).slice(1);
    targets = lines.map((line) => {
      const c = line.split(',');
      return { market: c[0], code: c[1] };
    }).filter((t) => /^(sh|sz|bj)$/.test(t.market) && /^\d{6}$/.test(t.code));
  } else if (opt.markets.length > 0) {
    for (const mk of opt.markets) {
      const dir = path.join(TDX, 'vipdoc', mk, 'fzline');
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.lc5')) continue;
        const code = f.slice(2, 8);
        if (!/^\d{6}$/.test(code)) continue;
        // 品种过滤：与其它数据工具保持一致（指数主站接口不兼容，见 kinds-filter）
        if (!accept(mk, code)) continue;
        targets.push({ market: mk, code });
      }
    }
  }
  // 去重
  const seen = new Set();
  return targets.filter((t) => {
    const k = `${t.market}${t.code}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ---------------------------------------------------------- 主流程 */

async function main() {
  const { rest: kindRest, modes: kindModes } = splitKindArgs(process.argv.slice(2));
  const opt = parseArgs(kindRest);
  const accept = makeAccept(kindModes);
  const progress = loadProgress();

  // 状态查看
  if (opt.status) {
    const items = Object.values(progress.items);
    const done = items.filter((x) => x.status === 'done').length;
    const failed = items.filter((x) => x.status === 'failed').length;
    console.log('='.repeat(70));
    console.log('进度状态');
    console.log('='.repeat(70));
    console.log(`进度文件：${PROGRESS_FILE}`);
    console.log(`开始时间：${progress.startedAt ?? '(无)'}`);
    console.log(`更新时间：${progress.updatedAt ?? '(无)'}`);
    console.log('');
    console.log(`已完成：${done}`);
    console.log(`已失败：${failed}`);
    console.log(`总记录：${items.length}`);
    if (failed > 0) {
      console.log('');
      console.log('失败清单（前 20）：');
      for (const [k, v] of Object.entries(progress.items)) {
        if (v.status === 'failed' && failed > 0) {
          console.log(`  ${k}: ${v.reason}`);
          if (--failed <= 0) break;
        }
      }
    }
    return;
  }

  console.log('='.repeat(70));
  console.log('深挖 5 分钟历史数据（断点续传版）');
  console.log('='.repeat(70));
  console.log(`模式：${opt.dryRun ? '演练（不写入）' : '实际写入'}`);
  console.log(`备份：${opt.backup ? '开启' : '关闭'}`);
  if (opt.resume) console.log(`断点续传：开启（跳过已完成）`);
  if (opt.retryFailed) console.log(`只重试失败项`);
  console.log('');

  let targets = collectTargets(opt, accept);
  if (targets.length === 0) {
    console.error('没有目标标的');
    process.exit(1);
  }

  // 断点续传：过滤掉已完成的
  const before = targets.length;
  if (opt.resume) {
    const totalItems = Object.keys(progress.items).length;
    if (totalItems === 0 && !opt.retryFailed) {
      console.log('⚠️ 没有找到已有进度，将全量处理');
    } else {
      targets = targets.filter((t) => {
        const k = `${t.market}${t.code}`;
        const item = progress.items[k];
        if (!item) return true;
        if (opt.retryFailed) return item.status === 'failed';
        return item.status !== 'done';
      });
      console.log(`断点续传：${before} → ${targets.length}（跳过 ${before - targets.length} 只已完成）`);
    }
  }

  if (opt.limit) targets = targets.slice(0, opt.limit);
  console.log(`本次处理：${targets.length} 只\n`);

  if (targets.length === 0) {
    console.log('没有需要处理的标的（全部已完成）');
    return;
  }

  // 备份目录
  let backupDir = null;
  if (opt.backup && !opt.dryRun) {
    backupDir = path.join('backups',
      opt.backupDirName || `lc5-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`);
    fs.mkdirSync(backupDir, { recursive: true });
    console.log(`备份目录：${backupDir}\n`);
  }

  const client = new BarsClient();
  await client.connect();

  // Ctrl+C / 关闭窗口时保存进度
  let interrupted = false;
  const onInterrupt = () => {
    if (interrupted) return;
    interrupted = true;
    try { saveProgress(progress); } catch { /* 尽力而为 */ }
    try { client.destroy(); } catch { /* 忽略 */ }
    console.log('\n\n已中断，进度已保存。下次运行加 --resume 继续。');
    process.exit(130);
  };
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onInterrupt);

  const stats = { ok: 0, skip: 0, fail: 0, added: 0, rejected: 0 };
  let lastSave = 0;
  let consecutiveFail = 0;

  for (let i = 0; i < targets.length; i += 1) {
    const { market, code } = targets[i];
    const symbol = `${market}${code}`;
    const file = path.join(TDX, 'vipdoc', market, 'fzline', `${symbol}.lc5`);
    const prog = `[${i + 1}/${targets.length}]`;

    if (!fs.existsSync(file)) {
      progress.items[symbol] = { status: 'failed', reason: 'file-not-found' };
      stats.fail += 1;
      continue;
    }

    let attempt = 0;
    let success = false;
    let lastError = null;

    while (attempt < MAX_RETRY && !success) {
      attempt += 1;
      try {
        const { records: local } = readLc5Records(file);
        const localFirst = local.length ? local[0].date : null;

        const { bars, earliest } = await fetchAll5min(client, market, code);

        // 网络中断的典型表现：返回空
        if (bars.length === 0) {
          throw new Error('主站无数据（可能网络中断）');
        }

        if (opt.onlyIfShorter && localFirst && earliest >= localFirst) {
          progress.items[symbol] = {
            status: 'done', added: 0, first: localFirst,
            last: local.length ? local[local.length - 1].date : null,
            note: 'server-not-earlier', at: new Date().toISOString(),
          };
          stats.skip += 1;
          success = true;
          break;
        }

        const serverRecords = bars.map(fromServerBar);
        const { merged, added } = mergeRecords(local, serverRecords);
        const issues = validateRecords(merged);
        if (issues.length > 0) throw new Error(`校验失败：${issues[0]}`);

        const newFirst = merged[0].date;
        const newLast = merged[merged.length - 1].date;
        const newBuf = encodeLc5Records(merged);

        if (opt.dryRun) {
          console.log(`${prog} ${symbol} ○ ${localFirst ?? '(空)'} → ${newFirst}  +${added}`);
          stats.ok += 1;
          stats.added += added;
          success = true;
          break;
        }

        // 备份
        if (backupDir) {
          const sub = path.join(backupDir, market);
          fs.mkdirSync(sub, { recursive: true });
          const bak = path.join(sub, `${symbol}.lc5`);
          if (!fs.existsSync(bak)) fs.copyFileSync(file, bak);
        }

        // 原子写入
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, newBuf);
        const verify = readLc5Records(tmp);
        if (verify.records.length !== merged.length) {
          fs.unlinkSync(tmp);
          throw new Error(`写入校验失败：${verify.records.length} != ${merged.length}`);
        }
        const vIssues = validateRecords(verify.records);
        if (vIssues.length > 0) {
          fs.unlinkSync(tmp);
          throw new Error(`写入后校验失败：${vIssues[0]}`);
        }
        fs.renameSync(tmp, file);

        progress.items[symbol] = {
          status: 'done', added, total: merged.length,
          first: newFirst, last: newLast, bytes: newBuf.length,
          at: new Date().toISOString(),
        };
        stats.ok += 1;
        stats.added += added;
        console.log(`${prog} ${symbol} ✔ ${localFirst ?? '(空)'} → ${newFirst}  +${added} 总${merged.length}`);
        success = true;
      } catch (error) {
        lastError = error.message;
        // 不可重试的错误（主站拒绝 / 校验失败）：立刻放弃，不浪费重试次数
        if (!isRetryable(lastError)) break;
        if (attempt < MAX_RETRY) {
          await new Promise((r) => setTimeout(r, RETRY_DELAY * attempt));
        }
      }
    }

    if (!success) {
      const reason = errorCode(lastError);
      // 主站拒绝 = 退市/停牌，标记为永久失败（重新跑也不会变）
      const permanent = reason === 'rejected' || reason === 'server-rejected';
      progress.items[symbol] = {
        status: permanent ? 'rejected' : 'failed',
        reason,
        detail: lastError,
        at: new Date().toISOString(),
      };
      // 永久拒绝单独计数，不算「失败」（避免每次跑都报失败）
      if (permanent) {
        stats.rejected = (stats.rejected ?? 0) + 1;
        if (stats.rejected <= 10) {
          console.log(`${prog} ${symbol} ⊘ 主站拒绝（退市/停牌，跳过）`);
        }
      } else {
        stats.fail += 1;
        if (stats.fail <= 10) console.log(`${prog} ${symbol} ✘ ${lastError}`);
      }

      // 【关键】只有真正的网络错误才累加「连续失败」，用于判断断网
      //   主站拒绝（退市股）不计入，否则连续 8 只退市股会误判成断网
      if (isNetworkError(lastError)) {
        consecutiveFail += 1;
      } else {
        consecutiveFail = 0;
      }

      // 连续网络失败说明大概率断网了：暂停并等待网络恢复
      if (consecutiveFail >= OFFLINE_THRESHOLD) {
        saveProgress(progress);
        console.log('');
        console.log('='.repeat(70));
        console.log(`⚠️ 连续 ${consecutiveFail} 只失败，判断为网络中断`);
        console.log('进度已保存。正在等待网络恢复（最多 2 分钟）…');
        console.log('='.repeat(70));
        const start = Date.now();
        let recovered = false;
        while (Date.now() - start < OFFLINE_WAIT_MAX) {
          await new Promise((r) => setTimeout(r, 5000));
          if (await ensureConnected(client)) {
            recovered = true;
            break;
          }
        }
        if (recovered) {
          console.log('✔ 网络已恢复，继续下载\n');
          consecutiveFail = 0;
        } else {
          console.log('');
          console.log('✘ 网络仍未恢复，本轮中止。');
          console.log('进度已保存，网络恢复后运行：');
          console.log('  node tools/deepen-5min-resume.mjs --all-sh --all-sz --all-bj --resume');
          client.destroy();
          saveProgress(progress);
          process.exit(2);
        }
      }
    } else {
      consecutiveFail = 0;
    }

    // 定期保存进度（每只都存，断网不丢）
    if ((i + 1 - lastSave) >= SAVE_EVERY) {
      saveProgress(progress);
      lastSave = i + 1;
    }

    await new Promise((r) => setTimeout(r, 10));
  }

  saveProgress(progress);
  client.destroy();

  console.log('');
  console.log('='.repeat(70));
  const rejectedCount = stats.rejected ?? 0;
  let summary = `完成：新增 ${stats.ok}，跳过 ${stats.skip}，失败 ${stats.fail}`;
  if (rejectedCount > 0) summary += `，主站拒绝 ${rejectedCount}`;
  console.log(summary);
  console.log(`新增记录：${stats.added.toLocaleString()} 条`);
  console.log(`进度已保存：${PROGRESS_FILE}`);
  if (rejectedCount > 0) {
    console.log('');
    console.log(`ℹ️ ${rejectedCount} 只被主站拒绝（退市/长期停牌），不是网络问题。`);
    console.log('   这些代码主站永久拒绝，重试也不会成功，已自动跳过。');
  }
  if (stats.fail > 0) {
    console.log('');
    console.log('有失败项，可以稍后重试：');
    console.log('  node tools/deepen-5min-resume.mjs --all-sh --all-sz --all-bj --retry-failed');
  }
  console.log('='.repeat(70));
}

main().catch((error) => {
  console.error(`\n执行中断：${error.message}`);
  console.error('进度已保存，重新运行加 --resume 参数即可继续');
  process.exit(1);
});
