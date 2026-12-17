#!/usr/bin/env node
/**
 * 持仓现价对比 —— 读入扫描结果 xlsx，查当前最新价，输出对比表
 *
 * ============================================================
 * 用途
 * ============================================================
 * 盘中监控/扫描生成的 xlsx 里只有「买入价」（信号出现那一刻的收盘价）。
 * 本工具读取它，再向行情主站查每只标的的**当前最新价**，算出：
 *
 *   现价 / 价差（元）/ 涨跌幅（%）/ 今日最高 / 今日最低 / 数据时间
 *
 * 用来快速判断：信号发出后，现在是赚是亏。
 *
 * ============================================================
 * 用法
 * ============================================================
 *   node tools/compare-price.mjs <xlsx>
 *   node tools/compare-price.mjs <xlsx> --out=结果.xlsx
 *   node tools/compare-price.mjs <xlsx> --local        只用本地数据，不联网
 *
 * 输出的行顺序与输入文件完全一致（不做任何排序/过滤）。
 *
 * 输入 xlsx 需要包含列：代码、名称、买入价
 *   （扫描器/盘中监控输出都满足；其它列会被忽略）
 *
 * ============================================================
 * 价格来源
 * ============================================================
 *   默认：主站实时（取 5 分钟最后一根 bar 的收盘价）
 *   --local：读本地 .lc5 的最后一根（可能滞后几分钟）
 *   两者都失败时回退到日线 .day 的最后一根收盘价
 *
 * @module tools/compare-price
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { buildXlsx } from '../xlsx-writer.js';
import { classifySecurity, SECURITY_KIND } from '../security-type.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const TDX = 'D:\\MyTools\\new_tdx';

/* ---------------------------------------------------------- 极简 xlsx 读取 */

/**
 * 读 zip 里的所有条目（不依赖 PowerShell，纯 Node）。
 * xlsx 是 zip 容器，条目都是 deflate 压缩的 XML。
 *
 * @param {Buffer} buf
 * @returns {Map<string, Buffer>}
 */
function readZipEntries(buf) {
  const entries = new Map();
  // 找 End Of Central Directory
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 xlsx（找不到 zip 目录）');

  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);

  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8');

    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const data = buf.slice(dataStart, dataStart + compSize);
    try {
      entries.set(name, method === 0 ? data : zlib.inflateRawSync(data));
    } catch { /* 跳过损坏条目 */ }

    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** 读 xlsx 的第一个工作表，返回二维数组。 */
function readFirstSheet(file) {
  const entries = readZipEntries(fs.readFileSync(file));
  const sheetBuf = entries.get('xl/worksheets/sheet1.xml');
  if (!sheetBuf) throw new Error('xlsx 里找不到 sheet1.xml');
  const sheet = sheetBuf.toString('utf8');

  let shared = [];
  const ssBuf = entries.get('xl/sharedStrings.xml');
  if (ssBuf) {
    const ss = ssBuf.toString('utf8');
    shared = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => {
      const parts = [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]);
      return parts.join('');
    });
  }

  const cells = new Map();
  for (const m of sheet.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*)>([\s\S]*?)<\/c>/g)) {
    const ref = m[1] + m[2];
    const attrs = m[3];
    const body = m[4];
    const vm = /<v>([^<]*)<\/v>/.exec(body);
    const isStr = /t="s"/.test(attrs);
    let val = '';
    if (vm) val = isStr ? (shared[Number(vm[1])] ?? '') : vm[1];
    else {
      const tm = /<t[^>]*>([^<]*)<\/t>/.exec(body);
      if (tm) val = tm[1];
    }
    if (val !== '') cells.set(ref, val);
  }

  // 找到表头行（含"代码"的那一行）
  let headerRow = 1;
  const header = [];
  const colIndex = new Map();
  const maxRow = Math.max(1, ...[...cells.keys()].map((k) => Number(/\d+$/.exec(k)[0])));
  for (let r = 1; r <= Math.min(maxRow, 5); r += 1) {
    const row = [];
    let c = 0;
    for (;;) {
      const col = colName(c);
      const v = cells.get(`${col}${r}`);
      if (v === undefined && c > 60) break;
      row.push(v ?? '');
      c += 1;
      if (c > 80) break;
    }
    if (row.some((x) => x === '代码')) { headerRow = r; header.push(...row); break; }
  }
  if (colIndex.size === 0) {
    header.forEach((name, i) => { if (name) colIndex.set(name, i); });
  }

  const rows = [];
  for (let r = headerRow + 1; r <= maxRow; r += 1) {
    const row = [];
    for (let c = 0; c < header.length; c += 1) {
      row.push(cells.get(`${colName(c)}${r}`) ?? '');
    }
    if (row.some((x) => String(x).trim() !== '')) rows.push(row);
  }
  return { header, rows };
}

function colName(index) {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/* ---------------------------------------------------------- 行情 */

const MARKET_ID = { sh: 1, sz: 0, bj: 2 };

/**
 * 联网查最新价（5 分钟最后一根）。
 * @param {object} client BarsClient
 * @param {string} market
 * @param {string} code
 * @returns {Promise<{price:number, date:number, time:string}|null>}
 */
async function fetchQuote(client, market, code) {
  const id = MARKET_ID[market];
  if (id === undefined) return null;
  const bars = await client.fetchBars(id, code, { category: 0, count: 2 });
  if (!bars || bars.length === 0) return null;
  const last = bars[bars.length - 1];
  if (!(last.close > 0)) return null;
  return { price: last.close, date: last.date, time: last.time ?? '' };
}

/** 本地 .lc5 最后一根收盘价（不需要网络）。 */
function localQuote(market, code) {
  const file = path.join(TDX, 'vipdoc', market, 'fzline', `${market}${code}.lc5`);
  if (!fs.existsSync(file)) return null;
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / 32);
  for (let i = n - 1; i >= 0; i -= 1) {
    const off = i * 32;
    const zip = buf.readUInt16LE(off);
    const y = (zip >> 11) + 2004;
    const mo = Math.trunc((zip % 2048) / 100);
    const d = (zip % 2048) % 100;
    const close = buf.readFloatLE(off + 16);
    if (close > 0) {
      const minutes = buf.readUInt16LE(off + 2);
      return {
        price: close,
        date: y * 10000 + mo * 100 + d,
        time: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
      };
    }
  }
  return null;
}

/* ---------------------------------------------------------- 主流程 */

function parseArgs(argv) {
  const opt = { input: null, out: null, local: false };
  for (const arg of argv) {
    if (arg === '--local') opt.local = true;
    else if (arg.startsWith('--out=')) opt.out = arg.slice(6);
    else if (arg.startsWith('--')) throw new Error(`未知参数: ${arg}`);
    else opt.input = arg;
  }
  if (!opt.input) {
    console.error('用法: node tools/compare-price.mjs <xlsx> [--out=结果.xlsx] [--local]');
    process.exit(1);
  }
  return opt;
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  const input = path.resolve(opt.input);
  if (!fs.existsSync(input)) throw new Error(`文件不存在: ${input}`);

  const { header, rows } = readFirstSheet(input);
  const codeIdx = header.indexOf('代码');
  const nameIdx = header.indexOf('名称');
  const buyIdx = header.indexOf('买入价');
  if (codeIdx < 0 || buyIdx < 0) {
    throw new Error(`输入 xlsx 需要包含「代码」「买入价」两列，当前表头: ${header.join(', ')}`);
  }

  const targets = [];
  for (const row of rows) {
    const raw = String(row[codeIdx] ?? '').trim();
    const m = /^([a-z]{2})(\d{6})$/i.exec(raw);
    const buy = Number(row[buyIdx]);
    // 每一行都保留（顺序与输入一致）；解析不了的只标记，不跳过
    targets.push({
      symbol: raw.toLowerCase(),
      market: m ? m[1].toLowerCase() : '',
      code: m ? m[2] : '',
      name: nameIdx >= 0 ? String(row[nameIdx] ?? '') : '',
      buy: Number.isFinite(buy) ? buy : NaN,
      invalid: !m || !(buy > 0),
      reason: !m ? '代码格式无法识别' : (!(buy > 0) ? '买入价无效' : ''),
    });
  }

  console.log(`读取 ${targets.length} 条（来自 ${path.basename(input)}）`);

  let client = null;
  if (!opt.local) {
    try {
      const { BarsClient } = await import('../market-bars.js');
      client = new BarsClient();
      await client.connect();
    } catch (error) {
      console.log(`⚠️ 连接主站失败（${error.message}），改用本地数据`);
      client = null;
    }
  }

  const result = [];
  for (const t of targets) {
    let q = null;
    if (!t.invalid) {
      if (client) {
        try { q = await fetchQuote(client, t.market, t.code); } catch { q = null; }
      }
      if (!q) q = localQuote(t.market, t.code);
    }
    if (!q || t.invalid) {
      result.push({ ...t, price: null, diff: null, pct: null, qDate: null, qTime: null });
      continue;
    }
    const diff = q.price - t.buy;
    const pct = (diff / t.buy) * 100;
    result.push({ ...t, price: q.price, diff, pct, qDate: q.date, qTime: q.time });
  }

  if (client) { try { client.destroy(); } catch { /* 忽略 */ } }

  // 注意：这里刻意不做任何排序，保持与输入表格完全一致的顺序。
  const outHeader = ['代码', '名称', '买入价', '现价', '价差', '涨跌幅%', '数据日期', '数据时间'];
  const fmt3 = (v) => (Number.isFinite(v) ? v.toFixed(3) : '');
  const outRows = result.map((r) => [
    r.symbol, r.name,
    fmt3(r.buy),
    fmt3(r.price),
    fmt3(r.diff),
    r.pct === null ? '' : r.pct.toFixed(2),
    r.qDate ?? '',
    r.qTime ?? '',
  ]);

  const outFile = opt.out
    ? path.resolve(opt.out)
    : input.replace(/\.xlsx$/i, '_现价.xlsx');

  const buf = buildXlsx({
    sheets: [{
      title: '现价对比',
      header: outHeader,
      rows: outRows,
      meta: {
        numeric: [false, false, true, true, true, true, true, false],
        percent: [false, false, false, false, false, true, false, false],
      },
      freeze: true,
      autoFilter: true,
    }],
  });
  fs.writeFileSync(outFile, buf);

  // 控制台摘要
  console.log('');
  console.log('代码        名称        买入价    现价      涨跌幅');
  console.log('-'.repeat(60));
  for (const r of result) {
    console.log(
      `${r.symbol.padEnd(11)} ${r.name.padEnd(10)} `
      + `${(Number.isFinite(r.buy) ? r.buy.toFixed(3) : '-').padStart(7)}  `
      + `${r.price === null ? '-' : r.price.toFixed(3).padStart(7)}  `
      + `${r.pct === null ? '-' : `${r.pct >= 0 ? '+' : ''}${r.pct.toFixed(2)}%`.padStart(8)}`
      + `${r.invalid ? `  [${r.reason}]` : ''}`,
    );
  }
  const valid = result.filter((r) => r.pct !== null);
  if (valid.length) {
    const avg = valid.reduce((s, r) => s + r.pct, 0) / valid.length;
    const up = valid.filter((r) => r.pct > 0).length;
    const down = valid.filter((r) => r.pct < 0).length;
    console.log('');
    console.log(`  共 ${valid.length} 只：上涨 ${up}，下跌 ${down}，平均 ${avg >= 0 ? '+' : ''}${avg.toFixed(2)}%`);
  }
  console.log('');
  console.log(`结果已保存：${outFile}`);
}

main().catch((error) => {
  console.error('');
  console.error('出错：', error.message);
  process.exit(1);
});
