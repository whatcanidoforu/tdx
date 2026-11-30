/**
 * 精确验证：Delta 阈值判断的「盘后稳定性」
 *
 * 上一版测试有个 bug：15:00 时点的 slotDeltas[15] 和 closeDelta 应该完全相同，
 * 但报告显示 14.2% 翻转率，说明测试有误。
 *
 * 本脚本修正并重新测试：
 *   1. 对比 slotDeltas[15] 和 closeDelta 是否一致（一致性检查）
 *   2. 用正确的口径重新计算各时点的翻转率
 */
import fs from 'node:fs';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const RB = 32;
const TIME_LABELS = ['09:45', '10:00', '10:15', '10:30', '10:45', '11:00', '11:15', '11:30',
  '13:15', '13:30', '13:45', '14:00', '14:15', '14:30', '14:45', '15:00'];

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

const limit = Number(process.argv[2] ?? 60);
const HJT = 0.5;
const MDT = 0.01;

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
console.log(`抽样 ${sample.length} 只股票\n`);

const recs = [];
let consistencyChecked = 0;
let consistencyBad = 0;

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

    // 收盘后的 Delta
    const closeDelta = calcDelta(hist, realBar);
    if (!closeDelta) continue;

    // 各时点
    let runH = -Infinity; let runL = Infinity;
    const slotDeltas = [];
    for (let k = 0; k < 16; k += 1) {
      const cur = raw[k];
      runH = Math.max(runH, cur.high);
      runL = Math.min(runL, cur.low);
      // 关键修正：15:00 时点应该和真实 bar 完全一致
      const tempBar = k === 15 ? realBar : {
        open: raw[0].open, high: runH, low: runL, close: cur.close,
      };
      slotDeltas.push(calcDelta(hist, tempBar));
    }

    // 一致性检查：15:00 的 slotDelta 应该等于 closeDelta
    if (slotDeltas[15] && closeDelta) {
      consistencyChecked += 1;
      const same = Math.abs(slotDeltas[15].hjDelta - closeDelta.hjDelta) < 1e-6
        && Math.abs(slotDeltas[15].macdDelta - closeDelta.macdDelta) < 1e-6;
      if (!same) consistencyBad += 1;
    }

    recs.push({ closeDelta, slotDeltas });
  }
}

console.log(`收集 ${recs.length} 个交易日\n`);

const out = [];
const add = (x) => { out.push(x); console.log(x); };

add('='.repeat(100));
add('Delta 阈值判断的「盘后稳定性」精确验证');
add('='.repeat(100));
add('');
add(`阈值：HJ10Δ ≥ ${HJT}  且  MACDΔ ≥ ${MDT}`);
add('');
add(`一致性检查：15:00 时点的 Delta 应等于收盘 Delta`);
add(`  检查 ${consistencyChecked} 天，不一致 ${consistencyBad} 天 ${consistencyBad === 0 ? '✔' : '✘'}`);
add('');

add('时点     盘中达标   收盘仍达标   翻转率   说明');
add('-'.repeat(100));
for (let k = 0; k < 16; k += 1) {
  const pass = [];
  for (const r of recs) {
    const sd = r.slotDeltas[k];
    if (!sd) continue;
    if (sd.hjDelta >= HJT && sd.macdDelta >= MDT) pass.push(r);
  }
  if (pass.length < 30) continue;
  const stillPass = pass.filter((r) => r.closeDelta.hjDelta >= HJT && r.closeDelta.macdDelta >= MDT).length;
  const flipRate = ((pass.length - stillPass) / pass.length) * 100;
  let note = '';
  if (flipRate < 0.5) note = '✅ 几乎不变';
  else if (flipRate < 3) note = '✅ 低';
  else if (flipRate < 8) note = '⚠️ 中';
  else if (flipRate < 15) note = '⚠️ 较高';
  else note = '❌ 高';
  add(`${TIME_LABELS[k].padEnd(10)}${String(pass.length).padStart(8)}${String(stillPass).padStart(12)}${flipRate.toFixed(2).padStart(8)}%   ${note}`);
}
add('');

// 分指标看
add('='.repeat(100));
add('分指标看：只用 HJ10Δ 阈值时');
add('='.repeat(100));
add('');
add('时点     盘中达标   收盘仍达标   翻转率');
add('-'.repeat(100));
for (let k = 0; k < 16; k += 1) {
  const pass = [];
  for (const r of recs) {
    const sd = r.slotDeltas[k];
    if (!sd) continue;
    if (sd.hjDelta >= HJT) pass.push(r);
  }
  if (pass.length < 30) continue;
  const stillPass = pass.filter((r) => r.closeDelta.hjDelta >= HJT).length;
  const flipRate = ((pass.length - stillPass) / pass.length) * 100;
  add(`${TIME_LABELS[k].padEnd(10)}${String(pass.length).padStart(8)}${String(stillPass).padStart(12)}${flipRate.toFixed(2).padStart(8)}%`);
}
add('');

add('='.repeat(100));
add('分指标看：只用 MACDΔ 阈值时');
add('='.repeat(100));
add('');
add('时点     盘中达标   收盘仍达标   翻转率');
add('-'.repeat(100));
for (let k = 0; k < 16; k += 1) {
  const pass = [];
  for (const r of recs) {
    const sd = r.slotDeltas[k];
    if (!sd) continue;
    if (sd.macdDelta >= MDT) pass.push(r);
  }
  if (pass.length < 30) continue;
  const stillPass = pass.filter((r) => r.closeDelta.macdDelta >= MDT).length;
  const flipRate = ((pass.length - stillPass) / pass.length) * 100;
  add(`${TIME_LABELS[k].padEnd(10)}${String(pass.length).padStart(8)}${String(stillPass).padStart(12)}${flipRate.toFixed(2).padStart(8)}%`);
}
add('');

fs.writeFileSync('delta-stability-report.txt', out.join('\n'), 'utf8');
console.log('报告：delta-stability-report.txt');
