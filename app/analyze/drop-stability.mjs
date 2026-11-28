/**
 * 验证「跌幅效应」是否跨月稳健（这才是真正稳定的因子）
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
const C = { turn: idx('买入时间'), t1: idx('T+1最高收益%'), drop: idx('价格跌幅%') };

const rows = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const m = /(\d{4}-\d{2})-\d{2}\s/.exec((c[C.turn] ?? '').trim());
  if (!m) continue;
  const n = (k) => { const v = c[C[k]]; const x = Number(v); return v === '' || !Number.isFinite(x) ? null : x; };
  const drop = n('drop'); const t1 = n('t1');
  if (drop === null || t1 === null) continue;
  rows.push({ month: m[1], drop, t1 });
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const buckets = [
  ['>5%', (v) => v < -5],
  ['3~5%', (v) => v >= -5 && v < -3],
  ['2~3%', (v) => v >= -3 && v < -2],
  ['0~2%', (v) => v >= -2 && v < 0],
];
const months = [...new Set(rows.map((r) => r.month))].sort();

console.log('='.repeat(88));
console.log('跌幅效应：跨月稳健性检验');
console.log('='.repeat(88));
console.log(`月份       ${buckets.map(([n]) => n.padStart(11)).join('')}   单调?`);
console.log('-'.repeat(88));
let monoCount = 0;
for (const mo of months) {
  const sub = rows.filter((r) => r.month === mo);
  const vals = buckets.map(([name, test]) => {
    const g = sub.filter((r) => test(r.drop));
    return g.length >= 3 ? mean(g.map((r) => r.t1)) : null;
  });
  const cells = vals.map((v) => (v === null ? '—' : `${v.toFixed(1)}%`).padStart(11));
  // 是否单调递减（跌幅越大收益越高）
  const valid = vals.filter((v) => v !== null);
  let mono = '—';
  if (valid.length >= 2) {
    let ok = true;
    for (let i = 1; i < valid.length; i += 1) if (valid[i] >= valid[i - 1]) ok = false;
    mono = ok ? '✔ 单调' : '✘ 非单调';
    if (ok) monoCount += 1;
  }
  console.log(`${mo}  ${cells.join('')}   ${mono}`);
}
console.log('');
console.log(`有 ${monoCount}/${months.length} 个月呈现「跌幅越大→收益越高」的单调关系`);

// 全部样本的单调性
console.log('');
console.log('全样本：');
for (const [name, test] of buckets) {
  const g = rows.filter((r) => test(r.drop));
  if (g.length < 5) continue;
  console.log(`  跌幅 ${name.padEnd(6)} n=${String(g.length).padStart(4)}  T+1平均 ${mean(g.map((r) => r.t1)).toFixed(2)}%`);
}

// 计算相关系数
const meanAll = mean(rows.map((r) => r.drop));
const meanRet = mean(rows.map((r) => r.t1));
let num = 0; let da = 0; let db = 0;
for (const r of rows) {
  num += (r.drop - meanAll) * (r.t1 - meanRet);
  da += (r.drop - meanAll) ** 2;
  db += (r.t1 - meanRet) ** 2;
}
const r = num / Math.sqrt(da * db);
console.log('');
console.log(`跌幅 vs T+1收益 相关系数：r = ${r.toFixed(3)}  (n=${rows.length})`);
console.log('（负数表示跌幅越大=越负，收益越高；即跌幅与收益负相关）');
