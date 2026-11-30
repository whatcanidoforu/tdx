/**
 * 完整回测 —— 验证所有策略组合的实际效果
 *
 * ============================================================
 * 名词定义（严格）
 * ============================================================
 * 买入价 = 信号拐点那根 15 分钟 K 线的收盘价
 * T日    = 买入日
 * T+1    = 买入日的下一个交易日
 *
 * 收益口径（全部相对买入价）：
 *   T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 *   T+1开盘卖%   = (T+1日开盘价 − 买入价) / 买入价 × 100
 *   T+1收盘卖%   = (T+1日收盘价 − 买入价) / 买入价 × 100
 *
 * 亏损口径：
 *   A亏损 = T+1最高收益% < 0     （次日最高都没超过买价）
 *   B亏损 = T+1开盘卖% < 0       （次日竞价卖会亏）
 *   C亏损 = T+1收盘卖% < 0       （持一天会亏）
 *
 * ============================================================
 * 待回测的策略组合
 * ============================================================
 *   S0 基准：原始条件的全部信号
 *   S1 剔除日线负面状态（--avoid-negative-state）
 *   S2 只保留日线双下降减速
 *   S3 跌幅S级（跌幅≥2.24% 且 连涨1天）
 *   S4 跌幅S级 + 剔除负面状态
 *   S5 剔除负面状态 + 只看跌幅最优20%
 *   S6 日线双下降减速 + 跌幅S级
 */
import fs from 'node:fs';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const RB = 32;

function decodeZipDate(zip) {
  const y = (zip >> 11) + 2004;
  const m = Math.trunc((zip % 2048) / 100);
  const d = (zip % 2048) % 100;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return y * 10000 + m * 100 + d;
}

function readDay(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RB);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * RB;
    const date = buf.readUInt32LE(off);
    if (date < 19900101 || date > 21001231) continue;
    out.push({
      date,
      open: buf.readUInt32LE(off + 4) / 100,
      high: buf.readUInt32LE(off + 8) / 100,
      low: buf.readUInt32LE(off + 12) / 100,
      close: buf.readUInt32LE(off + 16) / 100,
    });
  }
  return out.sort((a, b) => a.date - b.date);
}

function readLc5(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RB);
  const byDay = new Map();
  for (let i = 0; i < n; i += 1) {
    const off = i * RB;
    const date = decodeZipDate(buf.readUInt16LE(off));
    if (!date) continue;
    const o = buf.readFloatLE(off + 4);
    const h = buf.readFloatLE(off + 8);
    const l = buf.readFloatLE(off + 12);
    const c = buf.readFloatLE(off + 16);
    if (!(o > 0 && h > 0 && l > 0 && c > 0)) continue;
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push({ mins: buf.readUInt16LE(off + 2), open: o, high: h, low: l, close: c });
  }
  for (const arr of byDay.values()) arr.sort((a, b) => a.mins - b.mins);
  return byDay;
}

function ema(values, n) {
  const a = 2 / (n + 1);
  const out = new Array(values.length).fill(NaN);
  let prev = NaN;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    prev = Number.isFinite(prev) ? prev + a * (v - prev) : v;
    out[i] = prev;
  }
  return out;
}

function calcInd(bars) {
  const n = bars.length;
  const hj7 = bars.map((b) => (2 * b.close + b.high + b.low) / 4);
  const hj8 = new Array(n).fill(NaN);
  const hj9 = new Array(n).fill(NaN);
  for (let i = 12; i < n; i += 1) {
    let lo = Infinity; let hi = -Infinity;
    for (let k = i - 12; k <= i; k += 1) { lo = Math.min(lo, bars[k].low); hi = Math.max(hi, bars[k].high); }
    hj8[i] = lo; hj9[i] = hi;
  }
  const ratio = new Array(n).fill(NaN);
  for (let i = 0; i < n; i += 1) {
    const d = hj9[i] - hj8[i];
    if (!Number.isFinite(d)) continue;
    ratio[i] = d === 0 ? 50 : ((hj7[i] - hj8[i]) / d) * 100;
  }
  const hj10 = ema(ratio, 13);
  const closes = bars.map((b) => b.close);
  const e12 = ema(closes, 12);
  const e26 = ema(closes, 26);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = ema(dif, 9);
  const macd = dif.map((v, i) => 2 * (v - dea[i]));
  return { hj10, macd };
}

function judgeState(v1, v2, v3) {
  if (!Number.isFinite(v1) || !Number.isFinite(v2) || !Number.isFinite(v3)) return null;
  const d1 = v2 - v1;
  const d2 = v3 - v2;
  if (Math.abs(d1) < 1e-9 && Math.abs(d2) < 1e-9) return '持平';
  if (d1 > 0) return d2 > d1 ? '上升加速' : '上升减速';
  if (d1 < 0) return d2 < d1 ? '下降加速' : '下降减速';
  if (d2 > 0) return '上升加速';
  if (d2 < 0) return '下降加速';
  return '持平';
}

/* ---------------------------------------------------------- 读信号 */

const dir = process.argv[2] ?? '_new';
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

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const lines = fs.readFileSync(`${dir}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const header = parseCsv(lines[0]);
const idx = (n) => header.indexOf(n);

const signals = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const raw = (c[idx('代码')] ?? '').trim();
  const mm = /^([a-z]{2})(\d{6})$/.exec(raw);
  if (!mm) continue;
  const dt = /(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/.exec(c[idx('买入时间')] ?? '');
  if (!dt) continue;
  const num = (name) => {
    const v = c[idx(name)];
    const x = Number(v);
    return v === '' || !Number.isFinite(x) ? null : x;
  };
  signals.push({
    market: mm[1], code: mm[2],
    dateStr: `${dt[1]}${dt[2]}${dt[3]}`,
    date: Number(dt[1] + dt[2] + dt[3]),
    year: dt[1],
    hm: `${dt[4]}:${dt[5]}`,
    t1: num('T+1最高收益%'),
    t1open: num('T+1开盘卖%'),
    t1close: num('T+1收盘卖%'),
    drop: num('价格跌幅%'),
    upDays: num('连涨天数'),
    grade: c[idx('跌幅评级')],
    dayHj10State: c[idx('日线HJ10态')],
    dayMacdState: c[idx('日线MACD态')],
    negState: c[idx('负面状态')],
  });
}

console.log(`信号数：${signals.length}\n`);

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

function evaluate(subset, label) {
  const valid = subset.filter((r) => r.t1 !== null);
  if (valid.length === 0) return null;
  const a = valid.filter((r) => r.t1 < 0).length;
  const bK = valid.filter((r) => r.t1open !== null);
  const b = bK.filter((r) => r.t1open < 0).length;
  const cK = valid.filter((r) => r.t1close !== null);
  const c = cK.filter((r) => r.t1close < 0).length;
  const ys = valid.map((r) => r.t1);
  return {
    label,
    n: valid.length,
    aRate: (a / valid.length) * 100,
    bRate: bK.length ? (b / bK.length) * 100 : null,
    cRate: cK.length ? (c / cK.length) * 100 : null,
    mean: mean(ys),
    median: med(ys),
    win: (ys.filter((y) => y > 0).length / ys.length) * 100,
    gt3: (ys.filter((y) => y >= 3).length / ys.length) * 100,
    gt5: (ys.filter((y) => y >= 5).length / ys.length) * 100,
  };
}

// 跌幅最优20%阈值
const drops = signals.map((r) => r.drop).filter((v) => v !== null).sort((a, b) => a - b);
const q20 = drops[Math.floor(drops.length * 0.2)];

const STRATEGIES = [
  { label: 'S0 基准（全部信号）', test: () => true },
  { label: 'S1 剔除日线负面状态', test: (r) => !r.negState },
  { label: 'S2 只保留日线双下降减速', test: (r) => r.dayHj10State === '下降减速' && r.dayMacdState === '下降减速' },
  { label: 'S3 跌幅S级', test: (r) => r.grade === 'S' },
  { label: 'S4 跌幅S级 + 剔除负面状态', test: (r) => r.grade === 'S' && !r.negState },
  { label: 'S5 剔除负面 + 跌幅最优20%', test: (r) => !r.negState && r.drop !== null && r.drop <= q20 },
  { label: 'S6 日线双下降减速 + 跌幅S级', test: (r) => r.dayHj10State === '下降减速' && r.dayMacdState === '下降减速' && r.grade === 'S' },
];

const out = [];
const add = (x) => { out.push(x); console.log(x); };

const base = evaluate(signals, 'S0');

add('='.repeat(120));
add(`完整回测（${signals.length} 条信号，2024-11 ~ 2026-11）`);
add('='.repeat(120));
add('');
add('收益口径：全部相对「买入价」= 信号拐点那根 15 分钟 K 线的收盘价');
add('  T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100');
add('亏损口径：');
add('  A = T+1最高收益% < 0（次日最高都没超过买价）');
add('  B = T+1开盘卖% < 0  （次日竞价卖会亏）');
add('  C = T+1收盘卖% < 0  （持一天会亏）');
add('');
add(`跌幅最优20%阈值：${q20.toFixed(2)}%`);
add('');

add('='.repeat(120));
add('策略对比');
add('='.repeat(120));
add('');
add('策略                              样本    A亏损率  B亏损率  C亏损率   收益均值  中位   胜率  ≥3%   ≥5%');
add('-'.repeat(120));

const results = [];
for (const st of STRATEGIES) {
  const subset = signals.filter(st.test);
  const r = evaluate(subset, st.label);
  if (!r) continue;
  results.push(r);
  add(`${st.label.padEnd(32)}${String(r.n).padStart(6)}`
    + `${r.aRate.toFixed(2).padStart(8)}%${(r.bRate ?? 0).toFixed(2).padStart(8)}%${(r.cRate ?? 0).toFixed(2).padStart(8)}%`
    + `${r.mean.toFixed(2).padStart(10)}%${r.median.toFixed(2).padStart(7)}%${r.win.toFixed(0).padStart(6)}%`
    + `${r.gt3.toFixed(0).padStart(6)}%${r.gt5.toFixed(0).padStart(6)}%`);
}
add('');

// ============================================================
// 分年度
// ============================================================
add('='.repeat(120));
add('分年度表现');
add('='.repeat(120));
add('');
for (const st of STRATEGIES) {
  add(`--- ${st.label} ---`);
  add('年份   样本   A亏损率  B亏损率  C亏损率  收益均值  胜率');
  for (const y of ['2024', '2025', '2026']) {
    const sub = signals.filter((r) => r.year === y && st.test(r));
    const r = evaluate(sub, `${st.label} ${y}`);
    if (!r || r.n < 10) continue;
    add(`${y}${String(r.n).padStart(7)}${r.aRate.toFixed(2).padStart(9)}%${(r.bRate ?? 0).toFixed(2).padStart(9)}%`
      + `${(r.cRate ?? 0).toFixed(2).padStart(9)}%${r.mean.toFixed(2).padStart(10)}%${r.win.toFixed(0).padStart(6)}%`);
  }
  add('');
}

// ============================================================
// 相对基准的改善
// ============================================================
add('='.repeat(120));
add('相对基准（S0）的改善幅度');
add('='.repeat(120));
add('');
add('策略                              样本变化     A亏损改善  B亏损改善  C亏损改善   收益变化  胜率变化');
add('-'.repeat(120));
for (const r of results.slice(1)) {
  const dA = r.aRate - base.aRate;
  const dB = r.bRate - base.bRate;
  const dC = r.cRate - base.cRate;
  const dMean = r.mean - base.mean;
  const dWin = r.win - base.win;
  const retain = (r.n / base.n) * 100;
  add(`${r.label.padEnd(32)}${retain.toFixed(1).padStart(8)}%`
    + `${(dA >= 0 ? '+' : '') + dA.toFixed(2)}%`.padStart(12)
    + `${(dB >= 0 ? '+' : '') + dB.toFixed(2)}%`.padStart(11)
    + `${(dC >= 0 ? '+' : '') + dC.toFixed(2)}%`.padStart(11)
    + `${(dMean >= 0 ? '+' : '') + dMean.toFixed(2)}%`.padStart(11)
    + `${(dWin >= 0 ? '+' : '') + dWin.toFixed(1)}%`.padStart(11));
}
add('');

fs.writeFileSync('backtest-summary-report.txt', out.join('\n'), 'utf8');
console.log('报告：backtest-summary-report.txt');
