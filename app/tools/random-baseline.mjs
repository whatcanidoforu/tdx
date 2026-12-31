import fs from 'node:fs';
import path from 'node:path';
import { readDayFile } from '../lc5-reader.js';

const base = 'D:/MyTools/new_tdx/vipdoc';
const re = /^(sh(60|68)\d{4}|sz(00|30)\d{4}|bj\d{6})$/;
const codes = [];
for (const m of ['sh', 'sz', 'bj']) {
  const d = path.join(base, m, 'lday');
  for (const f of fs.readdirSync(d)) {
    if (!f.endsWith('.day')) continue;
    const c = f.slice(0, -4);
    if (re.test(c)) codes.push({ m, c });
  }
}
const acc = {
  n: 0,
  openSum: 0, openWin: 0,
  close1Sum: 0, close1Win: 0,
  close3Sum: 0, close3Win: 0,
  close5Sum: 0, close5Win: 0,
  close10Sum: 0, close10Win: 0,
  hi1: 0, hi1w: 0, hi1_5: 0,
  hi5: 0, hi5w: 0, hi5_5: 0,
  hi10: 0, hi10w: 0, hi10_5: 0,
};
let used = 0;
for (const { m, c } of codes) {
  let bars;
  try { bars = readDayFile(path.join(base, m, 'lday', `${c}.day`)); } catch { continue; }
  if (!bars.length) continue;
  used += 1;
  for (let t = 0; t < bars.length - 1; t += 1) {
    if (bars[t].date < '20240101') continue;
    const b = bars[t];
    const nx = bars[t + 1];
    acc.n += 1;
    const o = ((nx.open - b.close) / b.close) * 100;
    const c1 = ((nx.close - b.close) / b.close) * 100;
    const h1 = ((nx.high - b.close) / b.close) * 100;
    acc.openSum += o; if (o > 0) acc.openWin += 1;
    acc.close1Sum += c1; if (c1 > 0) acc.close1Win += 1;
    acc.hi1 += 1; if (h1 > 0) acc.hi1w += 1; if (h1 >= 5) acc.hi1_5 += 1;
    if (t + 3 < bars.length) {
      const c3 = ((bars[t + 3].close - b.close) / b.close) * 100;
      acc.close3Sum += c3; if (c3 > 0) acc.close3Win += 1;
    }
    if (t + 5 < bars.length) {
      const c5 = ((bars[t + 5].close - b.close) / b.close) * 100;
      acc.close5Sum += c5; if (c5 > 0) acc.close5Win += 1;
      let h5 = -Infinity;
      for (let k = t + 1; k <= t + 5; k += 1) h5 = Math.max(h5, bars[k].high);
      const r5 = ((h5 - b.close) / b.close) * 100;
      acc.hi5 += 1; if (r5 > 0) acc.hi5w += 1; if (r5 >= 5) acc.hi5_5 += 1;
    }
    if (t + 10 < bars.length) {
      const c10 = ((bars[t + 10].close - b.close) / b.close) * 100;
      acc.close10Sum += c10; if (c10 > 0) acc.close10Win += 1;
      let h10 = -Infinity;
      for (let k = t + 1; k <= t + 10; k += 1) h10 = Math.max(h10, bars[k].high);
      const r10 = ((h10 - b.close) / b.close) * 100;
      acc.hi10 += 1; if (r10 > 0) acc.hi10w += 1; if (r10 >= 5) acc.hi10_5 += 1;
    }
  }
}
const p = (a, b) => ((a / b) * 100).toFixed(1);
const m = (a, b) => (a / b).toFixed(2);
console.log(`股票 ${used} 只，交易日样本 ${acc.n.toLocaleString()}`);
console.log(`T+1开盘卖: ${m(acc.openSum, acc.n)}%  win ${p(acc.openWin, acc.n)}%`);
console.log(`T+1收盘卖: ${m(acc.close1Sum, acc.n)}%  win ${p(acc.close1Win, acc.n)}%`);
console.log(`T+3收盘卖: ${m(acc.close3Sum, acc.n)}%  win ${p(acc.close3Win, acc.n)}%`);
console.log(`T+5收盘卖: ${m(acc.close5Sum, acc.n)}%  win ${p(acc.close5Win, acc.n)}%`);
console.log(`T+10收盘卖: ${m(acc.close10Sum, acc.n)}%  win ${p(acc.close10Win, acc.n)}%`);
console.log(`T+1最高>0: ${p(acc.hi1w, acc.hi1)}%   ≥5%: ${p(acc.hi1_5, acc.hi1)}%`);
console.log(`T+5最高>0: ${p(acc.hi5w, acc.hi5)}%   ≥5%: ${p(acc.hi5_5, acc.hi5)}%`);
console.log(`T+10最高>0: ${p(acc.hi10w, acc.hi10)}%  ≥5%: ${p(acc.hi10_5, acc.hi10)}%`);
