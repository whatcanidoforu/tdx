#!/usr/bin/env node
/**
 * 补全日线数据（向后补最新交易日）
 *
 * ============================================================
 * 与「补全 5 分钟数据」的区别
 * ============================================================
 *   两者思路相同（补最新），只是文件格式不同：
 *     5 分钟 → vipdoc/<市场>/fzline/<代码>.lc5
 *     日线   → vipdoc/<市场>/lday/<代码>.day
 *
 * 为什么需要单独一个工具：
 *   通达信的 5 分钟与日线是两套文件，落盘时机不同。
 *   实测 2026-12-03 16:30：
 *     5 分钟 → 沪深北全市场停在 12-02
 *     日线   → SH/BJ 停在 12-01，SZ 已到 12-02（三个市场不同步）
 *   只补 5 分钟而不补日线，会让「日线过滤条件」「多周期日线状态」用到滞后数据。
 *
 * ============================================================
 * .day 记录格式（32 字节）
 * ============================================================
 *   +0   uint32  日期 YYYYMMDD
 *   +4   uint32  开盘价 ×100
 *   +8   uint32  最高价 ×100
 *   +12  uint32  最低价 ×100
 *   +16  uint32  收盘价 ×100
 *   +20  float32 成交额（元）
 *   +24  uint32  成交量
 *   +28  4 字节 保留
 *
 * ============================================================
 * 用法
 * ============================================================
 *   node tools/fill-daily-latest.mjs                补全部（沪深北）
 *   node tools/fill-daily-latest.mjs --status       只查缺口
 *   node tools/fill-daily-latest.mjs --dry-run      试运行
 *   node tools/fill-daily-latest.mjs --date=20261203  指定目标日期
 *   node tools/fill-daily-latest.mjs --market=sh    只补沪市
 *   node tools/fill-daily-latest.mjs --codes=600000 只补指定代码
 *
 * @module dsh-tdx/app/tools/fill-daily-latest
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
/** 拉取根数：250 根 ≈ 一年交易日，足够补任何缺口 */
const FETCH_COUNT = 250;
const MAX_RETRY = 3;
const OFFLINE_THRESHOLD = 5;
const OFFLINE_WAIT_MAX = 120000;
const PROGRESS_FILE = path.join(APP_DIR, 'records', 'fill-daily-progress.json');
/** 进度日志间隔 */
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
      if (!/^\d{8}$/.test(v)) throw new Error(`日期格式错误：${arg}（应为 20261203 或 2026-12-03）`);
      opt.targetDate = Number(v);
    } else if (arg.startsWith('--market=')) {
      const list = arg.slice(9).split(',').map((s) => s.trim().toLowerCase());
      for (const m of list) if (!MARKETS.some((x) => x.key === m)) throw new Error(`未知市场：${m}`);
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
    '补全日线数据（向后补最新交易日）',
    '',
    '用法：',
    '  node tools/fill-daily-latest.mjs              补全部（沪深北）',
    '  node tools/fill-daily-latest.mjs --status     只查看缺口，不下载',
    '  node tools/fill-daily-latest.mjs --dry-run    试运行（不写盘）',
    '  node tools/fill-daily-latest.mjs --date=20261203        指定目标日期',
    '  node tools/fill-daily-latest.mjs --market=sh            只补沪市',
    '  node tools/fill-daily-latest.mjs --codes=600000,000001  只补指定代码',
    '',
    '特点：',
    '  · 只补落后的股票，已最新的秒过（不联网）',
    '  · 断线自动重连，进度存 records/fill-daily-progress.json',
    '  · 主站拒绝（退市/停牌）标记为 rejected，不算失败',
    `进度文件：${PROGRESS_FILE}`,
  ].join('\n'));
}

/* ---------------------------------------------------------- .day 读写 */

function pad2(v) { return String(v).padStart(2, '0'); }
function todayCompact(now = new Date()) {
  return Number(`${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`);
}

/**
 * 把成交量规整成 .day 能存的值。
 *
 * .day 里 volume 是 uint32（上限 4,294,967,295）。
 * 但 A 股有些大盘股单日成交量会超过这个上限（实测最大 60 亿股）。
 * 通达信自己的处理方式是：超过上限时改存「手」（除以 100）。
 *
 * 实测证据（sz000725 京东方A）：
 *   主站 6,011,059,200 → 本地 60,110,592
 *   主站 4,308,875,776 → 本地 43,088,757
 *   主站 5,137,724,928 → 本地 51,377,249
 * 全部等于 floor(volume / 100)。
 *
 * 必须照做，否则 buf.writeUInt32LE 会抛
 * 「The value of "value" is out of range」导致整只股票写入失败。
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

/**
 * 读取 .day 全部记录。
 * @param {string} file
 */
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

/**
 * 编码为 .day 二进制。
 * @param {object[]} records
 */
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

/** 只读最后一条日期（快）。 */
function lastDateOf(file) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return null; }
  const n = Math.floor(buf.length / RECORD_BYTES);
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = buf.readUInt32LE(i * RECORD_BYTES);
    if (d >= 19900101 && d <= 21001231) return d;
  }
  return null;
}

/** 只读第一条日期（深挖用）。 */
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

/** 主站 bar → 本地记录 */
function fromServerBar(bar) {
  const date = Number(String(bar.date).replace(/-/g, ''));
  const volume = bar.volume ?? 0;
  const amount = bar.amount ?? 0;
  // 开盘前主站会返回空占位 bar（成交量 0、价格等于昨收），丢弃
  if (!(volume > 0) && !(amount > 0)) return null;
  return {
    date,
    open: bar.open, high: bar.high, low: bar.low, close: bar.close,
    amount,
    // 在入口就按 .day 的编码规则归一，这样与本地记录比较时不会误判「有变化」
    volume: encodeVolume(volume),
  };
}

/** 合并（按日期去重，服务端优先） */
function mergeRecords(local, server) {
  const map = new Map();
  for (const r of local) map.set(r.date, r);
  let added = 0;
  let updated = 0;
  // .day 里价格是 uint32（价×100）。比较时先取整到「分」，
  // 否则 30.17 与 30.170000000000002 会被判成不同，导致每次运行都
  // 把大批「其实没变」的记录算成更新（实测一次误报 20 万条）。
  const q = (v) => Math.round(Number(v) * 100);
  for (const r of server) {
    const old = map.get(r.date);
    if (old) {
      if (q(old.close) !== q(r.close) || q(old.high) !== q(r.high) || q(old.low) !== q(r.low)) {
        updated += 1;
      }
    } else {
      added += 1;
    }
    map.set(r.date, r);
  }
  const merged = [...map.values()].sort((a, b) => a.date - b.date);
  return { merged, added, updated };
}

/** 简单合理性校验 */
function validateRecords(records) {
  for (const r of records) {
    if (!(r.open > 0 && r.high > 0 && r.low > 0 && r.close > 0)) {
      return [`${r.date} 价格非正`];
    }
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

/**
 * 断线重连。socket 已死时 destroy() + connect() 重建。
 * @param {object} client
 * @param {boolean} [quiet]
 */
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
  const target = opt.targetDate ?? todayCompact();

  console.log('='.repeat(70));
  console.log('补全日线数据（向后补最新）');
  console.log('='.repeat(70));
  console.log(`目标日期：${target}`);
  console.log(`模式：${opt.dryRun ? '试运行（不写盘）' : opt.status ? '仅查看' : '实际写入'}`);
  console.log(`市场：${opt.markets.join(',')}`);
  console.log(`品种：${describeKinds(kindModes)}（指数主站 K 线接口不兼容，已排除）`);
  console.log('');

  // 1. 扫描本地日线
  const allStocks = [];
  const stat = { total: 0, empty: 0 };
  const lastDateDist = new Map();

  for (const mk of opt.markets) {
    const def = MARKETS.find((m) => m.key === mk);
    const dir = path.join(opt.tdxHome, 'vipdoc', mk, 'lday');
    let names;
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (!name.endsWith('.day')) continue;
      const code = name.slice(2, 8);
      if (!/^\d{6}$/.test(code)) continue;
      // 品种过滤：股票 + ETF（可转债/指数由 kinds-filter 排除，原因见模块注释）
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

  console.log(`扫描：${stat.total} 只`);
  if (maxLocal !== null) {
    console.log(`  本地日期范围：${minLocal} ~ ${maxLocal}`);
    const behind = allStocks.filter((s) => s.last < maxLocal).length;
    if (behind > 0) console.log(`  其中 ${behind} 只落后于本地最新日期`);
  }
  if (stat.empty > 0) console.log(`  空文件：${stat.empty}`);
  console.log('');

  // 各市场最后日期（便于发现不同步）
  for (const mk of opt.markets) {
    const list = allStocks.filter((s) => s.market === mk);
    if (list.length === 0) continue;
    const dist = new Map();
    for (const s of list) dist.set(s.last, (dist.get(s.last) ?? 0) + 1);
    const top = [...dist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([d, c]) => `${d}: ${c} 只`).join('  ');
    console.log(`  ${MARKETS.find((m) => m.key === mk).label}：${top}`);
  }
  console.log('');

  // --status 不联网
  if (opt.status) {
    const need = allStocks.filter((s) => s.last < target);
    console.log(`（按目标日期 ${target} 统计，未联网核对主站）`);
    console.log('');
    if (need.length === 0) {
      console.log(`✔ 全部已到 ${target}，无需补全`);
    } else {
      console.log(`需要补全 ${need.length} 只：`);
      const byDate = new Map();
      for (const s of need) byDate.set(s.last, (byDate.get(s.last) ?? 0) + 1);
      [...byDate.entries()].sort((a, b) => a[0] - b[0]).slice(0, 10)
        .forEach(([d, c]) => console.log(`  最后日期 ${d}: ${c} 只`));
    }
    return;
  }

  // 2. 预检主站最新交易日
  let serverLast = null;
  if (allStocks.length > 0) {
    const { BarsClient: ProbeClient, PERIOD: ProbePeriod } = await import('../market-bars.js');
    const probe = new ProbeClient();
    try {
      await probe.connect();
      const t = allStocks[0];
      const marketId = MARKETS.find((m) => m.key === t.market).id;
      const bars = await probe.fetchBars(marketId, t.code, {
        category: ProbePeriod.DAY, count: 20,
      });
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

  let effectiveTarget = target;
  if (serverLast !== null && serverLast < target) effectiveTarget = serverLast;
  if (serverLast !== null) {
    console.log(`主站最新交易日：${serverLast}`);
    console.log(`补全目标日期：${effectiveTarget}`);
    console.log('');
  }

  // 3. 逐只判定
  const todo = allStocks.filter((s) => s.last < effectiveTarget);
  console.log(`  已最新（最后日期 ≥ ${effectiveTarget}）：${allStocks.length - todo.length}`);
  console.log(`  需要补全：${todo.length}`);
  console.log('');

  if (todo.length === 0) {
    if (serverLast !== null && serverLast <= (maxLocal ?? 0)) {
      console.log('='.repeat(70));
      console.log('⏸ 主站还没有新数据，本次无需补全');
      console.log(`   主站最新：${serverLast}    本地最新：${maxLocal}`);
      console.log('');
      console.log('   可能原因：今天还没收盘 / 通达信还没同步到主站');
      console.log('='.repeat(70));
    } else {
      console.log(`✔ 全部已到 ${effectiveTarget}，无需补全`);
    }
    return;
  }

  // 4. 联网补全
  const { BarsClient, PERIOD } = await import('../market-bars.js');
  const client = new BarsClient();
  await client.connect();
  const progress = loadProgress();

  const stats = { ok: 0, skip: 0, fail: 0, rejected: 0, added: 0, updated: 0 };
  let consecutiveFail = 0;
  const t0 = Date.now();

  for (let i = 0; i < todo.length; i += 1) {
    const t = todo[i];
    const prog = `[${i + 1}/${todo.length}]`;
    let lastError = null;
    let success = false;

    for (let attempt = 1; attempt <= MAX_RETRY; attempt += 1) {
      try {
        if (!(await ensureConnected(client, stats.ok > 0 && stats.fail === 0))) {
          throw new Error('无法连接主站（网络中断）');
        }
        const marketId = MARKETS.find((m) => m.key === t.market).id;
        const bars = await client.fetchBars(marketId, t.code, {
          category: PERIOD.DAY, count: opt.fetchCount,
        });
        if (!bars || bars.length === 0) throw new Error('主站返回空（可能网络中断）');

        // ETF 的 .day 用真实价，主站返回 1/10，需要 ×10；股票 1:1
        // 主站返回的就是真实价（ETF 也是：sh510050 → 2.87），
        // 写入时由 encodeDayRecords 按品种乘分母（ETF 1000 / 其它 100）。
        const serverRecords = bars.map((b) => fromServerBar(b)).filter((r) => r !== null);
        if (serverRecords.length === 0) throw new Error('主站只返回空占位数据');

        const local = readDayRecords(t.file);
        const { merged, added, updated } = mergeRecords(local, serverRecords);
        const issues = validateRecords(merged);
        if (issues.length > 0) throw new Error(`校验失败：${issues[0]}`);

        const newLast = merged[merged.length - 1].date;
        if (newLast < effectiveTarget && added === 0) {
          progress.items[t.symbol] = {
            status: 'done', added: 0, last: newLast,
            note: 'server-not-newer', at: new Date().toISOString(),
          };
          stats.skip += 1;
          if (!opt.quiet) {
            console.log(`${prog} ${t.symbol} ○ 主站也无新数据（最后 ${newLast}，可能停牌）`);
          }
          success = true;
          break;
        }

        if (opt.dryRun) {
          if (!opt.quiet) console.log(`${prog} ${t.symbol} ○ ${t.last} → ${newLast}  +${added}`);
          stats.ok += 1; stats.added += added; stats.updated += updated;
          success = true;
          break;
        }

        const tmp = `${t.file}.tmp`;
        fs.writeFileSync(tmp, encodeDayRecords(merged, dayPriceDivisorOfFile(t.file)));
        const verify = readDayRecords(tmp);
        if (verify.length !== merged.length) {
          fs.unlinkSync(tmp);
          throw new Error(`写入校验失败：${verify.length} != ${merged.length}`);
        }
        fs.renameSync(tmp, t.file);

        progress.items[t.symbol] = {
          status: 'done', added, updated, from: t.last, to: newLast,
          total: merged.length, at: new Date().toISOString(),
        };
        stats.ok += 1; stats.added += added; stats.updated += updated;
        if (!opt.quiet) console.log(`${prog} ${t.symbol} ✔ ${t.last} → ${newLast}  +${added}`);
        success = true;
        break;
      } catch (error) {
        lastError = error.message;
        const msg = String(lastError);
        if (/K线请求被拒绝|BARS_REJECTED/i.test(msg)) {
          progress.items[t.symbol] = { status: 'rejected', detail: msg, at: new Date().toISOString() };
          stats.rejected += 1;
          if (stats.rejected <= 10) console.log(`${prog} ${t.symbol} ⊘ 主站拒绝（退市/停牌）`);
          success = true;
          break;
        }
        if (/校验失败/.test(msg)) break;
        if (/stream was destroyed|socket|ECONN|EPIPE|reset|timeout|无法连接/i.test(msg)) {
          try { client.destroy(); } catch { /* 忽略 */ }
          await ensureConnected(client, true);
          continue;
        }
        if (attempt < MAX_RETRY) await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
    }

    if (!success) {
      progress.items[t.symbol] = { status: 'failed', detail: lastError, at: new Date().toISOString() };
      stats.fail += 1;
      if (stats.fail <= 10) console.log(`${prog} ${t.symbol} ✘ ${lastError}`);
      if (/网络|timeout|ECONN|socket|主站返回空/i.test(String(lastError))) consecutiveFail += 1;
      else consecutiveFail = 0;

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
        if (recovered) { console.log('✔ 网络已恢复，继续\n'); consecutiveFail = 0; }
        else {
          console.log('✘ 网络仍未恢复，中止。进度已保存。');
          saveProgress(progress);
          process.exit(2);
        }
      }
    } else {
      consecutiveFail = 0;
    }

    // 进度日志
    if ((i + 1) % LOG_EVERY === 0) {
      saveProgress(progress);
      console.log(`  补全进度 ${i + 1}/${todo.length}`
        + `（成功 ${stats.ok}，跳过 ${stats.skip}，拒绝 ${stats.rejected}，失败 ${stats.fail}，`
        + `耗时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
    }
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
  console.log(`耗时：${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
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
