/**
 * 寻找「低翻转率」的 Delta 阈值组合
 *
 * 目标：找出 HJ10Δ 和 MACDΔ 的阈值组合，使盘后翻转率降到 5% / 3% / 2%
 *
 * ============================================================
 * 背景
 * ============================================================
 * 当前的推荐阈值（HJ10Δ≥0.5 且 MACDΔ≥0.01）在 14:45 时点
 * 盘后翻转率高达 14.4%，因为筛选出的是「刚好踩着安全线」的信号。
 *
 * 本脚本穷举阈值组合，找出每个目标翻转率下「保留信号最多」的方案。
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

// 收集 14:45 时点的数据（最常用的盘中扫描时间）
const K = 14;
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
    const closeDelta = calcDelta(hist, dayBars[histIdx]);
    if (!closeDelta) continue;

    let runH = -Infinity; let runL = Infinity;
    for (let k = 0; k <= K; k += 1) {
      runH = Math.max(runH, raw[k].high);
      runL = Math.min(runL, raw[k].low);
    }
    const tempBar = { open: raw[0].open, high: runH, low: runL, close: raw[K].close };
    const slotDelta = calcDelta(hist, tempBar);
    if (!slotDelta) continue;
    recs.push({ slotDelta, closeDelta });
  }
}

console.log(`收集 ${recs.length} 个交易日（14:45 时点）\n`);
if (recs.length < 1000) { console.log('样本不足'); process.exit(0); }

const out = [];
const add = (x) => { out.push(x); console.log(x); };

// 基准：不加阈值
const baseCount = recs.filter((r) => r.slotDelta.hjDelta >= 0 && r.slotDelta.macdDelta >= 0).length;
add('='.repeat(100));
add('寻找低翻转率的 Delta 阈值组合（14:45 时点）');
add('='.repeat(100));
add('');
add(`基准（Δ≥0 的原始条件）：${baseCount} 天`);
add('');
add('目标：找出「翻转率达标」且「保留信号最多」的组合');
add('');

// 穷举阈值
const HJ_CANDIDATES = [0.5, 0.8, 1, 1.5, 2, 2.5, 3, 4];
const MACD_CANDIDATES = [0.01, 0.02, 0.03, 0.05, 0.08, 0.1, 0.15, 0.2];

const results = [];
for (const hj of HJ_CANDIDATES) {
  for (const md of MACD_CANDIDATES) {
    const pass = recs.filter((r) => r.slotDelta.hjDelta >= hj && r.slotDelta.macdDelta >= md);
    if (pass.length < 100) continue;
    const keep = pass.filter((r) => r.closeDelta.hjDelta >= hj && r.closeDelta.macdDelta >= md).length;
    const flip = ((pass.length - keep) / pass.length) * 100;
    const retain = (pass.length / baseCount) * 100;
    results.push({ hj, md, n: pass.length, flip, retain });
  }
}

// 找每个目标翻转率下的最优
add('目标翻转率   推荐阈值                     翻转率   保留率   样本数');
add('-'.repeat(100));
const targets = [10, 7, 5, 3, 2, 1];
const picks = [];
for (const target of targets) {
  const candidates = results.filter((r) => r.flip <= target);
  if (candidates.length === 0) {
    add(`  < ${target}%      找不到（即使最严阈值也做不到）`);
    continue;
  }
  // 保留率最高的
  candidates.sort((a, b) => b.retain - a.retain);
  const best = candidates[0];
  picks.push({ target, ...best });
  add(`  < ${String(target).padStart(2)}%       HJ10Δ≥${String(best.hj).padEnd(4)} MACDΔ≥${String(best.md).padEnd(5)}`
    + `${best.flip.toFixed(2).padStart(9)}%${best.retain.toFixed(1).padStart(8)}%${String(best.n).padStart(8)}`);
}
add('');

// 展示完整矩阵
add('='.repeat(100));
add('完整矩阵：HJ10Δ × MACDΔ → 翻转率 (保留率)');
add('='.repeat(100));
add('');
add(`          ${MACD_CANDIDATES.map((m) => ('MACD≥' + m).padStart(16)).join('')}`);
for (const hj of HJ_CANDIDATES) {
  const cells = MACD_CANDIDATES.map((md) => {
    const r = results.find((x) => x.hj === hj && x.md === md);
    if (!r) return '        —       ';
    return `${r.flip.toFixed(1)}% (${r.retain.toFixed(0)}%)`.padStart(16);
  });
  add(`HJ10≥${String(hj).padEnd(4)}${cells.join('')}`);
}
add('');

// 推荐：看实际可用的
add('='.repeat(100));
add('推荐方案');
add('='.repeat(100));
add('');
for (const p of picks) {
  if (p.target === 5 || p.target === 10 || p.target === 3) {
    const label = p.target === 10 ? '宽松（保留多）' : p.target === 5 ? '平衡（推荐）' : '严格（最稳）';
    add(`【${label}】目标翻转率 < ${p.target}%`);
    add(`  --min-hj10-delta=${p.hj}  --min-macd-delta=${p.md}`);
    add(`  实际翻转率 ${p.flip.toFixed(2)}%，保留 ${p.retain.toFixed(1)}% 的信号（${p.n}/${baseCount} 天）`);
    add('');
  }
}

fs.writeFileSync('delta-threshold-tuning.txt', out.join('\n'), 'utf8');
console.log('报告：delta-threshold-tuning.txt');
