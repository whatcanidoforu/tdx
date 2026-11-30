/**
 * 双向检验：盘中没信号 → 收盘出现信号（「无中生有」）
 *
 * ============================================================
 * 背景
 * ============================================================
 * 之前只做了单向检验：
 *   盘中有 → 收盘没有 = 「消失」（翻转率 14~20%）
 *
 * 但还有反方向：
 *   盘中无 → 收盘有 = 「无中生有」
 *   即：盘中看日线条件不满足，但收盘价上涨让日线 MACD/HJ10 升高，
 *       条件变成满足了
 *
 * 这对策略有实际影响：
 *   · 如果「无中生有」比例高，说明盘后看到的信号在盘中根本捕捉不到
 *   · 盘后扫描的结果不等于盘中能抓到的结果
 *
 * ============================================================
 * 检验方法
 * ============================================================
 * 对每个交易日、每个时点：
 *   状态1 = 盘中 Delta >= 阈值（看多）
 *   状态2 = 收盘 Delta >= 阈值（收盘后看多）
 *
 *   四象限：
 *     A. 盘中看多 + 收盘看多   = 稳定看多（可交易）
 *     B. 盘中看多 + 收盘看空   = 「消失」
 *     C. 盘中看空 + 收盘看多   = 「无中生有」
 *     D. 盘中看空 + 收盘看空   = 稳定看空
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
    const slotDeltas = [];
    for (let k = 0; k < 16; k += 1) {
      const cur = raw[k];
      runH = Math.max(runH, cur.high);
      runL = Math.min(runL, cur.low);
      const tempBar = k === 15 ? realBar : {
        open: raw[0].open, high: runH, low: runL, close: cur.close,
      };
      slotDeltas.push(calcDelta(hist, tempBar));
    }
    recs.push({ closeDelta, slotDeltas });
  }
}

console.log(`收集 ${recs.length} 个交易日\n`);
if (recs.length < 500) { console.log('样本不足'); process.exit(0); }

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const out = [];
const add = (x) => { out.push(x); console.log(x); };

// 三档阈值：原始 / 推荐 / 严格
const CASES = [
  { name: '原始条件 Δ≥0', hj: 0, md: 0 },
  { name: '推荐 0.5/0.01', hj: 0.5, md: 0.01 },
  { name: '严格 1/0.02', hj: 1, md: 0.02 },
];

for (const cs of CASES) {
  add('='.repeat(100));
  add(`【双向检验】阈值：HJ10Δ ≥ ${cs.hj}  且  MACDΔ ≥ ${cs.md}（${cs.name}）`);
  add('='.repeat(100));
  add('');
  add('时点      A盘中有收有   B盘中转无     C无中生有    D盘后总信号  B占比    C占比');
  add('-'.repeat(100));

  for (let k = 0; k < 16; k += 1) {
    let A = 0; let B = 0; let C = 0; let D = 0;
    for (const r of recs) {
      const sd = r.slotDeltas[k];
      if (!sd) continue;
      const slotPass = sd.hjDelta >= cs.hj && sd.macdDelta >= cs.md;
      const closePass = r.closeDelta.hjDelta >= cs.hj && r.closeDelta.macdDelta >= cs.md;
      if (slotPass && closePass) A += 1;
      else if (slotPass && !closePass) B += 1;
      else if (!slotPass && closePass) C += 1;
      else D += 1;
    }
    const total = A + B + C + D;
    if (total < 100) continue;
    const closeTotal = A + C;   // 收盘后有信号的
    const slotTotal = A + B;    // 盘中有信号的
    const bRate = slotTotal > 0 ? (B / slotTotal) * 100 : 0;   // 消失率
    const cRate = closeTotal > 0 ? (C / closeTotal) * 100 : 0; // 无中生有率
    const mark = (k === 0 || k === 7 || k === 14 || k === 15) ? ' ←' : '';
    add(`${TIME_LABELS[k].padEnd(10)}${String(A).padStart(10)}${String(B).padStart(11)}${String(C).padStart(11)}${String(closeTotal).padStart(12)}${bRate.toFixed(1).padStart(8)}%${cRate.toFixed(1).padStart(8)}%${mark}`);
  }
  add('');
}

add('='.repeat(100));
add('解读');
add('='.repeat(100));
add('');
add('A = 盘中看多 + 收盘看多  → 真实可交易的信号');
add('B = 盘中看多 + 收盘看空  → 「消失」（盘中看到但收盘没有）');
add('C = 盘中看空 + 收盘看多  → 「无中生有」（盘中看不到但收盘出现）');
add('D = 盘中看空 + 收盘看空  → 一致的看空');
add('');
add('B占比 = B / (A+B) = 盘中信号的消失率');
add('C占比 = C / (A+C) = 收盘信号中「盘中抓不到」的比例');
add('');
add('关键：如果 C占比 很高，说明盘后扫描出的信号在盘中根本抓不到，');
add('      实盘必须依赖盘中实时判断，不能事后复盘。');
add('');

fs.writeFileSync('delta-bidirectional-report.txt', out.join('\n'), 'utf8');
console.log('报告：delta-bidirectional-report.txt');
