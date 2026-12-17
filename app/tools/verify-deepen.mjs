/** 验证深挖后的 5 分钟数据与日线一致性 */
import fs from 'node:fs';
import { dayPriceDivisorOfFile } from '../security-type.js';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const RB = 32;

function decode5(zip) {
  const y = (zip >> 11) + 2004;
  const m = Math.trunc((zip % 2048) / 100);
  const d = (zip % 2048) % 100;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return y * 10000 + m * 100 + d;
}

/** 读 lc5，返回 Map<date, {o,h,l,c}> 的日聚合 */
function aggLc5(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RB);
  const byDay = new Map();
  for (let i = 0; i < n; i += 1) {
    const off = i * RB;
    const date = decode5(buf.readUInt16LE(off));
    if (!date) continue;
    const o = buf.readFloatLE(off + 4);
    const h = buf.readFloatLE(off + 8);
    const l = buf.readFloatLE(off + 12);
    const c = buf.readFloatLE(off + 16);
    if (!(o > 0 && h > 0 && l > 0 && c > 0)) continue;
    const cur = byDay.get(date);
    if (!cur) {
      byDay.set(date, { o, h, l, c });
    } else {
      if (h > cur.h) cur.h = h;
      if (l < cur.l) cur.l = l;
      cur.c = c;
    }
  }
  return byDay;
}

/** 读 .day */
function readDay(file) {
  const div = dayPriceDivisorOfFile(file);
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RB);
  const out = new Map();
  for (let i = 0; i < n; i += 1) {
    const off = i * RB;
    const date = buf.readUInt32LE(off);
    if (date < 19900101 || date > 21001231) continue;
    out.set(date, {
      o: buf.readUInt32LE(off + 4) / div,
      h: buf.readUInt32LE(off + 8) / div,
      l: buf.readUInt32LE(off + 12) / div,
      c: buf.readUInt32LE(off + 16) / div,
    });
  }
  return out;
}

// 抽样：从各市场各取一些
const samples = [];
for (const mk of ['sh', 'sz', 'bj']) {
  const dir = path.join(TDX, 'vipdoc', mk, 'fzline');
  const dday = path.join(TDX, 'vipdoc', mk, 'lday');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.lc5'));
  const step = Math.max(1, Math.floor(files.length / 40));
  for (let i = 0; i < files.length && samples.length < 120; i += step) {
    const f = files[i];
    const code = f.slice(2, 8);
    if (!/^\d{6}$/.test(code)) continue;
    const dayFile = path.join(dday, `${f.slice(0, 8)}.day`);
    if (!fs.existsSync(dayFile)) continue;
    samples.push({ market: mk, code, lc5: path.join(dir, f), day: dayFile });
  }
}

console.log(`抽样验证 ${samples.length} 只标的\n`);

let totalChecked = 0;
let okClose = 0; let okHigh = 0; let okLow = 0; let okOpen = 0;
const worst = [];

for (const s of samples) {
  let lc5, day;
  try {
    lc5 = aggLc5(s.lc5);
    day = readDay(s.day);
  } catch { continue; }

  let checked = 0; let nClose = 0; let nHigh = 0; let nLow = 0; let nOpen = 0;
  let maxDiff = 0;
  for (const [date, a] of lc5) {
    const d = day.get(date);
    if (!d) continue;
    checked += 1;
    const dClose = Math.abs(a.c - d.c);
    const dHigh = Math.abs(a.h - d.h);
    const dLow = Math.abs(a.l - d.l);
    const dOpen = Math.abs(a.o - d.o);
    if (dClose <= 0.011) nClose += 1;
    if (dHigh <= 0.021) nHigh += 1;
    if (dLow <= 0.021) nLow += 1;
    if (dOpen <= 0.011) nOpen += 1;
    maxDiff = Math.max(maxDiff, dClose, dHigh, dLow, dOpen);
  }
  if (checked === 0) continue;
  totalChecked += checked;
  okClose += nClose; okHigh += nHigh; okLow += nLow; okOpen += nOpen;
  const ratio = nClose / checked;
  if (ratio < 0.95) worst.push({ code: `${s.market}${s.code}`, checked, ratio: (ratio * 100).toFixed(1), maxDiff: maxDiff.toFixed(2) });
}

console.log('='.repeat(70));
console.log('5 分钟聚合 vs 日线 一致性验证');
console.log('='.repeat(70));
console.log(`对比交易日总数：${totalChecked.toLocaleString()}`);
console.log('');
console.log(`收盘价一致(±0.01)：${okClose.toLocaleString()}  ${((okClose / totalChecked) * 100).toFixed(2)}%`);
console.log(`最高价一致(±0.02)：${okHigh.toLocaleString()}  ${((okHigh / totalChecked) * 100).toFixed(2)}%`);
console.log(`最低价一致(±0.02)：${okLow.toLocaleString()}  ${((okLow / totalChecked) * 100).toFixed(2)}%`);
console.log(`开盘价一致(±0.01)：${okOpen.toLocaleString()}  ${((okOpen / totalChecked) * 100).toFixed(2)}%`);
console.log('');
if (worst.length > 0) {
  console.log('一致率偏低（<95%）的标的：');
  for (const w of worst.slice(0, 10)) {
    console.log(`  ${w.code}  对比 ${w.checked} 天  收盘一致率 ${w.ratio}%  最大偏差 ${w.maxDiff}`);
  }
} else {
  console.log('✔ 所有抽样标的一致率均 >= 95%');
}
