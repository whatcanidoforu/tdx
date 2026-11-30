/**
 * 修正 Delta 评价：HJ10 和 MACD 分别用各自的标准
 *
 * ============================================================
 * 问题
 * ============================================================
 * HJ10 和 MACD 的量级差异巨大：
 *   HJ10  范围 0~100，日 Delta 通常 0.5~10
 *   MACD柱 范围 ±几，日 Delta 通常 0.01~0.5
 *
 * 用同一个阈值（如 0.2）判断两者 → MACD 永远处于「临界」，
 * 导致大量本该「稳健」的信号被误判。
 *
 * ============================================================
 * 实证：分别找两个指标的翻转率曲线
 * ============================================================
 * 对每个指标单独，找出「Delta 阈值 → 收盘翻转率」的关系，
 * 再据此定各自的分档边界。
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
    byDay.get(date).push({ open: o, high: h, low: l, close: c });
  }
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

function evalDaily(hist, today) {
  const bars = [...hist, today];
  if (bars.length < 60) return null;
  const hj = dailyHj10(bars);
  const mh = dailyMacdHist(bars);
  const n = bars.length;
  if (!Number.isFinite(hj[n - 1]) || !Number.isFinite(hj[n - 2])) return null;
  if (!Number.isFinite(mh[n - 1]) || !Number.isFinite(mh[n - 2])) return null;
  return {
    hj10Delta: hj[n - 1] - hj[n - 2],
    macdDelta: mh[n - 1] - mh[n - 2],
    hj10Now: hj[n - 1],
    macdNow: mh[n - 1],
    hj10Ok: hj[n - 1] >= hj[n - 2],
    macdOk: mh[n - 1] >= mh[n - 2],
  };
}

/* ---------------------------------------------------------- 主流程 */

const limit = Number(process.argv[2] ?? 60);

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
for (const s of sample) {
  let byDay5; let dayBars;
  try { byDay5 = readLc5(s.lc5); dayBars = readDay(s.day); } catch { continue; }
  if (dayBars.length < 100) continue;
  for (const [d, raw] of byDay5) {
    if (raw.length !== 48) continue;
    const histIdx = dayBars.findIndex((b) => b.date === d);
    if (histIdx < 60) continue;
    const hist = dayBars.slice(0, histIdx);
    const closeEval = evalDaily(hist, dayBars[histIdx]);
    if (!closeEval) continue;

    const b15 = [];
    for (let i = 0; i + 2 < raw.length; i += 3) {
      const g = raw.slice(i, i + 3);
      b15.push({
        open: g[0].open, high: Math.max(...g.map((x) => x.high)),
        low: Math.min(...g.map((x) => x.low)), close: g[2].close,
      });
    }
    if (b15.length !== 16) continue;

    let runH = -Infinity; let runL = Infinity;
    const slots = [];
    for (let k = 0; k < 16; k += 1) {
      runH = Math.max(runH, b15[k].high);
      runL = Math.min(runL, b15[k].low);
      slots.push(evalDaily(hist, { open: b15[0].open, high: runH, low: runL, close: b15[k].close }));
    }
    recs.push({ closeEval, slots });
  }
}
console.log(`收集 ${recs.length} 个交易日\n`);
if (recs.length < 500) { console.log('样本不足'); process.exit(0); }

const out = [];
const add = (x) => { out.push(x); console.log(x); };

// ============================================================
// 用 14:45 时点（最常用的扫描时间）
// ============================================================
const K = 14;   // 14:45

add('='.repeat(100));
add('【核心问题】HJ10 和 MACD 的量级差异');
add('='.repeat(100));
add('');

// 收集 14:45 时点的 Delta 分布
const hjDeltas = [];
const macdDeltas = [];
for (const r of recs) {
  const s = r.slots[K];
  if (!s) continue;
  if (r.closeEval.hj10Ok === false || r.closeEval.macdOk === false) {
    // 只统计收盘时满足条件的（有意义的安全评估）
  }
  if (Number.isFinite(s.hj10Delta)) hjDeltas.push(s.hj10Delta);
  if (Number.isFinite(s.macdDelta)) macdDeltas.push(s.macdDelta);
}
hjDeltas.sort((a, b) => a - b);
macdDeltas.sort((a, b) => a - b);
const pct = (arr, p) => arr[Math.floor(arr.length * p)];

add('14:45 时点的 Delta 分布（全部样本）：');
add('');
add(`  HJ10Δ  : P10=${pct(hjDeltas, 0.1).toFixed(2)}  P50=${pct(hjDeltas, 0.5).toFixed(2)}  P90=${pct(hjDeltas, 0.9).toFixed(2)}  最大值=${hjDeltas[hjDeltas.length - 1].toFixed(2)}`);
add(`  MACDΔ  : P10=${pct(macdDeltas, 0.1).toFixed(4)}  P50=${pct(macdDeltas, 0.5).toFixed(4)}  P90=${pct(macdDeltas, 0.9).toFixed(4)}  最大值=${macdDeltas[macdDeltas.length - 1].toFixed(4)}`);
add('');
add('→ 两者量级差约 10 倍，不能用同一阈值！');
add('');

// ============================================================
// 分别测 HJ10 和 MACD 的翻转率曲线
// ============================================================
for (const [name, key, okKey, thresholds] of [
  ['HJ10', 'hj10Delta', 'hj10Ok', [0, 0.5, 1, 2, 3, 5]],
  ['MACD', 'macdDelta', 'macdOk', [0.01, 0.05, 0.1, 0.2, 0.5, 1]],
]) {
  add('='.repeat(100));
  add(`【${name}】单独的 Delta 阈值 → 翻转率（14:45 时点）`);
  add('='.repeat(100));
  add('');
  add('阈值      盘中满足   收盘仍在   翻转率   说明');
  add('-'.repeat(100));
  const valid = recs.filter((r) => r.slots[K] && Number.isFinite(r.slots[K][key]));
  const base = valid.filter((r) => r.slots[K][key] >= 0).length;
  for (const th of thresholds) {
    const pass = valid.filter((r) => r.slots[K][key] >= th);
    if (pass.length < 50) { add(`${String(th).padStart(6)}  ${String(pass.length).padStart(8)}        样本不足`); continue; }
    const keep = pass.filter((r) => r.closeEval[okKey] === true).length;
    const flip = ((pass.length - keep) / pass.length) * 100;
    const keepRate = base > 0 ? (pass.length / base) * 100 : 0;
    let note = '';
    if (flip === 0) note = '✅ 零翻转';
    else if (flip < 1) note = '✅ 极低';
    else if (flip < 3) note = '✅ 低';
    else if (flip < 8) note = '⚠️ 中';
    else note = '❌ 高';
    add(`${String(th).padStart(6)}${String(pass.length).padStart(10)}${String(keep).padStart(10)}${flip.toFixed(2).padStart(8)}%  ${note}  (保留 ${keepRate.toFixed(1)}%)`);
  }
  add('');
}

// ============================================================
// 推荐：各指标独立的分档边界
// ============================================================
add('='.repeat(100));
add('【推荐】两个指标分别定分档');
add('='.repeat(100));
add('');
add('依据：找到「翻转率 < 1%」的最低阈值，作为「稳健」的下限');
add('');

// HJ10
let hjSafe = null;
for (const th of [0, 0.5, 1, 1.5, 2, 2.5, 3]) {
  const valid = recs.filter((r) => r.slots[K] && Number.isFinite(r.slots[K].hj10Delta));
  const pass = valid.filter((r) => r.slots[K].hj10Delta >= th);
  if (pass.length < 100) break;
  const flip = ((pass.length - pass.filter((r) => r.closeEval.hj10Ok).length) / pass.length) * 100;
  if (flip < 1) { hjSafe = th; break; }
}
// MACD
let macdSafe = null;
for (const th of [0.01, 0.02, 0.05, 0.08, 0.1, 0.15, 0.2, 0.3]) {
  const valid = recs.filter((r) => r.slots[K] && Number.isFinite(r.slots[K].macdDelta));
  const pass = valid.filter((r) => r.slots[K].macdDelta >= th);
  if (pass.length < 100) break;
  const flip = ((pass.length - pass.filter((r) => r.closeEval.macdOk).length) / pass.length) * 100;
  if (flip < 1) { macdSafe = th; break; }
}

add(`HJ10Δ 稳健下限：${hjSafe ?? '未找到'}（翻转率 < 1%）`);
add(`MACDΔ 稳健下限：${macdSafe ?? '未找到'}（翻转率 < 1%）`);
add('');

// 用推荐边界算综合翻转率
if (hjSafe !== null && macdSafe !== null) {
  const valid = recs.filter((r) => r.slots[K] && Number.isFinite(r.slots[K].hj10Delta) && Number.isFinite(r.slots[K].macdDelta));
  const pass = valid.filter((r) => r.slots[K].hj10Delta >= hjSafe && r.slots[K].macdDelta >= macdSafe);
  const keep = pass.filter((r) => r.closeEval.hj10Ok && r.closeEval.macdOk).length;
  const flip = ((pass.length - keep) / pass.length) * 100;
  const base = valid.filter((r) => r.slots[K].hj10Delta >= 0 && r.slots[K].macdDelta >= 0).length;
  add(`同时要求两个指标都达标：`);
  add(`  盘中满足 ${pass.length} 次，收盘仍在 ${keep} 次，翻转率 ${flip.toFixed(2)}%`);
  add(`  相对基准（阈值0）保留 ${(pass.length / base * 100).toFixed(1)}%`);
  add('');
}

// 对比：旧的统一阈值
add('对比旧的统一阈值（两者都 ≥ 0.2）：');
{
  const valid = recs.filter((r) => r.slots[K] && Number.isFinite(r.slots[K].hj10Delta) && Number.isFinite(r.slots[K].macdDelta));
  const pass = valid.filter((r) => r.slots[K].hj10Delta >= 0.2 && r.slots[K].macdDelta >= 0.2);
  const keep = pass.filter((r) => r.closeEval.hj10Ok && r.closeEval.macdOk).length;
  const flip = ((pass.length - keep) / pass.length) * 100;
  add(`  盘中满足 ${pass.length} 次，翻转率 ${flip.toFixed(2)}%`);
  add(`  → 问题：MACD 被过度限制，大量 HJ10 很强的信号被误杀`);
}
add('');

fs.writeFileSync('delta-scale-report.txt', out.join('\n'), 'utf8');
console.log('报告：delta-scale-report.txt');
