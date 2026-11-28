/**
 * 对比两种买入方案：
 *   A. 盘中买入：信号拐点收盘价买入
 *   B. 次日竞价买入：T+1 开盘价买入
 *
 * 两者都按「当日最高价卖出」计算上限收益。
 */
import fs from 'node:fs';

const dir = process.argv[2] ?? 'auc';
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const txt = fs.readFileSync(`${dir}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '');
const lines = txt.split(/\r?\n/).filter(Boolean);

function parseCsv(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

const header = parseCsv(lines[0]);
const idx = (n) => header.indexOf(n);
const cols = {
  code: idx('代码'), name: idx('名称'), buyPrice: idx('买入价'),
  t1High: idx('T+1最高价'), t1Ret: idx('T+1最高收益%'),
  t1Open: idx('T+1开盘价'), t1Gap: idx('T+1跳空%'), t1Auc: idx('T+1竞价收益%'),
  t2Auc: idx('T+2竞价收益%'),
  t1r: idx('T+1日内最高涨幅%'),
  upDays: idx('连涨天数'),
};

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const num = (k) => { const v = c[cols[k]]; const n = Number(v); return v === '' || !Number.isFinite(n) ? null : n; };
  rows.push({
    code: c[cols.code], name: c[cols.name],
    buyPrice: num('buyPrice'), t1High: num('t1High'),
    t1Ret: num('t1Ret'),
    t1Open: num('t1Open'), t1Gap: num('t1Gap'),
    t1Auc: num('t1Auc'), t2Auc: num('t2Auc'),
    t1r: num('t1r'), upDays: num('upDays'),
  });
}

function stat(arr) {
  const v = arr.filter((x) => x !== null && Number.isFinite(x));
  if (v.length === 0) return null;
  const sorted = [...v].sort((a, b) => a - b);
  const sum = v.reduce((a, b) => a + b, 0);
  return {
    n: v.length, mean: sum / v.length,
    median: sorted[Math.floor(sorted.length / 2)],
    win: (v.filter((x) => x > 0).length / v.length) * 100,
    gt3: (v.filter((x) => x >= 3).length / v.length) * 100,
    gt5: (v.filter((x) => x >= 5).length / v.length) * 100,
    max: Math.max(...v), min: Math.min(...v),
  };
}

console.log(`样本：${rows.length} 条信号\n`);

// ---- 1. 两种方案对比 ----
const intraday = stat(rows.map((r) => r.t1Ret));
const auction = stat(rows.map((r) => r.t1Auc));

console.log('='.repeat(84));
console.log('【1】两种买入方案对比（都是以「T+1最高价」卖出）');
console.log('='.repeat(84));
console.log('方案                 样本   平均    中位   胜率   ≥3%占  ≥5%占  最大   最小');
console.log('-'.repeat(84));
const fmt = (label, s) => `${label.padEnd(20)}${String(s.n).padStart(6)}`
  + `${s.mean.toFixed(2).padStart(8)}%${s.median.toFixed(2).padStart(7)}%`
  + `${s.win.toFixed(0).padStart(6)}%${s.gt3.toFixed(0).padStart(7)}%${s.gt5.toFixed(0).padStart(7)}%`
  + `${s.max.toFixed(1).padStart(7)}%${s.min.toFixed(1).padStart(7)}%`;
console.log(fmt('A 盘中买入', intraday));
console.log(fmt('B 次日竞价买入', auction));
console.log('');
console.log(`差异（B - A）：平均 ${(auction.mean - intraday.mean).toFixed(2)}%  `
  + `中位 ${(auction.median - intraday.median).toFixed(2)}%  `
  + `胜率 ${(auction.win - intraday.win).toFixed(1)}%`);
console.log('');

// ---- 2. 按跳空幅度分组 ----
console.log('='.repeat(84));
console.log('【2】关键：T+1 跳空幅度决定竞价买入的成本');
console.log('='.repeat(84));
const gapGroups = [
  ['大幅低开 <-3%', (r) => r.t1Gap !== null && r.t1Gap < -3],
  ['低开 -3~-1%', (r) => r.t1Gap !== null && r.t1Gap >= -3 && r.t1Gap < -1],
  ['平开 -1~+1%', (r) => r.t1Gap !== null && r.t1Gap >= -1 && r.t1Gap <= 1],
  ['高开 +1~+3%', (r) => r.t1Gap !== null && r.t1Gap > 1 && r.t1Gap <= 3],
  ['大幅高开 >+3%', (r) => r.t1Gap !== null && r.t1Gap > 3],
];
console.log('跳空幅度         样本   竞价收益  盘中收益   差异     竞价胜率  竞价≥3%');
console.log('-'.repeat(84));
for (const [label, test] of gapGroups) {
  const sub = rows.filter(test);
  if (sub.length < 10) continue;
  const a = stat(sub.map((r) => r.t1Auc));
  const b = stat(sub.map((r) => r.t1Ret));
  if (!a || !b) continue;
  console.log(`${label.padEnd(16)}${String(a.n).padStart(6)}`
    + `${a.mean.toFixed(2).padStart(9)}%${b.mean.toFixed(2).padStart(9)}%`
    + `${(a.mean - b.mean).toFixed(2).padStart(8)}%`
    + `${a.win.toFixed(0).padStart(9)}%${a.gt3.toFixed(0).padStart(9)}%`);
}
console.log('');

// ---- 3. 跳空分布 ----
const gaps = rows.map((r) => r.t1Gap).filter((x) => x !== null);
gaps.sort((a, b) => a - b);
console.log('【3】T+1 跳空分布');
for (const q of [0.1, 0.25, 0.5, 0.75, 0.9]) {
  console.log(`  P${String(Math.round(q * 100)).padStart(2)} = ${gaps[Math.floor(gaps.length * q)].toFixed(2)}%`);
}
const gapUp = gaps.filter((g) => g > 0).length;
const gapDown = gaps.filter((g) => g < 0).length;
console.log(`  高开：${gapUp} 条（${((gapUp / gaps.length) * 100).toFixed(1)}%）`);
console.log(`  低开：${gapDown} 条（${((gapDown / gaps.length) * 100).toFixed(1)}%）`);
console.log('');

// ---- 4. 组合建议 ----
console.log('='.repeat(84));
console.log('【4】哪种情况下竞价买入更优？');
console.log('='.repeat(84));
const better = rows.filter((r) => r.t1Auc !== null && r.t1Ret !== null && r.t1Auc > r.t1Ret);
const worse = rows.filter((r) => r.t1Auc !== null && r.t1Ret !== null && r.t1Auc <= r.t1Ret);
console.log(`  竞价优于盘中：${better.length} 条（${((better.length / (better.length + worse.length)) * 100).toFixed(1)}%）`);
console.log(`  盘中优于竞价：${worse.length} 条`);
console.log('');
const betterGaps = better.map((r) => r.t1Gap).filter((x) => x !== null);
const worseGaps = worse.map((r) => r.t1Gap).filter((x) => x !== null);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
if (betterGaps.length && worseGaps.length) {
  console.log(`  竞价更优组的平均跳空：${mean(betterGaps).toFixed(2)}%`);
  console.log(`  盘中更优组的平均跳空：${mean(worseGaps).toFixed(2)}%`);
  console.log('');
  console.log('  规律：低开越多，竞价买入越划算（买到更便宜的筹码）');
}

// ---- 5. 最佳组合 ----
console.log('');
console.log('='.repeat(84));
console.log('【5】实用策略：低开时竞价买入');
console.log('='.repeat(84));
const lowOpen = rows.filter((r) => r.t1Gap !== null && r.t1Gap < -1);
if (lowOpen.length >= 20) {
  const a = stat(lowOpen.map((r) => r.t1Auc));
  const b = stat(lowOpen.map((r) => r.t1Ret));
  console.log(`  条件：T+1 低开超过 1%（${lowOpen.length} 条，占 ${((lowOpen.length / rows.length) * 100).toFixed(1)}%）`);
  console.log(`  竞价买入：平均 ${a.mean.toFixed(2)}%  中位 ${a.median.toFixed(2)}%  胜率 ${a.win.toFixed(0)}%  ≥3%占 ${a.gt3.toFixed(0)}%`);
  console.log(`  盘中买入：平均 ${b.mean.toFixed(2)}%  中位 ${b.median.toFixed(2)}%  胜率 ${b.win.toFixed(0)}%  ≥3%占 ${b.gt3.toFixed(0)}%`);
  console.log(`  提升：${(a.mean - b.mean).toFixed(2)} 个百分点`);
}
