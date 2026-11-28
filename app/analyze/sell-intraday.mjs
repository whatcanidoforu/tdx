/**
 * 次日卖点精细分析：9:30 ~ 10:00 逐 5 分钟
 *
 * 用 .lc5 原始 5 分钟数据（15 分钟数据粒度太粗，只有 9:45/10:00 两点）。
 *
 * 方法：
 *   1. 读扫描结果 CSV，取 symbol / 买入日期 / 买入价
 *   2. 对每个信号，读该股的 .lc5
 *   3. 找到 T+1 日（下一个交易日）
 *   4. 取 T+1 各 5 分钟时点的收盘价作为卖出价
 *   5. 算相对买入价的收益
 *
 * 用法：
 *   node analyze/sell-intraday.mjs <扫描结果目录>
 */
import fs from 'node:fs';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const RECORD_BYTES = 32;

const dir = process.argv[2] ?? 'sell';
if (!fs.existsSync(dir)) {
  console.error(`目录不存在：${dir}`);
  process.exit(1);
}

/* ---------------------------------------------------------- 解析 CSV */

function parseCsv(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}

function loadSignals(dirPath) {
  const files = fs.readdirSync(dirPath).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
  if (files.length === 0) throw new Error('没有 CSV');
  const txt = fs.readFileSync(path.join(dirPath, files[0]), 'utf8').replace(/^\uFEFF/, '');
  const lines = txt.split(/\r?\n/).filter(Boolean);
  const header = parseCsv(lines[0]);
  const idx = (n) => header.indexOf(n);
  const C = {
    code: idx('代码'), name: idx('名称'),
    buyTime: idx('买入时间'), buyPrice: idx('买入价'),
    sOpen: idx('信号距开盘%'),
  };
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const c = parseCsv(lines[i]);
    const m = /(\d{4}-\d{2}-\d{2})/.exec(c[C.buyTime] ?? '');
    if (!m) continue;
    const buyDate = m[1].replace(/-/g, '');
    const buyPrice = Number(c[C.buyPrice]);
    if (!Number.isFinite(buyPrice) || buyPrice <= 0) continue;
    const rawCode = (c[C.code] ?? '').trim();
    // 代码列可能是「sz000957」或纯「000957」
    const mm2 = /^([a-z]{2})(\d{6})$/.exec(rawCode);
    let market = null;
    let code = null;
    if (mm2) {
      market = mm2[1];
      code = mm2[2];
    } else if (/^\d{6}$/.test(rawCode)) {
      code = rawCode;
      market = marketOf(code);
    }
    if (!market || !code) continue;
    rows.push({
      market, code, name: c[C.name],
      buyDate, buyPrice,
      sOpen: Number(c[C.sOpen]),
    });
  }
  return rows;
}

/* ---------------------------------------------------------- 读 lc5 */

function decodeZipDate(zip) {
  const y = (zip >> 11) + 2004;
  const m = Math.trunc((zip % 2048) / 100);
  const d = (zip % 2048) % 100;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`;
}

function marketOf(code) {
  if (/^(60|68|51|58|11|13)/.test(code)) return 'sh';
  if (/^(00|30|15|12|16)/.test(code)) return 'sz';
  if (/^(43|83|87|92)/.test(code)) return 'bj';
  return null;
}

/** 读 .lc5，返回 Map<date, [{time, open, close}]>（按时间升序）。 */
function readLc5ByDay(file) {
  let raw;
  try { raw = fs.readFileSync(file); } catch { return null; }
  const n = Math.floor(raw.length / RECORD_BYTES);
  if (n === 0) return null;
  const byDay = new Map();
  for (let i = 0; i < n; i += 1) {
    const off = i * RECORD_BYTES;
    const date = decodeZipDate(raw.readUInt16LE(off));
    if (!date) continue;
    const minutes = raw.readUInt16LE(off + 2);
    const open = raw.readFloatLE(off + 4);
    const close = raw.readFloatLE(off + 16);
    if (!(close > 0)) continue;
    const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
    const mm = String(minutes % 60).padStart(2, '0');
    const time = `${hh}:${mm}`;
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push({ time, open, close });
  }
  for (const arr of byDay.values()) arr.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  return byDay;
}

/* ---------------------------------------------------------- 主流程 */

// 目标卖点（早盘 9:30~10:00 + 几个参考点）
const SELL_POINTS = [
  '09:30', '09:35', '09:40', '09:45', '09:50', '09:55',
  '10:00', '10:30', '11:00', '11:30', '14:00', '15:00',
];

const signals = loadSignals(dir);
console.log(`信号数：${signals.length}\n`);

const lc5Cache = new Map();
const records = [];   // 每个信号一行：各卖点收益
let missing = 0;

for (const sig of signals) {
  const market = sig.market;
  if (!market) { missing += 1; continue; }
  const file = path.join(TDX, 'vipdoc', market, 'fzline', `${market}${sig.code}.lc5`);
  if (!lc5Cache.has(file)) lc5Cache.set(file, readLc5ByDay(file));
  const byDay = lc5Cache.get(file);
  if (!byDay) { missing += 1; continue; }

  const dates = [...byDay.keys()].sort();
  const pos = dates.indexOf(sig.buyDate);
  if (pos < 0 || pos + 1 >= dates.length) { missing += 1; continue; }
  const nextDay = dates[pos + 1];
  const bars = byDay.get(nextDay);
  if (!bars || bars.length === 0) { missing += 1; continue; }

  // 开盘价 = 第一根 5 分钟的 open（需要单独读，这里用第一根 close 近似不够）
  // 改为：直接重新读一次开盘价
  const row = { code: sig.code, buyDate: sig.buyDate, nextDay, sOpen: sig.sOpen, sells: {} };

  for (const tp of SELL_POINTS) {
    if (tp === '09:30') {
      // 开盘价 = 第一根 5 分钟 K 线的 open（集合竞价结果）
      const first = bars[0];
      row.sells['09:30'] = ((first.open - sig.buyPrice) / sig.buyPrice) * 100;
      continue;
    }
    // 找到该时点或之前最近的 bar 的 close
    let best = null;
    for (const b of bars) {
      if (b.time <= tp) best = b; else break;
    }
    if (best) {
      row.sells[tp] = ((best.close - sig.buyPrice) / sig.buyPrice) * 100;
    } else {
      row.sells[tp] = null;
    }
  }
  records.push(row);
}

console.log(`成功匹配：${records.length} 条（缺失 ${missing}）\n`);
if (records.length === 0) process.exit(1);

/* ---------------------------------------------------------- 统计 */

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const stat = (arr) => {
  const v = arr.filter((x) => x !== null && Number.isFinite(x));
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return {
    n: v.length, mean: mean(v), median: s[Math.floor(s.length / 2)],
    win: (v.filter((x) => x > 0).length / v.length) * 100,
    lt0: (v.filter((x) => x < 0).length / v.length) * 100,
    gt3: (v.filter((x) => x >= 3).length / v.length) * 100,
  };
};

console.log('='.repeat(92));
console.log('次日早盘卖点分析（用 5 分钟 K 线收盘价卖出）');
console.log('='.repeat(92));
console.log(`${'卖点'.padEnd(10)}${'样本'.padStart(8)}${'平均'.padStart(9)}${'中位'.padStart(9)}`
  + `${'胜率'.padStart(8)}${'亏损率'.padStart(9)}${'≥3%占'.padStart(9)}`);
console.log('-'.repeat(92));

const results = [];
for (const tp of SELL_POINTS) {
  const s = stat(records.map((r) => r.sells[tp]));
  if (!s) continue;
  results.push({ tp, ...s });
  console.log(`${tp.padEnd(10)}${String(s.n).padStart(8)}`
    + `${s.mean.toFixed(2).padStart(8)}%${s.median.toFixed(2).padStart(8)}%`
    + `${s.win.toFixed(0).padStart(7)}%${s.lt0.toFixed(0).padStart(8)}%`
    + `${s.gt3.toFixed(0).padStart(8)}%`);
}
console.log('');

/* ---------------------------------------------------------- 最优卖点 */

console.log('='.repeat(92));
console.log('【1】逐日看：哪一刻卖出最好');
console.log('='.repeat(92));
// 对每条记录，找出收益最高的时点
const bestCount = new Map();
for (const r of records) {
  let bestTp = null; let bestV = -Infinity;
  for (const [tp, v] of Object.entries(r.sells)) {
    if (v !== null && Number.isFinite(v) && v > bestV) { bestV = v; bestTp = tp; }
  }
  if (bestTp) bestCount.set(bestTp, (bestCount.get(bestTp) ?? 0) + 1);
}
console.log('最优卖点分布（单条信号里收益最高的时点）：');
for (const [tp, c] of [...bestCount.entries()].sort((a, b) => b[1] - a[1])) {
  const pct = (c / records.length) * 100;
  console.log(`  ${tp}  ${String(c).padStart(5)} 条  ${pct.toFixed(1).padStart(5)}%  ${'█'.repeat(Math.round(pct))}`);
}
console.log('');

/* ---------------------------------------------------------- 排序 */

console.log('='.repeat(92));
console.log('【2】按平均收益排序');
console.log('='.repeat(92));
const ranked = [...results].sort((a, b) => b.mean - a.mean);
ranked.forEach((r, i) => {
  console.log(`  ${i + 1}. ${r.tp.padEnd(8)} ${r.mean.toFixed(2).padStart(6)}%  胜率 ${r.win.toFixed(0).padStart(3)}%  亏损率 ${r.lt0.toFixed(0).padStart(3)}%`);
});
console.log('');

/* ---------------------------------------------------------- 实用策略 */

console.log('='.repeat(92));
console.log('【3】实用策略对比');
console.log('='.repeat(92));
const best = ranked[0];

// 策略A：09:35 全卖（开盘后第一根 5 分钟结束）
const s0935 = stat(records.map((r) => r.sells['09:35']));
// 策略B：09:45 全卖
const s0945 = stat(records.map((r) => r.sells['09:45']));
// 策略C：10:00 全卖
const s1000 = stat(records.map((r) => r.sells['10:00']));
// 策略D：09:35 一半 + 最优时点一半
const sHalf = stat(records.map((r) => {
  const a = r.sells['09:35']; const b = r.sells[best.tp];
  if (a === null || b === null) return null;
  return (a + b) / 2;
}));
// 策略E：09:45 一半 + 15:00 一半
const sHalfLate = stat(records.map((r) => {
  const a = r.sells['09:45']; const b = r.sells['15:00'];
  if (a === null || b === null) return null;
  return (a + b) / 2;
}));

console.log(`${'策略'.padEnd(30)}${'样本'.padStart(8)}${'平均'.padStart(9)}${'中位'.padStart(9)}${'胜率'.padStart(8)}`);
console.log('-'.repeat(92));
for (const [label, s] of [
  ['A. 09:35 全卖', s0935],
  ['B. 09:45 全卖', s0945],
  ['C. 10:00 全卖', s1000],
  [`D. 09:35 一半 + ${best.tp} 一半`, sHalf],
  ['E. 09:45 一半 + 15:00 一半', sHalfLate],
]) {
  if (!s) continue;
  console.log(`${label.padEnd(30)}${String(s.n).padStart(8)}`
    + `${s.mean.toFixed(2).padStart(8)}%${s.median.toFixed(2).padStart(8)}%${s.win.toFixed(0).padStart(7)}%`);
}
console.log('');

/* ---------------------------------------------------------- 分信号质量 */

console.log('='.repeat(92));
console.log('【4】信号新鲜度分组后，最优卖点是否变化');
console.log('='.repeat(92));
const fresh = records.filter((r) => Number.isFinite(r.sOpen) && r.sOpen < 0);
const stale = records.filter((r) => Number.isFinite(r.sOpen) && r.sOpen >= 0);
for (const [label, sub] of [['新鲜组（距开盘<0%）', fresh], ['偏旧组（距开盘≥0%）', stale]]) {
  if (sub.length < 20) continue;
  console.log(`\n${label}（n=${sub.length}）`);
  const subRes = [];
  for (const tp of ['09:35', '09:40', '09:45', '09:50', '09:55', '10:00', '10:30', '15:00']) {
    const s = stat(sub.map((r) => r.sells[tp]));
    if (s) subRes.push({ tp, ...s });
  }
  for (const r of subRes) {
    console.log(`  ${r.tp}  平均 ${r.mean.toFixed(2).padStart(6)}%  胜率 ${r.win.toFixed(0).padStart(3)}%`);
  }
  const bestSub = [...subRes].sort((a, b) => b.mean - a.mean)[0];
  console.log(`  → 最优：${bestSub.tp}（${bestSub.mean.toFixed(2)}%）`);
}

/* ---------------------------------------------------------- 早盘走势 */

console.log('');
console.log('='.repeat(92));
console.log('【5】早盘走势：开盘后是涨还是跌');
console.log('='.repeat(92));
// 相邻 5 分钟的涨跌
const pairs = [['09:35', '09:40'], ['09:40', '09:45'], ['09:45', '09:50'], ['09:50', '09:55'], ['09:55', '10:00']];
for (const [a, b] of pairs) {
  const diffs = records
    .map((r) => (r.sells[a] !== null && r.sells[b] !== null ? r.sells[b] - r.sells[a] : null))
    .filter((x) => x !== null);
  if (diffs.length === 0) continue;
  const m = mean(diffs);
  const up = diffs.filter((x) => x > 0).length;
  console.log(`  ${a} → ${b}  平均变化 ${m >= 0 ? '+' : ''}${m.toFixed(3)}%  `
    + `上涨占比 ${((up / diffs.length) * 100).toFixed(0)}%`);
}
console.log('');
const openTo10 = records
  .map((r) => (r.sells['09:35'] !== null && r.sells['10:00'] !== null ? r.sells['10:00'] - r.sells['09:35'] : null))
  .filter((x) => x !== null);
if (openTo10.length) {
  console.log(`  整体：09:35 → 10:00 平均 ${mean(openTo10) >= 0 ? '+' : ''}${mean(openTo10).toFixed(2)}%`);
}
