/**
 * 诊断：为什么提高阈值反而翻转率更高？
 *
 * 猜想：盘中 Delta 大的信号，往往是因为「盘中价格高」，
 *      而收盘时价格回落 → Delta 变小 → 跌破阈值
 *
 * 也就是：盘中 Delta 高 = 当日涨幅大 = 更容易尾盘回落
 *
 * 验证：
 *   1. 盘中 Delta 与「盘中涨到收盘的变化」的关系
 *   2. 用「盘中涨幅」作为对照
 */
import fs from 'node:fs';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const RB = 32;
const K = 14;   // 14:45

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

function dailyHj10(bars) {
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
  return emaSeries(ratio, 13);
}

function dailyMacdHist(bars) {
  const closes = bars.map((b) => b.close);
  const e12 = emaSeries(closes, 12);
  const e26 = emaSeries(closes, 26);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = emaSeries(dif, 9);
  return dif.map((v, i) => 2 * (v - dea[i]));
}

function calcDelta(hist, todayBar) {
  const bars = [...hist, todayBar];
  if (bars.length < 60) return null;
  const hj = dailyHj10(bars);
  const mh = dailyMacdHist(bars);
  const n = bars.length;
  if (!Number.isFinite(hj[n - 1]) || !Number.isFinite(hj[n - 2])) return null;
  if (!Number.isFinite(mh[n - 1]) || !Number.isFinite(mh[n - 2])) return null;
  return { hjDelta: hj[n - 1] - hj[n - 2], macdDelta: mh[n - 1] - mh[n - 2] };
}

/* ---------------------------------------------------------- 主流程 */

const limit = Number(process.argv[2] ?? 50);

const files = [];
for (const mk of ['sh', 'sz']) {
  const d5 = path.join(TDX, 'vipdoc', mk, 'fzline');
  const dd = path.join(TDX, 'vipdoc', mk, 'lday');
  if (!fs.existsSync(d5)) continue;
  for (const f of fs.readdirSync(d5)) {
    if (!f.endsWith('.lc5')) continue;
    const code = f.slice(2, 8);
    if (!/^\d{6}$/.test(code)) continue;
    if (mk === 'sh' && !/^(60|68)/.test(code)) continue;
    if (mk === 'sz' && !/^(00|30)/.test(code)) continue;
    const dayFile = path.join(dd, `${mk}${code}.day`);
    if (fs.existsSync(dayFile)) files.push({ market: mk, code, lc5: path.join(d5, f), day: dayFile });
  }
}
files.sort((a, b) => `${a.market}${a.code}`.localeCompare(`${b.market}${b.code}`));
const step = Math.max(1, Math.floor(files.length / limit));
const sample = files.filter((_, i) => i % step === 0).slice(0, limit);
console.log(`抽样 ${sample.length} 只股票...`);

const recs = [];
for (const s of sample) {
  let byDay5; let dayBars;
  try { byDay5 = readLc5(s.lc5); dayBars = readDay(s.day); } catch { continue; }
  if (dayBars.length < 100) continue;
  for (const [d, raw] of byDay5) {
    if (raw.length !== 48) continue;
    const histIdx = dayBars.findIndex((b) => b.date === d);
    if (histIdx < 60) continue;
    const hist = dayBars.slice(0, histIdx);
    const realBar = dayBars[histIdx];
    const closeDelta = calcDelta(hist, realBar);
    if (!closeDelta) continue;

    let runH = -Infinity; let runL = Infinity;
    for (let k = 0; k <= K; k += 1) {
      runH = Math.max(runH, raw[k].high);
      runL = Math.min(runL, raw[k].low);
    }
    const price1445 = raw[K].close;
    const tempBar = { open: raw[0].open, high: runH, low: runL, close: price1445 };
    const slotDelta = calcDelta(hist, tempBar);
    if (!slotDelta) continue;

    const prevClose = dayBars[histIdx - 1].close;
    recs.push({
      slotDelta, closeDelta,
      ret1445: ((price1445 - prevClose) / prevClose) * 100,       // 14:45 时的当日涨幅
      retClose: ((realBar.close - prevClose) / prevClose) * 100, // 收盘时的当日涨幅
      fadeFrom1445: ((realBar.close - price1445) / price1445) * 100, // 14:45 到收盘的变化
    });
  }
}

console.log(`收集 ${recs.length} 个交易日\n`);
if (recs.length < 1000) { console.log('样本不足'); process.exit(0); }

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const out = [];
const add = (x) => { out.push(x); console.log(x); };

add('='.repeat(100));
add('诊断：为什么提高阈值反而翻转率更高？');
add('='.repeat(100));
add('');
add('核心猜想：盘中 Delta 大 → 通常因为盘中涨幅大 → 更容易尾盘回落');
add('');

// 按盘中 HJ10Δ 分组，看 14:45→收盘 的变化
add('【1】按「14:45 时的 HJ10Δ」分组，看 14:45 之后的走势');
add('');
add('HJ10Δ区间       样本    14:45涨幅%   收盘涨幅%   14:45→收盘%   Delta变化');
add('-'.repeat(100));
const buckets = [
  ['< 0', (v) => v < 0],
  ['0 ~ 0.5', (v) => v >= 0 && v < 0.5],
  ['0.5 ~ 1', (v) => v >= 0.5 && v < 1],
  ['1 ~ 2', (v) => v >= 1 && v < 2],
  ['2 ~ 4', (v) => v >= 2 && v < 4],
  ['> 4', (v) => v >= 4],
];
for (const [label, test] of buckets) {
  const sub = recs.filter((r) => test(r.slotDelta.hjDelta));
  if (sub.length < 100) continue;
  const r1445 = mean(sub.map((r) => r.ret1445));
  const rc = mean(sub.map((r) => r.retClose));
  const fade = mean(sub.map((r) => r.fadeFrom1445));
  const dchg = mean(sub.map((r) => r.closeDelta.hjDelta - r.slotDelta.hjDelta));
  add(`${label.padEnd(16)}${String(sub.length).padStart(6)}${r1445.toFixed(2).padStart(12)}%${rc.toFixed(2).padStart(12)}%${fade.toFixed(3).padStart(13)}%${dchg.toFixed(3).padStart(12)}`);
}
add('');

add('解读：');
add('  如果「14:45→收盘%」随 HJ10Δ 增大而变负 → 说明盘中 Delta 大的更容易回落');
add('  这就解释了为什么提高阈值反而翻转更多');
add('');

// 相关性验证
const corr = (pairs) => {
  const v = pairs.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  const xa = mean(v.map((p) => p[0])); const xb = mean(v.map((p) => p[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of v) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  return num / Math.sqrt(da * db);
};

add('【2】相关性验证');
add('');
const c1 = corr(recs.map((r) => [r.slotDelta.hjDelta, r.fadeFrom1445]));
const c2 = corr(recs.map((r) => [r.ret1445, r.fadeFrom1445]));
const c3 = corr(recs.map((r) => [r.slotDelta.hjDelta, r.closeDelta.hjDelta - r.slotDelta.hjDelta]));
add(`  14:45的HJ10Δ  vs  14:45→收盘变化：r = ${c1.toFixed(3)}`);
add(`  14:45的当日涨幅 vs  14:45→收盘变化：r = ${c2.toFixed(3)}`);
add(`  14:45的HJ10Δ  vs  Delta自身变化：  r = ${c3.toFixed(3)}`);
add('');
add(`结论：${c1 < -0.1 ? '✔ 猜想成立：盘中HJ10Δ越大，越容易回落' : '✘ 猜想不完全成立'}`);
add('');

// 反向思考：用「盘中涨幅小」作为安全条件
add('='.repeat(100));
add('【3】反向思路：用「14:45 时涨幅不大」作为安全条件');
add('='.repeat(100));
add('');
add('如果盘中涨幅大是翻转的根源，那么要求「涨幅不大」应该能降低翻转率');
add('');
add('条件（14:45时）              样本    翻转率   保留率');
add('-'.repeat(100));
const base = recs.filter((r) => r.slotDelta.hjDelta >= 0 && r.slotDelta.macdDelta >= 0).length;
const retConds = [
  ['涨幅 < 3%', (v) => v < 3],
  ['涨幅 < 2%', (v) => v < 2],
  ['涨幅 < 1%', (v) => v < 1],
  ['涨幅 < 0%（还在跌）', (v) => v < 0],
];
for (const [label, test] of retConds) {
  const pass = recs.filter((r) => r.slotDelta.hjDelta >= 0 && r.slotDelta.macdDelta >= 0 && test(r.ret1445));
  if (pass.length < 100) continue;
  const keep = pass.filter((r) => r.closeDelta.hjDelta >= 0 && r.closeDelta.macdDelta >= 0).length;
  const flip = ((pass.length - keep) / pass.length) * 100;
  add(`${label.padEnd(28)}${String(pass.length).padStart(6)}${flip.toFixed(2).padStart(9)}%${((pass.length / base) * 100).toFixed(1).padStart(8)}%`);
}
add('');

fs.writeFileSync('delta-paradox-report.txt', out.join('\n'), 'utf8');
console.log('报告：delta-paradox-report.txt');
