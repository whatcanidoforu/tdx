/** 测试双维度评级的推送渲染 */
import fs from 'node:fs';
import { renderMarkdown, renderNamesOnly } from '../push/dingtalk.js';

const dir = process.argv[2] ?? 'st3';
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const lines = fs.readFileSync(`${dir}/${files[0]}`, 'utf8')
  .replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);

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
const all = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const raw = (c[idx('代码')] ?? '').trim();
  const mm = /^([a-z]{2})(\d{6})$/.exec(raw);
  if (!mm) continue;
  const num = (name) => {
    const v = c[idx(name)];
    const x = Number(v);
    return v === '' || !Number.isFinite(x) ? null : x;
  };
  all.push({
    market: mm[1], code: mm[2],
    name: c[idx('名称')],
    priceDropPct: num('价格跌幅%'),
    upDays: num('连涨天数'),
    buyDatetime: c[idx('买入时间')],
    grade: c[idx('跌幅评级')],
    perf: { buyPrice: num('买入价'), signalFromOpen: num('信号距开盘%') },
  });
}

console.log(`读出 ${all.length} 条\n`);
const S = all.filter((x) => x.grade === 'S').slice(0, 3);
const A = all.filter((x) => x.grade === 'A').slice(0, 2);
const B = all.filter((x) => x.grade === 'B').slice(0, 1);
const sample = [...S, ...A, ...B];
console.log(`样例：S=${S.length} A=${A.length} B=${B.length}，共 ${sample.length} 条\n`);
for (const x of sample) {
  console.log(`  ${x.grade}  ${x.market}${x.code} ${(x.name || '').padEnd(8)} 跌幅 ${x.priceDropPct.toFixed(2)}%  连涨 ${x.upDays}天`);
}
console.log('');

const meta = { date: '2026-11-27', time: '14:45', total: sample.length };
console.log('='.repeat(80));
console.log('【群消息 markdown】');
console.log('='.repeat(80));
console.log(renderMarkdown(sample, meta));
console.log('');
console.log('='.repeat(80));
console.log('【名称消息】');
console.log('='.repeat(80));
const nn = renderNamesOnly(sample, meta);
console.log(`标题：${nn.title}`);
console.log(nn.text);
