/**
 * 卖出时机对比：6 种卖法的实际收益率
 *
 *   1. T+1 开盘（竞价）卖
 *   2. T+1 最高点卖（理论上限）
 *   3. T+1 收盘卖
 *   4. T+2 开盘卖
 *   5. T+2 最高点卖（理论上限）
 *   6. T+2 收盘卖
 *
 * 全部相对「信号日买入价」计算，是真实持仓收益。
 */
import fs from 'node:fs';

const dir = process.argv[2] ?? 'sell';
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const txt = fs.readFileSync(`${dir}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '');
const lines = txt.split(/\r?\n/).filter(Boolean);

function parseCsv(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}

const header = parseCsv(lines[0]);
const idx = (n) => header.indexOf(n);
const C = {
  t1High: idx('T+1最高收益%'), t2High: idx('T+2最高收益%'),
  t1Open: idx('T+1开盘卖%'), t1Close: idx('T+1收盘卖%'),
  t2Open: idx('T+2开盘卖%'), t2Close: idx('T+2收盘卖%'),
  sOpen: idx('信号距开盘%'), upDays: idx('连涨天数'),
  ret1: idx('T日收盘涨跌幅%'),
};

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const num = (k) => { const v = c[C[k]]; const n = Number(v); return v === '' || !Number.isFinite(n) ? null : n; };
  rows.push({
    t1High: num('t1High'), t2High: num('t2High'),
    t1Open: num('t1Open'), t1Close: num('t1Close'),
    t2Open: num('t2Open'), t2Close: num('t2Close'),
    sOpen: num('sOpen'), upDays: num('upDays'), ret1: num('ret1'),
  });
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const stat = (arr) => {
  const v = arr.filter((x) => x !== null && Number.isFinite(x));
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return {
    n: v.length, mean: mean(v), median: s[Math.floor(s.length / 2)],
    win: (v.filter((x) => x > 0).length / v.length) * 100,
    gt3: (v.filter((x) => x >= 3).length / v.length) * 100,
    gt5: (v.filter((x) => x >= 5).length / v.length) * 100,
    lt0: (v.filter((x) => x < 0).length / v.length) * 100,
    max: Math.max(...v), min: Math.min(...v),
  };
};

console.log(`样本：${rows.length} 条信号（全部以信号日买入价为成本）\n`);

// ---- 1. 六种卖法对比 ----
console.log('='.repeat(92));
console.log('【1】六种卖出时机对比');
console.log('='.repeat(92));
console.log('卖出时机            样本   平均    中位   胜率   亏损率  ≥3%占  ≥5%占');
console.log('-'.repeat(92));
const modes = [
  ['T+1 开盘卖（竞价）', 't1Open'],
  ['T+1 最高卖（上限）', 't1High'],
  ['T+1 收盘卖', 't1Close'],
  ['T+2 开盘卖', 't2Open'],
  ['T+2 最高卖（上限）', 't2High'],
  ['T+2 收盘卖', 't2Close'],
];
const results = {};
for (const [label, key] of modes) {
  const s = stat(rows.map((r) => r[key]));
  if (!s) continue;
  results[key] = s;
  console.log(`${label.padEnd(20)}${String(s.n).padStart(6)}`
    + `${s.mean.toFixed(2).padStart(8)}%${s.median.toFixed(2).padStart(7)}%`
    + `${s.win.toFixed(0).padStart(6)}%${s.lt0.toFixed(0).padStart(7)}%`
    + `${s.gt3.toFixed(0).padStart(7)}%${s.gt5.toFixed(0).padStart(7)}%`);
}
console.log('');

// ---- 2. 关键对比：T+1 开盘 vs 收盘 ----
console.log('='.repeat(92));
console.log('【2】关键问题：次日第 1 小时能守住开盘价吗？');
console.log('='.repeat(92));
const betterOpen = rows.filter((r) => r.t1Open !== null && r.t1Close !== null && r.t1Open > r.t1Close).length;
const betterClose = rows.filter((r) => r.t1Open !== null && r.t1Close !== null && r.t1Close > r.t1Open).length;
const totalPair = rows.filter((r) => r.t1Open !== null && r.t1Close !== null).length;
console.log(`  T+1开盘卖 > T+1收盘卖：${betterOpen} 条（${((betterOpen / totalPair) * 100).toFixed(1)}%）`);
console.log(`  T+1收盘卖 > T+1开盘卖：${betterClose} 条（${((betterClose / totalPair) * 100).toFixed(1)}%）`);
console.log('');
const gap1 = results.t1Open?.mean - results.t1Close?.mean;
console.log(`  平均差异（开盘卖 - 收盘卖）：${gap1.toFixed(2)} 个百分点`);
console.log(gap1 > 0 ? '  → 开盘卖更优（次日开盘后走弱）' : '  → 收盘卖更优（次日开盘后走强）');
console.log('');

// ---- 3. 持有一天 vs 两天 ----
console.log('='.repeat(92));
console.log('【3】持有一天 vs 两天');
console.log('='.repeat(92));
const t1v = results.t1Close?.mean ?? 0;
const t2v = results.t2Close?.mean ?? 0;
console.log(`  T+1收盘卖平均：${t1v.toFixed(2)}%`);
console.log(`  T+2收盘卖平均：${t2v.toFixed(2)}%`);
console.log(`  多持一天变化：${(t2v - t1v).toFixed(2)} 个百分点`);
console.log(t2v > t1v ? '  → 多持一天更好' : '  → 多持一天更差（应次日了结）');
console.log('');

// ---- 4. 可执行策略：分档卖 ----
console.log('='.repeat(92));
console.log('【4】实用策略：分档止盈 vs 一次性卖');
console.log('='.repeat(92));
// 策略A：T+1 开盘全卖
// 策略B：T+1 开盘卖一半，T+1 收盘卖一半
// 策略C：T+1 开盘卖一半，T+2 开盘卖一半
const halfOpenClose = rows.map((r) => {
  if (r.t1Open === null || r.t1Close === null) return null;
  return (r.t1Open + r.t1Close) / 2;
});
const halfOpen2Open = rows.map((r) => {
  if (r.t1Open === null || r.t2Open === null) return null;
  return (r.t1Open + r.t2Open) / 2;
});
const halfOpenHigh = rows.map((r) => {
  if (r.t1Open === null || r.t1High === null) return null;
  return (r.t1Open + r.t1High) / 2;
});
console.log('策略                          样本   平均    中位   胜率');
console.log('-'.repeat(92));
for (const [label, arr] of [
  ['A. T+1开盘全卖', rows.map((r) => r.t1Open)],
  ['B. T+1开盘一半 + T+1收盘一半', halfOpenClose],
  ['C. T+1开盘一半 + T+2开盘一半', halfOpen2Open],
  ['D. T+1开盘一半 + T+1最高一半', halfOpenHigh],
  ['E. 死等T+1最高点（上限）', rows.map((r) => r.t1High)],
]) {
  const s = stat(arr);
  if (!s) continue;
  console.log(`${label.padEnd(30)}${String(s.n).padStart(6)}`
    + `${s.mean.toFixed(2).padStart(8)}%${s.median.toFixed(2).padStart(7)}%${s.win.toFixed(0).padStart(6)}%`);
}
console.log('');

// ---- 5. 按信号质量分组看卖法 ----
console.log('='.repeat(92));
console.log('【5】好信号 vs 差信号，卖法是否要不同？');
console.log('='.repeat(92));
const fresh = rows.filter((r) => r.sOpen !== null && r.sOpen < 0);   // 信号新鲜（出现时还在跌）
const stale = rows.filter((r) => r.sOpen !== null && r.sOpen >= 0);  // 信号偏旧
for (const [label, sub] of [['信号新鲜组（距开盘<0%）', fresh], ['信号偏旧组（距开盘≥0%）', stale]]) {
  if (sub.length < 20) continue;
  const s1 = stat(sub.map((r) => r.t1Open));
  const s2 = stat(sub.map((r) => r.t1Close));
  const s3 = stat(sub.map((r) => r.t2Close));
  console.log(`\n${label}（n=${sub.length}）`);
  console.log(`  T+1开盘卖：${s1.mean.toFixed(2)}%  胜率 ${s1.win.toFixed(0)}%`);
  console.log(`  T+1收盘卖：${s2.mean.toFixed(2)}%  胜率 ${s2.win.toFixed(0)}%`);
  console.log(`  T+2收盘卖：${s3.mean.toFixed(2)}%  胜率 ${s3.win.toFixed(0)}%`);
  const best = [['T+1开盘', s1.mean], ['T+1收盘', s2.mean], ['T+2收盘', s3.mean]]
    .sort((a, b) => b[1] - a[1])[0];
  console.log(`  → 最优：${best[0]}（${best[1].toFixed(2)}%）`);
}

// ---- 6. 结论 ----
console.log('');
console.log('='.repeat(92));
console.log('【6】结论');
console.log('='.repeat(92));
const ranking = Object.entries(results)
  .filter(([, s]) => s.n > 0)
  .sort((a, b) => b[1].mean - a[1].mean);
const nameMap = {
  t1Open: 'T+1开盘卖', t1High: 'T+1最高卖', t1Close: 'T+1收盘卖',
  t2Open: 'T+2开盘卖', t2High: 'T+2最高卖', t2Close: 'T+2收盘卖',
};
console.log('  按平均收益排序：');
ranking.forEach(([k, s], i) => {
  console.log(`    ${i + 1}. ${nameMap[k].padEnd(12)} ${s.mean.toFixed(2).padStart(6)}%  胜率 ${s.win.toFixed(0)}%  亏损率 ${s.lt0.toFixed(0)}%`);
});
console.log('');
const practical = ranking.filter(([k]) => k !== 't1High' && k !== 't2High');
console.log(`  剔除「理论上限」后最优：${nameMap[practical[0][0]]}（${practical[0][1].mean.toFixed(2)}%）`);
