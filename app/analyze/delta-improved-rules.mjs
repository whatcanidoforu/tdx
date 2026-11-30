/**
 * 改进验证：寻找「双向稳定」的 Delta 评价方法
 *
 * ============================================================
 * 目标
 * ============================================================
 * 当前「反转评价」（稳健/一般/临界）只看单边：
 *   盘中 Delta 大 → 判为稳健
 *
 * 但实测发现：
 *   · 盘中 Delta 恰好超过阈值 → 收盘大概率跌破（B，消失）
 *   · 盘中 Delta 远高于阈值  → 收盘也大幅下滑（均值回归），同样跌破
 *   · 盘中 Delta 很大但收盘才出现（C，无中生有）→ 盘中根本看不到
 *
 * 所以「盘中 Delta 大」不等于「稳健」。
 *
 * ============================================================
 * 改进思路
 * ============================================================
 * 方案 A：双向验证
 *   要求「盘中 Delta 达标」且「Delta 不处于均值回归区」
 *   · 均值回归区 = |Delta| 过大，容易回撤
 *   · 实现：HJ10Δ 在 [0.5, 3] 区间内（够大但不极端）
 *
 * 方案 B：看 Delta 的「趋势」
 *   要求「今天的 Delta」和「昨天的 Delta」同向
 *   · 如果 Delta 连续上升 → 趋势稳定
 *   · 如果 Delta 从高位回落 → 不稳定
 *
 * 方案 C：用「指标绝对值」而非 Delta
 *   HJ10 绝对值高（如 > 30）说明处于上升趋势中
 *   · 比 Delta 更稳定（Delta 是差值，噪音大）
 *
 * 方案 D：组合方案
 *   Delta 达标 + 指标绝对值高 + 不处于极端区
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

/** 计算全部字段 */
function calcAll(hist, todayBar) {
  const bars = [...hist, todayBar];
  if (bars.length < 65) return null;
  const { hj10, macd } = dailyIndicators(bars);
  const n = bars.length;
  if (!Number.isFinite(hj10[n - 1]) || !Number.isFinite(hj10[n - 2]) || !Number.isFinite(hj10[n - 3])) return null;
  if (!Number.isFinite(macd[n - 1]) || !Number.isFinite(macd[n - 2]) || !Number.isFinite(macd[n - 3])) return null;
  return {
    hj10Now: hj10[n - 1],
    hj10Delta: hj10[n - 1] - hj10[n - 2],
    hj10DeltaPrev: hj10[n - 2] - hj10[n - 3],
    macdNow: macd[n - 1],
    macdDelta: macd[n - 1] - macd[n - 2],
    macdDeltaPrev: macd[n - 2] - macd[n - 3],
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
console.log(`抽样 ${sample.length} 只股票...`);

const recs = [];
for (const s of sample) {
  let byDay5; let dayBars;
  try { byDay5 = readLc5(s.lc5); dayBars = readDay(s.day); } catch { continue; }
  if (dayBars.length < 110) continue;
  for (const [d, raw] of byDay5) {
    if (raw.length !== 48) continue;
    const histIdx = dayBars.findIndex((b) => b.date === d);
    if (histIdx < 65) continue;
    const hist = dayBars.slice(0, histIdx);
    const realBar = dayBars[histIdx];
    const closeAll = calcAll(hist, realBar);
    if (!closeAll) continue;

    let runH = -Infinity; let runL = Infinity;
    for (let k = 0; k <= K; k += 1) {
      runH = Math.max(runH, raw[k].high);
      runL = Math.min(runL, raw[k].low);
    }
    const slotAll = calcAll(hist, { open: raw[0].open, high: runH, low: runL, close: raw[K].close });
    if (!slotAll) continue;
    recs.push({ slotAll, closeAll });
  }
}

console.log(`收集 ${recs.length} 个交易日（14:45）\n`);
if (recs.length < 1000) { console.log('样本不足'); process.exit(0); }

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const out = [];
const add = (x) => { out.push(x); console.log(x); };

// 基准
const base = recs.filter((r) =>
  r.slotAll.hj10Delta >= 0 && r.slotAll.macdDelta >= 0).length;

// 各候选规则
const RULES = [
  {
    name: '当前推荐（HJ10Δ≥0.5 且 MACDΔ≥0.01）',
    slot: (s) => s.hj10Delta >= 0.5 && s.macdDelta >= 0.01,
    close: (c) => c.hj10Delta >= 0.5 && c.macdDelta >= 0.01,
  },
  {
    name: 'A: 双向+区间约束（Δ 0.5~3 且 MACDΔ 0.01~0.5）',
    slot: (s) => s.hj10Delta >= 0.5 && s.hj10Delta <= 3 && s.macdDelta >= 0.01 && s.macdDelta <= 0.5,
    close: (c) => c.hj10Delta >= 0.5 && c.hj10Delta <= 3 && c.macdDelta >= 0.01 && c.macdDelta <= 0.5,
  },
  {
    name: 'B: 看Delta趋势（今昨Delta同向）',
    slot: (s) => s.hj10Delta >= 0.5 && s.macdDelta >= 0.01 && s.hj10DeltaPrev >= 0,
    close: (c) => c.hj10Delta >= 0.5 && c.macdDelta >= 0.01 && c.hj10DeltaPrev >= 0,
  },
  {
    name: 'C: 看指标绝对值（HJ10>30 且 MACD>0）',
    slot: (s) => s.hj10Now > 30 && s.macdNow > 0,
    close: (c) => c.hj10Now > 30 && c.macdNow > 0,
  },
  {
    name: 'D: 组合（Delta达标 + HJ10绝对值>30 + MACD>0）',
    slot: (s) => s.hj10Delta >= 0.5 && s.macdDelta >= 0.01 && s.hj10Now > 30 && s.macdNow > 0,
    close: (c) => c.hj10Delta >= 0.5 && c.macdDelta >= 0.01 && c.hj10Now > 30 && c.macdNow > 0,
  },
  {
    name: 'E: 只看 HJ10 绝对值（HJ10>20，不用Delta）',
    slot: (s) => s.hj10Now > 20,
    close: (c) => c.hj10Now > 20,
  },
  {
    name: 'F: 只看原始条件（Δ≥0）',
    slot: (s) => s.hj10Delta >= 0 && s.macdDelta >= 0,
    close: (c) => c.hj10Delta >= 0 && c.macdDelta >= 0,
  },
];

add('='.repeat(110));
add('改进验证：寻找「双向稳定」的评价规则（14:45 时点）');
add('='.repeat(110));
add('');
add('双向指标定义：');
add('  B占比 = 盘中达标但收盘不达标 / 盘中达标   → 「消失率」，越低越好');
add('  C占比 = 收盘达标但盘中不达标 / 收盘达标   → 「无中生有率」，越低越好');
add('  稳定性得分 = 1 − (B占比 + C占比) / 2     → 越高越好');
add('');
add('规则                                          A(有收有)  B(消失)  C(凭空)  B占比   C占比   稳定分  保留率');
add('-'.repeat(110));

const results = [];
for (const rule of RULES) {
  let A = 0; let B = 0; let C = 0;
  for (const r of recs) {
    const slotPass = rule.slot(r.slotAll);
    const closePass = rule.close(r.closeAll);
    if (slotPass && closePass) A += 1;
    else if (slotPass && !closePass) B += 1;
    else if (!slotPass && closePass) C += 1;
  }
  const slotTotal = A + B;
  const closeTotal = A + C;
  if (slotTotal < 50) { add(`${rule.name.padEnd(46)}样本不足`); continue; }
  const bRate = (B / slotTotal) * 100;
  const cRate = (C / closeTotal) * 100;
  const stableScore = 100 - (bRate + cRate) / 2;
  const retain = (slotTotal / base) * 100;
  results.push({ name: rule.name, A, B, C, bRate, cRate, stableScore, retain, slotTotal, closeTotal });
  add(`${rule.name.padEnd(46)}${String(A).padStart(8)}${String(B).padStart(8)}${String(C).padStart(8)}`
    + `${bRate.toFixed(1).padStart(7)}%${cRate.toFixed(1).padStart(7)}%${stableScore.toFixed(1).padStart(8)}${retain.toFixed(1).padStart(8)}%`);
}
add('');

// 排序
add('='.repeat(110));
add('按「稳定性得分」排序');
add('='.repeat(110));
add('');
results.sort((a, b) => b.stableScore - a.stableScore);
add('排名  规则                                         稳定分   保留率   B占比   C占比');
add('-'.repeat(110));
results.forEach((r, i) => {
  add(`${String(i + 1).padStart(3)}.  ${r.name.padEnd(46)}${r.stableScore.toFixed(1).padStart(7)}${r.retain.toFixed(1).padStart(8)}%${r.bRate.toFixed(1).padStart(7)}%${r.cRate.toFixed(1).padStart(7)}%`);
});
add('');

fs.writeFileSync('delta-improved-rules-report.txt', out.join('\n'), 'utf8');
console.log('报告：delta-improved-rules-report.txt');
