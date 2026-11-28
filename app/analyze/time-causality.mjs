/**
 * 因果检验：10:15~10:30 的「高收益」是时段效应，还是跌幅效应？
 *
 * 观察：10:30 时段信号的平均跌幅 -4.23%，远大于其他时段的 -2.33%
 * 假设：不是「10:30 这个时刻好」，而是「跌幅大的信号好」，
 *       10:30 只是更容易捕捉到急跌信号。
 *
 * 检验：控制跌幅后，时段差异是否消失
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
const C = { turn: idx('买入时间'), t1: idx('T+1最高收益%'), drop: idx('价格跌幅%'), s: idx('信号距开盘%') };

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const m = /(\d{2}):(\d{2})\s*$/.exec((c[C.turn] ?? '').trim());
  if (!m) continue;
  const n = (k) => { const v = c[C[k]]; const x = Number(v); return v === '' || !Number.isFinite(x) ? null : x; };
  rows.push({
    hm: `${m[1]}:${m[2]}`, t1: n('t1'), drop: n('drop'), s: n('s'),
  });
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// 时段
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

// 跌幅档
const dropBuckets = [
  ['跌>5%', (v) => v < -5],
  ['跌3~5%', (v) => v >= -5 && v < -3],
  ['跌2~3%', (v) => v >= -3 && v < -2],
  ['跌0~2%', (v) => v >= -2 && v < 0],
  ['上涨', (v) => v >= 0],
];
const dropOf = (v) => {
  if (v === null) return null;
  for (const [name, test] of dropBuckets) if (test(v)) return name;
  return null;
};
for (const r of rows) r.dropBucket = dropOf(r.drop);

const slots = ['09:45', '10:00-10:15', '10:30', '10:45-11:00', '11:15-11:30', '13:15-13:45', '14:00后'];

console.log(`总记录：${rows.length}\n`);

// ===== 1. 时段 × 跌幅 交叉表 =====
console.log('='.repeat(100));
console.log('【1】交叉表：时段 × 跌幅档 → T+1 平均收益（括号内为样本数）');
console.log('='.repeat(100));
console.log(`时段            ${dropBuckets.map(([n]) => n.padStart(12)).join('')}`);
console.log('-'.repeat(100));
for (const s of slots) {
  const cells = dropBuckets.map(([name]) => {
    const g = rows.filter((r) => r.slot === s && r.dropBucket === name && r.t1 !== null);
    if (g.length < 3) return '         —  ';
    return `${mean(g.map((r) => r.t1)).toFixed(1)}%(${g.length})`.padStart(12);
  });
  const total = rows.filter((r) => r.slot === s && r.t1 !== null).length;
  if (total === 0) continue;
  console.log(`${s.padEnd(16)}${cells.join('')}`);
}
console.log('');

// ===== 2. 控制跌幅后，时段差异还有多少 =====
console.log('='.repeat(100));
console.log('【2】关键检验：在每个跌幅档内部，时段之间还有差异吗？');
console.log('='.repeat(100));
for (const [name] of dropBuckets) {
  const sub = rows.filter((r) => r.dropBucket === name && r.t1 !== null);
  if (sub.length < 20) continue;
  const bySlot = {};
  for (const s of slots) {
    const g = sub.filter((r) => r.slot === s);
    if (g.length >= 5) bySlot[s] = { n: g.length, m: mean(g.map((r) => r.t1)) };
  }
  const vals = Object.values(bySlot).map((x) => x.m);
  if (vals.length < 2) continue;
  const spread = Math.max(...vals) - Math.min(...vals);
  console.log(`\n跌幅档【${name}】共 ${sub.length} 条，各时段跨度 ${spread.toFixed(2)}%`);
  for (const [s, x] of Object.entries(bySlot)) {
    console.log(`  ${s.padEnd(14)} n=${String(x.n).padStart(4)}  平均 ${x.m.toFixed(2)}%`);
  }
}

// ===== 3. 跌幅本身的解释力 =====
console.log('');
console.log('='.repeat(100));
console.log('【3】跌幅本身 vs 收益');
console.log('='.repeat(100));
console.log('跌幅档          样本    T+1平均   T+1中位   胜率');
console.log('-'.repeat(100));
for (const [name] of dropBuckets) {
  const g = rows.filter((r) => r.dropBucket === name && r.t1 !== null);
  if (g.length < 5) continue;
  const v = g.map((r) => r.t1);
  console.log(`${name.padEnd(14)}${String(g.length).padStart(6)}${mean(v).toFixed(2).padStart(10)}%${med(v).toFixed(2).padStart(10)}%`
    + `${((v.filter((x) => x > 0).length / v.length) * 100).toFixed(0).padStart(7)}%`);
}
console.log('');

// ===== 4. 剔除 7 月后重新看时段 =====
console.log('='.repeat(100));
console.log('【4】稳健性检验：剔除 2026-07（该月 63% 信号在 10:30）后，时段效应是否还在');
console.log('='.repeat(100));
// 需要日期
const rowsWithDate = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const m = /(\d{4}-\d{2})-\d{2}\s+(\d{2}):(\d{2})/.exec((c[C.turn] ?? '').trim());
  if (!m) continue;
  const n = (k) => { const v = c[C[k]]; const x = Number(v); return v === '' || !Number.isFinite(x) ? null : x; };
  const hm = `${m[2]}:${m[3]}`;
  rowsWithDate.push({
    month: m[1], hm, slot: slotOf(hm),
    t1: n('t1'), drop: n('drop'), dropBucket: dropOf(n('drop')),
  });
}
const withoutJul = rowsWithDate.filter((r) => r.month !== '2026-07');
console.log(`剔除 7 月后样本：${withoutJul.length}（原 ${rowsWithDate.length}）`);
console.log('');
console.log('时段            全样本           剔除7月后');
console.log('-'.repeat(100));
for (const s of slots) {
  const all = rowsWithDate.filter((r) => r.slot === s && r.t1 !== null);
  const noJul = withoutJul.filter((r) => r.slot === s && r.t1 !== null);
  const a = all.length >= 3 ? `${mean(all.map((r) => r.t1)).toFixed(2)}%(${all.length})` : '—';
  const b = noJul.length >= 3 ? `${mean(noJul.map((r) => r.t1)).toFixed(2)}%(${noJul.length})` : '—';
  console.log(`${s.padEnd(16)}${a.padStart(16)}${b.padStart(16)}`);
}
console.log('');

// ===== 5. 结论数据 =====
console.log('='.repeat(100));
console.log('【5】结论数据汇总');
console.log('='.repeat(100));
const c1030 = rows.filter((r) => r.slot === '10:30' && r.t1 !== null);
const others = rows.filter((r) => r.slot !== '10:30' && r.t1 !== null);
console.log(`10:30 时段：n=${c1030.length}  平均跌幅 ${mean(c1030.map((r) => r.drop).filter((x) => x !== null)).toFixed(2)}%  平均收益 ${mean(c1030.map((r) => r.t1)).toFixed(2)}%`);
console.log(`其他时段：  n=${others.length}  平均跌幅 ${mean(others.map((r) => r.drop).filter((x) => x !== null)).toFixed(2)}%  平均收益 ${mean(others.map((r) => r.t1)).toFixed(2)}%`);
console.log('');

// 在跌幅<-5%的档里比较
const deep = rows.filter((r) => r.drop !== null && r.drop < -5 && r.t1 !== null);
const deep1030 = deep.filter((r) => r.slot === '10:30');
const deepOther = deep.filter((r) => r.slot !== '10:30');
console.log(`在「跌幅>5%」的样本里：`);
if (deep1030.length >= 3) console.log(`  10:30 时段：n=${deep1030.length}  ${mean(deep1030.map((r) => r.t1)).toFixed(2)}%`);
if (deepOther.length >= 3) console.log(`  其他时段：  n=${deepOther.length}  ${mean(deepOther.map((r) => r.t1)).toFixed(2)}%`);
if (deep1030.length >= 3 && deepOther.length >= 3) {
  const diff = mean(deep1030.map((r) => r.t1)) - mean(deepOther.map((r) => r.t1));
  console.log(`  差异：${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%  ${Math.abs(diff) < 2 ? '← 差异大幅缩小，说明主要是跌幅效应' : '← 差异仍明显，时段本身也有作用'}`);
}
