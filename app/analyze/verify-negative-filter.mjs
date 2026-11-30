/**
 * 验证「负面状态剔除」对「避免亏损」的效果
 *
 * ============================================================
 * ★ 亏损的三种判定口径（全部列出）★
 * ============================================================
 * 我们手里只有 T+1最高价、T+1开盘价、T+1收盘价、买入价。
 * 真实现场「亏不亏」取决于卖点，所以三种口径都算：
 *
 *   口径 A：T+1最高价 < 买入价     ← 次日最高都没超过买价（极度悲观）
 *           对应列 T+1最高收益% < 0
 *
 *   口径 B：T+1开盘价 < 买入价     ← 次日竞价卖会亏
 *           对应列 T+1开盘卖% < 0
 *
 *   口径 C：T+1收盘价 < 买入价     ← 持有一天会亏
 *           对应列 T+1收盘卖% < 0
 *
 * ============================================================
 * 待验证的负面状态（来自上一轮，三年同向的）
 * ============================================================
 *   日线 HJ10   上升减速   平均 -3.45%
 *   日线 MACD   上升减速   平均 -3.87%
 *   120分钟 HJ10 上升减速   平均 -1.51%
 *   120分钟 MACD 上升减速   平均 -2.32%
 *   60分钟 HJ10  上升减速   平均 -1.52%
 */
import fs from 'node:fs';

const dir = process.argv[2] ?? '_new';
const stateFile = 'multi-period-states.json';

/* ---------------------------------------------------------- 读数据 */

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

// 从 CSV 取三种口径的收益
const retMap = new Map();
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const raw = (c[idx('代码')] ?? '').trim();
  const dt = /(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/.exec(c[idx('买入时间')] ?? '');
  if (!dt) continue;
  const key = `${raw}|${dt[1]}${dt[2]}${dt[3]}|${dt[4]}:${dt[5]}`;
  const num = (name) => {
    const v = c[idx(name)];
    const x = Number(v);
    return v === '' || !Number.isFinite(x) ? null : x;
  };
  retMap.set(key, {
    t1max: num('T+1最高收益%'),     // 口径 A
    t1open: num('T+1开盘卖%'),      // 口径 B
    t1close: num('T+1收盘卖%'),     // 口径 C
    t2max: num('T+2最高收益%'),
    grade: c[idx('跌幅评级')],
    drop: num('价格跌幅%'),
    upDays: num('连涨天数'),
  });
}

// 状态数据
const states = JSON.parse(fs.readFileSync(stateFile, 'utf8'));

// 合并
const merged = [];
for (const s of states) {
  const key = `${s.symbol}|${s.date}|${s.hm}`;
  const r = retMap.get(key);
  if (!r) continue;
  if (r.t1max === null) continue;
  merged.push({ ...s, ...r });
}

console.log(`合并后有效样本：${merged.length}\n`);
if (merged.length < 1000) { console.log('样本不足'); process.exit(0); }

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const pct = (n, d) => (d > 0 ? (n / d) * 100 : 0);

const out = [];
const add = (x) => { out.push(x); console.log(x); };

// ============================================================
// 基准
// ============================================================
add('='.repeat(110));
add('基准：全样本的三种亏损口径');
add('='.repeat(110));
add('');
add(`样本：${merged.length} 条`);
const A = merged.filter((r) => r.t1max < 0).length;
const B = merged.filter((r) => r.t1open !== null && r.t1open < 0).length;
const C = merged.filter((r) => r.t1close !== null && r.t1close < 0).length;
const nB = merged.filter((r) => r.t1open !== null).length;
const nC = merged.filter((r) => r.t1close !== null).length;
add(`口径A T+1最高价<买入价（最高都没赚）：${A} / ${merged.length} = ${pct(A, merged.length).toFixed(2)}%`);
add(`口径B T+1开盘卖<0（竞价卖亏）：      ${B} / ${nB} = ${pct(B, nB).toFixed(2)}%`);
add(`口径C T+1收盘卖<0（持一天亏）：      ${C} / ${nC} = ${pct(C, nC).toFixed(2)}%`);
add('');

// ============================================================
// 逐个负面状态验证
// ============================================================
const NEGATIVE_STATES = [
  { key: 'Day_HJ10', label: '日线HJ10', state: '上升减速' },
  { key: 'Day_MACD', label: '日线MACD', state: '上升减速' },
  { key: '120_HJ10', label: '120分HJ10', state: '上升减速' },
  { key: '120_MACD', label: '120分MACD', state: '上升减速' },
  { key: '60_HJ10', label: '60分HJ10', state: '上升减速' },
  { key: '60_MACD', label: '60分MACD', state: '上升减速' },
];

add('='.repeat(110));
add('【1】单个负面状态：命中时的亏损率');
add('='.repeat(110));
add('');
add('状态              样本   占比   A亏损率  B亏损率  C亏损率   收益均值   收益中位');
add('-'.repeat(110));

const negResults = [];
for (const ns of NEGATIVE_STATES) {
  const hit = merged.filter((r) => r[ns.key] === ns.state);
  if (hit.length < 30) continue;
  const a = hit.filter((r) => r.t1max < 0).length;
  const bHit = hit.filter((r) => r.t1open !== null);
  const b = bHit.filter((r) => r.t1open < 0).length;
  const cHit = hit.filter((r) => r.t1close !== null);
  const c = cHit.filter((r) => r.t1close < 0).length;
  const ys = hit.map((r) => r.t1max);
  const s = [...ys].sort((x, y) => x - y);
  const aRate = pct(a, hit.length);
  const bRate = pct(b, bHit.length);
  const cRate = pct(c, cHit.length);
  negResults.push({ ...ns, n: hit.length, aRate, bRate, cRate, mean: mean(ys) });
  add(`${(ns.label + ' ' + ns.state).padEnd(18)}${String(hit.length).padStart(5)}${pct(hit.length, merged.length).toFixed(1).padStart(6)}%`
    + `${aRate.toFixed(2).padStart(8)}%${bRate.toFixed(2).padStart(8)}%${cRate.toFixed(2).padStart(8)}%`
    + `${mean(ys).toFixed(2).padStart(10)}%${s[Math.floor(s.length / 2)].toFixed(2).padStart(10)}%`);
}
add('');
add(`对比基准：A ${pct(A, merged.length).toFixed(2)}%  B ${pct(B, nB).toFixed(2)}%  C ${pct(C, nC).toFixed(2)}%`);
add('');

// ============================================================
// 剔除负面状态后
// ============================================================
add('='.repeat(110));
add('【2】剔除负面状态后的效果');
add('='.repeat(110));
add('');

const RULES = [
  { name: '不剔除（基准）', test: () => true },
  { name: '剔除 日线HJ10上升减速', test: (r) => r.Day_HJ10 !== '上升减速' },
  { name: '剔除 日线MACD上升减速', test: (r) => r.Day_MACD !== '上升减速' },
  { name: '剔除 任一「日线上升减速」', test: (r) => r.Day_HJ10 !== '上升减速' && r.Day_MACD !== '上升减速' },
  { name: '剔除 日线+120分 任一上升减速', test: (r) => r.Day_HJ10 !== '上升减速' && r.Day_MACD !== '上升减速' && r['120_HJ10'] !== '上升减速' && r['120_MACD'] !== '上升减速' },
  { name: '剔除 所有周期的上升减速', test: (r) => {
    for (const k of ['Day_HJ10', 'Day_MACD', '120_HJ10', '120_MACD', '60_HJ10', '60_MACD']) {
      if (r[k] === '上升减速') return false;
    }
    return true;
  } },
  { name: '只保留 日线双下降减速', test: (r) => r.Day_HJ10 === '下降减速' && r.Day_MACD === '下降减速' },
];

add('规则                             样本   保留率  A亏损率  B亏损率  C亏损率   收益均值   收益中位');
add('-'.repeat(110));
for (const rule of RULES) {
  const kept = merged.filter(rule.test);
  if (kept.length < 50) continue;
  const a = kept.filter((r) => r.t1max < 0).length;
  const bK = kept.filter((r) => r.t1open !== null);
  const b = bK.filter((r) => r.t1open < 0).length;
  const cK = kept.filter((r) => r.t1close !== null);
  const c = cK.filter((r) => r.t1close < 0).length;
  const ys = kept.map((r) => r.t1max);
  const s = [...ys].sort((x, y) => x - y);
  add(`${rule.name.padEnd(32)}${String(kept.length).padStart(6)}${pct(kept.length, merged.length).toFixed(1).padStart(7)}%`
    + `${pct(a, kept.length).toFixed(2).padStart(8)}%${pct(b, bK.length).toFixed(2).padStart(8)}%${pct(c, cK.length).toFixed(2).padStart(8)}%`
    + `${mean(ys).toFixed(2).padStart(10)}%${s[Math.floor(s.length / 2)].toFixed(2).padStart(10)}%`);
}
add('');

// ============================================================
// 分年度：剔除规则是否稳定
// ============================================================
add('='.repeat(110));
add('【3】分年度稳定性（核心规则）');
add('='.repeat(110));
add('');

const CORE_RULES = [
  { name: '基准（全部）', test: () => true },
  { name: '剔除日线双上升减速', test: (r) => r.Day_HJ10 !== '上升减速' && r.Day_MACD !== '上升减速' },
];

for (const rule of CORE_RULES) {
  add(`--- ${rule.name} ---`);
  add('年份   样本   A亏损率   B亏损率   C亏损率   收益均值');
  for (const y of ['2024', '2025', '2026']) {
    const sub = merged.filter((r) => String(r.date).startsWith(y) && rule.test(r));
    if (sub.length < 30) continue;
    const a = sub.filter((r) => r.t1max < 0).length;
    const bK = sub.filter((r) => r.t1open !== null);
    const b = bK.filter((r) => r.t1open < 0).length;
    const cK = sub.filter((r) => r.t1close !== null);
    const c = cK.filter((r) => r.t1close < 0).length;
    add(`${y}${String(sub.length).padStart(7)}${pct(a, sub.length).toFixed(2).padStart(9)}%${pct(b, bK.length).toFixed(2).padStart(9)}%${pct(c, cK.length).toFixed(2).padStart(9)}%${mean(sub.map((r) => r.t1max)).toFixed(2).padStart(10)}%`);
  }
  add('');
}

fs.writeFileSync('negative-state-filter-report.txt', out.join('\n'), 'utf8');
console.log('报告：negative-state-filter-report.txt');
