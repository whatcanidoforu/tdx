/**
 * 用 25 个月数据重新检验两个核心疑问
 *
 * ============================================================
 * 名词精确定义
 * ============================================================
 *
 * 【问题 1：盘中消失】
 *   盘中信号 = 用截至 T 日某时刻的 15 分钟 K 线算出的 HJ10 底背离
 *   收盘信号 = 用 T 日完整 15 分钟 K 线（到 15:00）算出的 HJ10 底背离
 *   「消失」= 盘中有、收盘没有
 *
 *   关键：15分钟 HJ10 是 EMA，一旦形成不会改写（因果性）
 *        但日线条件是「盘中用临时收盘价算」→ 收盘后可能翻转
 *
 * 【问题 2：倒果为因】
 *   判定标准：该变量在「信号出现时刻」是否可知
 *   可知 → 可作为因子
 *   不可知（需要收盘价/最高价/后续走势）→ 倒果为因
 *
 * 目标变量（始终一致）：
 *   y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 *   买入价 = 信号拐点那根 15 分钟 K 线的收盘价
 */
import fs from 'node:fs';
import path from 'node:path';
import { BarsClient, PERIOD } from '../market-bars.js';

const TDX = 'D:\\MyTools\\new_tdx';
const RECORD_BYTES = 32;
const TIME_LABELS = ['09:45', '10:00', '10:15', '10:30', '10:45', '11:00', '11:15', '11:30',
  '13:15', '13:30', '13:45', '14:00', '14:15', '14:30', '14:45', '15:00'];

/* ---------------------------------------------------------- 读数据 */

function decodeZipDate(zip) {
  const y = (zip >> 11) + 2004;
  const m = Math.trunc((zip % 2048) / 100);
  const d = (zip % 2048) % 100;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return y * 10000 + m * 100 + d;
}

function readDay(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RECORD_BYTES);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * RECORD_BYTES;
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
  const n = Math.floor(buf.length / RECORD_BYTES);
  const byDay = new Map();
  for (let i = 0; i < n; i += 1) {
    const off = i * RECORD_BYTES;
    const date = decodeZipDate(buf.readUInt16LE(off));
    if (!date) continue;
    const mins = buf.readUInt16LE(off + 2);
    const o = buf.readFloatLE(off + 4);
    const h = buf.readFloatLE(off + 8);
    const l = buf.readFloatLE(off + 12);
    const c = buf.readFloatLE(off + 16);
    if (!(o > 0 && h > 0 && l > 0 && c > 0)) continue;
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push({ mins, open: o, high: h, low: l, close: c });
  }
  for (const arr of byDay.values()) arr.sort((a, b) => a.mins - b.mins);
  return byDay;
}

/** 5 分钟聚合为 15 分钟（每天只取完整 16 根的） */
function to15(df5) {
  const out = [];
  for (let i = 0; i + 2 < df5.length; i += 3) {
    const g = df5.slice(i, i + 3);
    out.push({
      open: g[0].open, high: Math.max(...g.map((b) => b.high)),
      low: Math.min(...g.map((b) => b.low)), close: g[2].close,
    });
  }
  return out;
}

/* ---------------------------------------------------------- 指标 */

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

function hj10Series(bars) {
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

function macdHist(closes) {
  const dif = emaSeries(closes, 12).map((v, i) => (Number.isFinite(v) ? v - emaSeries(closes, 26)[i] : NaN));
  const dea = emaSeries(dif, 9);
  return dif.map((v, i) => (Number.isFinite(v) && Number.isFinite(dea[i]) ? 2 * (v - dea[i]) : NaN));
}

/**
 * 判断「在 endIdx 这根 K 线上是否新确认了底背离」。
 *
 * 与扫描器的口径一致：背离是在「末个低点的拐点」那根 K 线被确认的。
 * 因此必须满足：endIdx 正好是最后一对的 turnIndex（拐点），而不是历史中的任意背离。
 *
 * @param {number[]} hj10
 * @param {number[]} closes
 * @param {number} endIdx 判定所在的 K 线索引
 * @param {object} opts
 * @returns {boolean}
 */
function hasDivergence(hj10, closes, endIdx, opts) {
  const th = opts.th ?? 20;
  const md = opts.md ?? 1;
  const gp = opts.gp ?? 3;
  const rc = opts.rc ?? 25;

  // 收集所有低点-拐点对
  const pairs = [];
  for (let i = 1; i <= endIdx; i += 1) {
    const prev = hj10[i - 1]; const cur = hj10[i];
    if (!Number.isFinite(prev) || !Number.isFinite(cur)) continue;
    if (!(cur > prev)) continue;
    if (!(prev < th)) continue;
    let down = 0; let k = i - 1;
    while (k >= 1 && hj10[k] < hj10[k - 1]) { down += 1; k -= 1; }
    if (down < md) continue;
    pairs.push({ low: i - 1, turn: i });
  }
  if (pairs.length < 2) return false;

  // 关键：最后一个拐点必须正好是 endIdx（此刻才确认）
  const last = pairs[pairs.length - 1];
  if (last.turn !== endIdx) return false;

  // 检查最后一对与前面某一对是否构成背离
  for (let i = pairs.length - 2; i >= 0; i -= 1) {
    const p = pairs[i]; const q = last;
    const gap = q.low - p.low;
    if (gap < gp) continue;
    // 中间反弹幅度
    let peak = -Infinity;
    for (let k = p.turn; k < q.low; k += 1) if (Number.isFinite(hj10[k])) peak = Math.max(peak, hj10[k]);
    if (peak >= rc) continue;
    if (!(hj10[q.low] > hj10[p.low])) continue;
    if (!(closes[q.low] < closes[p.low])) continue;
    return true;
  }
  return false;
}

/* ---------------------------------------------------------- 主流程 */

const mode = process.argv[2] ?? 'vanish';
const limit = Number(process.argv[3] ?? 300);

console.log('='.repeat(96));
console.log(mode === 'vanish'
  ? '【问题 1】盘中信号消失 —— 25 个月数据检验'
  : '【问题 2】倒果为因 —— 25 个月数据检验');
console.log('='.repeat(96));
console.log('');

// 收集样本股票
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

// ============================================================
if (mode === 'vanish') {
  // 检验：盘中各时点的信号 vs 收盘信号
  const records = [];
  for (const s of sample) {
    const byDay5 = readLc5(s.lc5);
    const dayBars = readDay(s.day);
    const dayClose = new Map(dayBars.map((b) => [b.date, b]));
    const dates = [...byDay5.keys()].sort();
    // 需要连续的历史做 HJ10
    const all15 = [];
    const dayIndexMap = new Map();
    for (const d of dates) {
      const b15 = to15(byDay5.get(d));
      if (b15.length !== 16) continue;
      dayIndexMap.set(d, all15.length);
      all15.push(...b15);
    }
    if (all15.length < 100) continue;
    const hj = hj10Series(all15);
    const closes = all15.map((b) => b.close);

    // 只看后半段（避免历史不足）
    const startDay = Math.floor(dates.length * 0.5);
    for (let di = startDay; di < dates.length; di += 1) {
      const d = dates[di];
      const baseIdx = dayIndexMap.get(d);
      if (baseIdx === undefined) continue;

      // 收盘信号：用全日 16 根，看当天最后一根是否确认了背离
      //   注意「当天」的确认点可以是当天任意一根 K 线，所以检查全天
      let closeSignal = false;
      for (let k = 0; k < 16; k += 1) {
        if (hasDivergence(hj, closes, baseIdx + k, {})) { closeSignal = true; break; }
      }

      // 逐时点：截至该时点是否已确认背离
      const slotSignals = [];
      for (let k = 0; k < 16; k += 1) {
        let sig = false;
        for (let j = 0; j <= k; j += 1) {
          if (hasDivergence(hj, closes, baseIdx + j, {})) { sig = true; break; }
        }
        slotSignals.push(sig);
      }
      records.push({ date: d, closeSignal, slotSignals });
    }
  }
  console.log(`收集 ${records.length} 个交易日\n`);
  if (records.length < 50) { console.log('样本不足'); process.exit(0); }

  const out = [];
  const add = (x) => { out.push(x); console.log(x); };

  add('='.repeat(96));
  add('盘中时点信号 vs 收盘信号');
  add('='.repeat(96));
  add('');
  add('时点     盘中出现次数   其中收盘仍在   消失数   消失率');
  add('-'.repeat(96));
  let totalAny = 0; let totalVanish = 0;
  for (let k = 0; k < 12; k += 1) {
    const label = TIME_LABELS[k + 4];
    const has = records.filter((r) => r.slotSignals[k]).length;
    const vanish = records.filter((r) => r.slotSignals[k] && !r.closeSignal).length;
    if (has === 0) continue;
    const rate = (vanish / has) * 100;
    totalAny += has; totalVanish += vanish;
    add(`${label.padEnd(10)}${String(has).padStart(12)}${String(has - vanish).padStart(14)}${String(vanish).padStart(9)}${rate.toFixed(1).padStart(8)}%`);
  }
  add('-'.repeat(96));
  add(`合计${String(totalAny).padStart(14)}${String(totalAny - totalVanish).padStart(20)}${String(totalVanish).padStart(9)}${(totalVanish / totalAny * 100).toFixed(1).padStart(8)}%`);
  add('');
  add(`收盘有信号的交易日：${records.filter((r) => r.closeSignal).length} / ${records.length}（${(records.filter((r) => r.closeSignal).length / records.length * 100).toFixed(1)}%）`);
  add('');
  add('结论：');
  add(`  盘中信号消失率 = ${(totalVanish / totalAny * 100).toFixed(1)}%`);
  add(`  说明 ${totalAny > 0 ? (100 - totalVanish / totalAny * 100).toFixed(1) : 0}% 的盘中信号到收盘仍然成立`);
  add('');
  add('注：本检验用的是「15分钟信号本身」，不含日线过滤条件。');
  add('    日线条件翻转是另一回事（需要盘中临时算日线HJ10/MACD）。');
  add('');

  fs.writeFileSync('vanish-25m-report.txt', out.join('\n'), 'utf8');
  console.log('报告：vanish-25m-report.txt');
}
