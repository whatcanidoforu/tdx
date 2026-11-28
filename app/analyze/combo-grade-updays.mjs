/**
 * 验证「跌幅评级 + 连涨天数」组合效果
 *
 * ============================================================
 * 因子定义（全部为「信号时刻已知」，无倒果为因）
 * ============================================================
 *
 * 【价格跌幅%】
 *   = (末低点收盘价 − 首低点收盘价) / 首低点收盘价 × 100   （负值）
 *   评级：S: |跌幅|≥2.24%   A: 0.27~2.24%   B: <0.27%
 *
 * 【连涨天数】
 *   = 买入日 T 往前数，连续「当日收盘价 > 前一日收盘价」的天数
 *   （注意：T日收盘价在盘中未知，这里的"连涨天数"实际用的是 T-1 日收盘
 *     与 T-2 日收盘的比较，因为信号出现时 T 日尚未收盘）
 *
 * 【信号距开盘%】
 *   = (买入价 − T日开盘价) / T日开盘价 × 100
 *
 * ============================================================
 * 目标变量
 * ============================================================
 *   y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 *   买入价 = 信号拐点那根 15 分钟 K 线的收盘价
 */
import fs from 'node:fs';

const dir = process.argv[2] ?? 'st1';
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

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const mt = /(\d{4})-(\d{2})-(\d{2})/.exec((c[idx('买入时间')] ?? '').trim());
  if (!mt) continue;
  const t1 = Number(c[idx('T+1最高收益%')]);
  if (!Number.isFinite(t1)) continue;
  const n = (name) => {
    const v = c[idx(name)];
    const x = Number(v);
    return v === '' || !Number.isFinite(x) ? null : x;
  };
  const drop = n('价格跌幅%');
  const upDays = n('连涨天数');
  if (drop === null) continue;
  const abs = Math.abs(drop);
  rows.push({
    year: mt[1], t1, drop, upDays,
    sOpen: n('信号距开盘%'),
    grade: abs >= 2.24 ? 'S' : abs >= 0.27 ? 'A' : 'B',
  });
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const stat = (arr) => {
  const v = arr.filter((x) => x !== null && Number.isFinite(x));
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return {
    n: v.length, mean: mean(v), median: s[Math.floor(s.length / 2)],
    win: (v.filter((x) => x > 0).length / v.length) * 100,
    gt3: (v.filter((x) => x >= 3).length / v.length) * 100,
  };
};

const out = [];
const add = (s) => { out.push(s); console.log(s); };
const years = [...new Set(rows.map((r) => r.year))].sort();

add('='.repeat(96));
add('跌幅评级 × 连涨天数 组合验证');
add('='.repeat(96));
add('');
add(`样本：${rows.length} 条`);
add(`y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100`);
add('');

// ============================================================
// 1. 交叉表
// ============================================================
add('='.repeat(96));
add('【1】交叉表：跌幅评级 × 连涨天数 → y 均值（括号内样本数）');
add('='.repeat(96));
add('');
add('连涨天数只取 0 天和 1 天（2 天及以上的样本极少）');
add('');
add(`评级    ${'连涨0天'.padStart(20)}${'连涨1天'.padStart(20)}${'合计'.padStart(20)}`);
for (const g of ['S', 'A', 'B']) {
  const cells = [];
  for (const u of [0, 1]) {
    const sub = rows.filter((r) => r.grade === g && r.upDays === u);
    if (sub.length < 5) { cells.push('        —          '); continue; }
    const st = stat(sub.map((r) => r.t1));
    cells.push(`${st.mean.toFixed(2)}%(${st.n})`.padStart(20));
  }
  const all = rows.filter((r) => r.grade === g);
  const stAll = stat(all.map((r) => r.t1));
  add(`${g.padEnd(6)}${cells.join('')}${`${stAll.mean.toFixed(2)}%(${stAll.n})`.padStart(20)}`);
}
add('');

// ============================================================
// 2. 各组合的分年度稳定性
// ============================================================
add('='.repeat(96));
add('【2】各组合的分年度表现（稳定性关键）');
add('='.repeat(96));
add('');
add(`${'组合'.padEnd(24)}${'样本'.padStart(6)}${'y均值'.padStart(9)}${'中位'.padStart(9)}${'胜率'.padStart(7)}   分年度(24/25/26)`);
add('-'.repeat(96));

const combos = [
  ['全部', (r) => true],
  ['S级', (r) => r.grade === 'S'],
  ['S级 + 连涨1天', (r) => r.grade === 'S' && r.upDays === 1],
  ['S级 + 连涨0天', (r) => r.grade === 'S' && r.upDays === 0],
  ['A级', (r) => r.grade === 'A'],
  ['B级', (r) => r.grade === 'B'],
  ['S+A级', (r) => r.grade !== 'B'],
  ['S+A级 + 连涨1天', (r) => r.grade !== 'B' && r.upDays === 1],
];

const comboResults = [];
for (const [label, test] of combos) {
  const sub = rows.filter(test);
  if (sub.length < 15) continue;
  const st = stat(sub.map((r) => r.t1));
  const yearly = years.map((y) => {
    const g = sub.filter((r) => r.year === y);
    return g.length >= 3 ? mean(g.map((r) => r.t1)) : null;
  });
  comboResults.push({ label, st, yearly });
  add(`${label.padEnd(24)}${String(st.n).padStart(6)}${st.mean.toFixed(2).padStart(9)}%${st.median.toFixed(2).padStart(8)}%${st.win.toFixed(0).padStart(6)}%   ${yearly.map((v) => (v === null ? ' — ' : v.toFixed(1).padStart(4))).join('/')}`);
}
add('');

// ============================================================
// 3. 连涨天数是否带来增量
// ============================================================
add('='.repeat(96));
add('【3】关键问题：连涨天数是否带来「增量」信息？');
add('='.repeat(96));
add('');
add('方法：在同一跌幅评级内部，比较连涨 0 天 vs 连涨 1 天');
add('');
add('评级   连涨0天          连涨1天          差异');
for (const g of ['S', 'A', 'B']) {
  const s0 = rows.filter((r) => r.grade === g && r.upDays === 0);
  const s1 = rows.filter((r) => r.grade === g && r.upDays === 1);
  if (s0.length < 5 || s1.length < 5) continue;
  const a = stat(s0.map((r) => r.t1));
  const b = stat(s1.map((r) => r.t1));
  const diff = b.mean - a.mean;
  const mark = Math.abs(diff) > 1 ? (diff > 0 ? ' ★' : ' ☆') : '';
  add(`${g.padEnd(6)}${`${a.mean.toFixed(2)}%(${a.n})`.padStart(16)}${`${b.mean.toFixed(2)}%(${b.n})`.padStart(16)}${(diff >= 0 ? '+' : '') + diff.toFixed(2) + '%'}${mark}`);
}
add('');
add('解读：如果每个评级内部「连涨1天」都明显优于「连涨0天」，说明是独立增量因子');
add('     如果只在某一档有差异，可能是噪音');
add('');

// ============================================================
// 4. 逐年检验连涨的增量
// ============================================================
add('='.repeat(96));
add('【4】逐年检验：连涨1天 vs 连涨0天 的差异是否稳定');
add('='.repeat(96));
add('');
add('年份   连涨0天均值(n)      连涨1天均值(n)      差异');
for (const y of years) {
  const s0 = rows.filter((r) => r.year === y && r.upDays === 0);
  const s1 = rows.filter((r) => r.year === y && r.upDays === 1);
  if (s0.length < 10 || s1.length < 10) {
    add(`${y}  样本不足（0天:${s0.length} 1天:${s1.length}）`);
    continue;
  }
  const a = stat(s0.map((r) => r.t1));
  const b = stat(s1.map((r) => r.t1));
  const diff = b.mean - a.mean;
  add(`${y}  ${`${a.mean.toFixed(2)}%(${a.n})`.padStart(18)}${`${b.mean.toFixed(2)}%(${b.n})`.padStart(20)}${(diff >= 0 ? '+' : '') + diff.toFixed(2) + '%'}`);
}
add('');

// ============================================================
// 5. 最优组合推荐
// ============================================================
add('='.repeat(96));
add('【5】最优组合推荐（综合收益 + 稳定性）');
add('='.repeat(96));
add('');
// 计算每个组合的「稳定性得分」= 最小分年收益
const scored = comboResults.map((c) => {
  const valid = c.yearly.filter((v) => v !== null);
  const minYear = valid.length ? Math.min(...valid) : null;
  return { ...c, minYear };
}).filter((c) => c.minYear !== null);
scored.sort((a, b) => b.minYear - a.minYear);

add('按「最差年份收益」排序（稳定性优先）：');
add('');
add('排名  组合                     样本    y均值    最差年份   胜率');
add('-'.repeat(96));
scored.forEach((c, i) => {
  add(`${String(i + 1).padStart(3)}.  ${c.label.padEnd(24)}${String(c.st.n).padStart(5)}${c.st.mean.toFixed(2).padStart(9)}%${c.minYear.toFixed(2).padStart(10)}%${c.st.win.toFixed(0).padStart(6)}%`);
});
add('');

// 相对基准的提升
const base = stat(rows.map((r) => r.t1));
add(`基准（全部）：y均值 ${base.mean.toFixed(2)}%，胜率 ${base.win.toFixed(0)}%`);
add('');
add('各组合相对基准的提升：');
for (const c of scored) {
  const lift = c.st.mean - base.mean;
  add(`  ${c.label.padEnd(24)} ${(lift >= 0 ? '+' : '') + lift.toFixed(2)}%  样本占比 ${(c.st.n / rows.length * 100).toFixed(1)}%`);
}
add('');

fs.writeFileSync(`${dir}/combo-grade-updays-report.txt`, out.join('\n'), 'utf8');
console.log(`报告：${dir}/combo-grade-updays-report.txt`);
