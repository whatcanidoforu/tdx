/**
 * 时点分布的稳定性分析（按月 / 按周）+ 10:15~10:30 为何最优
 */
import fs from 'node:fs';

const dir = process.argv[2] ?? 'big';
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
  turn: idx('买入时间'), t1: idx('T+1最高收益%'), drop: idx('价格跌幅%'),
  s: idx('信号距开盘%'), upDays: idx('连涨天数'), hj10: idx('末HJ10'),
  low1: idx('首个低点'), low2: idx('末个低点'), hj10rise: idx('HJ10抬高'),
  sellOpen: idx('T+1开盘卖%'), days: idx('低点数'),
};

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const dt = (c[C.turn] ?? '').trim();
  const m = /(\d{4})-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/.exec(dt);
  if (!m) continue;
  const num = (k) => { const v = c[C[k]]; const n = Number(v); return v === '' || !Number.isFinite(n) ? null : n; };
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  // ISO 周
  const date = new Date(Date.UTC(y, mo - 1, d));
  const dayNum = (date.getUTCDay() + 6) % 7;          // 周一=0
  date.setUTCDate(date.getUTCDate() - dayNum + 3);    // 周四
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const ftDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - ftDayNum + 3);
  const week = 1 + Math.round((date - firstThursday) / (7 * 86400000));
  rows.push({
    date: `${m[1]}-${m[2]}-${m[3]}`,
    year: y, month: `${m[1]}-${m[2]}`, week: `${m[1]}W${String(week).padStart(2, '0')}`,
    time: m[4],
    t1: num('t1'), drop: num('drop'), s: num('s'),
    upDays: num('upDays'), hj10: num('hj10'), hj10rise: num('hj10rise'),
    sellOpen: num('sellOpen'), pivots: num('days'),
  });
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

console.log(`总记录：${rows.length}\n`);

// ============ 时段定义 ============
const slotOf = (t) => {
  const hh = Number(t.slice(0, 2)); const mm = Number(t.slice(3, 5));
  const v = hh * 100 + mm;
  if (v <= 945) return 'A 09:45';
  if (v <= 1015) return 'B 10:00-10:15';
  if (v <= 1030) return 'C 10:30';
  if (v <= 1100) return 'D 10:45-11:00';
  if (v <= 1130) return 'E 11:15-11:30';
  if (v <= 1345) return 'F 13:15-13:45';
  return 'G 14:00后';
};
for (const r of rows) r.slot = slotOf(r.time);

// ============ 1. 按月分布 ============
console.log('='.repeat(96));
console.log('【1】按月看：信号数量 + 时段占比');
console.log('='.repeat(96));
const months = [...new Set(rows.map((r) => r.month))].sort();
const slots = ['A 09:45', 'B 10:00-10:15', 'C 10:30', 'D 10:45-11:00', 'E 11:15-11:30', 'F 13:15-13:45', 'G 14:00后'];
console.log(`月份    ${slots.map((s) => s.split(' ')[0].padStart(7)).join('')}   合计`);
console.log('-'.repeat(96));
for (const m of months) {
  const sub = rows.filter((r) => r.month === m);
  const cells = slots.map((s) => {
    const n = sub.filter((r) => r.slot === s).length;
    return `${((n / sub.length) * 100).toFixed(0)}%`.padStart(7);
  });
  console.log(`${m}  ${cells.join('')}  ${String(sub.length).padStart(5)}`);
}
console.log('');

// ============ 2. 按月看收益 ============
console.log('='.repeat(96));
console.log('【2】按月看：各时段 T+1 平均收益（检验「10:15~10:30 最优」是否每月成立）');
console.log('='.repeat(96));
console.log(`月份    ${slots.map((s) => s.split(' ')[0].padStart(8)).join('')}`);
console.log('-'.repeat(96));
for (const m of months) {
  const sub = rows.filter((r) => r.month === m);
  const cells = slots.map((s) => {
    const g = sub.filter((r) => r.slot === s && r.t1 !== null);
    if (g.length < 3) return '   —    '.padStart(8);
    return `${mean(g.map((r) => r.t1)).toFixed(1)}%(${g.length})`.padStart(8);
  });
  console.log(`${m}  ${cells.join('')}`);
}
console.log('');

// ============ 3. 按周分布 ============
console.log('='.repeat(96));
console.log('【3】按周看：时段占比（只显示样本 >=8 的周）');
console.log('='.repeat(96));
const weeks = [...new Set(rows.map((r) => r.week))].sort();
console.log(`周        ${slots.map((s) => s.split(' ')[0].padStart(6)).join('')}  合计`);
console.log('-'.repeat(96));
for (const w of weeks) {
  const sub = rows.filter((r) => r.week === w);
  if (sub.length < 8) continue;
  const cells = slots.map((s) => {
    const n = sub.filter((r) => r.slot === s).length;
    return `${((n / sub.length) * 100).toFixed(0)}%`.padStart(6);
  });
  console.log(`${w}  ${cells.join('')}${String(sub.length).padStart(5)}`);
}
console.log('');

// ============ 4. 10:15~10:30 是否稳定最优 ============
console.log('='.repeat(96));
console.log('【4】分月检验：哪个时段收益最高');
console.log('='.repeat(96));
const bestSlotByMonth = {};
for (const m of months) {
  const sub = rows.filter((r) => r.month === m);
  let best = null;
  for (const s of slots) {
    const g = sub.filter((r) => r.slot === s && r.t1 !== null);
    if (g.length < 5) continue;
    const v = mean(g.map((r) => r.t1));
    if (!best || v > best.v) best = { slot: s, v, n: g.length };
  }
  if (best) {
    bestSlotByMonth[m] = best.slot;
    console.log(`  ${m}  最优时段 ${best.slot.padEnd(14)} ${best.v.toFixed(2)}%  (n=${best.n})`);
  }
}
console.log('');
const bestCounts = {};
for (const s of Object.values(bestSlotByMonth)) bestCounts[s] = (bestCounts[s] ?? 0) + 1;
console.log('  各月最优时段统计：');
for (const [s, c] of Object.entries(bestCounts).sort((a, b) => b[1] - a[1])) {
  console.log(`    ${s}  ${c} 个月`);
}
console.log('');

// ============ 5. 10:15~10:30 信号特征对比 ============
console.log('='.repeat(96));
console.log('【5】10:30 时段 vs 其他时段：信号特征有什么不同？');
console.log('='.repeat(96));
const target = rows.filter((r) => r.slot === 'C 10:30');
const others = rows.filter((r) => r.slot !== 'C 10:30');
const feat = [
  ['样本数', (g) => g.length],
  ['T+1收益均值%', (g) => mean(g.map((r) => r.t1).filter((x) => x !== null))],
  ['价格跌幅均值%', (g) => mean(g.map((r) => r.drop).filter((x) => x !== null))],
  ['信号距开盘均值%', (g) => mean(g.map((r) => r.s).filter((x) => x !== null))],
  ['连涨天数均值', (g) => mean(g.map((r) => r.upDays).filter((x) => x !== null))],
  ['HJ10均值', (g) => mean(g.map((r) => r.hj10).filter((x) => x !== null))],
  ['HJ10抬高均值', (g) => mean(g.map((r) => r.hj10rise).filter((x) => x !== null))],
  ['低点数均值', (g) => mean(g.map((r) => r.pivots).filter((x) => x !== null))],
  ['T+1开盘卖均值%', (g) => mean(g.map((r) => r.sellOpen).filter((x) => x !== null))],
];
console.log(`特征                 10:30时段     其他时段      差异`);
console.log('-'.repeat(96));
for (const [label, f] of feat) {
  const a = f(target); const b = f(others);
  if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
  const diff = a - b;
  const mark = Math.abs(diff) > 0.5 ? (diff > 0 ? ' ★高' : ' ★低') : '';
  console.log(`${label.padEnd(20)}${a.toFixed(2).padStart(10)}${b.toFixed(2).padStart(12)}${(diff >= 0 ? '+' : '') + diff.toFixed(2).padStart(10)}${mark}`);
}
console.log('');

// ============ 6. 检验「机构调仓」假设 ============
console.log('='.repeat(96));
console.log('【6】检验「机构调仓」假设');
console.log('='.repeat(96));
console.log('机构调仓的典型特征：');
console.log('  1) 集中在尾盘（14:30-15:00）→ 我们的数据显示尾盘信号仅 2.4%');
console.log('  2) 伴随成交量放大 → 本数据表无成交量列，无法直接检验');
console.log('  3) 大市值股票为主 → 可用代码段近似（600/601 = 沪主板大票）');
console.log('');
// 用代码段近似市值（粗略）
const isBigBoard = (r) => /^sh60[01]/.test(r.code ?? '');
// code 字段不在这份表里，改用 drop 分布替代
// 检验：10:30 时段的信号跌幅是否更大（恐慌抛售后的反弹）
const dropTarget = target.map((r) => r.drop).filter((x) => x !== null);
const dropOthers = others.map((r) => r.drop).filter((x) => x !== null);
console.log(`10:30 时段跌幅分布：P25=${med(dropTarget).toFixed(2)}%  均值=${mean(dropTarget).toFixed(2)}%`);
console.log(`其他时段跌幅分布：  P25=${med(dropOthers).toFixed(2)}%  均值=${mean(dropOthers).toFixed(2)}%`);
console.log('');

// ============ 7. 时段收益曲线（全样本） ============
console.log('='.repeat(96));
console.log('【7】全样本时段收益曲线');
console.log('='.repeat(96));
console.log('时段            样本    T+1平均   T+1中位   胜率   ≥3%占');
console.log('-'.repeat(96));
for (const s of slots) {
  const g = rows.filter((r) => r.slot === s && r.t1 !== null);
  if (g.length < 3) continue;
  const v = g.map((r) => r.t1);
  console.log(`${s.padEnd(16)}${String(g.length).padStart(6)}${mean(v).toFixed(2).padStart(10)}%${med(v).toFixed(2).padStart(10)}%`
    + `${((v.filter((x) => x > 0).length / v.length) * 100).toFixed(0).padStart(7)}%`
    + `${((v.filter((x) => x >= 3).length / v.length) * 100).toFixed(0).padStart(7)}%`);
}
