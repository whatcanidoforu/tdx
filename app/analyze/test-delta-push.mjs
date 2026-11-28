/** 测试：带 Delta 值和评价的推送渲染 */
import fs from 'node:fs';
import { renderMarkdown, renderNamesOnly } from '../push/dingtalk.js';

const dir = process.argv[2] ?? 'st4';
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
    dailyCompare: {
      hj10Delta: num('日线HJ10Δ'),
      macdDelta: num('日线MACD柱Δ'),
    },
  });
}

// 挑选有代表性的：S级 + 稳健 / 一般 / 临界
const pick = (grade, deltaLevel) => all.find((x) => {
  if (x.grade !== grade) return false;
  const hj = x.dailyCompare.hj10Delta;
  const md = x.dailyCompare.macdDelta;
  const minD = Math.min(hj ?? Infinity, md ?? Infinity);
  if (!Number.isFinite(minD)) return false;
  if (deltaLevel === 'safe') return minD > 1;
  if (deltaLevel === 'warn') return minD >= 0.2 && minD <= 1;
  return minD < 0.2;
});

const chosen = [
  pick('S', 'safe'),
  pick('S', 'warn'),
  pick('S', 'risk'),
  pick('A', 'safe'),
  pick('A', 'risk'),
  pick('B', 'risk'),
].filter(Boolean);

console.log(`共 ${all.length} 条，挑选 ${chosen.length} 条展示\n`);
for (const x of chosen) {
  const hj = x.dailyCompare.hj10Delta;
  const md = x.dailyCompare.macdDelta;
  console.log(`  ${x.grade}  ${(x.name || '').padEnd(8)} 跌幅 ${x.priceDropPct.toFixed(2)}% 连涨 ${x.upDays}天  HJ10Δ ${hj} MACDΔ ${md}`);
}
console.log('');

const meta = { date: '2026-11-27', time: '14:45', total: chosen.length };
console.log('='.repeat(90));
console.log('【群消息 markdown】');
console.log('='.repeat(90));
console.log(renderMarkdown(chosen, meta));
console.log('');
console.log('='.repeat(90));
console.log('【名称消息】');
console.log('='.repeat(90));
const nn = renderNamesOnly(chosen, meta);
console.log(`标题：${nn.title}`);
console.log(nn.text);
