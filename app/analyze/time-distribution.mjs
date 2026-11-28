/**
 * 统计：低点时间 / 拐点时间分布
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
  low1: idx('首个低点'), low2: idx('末个低点'), turn: idx('买入时间'),
  t1: idx('T+1最高收益%'), drop: idx('价格跌幅%'),
};

console.log('列位置：', C);
console.log('');
console.log('前 3 行原始值：');
for (let i = 1; i <= 3; i += 1) {
  const c = parseCsv(lines[i]);
  console.log(`  首个低点=${JSON.stringify(c[C.low1])}  末个低点=${JSON.stringify(c[C.low2])}  买入时间=${JSON.stringify(c[C.turn])}`);
}
console.log('');

const timeOf = (s) => {
  const m = /(\d{2}:\d{2})\s*$/.exec((s ?? '').trim());
  return m ? m[1] : null;
};

const low1 = {}; const low2 = {}; const turn = {};
const turnRet = {};
let total = 0;
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  total += 1;
  const t1 = timeOf(c[C.low1]);
  const t2 = timeOf(c[C.low2]);
  const tt = timeOf(c[C.turn]);
  if (t1) low1[t1] = (low1[t1] ?? 0) + 1;
  if (t2) low2[t2] = (low2[t2] ?? 0) + 1;
  if (tt) {
    turn[tt] = (turn[tt] ?? 0) + 1;
    const r = Number(c[C.t1]);
    if (Number.isFinite(r)) {
      if (!turnRet[tt]) turnRet[tt] = [];
      turnRet[tt].push(r);
    }
  }
}

function show(name, obj) {
  console.log(`=== ${name} ===`);
  const sorted = Object.entries(obj).sort((a, b) => b[1] - a[1]);
  for (const [t, c] of sorted) {
    const bar = '#'.repeat(Math.max(1, Math.round((c / total) * 60)));
    console.log(`  ${t}  ${String(c).padStart(4)}  ${((c / total) * 100).toFixed(1).padStart(5)}%  ${bar}`);
  }
  console.log('');
}

console.log(`总记录：${total}\n`);
show('末个低点（最后一个底）时间分布', low2);
show('拐点（买入时点）时间分布', turn);

console.log('=== 按拐点时段分组看 T+1 收益 ===');
console.log('时段          样本    T+1平均   T+1中位');
for (const [t, arr] of Object.entries(turnRet).sort()) {
  if (arr.length < 5) continue;
  const s = [...arr].sort((a, b) => a - b);
  const mean = arr.reduce((x, y) => x + y, 0) / arr.length;
  console.log(`${t.padEnd(8)}${String(arr.length).padStart(8)}${mean.toFixed(2).padStart(10)}%${s[Math.floor(s.length / 2)].toFixed(2).padStart(10)}%`);
}
console.log('');

// 汇总：尾盘 vs 早盘
const tail = [];
const early = [];
for (const [t, arr] of Object.entries(turnRet)) {
  const hhmm = Number(t.replace(':', ''));
  if (hhmm >= 1400) tail.push(...arr);
  else early.push(...arr);
}
const stat = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return {
    n: arr.length,
    mean: arr.reduce((x, y) => x + y, 0) / arr.length,
    median: s[Math.floor(s.length / 2)],
    win: (arr.filter((x) => x > 0).length / arr.length) * 100,
  };
};
const sEarly = stat(early); const sTail = stat(tail);
console.log('=== 尾盘（14:00 后）vs 早盘（14:00 前）拐点 ===');
if (sEarly) console.log(`  14:00 前：n=${sEarly.n}  T+1平均 ${sEarly.mean.toFixed(2)}%  胜率 ${sEarly.win.toFixed(0)}%`);
if (sTail) console.log(`  14:00 后：n=${sTail.n}  T+1平均 ${sTail.mean.toFixed(2)}%  胜率 ${sTail.win.toFixed(0)}%`);
