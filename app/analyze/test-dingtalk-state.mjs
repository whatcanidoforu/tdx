/** 测试钉钉消息渲染（含多周期状态和实证结果） */
import fs from 'node:fs';
import path from 'node:path';
import { renderMarkdown, renderNamesOnly } from '../push/dingtalk.js';

// 从扫描器的 CSV 重建 hit 对象
const dir = process.argv[2] ?? '_ding';
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const lines = fs.readFileSync(`${dir}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);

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
const num = (c, name) => {
  const v = c[idx(name)];
  const x = Number(v);
  return v === '' || !Number.isFinite(x) ? null : x;
};

const hits = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const raw = (c[idx('代码')] ?? '').trim();
  const mm = /^([a-z]{2})(\d{6})$/.exec(raw);
  if (!mm) continue;
  hits.push({
    market: mm[1], code: mm[2],
    name: c[idx('名称')],
    buyDatetime: c[idx('买入时间')],
    priceDropPct: num(c, '价格跌幅%'),
    upDays: num(c, '连涨天数'),
    perf: {
      buyPrice: num(c, '买入价'),
      signalFromOpen: num(c, '信号距开盘%'),
    },
    dailyCompare: {
      hj10Delta: num(c, '日线HJ10_T减T1'),
      macdDelta: num(c, '日线MACD_T减T1'),
    },
    multiState: {
      hj10: {
        '30': c[idx('30分HJ10态')] || null,
        '60': c[idx('60分HJ10态')] || null,
        '120': c[idx('120分HJ10态')] || null,
        Day: c[idx('日线HJ10态')] || null,
      },
      macd: {
        '30': c[idx('30分MACD态')] || null,
        '60': c[idx('60分MACD态')] || null,
        '120': c[idx('120分MACD态')] || null,
        Day: c[idx('日线MACD态')] || null,
      },
    },
    chain: [{}, {}],
    dailyHj10: num(c, '日线HJ10_T'),
  });
}

console.log(`重建 ${hits.length} 条 hit 对象\n`);

// 挑选代表性的几条：日线双降 / 日线升减 / 其他
const pick = (fn) => hits.find(fn);
const selected = [
  pick((h) => h.multiState.hj10.Day === '下降减速' && h.multiState.macd.Day === '下降减速' && h.multiState.macd['30'] === '下降减速'),
  pick((h) => h.multiState.hj10.Day === '下降减速' && h.multiState.macd.Day === '下降减速' && h.multiState.hj10['60'] === '下降减速'),
  pick((h) => h.multiState.hj10.Day === '下降减速' && h.multiState.macd.Day === '下降减速'),
  pick((h) => h.multiState.macd.Day === '上升减速' || h.multiState.hj10.Day === '上升减速'),
  hits[0],
].filter(Boolean);

const meta = { date: '2026-11-27', time: '14:45', total: selected.length };

console.log('='.repeat(100));
console.log('【钉钉群消息 markdown】');
console.log('='.repeat(100));
console.log(renderMarkdown(selected, meta));
console.log('');
console.log('='.repeat(100));
console.log('【名称消息】');
console.log('='.repeat(100));
const nn = renderNamesOnly(selected, meta);
console.log(`标题：${nn.title}`);
console.log(nn.text);
