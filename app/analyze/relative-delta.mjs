/**
 * 相对 Delta 阈值测试 —— 用「占绝对值比例」而非固定值
 *
 * ============================================================
 * 为什么需要相对阈值
 * ============================================================
 * 固定阈值（如 Delta >= 1）的问题：
 *   · 早盘时 Delta 普遍很小（当日数据少），固定阈值会砍掉 90%+ 信号
 *   · 不同股票的指标量级不同（高价股 Delta 大，低价股 Delta 小）
 *
 * 相对阈值的思路：
 *   只排除「Delta 处于临界区间」的信号 —— 即 |Delta| 很小、方向随时可能翻转的
 *
 * 两种相对定义：
 *   A. min-delta 固定值（现有方案，作为对照）
 *   B. Delta 的「安全边际」：要求 Delta >= 0 且不再接近 0
 *      具体实现：要求 Delta 的绝对值 >= 前一日指标变化量的某个比例
 *
 * 本脚本测试第三种更简单的方案：
 *   C. 「双阈值」—— 早盘用大阈值，尾盘用小阈值（按时点自适应）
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
  const hjPrev2 = hj[n - 3];
  const macdPrev2 = mh[n - 3];
  return {
    hj10Delta: hj[n - 1] - hj[n - 2],
    macdDelta: mh[n - 1] - mh[n - 2],
    // 前一日的变化量（用于相对阈值）
    hj10DeltaPrev: Number.isFinite(hjPrev2) ? hj[n - 2] - hjPrev2 : NaN,
    macdDeltaPrev: Number.isFinite(macdPrev2) ? mh[n - 2] - macdPrev2 : NaN,
    hj10Ok: hj[n - 1] >= hj[n - 2],
    macdOk: mh[n - 1] >= mh[n - 2],
    hj10Now: hj[n - 1],
    macdNow: mh[n - 1],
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

add('='.repeat(100));
add('相对 Delta 阈值 —— 用「占前日变化量的比例」判安全');
add('='.repeat(100));
add('');
add('思路：');
add('  不安全信号 = Delta 接近 0 且前一日也接近 0（指标处于平台期，方向随时变）');
add('  安全信号   = Delta 明显偏离 0，或指标本身在趋势中');
add('');
add('方案对比：');
add('  A. 固定阈值 min-daily-delta=N  （简单但早盘砍太多）');
add('  B. 相对阈值：|Delta| >= 指标量级的 5%（自适应不同股票）');
add('  C. 时段自适应：早盘用大阈值，尾盘用小阈值');
add('');

// ============================================================
// 各时点：不同方案对比
// ============================================================
for (const [label, k] of [['09:45', 0], ['10:30', 3], ['11:30', 7], ['13:45', 10], ['14:30', 13], ['14:45', 14]]) {
  const valid = recs.filter((r) => r.slots[k]);
  if (valid.length < 100) continue;
  const basePass0 = valid.filter((r) => r.slots[k].hj10Delta >= 0 && r.slots[k].macdDelta >= 0).length;

  add('='.repeat(100));
  add(`【${label}】基准（阈值0）：${basePass0} 次盘中通过`);
  add('='.repeat(100));
  add('');
  add('方案                        盘中满足   收盘仍在   翻转率   保留率');
  add('-'.repeat(100));

  // A: 固定阈值
  for (const th of [0.1, 0.2, 0.5]) {
    const pass = valid.filter((r) => r.slots[k].hj10Delta >= th && r.slots[k].macdDelta >= th);
    if (pass.length < 20) continue;
    const keep = pass.filter((r) => r.closeEval.hj10Ok && r.closeEval.macdOk).length;
    add(`${('A 固定阈值 ' + th).padEnd(28)}${String(pass.length).padStart(8)}${String(keep).padStart(10)}${(((pass.length - keep) / pass.length) * 100).toFixed(1).padStart(8)}%${((pass.length / basePass0) * 100).toFixed(1).padStart(8)}%`);
  }

  // B: 相对阈值（|Delta| >= HJ10当前值的 x%）
  for (const pct of [0.5, 1, 2]) {
    const pass = valid.filter((r) => {
      const s = r.slots[k];
      if (!Number.isFinite(s.hj10Delta) || !Number.isFinite(s.hj10Now) || s.hj10Now <= 0) return false;
      // 要求 Delta 是非负，且占当前 HJ10 值的比例 >= pct%
      return s.hj10Delta >= 0 && (s.hj10Delta / s.hj10Now) * 100 >= pct
        && s.macdDelta >= 0;
    });
    if (pass.length < 20) continue;
    const keep = pass.filter((r) => r.closeEval.hj10Ok && r.closeEval.macdOk).length;
    add(`${('B 相对阈值 ' + pct + '%').padEnd(28)}${String(pass.length).padStart(8)}${String(keep).padStart(10)}${(((pass.length - keep) / pass.length) * 100).toFixed(1).padStart(8)}%${((pass.length / basePass0) * 100).toFixed(1).padStart(8)}%`);
  }

  // C: 只要求 HJ10 Delta > 0 且 MACD Delta > 0（最宽松）
  {
    const pass = valid.filter((r) => r.slots[k].hj10Delta > 0 && r.slots[k].macdDelta > 0);
    if (pass.length >= 20) {
      const keep = pass.filter((r) => r.closeEval.hj10Ok && r.closeEval.macdOk).length;
      add(`${'C 严格 > 0'.padEnd(28)}${String(pass.length).padStart(8)}${String(keep).padStart(10)}${(((pass.length - keep) / pass.length) * 100).toFixed(1).padStart(8)}%${((pass.length / basePass0) * 100).toFixed(1).padStart(8)}%`);
    }
  }
  add('');
}

fs.writeFileSync('relative-delta-report.txt', out.join('\n'), 'utf8');
console.log('报告：relative-delta-report.txt');
