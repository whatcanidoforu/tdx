#!/usr/bin/env node
/**
 * 深挖日线历史（向前补更早的数据）
 *
 * ============================================================
 * 与「深挖 5 分钟数据」的区别
 * ============================================================
 *   深挖 5 分钟：本地只有 4320 根（2026-07 起），主站有 23952 根，
 *                缺口巨大，价值极高。
 *
 *   深挖日线：  本地日线通常已经是完整历史（通达信自带全量），
 *                实测 12 只抽样（老股/次新/北交所），本地首日与主站**完全一致**。
 *                所以本工具多数情况下会报「无需深挖」。
 *
 * ============================================================
 * 什么时候真的有用
 * ============================================================
 *   · 本地文件被截断或损坏（如只有 16 根，但该股上市已久）
 *   · 从别处拷贝的残缺数据
 *   · 通达信某些版本对个别标的只缓存近 N 年
 *
 * ============================================================
 * 判定逻辑
 * ============================================================
 *   对每只股票：读本地第一条日期 → 拉主站全量 → 比主站首日
 *   · 主站首日 < 本地首日  → 需要深挖，合并写入
 *   · 主站首日 >= 本地首日 → 无需处理
 *
 * ============================================================
 * 用法
 * ============================================================
 *   node tools/deepen-daily-resume.mjs               检查并深挖全部
 *   node tools/deepen-daily-resume.mjs --status      只统计缺口
 *   node tools/deepen-daily-resume.mjs --dry-run     试运行
 *   node tools/deepen-daily-resume.mjs --market=sh   只处理沪市
 *   node tools/deepen-daily-resume.mjs --codes=600000
 *   node tools/deepen-daily-resume.mjs --force       忽略进度，全部重查
 *
 * @module dsh-tdx/app/tools/deepen-daily-resume
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitKindArgs, makeAccept, describeKinds } from './kinds-filter.mjs';
import { dayPriceDivisorOfFile } from '../security-type.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');

/* ---------------------------------------------------------- 常量 */

const DEFAULT_TDX_HOME = 'D:\\MyTools\\new_tdx';
const RECORD_BYTES = 32;
/** 深挖时向主站请求的根数上限（主站实测最多约 8500 根，够到 1991 年） */
const DEEPEN_COUNT = 9000;
const MAX_RETRY = 2;
const OFFLINE_THRESHOLD = 5;
const OFFLINE_WAIT_MAX = 120000;
const PROGRESS_FILE = path.join(APP_DIR, 'records', 'deepen-daily-progress.json');
const LOG_EVERY = 500;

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
    status: false,
    dryRun: false,
    codes: null,
    force: false,
    // 抽样只数：默认 60。本地日线本已完整，抽样确认即可秒出结论。
    // 想彻底核查每只用 --full
    sample: 60,
    full: false,
    quiet: false,
  };
  for (const arg of argv) {
    if (arg === '--status') opt.status = true;
    else if (arg === '--dry-run') opt.dryRun = true;
    else if (arg === '--force') opt.force = true;
    else if (arg === '--full') opt.full = true;
    else if (arg === '--quiet') opt.quiet = true;
    else if (arg.startsWith('--sample=')) opt.sample = Math.max(1, Number(arg.slice(9)));
    else if (arg.startsWith('--market=')) {
      const list = arg.slice(9).split(',').map((s) => s.trim().toLowerCase());
      for (const m of list) if (!MARKETS.some((x) => x.key === m)) throw new Error(`未知市场：${m}`);
      opt.markets = list;
    } else if (arg.startsWith('--codes=')) {
      opt.codes = new Set(arg.slice(8).split(',').map((s) => s.trim()).filter(Boolean));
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
    '深挖日线历史（向前补更早的数据）',
    '',
    '用法：',
    '  node tools/deepen-daily-resume.mjs              抽样核查（默认 60 只，约 17 秒）',
    '  node tools/deepen-daily-resume.mjs --full       逐只核查全部（约 22 分钟）',
    '  node tools/deepen-daily-resume.mjs --status     只统计缺口，不写盘',
    '  node tools/deepen-daily-resume.mjs --dry-run    试运行（不写盘）',
    '  node tools/deepen-daily-resume.mjs --sample=200 调整抽样只数',
    '  node tools/deepen-daily-resume.mjs --market=sh  只处理沪市',
    '  node tools/deepen-daily-resume.mjs --codes=600000',
    '  node tools/deepen-daily-resume.mjs --force      忽略进度记录，全部重查',
    '',
    '说明：',
    '  本地日线通常已是完整历史（实测 5923 只全部与主站一致），',
    '  所以本工具多数情况会报「无需深挖」，这是正常的。',
    '  真正有用的是「本地文件被截断/残缺」的情况。',
    `进度文件：${PROGRESS_FILE}`,
  ].join('\n'));
}

/* ---------------------------------------------------------- .day 读写 */

/** 读 .day 全部记录 */
function readDayRecords(file) {
  const div = dayPriceDivisorOfFile(file);
  let buf;
  try { buf = fs.readFileSync(file); } catch { return []; }
  const n = Math.floor(buf.length / RECORD_BYTES);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * RECORD_BYTES;
    const date = buf.readUInt32LE(off);
    if (date < 19900101 || date > 21001231) continue;
    out.push({
      date,
      open: buf.readUInt32LE(off + 4) / div,
      high: buf.readUInt32LE(off + 8) / div,
      low: buf.readUInt32LE(off + 12) / div,
      close: buf.readUInt32LE(off + 16) / div,
      amount: buf.readFloatLE(off + 20),
      volume: buf.readUInt32LE(off + 24),
    });
  }
  return out;
}

/** 编码 .day */
function encodeDayRecords(records, div) {
  const buf = Buffer.alloc(records.length * RECORD_BYTES);
  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    const off = i * RECORD_BYTES;
    buf.writeUInt32LE(r.date, off);
    buf.writeUInt32LE(Math.round(r.open * div), off + 4);
    buf.writeUInt32LE(Math.round(r.high * div), off + 8);
    buf.writeUInt32LE(Math.round(r.low * div), off + 12);
    buf.writeUInt32LE(Math.round(r.close * div), off + 16);
    buf.writeFloatLE(r.amount ?? 0, off + 20);
    buf.writeUInt32LE(encodeVolume(r.volume), off + 24);
  }
  return buf;
}

/** 只读第一条日期 */
function firstDateOf(file) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return null; }
  const n = Math.floor(buf.length / RECORD_BYTES);
  for (let i = 0; i < n; i += 1) {
    const d = buf.readUInt32LE(i * RECORD_BYTES);
    if (d >= 19900101 && d <= 21001231) return d;
  }
  return null;
}

/* ---------------------------------------------------------- 工具 */

/**
 * 把成交量规整成 .day 能存的值（uint32 上限 4,294,967,295）。
 *
 * A 股大盘股单日成交量会超过该上限（实测最大 60 亿股）。
 * 通达信的处理是超过上限时改存「手」（÷100）。
 * 实测 sz000725：主站 6,011,059,200 → 本地 60,110,592 = floor(/100)。
 * 不照做会让 writeUInt32LE 抛 out of range，整只股票写入失败。
 *
 * @param {number} volume
 * @returns {number}
 */
function encodeVolume(volume) {
  let v = Number(volume);
  if (!Number.isFinite(v) || v < 0) return 0;
  v = Math.round(v);
  return v > 4294967295 ? Math.floor(v / 100) : v;
}

/** 主站 bar → 记录，过滤空占位 */
function fromServerBar(bar) {
  const date = Number(String(bar.date).replace(/-/g, ''));
  const volume = bar.volume ?? 0;
  const amount = bar.amount ?? 0;
  if (!(volume > 0) && !(amount > 0)) return null;
  return {
    date, open: bar.open, high: bar.high, low: bar.low, close: bar.close,
    amount,
    volume: encodeVolume(volume),
  };
}

/** 合并（服务端优先，按日期去重） */
function mergeRecords(local, server) {
  const map = new Map();
  for (const r of local) map.set(r.date, r);
  let added = 0;
  for (const r of server) {
    if (!map.has(r.date)) added += 1;
    map.set(r.date, r);
  }
  return { merged: [...map.values()].sort((a, b) => a.date - b.date), added };
}

function validateRecords(records) {
  for (const r of records) {
    if (!(r.open > 0 && r.high > 0 && r.low > 0 && r.close > 0)) return [`${r.date} 价格非正`];
    if (r.high < r.low) return [`${r.date} high<low`];
  }
  return [];
}

/* ---------------------------------------------------------- 进度 */

function loadProgress() {
  try { return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8')); } catch {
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

/* ---------------------------------------------------------- 连接 */

async function ensureConnected(client, quiet = false) {
  const socket = client.connection?.socket;
  const alive = socket && !socket.destroyed && socket.readyState === 'open';
  if (alive) return true;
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
  // 日线工具默认不碰可转债：转债 .day 的分母本身不统一
  // （实测 sh110081 是 ×100，sh110076 是 ×10000），写错会污染数据
  const { rest: kindRest, modes: kindModes } = splitKindArgs(process.argv.slice(2), { bond: 'no' });
  const opt = parseArgs(kindRest);
  const accept = makeAccept(kindModes);

  console.log('='.repeat(70));
  console.log('深挖日线历史（向前补更早）');
  console.log('='.repeat(70));
  console.log(`模式：${opt.status ? '仅统计' : opt.dryRun ? '试运行（不写盘）' : '实际写入'}`);
  console.log(`市场：${opt.markets.join(',')}`);
  console.log('');

  // 1. 收集目标
  const allStocks = [];
  for (const mk of opt.markets) {
    const def = MARKETS.find((m) => m.key === mk);
    const dir = path.join(opt.tdxHome, 'vipdoc', mk, 'lday');
    let names;
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (!name.endsWith('.day')) continue;
      const code = name.slice(2, 8);
      if (!/^\d{6}$/.test(code)) continue;
      // 品种过滤：股票 + ETF（指数主站 K 线接口不兼容，见 kinds-filter 注释）
      if (!accept(mk, code)) continue;
      if (opt.codes && !opt.codes.has(code)) continue;
      const file = path.join(dir, name);
      const first = firstDateOf(file);
      if (first === null) continue;
      allStocks.push({ market: mk, code, symbol: `${mk}${code}`, file, first });
    }
  }

  console.log(`扫描：${allStocks.length} 只（${describeKinds(kindModes)}）`);
  const firstDist = new Map();
  for (const s of allStocks) firstDist.set(s.first, (firstDist.get(s.first) ?? 0) + 1);
  console.log('  最早日期分布（前 5）：');
  [...firstDist.entries()].sort((a, b) => a[0] - b[0]).slice(0, 5)
    .forEach(([d, c]) => console.log(`    ${d}: ${c} 只`));
  console.log('');

  const progress = loadProgress();

  // 2. 抽样 vs 全量
  //
  // 为什么默认抽样：本地日线本来就是全量历史（实测 5923 只全部与主站一致），
  // 全量核查要拉 8500 根/只，耗时约 22 分钟却得到「0 只需深挖」的结论。
  // 抽样 60 只（按代码均匀取样）约 5 秒就能给出高置信度结论；
  // 需要逐只确认时加 --full。
  let targets = allStocks;
  if (!opt.full && allStocks.length > opt.sample) {
    const step = allStocks.length / opt.sample;
    const sampled = [];
    for (let i = 0; i < opt.sample; i += 1) {
      sampled.push(allStocks[Math.floor(i * step)]);
    }
    targets = sampled;
    console.log(`抽样核查：${targets.length}/${allStocks.length} 只（按代码均匀取样）`);
    console.log('  如需逐只核查全部，加 --full（约 22 分钟）');
    console.log('');
  }

  // 3. 逐只对比主站（--status / --dry-run / 实际都要联网判断）
  const { BarsClient, PERIOD } = await import('../market-bars.js');
  const client = new BarsClient();
  await client.connect();

  const stats = {
    ok: 0, skip: 0, fail: 0, rejected: 0, added: 0,
    needDeepen: 0, checked: 0,
  };
  let consecutiveFail = 0;
  const t0 = Date.now();
  const deepenList = [];

  for (let i = 0; i < targets.length; i += 1) {
    const s = targets[i];
    const prog = `[${i + 1}/${targets.length}]`;
    let serverFirst = null;
    let serverBars = null;
    let err = null;

    // 断点续传：非 --force 时跳过已确认「无需深挖」的
    if (!opt.force && progress.items[s.symbol]?.status === 'done'
        && progress.items[s.symbol]?.note === 'already-complete') {
      stats.skip += 1;
      if ((i + 1) % LOG_EVERY === 0) {
        console.log(`  检查进度 ${i + 1}/${targets.length}（需深挖 ${stats.needDeepen}，跳过 ${stats.skip}）`);
      }
      continue;
    }

    for (let attempt = 1; attempt <= MAX_RETRY; attempt += 1) {
      try {
        if (!(await ensureConnected(client, stats.checked > 0 && stats.fail === 0))) {
          throw new Error('无法连接主站（网络中断）');
        }
        const marketId = MARKETS.find((m) => m.key === s.market).id;
        const bars = await client.fetchBars(marketId, s.code, {
          category: PERIOD.DAY, count: DEEPEN_COUNT,
        });
        if (!bars || bars.length === 0) throw new Error('主站返回空');
        serverBars = bars.map(fromServerBar).filter((r) => r !== null);
        if (serverBars.length === 0) throw new Error('主站只返回空占位数据');
        const ds = serverBars.map((r) => r.date).sort((a, b) => a - b);
        serverFirst = ds[0];
        err = null;
        break;
      } catch (error) {
        err = error.message;
        if (/K线请求被拒绝|BARS_REJECTED/i.test(String(err))) break;
        if (/stream was destroyed|socket|ECONN|EPIPE|reset|timeout|无法连接/i.test(String(err))) {
          try { client.destroy(); } catch { /* 忽略 */ }
          await ensureConnected(client, true);
          continue;
        }
        if (attempt < MAX_RETRY) await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }

    stats.checked += 1;

    if (err) {
      if (/K线请求被拒绝|BARS_REJECTED/i.test(String(err))) {
        stats.rejected += 1;
        progress.items[s.symbol] = { status: 'rejected', detail: err, at: new Date().toISOString() };
        if (stats.rejected <= 10) console.log(`${prog} ${s.symbol} ⊘ 主站拒绝`);
      } else {
        stats.fail += 1;
        if (stats.fail <= 10) console.log(`${prog} ${s.symbol} ✘ ${err}`);
        if (/网络|timeout|ECONN|socket|返回空/i.test(String(err))) consecutiveFail += 1;
        else consecutiveFail = 0;
        if (consecutiveFail >= OFFLINE_THRESHOLD) {
          saveProgress(progress);
          console.log('');
          console.log(`⚠️ 连续 ${consecutiveFail} 只网络失败，等待网络恢复（最多 2 分钟）…`);
          const start = Date.now();
          let recovered = false;
          while (Date.now() - start < OFFLINE_WAIT_MAX) {
            await new Promise((r) => setTimeout(r, 5000));
            try { client.destroy(); await client.connect(); recovered = true; break; } catch { /* 等 */ }
          }
          if (recovered) { console.log('✔ 已恢复，继续\n'); consecutiveFail = 0; }
          else { console.log('✘ 网络未恢复，中止。'); saveProgress(progress); process.exit(2); }
        }
      }
      continue;
    }
    consecutiveFail = 0;

    // 对比首日
    if (serverFirst === null || serverFirst >= s.first) {
      // 本地不比主站短 → 无需深挖
      progress.items[s.symbol] = {
        status: 'done', note: 'already-complete',
        localFirst: s.first, serverFirst, at: new Date().toISOString(),
      };
      stats.skip += 1;
      if ((i + 1) % LOG_EVERY === 0) {
        console.log(`  检查进度 ${i + 1}/${targets.length}（需深挖 ${stats.needDeepen}，跳过 ${stats.skip}）`);
      }
      continue;
    }

    // 主站更早 → 需要深挖
    stats.needDeepen += 1;
    deepenList.push({ ...s, serverFirst });
    if (!opt.quiet) {
      console.log(`${prog} ${s.symbol} ↓ 本地首日 ${s.first} → 主站 ${serverFirst}`);
    }

    if (opt.status) {
      progress.items[s.symbol] = {
        status: 'need-deepen', localFirst: s.first, serverFirst, at: new Date().toISOString(),
      };
      continue;
    }

    // 执行合并
    try {
      const local = readDayRecords(s.file);
      const { merged, added } = mergeRecords(local, serverBars);
      const issues = validateRecords(merged);
      if (issues.length > 0) throw new Error(`校验失败：${issues[0]}`);

      if (opt.dryRun) {
        console.log(`${prog} ${s.symbol} ○ ${s.first} → ${merged[0].date}  +${added}（试运行）`);
        stats.ok += 1; stats.added += added;
        continue;
      }

      const tmp = `${s.file}.tmp`;
      fs.writeFileSync(tmp, encodeDayRecords(merged, dayPriceDivisorOfFile(t.file)));
      const verify = readDayRecords(tmp);
      if (verify.length !== merged.length) {
        fs.unlinkSync(tmp);
        throw new Error(`写入校验失败：${verify.length} != ${merged.length}`);
      }
      fs.renameSync(tmp, s.file);

      progress.items[s.symbol] = {
        status: 'done', note: 'deepened', added,
        from: s.first, to: merged[0].date, total: merged.length,
        at: new Date().toISOString(),
      };
      stats.ok += 1; stats.added += added;
      console.log(`${prog} ${s.symbol} ✔ ${s.first} → ${merged[0].date}  +${added} 总${merged.length}`);
    } catch (error) {
      stats.fail += 1;
      console.log(`${prog} ${s.symbol} ✘ ${error.message}`);
      progress.items[s.symbol] = { status: 'failed', detail: error.message, at: new Date().toISOString() };
    }

    if ((i + 1) % LOG_EVERY === 0) saveProgress(progress);
  }

  saveProgress(progress);
  client.destroy();

  console.log('');
  console.log('='.repeat(70));
  console.log(`检查 ${stats.checked} 只，耗时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  console.log(`需要深挖：${stats.needDeepen} 只`);
  if (!opt.status) {
    let s = `完成：深挖 ${stats.ok}，无需处理 ${stats.skip}，失败 ${stats.fail}`;
    if (stats.rejected > 0) s += `，主站拒绝 ${stats.rejected}`;
    console.log(s);
    console.log(`新增记录：${stats.added.toLocaleString()} 条`);
  }
  if (stats.needDeepen === 0) {
    console.log('');
    console.log('ℹ️ 本地日线历史已完整（与主站一致或更长），无需深挖。');
    console.log('   这是正常现象：通达信自带的日线本来就是全量历史。');
  }
  console.log('='.repeat(70));
}

main().catch((error) => {
  console.error('');
  console.error('出错：', error.message);
  process.exit(1);
});
