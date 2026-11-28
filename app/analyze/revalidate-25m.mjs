/**
 * 用 25 个月数据重新验证之前的所有结论
 *
 * 验证项：
 *   1. 跌幅与收益的关系（之前 r=-0.495）
 *   2. 信号新鲜度（之前 -0.325 / -0.380）
 *   3. 卖出时机（之前 T+1开盘 4.15%）
 *   4. 时段分布稳定性（之前发现不稳定）
 *   5. 连涨天数（之前发现底背离池里没有 ≥3 天样本）
 *   6. 竞价买入 vs 盘中买入（之前差 4.25%）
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
  time: idx('买入时间'), drop: idx('价格跌幅%'),
  t1: idx('T+1最高收益%'), t2: idx('T+2最高收益%'),
  t1r: idx('T+1日内最高涨幅%'), t2r: idx('T+2日内最高涨幅%'),
  sOpen: idx('信号距开盘%'), sPrev: idx('信号距昨收%'),
  sellT1Open: idx('T+1开盘卖%'), sellT1Close: idx('T+1收盘卖%'),
  sellT2Open: idx('T+2开盘卖%'), sellT2Close: idx('T+2收盘卖%'),
  t1Gap: idx('T+1跳空%'), t1Auc: idx('T+1竞价收益%'),
  upDays: idx('连涨天数'), hj10: idx('末HJ10'), pivots: idx('低点数'),
  ret1: idx('T日收盘涨跌幅%'),
};

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const m = /(\d{4})-(\d{2})-\d{2}\s+(\d{2}:\d{2})/.exec((c[C.time] ?? '').trim());
  if (!m) continue;
  const n = (k) => { const v = c[C[k]]; const x = Number(v); return v === '' || !Number.isFinite(x) ? null : x; };
  rows.push({
    ym: `${m[1]}-${m[2]}`, year: m[1], hm: m[3],
    drop: n('drop'), t1: n('t1'), t2: n('t2'), t1r: n('t1r'),
    sOpen: n('sOpen'), sPrev: n('sPrev'),
    sellT1Open: n('sellT1Open'), sellT1Close: n('sellT1Close'),
    sellT2Open: n('sellT2Open'), sellT2Close: n('sellT2Close'),
    t1Gap: n('t1Gap'), t1Auc: n('t1Auc'),
    upDays: n('upDays'), hj10: n('hj10'), pivots: n('pivots'), ret1: n('ret1'),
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
    lt0: (v.filter((x) => x < 0).length / v.length) * 100,
  };
};
const corr = (pairs) => {
  const v = pairs.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
  if (v.length < 30) return null;
  const xa = mean(v.map((p) => p[0])); const xb = mean(v.map((p) => p[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of v) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  return { r: num / Math.sqrt(da * db), n: v.length };
};

const out = [];
const add = (s) => { out.push(s); console.log(s); };

add('='.repeat(92));
add('25 个月数据重新验证（2024-11 ~ 2026-11）');
add('='.repeat(92));
add(`样本总数：${rows.length} 条`);
add(`覆盖月份：${[...new Set(rows.map((r) => r.ym))].length} 个月`);
add('');

// ============ 1. 基准 ============
add('='.repeat(92));
add('【基准】');
add('='.repeat(92));
const baseT1 = stat(rows.map((r) => r.t1));
add(`T+1 最高收益：均值 ${baseT1.mean.toFixed(2)}%  中位 ${baseT1.median.toFixed(2)}%  胜率 ${baseT1.win.toFixed(0)}%  ≥3% ${baseT1.gt3.toFixed(0)}%`);
add('');

// ============ 2. 跌幅效应 ============
add('='.repeat(92));
add('【验证 1】跌幅 → 收益（之前 r = -0.495）');
add('='.repeat(92));
const c1 = corr(rows.map((r) => [r.drop, r.t1]));
add(`相关性：r = ${c1.r.toFixed(3)}  (n=${c1.n})`);
add('');
add('跌幅档          样本    T+1平均   T+1中位   胜率   ≥3%占');
const dropBuckets = [
  ['跌>5%', (v) => v < -5],
  ['跌3~5%', (v) => v >= -5 && v < -3],
  ['跌2~3%', (v) => v >= -3 && v < -2],
  ['跌0~2%', (v) => v >= -2 && v < 0],
  ['上涨', (v) => v >= 0],
];
for (const [name, test] of dropBuckets) {
  const g = rows.filter((r) => r.drop !== null && test(r.drop));
  if (g.length < 5) continue;
  const s = stat(g.map((r) => r.t1));
  add(`${name.padEnd(14)}${String(s.n).padStart(6)}${s.mean.toFixed(2).padStart(10)}%${s.median.toFixed(2).padStart(10)}%${s.win.toFixed(0).padStart(7)}%${s.gt3.toFixed(0).padStart(7)}%`);
}
add('');
add('【跨年检验】年度单调性：');
add('年份   跌>5%    跌3~5%   跌2~3%   跌0~2%   单调?');
for (const y of [...new Set(rows.map((r) => r.year))].sort()) {
  const sub = rows.filter((r) => r.year === y);
  if (sub.length < 20) continue;
  const vals = dropBuckets.slice(0, 4).map(([, test]) => {
    const g = sub.filter((r) => r.drop !== null && test(r.drop) && r.t1 !== null);
    return g.length >= 3 ? mean(g.map((r) => r.t1)) : null;
  });
  const cells = vals.map((v) => (v === null ? '   —  ' : `${v.toFixed(1)}%`).padStart(8));
  const valid = vals.filter((v) => v !== null);
  let mono = '—';
  if (valid.length >= 2) {
    let ok = true;
    for (let i = 1; i < valid.length; i += 1) if (valid[i] >= valid[i - 1]) ok = false;
    mono = ok ? '✔' : '✘';
  }
  add(`${y}  ${cells.join('')}   ${mono}`);
}
add('');

// ============ 3. 信号新鲜度 ============
add('='.repeat(92));
add('【验证 2】信号新鲜度（之前 sOpen r=-0.325, sPrev r=-0.380）');
add('='.repeat(92));
const c2a = corr(rows.map((r) => [r.sOpen, r.t1]));
const c2b = corr(rows.map((r) => [r.sPrev, r.t1]));
add(`信号距开盘 vs T+1：r = ${c2a.r.toFixed(3)}  (n=${c2a.n})`);
add(`信号距昨收 vs T+1：r = ${c2b.r.toFixed(3)}  (n=${c2b.n})`);
add('');
add('信号距开盘      样本    T+1平均   胜率   ≥3%占');
const sBuckets = [
  ['<0%（还在跌）', (v) => v < 0],
  ['0~1%', (v) => v >= 0 && v < 1],
  ['1~2%', (v) => v >= 1 && v < 2],
  ['2~3%', (v) => v >= 2 && v < 3],
  ['>3%（追高）', (v) => v >= 3],
];
for (const [name, test] of sBuckets) {
  const g = rows.filter((r) => r.sOpen !== null && test(r.sOpen) && r.t1 !== null);
  if (g.length < 5) continue;
  const s = stat(g.map((r) => r.t1));
  add(`${name.padEnd(14)}${String(s.n).padStart(6)}${s.mean.toFixed(2).padStart(10)}%${s.win.toFixed(0).padStart(6)}%${s.gt3.toFixed(0).padStart(7)}%`);
}
add('');

// ============ 4. 卖出时机 ============
add('='.repeat(92));
add('【验证 3】卖出时机（之前 T+1开盘 4.15%，T+2收盘 1.96%）');
add('='.repeat(92));
add('策略                样本   平均    中位   胜率   亏损率');
const sells = [
  ['T+1 开盘卖', 'sellT1Open'],
  ['T+1 收盘卖', 'sellT1Close'],
  ['T+2 开盘卖', 'sellT2Open'],
  ['T+2 收盘卖', 'sellT2Close'],
  ['T+1 最高卖(上限)', 't1'],
];
for (const [name, key] of sells) {
  const s = stat(rows.map((r) => r[key]));
  if (!s) continue;
  add(`${name.padEnd(20)}${String(s.n).padStart(6)}${s.mean.toFixed(2).padStart(8)}%${s.median.toFixed(2).padStart(8)}%${s.win.toFixed(0).padStart(6)}%${s.lt0.toFixed(0).padStart(7)}%`);
}
add('');
// 按年检验
add('【分年度】T+1开盘卖 vs T+1收盘卖：');
add('年份    开盘卖   收盘卖   差异');
for (const y of [...new Set(rows.map((r) => r.year))].sort()) {
  const sub = rows.filter((r) => r.year === y);
  const a = stat(sub.map((r) => r.sellT1Open));
  const b = stat(sub.map((r) => r.sellT1Close));
  if (!a || !b) continue;
  add(`${y}  ${a.mean.toFixed(2).padStart(7)}%${b.mean.toFixed(2).padStart(8)}%${(a.mean - b.mean >= 0 ? '+' : '') + (a.mean - b.mean).toFixed(2)}%`);
}
add('');

// ============ 5. 时段分布 ============
add('='.repeat(92));
add('【验证 4】时段分布（之前发现不稳定）');
add('='.repeat(92));
const slotOf = (hm) => {
  const v = Number(hm.replace(':', ''));
  if (v <= 945) return '09:45';
  if (v <= 1015) return '10:00-10:15';
  if (v <= 1030) return '10:30';
  if (v <= 1100) return '10:45-11:00';
  if (v <= 1130) return '11:15-11:30';
  if (v <= 1345) return '13:15-13:45';
  return '14:00后';
};
for (const r of rows) r.slot = slotOf(r.hm);
const slots = ['09:45', '10:00-10:15', '10:30', '10:45-11:00', '11:15-11:30', '13:15-13:45', '14:00后'];
add('时段            样本   占比    T+1平均   胜率');
for (const s of slots) {
  const g = rows.filter((r) => r.slot === s);
  if (g.length < 5) continue;
  const st = stat(g.map((r) => r.t1));
  add(`${s.padEnd(16)}${String(g.length).padStart(6)}${(g.length / rows.length * 100).toFixed(1).padStart(6)}%${st.mean.toFixed(2).padStart(10)}%${st.win.toFixed(0).padStart(6)}%`);
}
add('');
add('【各月主导时段】前 3 个月 vs 后 3 个月（看是否漂移）：');
const months = [...new Set(rows.map((r) => r.ym))].sort();
for (const ym of [months[0], months[1], months[2], months[months.length - 3], months[months.length - 2], months[months.length - 1]]) {
  const sub = rows.filter((r) => r.ym === ym);
  if (sub.length < 10) continue;
  const counts = slots.map((s) => ({ s, n: sub.filter((r) => r.slot === s).length }));
  counts.sort((a, b) => b.n - a.n);
  const top = counts[0];
  add(`  ${ym}: 主导 ${top.s}（${(top.n / sub.length * 100).toFixed(0)}%），共 ${sub.length} 条`);
}
add('');

// ============ 6. 连涨天数 ============
add('='.repeat(92));
add('【验证 5】连涨天数（之前发现底背离池几乎没有 ≥3 天）');
add('='.repeat(92));
const upDist = {};
for (const r of rows) {
  if (r.upDays === null) continue;
  upDist[r.upDays] = (upDist[r.upDays] ?? 0) + 1;
}
add('连涨天数   数量    占比');
for (const [k, v] of Object.entries(upDist).sort((a, b) => Number(a[0]) - Number(b[0]))) {
  add(`  ${String(k).padStart(2)} 天  ${String(v).padStart(5)}  ${(v / rows.length * 100).toFixed(1)}%`);
}
add('');

// ============ 7. 竞价买入 vs 盘中 ============
add('='.repeat(92));
add('【验证 6】竞价买入 vs 盘中买入（之前差 4.25%）');
add('='.repeat(92));
const intraday = stat(rows.map((r) => r.t1));
const auction = stat(rows.map((r) => r.t1Auc));
add(`盘中买入（T+1最高卖）：${intraday.mean.toFixed(2)}%  ≥3% ${intraday.gt3.toFixed(0)}%`);
add(`竞价买入（T+1最高卖）：${auction.mean.toFixed(2)}%  ≥3% ${auction.gt3.toFixed(0)}%`);
add(`差距：${(auction.mean - intraday.mean).toFixed(2)}%`);
add('');
const c3 = corr(rows.map((r) => [r.t1Gap, r.t1]));
add(`T+1跳空 vs T+1收益：r = ${c3.r.toFixed(3)}  (n=${c3.n})`);

fs.writeFileSync(`${dir}/revalidate-report.txt`, out.join('\n'), 'utf8');
console.log(`\n报告已保存：${dir}/revalidate-report.txt`);
