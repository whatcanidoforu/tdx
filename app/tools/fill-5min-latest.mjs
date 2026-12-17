#!/usr/bin/env node
/**
 * 补全 5 分钟数据（向后补最新交易日）
 *
 * ============================================================
 * 与「深挖」的区别
 * ============================================================
 *   深挖（deepen-5min-resume.mjs）：向前补历史，把起始日推早到 25 个月前
 *   补全（fill-5min-latest.mjs，本脚本）：向后补最新，把结束日推到今天
 *
 * ============================================================
 * 为什么需要它
 * ============================================================
 * 通达信盘中不写 5 分钟数据到磁盘，收盘后也不一定立刻写。
 * 实测（2026-11-30）：
 *   日线     → 已到 2026-11-30
 *   5 分钟   → 只到 2026-11-27（缺 11-28、11-29 周末，实际缺 11-30 一天）
 * 如果不补，盘中扫描会拿不到当天的 5 分钟 K 线，信号会缺失。
 *
 * ============================================================
 * 工作方式
 * ============================================================
 * 1. 遍历本地 .lc5，读出每只股票的「最后日期」
 * 2. 只对「最后日期 < 目标日期」的股票联网拉取
 * 3. 拉最新 N 根（默认 800 根 ≈ 16 个交易日），合并后追加
 * 4. 原子写入（先写临时文件、校验、再改名）
 *
 * 特点：
 *   · 只补需要补的，已是最新的直接跳过（不联网）
 *   · 断点续传：进度存 records/fill-latest-progress.json
 *   · 主站拒绝（退市/停牌）自动跳过，不当成失败
 *   · 断网自动重连，连续失败才中止
 *
 * ============================================================
 * 用法
 * ============================================================
 *   node tools/fill-5min-latest.mjs                 补全部（沪深北）
 *   node tools/fill-5min-latest.mjs --date=20261130 指定目标日期
 *   node tools/fill-5min-latest.mjs --dry-run       只看会补哪些，不写盘
 *   node tools/fill-5min-latest.mjs --status        查看当前缺口
 *   node tools/fill-5min-latest.mjs --market=sh     只补沪市
 *   node tools/fill-5min-latest.mjs --codes=600000,000001  只补指定代码
 *
 * @module dsh-tdx/app/tools/fill-5min-latest
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitKindArgs, makeAccept, describeKinds } from './kinds-filter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');

/* ---------------------------------------------------------- 常量 */

const DEFAULT_TDX_HOME = 'D:\\MyTools\\new_tdx';
const RECORD_BYTES = 32;
/** 拉取根数：800 根 ≈ 16 个交易日，足够补一周缺口 */
const FETCH_COUNT = 800;
/** 每只最多重试次数 */
const MAX_RETRY = 3;
/** 连续多少只网络失败判定为断网 */
const OFFLINE_THRESHOLD = 5;
/** 断网最长等待（毫秒） */
const OFFLINE_WAIT_MAX = 120000;
/** 进度文件 */
const PROGRESS_FILE = path.join(APP_DIR, 'records', 'fill-latest-progress.json');

const MARKETS = [
  { key: 'sh', id: 1, label: '沪市', re: /^(60|68)/ },
  { key: 'sz', id: 0, label: '深市', re: /^(00|30)/ },
  { key: 'bj', id: 2, label: '北交所', re: /^(92|83|87|88)/ },
];

/* ---------------------------------------------------------- 参数 */

function parseArgs(argv) {
  const opt = {
    tdxHome: DEFAULT_TDX_HOME,
    markets: MARKETS.map((m) => m.key),
    targetDate: null,
    dryRun: false,
    status: false,
    codes: null,
    fetchCount: FETCH_COUNT,
    quiet: false,
  };
  for (const arg of argv) {
    if (arg === '--dry-run') opt.dryRun = true;
    else if (arg === '--status') opt.status = true;
    else if (arg === '--quiet') opt.quiet = true;
    else if (arg.startsWith('--date=')) {
      const v = arg.slice(7).replace(/-/g, '');
      if (!/^\d{8}$/.test(v)) throw new Error(`日期格式错误：${arg}（应为 20261130 或 2026-11-30）`);
      opt.targetDate = Number(v);
    } else if (arg.startsWith('--market=')) {
      const list = arg.slice(9).split(',').map((s) => s.trim().toLowerCase());
      for (const m of list) {
        if (!MARKETS.some((x) => x.key === m)) throw new Error(`未知市场：${m}`);
      }
      opt.markets = list;
    } else if (arg.startsWith('--codes=')) {
      opt.codes = new Set(arg.slice(8).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--count=')) {
      opt.fetchCount = Number(arg.slice(8));
    } else if (arg.startsWith('--tdx=')) {
      opt.tdxHome = arg.slice(6);
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return opt;
}

function printHelp() {
  console.log([
    '补全 5 分钟数据（向后补最新交易日）',
    '',
    '用法：',
    '  node tools/fill-5min-latest.mjs              补全部（沪深北）',
    '  node tools/fill-5min-latest.mjs --status     只查看缺口，不下载',
    '  node tools/fill-5min-latest.mjs --dry-run    试运行（不写盘）',
    '  node tools/fill-5min-latest.mjs --date=20261130        指定目标日期',
    '  node tools/fill-5min-latest.mjs --market=sh            只补沪市',
    '  node tools/fill-5min-latest.mjs --codes=600000,000001  只补指定代码',
    '  node tools/fill-5min-latest.mjs --count=1600           调整拉取根数',
    '',
    `默认拉取根数：${FETCH_COUNT}（约 16 个交易日）`,
    `进度文件：${PROGRESS_FILE}`,
  ].join('\n'));
}

/* ---------------------------------------------------------- .lc5 读写 */

/** 解码 .lc5 的压缩日期。 */
function decodeZipDate(zip) {
  const year = (zip >> 11) + 2004;
  const month = Math.trunc((zip % 2048) / 100);
  const day = (zip % 2048) % 100;
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return year * 10000 + month * 100 + day;
}

/** 编码 .lc5 的压缩日期。 */
function encodeZipDate(date) {
  const year = Math.floor(date / 10000);
  const month = Math.floor((date % 10000) / 100);
  const day = date % 100;
  return ((year - 2004) << 11) + month * 100 + day;
}

/**
 * 读取 .lc5 全部记录。
 *
 * @param {string} file
 * @returns {{date:number, minutes:number, open:number, high:number, low:number, close:number, amount:number, volume:number}[]}
 */
function readLc5Records(file) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return []; }
  const count = Math.floor(buf.length / RECORD_BYTES);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const off = i * RECORD_BYTES;
    const zip = buf.readUInt16LE(off);
    const date = decodeZipDate(zip);
    if (!date) continue;
    out.push({
      zip,
      date,
      minutes: buf.readUInt16LE(off + 2),
      open: buf.readFloatLE(off + 4),
      high: buf.readFloatLE(off + 8),
      low: buf.readFloatLE(off + 12),
      close: buf.readFloatLE(off + 16),
      amount: buf.readFloatLE(off + 20),
      volume: buf.readUInt32LE(off + 24),
    });
  }
  return out;
}

/** 把记录编码成 .lc5 二进制。 */
function encodeLc5Records(records) {
  const buf = Buffer.alloc(records.length * RECORD_BYTES);
  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    const off = i * RECORD_BYTES;
    buf.writeUInt16LE(r.zip ?? encodeZipDate(r.date), off);
    buf.writeUInt16LE(r.minutes ?? 0, off + 2);
    buf.writeFloatLE(r.open, off + 4);
    buf.writeFloatLE(r.high, off + 8);
    buf.writeFloatLE(r.low, off + 12);
    buf.writeFloatLE(r.close, off + 16);
    buf.writeFloatLE(r.amount ?? 0, off + 20);
    buf.writeUInt32LE(r.volume ?? 0, off + 24);
    // 剩余 4 字节保留
  }
  return buf;
}

/** 只读文件里最后一根记录的日期（很快，用于 --status）。 */
function lastDateOf(file) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return null; }
  const count = Math.floor(buf.length / RECORD_BYTES);
  if (count === 0) return null;
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = decodeZipDate(buf.readUInt16LE(i * RECORD_BYTES));
    if (d) return d;
  }
  return null;
}

/* ---------------------------------------------------------- 工具 */

function pad2(v) { return String(v).padStart(2, '0'); }

/** 今天（本地时区）YYYYMMDD。 */
function todayCompact(now = new Date()) {
  return Number(`${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`);
}

/**
 * 从主站 bar 转成本地记录结构。
 *
 * ⚠️ 主站返回的字段是 time（字符串 "14:40"），不是 minutes（数字）。
 *    .lc5 里存的是 minutes（从 0 点起的分钟数，如 14:40 → 880）。
 *    这里必须转换，否则合并时 key 全是 date-undefined，导致每条都被当新增。
 *
 * ⚠️ 开盘前主站会返回「占位 bar」：当天第一根 09:35、成交量 0、价格等于昨收。
 *    这类数据必须丢弃，否则会误判「当天已有数据」，导致补全工具认为已最新。
 *
 * @param {object} bar
 * @returns {object|null} 无效数据返回 null
 */
function fromServerBar(bar) {
  const date = Number(String(bar.date).replace(/-/g, ''));
  // minutes：优先用数字字段，否则从 time 字符串解析
  let minutes = bar.minutes;
  if (!Number.isFinite(minutes)) {
    const t = String(bar.time ?? '').trim();
    const m = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (m) minutes = Number(m[1]) * 60 + Number(m[2]);
  }
  if (!Number.isFinite(minutes)) minutes = 0;
  const volume = bar.volume ?? 0;
  const amount = bar.amount ?? 0;
  // 开盘前的占位 bar：成交量为 0（或四价全等且量 0）→ 丢弃
  //   实测 20261203 09:35 返回 O=C=10.26 V=0，是空壳
  if (!(volume > 0) && !(amount > 0)) return null;
  return {
    date,
    minutes,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    amount,
    volume: bar.volume ?? 0,
  };
}

/**
 * 合并本地与服务端记录（按 date + minutes 去重，服务端优先）。
 *
 * @param {object[]} local
 * @param {object[]} server
 * @returns {{merged: object[], added: number, updated: number}}
 */
function mergeRecords(local, server) {
  const key = (r) => `${r.date}-${r.minutes}`;
  const map = new Map();
  for (const r of local) map.set(key(r), r);
  let added = 0;
  let updated = 0;
  // 价格比较先取整到「厘」（0.001 元）：.lc5 存 float32，
  // 读出来是 10.420000076293945，而主站返回 10.42，
  // 直接 !== 会永远为真 → 每条重叠记录都算「更新」（实测 518 万条假更新）。
  const q = (v) => Math.round(Number(v) * 1000);
  for (const r of server) {
    const k = key(r);
    if (map.has(k)) {
      const old = map.get(k);
      // 数值有变化才算更新
      if (q(old.close) !== q(r.close) || q(old.high) !== q(r.high) || q(old.low) !== q(r.low)) {
        updated += 1;
      }
      map.set(k, r);
    } else {
      map.set(k, r);
      added += 1;
    }
  }
  const merged = [...map.values()].sort((a, b) => (a.date - b.date) || (a.minutes - b.minutes));
  return { merged, added, updated };
}

/** 简单价格校验（只拦明显错误）。 */
function validateRecords(records) {
  const issues = [];
  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    if (!(r.open > 0 && r.high > 0 && r.low > 0 && r.close > 0)) {
      issues.push(`${r.date}-${r.minutes} 价格非正`);
      if (issues.length >= 3) break;
    }
    if (r.high < r.low) {
      issues.push(`${r.date}-${r.minutes} high<low`);
      if (issues.length >= 3) break;
    }
  }
  return issues;
}

/* ---------------------------------------------------------- 进度 */

function loadProgress() {
  try {
    return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8'));
  } catch {
    return { version: 1, startedAt: new Date().toISOString(), items: {} };
  }
}

function saveProgress(p) {
  try {
    fs.mkdirSync(path.dirname(PROGRESS_FILE), { recursive: true });
    p.updatedAt = new Date().toISOString();
    const tmp = `${PROGRESS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(p, null, 1), 'utf8');
    fs.renameSync(tmp, PROGRESS_FILE);
  } catch { /* 忽略 */ }
}

/* ---------------------------------------------------------- 连接管理 */

/**
 * 检查并恢复连接。
 *
 * 断网或主站踢连接后 socket 会变成 destroyed，
 * 此时继续调用 fetchBars 会报「Cannot call write after a stream was destroyed」。
 * 必须 destroy() 清空 connection 再 connect() 重建。
 *
 * @param {object} client BarsClient 实例
 * @param {boolean} [quiet] 不打印重建日志
 * @returns {Promise<boolean>} 是否可用
 */
async function ensureConnected(client, quiet = false) {
  const socket = client.connection?.socket;
  const alive = socket && !socket.destroyed && socket.readyState === 'open';
  if (alive) return true;
  // 连接已断，重建
  try { client.destroy(); } catch { /* 忽略 */ }
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await client.connect();
      if (!quiet) console.log('  ⟳ 连接已断开，已自动重连');
      return true;
    } catch {
      if (attempt === 5) return false;
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  return false;
}

/* ---------------------------------------------------------- 主流程 */

async function main() {
  const { rest: kindRest, modes: kindModes } = splitKindArgs(process.argv.slice(2));
  const opt = parseArgs(kindRest);
  const accept = makeAccept(kindModes);
  const target = opt.targetDate ?? todayCompact();

  console.log('='.repeat(70));
  console.log('补全 5 分钟数据（向后补最新）');
  console.log('='.repeat(70));
  console.log(`目标日期：${target}`);
  console.log(`模式：${opt.dryRun ? '试运行（不写盘）' : opt.status ? '仅查看' : '实际写入'}`);
  console.log(`市场：${opt.markets.join(',')}`);
  console.log('');

  // 1. 扫描全部本地文件，记录每只的最后日期
  //
  // 【关键】这里不提前判定「是否需要补」，因为判定基准要用主站的实际最新日期。
  //   断链后有些股票会停在较早日期（如 11-30），而其它已到 12-02；
  //   如果拿「本地最大日期」和主站比，会漏掉这些落后的股票。
  const allStocks = [];
  const stat = { total: 0, empty: 0 };
  const lastDateDist = new Map();

  for (const mk of opt.markets) {
    const def = MARKETS.find((m) => m.key === mk);
    const dir = path.join(opt.tdxHome, 'vipdoc', mk, 'fzline');
    let names;
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (!name.endsWith('.lc5')) continue;
      const code = name.slice(2, 8);
      if (!/^\d{6}$/.test(code)) continue;
      // 品种过滤：股票 + ETF（指数主站 K 线接口不兼容，见 kinds-filter 注释）
      if (!accept(mk, code)) continue;
      if (opt.codes && !opt.codes.has(code)) continue;
      stat.total += 1;
      const file = path.join(dir, name);
      const last = lastDateOf(file);
      if (last === null) { stat.empty += 1; continue; }
      lastDateDist.set(String(last), (lastDateDist.get(String(last)) ?? 0) + 1);
      allStocks.push({ market: mk, code, symbol: `${mk}${code}`, file, last });
    }
  }

  const maxLocal = lastDateDist.size > 0
    ? Math.max(...[...lastDateDist.keys()].map(Number)) : null;
  const minLocal = lastDateDist.size > 0
    ? Math.min(...[...lastDateDist.keys()].map(Number)) : null;

  console.log(`扫描：${stat.total} 只（${describeKinds(kindModes)}）`);
  if (maxLocal !== null) {
    console.log(`  本地日期范围：${minLocal} ~ ${maxLocal}`);
    if (minLocal !== maxLocal) {
      // 列出落后的股票数量，提示可能是断链导致
      const behind = allStocks.filter((s) => s.last < maxLocal).length;
      if (behind > 0) console.log(`  其中 ${behind} 只落后于本地最新日期（可能是之前断链）`);
    }
  }
  if (stat.empty > 0) console.log(`  空文件：${stat.empty}`);
  console.log('');
  if (lastDateDist.size > 0 && opt.status) {
    console.log('当前最后日期分布（前 10）：');
    [...lastDateDist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
      .forEach(([d, c]) => console.log(`  ${d}: ${c} 只`));
    console.log('');
  }

  // --status 不联网：直接按「今天」为基准报告缺口，供人工判断
  if (opt.status) {
    const statusTarget = target;
    const need = allStocks.filter((s) => s.last < statusTarget);
    console.log(`（按目标日期 ${statusTarget} 统计，未联网核对主站）`);
    console.log('');
    if (need.length === 0) {
      console.log(`✔ 全部已到 ${statusTarget}，无需补全`);
    } else {
      console.log(`需要补全 ${need.length} 只：`);
      const byDate = new Map();
      for (const t of need) byDate.set(t.last, (byDate.get(t.last) ?? 0) + 1);
      [...byDate.entries()].sort((a, b) => a[0] - b[0]).slice(0, 10)
        .forEach(([d, c]) => console.log(`  最后日期 ${d}: ${c} 只`));
    }
    return;
  }

  // 2. 【预检】探测主站实际最新交易日
  //
  // 用途：确定「真正能补到哪一天」。
  //   · 开盘前 / 主站未更新 → serverLast = 本地已有日期 → 无需补全
  //   · 断链后部分股票落后     → 这些股票仍会被补到 serverLast
  //
  // 注意：判定基准是「每只股票自己的最后日期 vs serverLast」，
  //   不是「本地最大日期 vs serverLast」，否则会漏掉落后的股票。
  let serverLast = null;
  if (allStocks.length > 0) {
    const { BarsClient: ProbeClient, PERIOD: ProbePeriod } = await import('../market-bars.js');
    const probe = new ProbeClient();
    try {
      await probe.connect();
      const probeTarget = allStocks[0];
      const marketId = MARKETS.find((m) => m.key === probeTarget.market).id;
      const bars = await probe.fetchBars(marketId, probeTarget.code, {
        category: ProbePeriod.MIN5, count: 100,
      });
      // 取最后一个「真实」bar（成交量 > 0），忽略开盘前的占位 bar
      const real = bars.filter((b) => (b.volume ?? 0) > 0 || (b.amount ?? 0) > 0);
      if (real.length > 0) {
        serverLast = Number(String(real[real.length - 1].date).replace(/-/g, ''));
      }
    } catch (error) {
      console.log(`⚠️ 预检失败（${error.message}），按本地目标日期处理`);
    } finally {
      try { probe.destroy(); } catch { /* 忽略 */ }
    }
  }

  // 实际目标日期 = min(用户指定日期, 主站最新日期)
  //   主站没有新数据时 effectiveTarget 会 ≤ 所有本地日期 → todo 为空
  let effectiveTarget = target;
  if (serverLast !== null && serverLast < target) {
    effectiveTarget = serverLast;
  }
  if (serverLast !== null) {
    console.log(`主站最新交易日：${serverLast}`);
    console.log(`补全目标日期：${effectiveTarget}`);
    console.log('');
  }

  // 3. 逐只判定是否需要补（用自己的日期比较，不用全局最大日期）
  const todo = allStocks.filter((s) => s.last < effectiveTarget);
  const uptodate = allStocks.length - todo.length;
  console.log(`  已最新（最后日期 ≥ ${effectiveTarget}）：${uptodate}`);
  console.log(`  需要补全：${todo.length}`);
  console.log('');

  // 4. 没有需要补的：直接退出
  if (todo.length === 0) {
    if (serverLast !== null && serverLast <= (maxLocal ?? 0)) {
      console.log('='.repeat(70));
      console.log('⏸ 主站还没有新数据，本次无需补全');
      console.log(`   主站最新交易日：${serverLast}`);
      console.log(`   本地最新交易日：${maxLocal}`);
      console.log('');
      console.log('   可能原因：');
      console.log('     · 今天还没开盘（主站只有占位 bar）');
      console.log('     · 收盘后通达信还没同步到主站');
      console.log('');
      console.log('   建议：交易日的 15:10 之后再跑本工具');
      console.log('='.repeat(70));
    } else {
      console.log(`✔ 全部已到 ${effectiveTarget}，无需补全`);
    }
    return;
  }

  // 2. 联网
  const { BarsClient, PERIOD } = await import('../market-bars.js');
  const client = new BarsClient();
  await client.connect();
  const progress = loadProgress();

  const stats = { ok: 0, skip: 0, fail: 0, rejected: 0, added: 0, updated: 0 };
  let consecutiveFail = 0;

  for (let i = 0; i < todo.length; i += 1) {
    const t = todo[i];
    const prog = `[${i + 1}/${todo.length}]`;
    let lastError = null;
    let success = false;

    for (let attempt = 1; attempt <= MAX_RETRY; attempt += 1) {
      try {
        // 每只股票前先确认连接可用（断线后自动重连）
        //   否则会连锁报「Cannot call write after a stream was destroyed」
        if (!(await ensureConnected(client, stats.ok > 0 && stats.fail === 0))) {
          throw new Error('无法连接主站（网络中断）');
        }
        const marketId = MARKETS.find((m) => m.key === t.market).id;
        const bars = await client.fetchBars(marketId, t.code, {
          category: PERIOD.MIN5, count: opt.fetchCount,
        });
        if (!bars || bars.length === 0) {
          throw new Error('主站返回空（可能网络中断）');
        }
        // 过滤掉开盘前的占位 bar（成交量为 0）
        const serverRecords = bars.map(fromServerBar).filter((r) => r !== null);
        // 空占位：这类标的确实没有成交（从未交易/已退市 ETF 常见，如 sh512493），
        // 归为「无数据」而不是「失败」——不是网络或工具的问题。
        if (serverRecords.length === 0) {
          stats.skip += 1;
          progress.items[t.symbol] = {
            status: 'no-data', note: 'server-placeholder-only', at: new Date().toISOString(),
          };
          if (!opt.quiet) console.log(`${prog} ${t.symbol} ○ 主站无成交数据（可能未上市/已退市）`);
          success = true;
          break;
        }

        const local = readLc5Records(t.file);
        const { merged, added, updated } = mergeRecords(local, serverRecords);
        const issues = validateRecords(merged);
        if (issues.length > 0) throw new Error(`校验失败：${issues[0]}`);

        const newLast = merged[merged.length - 1].date;
        if (newLast < target && added === 0) {
          // 主站也没有更新的数据
          progress.items[t.symbol] = {
            status: 'done', added: 0, last: newLast,
            note: 'server-not-newer', at: new Date().toISOString(),
          };
          stats.skip += 1;
          if (!opt.quiet) console.log(`${prog} ${t.symbol} ○ 主站也没更新（${newLast}）`);
          success = true;
          break;
        }

        if (opt.dryRun) {
          console.log(`${prog} ${t.symbol} ○ ${t.last} → ${newLast}  +${added} 改${updated}`);
          stats.ok += 1;
          stats.added += added;
          stats.updated += updated;
          success = true;
          break;
        }

        // 原子写入
        const tmp = `${t.file}.tmp`;
        fs.writeFileSync(tmp, encodeLc5Records(merged));
        const verify = readLc5Records(tmp);
        if (verify.length !== merged.length) {
          fs.unlinkSync(tmp);
          throw new Error(`写入校验失败：${verify.length} != ${merged.length}`);
        }
        fs.renameSync(tmp, t.file);

        progress.items[t.symbol] = {
          status: 'done', added, updated, from: t.last, to: newLast,
          total: merged.length, at: new Date().toISOString(),
        };
        stats.ok += 1;
        stats.added += added;
        stats.updated += updated;
        if (!opt.quiet) console.log(`${prog} ${t.symbol} ✔ ${t.last} → ${newLast}  +${added} 改${updated}`);
        success = true;
        break;
      } catch (error) {
        lastError = error.message;
        const msg = String(lastError);
        // 主站拒绝：退市/停牌，永久失败
        if (/K线请求被拒绝|BARS_REJECTED/i.test(msg)) {
          progress.items[t.symbol] = {
            status: 'rejected', detail: msg, at: new Date().toISOString(),
          };
          stats.rejected += 1;
          if (stats.rejected <= 10) console.log(`${prog} ${t.symbol} ⊘ 主站拒绝（退市/停牌）`);
          success = true;   // 不算失败，避免触发断网
          break;
        }
        // 校验失败：不重试
        if (/校验失败/.test(msg)) break;
        // 连接类错误：立刻重建连接后重试（不等退避）
        //   「Cannot call write after a stream was destroyed」是 socket 已死的典型表现
        if (/stream was destroyed|socket|ECONN|EPIPE|reset|timeout|ALL_HOSTS|无法连接/i.test(msg)) {
          try { client.destroy(); } catch { /* 忽略 */ }
          await ensureConnected(client, true);
          continue;   // 直接进入下一轮 attempt，不再等待
        }
        if (attempt < MAX_RETRY) {
          await new Promise((r) => setTimeout(r, 2000 * attempt));
        }
      }
    }

    if (!success) {
      progress.items[t.symbol] = {
        status: 'failed', detail: lastError, at: new Date().toISOString(),
      };
      stats.fail += 1;
      if (stats.fail <= 10) console.log(`${prog} ${t.symbol} ✘ ${lastError}`);

      if (/网络|timeout|ECONN|socket|主站返回空/i.test(String(lastError))) {
        consecutiveFail += 1;
      } else {
        consecutiveFail = 0;
      }

      if (consecutiveFail >= OFFLINE_THRESHOLD) {
        saveProgress(progress);
        console.log('');
        console.log('='.repeat(70));
        console.log(`⚠️ 连续 ${consecutiveFail} 只网络失败，判断为网络中断`);
        console.log('进度已保存。等待网络恢复（最多 2 分钟）…');
        console.log('='.repeat(70));
        const start = Date.now();
        let recovered = false;
        while (Date.now() - start < OFFLINE_WAIT_MAX) {
          await new Promise((r) => setTimeout(r, 5000));
          try {
            client.destroy();
            await client.connect();
            recovered = true;
            break;
          } catch { /* 继续等 */ }
        }
        if (recovered) {
          console.log('✔ 网络已恢复，继续\n');
          consecutiveFail = 0;
        } else {
          console.log('✘ 网络仍未恢复，中止。进度已保存。');
          saveProgress(progress);
          process.exit(2);
        }
      }
    } else {
      consecutiveFail = 0;
    }

    if ((i + 1) % 50 === 0) saveProgress(progress);
  }

  saveProgress(progress);
  client.destroy();

  console.log('');
  console.log('='.repeat(70));
  let summary = `完成：成功 ${stats.ok}，跳过 ${stats.skip}，失败 ${stats.fail}`;
  if (stats.rejected > 0) summary += `，主站拒绝 ${stats.rejected}`;
  console.log(summary);
  console.log(`新增记录：${stats.added.toLocaleString()} 条`);
  console.log(`更新记录：${stats.updated.toLocaleString()} 条`);
  if (stats.rejected > 0) {
    console.log('');
    console.log(`ℹ️ ${stats.rejected} 只被主站拒绝（退市/长期停牌），不是网络问题。`);
  }
  console.log('='.repeat(70));
}

main().catch((error) => {
  console.error('');
  console.error('出错：', error.message);
  process.exit(1);
});
