/**
 * 检验「真正的盘中消失」：日线过滤条件翻转
 *
 * ============================================================
 * 机制说明
 * ============================================================
 *
 * 扫描命令包含两个日线过滤条件：
 *   --daily-hj10-down=false    要求 日线HJ10(T) >= 日线HJ10(T-1)
 *   --daily-macd-down=false    要求 日线MACD柱(T) >= 日线MACD柱(T-1)
 *
 * 盘中扫描时：
 *   日线 HJ10/MACD 需要「当日收盘价」才能算
 *   但盘中还没收盘 → 用「当前最新价」当作当日收盘价，临时算出指标
 *
 * 收盘时：
 *   真实收盘价确定 → 重新算日线指标 → 可能翻转
 *
 * 【消失】= 盘中临时算满足条件，收盘真实算不满足
 *
 * ============================================================
 * 目标变量
 * ============================================================
 *   y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 *   买入价 = 信号拐点那根 15 分钟 K 线的收盘价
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

/** 日线 HJ10（接在历史后面） */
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

/** 日线 MACD 柱 = (DIF − DEA) × 2 */
function dailyMacdHist(bars) {
  const closes = bars.map((b) => b.close);
  const e12 = emaSeries(closes, 12);
  const e26 = emaSeries(closes, 26);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = emaSeries(dif, 9);
  return dif.map((v, i) => 2 * (v - dea[i]));
}

/**
 * 用「临时当日 bar」算日线条件是否成立。
 *
 * @param {object[]} hist 历史日线（不含当日）
 * @param {{open,high,low,close}} todayBar 当日（可能是盘中临时构造的）
 * @returns {{hj10Ok, macdOk}}
 */
function evalDailyFilter(hist, todayBar) {
  const bars = [...hist, todayBar];
  if (bars.length < 60) return null;
  const hj = dailyHj10(bars);
  const mh = dailyMacdHist(bars);
  const n = bars.length;
  if (!Number.isFinite(hj[n - 1]) || !Number.isFinite(hj[n - 2])) return null;
  if (!Number.isFinite(mh[n - 1]) || !Number.isFinite(mh[n - 2])) return null;
  return {
    hj10Ok: hj[n - 1] >= hj[n - 2],
    macdOk: mh[n - 1] >= mh[n - 2],
    hj10Now: hj[n - 1], hj10Prev: hj[n - 2],
    macdNow: mh[n - 1], macdPrev: mh[n - 2],
  };
}

/* ---------------------------------------------------------- 主流程 */

const limit = Number(process.argv[2] ?? 200);

console.log('='.repeat(96));
console.log('【问题 1 续】真正的「盘中消失」—— 日线过滤条件翻转');
console.log('='.repeat(96));
console.log('');
console.log('日线条件（与扫描命令一致）：');
console.log('  --daily-hj10-down=false  →  日线HJ10(T) >= 日线HJ10(T-1)');
console.log('  --daily-macd-down=false  →  日线MACD柱(T) >= 日线MACD柱(T-1)');
console.log('');
console.log('盘中：用「截至该时点的最新价」当作当日收盘价，临时算日线指标');
console.log('收盘：用真实收盘价重算');
console.log('');

// 收集样本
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

const records = [];
for (const s of sample) {
  let byDay5; let dayBars;
  try { byDay5 = readLc5(s.lc5); dayBars = readDay(s.day); } catch { continue; }
  if (dayBars.length < 80) continue;
  const dayCloseMap = new Map(dayBars.map((b) => [b.date, b]));
  const dates5 = [...byDay5.keys()].sort();

  for (let di = 0; di < dates5.length; di += 1) {
    const d = dates5[di];
    const bars15raw = byDay5.get(d);
    if (!bars15raw || bars15raw.length !== 48) continue;
    // 15 分钟聚合
    const b15 = [];
    for (let i = 0; i + 2 < bars15raw.length; i += 3) {
      const g = bars15raw.slice(i, i + 3);
      b15.push({
        open: g[0].open, high: Math.max(...g.map((x) => x.high)),
        low: Math.min(...g.map((x) => x.low)), close: g[2].close,
      });
    }
    if (b15.length !== 16) continue;

    // 历史日线（严格不含当日）
    const histIdx = dayBars.findIndex((b) => b.date === d);
    if (histIdx < 60) continue;
    const hist = dayBars.slice(0, histIdx);

    // 收盘状态
    const realClose = dayCloseMap.get(d);
    if (!realClose) continue;
    const closeEval = evalDailyFilter(hist, realClose);
    if (!closeEval) continue;
    const closePass = closeEval.hj10Ok && closeEval.macdOk;

    // 逐时点
    const slotPass = [];
    let runningHigh = -Infinity; let runningLow = Infinity;
    for (let k = 0; k < 16; k += 1) {
      runningHigh = Math.max(runningHigh, b15[k].high);
      runningLow = Math.min(runningLow, b15[k].low);
      const tempBar = {
        open: b15[0].open,
        high: runningHigh,
        low: runningLow,
        close: b15[k].close,   // 用该时点收盘价当临时日收盘
      };
      const ev = evalDailyFilter(hist, tempBar);
      if (!ev) { slotPass.push(null); continue; }
      slotPass.push(ev.hj10Ok && ev.macdOk);
    }
    records.push({ date: d, closePass, slotPass });
  }
}

console.log(`收集 ${records.length} 个交易日\n`);
if (records.length < 100) { console.log('样本不足'); process.exit(0); }

const out = [];
const add = (x) => { out.push(x); console.log(x); };

add('='.repeat(96));
add('日线条件翻转统计');
add('='.repeat(96));
add('');
const closePassCount = records.filter((r) => r.closePass).length;
add(`收盘时日线条件通过的交易日：${closePassCount} / ${records.length}（${(closePassCount / records.length * 100).toFixed(1)}%）`);
add('');
add('时点     盘中通过   收盘仍在   翻转数   翻转率');
add('-'.repeat(96));
let totalPass = 0; let totalFlip = 0;
for (let k = 0; k < 16; k += 1) {
  const has = records.filter((r) => r.slotPass[k] === true).length;
  const flip = records.filter((r) => r.slotPass[k] === true && !r.closePass).length;
  if (has === 0) continue;
  const rate = (flip / has) * 100;
  totalPass += has; totalFlip += flip;
  add(`${TIME_LABELS[k].padEnd(10)}${String(has).padStart(10)}${String(has - flip).padStart(11)}${String(flip).padStart(9)}${rate.toFixed(1).padStart(8)}%`);
}
add('-'.repeat(96));
add(`合计${String(totalPass).padStart(14)}${String(totalPass - totalFlip).padStart(15)}${String(totalFlip).padStart(9)}${(totalFlip / totalPass * 100).toFixed(1).padStart(8)}%`);
add('');

// 分时点差异
add('解读：');
add('  越早的时点，盘中临时算的日线条件越不稳定（当日数据越少，越容易翻转）');
add('  15:00 时点应该 0% 翻转（此时临时价 = 真实收盘价）');
add('');

// 只看 14:45 和 15:00
const s1445 = records.filter((r) => r.slotPass[14] === true);
const s1500 = records.filter((r) => r.slotPass[15] === true);
if (s1445.length > 0) {
  const flip1445 = s1445.filter((r) => !r.closePass).length;
  add(`14:45 时点：盘中通过 ${s1445.length} 次，收盘翻转 ${flip1445} 次（${(flip1445 / s1445.length * 100).toFixed(1)}%）`);
}
if (s1500.length > 0) {
  const flip1500 = s1500.filter((r) => !r.closePass).length;
  add(`15:00 时点：盘中通过 ${s1500.length} 次，收盘翻转 ${flip1500} 次（${(flip1500 / s1500.length * 100).toFixed(1)}%）`);
}
add('');

fs.writeFileSync('daily-flip-25m-report.txt', out.join('\n'), 'utf8');
console.log('报告：daily-flip-25m-report.txt');
