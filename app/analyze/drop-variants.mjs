/**
 * 跌幅变体测试 —— 以「跨年稳定性」为第一优先级
 *
 * ============================================================
 * 名词与公式定义
 * ============================================================
 *
 * 目标变量 y = T+1最高收益%
 *   = (T+1日最高价 − 买入价) / 买入价 × 100
 *   买入价 = 信号拐点那根 15 分钟 K 线的收盘价
 *
 * 样本内所有「低点」都是 HJ10 底背离链上的低点。
 * 一条背离链 = 若干低点串联，相邻低点满足：
 *   后低点 HJ10 > 前低点 HJ10（指标抬高）
 *   后低点收盘 < 前低点收盘（价格新低）
 *
 * 原有因子：
 *   价格跌幅% = (末低点收盘 − 首低点收盘) / 首低点收盘 × 100
 *              （负值，越负表示价格跌得越多）
 *
 * 待测的跌幅变体（全部只用信号时刻已知的信息）：
 *
 *   V1 drop_pct        原始跌幅（对照组）
 *                      = (末低点收盘 − 首低点收盘)/首低点收盘 × 100
 *
 *   V2 drop_speed      跌幅速率 = 跌幅 ÷ 低点数
 *                      （每个低点平均跌了多少，衡量跌的「陡」程度）
 *
 *   V3 drop_per_bar    跌幅按时间摊薄 —— 无法算（缺 K 线数），跳过
 *
 *   V4 hj_rise_pct     HJ10 抬高幅度（百分点）
 *                      = 末低点HJ10 − 首低点HJ10
 *
 *   V5 hj_rise_ratio   HJ10 相对抬升倍数
 *                      = 末低点HJ10 / 首低点HJ10   （首低点可能接近 0，需保护）
 *
 *   V6 divergence     背离强度 = 指标抬高 ÷ 价格跌幅的绝对值
 *                      = hj_rise_pct / |drop_pct|
 *                      衡量「价格创新低但指标抬高」的相对强度
 *
 *   V7 drop_x_rise    交互项 = |drop_pct| × hj_rise_pct
 *
 *   V8 drop_over_atr  跌幅 ÷ ATR —— 缺 ATR，跳过
 *
 *   V9 drop_x_since   跌幅 × 信号距开盘（两因子交互）
 *
 *   V10 drop_per_pivot_days  跌幅 ÷ 链路跨越天数 —— 需解析拐点明细
 *
 * 稳定性评估方法（这是重点）：
 *   1. 分年度（2024 / 2025 / 2026）分别算 相关系数 r
 *   2. 看 r 的「最小绝对值」—— 三个年份都强的才算稳定
 *   3. 看 r 的「符号是否一致」
 *   4. 取 5 分位分组，看首尾组收益差在每年的表现
 *   5. 综合评分 = 稳定性优先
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
const C = {
  buyTime: idx('买入时间'), t1: idx('T+1最高收益%'),
  drop: idx('价格跌幅%'), pivots: idx('低点数'),
  hj10First: idx('首HJ10'), hj10Last: idx('末HJ10'),
  closeFirst: idx('首收盘'), closeLast: idx('末收盘'),
  sOpen: idx('信号距开盘%'), chain: idx('拐点明细'),
};

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const mt = /(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/.exec((c[C.buyTime] ?? '').trim());
  if (!mt) continue;
  const n = (k) => { const v = c[C[k]]; const x = Number(v); return v === '' || !Number.isFinite(x) ? null : x; };
  const t1 = n('t1');
  if (t1 === null) continue;

  const drop = n('drop');
  const pivots = n('pivots');
  const hjFirst = n('hj10First');
  const hjLast = n('hj10Last');
  const cFirst = n('closeFirst');
  const cLast = n('closeLast');
  const sOpen = n('sOpen');

  // 计算各种变体
  const v = {};
  v.drop_pct = drop;

  // V2 跌幅速率
  v.drop_speed = (drop !== null && pivots !== null && pivots > 0) ? drop / pivots : null;

  // V4 HJ10 抬高幅度
  v.hj_rise_pct = (hjFirst !== null && hjLast !== null) ? hjLast - hjFirst : null;

  // V5 HJ10 相对抬升倍数（保护除零）
  v.hj_rise_ratio = (hjFirst !== null && hjLast !== null && hjFirst > 0.5)
    ? hjLast / hjFirst : null;

  // V6 背离强度
  v.divergence = (v.hj_rise_pct !== null && drop !== null && Math.abs(drop) > 0.01)
    ? v.hj_rise_pct / Math.abs(drop) : null;

  // V7 交互
  v.drop_x_rise = (drop !== null && v.hj_rise_pct !== null)
    ? Math.abs(drop) * v.hj_rise_pct : null;

  // V9 跌幅 × 信号距开盘
  v.drop_x_sopen = (drop !== null && sOpen !== null)
    ? Math.abs(drop) * (sOpen < 0 ? Math.abs(sOpen) : 0) : null;

  // V11 价格绝对跌幅（元）
  v.drop_abs = (cFirst !== null && cLast !== null) ? cFirst - cLast : null;

  // V12 跌幅与HJ10抬高的比值（取对数，避免极端值）
  v.log_ratio = (drop !== null && v.hj_rise_pct !== null
    && Math.abs(drop) > 0.01 && v.hj_rise_pct > 0.01)
    ? Math.log(v.hj_rise_pct / Math.abs(drop)) : null;

  rows.push({
    year: mt[1], ym: `${mt[1]}-${mt[2]}`,
    hm: `${mt[4]}:${mt[5]}`,
    t1, ...v,
  });
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const corr = (pairs, minN = 30) => {
  const p = pairs.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
  if (p.length < minN) return null;
  const xa = mean(p.map((x) => x[0])); const xb = mean(p.map((x) => x[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of p) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  if (da === 0 || db === 0) return null;
  return { r: num / Math.sqrt(da * db), n: p.length };
};

const VARIANTS = [
  ['drop_pct', '价格跌幅%（原）', '(末低收盘−首低收盘)/首低收盘×100'],
  ['drop_speed', '跌幅速率', '价格跌幅% ÷ 低点数'],
  ['hj_rise_pct', 'HJ10抬高(百分点)', '末低HJ10 − 首低HJ10'],
  ['hj_rise_ratio', 'HJ10抬升倍数', '末低HJ10 / 首低HJ10'],
  ['divergence', '背离强度', 'HJ10抬高 ÷ |价格跌幅%|'],
  ['drop_x_rise', '交互项', '|价格跌幅%| × HJ10抬高'],
  ['drop_x_sopen', '跌幅×距开盘', '|价格跌幅%| × |信号距开盘%|（若为负）'],
  ['drop_abs', '绝对跌幅(元)', '首低收盘 − 末低收盘'],
  ['log_ratio', '背离强度对数', 'ln(HJ10抬高 ÷ |价格跌幅%|)'],
];

const out = [];
const add = (s) => { out.push(s); console.log(s); };

add('='.repeat(96));
add('跌幅变体测试 —— 稳定性优先');
add('='.repeat(96));
add('');
add('样本：' + rows.length + ' 条');
const years = [...new Set(rows.map((r) => r.year))].sort();
add('年份分布：' + years.map((y) => `${y}(${rows.filter((r) => r.year === y).length})`).join('  '));
add('');
add('y 定义：T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100');
add('        买入价 = 信号拐点那根 15 分钟 K 线的收盘价');
add('');

// ============ 1. 全样本相关性 + 分年度稳定性 ============
add('='.repeat(96));
add('【1】全样本 r + 分年度 r（稳定性核心指标）');
add('='.repeat(96));
add('');
add('变体                  全样本r   2024r    2025r    2026r   最小|r|  符号一致');
add('-'.repeat(96));

const results = [];
for (const [key, label] of VARIANTS) {
  const all = corr(rows.map((r) => [r[key], r.t1]));
  if (!all) { add(`${label.padEnd(20)}  数据不足`); continue; }
  const byYear = years.map((y) => {
    const sub = rows.filter((r) => r.year === y);
    return corr(sub.map((r) => [r[key], r.t1]), 20);
  });
  const rs = byYear.map((c) => (c ? c.r : null));
  const validRs = rs.filter((x) => x !== null);
  const minAbs = validRs.length ? Math.min(...validRs.map((x) => Math.abs(x))) : null;
  // 符号一致性
  const signs = validRs.map((x) => Math.sign(x));
  const sameSign = signs.length > 1 && signs.every((s) => s === signs[0]);
  results.push({ key, label, all: all.r, byYear: rs, minAbs, sameSign });

  const cells = rs.map((x) => (x === null ? '    —  ' : x.toFixed(3).padStart(7)));
  add(`${label.padEnd(20)}${all.r.toFixed(3).padStart(8)}${cells.join('')}${(minAbs === null ? '  —  ' : minAbs.toFixed(3).padStart(9))}   ${sameSign ? '✔' : '✘'}`);
}
add('');

// ============ 2. 稳定性排序 ============
add('='.repeat(96));
add('【2】按稳定性排序（最小|r| 从高到低）');
add('='.repeat(96));
add('');
const ranked = results.filter((r) => r.minAbs !== null && r.sameSign)
  .sort((a, b) => b.minAbs - a.minAbs);
add('排名  变体                  全样本r   最小|r|   说明');
add('-'.repeat(96));
ranked.forEach((r, i) => {
  add(`${String(i + 1).padStart(3)}.  ${r.label.padEnd(20)}${r.all.toFixed(3).padStart(8)}${r.minAbs.toFixed(3).padStart(9)}  ${'★'.repeat(Math.round(r.minAbs * 20))}`);
});
add('');
const unstable = results.filter((r) => r.minAbs === null || !r.sameSign);
if (unstable.length > 0) {
  add('符号不一致或不稳定的：');
  for (const r of unstable) add(`  ${r.label}（全样本 r=${r.all.toFixed(3)}，分年符号不一致）`);
  add('');
}

// ============ 3. 最优变体的详细分档（分年度） ============
add('='.repeat(96));
add('【3】最稳定变体的分档表现（每年首尾组差）');
add('='.repeat(96));
add('');
for (const r of ranked.slice(0, 3)) {
  add(`-- ${r.label}（全样本 r=${r.all.toFixed(3)}，最小分年|r|=${r.minAbs.toFixed(3)}）--`);
  const vals = rows.map((row) => row[r.key]).filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  if (vals.length < 50) { add('  样本不足'); add(''); continue; }
  // 分 5 档的边界
  const q = [0.2, 0.4, 0.6, 0.8].map((p) => vals[Math.floor(vals.length * p)]);
  add(`  ${'分组'.padEnd(8)}${'样本'.padStart(6)}${'y均值'.padStart(9)}${'胜率'.padStart(7)}   分年度 y均值(24/25/26)`);
  const groupDefs = [
    ['最低20%', -Infinity, q[0]],
    ['20~40%', q[0], q[1]],
    ['40~60%', q[1], q[2]],
    ['60~80%', q[2], q[3]],
    ['最高20%', q[3], Infinity],
  ];
  const groupMeans = [];
  for (const [label, lo, hi] of groupDefs) {
    const sub = rows.filter((row) => {
      const v = row[r.key];
      return v !== null && Number.isFinite(v) && v > lo && v <= hi;
    });
    if (sub.length < 10) continue;
    const ys = sub.map((row) => row.t1);
    const yearly = years.map((y) => {
      const g = sub.filter((row) => row.year === y);
      return g.length >= 5 ? mean(g.map((row) => row.t1)) : null;
    });
    groupMeans.push({ label, m: mean(ys), n: sub.length });
    const yCells = yearly.map((v) => (v === null ? '  — ' : v.toFixed(1).padStart(5))).join('/');
    add(`  ${label.padEnd(8)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(9)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(6)}%   ${yCells}`);
  }
  if (groupMeans.length >= 2) {
    const best = groupMeans.reduce((a, b) => (b.m > a.m ? b : a));
    const worst = groupMeans.reduce((a, b) => (b.m < a.m ? b : a));
    add(`  → 最优组 ${best.label}(${best.m.toFixed(2)}%) vs 最差组 ${worst.label}(${worst.m.toFixed(2)}%)，差 ${(best.m - worst.m).toFixed(2)}%`);
  }
  add('');
}

// ============ 4. 组合两个稳定因子 ============
add('='.repeat(96));
add('【4】组合方案：最稳定跌幅变体 + 信号新鲜度');
add('='.repeat(96));
add('');
if (ranked.length > 0) {
  const bestVar = ranked[0];
  const vals = rows.map((row) => row[bestVar.key]).filter((x) => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  const q20 = vals[Math.floor(vals.length * 0.2)];
  const q80 = vals[Math.floor(vals.length * 0.8)];
  // 判断方向：r 为负 → 值越小越好；r 为正 → 值越大越好
  const betterIsLow = bestVar.all < 0;
  add(`最佳变体：${bestVar.label}（r=${bestVar.all.toFixed(3)}，${betterIsLow ? '越小越好' : '越大越好'}）`);
  add(`  20% 分位 = ${q20.toFixed(3)}，80% 分位 = ${q80.toFixed(3)}`);
  add('');
  add(`${'条件'.padEnd(40)}${'样本'.padStart(6)}${'y均值'.padStart(9)}${'胜率'.padStart(7)}   分年度(24/25/26)`);
  const combos = [
    ['全部', () => true],
    [`${bestVar.label} 最优20%`, (row) => (betterIsLow ? row[bestVar.key] !== null && row[bestVar.key] <= q20 : row[bestVar.key] !== null && row[bestVar.key] >= q80)],
    [`${bestVar.label} 最差20%`, (row) => (betterIsLow ? row[bestVar.key] !== null && row[bestVar.key] >= q80 : row[bestVar.key] !== null && row[bestVar.key] <= q20)],
    ['信号距开盘 <0%', (row) => row.drop_x_sopen !== null && row.drop_x_sopen > 0],
    [`${bestVar.label} 最优20% + 距开盘<0%`, (row) => {
      const ok1 = betterIsLow ? (row[bestVar.key] !== null && row[bestVar.key] <= q20) : (row[bestVar.key] !== null && row[bestVar.key] >= q80);
      return ok1;
    }],
  ];
  for (const [label, test] of combos) {
    const sub = rows.filter(test);
    if (sub.length < 20) continue;
    const ys = sub.map((row) => row.t1);
    const yearly = years.map((y) => {
      const g = sub.filter((row) => row.year === y);
      return g.length >= 3 ? mean(g.map((row) => row.t1)) : null;
    });
    add(`${label.padEnd(40)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(9)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(6)}%   ${yearly.map((v) => (v === null ? ' — ' : v.toFixed(1))).join('/')}`);
  }
}
add('');

fs.writeFileSync(`${dir}/drop-variants-report.txt`, out.join('\n'), 'utf8');
console.log(`\n报告已保存：${dir}/drop-variants-report.txt`);
