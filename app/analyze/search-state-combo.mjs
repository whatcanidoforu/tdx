/**
 * 多周期状态组合搜索
 *
 * ============================================================
 * 目的
 * ============================================================
 * 8 个状态列（30/60/120分钟 + 日线 的 HJ10 与 MACD），
 * 每列 5 种取值（上升加速/上升减速/下降减速/下降加速/持平），
 * 穷举哪些组合最稳定。
 *
 * ============================================================
 * 稳定性判定标准（严格）
 * ============================================================
 * 1. 样本量 ≥ 80 条（太少不可信）
 * 2. 三年（2024/2025/2026）都有 ≥ 10 条样本
 * 3. 三年的「相对基准提升」同号（都为正 或 都为负）
 * 4. 三年提升的最小绝对值 ≥ 0.5%（不能只有一年显著）
 *
 * 收益口径：
 *   y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 * 亏损口径：
 *   C亏损 = T+1收盘卖% < 0（(T+1日收盘价 − 买入价)/买入价 < 0）
 */
import fs from 'node:fs';

const dir = process.argv[2] ?? '_combo';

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

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const lines = fs.readFileSync(`${dir}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const header = parseCsv(lines[0]);
const idx = (n) => header.indexOf(n);

const STATE_COLS = [
  '30分HJ10态', '30分MACD态', '60分HJ10态', '60分MACD态',
  '120分HJ10态', '120分MACD态', '日线HJ10态', '日线MACD态',
];

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const t1 = Number(c[idx('T+1最高收益%')]);
  if (!Number.isFinite(t1)) continue;
  const t1close = c[idx('T+1收盘卖%')];
  const dt = /(\d{4})-(\d{2})-(\d{2})/.exec(c[idx('买入时间')] ?? '');
  if (!dt) continue;
  const rec = {
    year: dt[1],
    y: t1,
    cLoss: t1close === '' ? null : Number(t1close) < 0,
    grade: c[idx('跌幅评级')],
  };
  for (const sc of STATE_COLS) rec[sc] = c[idx(sc)] || null;
  rows.push(rec);
}

console.log(`有效样本：${rows.length}\n`);

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const baseMean = mean(rows.map((r) => r.y));
const baseCLoss = (rows.filter((r) => r.cLoss === true).length / rows.filter((r) => r.cLoss !== null).length) * 100;
console.log(`基准：收益均值 ${baseMean.toFixed(2)}%，C亏损率 ${baseCLoss.toFixed(2)}%\n`);

/** 评估一个子集 */
function evalSubset(sub, label) {
  if (sub.length === 0) return null;
  const ys = sub.map((r) => r.y);
  const ck = sub.filter((r) => r.cLoss !== null);
  const cl = ck.filter((r) => r.cLoss).length;
  const yearly = [];
  for (const y of ['2024', '2025', '2026']) {
    const g = sub.filter((r) => r.year === y);
    yearly.push({
      year: y,
      n: g.length,
      mean: g.length ? mean(g.map((r) => r.y)) : null,
      cLoss: g.filter((r) => r.cLoss === true).length / (g.filter((r) => r.cLoss !== null).length || 1) * 100,
    });
  }
  return {
    label, n: sub.length,
    mean: mean(ys),
    lift: mean(ys) - baseMean,
    cLoss: ck.length ? (cl / ck.length) * 100 : null,
    win: (ys.filter((y) => y > 0).length / ys.length) * 100,
    yearly,
  };
}

/** 稳定性评分 */
function stabilityScore(r) {
  const valid = r.yearly.filter((y) => y.n >= 10 && y.mean !== null);
  if (valid.length < 2) return null;
  const lifts = valid.map((y) => y.mean - baseMean);
  const sameSign = lifts.every((l) => Math.sign(l) === Math.sign(lifts[0]));
  if (!sameSign) return null;
  const minAbs = Math.min(...lifts.map(Math.abs));
  return { years: valid.length, lifts, sameSign, minAbs };
}

const out = [];
const add = (x) => { out.push(x); console.log(x); };

// ============================================================
// 1. 单列状态（作为基线）
// ============================================================
add('='.repeat(118));
add('【1】单列状态：各周期各状态的收益');
add('='.repeat(118));
add('');
add('列            状态        样本   收益均值  提升     C亏损率   2024    2025    2026   稳定');
add('-'.repeat(118));
const STATES = ['上升加速', '上升减速', '下降减速', '下降加速', '持平'];
const singles = [];
for (const sc of STATE_COLS) {
  for (const st of STATES) {
    const sub = rows.filter((r) => r[sc] === st);
    if (sub.length < 30) continue;
    const r = evalSubset(sub, `${sc}=${st}`);
    const stab = stabilityScore(r);
    singles.push({ col: sc, state: st, ...r, stab });
    const yc = r.yearly.map((y) => (y.n >= 10 && y.mean !== null ? y.mean.toFixed(1).padStart(7) : '      —'));
    const flag = stab && stab.minAbs >= 0.5 ? '✔' : '';
    add(`${sc.padEnd(13)}${st.padEnd(10)}${String(r.n).padStart(5)}${r.mean.toFixed(2).padStart(9)}%${(r.lift >= 0 ? '+' : '') + r.lift.toFixed(2)}%`.padEnd(28)
      + `${(r.cLoss ?? 0).toFixed(1).padStart(7)}%${yc.join('')}   ${flag}`);
  }
}
add('');

// ============================================================
// 2. 两两组合
// ============================================================
add('='.repeat(118));
add('【2】两列组合搜索（要求：样本≥80，三年同向，最小提升≥0.5%）');
add('='.repeat(118));
add('');

const pairs = [];
for (let i = 0; i < STATE_COLS.length; i += 1) {
  for (let j = i + 1; j < STATE_COLS.length; j += 1) {
    for (const s1 of STATES) {
      for (const s2 of STATES) {
        const sub = rows.filter((r) => r[STATE_COLS[i]] === s1 && r[STATE_COLS[j]] === s2);
        if (sub.length < 80) continue;
        const r = evalSubset(sub, `${STATE_COLS[i]}=${s1} 且 ${STATE_COLS[j]}=${s2}`);
        const stab = stabilityScore(r);
        if (!stab || stab.minAbs < 0.5) continue;
        pairs.push({ col1: STATE_COLS[i], s1, col2: STATE_COLS[j], s2, ...r, stab });
      }
    }
  }
}

pairs.sort((a, b) => b.lift - a.lift);
add('【正向组合】（收益提升）');
add('组合                                            样本   收益    提升    C亏损   三年提升');
add('-'.repeat(118));
for (const p of pairs.filter((x) => x.lift > 0).slice(0, 12)) {
  const desc = `${p.col1.replace('态','')}=${p.s1} + ${p.col2.replace('态','')}=${p.s2}`;
  add(`${desc.padEnd(48)}${String(p.n).padStart(5)}${p.mean.toFixed(2).padStart(8)}%${('+' + p.lift.toFixed(2) + '%').padStart(8)}`
    + `${(p.cLoss ?? 0).toFixed(1).padStart(7)}%   ${p.stab.lifts.map((l) => (l >= 0 ? '+' : '') + l.toFixed(1)).join(' / ')}`);
}
add('');
add('【负向组合】（应当剔除）');
add('组合                                            样本   收益    提升    C亏损   三年提升');
add('-'.repeat(118));
for (const p of pairs.filter((x) => x.lift < 0).sort((a, b) => a.lift - b.lift).slice(0, 12)) {
  const desc = `${p.col1.replace('态','')}=${p.s1} + ${p.col2.replace('态','')}=${p.s2}`;
  add(`${desc.padEnd(48)}${String(p.n).padStart(5)}${p.mean.toFixed(2).padStart(8)}%${(p.lift.toFixed(2) + '%').padStart(8)}`
    + `${(p.cLoss ?? 0).toFixed(1).padStart(7)}%   ${p.stab.lifts.map((l) => (l >= 0 ? '+' : '') + l.toFixed(1)).join(' / ')}`);
}
add('');

// ============================================================
// 3. 「日线双降」为核心的三元组合
// ============================================================
add('='.repeat(118));
add('【3】以「日线HJ10=下降减速 且 日线MACD=下降减速」为基础，叠加其他周期');
add('='.repeat(118));
add('');

const dayDD = rows.filter((r) => r['日线HJ10态'] === '下降减速' && r['日线MACD态'] === '下降减速');
const dayDDStats = evalSubset(dayDD, '日线双降');
add(`基础：日线双降  →  样本 ${dayDDStats.n}，收益 ${dayDDStats.mean.toFixed(2)}%（提升 +${dayDDStats.lift.toFixed(2)}%），C亏损 ${dayDDStats.cLoss.toFixed(1)}%`);
add('');

const others = ['30分HJ10态', '30分MACD态', '60分HJ10态', '60分MACD态', '120分HJ10态', '120分MACD态'];
add('叠加条件                              样本   收益    提升    C亏损   三年提升');
add('-'.repeat(118));
const triples = [];
for (const oc of others) {
  for (const st of STATES) {
    const sub = dayDD.filter((r) => r[oc] === st);
    if (sub.length < 60) continue;
    const r = evalSubset(sub, `日线双降 + ${oc}=${st}`);
    const stab = stabilityScore(r);
    triples.push({ col: oc, state: st, ...r, stab });
    const yc = r.yearly.map((y) => (y.n >= 10 && y.mean !== null ? y.mean.toFixed(1) : '—'));
    const flag = stab && stab.minAbs >= 0.5 ? '✔' : '';
    add(`日线双降 + ${(oc.replace('态','') + '=' + st).padEnd(26)}${String(r.n).padStart(5)}${r.mean.toFixed(2).padStart(8)}%`
      + `${('+' + r.lift.toFixed(2) + '%').padStart(8)}${(r.cLoss ?? 0).toFixed(1).padStart(7)}%   `
      + `${yc.join(' / ')}  ${flag}`);
  }
}
add('');

// ============================================================
// 4. 最终推荐
// ============================================================
add('='.repeat(118));
add('【4】最终推荐（按「三年最小提升」排序，这是最稳健的指标）');
add('='.repeat(118));
add('');
const all = [
  ...pairs.map((p) => ({ desc: `${p.col1.replace('态','')}=${p.s1} + ${p.col2.replace('态','')}=${p.s2}`, ...p })),
  ...triples.filter((t) => t.stab && t.stab.minAbs >= 0.5).map((t) => ({ desc: `日线双降 + ${t.col.replace('态','')}=${t.state}`, ...t })),
];
all.sort((a, b) => b.stab.minAbs - a.stab.minAbs);
add('组合                                            样本   收益    提升   C亏损   三年最小提升');
add('-'.repeat(118));
for (const p of all.slice(0, 15)) {
  add(`${p.desc.padEnd(48)}${String(p.n).padStart(5)}${p.mean.toFixed(2).padStart(8)}%${('+' + p.lift.toFixed(2) + '%').padStart(8)}`
    + `${(p.cLoss ?? 0).toFixed(1).padStart(7)}%   +${p.stab.minAbs.toFixed(2)}%`);
}
add('');

fs.writeFileSync('combo-state-report.txt', out.join('\n'), 'utf8');
console.log('报告：combo-state-report.txt');
