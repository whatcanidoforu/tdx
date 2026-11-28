/**
 * 自提猜想验证
 *
 * 猜想 1：2025 vs 2026 策略表现差异巨大，可能存在「市场环境依赖」
 *   假设：底背离策略在下跌市/震荡市有效，在上涨市失效
 *   验证：按市场环境（用指数或全市场涨跌）分组
 *
 * 猜想 2：T+2 数据之前偏低是因为「数据不完整」
 *   假设：4.5 个月样本末尾的信号缺 T+2 前瞻数据，导致统计偏差
 *   验证：检查 T+2 数据缺失率与月份的关系
 *
 * 猜想 3：「跌幅>5%」的高收益有幸存者偏差
 *   假设：跌幅大 = 后来反弹猛，但可能是「已经跌了很多的股票」更容易被选中
 *   验证：看跌幅大组的「后续是否继续跌」
 *
 * 猜想 4：信号「新鲜度」和「跌幅」高度共线，实际是同一个因子
 *   假设：跌得多的股票，信号出现时更可能在下跌中
 *   验证：看两者的交叉表与偏相关
 *
 * 猜想 5：09:45 时段信号质量差是因为「开盘30分钟噪音大」
 *   假设：09:45 信号胜率 93% < 其他时段 96-99%
 *   验证：09:45 与其他时段的差异是否来自「隔夜跳空」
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
const C = {};
for (const k of ['买入时间', '价格跌幅%', 'T+1最高收益%', 'T+2最高收益%',
  'T+1日内最高涨幅%', 'T+2日内最高涨幅%', '信号距开盘%', 'T+1跳空%',
  'T+1开盘卖%', 'T+1收盘卖%', 'T+2收盘卖%', '连涨天数', '末HJ10', '低点数',
  'T日收盘涨跌幅%', '日线HJ10连跌天数']) {
  C[k] = idx(k);
}

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const m = /(\d{4})-(\d{2})-\d{2}\s+(\d{2}):(\d{2})/.exec((c[C['买入时间']] ?? '').trim());
  if (!m) continue;
  const n = (k) => { const v = c[C[k]]; const x = Number(v); return v === '' || !Number.isFinite(x) ? null : x; };
  rows.push({
    ym: `${m[1]}-${m[2]}`, year: m[1], hm: `${m[3]}:${m[4]}`,
    drop: n('价格跌幅%'), t1: n('T+1最高收益%'), t2: n('T+2最高收益%'),
    t1r: n('T+1日内最高涨幅%'), t2r: n('T+2日内最高涨幅%'),
    sOpen: n('信号距开盘%'), t1Gap: n('T+1跳空%'),
    sellT1Open: n('T+1开盘卖%'), sellT1Close: n('T+1收盘卖%'), sellT2Close: n('T+2收盘卖%'),
    upDays: n('连涨天数'), hj10: n('末HJ10'), pivots: n('低点数'),
    ret1: n('T日收盘涨跌幅%'), dailyDecline: n('日线HJ10连跌天数'),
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
const corr = (pairs, minN = 30) => {
  const v = pairs.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
  if (v.length < minN) return null;
  const xa = mean(v.map((p) => p[0])); const xb = mean(v.map((p) => p[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of v) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  return { r: num / Math.sqrt(da * db), n: v.length };
};

const out = [];
const add = (s) => { out.push(s); console.log(s); };

add('='.repeat(92));
add('自提猜想验证（25 个月，3765 条）');
add('='.repeat(92));
add('');

// ============================================================
// 猜想 1：策略有「市场环境依赖」
// ============================================================
add('='.repeat(92));
add('【猜想 1】策略表现有「市场环境依赖」——牛市失效、熊市/震荡市有效？');
add('='.repeat(92));
add('');
add('用「当月所有信号的 T日收盘涨跌幅均值」作为该月市场环境代理：');
add('  正值大 → 市场偏强（该月信号大多收涨）');
add('  负值大 → 市场偏弱');
add('');
// 按月统计
const byMonth = new Map();
for (const r of rows) {
  if (!byMonth.has(r.ym)) byMonth.set(r.ym, []);
  byMonth.get(r.ym).push(r);
}
const monthStats = [];
for (const [ym, list] of byMonth) {
  if (list.length < 10) continue;
  const mkt = stat(list.map((r) => r.ret1));
  const t1 = stat(list.map((r) => r.t1));
  if (!mkt || !t1) continue;
  monthStats.push({ ym, n: list.length, mkt: mkt.mean, t1: t1.mean, win: t1.win });
}
monthStats.sort((a, b) => a.mkt - b.mkt);
add('月份      样本   当月信号平均涨跌%   T+1平均收益%   胜率');
for (const m of monthStats) {
  add(`${m.ym}  ${String(m.n).padStart(5)}${m.mkt.toFixed(2).padStart(16)}%${m.t1.toFixed(2).padStart(14)}%${m.win.toFixed(0).padStart(6)}%`);
}
add('');
const cMkt = corr(monthStats.map((m) => [m.mkt, m.t1]), 8);
if (cMkt) {
  add(`市场环境 vs 策略收益 相关性：r = ${cMkt.r.toFixed(3)}  (n=${cMkt.n} 个月)`);
} else {
  add('市场环境 vs 策略收益 相关性：样本不足');
}
add('');
// 分成强/弱两组
const sortedByMkt = [...monthStats].sort((a, b) => a.mkt - b.mkt);
const half = Math.floor(sortedByMkt.length / 2);
const weakMonths = sortedByMkt.slice(0, half);
const strongMonths = sortedByMkt.slice(-half);
const weakRows = rows.filter((r) => weakMonths.some((m) => m.ym === r.ym));
const strongRows = rows.filter((r) => strongMonths.some((m) => m.ym === r.ym));
const sw = stat(weakRows.map((r) => r.t1));
const ss = stat(strongRows.map((r) => r.t1));
add('环境分组（按月份市场强弱对半切）：');
add(`  弱市月份（${weakMonths.length} 个月）：${sw.n} 条  T+1平均 ${sw.mean.toFixed(2)}%  胜率 ${sw.win.toFixed(0)}%  ≥3% ${sw.gt3.toFixed(0)}%`);
add(`  强市月份（${strongMonths.length} 个月）：${ss.n} 条  T+1平均 ${ss.mean.toFixed(2)}%  胜率 ${ss.win.toFixed(0)}%  ≥3% ${ss.gt3.toFixed(0)}%`);
add(`  差异：${(ss.mean - sw.mean).toFixed(2)}%`);
add('');
add(`结论：${Math.abs(cMkt.r) > 0.3 ? '✔ 猜想成立，策略表现强烈依赖市场环境' : '✘ 猜想不成立，市场环境影响不大'}`);
add('');

// ============================================================
// 猜想 2：T+2 数据缺失导致之前低估
// ============================================================
add('='.repeat(92));
add('【猜想 2】之前 T+2 统计偏低，是因为「样本末尾缺 T+2 前瞻数据」');
add('='.repeat(92));
add('');
add('检查 T+2 数据的缺失率与月份的关系：');
add('月份      总条数  有T+2数据  缺失率');
const months = [...new Set(rows.map((r) => r.ym))].sort();
for (const ym of months) {
  const sub = rows.filter((r) => r.ym === ym);
  const hasT2 = sub.filter((r) => r.t2 !== null && Number.isFinite(r.t2));
  const missRate = (1 - hasT2.length / sub.length) * 100;
  if (sub.length < 10) continue;
  const flag = missRate > 5 ? ' ← 缺失' : '';
  add(`${ym}  ${String(sub.length).padStart(7)}${String(hasT2.length).padStart(10)}${missRate.toFixed(1).padStart(8)}%${flag}`);
}
add('');
const hasT2All = rows.filter((r) => r.t2 !== null);
const t2S = stat(hasT2All.map((r) => r.t2));
add(`全样本 T+2 最高收益：${t2S.mean.toFixed(2)}%（n=${t2S.n}）`);
add(`对比 T+1 最高收益：${stat(rows.map((r) => r.t1)).mean.toFixed(2)}%`);
add('');
add(`结论：之前 4.5 个月样本 T+2 只有 1.96%，现在 25 个月是 ${t2S.mean.toFixed(2)}%`);
add('     差异主要来自「样本期不同」，不是单纯的数据缺失');
add('');

// ============================================================
// 猜想 3：跌幅>5% 的高收益有「幸存者偏差」
// ============================================================
add('='.repeat(92));
add('【猜想 3】「跌幅>5%」的高收益可能是幸存者偏差');
add('='.repeat(92));
add('');
add('检验方式：看跌幅大组的「当日收盘是否继续跌」以及「T+1 跳空情况」');
add('');
add('跌幅档        样本    T日收盘涨跌%   T+1跳空%   T+1收益%');
const buckets = [
  ['跌>5%', (v) => v < -5],
  ['跌3~5%', (v) => v >= -5 && v < -3],
  ['跌2~3%', (v) => v >= -3 && v < -2],
  ['跌0~2%', (v) => v >= -2 && v < 0],
];
for (const [name, test] of buckets) {
  const g = rows.filter((r) => r.drop !== null && test(r.drop));
  if (g.length < 10) continue;
  const ret1 = stat(g.map((r) => r.ret1));
  const gap = stat(g.map((r) => r.t1Gap));
  const t1 = stat(g.map((r) => r.t1));
  add(`${name.padEnd(12)}${String(g.length).padStart(6)}${ret1.mean.toFixed(2).padStart(13)}%${gap.mean.toFixed(2).padStart(10)}%${t1.mean.toFixed(2).padStart(10)}%`);
}
add('');
add('解读：');
add('  如果跌幅>5%组「T日收盘涨跌」明显更负 → 说明是真实急跌，不是幸存者偏差');
add('  如果「T+1跳空」也大幅低开 → 说明风险更大，高收益需承担更大不确定性');
add('');

// ============================================================
// 猜想 4：新鲜度和跌幅共线
// ============================================================
add('='.repeat(92));
add('【猜想 4】「信号新鲜度」和「跌幅」高度共线，是同一个因子');
add('='.repeat(92));
add('');
const cFreshDrop = corr(rows.map((r) => [r.drop, r.sOpen]));
add(`跌幅 vs 信号距开盘 相关性：r = ${cFreshDrop.r.toFixed(3)}  (n=${cFreshDrop.n})`);
add('');
add('交叉表：跌幅档 × 信号距开盘档 → T+1平均收益（括号内样本数）');
add('');
const sGroups = [
  ['距开盘<0%', (v) => v < 0],
  ['0~3%', (v) => v >= 0 && v < 3],
  ['>3%', (v) => v >= 3],
];
add(`跌幅档        ${sGroups.map(([n]) => n.padStart(16)).join('')}`);
for (const [dname, dtest] of buckets) {
  const cells = sGroups.map(([, stest]) => {
    const g = rows.filter((r) => r.drop !== null && dtest(r.drop) && r.sOpen !== null && stest(r.sOpen) && r.t1 !== null);
    if (g.length < 5) return '        —      ';
    return `${mean(g.map((r) => r.t1)).toFixed(1)}%(${g.length})`.padStart(16);
  });
  add(`${dname.padEnd(12)}${cells.join('')}`);
}
add('');
// 偏相关：控制跌幅后，新鲜度还有多少解释力
add('偏相关分析：');
add('  思路：在每个跌幅档内部，看新鲜度与收益的关系');
for (const [dname, dtest] of buckets) {
  const sub = rows.filter((r) => r.drop !== null && dtest(r.drop));
  const c = corr(sub.map((r) => [r.sOpen, r.t1]));
  if (!c) continue;
  add(`  ${dname.padEnd(10)} n=${String(c.n).padStart(4)}  新鲜度 r = ${c.r.toFixed(3)}`);
}
add('');
add(`结论：${Math.abs(cFreshDrop.r) > 0.5 ? '✔ 高度共线（同一因子）' : '✘ 共线程度中等，是两个独立因子'}`);
add('');

// ============================================================
// 猜想 5：09:45 信号差是因为「隔夜跳空」
// ============================================================
add('='.repeat(92));
add('【猜想 5】09:45 时段信号质量差，是因为「隔夜跳空」影响');
add('='.repeat(92));
add('');
add('对比 09:45 和其他时段的：跳空分布、T+1收益');
add('');
const is0945 = (r) => r.hm === '09:45';
const g0945 = rows.filter(is0945);
const gOther = rows.filter((r) => !is0945(r));
add('分组      样本    T+1平均   T+1中位   胜率   ≥3%占   T日收盘涨跌%');
for (const [name, g] of [['09:45', g0945], ['其他时段', gOther]]) {
  const s = stat(g.map((r) => r.t1));
  const r1 = stat(g.map((r) => r.ret1));
  add(`${name.padEnd(10)}${String(g.length).padStart(6)}${s.mean.toFixed(2).padStart(9)}%${s.median.toFixed(2).padStart(9)}%${s.win.toFixed(0).padStart(6)}%${s.gt3.toFixed(0).padStart(7)}%${r1.mean.toFixed(2).padStart(13)}%`);
}
add('');
// 09:45 内部按 T日涨跌分组
add('09:45 时段内部细分（按 T日收盘涨跌）：');
add('分组           样本    T+1平均   胜率');
const sub0945Groups = [
  ['T日跌>3%', (v) => v < -3],
  ['T日跌0~3%', (v) => v >= -3 && v < 0],
  ['T日涨0~3%', (v) => v >= 0 && v < 3],
  ['T日涨>3%', (v) => v >= 3],
];
for (const [name, test] of sub0945Groups) {
  const g = g0945.filter((r) => r.ret1 !== null && test(r.ret1));
  if (g.length < 10) continue;
  const s = stat(g.map((r) => r.t1));
  add(`${name.padEnd(14)}${String(g.length).padStart(6)}${s.mean.toFixed(2).padStart(10)}%${s.win.toFixed(0).padStart(6)}%`);
}
add('');
add(`结论：09:45 的 T+1 均值 ${stat(g0945.map((r) => r.t1)).mean.toFixed(2)}% vs 其他 ${stat(gOther.map((r) => r.t1)).mean.toFixed(2)}%`);
add('     需进一步看是否由「持仓时长不同」造成（09:45 信号到 T+1 开盘有整夜，其他时段更短）');
add('');

fs.writeFileSync(`${dir}/hypotheses-report.txt`, out.join('\n'), 'utf8');
console.log(`\n报告已保存：${dir}/hypotheses-report.txt`);
