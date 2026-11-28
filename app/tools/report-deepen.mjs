/** 统计深挖结果 */
import fs from 'node:fs';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const RECORD_BYTES = 32;

function decodeZipDate(zip) {
  const y = (zip >> 11) + 2004;
  const m = Math.trunc((zip % 2048) / 100);
  const d = (zip % 2048) % 100;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`;
}

const stats = {
  total: 0, totalBytes: 0,
  bins: { '2024年': 0, '2025年': 0, '2026上半年': 0, '2026下半年': 0, '其它': 0 },
  minDate: '99999999', maxDate: '0',
  recordTotal: 0,
};
const byMarket = {};

for (const mk of ['sh', 'sz', 'bj']) {
  const dir = path.join(TDX, 'vipdoc', mk, 'fzline');
  if (!fs.existsSync(dir)) continue;
  let mktCount = 0; let mktBytes = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.lc5')) continue;
    const code = f.slice(2, 8);
    if (!/^\d{6}$/.test(code)) continue;
    let keep = false;
    if (mk === 'sh') keep = /^(60|68|51|58|11|13)/.test(code);
    if (mk === 'sz') keep = /^(00|30|15|12|16)/.test(code);
    if (mk === 'bj') keep = /^(43|83|87|92)/.test(code);
    if (!keep) continue;

    const p = path.join(dir, f);
    const size = fs.statSync(p).size;
    const n = Math.floor(size / RECORD_BYTES);
    if (n === 0) continue;

    const fd = fs.openSync(p, 'r');
    const head = Buffer.alloc(4);
    fs.readSync(fd, head, 0, 4, 0);
    fs.closeSync(fd);
    const first = decodeZipDate(head.readUInt16LE(0));
    if (!first) continue;

    mktCount += 1;
    mktBytes += size;
    stats.total += 1;
    stats.totalBytes += size;
    stats.recordTotal += n;
    if (first < stats.minDate) stats.minDate = first;
    if (first > stats.maxDate) stats.maxDate = first;

    const y = first.slice(0, 4);
    const ym = first.slice(0, 6);
    if (y === '2024') stats.bins['2024年'] += 1;
    else if (y === '2025') stats.bins['2025年'] += 1;
    else if (ym >= '202601' && ym <= '202606') stats.bins['2026上半年'] += 1;
    else if (ym >= '202607') stats.bins['2026下半年'] += 1;
    else stats.bins['其它'] += 1;
  }
  byMarket[mk] = { count: mktCount, bytes: mktBytes };
}

console.log('='.repeat(70));
console.log('深挖 5 分钟数据 —— 最终成果');
console.log('='.repeat(70));
console.log(`标的数量：${stats.total.toLocaleString()} 只`);
console.log(`总大小：  ${(stats.totalBytes / 1024 / 1024 / 1024).toFixed(2)} GB`);
console.log(`记录总数：${stats.recordTotal.toLocaleString()} 条`);
console.log('');
console.log('按市场：');
for (const [mk, v] of Object.entries(byMarket)) {
  console.log(`  ${mk.toUpperCase()}: ${String(v.count).padStart(5)} 只  ${(v.bytes / 1024 / 1024 / 1024).toFixed(2)} GB`);
}
console.log('');
console.log('按「最早日期」分布：');
for (const [k, v] of Object.entries(stats.bins)) {
  if (v === 0) continue;
  const pct = ((v / stats.total) * 100).toFixed(1);
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(5)} 只  ${pct.padStart(5)}%  ${'█'.repeat(Math.round(pct / 2))}`);
}
console.log('');
console.log(`最早可回溯到：${stats.minDate}`);
console.log(`最晚起始日：  ${stats.maxDate}`);
