/**
 * 信号新鲜度分析：
 *   信号出现时，当天股价已经涨了多少？涨太多的信号是不是「追高」？
 *
 * 两个度量：
 *   signalFromOpen = (买入价 - T日开盘) / T日开盘   仅当日盘中涨幅
 *   signalFromPrev = (买入价 - T-1收盘) / T-1收盘   含隔夜跳空的总位置
 */
import fs from 'node:fs';

const dir = process.argv[2] ?? 'fresh';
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
  code: idx('代码'), name: idx('名称'), time: idx('买入时间'),
  buyPrice: idx('买入价'), t1Ret: idx('T+1最高收益%'),
  t1r: idx('T+1日内最高涨幅%'), t2Ret: idx('T+2最高收益%'),
  sOpen: idx('信号距开盘%'), sPrev: idx('信号距昨收%'),
  ret1: idx('T日收盘涨跌幅%'), t1Gap: idx('T+1跳空%'),
  upDays: idx('连涨天数'),
};

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const num = (k) => { const v = c[C[k]]; const n = Number(v); return v === '' || !Number.isFinite(n) ? null : n; };
  rows.push({
    code: c[C.code], name: c[C.name], time: c[C.time],
    buyPrice: num('buyPrice'), t1Ret: num('t1Ret'), t1r: num('t1r'), t2Ret: num('t2Ret'),
    sOpen: num('sOpen'), sPrev: num('sPrev'), ret1: num('ret1'), t1Gap: num('t1Gap'),
    upDays: num('upDays'),
  });
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const stat = (arr) => {
  const v = arr.filter((x) => x !== null && Number.isFinite(x));
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return {
    n: v.length, mean: mean(v), median: s[Math.floor(s.length / 2)],
    win: (v.filter((x) => x > 0).length / v.length) * 100,
    gt3: (v.filter((x) => x >= 3).length / v.length) * 100,
    gt5: (v.filter((x) => x >= 5).length / v.length) * 100,
  };
};

console.log(`样本：${rows.length} 条信号\n`);

// ---- 1. 分布 ----
console.log('='.repeat(88));
console.log('【1】信号出现时，当天已涨多少？');
console.log('='.repeat(88));
for (const [key, label] of [['sOpen', '仅当日涨幅（相对开盘）'], ['sPrev', '含隔夜（相对昨收）']]) {
  const v = rows.map((r) => r[key]).filter((x) => x !== null).sort((a, b) => a - b);
  console.log(`\n${label}：`);
  for (const q of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    console.log(`  P${String(Math.round(q * 100)).padStart(2)} = ${v[Math.floor(v.length * q)].toFixed(2)}%`);
  }
  const pos = v.filter((x) => x > 3).length;
  const neg = v.filter((x) => x < 0).length;
  console.log(`  已涨 >3%：${pos} 条（${((pos / v.length) * 100).toFixed(1)}%）`);
  console.log(`  仍在下跌：${neg} 条（${((neg / v.length) * 100).toFixed(1)}%）`);
}

// ---- 2. 按当日涨幅分档 ----
console.log('');
console.log('='.repeat(88));
console.log('【2】按「信号距开盘%」分档 → T+1 收益（核心问题：追高吗？）');
console.log('='.repeat(88));
const binsOpen = [
  ['下跌 <0%', (v) => v < 0],
  ['0~1%', (v) => v >= 0 && v < 1],
  ['1~2%', (v) => v >= 1 && v < 2],
  ['2~3%', (v) => v >= 2 && v < 3],
  ['3~5%', (v) => v >= 3 && v < 5],
  ['5~8%', (v) => v >= 5 && v < 8],
  ['>8%', (v) => v >= 8],
];
console.log('信号距开盘     样本   T+1平均  T+1中位  胜率   ≥3%占  ≥5%占');
console.log('-'.repeat(88));
for (const [label, test] of binsOpen) {
  const sub = rows.filter((r) => r.sOpen !== null && test(r.sOpen));
  if (sub.length < 10) continue;
  const s = stat(sub.map((r) => r.t1Ret));
  console.log(`${label.padEnd(14)}${String(s.n).padStart(6)}`
    + `${s.mean.toFixed(2).padStart(9)}%${s.median.toFixed(2).padStart(8)}%`
    + `${s.win.toFixed(0).padStart(6)}%${s.gt3.toFixed(0).padStart(7)}%${s.gt5.toFixed(0).padStart(7)}%`);
}

// ---- 3. 按含隔夜的总涨幅分档 ----
console.log('');
console.log('='.repeat(88));
console.log('【3】按「信号距昨收%」分档（含隔夜跳空的总位置）');
console.log('='.repeat(88));
const binsPrev = [
  ['<0%（低开反弹）', (v) => v < 0],
  ['0~2%', (v) => v >= 0 && v < 2],
  ['2~4%', (v) => v >= 2 && v < 4],
  ['4~6%', (v) => v >= 4 && v < 6],
  ['6~9%', (v) => v >= 6 && v < 9],
  ['>9%', (v) => v >= 9],
];
console.log('信号距昨收     样本   T+1平均  T+1中位  胜率   ≥3%占  ≥5%占');
console.log('-'.repeat(88));
for (const [label, test] of binsPrev) {
  const sub = rows.filter((r) => r.sPrev !== null && test(r.sPrev));
  if (sub.length < 10) continue;
  const s = stat(sub.map((r) => r.t1Ret));
  console.log(`${label.padEnd(16)}${String(s.n).padStart(6)}`
    + `${s.mean.toFixed(2).padStart(9)}%${s.median.toFixed(2).padStart(8)}%`
    + `${s.win.toFixed(0).padStart(6)}%${s.gt3.toFixed(0).padStart(7)}%${s.gt5.toFixed(0).padStart(7)}%`);
}

// ---- 4. 信号出现时间 ----
console.log('');
console.log('='.repeat(88));
console.log('【4】信号出现时间 → 收益');
console.log('='.repeat(88));
const timeGroups = new Map();
for (const r of rows) {
  if (!r.time) continue;
  const m = /(\d{2}:\d{2})$/.exec(r.time);
  if (!m) continue;
  const t = m[1];
  if (!timeGroups.has(t)) timeGroups.set(t, []);
  timeGroups.get(t).push(r);
}
console.log('买入时间   样本   T+1平均  T+1中位  胜率   ≥3%占');
console.log('-'.repeat(88));
for (const [t, list] of [...timeGroups.entries()].sort()) {
  if (list.length < 5) continue;
  const s = stat(list.map((r) => r.t1Ret));
  console.log(`${t.padEnd(10)}${String(s.n).padStart(6)}`
    + `${s.mean.toFixed(2).padStart(9)}%${s.median.toFixed(2).padStart(8)}%`
    + `${s.win.toFixed(0).padStart(6)}%${s.gt3.toFixed(0).padStart(7)}%`);
}

// ---- 5. 相关性 ----
console.log('');
console.log('='.repeat(88));
console.log('【5】相关性：新鲜度 vs T+1收益');
console.log('='.repeat(88));
function corr(pairs) {
  const v = pairs.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
  if (v.length < 30) return null;
  const xa = mean(v.map((p) => p[0])), xb = mean(v.map((p) => p[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of v) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  return { r: num / Math.sqrt(da * db), n: v.length };
}
for (const [key, label] of [['sOpen', '信号距开盘%'], ['sPrev', '信号距昨收%'], ['ret1', 'T日全额涨跌幅%']]) {
  const c = corr(rows.map((r) => [r[key], r.t1Ret]));
  if (c) console.log(`  ${label.padEnd(16)} vs T+1最高收益: r = ${c.r >= 0 ? '+' : ''}${c.r.toFixed(3)}  (n=${c.n})`);
}

// ---- 6. 最优区间 ----
console.log('');
console.log('='.repeat(88));
console.log('【6】总结：最优「新鲜度」区间');
console.log('='.repeat(88));
const base = stat(rows.map((r) => r.t1Ret));
console.log(`  基准（全部 ${base.n} 条）：T+1平均 ${base.mean.toFixed(2)}%  ≥3%占 ${base.gt3.toFixed(0)}%\n`);
const candidates = [
  ['信号距开盘 0~3%', (r) => r.sOpen !== null && r.sOpen >= 0 && r.sOpen < 3],
  ['信号距开盘 <3%', (r) => r.sOpen !== null && r.sOpen < 3],
  ['信号距开盘 >5%', (r) => r.sOpen !== null && r.sOpen > 5],
  ['信号距昨收 0~4%', (r) => r.sPrev !== null && r.sPrev >= 0 && r.sPrev < 4],
  ['信号距昨收 >6%', (r) => r.sPrev !== null && r.sPrev > 6],
  ['信号距开盘<3% 且 距昨收<4%', (r) => r.sOpen !== null && r.sOpen < 3 && r.sPrev !== null && r.sPrev < 4],
];
for (const [label, test] of candidates) {
  const sub = rows.filter(test);
  if (sub.length < 20) continue;
  const s = stat(sub.map((r) => r.t1Ret));
  const diff = s.mean - base.mean;
  const mark = diff > 0.3 ? ' ★' : (diff < -0.3 ? ' ☆' : '');
  console.log(`  ${label.padEnd(28)}n=${String(s.n).padStart(4)}  `
    + `平均 ${s.mean.toFixed(2).padStart(6)}% (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%)  `
    + `≥3%占 ${s.gt3.toFixed(0).padStart(3)}%${mark}`);
}
