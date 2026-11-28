/**
 * 分析「连涨天数」在底背离信号池里的实际区分度。
 *
 * 背景：全市场分析显示连涨≥3天亏钱概率仅29.9%，
 *       但底背离信号本身是「下跌后反转」，连涨天数可能普遍很低。
 *       本脚本验证：这个规则在信号池里到底有没有用。
 */
import fs from 'node:fs';

const dir = process.argv[2] ?? 'up4';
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
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i += 1; } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

const header = parseCsv(lines[0]);
const idx = (n) => header.indexOf(n);
const I = {
  code: idx('代码'),
  name: idx('名称'),
  upDays: idx('连涨天数'),
  ret1: idx('T日收盘涨跌幅%'),
  t0: idx('T+0最高收益%'),
  t1: idx('T+1最高收益%'),
  t2: idx('T+2最高收益%'),
  t1r: idx('T+1日内最高涨幅%'),
  drop: idx('价格跌幅%'),
};

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const num = (v) => { const n = Number(v); return v === '' || !Number.isFinite(n) ? null : n; };
  rows.push({
    code: c[I.code],
    name: c[I.name],
    upDays: num(c[I.upDays]),
    ret1: num(c[I.ret1]),
    t1: num(c[I.t1]),
    t2: num(c[I.t2]),
    t1r: num(c[I.t1r]),
    drop: num(c[I.drop]),
  });
}

console.log(`样本：${rows.length} 条信号\n`);

// 1. 连涨天数分布
const dist = new Map();
for (const r of rows) {
  const k = r.upDays ?? -1;
  dist.set(k, (dist.get(k) ?? 0) + 1);
}
console.log('【1】连涨天数分布');
console.log('连涨天数   数量    占比');
for (const [k, v] of [...dist.entries()].sort((a, b) => a[0] - b[0])) {
  const label = k < 0 ? '(空)' : `${k} 天`;
  console.log(`${label.padEnd(9)}${String(v).padStart(6)}${((v / rows.length) * 100).toFixed(1).padStart(7)}%`);
}
console.log('');

// 2. 按连涨天数分组看表现
function stat(values) {
  const v = values.filter((x) => x !== null && Number.isFinite(x));
  if (v.length === 0) return null;
  const sum = v.reduce((a, b) => a + b, 0);
  const sorted = [...v].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  return {
    n: v.length,
    mean: sum / v.length,
    median: med,
    win: (v.filter((x) => x > 0).length / v.length) * 100,
    gt3: (v.filter((x) => x >= 3).length / v.length) * 100,
  };
}

const groups = [
  ['连涨 0 天', (r) => r.upDays === 0],
  ['连涨 1 天', (r) => r.upDays === 1],
  ['连涨 2 天', (r) => r.upDays === 2],
  ['连涨 ≥3 天', (r) => r.upDays !== null && r.upDays >= 3],
];

console.log('【2】按连涨天数分组 → 收益表现');
console.log('分组          样本    T+1平均   T+1中位  T+1胜率  T+1≥3%占');
for (const [label, test] of groups) {
  const sub = rows.filter(test);
  if (sub.length === 0) continue;
  const s = stat(sub.map((r) => r.t1));
  if (!s) continue;
  console.log(
    `${label.padEnd(12)}${String(s.n).padStart(6)}`
    + `${s.mean.toFixed(2).padStart(9)}%${s.median.toFixed(2).padStart(9)}%`
    + `${s.win.toFixed(0).padStart(8)}%${s.gt3.toFixed(0).padStart(9)}%`,
  );
}
console.log('');

// 3. 对照：全市场 vs 信号池 的连涨天数分布
console.log('【3】结论对比');
const total = rows.length;
const up0 = rows.filter((r) => r.upDays === 0).length;
const up1 = rows.filter((r) => r.upDays === 1).length;
const up2plus = rows.filter((r) => r.upDays !== null && r.upDays >= 2).length;
console.log(`  信号池中连涨 0 天：${up0} 条（${((up0 / total) * 100).toFixed(1)}%）`);
console.log(`  信号池中连涨 1 天：${up1} 条（${((up1 / total) * 100).toFixed(1)}%）`);
console.log(`  信号池中连涨 ≥2 天：${up2plus} 条（${((up2plus / total) * 100).toFixed(1)}%）`);
console.log('');
console.log('  全市场分析（33.7万条任意时点）：');
console.log('    连涨 0 天占 55.4%，连涨≥3天占 8.7%');
console.log('  说明：底背离信号几乎全部出现在「连涨 0~1 天」，');
console.log('        因为底背离本身就是下跌后的反转信号。');
console.log('');

// 4. 连涨 0 vs 1 的差异（这两个才有样本）
const g0 = rows.filter((r) => r.upDays === 0);
const g1 = rows.filter((r) => r.upDays === 1);
if (g0.length >= 10 && g1.length >= 10) {
  console.log('【4】关键对比：连涨 0 天 vs 1 天（信号池内的有效区分）');
  const s0 = stat(g0.map((r) => r.t1));
  const s1 = stat(g1.map((r) => r.t1));
  console.log(`  连涨 0 天：n=${s0.n}  T+1平均 ${s0.mean.toFixed(2)}%  胜率 ${s0.win.toFixed(0)}%`);
  console.log(`  连涨 1 天：n=${s1.n}  T+1平均 ${s1.mean.toFixed(2)}%  胜率 ${s1.win.toFixed(0)}%`);
  console.log(`  差异：${(s1.mean - s0.mean).toFixed(2)} 个百分点`);
}
