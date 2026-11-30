/**
 * 多周期状态深度分析 —— 全量 3764 条信号
 *
 * 输入：multi-period-states.json（由 multi-period-states.mjs 生成）
 *
 * 分析内容：
 *   1. 各周期各状态与 T+1收益 的关系
 *   2. 分年度稳定性（关键）
 *   3. 组合筛选：哪个周期的哪个状态最好
 *   4. 与已有因子（跌幅、连涨）的叠加效果
 */
import fs from 'node:fs';

const data = JSON.parse(fs.readFileSync('multi-period-states.json', 'utf8'));
console.log(`信号数：${data.length}\n`);

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const stat = (arr) => {
  const v = arr.filter((x) => Number.isFinite(x));
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return {
    n: v.length, mean: mean(v), median: s[Math.floor(s.length / 2)],
    win: (v.filter((x) => x > 0).length / v.length) * 100,
    gt3: (v.filter((x) => x >= 3).length / v.length) * 100,
  };
};

const STATES = ['上升加速', '上升减速', '下降减速', '下降加速', '持平'];
const PERIODS = [
  ['15', '15分钟'],
  ['30', '30分钟'],
  ['60', '60分钟'],
  ['120', '120分钟'],
  ['Day', '日线'],
];
const KINDS = [['HJ10', 'HJ10'], ['MACD', 'MACD柱']];

const out = [];
const add = (x) => { out.push(x); console.log(x); };

const base = stat(data.map((r) => r.t1));
add('='.repeat(110));
add(`多周期「四象限状态」与 T+1收益 的关系（全量 ${data.length} 条）`);
add('='.repeat(110));
add('');
add('y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100');
add(`基准：均值 ${base.mean.toFixed(2)}%，中位 ${base.median.toFixed(2)}%，胜率 ${base.win.toFixed(0)}%`);
add('');
add('状态定义（对指标的三根连续K线 v1,v2,v3）：');
add('  d1 = v2−v1（前一段变化），d2 = v3−v2（当前段变化）');
add('  上升加速 = d1>0 且 d2>d1      上升减速 = d1>0 且 0<d2≤d1');
add('  下降加速 = d1<0 且 d2<d1      下降减速 = d1<0 且 d1≤d2<0');
add('');

// ============================================================
// 1. 各周期各状态
// ============================================================
for (const [pKey, pName] of PERIODS) {
  for (const [kKey, kName] of KINDS) {
    const key = `${pKey}_${kKey}`;
    const valid = data.filter((r) => r[key]);
    if (valid.length < 100) continue;

    add('='.repeat(110));
    add(`【${pName} ${kName}】`);
    add('='.repeat(110));
    add('状态        样本    占比    T+1均值   中位    胜率   ≥3%占   相对基准');
    add('-'.repeat(110));
    const rows = [];
    for (const st of STATES) {
      const sub = valid.filter((r) => r[key] === st);
      if (sub.length < 10) continue;
      const s = stat(sub.map((r) => r.t1));
      const lift = s.mean - base.mean;
      rows.push({ st, ...s, lift });
      const mark = lift >= 1.5 ? ' ★' : (lift <= -1.5 ? ' ☆' : '');
      add(`${st.padEnd(10)}${String(s.n).padStart(6)}${((s.n / valid.length) * 100).toFixed(1).padStart(7)}%`
        + `${s.mean.toFixed(2).padStart(10)}%${s.median.toFixed(2).padStart(8)}%${s.win.toFixed(0).padStart(6)}%${s.gt3.toFixed(0).padStart(7)}%`
        + `${(lift >= 0 ? '+' : '') + lift.toFixed(2)}%`.padStart(11) + mark);
    }
    if (rows.length >= 2) {
      const best = rows.reduce((a, b) => (b.mean > a.mean ? b : a));
      const worst = rows.reduce((a, b) => (b.mean < a.mean ? b : a));
      add(`  → 最优 ${best.st}（${best.mean.toFixed(2)}%）vs 最差 ${worst.st}（${worst.mean.toFixed(2)}%），差 ${(best.mean - worst.mean).toFixed(2)}%`);
    }
    add('');
  }
}

// ============================================================
// 2. 分年度稳定性（关键）
// ============================================================
add('='.repeat(110));
add('分年度稳定性检验（只列有效样本 ≥ 100 的组合）');
add('='.repeat(110));
add('');
add('周期·指标    状态        2024     2025     2026    三年同向?');
add('-'.repeat(110));

const years = ['2024', '2025', '2026'];
const stability = [];
for (const [pKey, pName] of PERIODS) {
  for (const [kKey, kName] of KINDS) {
    const key = `${pKey}_${kKey}`;
    const valid = data.filter((r) => r[key]);
    if (valid.length < 100) continue;
    for (const st of STATES) {
      const sub = valid.filter((r) => r[key] === st);
      if (sub.length < 50) continue;
      const yearly = years.map((y) => {
        const g = sub.filter((r) => String(r.date).startsWith(y));
        return g.length >= 10 ? mean(g.map((r) => r.t1)) : null;
      });
      const baseYearly = years.map((y) => {
        const g = valid.filter((r) => String(r.date).startsWith(y));
        return g.length >= 10 ? mean(g.map((r) => r.t1)) : null;
      });
      // 相对基准的提升
      const lifts = yearly.map((v, i) => (v !== null && baseYearly[i] !== null ? v - baseYearly[i] : null));
      const validLifts = lifts.filter((x) => x !== null);
      const sameSign = validLifts.length >= 2
        && validLifts.every((x) => Math.sign(x) === Math.sign(validLifts[0]));
      const avgLift = validLifts.length ? mean(validLifts) : 0;
      stability.push({ pName, kName, st, lifts, sameSign, avgLift, n: sub.length });
      const cells = yearly.map((v) => (v === null ? '   —  ' : v.toFixed(1).padStart(7)));
      add(`${(pName + kName).padEnd(12)}${st.padEnd(10)}${cells.join('')}    ${sameSign ? '✔ 同向' : '✘ 不同向'}`);
    }
  }
}
add('');

// 按「三年同向 + 提升幅度」排序
add('='.repeat(110));
add('最稳定的状态（三年提升同向，按平均提升排序）');
add('='.repeat(110));
add('');
const stable = stability.filter((s) => s.sameSign && Math.abs(s.avgLift) > 0.5)
  .sort((a, b) => b.avgLift - a.avgLift);
add('排名  周期·指标    状态        平均提升   样本   三年提升');
add('-'.repeat(110));
stable.slice(0, 15).forEach((s, i) => {
  add(`${String(i + 1).padStart(3)}.  ${(s.pName + s.kName).padEnd(12)}${s.st.padEnd(10)}`
    + `${(s.avgLift >= 0 ? '+' : '') + s.avgLift.toFixed(2)}%`.padStart(11)
    + `${String(s.n).padStart(7)}   ${s.lifts.map((v) => (v === null ? ' — ' : (v >= 0 ? '+' : '') + v.toFixed(1))).join(' / ')}`);
});
add('');

fs.writeFileSync('multi-period-analysis-report.txt', out.join('\n'), 'utf8');
console.log('报告：multi-period-analysis-report.txt');
