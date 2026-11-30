/**
 * 验证：HJ10 绝对值 vs T+1 收益的关系
 *
 * 上一轮发现「HJ10>20」的双向稳定性 99.6%，
 * 但必须确认它是否真的有预测力——否则稳定但无用。
 *
 * 目标变量：y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 *           买入价 = 信号拐点那根 15 分钟 K 线的收盘价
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

function emaSeries(values, n) {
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

function dailyIndicators(bars) {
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
  const hj10 = emaSeries(ratio, 13);
  const closes = bars.map((b) => b.close);
  const e12 = emaSeries(closes, 12);
  const e26 = emaSeries(closes, 26);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = emaSeries(dif, 9);
  const macd = dif.map((v, i) => 2 * (v - dea[i]));
  return { hj10, macd };
}

/* ---------------------------------------------------------- 主流程 */

const dir = process.argv[2] ?? 'st1';
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const txt = fs.readFileSync(`${dir}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '');
const lines = txt.split(/\r?\n/).filter(Boolean);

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

const header = parseCsv(lines[0]);
const idx = (n) => header.indexOf(n);
const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const n = (name) => {
    const v = c[idx(name)];
    const x = Number(v);
    return v === '' || !Number.isFinite(x) ? null : x;
  };
  const t1 = n('T+1最高收益%');
  if (t1 === null) continue;
  const rawCode = (c[idx('代码')] ?? '').trim();
  const mm = /^([a-z]{2})(\d{6})$/.exec(rawCode);
  if (!mm) continue;
  rows.push({
    market: mm[1], code: mm[2],
    date: (c[idx('买入时间')] ?? '').slice(0, 10).replace(/-/g, ''),
    t1,
    hj10_T: n('日线HJ10_T'),
    hj10_delta: n('日线HJ10_T减T1'),
    macd_T: n('日线MACD_T'),
    macd_delta: n('日线MACD_T减T1'),
  });
}

console.log(`信号数：${rows.length}\n`);

// 补算缺失的指标（从日线文件重新读）
const cache = new Map();
function getDaily(market, code, date) {
  const key = `${market}${code}`;
  if (!cache.has(key)) {
    const f = path.join(TDX, 'vipdoc', market, 'lday', `${market}${code}.day`);
    if (!fs.existsSync(f)) { cache.set(key, null); return null; }
    try {
      const bars = readDay(f);
      const { hj10, macd } = dailyIndicators(bars);
      cache.set(key, { bars, hj10, macd });
    } catch { cache.set(key, null); return null; }
  }
  const d = cache.get(key);
  if (!d) return null;
  const di = d.bars.findIndex((b) => b.date === date);
  if (di < 0) return null;
  return { hj10: d.hj10[di], macd: d.macd[di] };
}

// 补全
let filled = 0;
for (const r of rows) {
  if (r.hj10_T !== null) continue;
  const d = getDaily(r.market, r.code, r.date);
  if (!d) continue;
  r.hj10_T = d.hj10;
  r.macd_T = d.macd;
  filled += 1;
}
console.log(`补算指标：${filled} 条\n`);

const valid = rows.filter((r) => r.hj10_T !== null && Number.isFinite(r.hj10_T));
console.log(`有效样本：${valid.length}\n`);
if (valid.length < 100) { console.log('样本不足'); process.exit(0); }

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const corr = (pairs) => {
  const v = pairs.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
  if (v.length < 30) return null;
  const xa = mean(v.map((p) => p[0])); const xb = mean(v.map((p) => p[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of v) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  return { r: num / Math.sqrt(da * db), n: v.length };
};

const out = [];
const add = (x) => { out.push(x); console.log(x); };

add('='.repeat(96));
add('验证：HJ10 绝对值 vs T+1最高收益');
add('='.repeat(96));
add('');
add('y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100');
add('');

const c1 = corr(valid.map((r) => [r.hj10_T, r.t1]));
const c2 = corr(valid.map((r) => [r.hj10_delta, r.t1]));
const c3 = corr(valid.map((r) => [r.macd_T, r.t1]));
add('相关性：');
add(`  HJ10 绝对值  vs T+1：r = ${c1.r.toFixed(3)}  (n=${c1.n})`);
add(`  HJ10 Delta   vs T+1：r = ${c2 ? c2.r.toFixed(3) : '—'}`);
add(`  MACD 绝对值  vs T+1：r = ${c3 ? c3.r.toFixed(3) : '—'}`);
add('');

// 分档
const buckets = [
  ['HJ10 < 10', (v) => v < 10],
  ['10 ~ 20', (v) => v >= 10 && v < 20],
  ['20 ~ 30', (v) => v >= 20 && v < 30],
  ['30 ~ 50', (v) => v >= 30 && v < 50],
  ['50 ~ 70', (v) => v >= 50 && v < 70],
  ['> 70', (v) => v >= 70],
];
add('按 HJ10 绝对值分档：');
add('区间        样本    y均值    中位    胜率   ≥3%占');
add('-'.repeat(96));
for (const [label, test] of buckets) {
  const sub = valid.filter((r) => test(r.hj10_T));
  if (sub.length < 10) continue;
  const ys = sub.map((r) => r.t1);
  add(`${label.padEnd(12)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(9)}%${med(ys).toFixed(2).padStart(8)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(6)}%${((ys.filter((y) => y >= 3).length / ys.length) * 100).toFixed(0).padStart(7)}%`);
}
add('');

// 对比 Delta 分档
add('对比「HJ10 Delta」分档：');
add('区间        样本    y均值    中位    胜率');
add('-'.repeat(96));
const dBuckets = [
  ['< 0', (v) => v < 0],
  ['0 ~ 0.5', (v) => v >= 0 && v < 0.5],
  ['0.5 ~ 1', (v) => v >= 0.5 && v < 1],
  ['1 ~ 2', (v) => v >= 1 && v < 2],
  ['> 2', (v) => v >= 2],
];
for (const [label, test] of dBuckets) {
  const sub = valid.filter((r) => r.hj10_delta !== null && test(r.hj10_delta));
  if (sub.length < 10) continue;
  const ys = sub.map((r) => r.t1);
  add(`${label.padEnd(12)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(9)}%${med(ys).toFixed(2).padStart(8)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(6)}%`);
}
add('');

// 分年度稳健性
add('='.repeat(96));
add('分年度稳健性');
add('='.repeat(96));
add('');
const years = [...new Set(valid.map((r) => r.date.slice(0, 4)))].sort();
add('年份   HJ10>20组的y均值   全样本y均值   差异');
add('-'.repeat(96));
for (const y of years) {
  const sub = valid.filter((r) => r.date.startsWith(y));
  if (sub.length < 30) continue;
  const hi = sub.filter((r) => r.hj10_T > 20);
  if (hi.length < 10) continue;
  const hiMean = mean(hi.map((r) => r.t1));
  const allMean = mean(sub.map((r) => r.t1));
  add(`${y}  ${hiMean.toFixed(2).padStart(16)}%${allMean.toFixed(2).padStart(14)}%${(hiMean - allMean).toFixed(2).padStart(9)}%`);
}
add('');

fs.writeFileSync('hj10-absolute-value-report.txt', out.join('\n'), 'utf8');
console.log('报告：hj10-absolute-value-report.txt');
