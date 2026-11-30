/**
 * 验证正向组合的可靠性 —— 重点检查 2024 年样本缺失问题
 *
 * 问题：正向组合在 2024 年大多无数据（因为 2024 只有 112 条信号），
 *      意味着「三年稳定」实际上是「两年验证」。
 *
 * 这里只保留三年都有 ≥10 条样本的组合。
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
  const tc = c[idx('T+1收盘卖%')];
  const dt = /(\d{4})/.exec(c[idx('买入时间')] ?? '');
  if (!dt) continue;
  const rec = { year: dt[1], y: t1, cLoss: tc === '' ? null : Number(tc) < 0, grade: c[idx('跌幅评级')] };
  for (const sc of STATE_COLS) rec[sc] = c[idx(sc)] || null;
  rows.push(rec);
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const baseMean = mean(rows.map((r) => r.y));
const baseCLoss = (rows.filter((r) => r.cLoss === true).length / rows.filter((r) => r.cLoss !== null).length) * 100;

console.log(`有效样本：${rows.length}`);
console.log(`基准：收益 ${baseMean.toFixed(2)}%，C亏损 ${baseCLoss.toFixed(2)}%\n`);

// 每年基准
const baseByYear = {};
for (const y of ['2024', '2025', '2026']) {
  const g = rows.filter((r) => r.year === y);
  baseByYear[y] = mean(g.map((r) => r.y));
}
console.log('各年基准收益：', Object.entries(baseByYear).map(([y, v]) => `${y}=${v.toFixed(2)}%`).join('  '));
console.log('');

const STATES = ['上升加速', '上升减速', '下降减速', '下降加速', '持平'];
const out = [];
const add = (x) => { out.push(x); console.log(x); };

/** 严格评估：要求每年 ≥ 10 样本 */
function strictEval(sub) {
  if (sub.length < 80) return null;
  const ys = sub.map((r) => r.y);
  const ck = sub.filter((r) => r.cLoss !== null);
  const yearly = {};
  for (const y of ['2024', '2025', '2026']) {
    const g = sub.filter((r) => r.year === y);
    if (g.length < 10) return null;   // 样本不足直接淘汰
    yearly[y] = {
      n: g.length,
      mean: mean(g.map((r) => r.y)),
      lift: mean(g.map((r) => r.y)) - baseByYear[y],
      cLoss: (g.filter((r) => r.cLoss === true).length / (g.filter((r) => r.cLoss !== null).length || 1)) * 100,
    };
  }
  const lifts = Object.values(yearly).map((v) => v.lift);
  const sameSign = lifts.every((l) => Math.sign(l) === Math.sign(lifts[0]));
  const minAbs = Math.min(...lifts.map(Math.abs));
  return {
    n: sub.length,
    mean: mean(ys),
    cLoss: (ck.filter((r) => r.cLoss).length / ck.length) * 100,
    win: (ys.filter((y) => y > 0).length / ys.length) * 100,
    yearly, sameSign, minAbs,
    avgLift: mean(lifts),
  };
}

// ============================================================
// 正向组合（严格三年）
// ============================================================
add('='.repeat(120));
add('【正向组合】要求：总样本≥80，每年≥10，三年相对当年基准同向为正');
add('='.repeat(120));
add('');
add('组合                                          样本  收益    提升   C亏损  2024提升 2025提升 2026提升 最小');
add('-'.repeat(120));

const positives = [];
for (let i = 0; i < STATE_COLS.length; i += 1) {
  for (let j = i; j < STATE_COLS.length; j += 1) {
    for (const s1 of STATES) {
      for (const s2 of (j === i ? [null] : STATES)) {
        const sub = rows.filter((r) => r[STATE_COLS[i]] === s1 && (j === i || r[STATE_COLS[j]] === s2));
        const e = strictEval(sub);
        if (!e || !e.sameSign || e.avgLift <= 0.3) continue;
        const desc = j === i
          ? `${STATE_COLS[i].replace('态', '')}=${s1}`
          : `${STATE_COLS[i].replace('态', '')}=${s1} + ${STATE_COLS[j].replace('态', '')}=${s2}`;
        positives.push({ desc, ...e });
      }
    }
  }
}
positives.sort((a, b) => b.minAbs - a.minAbs);
for (const p of positives) {
  add(`${p.desc.padEnd(46)}${String(p.n).padStart(4)}${p.mean.toFixed(2).padStart(7)}%${('+' + p.avgLift.toFixed(2) + '%').padStart(7)}`
    + `${p.cLoss.toFixed(1).padStart(6)}%`
    + `${p.yearly['2024'].lift >= 0 ? '+' : ''}${p.yearly['2024'].lift.toFixed(1)}`.padStart(9)
    + `${p.yearly['2025'].lift >= 0 ? '+' : ''}${p.yearly['2025'].lift.toFixed(1)}`.padStart(9)
    + `${p.yearly['2026'].lift >= 0 ? '+' : ''}${p.yearly['2026'].lift.toFixed(1)}`.padStart(9)
    + ` +${p.minAbs.toFixed(2)}`);
}
add('');
add(`共 ${positives.length} 个组合满足「三年全部同向为正」`);
add('');

// ============================================================
// 三元组合（日线双降为核心）
// ============================================================
add('='.repeat(120));
add('【三元组合】日线双降为基础，叠加第三周期');
add('='.repeat(120));
add('');
const dayDD = rows.filter((r) => r['日线HJ10态'] === '下降减速' && r['日线MACD态'] === '下降减速');
const ddEval = strictEval(dayDD);
add(`基础「日线双降」：样本 ${ddEval.n}，收益 ${ddEval.mean.toFixed(2)}%，C亏损 ${ddEval.cLoss.toFixed(1)}%`);
add(`  2024 +${ddEval.yearly['2024'].lift.toFixed(1)}%  2025 +${ddEval.yearly['2025'].lift.toFixed(1)}%  2026 +${ddEval.yearly['2026'].lift.toFixed(1)}%`);
add('');
add('叠加条件                                    样本  收益    提升   C亏损  2024提升 2025提升 2026提升 最小');
add('-'.repeat(120));

const others = ['30分HJ10态', '30分MACD态', '60分HJ10态', '60分MACD态', '120分HJ10态', '120分MACD态'];
const triples = [];
for (const oc of others) {
  for (const st of STATES) {
    const sub = dayDD.filter((r) => r[oc] === st);
    const e = strictEval(sub);
    if (!e) continue;
    const desc = `日线双降 + ${oc.replace('态', '')}=${st}`;
    triples.push({ desc, ...e });
  }
}
triples.sort((a, b) => b.avgLift - a.avgLift);
for (const t of triples) {
  const flag = t.sameSign && t.avgLift > 0.3 ? ' ✔' : '';
  add(`${t.desc.padEnd(44)}${String(t.n).padStart(4)}${t.mean.toFixed(2).padStart(7)}%${(t.avgLift >= 0 ? '+' : '') + t.avgLift.toFixed(2) + '%'}`.padEnd(66)
    + `${t.cLoss.toFixed(1).padStart(6)}%`
    + `${t.yearly['2024'].lift >= 0 ? '+' : ''}${t.yearly['2024'].lift.toFixed(1)}`.padStart(9)
    + `${t.yearly['2025'].lift >= 0 ? '+' : ''}${t.yearly['2025'].lift.toFixed(1)}`.padStart(9)
    + `${t.yearly['2026'].lift >= 0 ? '+' : ''}${t.yearly['2026'].lift.toFixed(1)}`.padStart(9)
    + ` +${t.minAbs.toFixed(2)}${flag}`);
}
add('');

// ============================================================
// 最稳的负向组合
// ============================================================
add('='.repeat(120));
add('【最稳的负面组合】三年全部为负，应剔除');
add('='.repeat(120));
add('');
add('组合                                          样本  收益    提升   C亏损  三年提升');
add('-'.repeat(120));
const negatives = [];
for (let i = 0; i < STATE_COLS.length; i += 1) {
  for (let j = i; j < STATE_COLS.length; j += 1) {
    for (const s1 of STATES) {
      for (const s2 of (j === i ? [null] : STATES)) {
        const sub = rows.filter((r) => r[STATE_COLS[i]] === s1 && (j === i || r[STATE_COLS[j]] === s2));
        const e = strictEval(sub);
        if (!e || !e.sameSign || e.avgLift > -0.3) continue;
        const desc = j === i
          ? `${STATE_COLS[i].replace('态', '')}=${s1}`
          : `${STATE_COLS[i].replace('态', '')}=${s1} + ${STATE_COLS[j].replace('态', '')}=${s2}`;
        negatives.push({ desc, ...e });
      }
    }
  }
}
negatives.sort((a, b) => a.avgLift - b.avgLift);
for (const p of negatives.slice(0, 15)) {
  add(`${p.desc.padEnd(46)}${String(p.n).padStart(4)}${p.mean.toFixed(2).padStart(7)}%${(p.avgLift.toFixed(2) + '%').padStart(7)}`
    + `${p.cLoss.toFixed(1).padStart(6)}%`
    + `${p.yearly['2024'].lift.toFixed(1)} / ${p.yearly['2025'].lift.toFixed(1)} / ${p.yearly['2026'].lift.toFixed(1)}`.padStart(20));
}
add('');

fs.writeFileSync('combo-strict-report.txt', out.join('\n'), 'utf8');
console.log('报告：combo-strict-report.txt');
