/**
 * Delta 阈值在各时点的表现 —— 为 --min-daily-delta 参数定阈值
 *
 * ============================================================
 * 定义
 * ============================================================
 * 【HJ10 Delta】= 日线HJ10(T) − 日线HJ10(T-1)
 *   计算方式：用「截至该时点的最新价」作为 T日临时收盘价
 *   Delta > 0 → 日线HJ10 在上升（满足 --daily-hj10-down=false）
 *   Delta 越接近 0，越容易因收盘价变化而翻转
 *
 * 【MACD Delta】= 日线MACD柱(T) − 日线MACD柱(T-1)
 *   同上
 *
 * 【安全阈值】= 要求 Delta >= 该值才认可信号
 *   例：--min-daily-delta=1 表示 HJ10 Delta ≥ 1 且 MACD Delta ≥ 1
 *
 * ============================================================
 * 检验目标
 * ============================================================
 *   1. 各时点下，不同 Delta 阈值对应的「翻转率」
 *   2. 各时点下，不同 Delta 阈值对应的「信号保留率」
 *   3. 找出每个时点的推荐阈值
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
    hj10Ok: hj[n - 1] >= hj[n - 2],
    macdOk: mh[n - 1] >= mh[n - 2],
  };
}

/* ---------------------------------------------------------- 主流程 */

const limit = Number(process.argv[2] ?? 100);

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
    const real = dayBars[histIdx];
    const closeEval = evalDaily(hist, real);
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

const THRESHOLDS = [0, 0.2, 0.5, 1, 1.5, 2];

add('='.repeat(100));
add('Delta 安全阈值 —— 各时点表现');
add('='.repeat(100));
add('');
add('Delta 定义：');
add('  HJ10 Delta  = 日线HJ10(T) − 日线HJ10(T-1)');
add('  MACD Delta  = 日线MACD柱(T) − 日线MACD柱(T-1)');
add('  （用截至该时点的最新价作为 T日临时收盘价）');
add('');
add('阈值含义：--min-daily-delta=N 要求 HJ10 Delta ≥ N 且 MACD Delta ≥ N');
add('');

// ============================================================
// 每个时点 × 每个阈值
// ============================================================
for (let k = 0; k < 16; k += 1) {
  const label = TIME_LABELS[k];
  const valid = recs.filter((r) => r.slots[k]);
  if (valid.length < 100) continue;

  add('='.repeat(100));
  add(`【${label}】`);
  add('='.repeat(100));
  add('');
  add('阈值   盘中满足   收盘仍在   翻转率   信号保留率   说明');
  add('-'.repeat(100));

  // 基准：阈值 0（等价于当前条件，只要求 >= 0）
  const basePass0 = valid.filter((r) => r.slots[k].hj10Delta >= 0 && r.slots[k].macdDelta >= 0).length;

  for (const th of THRESHOLDS) {
    // 盘中满足：两个 Delta 都 >= th
    const pass = valid.filter((r) => r.slots[k].hj10Delta >= th && r.slots[k].macdDelta >= th);
    if (pass.length < 20) {
      add(`${String(th).padStart(4)}  ${String(pass.length).padStart(8)}        样本不足`);
      continue;
    }
    // 收盘时是否仍满足原始条件（不下降/不缩小）
    const keep = pass.filter((r) => r.closeEval.hj10Ok && r.closeEval.macdOk).length;
    const flipRate = ((pass.length - keep) / pass.length) * 100;
    const keepRate = basePass0 > 0 ? (pass.length / basePass0) * 100 : 0;
    let note = '';
    if (flipRate === 0) note = '✅ 零翻转';
    else if (flipRate < 2) note = '✅ 极低';
    else if (flipRate < 5) note = '⚠️ 可接受';
    else if (flipRate < 10) note = '⚠️ 偏高';
    else note = '❌ 高风险';
    add(`${String(th).padStart(4)}${String(pass.length).padStart(10)}${String(keep).padStart(10)}${flipRate.toFixed(1).padStart(8)}%${keepRate.toFixed(1).padStart(11)}%   ${note}`);
  }
  add('');
}

// ============================================================
// 汇总：每个时点的推荐阈值
// ============================================================
add('='.repeat(100));
add('汇总：各时点的推荐阈值');
add('='.repeat(100));
add('');
add('推荐标准：翻转率 < 2% 的最小阈值（信号保留尽量多）');
add('');
add('时点     推荐阈值   翻转率   信号保留率');
add('-'.repeat(100));
for (let k = 0; k < 16; k += 1) {
  const label = TIME_LABELS[k];
  const valid = recs.filter((r) => r.slots[k]);
  if (valid.length < 100) continue;
  const basePass0 = valid.filter((r) => r.slots[k].hj10Delta >= 0 && r.slots[k].macdDelta >= 0).length;
  let chosen = null;
  for (const th of THRESHOLDS) {
    const pass = valid.filter((r) => r.slots[k].hj10Delta >= th && r.slots[k].macdDelta >= th);
    if (pass.length < 20) continue;
    const keep = pass.filter((r) => r.closeEval.hj10Ok && r.closeEval.macdOk).length;
    const flipRate = ((pass.length - keep) / pass.length) * 100;
    if (flipRate < 2) { chosen = { th, flipRate, keepRate: basePass0 > 0 ? (pass.length / basePass0) * 100 : 0 }; break; }
  }
  if (chosen) {
    add(`${label.padEnd(10)}${String(chosen.th).padStart(8)}${chosen.flipRate.toFixed(1).padStart(8)}%${chosen.keepRate.toFixed(1).padStart(11)}%`);
  } else {
    add(`${label.padEnd(10)}${' >2'.padStart(8)}${'   —  '.padStart(9)}${'   —  '.padStart(12)}  ← 任何阈值都无法降到 2% 以下`);
  }
}
add('');

fs.writeFileSync('delta-threshold-report.txt', out.join('\n'), 'utf8');
console.log('报告：delta-threshold-report.txt');
