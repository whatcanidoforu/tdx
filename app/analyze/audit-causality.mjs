/**
 * 【问题 2】倒果为因 —— 系统性检验所有因子的「可用性」
 *
 * ============================================================
 * 判定标准（核心）
 * ============================================================
 * 一个因子是否可用，取决于它「在信号出现时刻」是否可知。
 *
 * 时间线（以 10:30 出现信号为例）：
 *   09:30 开盘
 *   10:30 ← 信号出现，此刻要决定是否买入
 *   15:00 收盘
 *
 * 在 10:30 这一刻：
 *   已知：09:30~10:30 的所有价格、前一日及以前的日线
 *   未知：10:30~15:00 的价格、当日收盘价、当日最高价、次日价格
 *
 * 因此：
 *   ✅ 可用：只用 10:30 及以前数据的因子
 *   ❌ 倒果为因：需要 10:30 之后数据才能算的因子
 *
 * ============================================================
 * 目标变量
 * ============================================================
 *   y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 *   买入价 = 信号拐点那根 15 分钟 K 线的收盘价
 *
 * 注意：y 本身必然用到未来数据（它就是未来），这是预测任务的定义，
 *       「倒果为因」指的是【因子】用了未来数据，而不是 y。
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
  const mt = /(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/.exec((c[idx('买入时间')] ?? '').trim());
  if (!mt) continue;
  const t1 = Number(c[idx('T+1最高收益%')]);
  if (!Number.isFinite(t1)) continue;
  const n = (name) => {
    const v = c[idx(name)];
    const x = Number(v);
    return v === '' || !Number.isFinite(x) ? null : x;
  };
  rows.push({
    year: mt[1],
    date: Number(mt[1] + mt[2] + mt[3]),
    hm: `${mt[4]}:${mt[5]}`,
    t1,
    // 候选因子
    drop: n('价格跌幅%'),
    sOpen: n('信号距开盘%'),
    sPrev: n('信号距昨收%'),
    ret1: n('T日收盘涨跌幅%'),
    t1r: n('T+1日内最高涨幅%'),
    t1Gap: n('T+1跳空%'),
    upDays: n('连涨天数'),
    hj10Last: n('末HJ10'),
    hj10First: n('首HJ10'),
    pivots: n('低点数'),
    dailyDecline: n('日线HJ10连跌天数'),
    ma20Close: c[idx('T日收盘>20日线')],
    ma20High: c[idx('T日最高>20日线')],
    dailyHj10Lower: c[idx('日线HJ10是否下降')],
    dailyMacdLower: c[idx('日线MACD柱是否缩小')],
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
  };
};
const corr = (pairs, minN = 30) => {
  const p = pairs.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
  if (p.length < minN) return null;
  const xa = mean(p.map((x) => x[0])); const xb = mean(p.map((x) => x[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of p) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  if (da === 0 || db === 0) return null;
  return { r: num / Math.sqrt(da * db), n: p.length };
};

const out = [];
const add = (s) => { out.push(s); console.log(s); };

add('='.repeat(96));
add('【问题 2】倒果为因 —— 所有因子可用性审查');
add('='.repeat(96));
add('');
add(`样本：${rows.length} 条信号`);
add('');
add('y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100');
add('    买入价 = 信号拐点那根 15 分钟 K 线的收盘价');
add('');

// ============================================================
// 因子清单 + 可用性判定
// ============================================================
const FACTORS = [
  {
    key: 'drop', label: '价格跌幅%',
    formula: '(末低点收盘 − 首低点收盘) / 首低点收盘 × 100',
    available: true,
    reason: '只用信号之前的历史低点，信号时刻已知',
  },
  {
    key: 'sOpen', label: '信号距开盘%',
    formula: '(买入价 − T日开盘价) / T日开盘价 × 100',
    available: true,
    reason: 'T日开盘价 + 信号价，信号时刻均已知',
  },
  {
    key: 'sPrev', label: '信号距昨收%',
    formula: '(买入价 − T-1日收盘价) / T-1日收盘价 × 100',
    available: true,
    reason: '前一日收盘价，信号时刻已知',
  },
  {
    key: 'upDays', label: '连涨天数',
    formula: '买入日往前数，连续「收盘价>前一日收盘价」的天数',
    available: true,
    reason: '只用到 T-1 日及以前，信号时刻已知',
  },
  {
    key: 'hj10Last', label: '末低点HJ10',
    formula: '最后一个背离低点的 HJ10 值',
    available: true,
    reason: '信号时刻已知',
  },
  {
    key: 'hj10First', label: '首低点HJ10',
    formula: '第一个背离低点的 HJ10 值',
    available: true,
    reason: '信号时刻已知',
  },
  {
    key: 'pivots', label: '低点数',
    formula: '背离链包含的低点个数',
    available: true,
    reason: '信号时刻已知',
  },
  {
    key: 'dailyDecline', label: '日线HJ10连跌天数',
    formula: 'T-1 日往前数，日线 HJ10 连续下降的天数',
    available: true,
    reason: '只用到 T-1 日及以前',
  },
  // ---- 以下为「倒果为因」候选 ----
  {
    key: 'ret1', label: 'T日收盘涨跌幅%',
    formula: '(T日收盘 − T-1日收盘) / T-1日收盘 × 100',
    available: false,
    reason: '需要 T日 15:00 收盘价，10:30 时未知 → 倒果为因',
  },
  {
    key: 't1r', label: 'T+1日内最高涨幅%',
    formula: '(T+1日最高 − T日真正收盘) / T日真正收盘 × 100',
    available: false,
    reason: 'T+1 才有，完全是未来数据',
  },
  {
    key: 't1Gap', label: 'T+1跳空%',
    formula: '(T+1日开盘 − T日真正收盘) / T日真正收盘 × 100',
    available: false,
    reason: 'T+1 才有，完全是未来数据',
  },
];

add('='.repeat(96));
add('【1】逐个因子审查');
add('='.repeat(96));
add('');
add('因子                    可用性   全样本r    最小分年|r|   判定说明');
add('-'.repeat(96));

const years = [...new Set(rows.map((r) => r.year))].sort();
const results = [];
for (const f of FACTORS) {
  const all = corr(rows.map((r) => [r[f.key] ?? null, r.t1]));
  if (!all) continue;
  const byYear = years.map((y) => {
    const sub = rows.filter((r) => r.year === y);
    return corr(sub.map((r) => [r[f.key] ?? null, r.t1]), 20);
  });
  const validRs = byYear.filter(Boolean).map((c) => Math.abs(c.r));
  const minAbs = validRs.length ? Math.min(...validRs) : null;
  results.push({ ...f, r: all.r, minAbs, n: all.n });
  const avail = f.available ? '✅ 可用 ' : '❌ 不可用';
  add(`${f.label.padEnd(22)}${avail}${all.r.toFixed(3).padStart(9)}${(minAbs === null ? '  —  ' : minAbs.toFixed(3).padStart(12))}   ${f.reason}`);
}
add('');

// ============================================================
// 只看可用因子
// ============================================================
add('='.repeat(96));
add('【2】仅保留可用因子（剔除倒果为因的）');
add('='.repeat(96));
add('');
const usable = results.filter((r) => r.available).sort((a, b) => (b.minAbs ?? 0) - (a.minAbs ?? 0));
add('排名  因子                    全样本r    最小分年|r|   稳定性');
add('-'.repeat(96));
usable.forEach((r, i) => {
  const stars = '★'.repeat(Math.max(1, Math.round((r.minAbs ?? 0) * 20)));
  add(`${String(i + 1).padStart(3)}.  ${r.label.padEnd(22)}${r.r.toFixed(3).padStart(9)}${(r.minAbs ?? 0).toFixed(3).padStart(12)}   ${stars}`);
});
add('');

// ============================================================
// 展示倒果为因的陷阱
// ============================================================
add('='.repeat(96));
add('【3】倒果为因陷阱演示');
add('='.repeat(96));
add('');
const traps = results.filter((r) => !r.available);
add('以下因子相关性看似很高，但都是未来数据，实盘用不了：');
add('');
for (const t of traps) {
  add(`  ${t.label}`);
  add(`    公式：${t.formula}`);
  add(`    相关系数：${t.r.toFixed(3)}（看起来很强）`);
  add(`    问题：${t.reason}`);
  add('');
}

// 特别演示 ret1
add('特别说明「T日收盘涨跌幅%」：');
const r1 = results.find((r) => r.key === 'ret1');
if (r1) {
  add(`  相关系数 ${r1.r.toFixed(3)}，是所有因子里很强的`);
  add('  但它需要 T日 15:00 的收盘价');
  add('  如果你在 10:30 看到信号并决定买入，此时根本不知道当日会收涨还是收跌');
  add('  → 用它做筛选条件是典型的「倒果为因」');
}
add('');

// ============================================================
// 正确的因子组合
// ============================================================
add('='.repeat(96));
add('【4】正确的因子组合（全部可用）');
add('='.repeat(96));
add('');
add('基于「价格跌幅%」分组，再看其他可用因子的边际作用：');
add('');
// 跌幅分 3 组
const dropVals = rows.map((r) => r.drop).filter((v) => v !== null).sort((a, b) => a - b);
const q20 = dropVals[Math.floor(dropVals.length * 0.2)];
const q80 = dropVals[Math.floor(dropVals.length * 0.8)];
add(`价格跌幅% 20%分位 = ${q20.toFixed(2)}%，80%分位 = ${q80.toFixed(2)}%`);
add('');
add(`${'条件'.padEnd(36)}${'样本'.padStart(6)}${'y均值'.padStart(9)}${'胜率'.padStart(7)}   分年度(24/25/26)`);
const combos = [
  ['全部', () => true],
  ['跌幅最优20%（≤' + q20.toFixed(2) + '%）', (r) => r.drop !== null && r.drop <= q20],
  ['跌幅最优20% + 距开盘<0%', (r) => r.drop !== null && r.drop <= q20 && r.sOpen !== null && r.sOpen < 0],
  ['跌幅最优20% + 距开盘<0% + 连跌日线≥1', (r) => r.drop !== null && r.drop <= q20 && r.sOpen !== null && r.sOpen < 0 && r.dailyDecline !== null && r.dailyDecline >= 1],
  ['跌幅最优20% + 低点数≥3', (r) => r.drop !== null && r.drop <= q20 && r.pivots !== null && r.pivots >= 3],
];
for (const [label, test] of combos.slice(0, 2).concat(combos.slice(2))) {
  const sub = rows.filter(test);
  if (sub.length < 20) continue;
  const ys = sub.map((r) => r.t1);
  const yearly = years.map((y) => {
    const g = sub.filter((r) => r.year === y);
    return g.length >= 3 ? mean(g.map((r) => r.t1)) : null;
  });
  add(`${label.padEnd(36)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(9)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(6)}%   ${yearly.map((v) => (v === null ? ' — ' : v.toFixed(1))).join('/')}`);
}
add('');

fs.writeFileSync(`${dir}/causality-audit-report.txt`, out.join('\n'), 'utf8');
console.log(`报告：${dir}/causality-audit-report.txt`);
