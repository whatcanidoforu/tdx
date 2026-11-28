/**
 * 端到端验证：追高标注在钉钉推送里的效果。
 *
 * 从真实扫描结果构造 hits，然后：
 *   1. 渲染 markdown（群消息）
 *   2. 渲染 names-only（群消息）
 *   3. 生成图片（工作通知）
 *
 * 不实际发送，只输出内容供检查。
 */
import fs from 'node:fs';
import path from 'node:path';

import { renderMarkdown, renderNamesOnly } from '../push/dingtalk.js';
import { generateNamesImage } from '../push/names-image.js';

const dir = process.argv[2] ?? 'sell';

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

const hits = [];
for (let i = 1; i < lines.length && hits.length < 12; i += 1) {
  const c = parseCsv(lines[i]);
  const raw = (c[idx('代码')] ?? '').trim();
  const mm = /^([a-z]{2})(\d{6})$/.exec(raw);
  if (!mm) continue;
  const n = (name) => {
    const v = c[idx(name)];
    const x = Number(v);
    return v === '' || !Number.isFinite(x) ? null : x;
  };
  hits.push({
    market: mm[1],
    code: mm[2],
    name: c[idx('名称')],
    priceDropPct: n('价格跌幅%'),
    buyDatetime: c[idx('买入时间')],
    perf: {
      buyPrice: n('买入价'),
      signalFromOpen: n('信号距开盘%'),
    },
  });
}

const meta = { date: '2026-10-28', time: '14:45', total: hits.length };
console.log(`构造 ${hits.length} 条 hits\n`);
console.log('追高判定：');
for (const h of hits) {
  const v = h.perf.signalFromOpen;
  const mark = Number.isFinite(v) && v > 0 ? '⚠️ 追高' : '正常';
  console.log(`  ${h.market}${h.code} ${h.name.padEnd(8)} 距开盘 ${v === null ? '(空)' : `${v > 0 ? '+' : ''}${v.toFixed(2)}%`}  ${mark}`);
}
console.log('');

console.log('='.repeat(80));
console.log('【1】群消息 markdown');
console.log('='.repeat(80));
console.log(renderMarkdown(hits, meta));
console.log('');

console.log('='.repeat(80));
console.log('【2】名称消息');
console.log('='.repeat(80));
const names = renderNamesOnly(hits, meta);
console.log(`标题：${names.title}`);
console.log(names.text);
console.log('');

console.log('='.repeat(80));
console.log('【3】名称图片（工作通知）');
console.log('='.repeat(80));
const img = await generateNamesImage({
  title: `HJ10底背离 ${meta.date} ${meta.time}（${hits.length}只）`,
  names: hits.map((h) => h.name || `${h.market}${h.code}`),
  chase: hits.map((h) => {
    const v = h.perf?.signalFromOpen;
    return Number.isFinite(v) && v > 0;
  }),
  outputPath: path.join('push', 'images', 'e2e-test.png'),
});
if (img.ok) {
  console.log(`✔ 图片已生成：${img.path}（${(img.sizeBytes / 1024).toFixed(0)} KB）`);
} else {
  console.log(`✘ 失败：${img.error}`);
}
