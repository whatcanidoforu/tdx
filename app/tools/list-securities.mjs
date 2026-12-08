/**
 * 生成品种清单：可转债 / T+0 ETF / 主要指数
 *
 * 输出 CSV（UTF-8 BOM，Excel 直接打开）：
 *   lists/可转债清单.csv
 *   lists/T0_ETF清单.csv
 *   lists/主要指数清单.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadNameMapFromLocal } from '../name-service.js';

const TDX = 'D:/MyTools/new_tdx';
const OUT = path.resolve('lists');
const RB = 32;

fs.mkdirSync(OUT, { recursive: true });

function decodeDate(zip) {
  const y = (zip >> 11) + 2004;
  const m = Math.trunc((zip % 2048) / 100);
  const d = (zip % 2048) % 100;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return y * 10000 + m * 100 + d;
}

/** 5 分钟数据覆盖范围 */
function coverage5(market, code) {
  const f = path.join(TDX, 'vipdoc', market, 'fzline', `${market}${code}.lc5`);
  if (!fs.existsSync(f)) return null;
  let buf;
  try { buf = fs.readFileSync(f); } catch { return null; }
  const n = Math.floor(buf.length / RB);
  if (n < 10) return null;
  let first = null;
  let last = null;
  for (let i = 0; i < n; i += 1) {
    const d = decodeDate(buf.readUInt16LE(i * RB));
    if (d === null) continue;
    if (first === null) first = d;
    last = d;
  }
  const days = new Set();
  for (let i = 0; i < n; i += 1) {
    const d = decodeDate(buf.readUInt16LE(i * RB));
    if (d !== null) days.add(d);
  }
  return { first, last, days: days.size, bars: n };
}

function listFiles(market, re) {
  const dir = path.join(TDX, 'vipdoc', market, 'fzline');
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names
    .filter((n) => n.endsWith('.lc5'))
    .map((n) => n.slice(2, 8))
    .filter((c) => /^\d{6}$/.test(c) && re.test(c));
}

const names = loadNameMapFromLocal(TDX, () => {});
console.log(`本地名称库 ${names.size} 条`);

/* ---------------- 可转债 ---------------- */
const BOND_RE = {
  sh: /^(110|111|113|118|132|120)/,
  sz: /^(123|127|128|125|126|12[0-9])/,
};
const bonds = [];
for (const mk of ['sh', 'sz']) {
  for (const code of listFiles(mk, BOND_RE[mk])) {
    const cov = coverage5(mk, code);
    if (!cov) continue;
    bonds.push({
      symbol: `${mk}${code}`, code, market: mk,
      name: names.get(`${mk}${code}`) ?? '',
      ...cov,
    });
  }
}
console.log(`可转债 ${bonds.length} 只`);

/* ---------------- ETF（区分 T+0 / T+1） ---------------- */
const ETF_RE = {
  sh: /^(51[0-8]|52[0-2]|56[0-3]|588)/,
  sz: /^159/,
};

/**
 * 按名称判断 ETF 是否 T+0。
 *
 * A 股 ETF 的 T+0 规则（交易所规定）：
 *   · 跨境 ETF（投港股/美股/日股等）      → T+0
 *   · 债券 ETF                          → T+0
 *   · 黄金 / 商品期货 ETF                → T+0
 *   · 货币 ETF                          → T+0
 *   · 投资 A 股的股票 ETF                → T+1
 */
function t0Category(name) {
  if (!name) return null;
  if (/(港|恒生|港股|H股|纳指|纳斯达克|标普|道琼|日经|东证|德国|法国|美国|海外|全球|中概|东南亚|越南|沙特|印度|亚太|欧洲)/.test(name)) {
    return '跨境ETF';
  }
  if (/(国债|政金债|公司债|可转债|转债|短融|信用债|城投|债ETF|债券)/.test(name)) return '债券ETF';
  if (/(黄金|白银|豆粕|能化|有色|原油|能源化工|商品|铜期货|铝期货)/.test(name)) return '商品ETF';
  if (/(货币|现金|添益|保证金)/.test(name)) return '货币ETF';
  return null;
}

const etfs = [];
for (const mk of ['sh', 'sz']) {
  for (const code of listFiles(mk, ETF_RE[mk])) {
    const sym = `${mk}${code}`;
    const name = names.get(sym) ?? '';
    const cov = coverage5(mk, code);
    if (!cov) continue;
    const cat = t0Category(name);
    etfs.push({
      symbol: sym, code, market: mk, name,
      t0: cat !== null, category: cat ?? '股票ETF(T+1)',
      ...cov,
    });
  }
}
const t0List = etfs.filter((e) => e.t0);
console.log(`ETF ${etfs.length} 只，其中 T+0 ${t0List.length} 只`);

/* ---------------- 主要指数 ---------------- */
const IDX_RE = { sh: /^000/, sz: /^399/, bj: /^899/ };
const MAJOR = new Set([
  'sh000001', // 上证指数
  'sh000016', // 上证50
  'sh000300', // 沪深300
  'sh000905', // 中证500
  'sh000852', // 中证1000
  'sh000688', // 科创50
  'sh000510', // 中证A500
  'sh000009', // 上证380
  'sh000010', // 上证180
  'sz399001', // 深证成指
  'sz399006', // 创业板指
  'sz399005', // 中小100
  'sz399300', // 沪深300(深)
  'sz399905', // 中证500(深)
  'sz399852', // 中证1000(深)
  'sz399673', // 创业板50
  'bj899050', // 北证50
  'bj899601', // 北证专精特新
]);
const indices = [];
for (const mk of ['sh', 'sz', 'bj']) {
  for (const code of listFiles(mk, IDX_RE[mk])) {
    const sym = `${mk}${code}`;
    const cov = coverage5(mk, code);
    if (!cov) continue;
    indices.push({
      symbol: sym, code, market: mk,
      name: names.get(sym) ?? '',
      major: MAJOR.has(sym),
      ...cov,
    });
  }
}
console.log(`指数 ${indices.length} 个，其中「主要指数」${indices.filter((x) => x.major).length} 个`);

/* ---------------- 写 CSV ---------------- */
function writeCsv(file, header, rows) {
  const body = [header.join(',')].concat(rows.map((r) => r.join(','))).join('\r\n');
  fs.writeFileSync(file, `\uFEFF${body}\r\n`, 'utf8');
  console.log(`  写出 ${file}（${rows.length} 行）`);
}

const fmtCov = (c) => `${c.first}~${c.last}`;
const majorSort = { sh: 0, sz: 1, bj: 2 };

// 可转债
bonds.sort((a, b) => (b.days - a.days) || a.symbol.localeCompare(b.symbol));
writeCsv(
  path.join(OUT, '可转债清单.csv'),
  ['代码', '名称', '市场', '5分钟起始', '5分钟结束', '交易日数', '5分钟根数'],
  bonds.map((b) => [`${b.market}${b.code}`, b.name || '(名称未收录)', b.market, b.first, b.last, b.days, b.bars]),
);

// T+0 ETF
t0List.sort((a, b) => {
  const c = a.category.localeCompare(b.category);
  return c !== 0 ? c : (b.days - a.days);
});
writeCsv(
  path.join(OUT, 'T0_ETF清单.csv'),
  ['代码', '名称', '市场', 'T+0类别', '5分钟起始', '5分钟结束', '交易日数'],
  t0List.map((e) => [`${e.market}${e.code}`, e.name || '(名称未收录)', e.market, e.category, e.first, e.last, e.days]),
);

// 主要指数
indices.sort((a, b) => (Number(b.major) - Number(a.major))
  || (majorSort[a.market] - majorSort[b.market])
  || (b.days - a.days));
writeCsv(
  path.join(OUT, '主要指数清单.csv'),
  ['代码', '名称', '市场', '是否主要指数', '5分钟起始', '5分钟结束', '交易日数'],
  indices.map((x) => [`${x.market}${x.code}`, x.name || '(名称未收录)', x.market, x.major ? '是' : '', x.first, x.last, x.days]),
);

/* ---------------- 控制台摘要 ---------------- */
console.log('');
console.log('='.repeat(70));
console.log('T+0 ETF 分类统计');
console.log('='.repeat(70));
const byCat = {};
for (const e of t0List) byCat[e.category] = (byCat[e.category] ?? 0) + 1;
for (const [k, v] of Object.entries(byCat).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(4)} 只`);
}
console.log('');
console.log('主要指数：');
for (const x of indices.filter((i2) => i2.major)) {
  console.log(`  ${x.symbol}  ${(x.name || '(无名称)').padEnd(12)} ${fmtCov(x)}  ${x.days} 天`);
}
console.log('');
console.log(`可转债覆盖：${bonds.filter((b) => b.days >= 200).length} 只有半年以上 5 分钟数据，`
  + `${bonds.filter((b) => b.days < 200).length} 只不足半年`);
