#!/usr/bin/env node
/**
 * 修复 5 分钟数据的「日内缺口」
 *
 * ============================================================
 * 这个工具解决什么问题
 * ============================================================
 * 通达信的 .lc5 里，某些交易日会缺几根 5 分钟 K 线。实测：
 *   · bj920634 的 2026-12-03、12-04 只有 47 根
 *   · bj920269 的 2026-12-03/04 只有 46 根，12-07 只有 43 根
 *   · 抽样 600 只，18.7% 的股票最近 60 天内存在残缺交易日
 *
 * 后果：5 分钟聚合到 15 分钟时，缺失点之后的「时间标签」整体错位，
 * 导致本地数据与主站对不上、信号判断出错。
 * （聚合层已改为「按时间槽归并」兜底，本工具从数据源头补齐缺口。）
 *
 * 为什么「补全5分钟数据.bat」修不了：
 *   它按「最后日期」判断落后。残缺日的股票最后日期是新的，
 *   会被当成「已最新」直接跳过，根本发现不了日内缺口。
 *
 * ============================================================
 * 判定标准
 * ============================================================
 * 一个完整交易日的 5 分钟 K 线应有 48 根，结束时刻为：
 *   09:35 09:40 09:45 … 11:30   （24 根）
 *   13:05 13:10 … 15:00         （24 根）
 * 注意：13:00（分钟数 780）**本来就不存在**，不算缺失。
 *
 * ============================================================
 * 用法
 * ============================================================
 *   node tools/repair-5min-gaps.mjs                修复最近 60 天
 *   node tools/repair-5min-gaps.mjs --status       只统计缺口，不下载
 *   node tools/repair-5min-gaps.mjs --dry-run      试运行
 *   node tools/repair-5min-gaps.mjs --days=120     扫描最近 120 天
 *   node tools/repair-5min-gaps.mjs --all          扫描全部历史（慢）
 *   node tools/repair-5min-gaps.mjs --market=sh    只处理沪市
 *   node tools/repair-5min-gaps.mjs --codes=920634 只处理指定代码
 *
 * @module dsh-tdx/app/tools/repair-5min-gaps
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
/** 完整交易日的 48 个 5 分钟结束时刻（不含 13:00） */
const STD_MINUTES = [
  575, 580, 585, 590, 595, 600, 605, 610, 615, 620, 625, 630, 635, 640, 645,
  650, 655, 660, 665, 670, 675, 680, 685, 690,
  785, 790, 795, 800, 805, 810, 815, 820, 825, 830, 835, 840, 845, 850, 855,
  860, 865, 870, 875, 880, 885, 890, 895, 900,
];
const STD_SET = new Set(STD_MINUTES);
const MAX_RETRY = 2;
const OFFLINE_THRESHOLD = 5;
const OFFLINE_WAIT_MAX = 120000;
const LOG_EVERY = 500;
const PROGRESS_FILE = path.join(APP_DIR, 'records', 'repair-5min-gaps-progress.json');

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
    days: 60,
    all: false,
    status: false,
    dryRun: false,
    codes: null,
    quiet: false,
    // 并发连接数：瓶颈是等主站回包，多连接近似线性加速
    concurrency: 6,
  };
  for (const arg of argv) {
    if (arg === '--status') opt.status = true;
    else if (arg === '--dry-run') opt.dryRun = true;
    else if (arg === '--all') opt.all = true;
    else if (arg === '--quiet') opt.quiet = true;
    else if (arg.startsWith('--days=')) opt.days = Math.max(1, Number(arg.slice(7)));
    else if (arg.startsWith('--concurrency=')) {
      opt.concurrency = Math.max(1, Math.min(32, Number(arg.slice(14))));
    } else if (arg === '--serial') {
      opt.concurrency = 1;
    } else if (arg.startsWith('--market=')) {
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
    '修复 5 分钟数据的「日内缺口」',
    '',
    '用法：',
    '  node tools/repair-5min-gaps.mjs                 修复最近 60 天',
    '  node tools/repair-5min-gaps.mjs --status        只统计缺口，不下载',
    '  node tools/repair-5min-gaps.mjs --dry-run       试运行（不写盘）',
    '  node tools/repair-5min-gaps.mjs --days=120      扫描最近 120 天',
    '  node tools/repair-5min-gaps.mjs --all           扫描全部历史（慢）',
    '  node tools/repair-5min-gaps.mjs --market=sh     只处理沪市',
    '  node tools/repair-5min-gaps.mjs --codes=920634  只处理指定代码',
    '',
    '并发：',
    '  --concurrency=6   同时开几条连接（默认 6，上限 32）',
    '  --serial          等价于 --concurrency=1（串行，慢但最稳）',
    '',
    '判定：一个完整交易日应有 48 根 5 分钟 K 线（13:00 本来就没有）。',
    '缺任何一根，就从主站重新拉取该日并整日替换。',
    `进度文件：${PROGRESS_FILE}`,
  ].join('\n'));
}

/* ---------------------------------------------------------- 读写 .lc5 */

function decodeDate(zip) {
  const year = (zip >> 11) + 2004;
  const month = Math.trunc((zip % 2048) / 100);
  const day = (zip % 2048) % 100;
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return year * 10000 + month * 100 + day;
}

/**
 * 读取 .lc5 全部记录。
 * @param {string} file
 */
function readRecords(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RECORD_BYTES);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * RECORD_BYTES;
    const date = decodeDate(buf.readUInt16LE(off));
    if (date === null) continue;
    out.push({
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

/**
 * 编码为 .lc5 二进制。
 * @param {object[]} records
 */
function encodeRecords(records) {
  const buf = Buffer.alloc(records.length * RECORD_BYTES);
  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    const off = i * RECORD_BYTES;
    const year = Math.floor(r.date / 10000);
    const month = Math.floor((r.date % 10000) / 100);
    const day = r.date % 100;
    const zip = ((year - 2004) << 11) | (month * 100 + day);
    buf.writeUInt16LE(zip, off);
    buf.writeUInt16LE(r.minutes, off + 2);
    buf.writeFloatLE(r.open, off + 4);
    buf.writeFloatLE(r.high, off + 8);
    buf.writeFloatLE(r.low, off + 12);
    buf.writeFloatLE(r.close, off + 16);
    buf.writeFloatLE(r.amount ?? 0, off + 20);
    buf.writeUInt32LE(r.volume ?? 0, off + 24);
  }
  return buf;
}

/* ---------------------------------------------------------- 缺口分析 */

/**
 * 找出某只股票在指定日期范围内的残缺交易日。
 *
 * @param {object[]} records
 * @param {number} [keepDays] 只检查最近 N 个交易日；0/undefined 表示全部
 * @returns {{date:number, missing:number[], have:number}[]}
 */
function findGapDays(records, keepDays) {
  const byDay = new Map();
  for (const r of records) {
    let set = byDay.get(r.date);
    if (!set) { set = new Set(); byDay.set(r.date, set); }
    set.add(r.minutes);
  }

  const dates = [...byDay.keys()].sort((a, b) => a - b);
  const scanDates = keepDays && keepDays > 0 && dates.length > keepDays
    ? dates.slice(-keepDays)
    : dates;

  const gaps = [];
  for (const date of scanDates) {
    const set = byDay.get(date);
    const missing = STD_MINUTES.filter((m) => !set.has(m));
    if (missing.length > 0) gaps.push({ date, missing, have: set.size });
  }
  return gaps;
}

/* ---------------------------------------------------------- 主站数据 */

/** 主站 bar → 本地记录（过滤空占位） */
function fromServerBar(bar) {
  const date = Number(String(bar.date).replace(/-/g, ''));
  let minutes = bar.minutes;
  if (!Number.isFinite(minutes)) {
    const t = String(bar.time ?? '').trim();
    const m = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (m) minutes = Number(m[1]) * 60 + Number(m[2]);
  }
  if (!Number.isFinite(minutes)) return null;
  const volume = bar.volume ?? 0;
  const amount = bar.amount ?? 0;
  if (!(volume > 0) && !(amount > 0)) return null;
  return {
    date, minutes,
    open: bar.open, high: bar.high, low: bar.low, close: bar.close,
    amount, volume,
  };
}

/**
 * 用主站数据修复若干「缺口日」。
 *
 * ============================================================
 * 为什么不能只「补缺失的分钟」
 * ============================================================
 * 实测 2026-12-07（当天）本地数据的 bar 标注与主站/历史日不同：
 *   本地  ：无 11:30，多出一根 13:00
 *   主站  ：有 11:30，无 13:00
 *   历史日：有 11:30，无 13:00
 * 也就是「上午最后一根」在当天被标成了 13:00。
 * 只补 11:30 会变成 49 根（多出那根 13:00 仍在），标注仍不一致。
 *
 * 所以策略是：**整日替换**。
 *   · 主站当天根数 ≥ 本地 → 用主站整天覆盖（同时消除错标）
 *   · 否则 → 并集补充（主站也不全时尽量少丢数据）
 *
 * @param {object[]} local 本地全部记录
 * @param {object[]} serverRecords 主站记录（可能含非缺口日）
 * @param {number[]} gapDates 需要修复的交易日
 * @returns {{merged:object[], replaced:number, unioned:number, added:number, updated:number}}
 */
function repairGapDays(local, serverRecords, gapDates) {
  const gapSet = new Set(gapDates);

  // 主站按日分组
  const serverByDay = new Map();
  for (const r of serverRecords) {
    if (!gapSet.has(r.date)) continue;
    let list = serverByDay.get(r.date);
    if (!list) { list = []; serverByDay.set(r.date, list); }
    list.push(r);
  }

  // 本地按日分组
  const localByDay = new Map();
  for (const r of local) {
    let list = localByDay.get(r.date);
    if (!list) { list = []; localByDay.set(r.date, list); }
    list.push(r);
  }

  const out = [];
  let replaced = 0;
  let unioned = 0;

  for (const [date, localBars] of localByDay) {
    if (!gapSet.has(date)) { out.push(...localBars); continue; }
    const serverBars = serverByDay.get(date);
    if (!serverBars || serverBars.length === 0) { out.push(...localBars); continue; }

    // 主站这一天的分钟集合是否已覆盖全部 48 个标准时刻
    const serverMinutes = new Set(serverBars.map((b) => b.minutes));
    const complete = STD_MINUTES.every((m) => serverMinutes.has(m));

    if (complete || serverBars.length >= localBars.length) {
      // 整日替换
      out.push(...serverBars.map((r) => ({ ...r })));
      replaced += 1;
    } else {
      // 并集：保留本地 + 补主站独有的分钟
      const map = new Map();
      for (const r of localBars) map.set(r.minutes, r);
      for (const r of serverBars) map.set(r.minutes, r);
      out.push(...map.values());
      unioned += 1;
    }
  }

  // 主站有、本地整天缺失的缺口日（本地没有任何记录）
  for (const [date, serverBars] of serverByDay) {
    if (localByDay.has(date)) continue;
    out.push(...serverBars.map((r) => ({ ...r })));
    replaced += 1;
  }

  out.sort((a, b) => (a.date - b.date) || (a.minutes - b.minutes));

  // 统计净变化。
  // 注意：这里必须用 Map 做 O(n) 查找。早期版本对每条本地记录都 out.find() 一遍，
  // 2.4 万条 × 2.4 万条 = 5.7 亿次比较，单只股票就要几百毫秒，
  // 4657 只累计下来把「等网络」的时间完全盖住了。
  const before = new Set(local.map((r) => `${r.date}-${r.minutes}`));
  const afterMap = new Map();
  for (const r of out) afterMap.set(`${r.date}-${r.minutes}`, r);

  let added = 0;
  let updated = 0;
  for (const key of afterMap.keys()) if (!before.has(key)) added += 1;
  for (const b of local) {
    const hit = afterMap.get(`${b.date}-${b.minutes}`);
    // 价格取整到「厘」再比：float32 读出来是 10.420000076，主站是 10.42
    if (hit && (Math.round(hit.close * 1000) !== Math.round(b.close * 1000)
      || Math.round(hit.high * 1000) !== Math.round(b.high * 1000)
      || Math.round(hit.low * 1000) !== Math.round(b.low * 1000))) {
      updated += 1;
    }
  }

  return { merged: out, replaced, unioned, added, updated };
}

/* ---------------------------------------------------------- 进度 / 连接 */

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
  const { rest: kindRest, modes: kindModes } = splitKindArgs(process.argv.slice(2));
  const opt = parseArgs(kindRest);
  const accept = makeAccept(kindModes);

  console.log('='.repeat(70));
  console.log('修复 5 分钟数据的日内缺口');
  console.log('='.repeat(70));
  console.log(`模式：${opt.status ? '仅统计' : opt.dryRun ? '试运行（不写盘）' : '实际写入'}`);
  console.log(`市场：${opt.markets.join(',')}`);
  console.log(`品种：${describeKinds(kindModes)}（指数主站 K 线接口不兼容，已排除）`);
  console.log(`范围：${opt.all ? '全部历史' : `最近 ${opt.days} 个交易日`}`);
  console.log('');

  // 1. 扫描本地，找出有缺口的股票
  const affected = [];
  let scanned = 0;
  let totalGapDays = 0;
  let totalMissingBars = 0;
  const gapLenDist = new Map();

  for (const mk of opt.markets) {
    const def = MARKETS.find((m) => m.key === mk);
    const dir = path.join(opt.tdxHome, 'vipdoc', mk, 'fzline');
    let names;
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (!name.endsWith('.lc5')) continue;
      const code = name.slice(2, 8);
      if (!/^\d{6}$/.test(code)) continue;
      // 品种过滤：股票 + ETF（可转债/指数已排除，原因见 kinds-filter 注释）
      if (!accept(mk, code)) continue;
      if (opt.codes && !opt.codes.has(code)) continue;
      const file = path.join(dir, name);
      let records;
      try { records = readRecords(file); } catch { continue; }
      if (records.length < 100) continue;
      scanned += 1;

      const gaps = findGapDays(records, opt.all ? 0 : opt.days);
      if (gaps.length === 0) continue;

      const missingBars = gaps.reduce((s, g) => s + g.missing.length, 0);
      totalGapDays += gaps.length;
      totalMissingBars += missingBars;
      for (const g of gaps) {
        const k = g.missing.length <= 1 ? '1 根'
          : g.missing.length <= 3 ? '2~3 根'
            : g.missing.length <= 10 ? '4~10 根' : '>10 根';
        gapLenDist.set(k, (gapLenDist.get(k) ?? 0) + 1);
      }
      affected.push({
        market: mk, code, symbol: `${mk}${code}`, file, gaps, missingBars,
      });
    }
  }

  console.log(`扫描：${scanned} 只（其中有数据 ${scanned}）`);
  console.log(`有日内缺口的：${affected.length} 只（${(affected.length / Math.max(scanned, 1) * 100).toFixed(1)}%）`);
  console.log(`缺口交易日：${totalGapDays} 天   缺失 K 线：${totalMissingBars} 根`);
  if (gapLenDist.size > 0) {
    console.log('缺失根数分布：' + [...gapLenDist.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => `${k} ${v} 天`).join('，'));
  }
  console.log('');

  if (affected.length === 0) {
    console.log('✔ 没有发现日内缺口，无需修复');
    return;
  }

  // 按缺口严重程度排序，先修最严重的
  affected.sort((a, b) => b.missingBars - a.missingBars);

  // 2. 仅统计模式
  if (opt.status) {
    console.log('缺口最多的 20 只：');
    console.log('代码        缺口天数  缺失根数  最近缺口日期');
    for (const s of affected.slice(0, 20)) {
      const last = s.gaps[s.gaps.length - 1];
      console.log(`  ${s.symbol.padEnd(10)} ${String(s.gaps.length).padStart(6)} ${String(s.missingBars).padStart(8)}  ${last.date}（缺 ${last.missing.length} 根）`);
    }
    console.log('');
    console.log(`（加 --dry-run 可预览修复效果，不加参数则实际写入）`);
    return;
  }

  // 3. 联网修复（并发）
  //
  // 为什么这里值得并发：瓶颈是「等主站回包」，不是 CPU。
  // 实测单连接串行处理 4657 只耗时 57 分钟（0.73 秒/只），
  // 绝大部分时间在等网络，开 N 条连接可近似线性加速。
  const { BarsClient, PERIOD } = await import('../market-bars.js');
  const progress = loadProgress();

  const stats = {
    ok: 0, partial: 0, noFix: 0, rejected: 0, fail: 0,
    added: 0, updated: 0, fixedDays: 0,
  };
  const t0 = Date.now();
  const concurrency = Math.max(1, opt.concurrency);
  let cursor = 0;
  let finished = 0;

  /**
   * 修复单只股票。
   *
   * @param {object} client 该 worker 独占的连接
   * @param {object} s 缺口信息
   * @returns {Promise<boolean>} 是否算成功
   */
  async function repairOne(client, s) {
    const prog = `[${finished + 1}/${affected.length}]`;
    const oldestGap = s.gaps[0].date;

    // 修复时才读文件（扫描阶段不保留记录，避免几百万条对象撑爆内存）
    let records;
    try {
      records = readRecords(s.file);
    } catch (error) {
      stats.fail += 1;
      if (stats.fail <= 10) console.log(`${prog} ${s.symbol} ✘ 读取失败：${error.message}`);
      return false;
    }

    // 需要拉多少根：从最老缺口日到最新日期
    const allDates = [...new Set(records.map((r) => r.date))].sort((a, b) => a - b);
    const idx = allDates.indexOf(oldestGap);
    const tradingDaysBack = idx >= 0 ? allDates.length - idx : opt.days;
    const fetchCount = Math.min(23952, tradingDaysBack * 49 + 200);

    for (let attempt = 1; attempt <= MAX_RETRY; attempt += 1) {
      try {
        if (!(await ensureConnected(client, true))) throw new Error('无法连接主站（网络中断）');
        const marketId = MARKETS.find((m) => m.key === s.market).id;
        const bars = await client.fetchBars(marketId, s.code, {
          category: PERIOD.MIN5, count: fetchCount,
        });
        if (!bars || bars.length === 0) throw new Error('主站返回空');

        const serverRecords = bars.map(fromServerBar).filter((r) => r !== null);
        // 空占位：这类标的确实没有成交（从未交易/已退市 ETF 常见），
        // 归为「无解」而不是「失败」——不是工具或网络的问题。
        if (serverRecords.length === 0) {
          stats.noFix += 1;
          progress.items[s.symbol] = {
            status: 'no-fix', gaps: s.gaps.length, note: 'server-placeholder-only',
            at: new Date().toISOString(),
          };
          if (!opt.quiet) console.log(`${prog} ${s.symbol} ○ 主站只有空占位（无成交）`);
          return true;
        }

        // 只保留缺口日期范围内的主站记录
        const gapDates = new Set(s.gaps.map((g) => g.date));
        const relevant = serverRecords.filter((r) => gapDates.has(r.date));
        if (relevant.length === 0) {
          stats.noFix += 1;
          progress.items[s.symbol] = {
            status: 'no-fix', gaps: s.gaps.length, at: new Date().toISOString(),
          };
          if (!opt.quiet) console.log(`${prog} ${s.symbol} ○ 主站也没有这些数据（可能停牌）`);
          return true;
        }

        const { merged, added, updated } = repairGapDays(
          records, relevant, s.gaps.map((g) => g.date),
        );

        // 重新统计剩余缺口
        const remaining = findGapDays(merged, opt.all ? 0 : opt.days);
        const fixedCount = s.gaps.length - remaining.length;

        // 一个缺口都没修好 → 不写盘。
        // 否则「主站也缺那几个 5 分钟」的股票每次运行都会被整日覆盖一遍
        // （实测 367 只、每次改写 4.7 万根），既慢又无意义。
        if (fixedCount === 0 && !opt.dryRun) {
          stats.noFix += 1;
          progress.items[s.symbol] = {
            status: 'no-fix', gaps: s.gaps.length,
            note: 'server-data-same', at: new Date().toISOString(),
          };
          if (!opt.quiet) console.log(`${prog} ${s.symbol} ○ 主站数据也无法减少缺口（无成交窗口）`);
          return true;
        }

        if (opt.dryRun) {
          if (!opt.quiet) {
            console.log(`${prog} ${s.symbol} ○ 可修 ${fixedCount}/${s.gaps.length} 天，新增 ${added} 根`);
          }
          stats.ok += 1;
          stats.added += added;
          stats.fixedDays += fixedCount;
          if (remaining.length > 0) stats.partial += 1;
          return true;
        }

        const tmp = `${s.file}.tmp`;
        fs.writeFileSync(tmp, encodeRecords(merged));
        // 回读校验
        const verify = readRecords(tmp);
        if (verify.length !== merged.length) {
          fs.unlinkSync(tmp);
          throw new Error(`写入校验失败：${verify.length} != ${merged.length}`);
        }
        fs.renameSync(tmp, s.file);

        stats.ok += 1;
        stats.added += added;
        stats.updated += updated;
        stats.fixedDays += fixedCount;
        if (remaining.length > 0) stats.partial += 1;

        progress.items[s.symbol] = {
          status: remaining.length === 0 ? 'done' : 'partial',
          gaps: s.gaps.length, fixed: fixedCount, remaining: remaining.length,
          added, updated, at: new Date().toISOString(),
        };
        if (!opt.quiet) {
          console.log(`${prog} ${s.symbol} ✔ 修好 ${fixedCount}/${s.gaps.length} 天`
            + `（+${added} 根）${remaining.length > 0 ? ` 仍缺 ${remaining.length} 天` : ''}`);
        }
        return true;
      } catch (error) {
        const msg = String(error.message ?? '');
        if (/K线请求被拒绝|BARS_REJECTED/i.test(msg)) {
          stats.rejected += 1;
          progress.items[s.symbol] = { status: 'rejected', detail: msg, at: new Date().toISOString() };
          if (stats.rejected <= 10) console.log(`${prog} ${s.symbol} ⊘ 主站拒绝`);
          return true;
        }
        if (/校验失败/.test(msg)) break;
        if (/stream was destroyed|socket|ECONN|EPIPE|reset|timeout|无法连接/i.test(msg)) {
          try { client.destroy(); } catch { /* 忽略 */ }
          await ensureConnected(client, true);
          continue;
        }
        if (attempt < MAX_RETRY) {
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        } else {
          stats.fail += 1;
          progress.items[s.symbol] = { status: 'failed', detail: msg, at: new Date().toISOString() };
          if (stats.fail <= 10) console.log(`${prog} ${s.symbol} ✘ ${msg}`);
          return false;
        }
      }
    }

    stats.fail += 1;
    progress.items[s.symbol] = { status: 'failed', detail: '重试耗尽', at: new Date().toISOString() };
    if (stats.fail <= 10) console.log(`${prog} ${s.symbol} ✘ 重试耗尽`);
    return false;
  }

  /**
   * worker：独占一条连接，从共享队列里取任务。
   * @param {number} workerId
   */
  async function worker(workerId) {
    const client = new BarsClient();
    try {
      await client.connect();
    } catch (error) {
      console.log(`  worker${workerId} 连接失败：${error.message}`);
      return;
    }
    try {
      for (;;) {
        const index = cursor;
        cursor += 1;
        if (index >= affected.length) break;
        const s = affected[index];
        try {
          await repairOne(client, s);
        } catch (error) {
          stats.fail += 1;
          if (stats.fail <= 10) console.log(`  ${s.symbol} ✘ ${error.message}`);
        }
        finished += 1;
        if (finished % LOG_EVERY === 0) {
          saveProgress(progress);
          console.log(`  修复进度 ${finished}/${affected.length}`
            + `（成功 ${stats.ok}，无解 ${stats.noFix}，拒绝 ${stats.rejected}，失败 ${stats.fail}，`
            + `已补 ${stats.added} 根，耗时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
        }
      }
    } finally {
      try { client.destroy(); } catch { /* 忽略 */ }
    }
  }

  console.log(`  并发：${concurrency} 条连接`);
  await Promise.all(Array.from({ length: concurrency }, (_, k) => worker(k)));

  saveProgress(progress);

  console.log('');
  console.log('='.repeat(70));
  let line = `完成：成功 ${stats.ok}，主站也无数据 ${stats.noFix}`;
  if (stats.rejected > 0) line += `，主站拒绝 ${stats.rejected}`;
  if (stats.fail > 0) line += `，失败 ${stats.fail}`;
  console.log(line);
  console.log(`修好缺口交易日：${stats.fixedDays} 天`);
  if (stats.partial > 0) console.log(`仍有残留缺口：${stats.partial} 只（主站数据也不全）`);
  console.log(`新增 K 线：${stats.added.toLocaleString()} 根`);
  console.log(`更新 K 线：${stats.updated.toLocaleString()} 根`);
  console.log(`耗时：${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  if (stats.noFix > 0) {
    console.log('');
    console.log(`ℹ️ ${stats.noFix} 只主站也没有缺口日的数据（长期停牌 / 当天真的只有那么多成交），不是工具问题。`);
  }
  console.log('='.repeat(70));
}

main().catch((error) => {
  console.error('');
  console.error('出错：', error.message);
  process.exit(1);
});
