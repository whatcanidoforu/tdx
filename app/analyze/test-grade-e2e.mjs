/**
 * 端到端测试：跌幅评级在扫描表格 / 钉钉推送 / 图片中的效果
 */
import fs from 'node:fs';
import path from 'node:path';

import { renderMarkdown, renderNamesOnly } from '../push/dingtalk.js';
import { generateNamesImage } from '../push/names-image.js';

const dir = process.argv[2] ?? 'st1';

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

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const txt = fs.readFileSync(path.join(dir, files[0]), 'utf8').replace(/^\uFEFF/, '');
const lines = txt.split(/\r?\n/).filter(Boolean);
const header = parseCsv(lines[0]);
const idx = (n) => header.indexOf(n);

// 取跌幅最大的 15 条 + 一些随机的，混合展示
const all = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const n = (name) => {
    const v = c[idx(name)];
    const x = Number(v);
    return v === '' || !Number.isFinite(x) ? null : x;
  };
  const raw = (c[idx('代码')] ?? '').trim();
  const mm = /^([a-z]{2})(\d{6})$/.exec(raw);
  if (!mm) continue;
  all.push({
    market: mm[1], code: mm[2],
    name: c[idx('名称')],
    priceDropPct: n('价格跌幅%'),
    buyDatetime: c[idx('买入时间')],
    perf: {
      buyPrice: n('买入价'),
      signalFromOpen: n('信号距开盘%'),
    },
    grade: c[idx('跌幅评级')],
  });
}

console.log(`总记录：${all.length}\n`);

// 统计评级分布
const dist = { S: 0, A: 0, B: 0, 其它: 0 };
for (const r of all) {
  if (dist[r.grade] !== undefined) dist[r.grade] += 1; else dist['其它'] += 1;
}
console.log('=== 评级分布（全部 3765 条）===');
for (const [g, n] of Object.entries(dist)) {
  if (n === 0) continue;
  console.log(`  ${g} 级: ${String(n).padStart(5)} 条  ${(n / all.length * 100).toFixed(1)}%`);
}
console.log('');

// 各评级的平均 T+1 收益
console.log('=== 各评级的实测 T+1最高收益% ===');
const t1Idx = idx('T+1最高收益%');
const byGrade = { S: [], A: [], B: [] };
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const g = c[idx('跌幅评级')];
  const v = Number(c[t1Idx]);
  if (Number.isFinite(v) && byGrade[g]) byGrade[g].push(v);
}
for (const g of ['S', 'A', 'B']) {
  const arr = byGrade[g];
  if (!arr.length) continue;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const sorted = [...arr].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  const win = (arr.filter((x) => x > 0).length / arr.length) * 100;
  console.log(`  ${g} 级: n=${String(arr.length).padStart(4)}  均值 ${mean.toFixed(2)}%  中位 ${med.toFixed(2)}%  胜率 ${win.toFixed(0)}%`);
}
console.log('');

// 取前 12 条（按跌幅降序）
const sample = [...all].sort((a, b) => a.priceDropPct - b.priceDropPct).slice(0, 12);
console.log('=== 样例（跌幅最大的 12 条）===');
for (const r of sample) {
  console.log(`  ${r.grade}  ${r.market}${r.code} ${(r.name || '').padEnd(8)} 跌幅 ${r.priceDropPct.toFixed(2)}%  信号距开盘 ${r.perf.signalFromOpen > 0 ? '+' : ''}${r.perf.signalFromOpen.toFixed(2)}%`);
}
console.log('');

const meta = { date: '2026-11-27', time: '14:45', total: sample.length };

console.log('='.repeat(80));
console.log('【1】群消息 markdown');
console.log('='.repeat(80));
console.log(renderMarkdown(sample, meta));
console.log('');

console.log('='.repeat(80));
console.log('【2】名称消息');
console.log('='.repeat(80));
const names = renderNamesOnly(sample, meta);
console.log(`标题：${names.title}`);
console.log(names.text);
console.log('');

console.log('='.repeat(80));
console.log('【3】名称图片');
console.log('='.repeat(80));
const img = await generateNamesImage({
  title: `HJ10底背离 ${meta.date} ${meta.time}（${sample.length}只）`,
  names: sample.map((h) => h.name || `${h.market}${h.code}`),
  chase: sample.map((h) => Number.isFinite(h.perf?.signalFromOpen) && h.perf.signalFromOpen > 0),
  gradeS: sample.map((h) => Math.abs(Number(h.priceDropPct)) >= 2.24),
  outputPath: path.join('push', 'images', 'grade-test.png'),
});
if (img.ok) {
  console.log(`✔ 图片：${img.path}（${(img.sizeBytes / 1024).toFixed(0)} KB）`);
} else {
  console.log(`✘ ${img.error}`);
}
