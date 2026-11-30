/**
 * 验证 --min-hj10-delta / --min-macd-delta 用的是什么值
 *
 * ============================================================
 * 核心问题
 * ============================================================
 * 这两个阈值判断的 Delta 值，来自 hit.dailyCompare，
 * 而 dailyCompare 由 compareDailyAt(daily, buyDate) 生成。
 *
 * daily 的来源有两条路：
 *   A. 没有 dailyTails  → loadDailyBars() 读本地 .day
 *   B. 有 dailyTails     → mergeDailyBars(本地, 主站补的日线)
 *
 * 关键：主站补的日线在【盘中】是什么内容？
 *
 * ============================================================
 * 验证方法
 * ============================================================
 * 用 15 分钟数据重建「盘中某时刻的日线临时 bar」，
 * 对比用【盘中临时 bar】和用【真实收盘 bar】算出的 Delta 差异。
 *
 * 这能回答：
 *   1. 如果用盘中值，Delta 波动有多大
 *   2. 如果用收盘值，Delta 最终是多少
 *   3. 两者是否会导致阈值判断结果不同（即盘后信号是否稳定）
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

/** 用「历史 + 当日临时 bar」算 Delta */
function calcDelta(hist, todayBar) {
  const bars = [...hist, todayBar];
  if (bars.length < 60) return null;
  const hj = dailyHj10(bars);
  const mh = dailyMacdHist(bars);
  const n = bars.length;
  if (!Number.isFinite(hj[n - 1]) || !Number.isFinite(hj[n - 2])) return null;
  if (!Number.isFinite(mh[n - 1]) || !Number.isFinite(mh[n - 2])) return null;
  return {
    hjDelta: hj[n - 1] - hj[n - 2],
    macdDelta: mh[n - 1] - mh[n - 2],
  };
}

/* ---------------------------------------------------------- 主流程 */

const limit = Number(process.argv[2] ?? 80);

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

// 收集：每天每个时点的「盘中 Delta」和「收盘 Delta」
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

    // 收盘后的 Delta（用真实 OHLC）
    const closeDelta = calcDelta(hist, realBar);
    if (!closeDelta) continue;

    // 各时点的盘中 Delta（用截至该时点的临时 bar）
    let runH = -Infinity; let runL = Infinity;
    const slotDeltas = [];
    for (let k = 0; k < 16; k += 1) {
      const cur = raw[k];
      runH = Math.max(runH, cur.high);
      runL = Math.min(runL, cur.low);
      const tempBar = {
        open: raw[0].open,
        high: runH,
        low: runL,
        close: cur.close,   // 用该时点最新价当临时日收盘
      };
      slotDeltas.push(calcDelta(hist, tempBar));
    }
    recs.push({ closeDelta, slotDeltas });
  }
}

console.log(`收集 ${recs.length} 个交易日\n`);
if (recs.length < 500) { console.log('样本不足'); process.exit(0); }

const out = [];
const add = (x) => { out.push(x); console.log(x); };

// ============================================================
// 1. 盘中 vs 收盘的 Delta 差异
// ============================================================
add('='.repeat(100));
add('【核心问题】盘中 Delta 和 收盘 Delta 差多少？');
add('='.repeat(100));
add('');
add('说明：Delta 定义');
add('  HJ10Δ  = 日线HJ10(T) − 日线HJ10(T-1)');
add('  MACDΔ  = 日线MACD柱(T) − 日线MACD柱(T-1)');
add('  其中「日线HJ10(T)」在盘中用最新价代入，收盘时用真实收盘价');
add('');

// 各时点 vs 收盘的差异
add('时点      HJ10Δ平均差   HJ10Δ中位差   MACDΔ平均差   MACDΔ中位差');
add('-'.repeat(100));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

for (let k = 0; k < 16; k += 1) {
  const hjDiffs = [];
  const macdDiffs = [];
  for (const r of recs) {
    const sd = r.slotDeltas[k];
    if (!sd) continue;
    hjDiffs.push(sd.hjDelta - r.closeDelta.hjDelta);
    macdDiffs.push(sd.macdDelta - r.closeDelta.macdDelta);
  }
  if (hjDiffs.length < 100) continue;
  const mark = (k === 0 || k === 7 || k === 14 || k === 15) ? ' ←' : '';
  add(`${TIME_LABELS[k].padEnd(10)}${mean(hjDiffs).toFixed(3).padStart(12)}${med(hjDiffs).toFixed(3).padStart(13)}`
    + `${mean(macdDiffs).toFixed(5).padStart(14)}${med(macdDiffs).toFixed(5).padStart(14)}${mark}`);
}
add('');

// ============================================================
// 2. 关键：阈值判断会不会变
// ============================================================
add('='.repeat(100));
add('【关键】用盘中 Delta 判断「达标」，收盘后还会达标吗？');
add('='.repeat(100));
add('');
add('阈值：HJ10Δ ≥ 0.5  且  MACDΔ ≥ 0.01（推荐值）');
add('');
add('时点     盘中达标   收盘仍达标   翻转率');
add('-'.repeat(100));

for (let k = 0; k < 16; k += 1) {
  const pass = [];
  for (const r of recs) {
    const sd = r.slotDeltas[k];
    if (!sd) continue;
    if (sd.hjDelta >= 0.5 && sd.macdDelta >= 0.01) pass.push(r);
  }
  if (pass.length < 30) continue;
  const stillPass = pass.filter((r) => r.closeDelta.hjDelta >= 0.5 && r.closeDelta.macdDelta >= 0.01).length;
  const flipRate = ((pass.length - stillPass) / pass.length) * 100;
  const mark = (k === 0 || k === 7 || k === 14 || k === 15) ? ' ←' : '';
  add(`${TIME_LABELS[k].padEnd(10)}${String(pass.length).padStart(8)}${String(stillPass).padStart(12)}${flipRate.toFixed(1).padStart(9)}%${mark}`);
}
add('');

// ============================================================
// 3. 分时点看 Delta 的波动幅度
// ============================================================
add('='.repeat(100));
add('【补充】盘中 Delta 到收盘的变化方向（正=盘中比收盘高）');
add('='.repeat(100));
add('');
add('时点      HJ10Δ上升占比   HJ10Δ下降占比   MACDΔ上升占比   MACDΔ下降占比');
add('-'.repeat(100));
for (let k = 0; k < 16; k += 1) {
  const hjUp = []; const hjDown = [];
  const mdUp = []; const mdDown = [];
  let n = 0;
  for (const r of recs) {
    const sd = r.slotDeltas[k];
    if (!sd) continue;
    n += 1;
    if (sd.hjDelta > r.closeDelta.hjDelta) hjUp.push(1);
    if (sd.hjDelta < r.closeDelta.hjDelta) hjDown.push(1);
    if (sd.macdDelta > r.closeDelta.macdDelta) mdUp.push(1);
    if (sd.macdDelta < r.closeDelta.macdDelta) mdDown.push(1);
  }
  if (n < 100) continue;
  const mark = (k === 0 || k === 14 || k === 15) ? ' ←' : '';
  add(`${TIME_LABELS[k].padEnd(10)}${((hjUp.length / n) * 100).toFixed(1).padStart(14)}%${((hjDown.length / n) * 100).toFixed(1).padStart(15)}%`
    + `${((mdUp.length / n) * 100).toFixed(1).padStart(14)}%${((mdDown.length / n) * 100).toFixed(1).padStart(15)}%${mark}`);
}
add('');

fs.writeFileSync('delta-timing-report.txt', out.join('\n'), 'utf8');
console.log('报告：delta-timing-report.txt');
