#!/usr/bin/env node
/**
 * 日线模式 · 买点后 T+1 ~ T+10 收益评估
 *
 * ============================================================
 * 用途
 * ============================================================
 * 扫描器只算了 T+1/T+2（backtest.js）。本工具基于扫描结果 CSV，
 * 回到本地 .day 日线文件，补算买点之后 T+1 ~ T+10 的：
 *
 *   开盘卖收益% = (T+N 开盘价 − 买入价) / 买入价 × 100
 *   最高收益%   = (T+N 最高价 − 买入价) / 买入价 × 100
 *   区间最高%   = T+1 ~ T+N 期间的最高价相对买入价（累计最高）
 *
 * 并按「跌幅评级」分组统计（重点看 S 级）。
 *
 * ============================================================
 * 用法
 * ============================================================
 *   node tools/daily-horizon.mjs <扫描结果.csv>
 *   node tools/daily-horizon.mjs <扫描结果.csv> --horizon=10 --out=result.xlsx
 *   node tools/daily-horizon.mjs --dir=hj-pivot-scan --contains=p日线
 *
 * 默认从 hj-pivot-scan 目录里找最新的「p日线」扫描 CSV。
 *
 * 口径：
 *   · 买入价 = 扫描结果里的「买入价」（信号日收盘价）
 *   · T+N = 信号日之后的第 N 个交易日
 *   · 收益为 null 表示 T+N 还没有数据（信号太靠近数据末端）
 *
 * @module tools/daily-horizon
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDayFile } from '../lc5-reader.js';
import { buildXlsx } from '../xlsx-writer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const TDX = 'D:\\MyTools\\new_tdx';

/* ---------------------------------------------------------- 工具 */

const pad = (v, n) => String(v).padStart(n);
const padR = (v, n) => String(v).padStart(n);
const num = (v, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '' : Number(v).toFixed(d));

/** 解析 CSV 一行（支持引号）。 */
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i += 1; } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** 读取扫描结果 CSV → 对象数组。 */
function readResultCsv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) return { header: [], rows: [] };
  const header = parseCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    const row = {};
    header.forEach((name, j) => { row[name] = cells[j] ?? ''; });
    rows.push(row);
  }
  return { header, rows };
}

function parseArgs(argv) {
  const opt = {
    input: null,
    dir: null,
    contains: null,
    out: null,
    horizon: 10,
    top: 0,
  };
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') {
      console.log('用法: node tools/daily-horizon.mjs [扫描结果.csv] [--horizon=10] [--out=结果.xlsx]');
      console.log('      node tools/daily-horizon.mjs --dir=hj-pivot-scan --contains=p日线');
      console.log('说明: 不给文件时自动取 hj-pivot-scan 里最新的「p日线」扫描 CSV');
      process.exit(0);
    } else if (arg.startsWith('--dir=')) opt.dir = arg.slice(6);
    else if (arg.startsWith('--contains=')) opt.contains = arg.slice(11);
    else if (arg.startsWith('--out=')) opt.out = arg.slice(6);
    else if (arg.startsWith('--horizon=')) opt.horizon = Number(arg.slice(10));
    else if (arg.startsWith('--')) throw new Error(`未知参数: ${arg}`);
    else opt.input = arg;
  }
  if (!Number.isFinite(opt.horizon) || opt.horizon < 1 || opt.horizon > 60) {
    throw new Error('--horizon 需在 1~60 之间');
  }
  return opt;
}

/* ---------------------------------------------------------- 统计 */

function mean(arr) {
  if (arr.length === 0) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function median(arr) {
  if (arr.length === 0) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function pctAtLeast(arr, threshold) {
  if (arr.length === 0) return null;
  return (arr.filter((v) => v >= threshold).length / arr.length) * 100;
}

/** 汇总某组信号在 horizon 个周期上的表现。 */
function summarizeGroup(items, horizon) {
  const out = [];
  for (let n = 1; n <= horizon; n += 1) {
    const openVals = [];
    const highVals = [];
    const cumHighVals = [];
    for (const it of items) {
      // open/high/cumHigh 数组下标：0 = T+1，所以 T+N 用下标 n-1
      if (it.open[n - 1] !== null && it.open[n - 1] !== undefined) openVals.push(it.open[n - 1]);
      if (it.high[n - 1] !== null && it.high[n - 1] !== undefined) highVals.push(it.high[n - 1]);
      if (it.cumHigh[n - 1] !== null && it.cumHigh[n - 1] !== undefined) cumHighVals.push(it.cumHigh[n - 1]);
    }
    out.push({
      n,
      count: openVals.length,
      openMean: mean(openVals),
      openMedian: median(openVals),
      openWin: openVals.length ? (openVals.filter((v) => v > 0).length / openVals.length) * 100 : null,
      openUp3: pctAtLeast(openVals, 3),
      highMean: mean(highVals),
      highMedian: median(highVals),
      highWin: highVals.length ? (highVals.filter((v) => v > 0).length / highVals.length) * 100 : null,
      highUp5: pctAtLeast(highVals, 5),
      cumMean: mean(cumHighVals),
      cumUp5: pctAtLeast(cumHighVals, 5),
    });
  }
  return out;
}

/* ---------------------------------------------------------- 主流程 */

function pickLatestCsv(dir, contains) {
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.csv') && !n.includes('统计'));
  const filtered = contains ? names.filter((n) => n.includes(contains)) : names;
  if (filtered.length === 0) return null;
  const withTime = filtered.map((n) => {
    const full = path.join(dir, n);
    return { full, mtime: fs.statSync(full).mtimeMs };
  }).sort((a, b) => b.mtime - a.mtime);
  return withTime[0].full;
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  let input = opt.input;
  if (!input) {
    const dir = opt.dir ? path.resolve(opt.dir) : path.join(APP_DIR, 'hj-pivot-scan');
    input = pickLatestCsv(dir, opt.contains);
    if (!input) throw new Error(`在 ${dir} 里找不到匹配的扫描 CSV`);
  }
  input = path.resolve(input);
  if (!fs.existsSync(input)) throw new Error(`文件不存在: ${input}`);

  const { rows } = readResultCsv(input);
  if (rows.length === 0) throw new Error('CSV 没有数据行');

  // 缓存：每只标的的日线
  const dayCache = new Map();
  function dayBars(market, code) {
    const key = `${market}${code}`;
    if (dayCache.has(key)) return dayCache.get(key);
    const file = path.join(TDX, 'vipdoc', market, 'lday', `${market}${code}.day`);
    let bars = [];
    try { bars = readDayFile(file); } catch { bars = []; }
    const map = new Map();
    for (const b of bars) map.set(b.date, b);
    dayCache.set(key, { bars, map, dates: bars.map((b) => b.date) });
    return dayCache.get(key);
  }

  const signals = [];
  let noData = 0;
  let badDate = 0;

  for (const row of rows) {
    const rawCode = String(row['代码'] ?? '').trim().toLowerCase();
    const m = /^([a-z]{2})(\d{6})$/.exec(rawCode);
    if (!m) { badDate += 1; continue; }
    const market = m[1];
    const code = m[2];
    const buyPrice = Number(row['买入价']);
    const buyTime = String(row['买入时间'] ?? '').trim();
    const datePart = buyTime.split(' ')[0].replace(/-/g, '');
    if (!(buyPrice > 0) || datePart.length !== 8) { badDate += 1; continue; }

    const { dates, map } = dayBars(market, code);
    if (dates.length === 0) { noData += 1; continue; }
    // readDayFile 里的 date 是字符串（'20261127'），这里统一用字符串比较
    const buyIdx = dates.indexOf(datePart);
    if (buyIdx < 0) { noData += 1; continue; }

    const open = [];
    const high = [];
    const cumHigh = [];
    let runningMax = 0;
    for (let n = 1; n <= opt.horizon; n += 1) {
      const bar = dates[buyIdx + n] !== undefined ? map.get(dates[buyIdx + n]) : null;
      if (!bar) { open.push(null); high.push(null); cumHigh.push(null); continue; }
      open.push(Number((((bar.open - buyPrice) / buyPrice) * 100).toFixed(2)));
      high.push(Number((((bar.high - buyPrice) / buyPrice) * 100).toFixed(2)));
      runningMax = Math.max(runningMax, bar.high);
      cumHigh.push(Number((((runningMax - buyPrice) / buyPrice) * 100).toFixed(2)));
    }

    signals.push({
      code: rawCode,
      name: String(row['名称'] ?? ''),
      kind: String(row['类型'] ?? ''),
      grade: String(row['跌幅评级'] ?? ''),
      upDays: row['连涨天数'] ?? '',
      buyTime,
      buyPrice,
      dropPct: row['价格跌幅%'] ?? '',
      open,
      high,
      cumHigh,
      _row: row,
    });
  }

  // 与扫描器已有的 T+1/T+2 列做一致性校验
  let checkTotal = 0;
  let checkDiff = 0;
  for (const s of signals) {
    const row = s._row;
    for (const [n, colOpen, colHigh] of [[1, 'T+1开盘卖%', 'T+1最高收益%'], [2, 'T+2开盘卖%', 'T+2最高收益%']]) {
      const expOpen = row[colOpen];
      const expHigh = row[colHigh];
      if (expOpen === undefined || expOpen === '' || s.open[n - 1] === null) continue;
      checkTotal += 1;
      const diffOpen = Math.abs(Number(expOpen) - s.open[n - 1]);
      const diffHigh = expHigh === '' || expHigh === undefined ? 0 : Math.abs(Number(expHigh) - s.high[n - 1]);
      if (diffOpen > 0.01 || diffHigh > 0.01) {
        checkDiff += 1;
        if (checkDiff <= 3) {
          console.log(`  ⚠️ 不一致 ${s.code} ${s.buyTime} T+${n}: 文件T+${n}开盘卖=${expOpen} 计算=${s.open[n - 1]}`);
        }
      }
    }
  }

  // 分组：全部 / S级 / A级 / B级
  const groups = [
    { key: 'all', label: '全部信号', items: signals },
    { key: 'S', label: '跌幅评级 S', items: signals.filter((s) => s.grade === 'S') },
    { key: 'A', label: '跌幅评级 A', items: signals.filter((s) => s.grade === 'A') },
    { key: 'B', label: '跌幅评级 B', items: signals.filter((s) => s.grade === 'B') },
  ];

  console.log('');
  console.log('══════════════════════════════════════════════════════════════');
  console.log(`  日线买点 · T+1 ~ T+${opt.horizon} 收益评估`);
  console.log(`  输入: ${path.basename(input)}`);
  console.log(`  信号: ${signals.length} 条` + (badDate ? `（跳过异常 ${badDate}）` : '') + (noData ? `（无日线 ${noData}）` : ''));
  console.log(`  校验 T+1/T+2 与扫描器列: ${checkTotal} 项，不一致 ${checkDiff} 项`);
  console.log('══════════════════════════════════════════════════════════════');

  for (const g of groups) {
    if (g.items.length === 0) continue;
    const stat = summarizeGroup(g.items, opt.horizon);
    console.log('');
    console.log(`── ${g.label}（${g.items.length} 条）──`);
    console.log('  T+N   样本  开盘卖均值  开盘卖中位  开盘胜率  开盘≥3%   最高均值   最高中位  最高胜率  最高≥5%   区间最高均值  区间≥5%');
    console.log('  ' + '-'.repeat(118));
    for (const s of stat) {
      console.log(
        `  T+${pad(s.n, -1)}  ${padR(s.count, 4)}  ${padR(s.openMean === null ? '-' : s.openMean.toFixed(2), 9)}`
        + `  ${padR(s.openMedian === null ? '-' : s.openMedian.toFixed(2), 10)}`
        + `  ${padR(s.openWin === null ? '-' : s.openWin.toFixed(1) + '%', 8)}`
        + `  ${padR(s.openUp3 === null ? '-' : s.openUp3.toFixed(0) + '%', 8)}`
        + `  ${padR(s.highMean === null ? '-' : s.highMean.toFixed(2), 8)}`
        + `  ${padR(s.highMedian === null ? '-' : s.highMedian.toFixed(2), 8)}`
        + `  ${padR(s.highWin === null ? '-' : s.highWin.toFixed(1) + '%', 8)}`
        + `  ${padR(s.highUp5 === null ? '-' : s.highUp5.toFixed(0) + '%', 7)}`
        + `  ${padR(s.cumMean === null ? '-' : s.cumMean.toFixed(2), 11)}`
        + `  ${padR(s.cumUp5 === null ? '-' : s.cumUp5.toFixed(0) + '%', 7)}`,
      );
    }
  }

  // 输出 xlsx
  const outFile = opt.out
    ? path.resolve(opt.out)
    : input.replace(/\.csv$/i, `_T1-T${opt.horizon}.xlsx`);

  const sheets = [];
  // 汇总页
  for (const g of groups) {
    if (g.items.length === 0) continue;
    const stat = summarizeGroup(g.items, opt.horizon);
    const header = ['T+N', '样本数', '开盘卖均值%', '开盘卖中位%', '开盘胜率%', '开盘≥3%占比%',
      '最高收益均值%', '最高收益中位%', '最高胜率%', '最高≥5%占比%', '区间最高均值%', '区间≥5%占比%'];
    const rowsOut = stat.map((s) => [
      `T+${s.n}`, s.count,
      s.openMean === null ? '' : Number(s.openMean.toFixed(2)),
      s.openMedian === null ? '' : Number(s.openMedian.toFixed(2)),
      s.openWin === null ? '' : Number(s.openWin.toFixed(1)),
      s.openUp3 === null ? '' : Number(s.openUp3.toFixed(0)),
      s.highMean === null ? '' : Number(s.highMean.toFixed(2)),
      s.highMedian === null ? '' : Number(s.highMedian.toFixed(2)),
      s.highWin === null ? '' : Number(s.highWin.toFixed(1)),
      s.highUp5 === null ? '' : Number(s.highUp5.toFixed(0)),
      s.cumMean === null ? '' : Number(s.cumMean.toFixed(2)),
      s.cumUp5 === null ? '' : Number(s.cumUp5.toFixed(0)),
    ]);
    sheets.push({
      title: g.key === 'all' ? '汇总-全部' : `汇总-${g.key}`,
      header,
      rows: rowsOut,
      meta: { numeric: [false, true, true, true, true, true, true, true, true, true, true, true] },
      freeze: true,
      autoFilter: true,
    });
  }

  // 分评级聚合页（只看 T+1..T+10 最高收益均值，方便对比）
  const gradeHeader = ['T+N', '全部均值%', 'S均值%', 'A均值%', 'B均值%', '全部样本', 'S样本'];
  const allStat = summarizeGroup(signals, opt.horizon);
  const sStat = summarizeGroup(signals.filter((x) => x.grade === 'S'), opt.horizon);
  const aStat = summarizeGroup(signals.filter((x) => x.grade === 'A'), opt.horizon);
  const bStat = summarizeGroup(signals.filter((x) => x.grade === 'B'), opt.horizon);
  const gradeRows = allStat.map((row, i) => [
    `T+${row.n}`,
    row.highMean === null ? '' : Number(row.highMean.toFixed(2)),
    sStat[i].highMean === null ? '' : Number(sStat[i].highMean.toFixed(2)),
    aStat[i].highMean === null ? '' : Number(aStat[i].highMean.toFixed(2)),
    bStat[i].highMean === null ? '' : Number(bStat[i].highMean.toFixed(2)),
    row.count,
    sStat[i].count,
  ]);
  sheets.push({
    title: '最高收益-分评级',
    header: gradeHeader,
    rows: gradeRows,
    meta: { numeric: [false, true, true, true, true, true, true] },
    freeze: true,
    autoFilter: true,
  });

  // 明细页
  const detailHeader = ['代码', '名称', '类型', '跌幅评级', '连涨天数', '买入时间', '买入价', '价格跌幅%'];
  for (let n = 1; n <= opt.horizon; n += 1) detailHeader.push(`T+${n}开盘卖%`);
  for (let n = 1; n <= opt.horizon; n += 1) detailHeader.push(`T+${n}最高收益%`);
  detailHeader.push('区间最高%', `区间最高≥5%`);
  const detailRows = signals.map((s) => {
    const r = [s.code, s.name, s.kind, s.grade, s.upDays, s.buyTime, s.buyPrice, s.dropPct];
    for (let n = 1; n <= opt.horizon; n += 1) r.push(s.open[n - 1] === null ? '' : s.open[n - 1]);
    for (let n = 1; n <= opt.horizon; n += 1) r.push(s.high[n - 1] === null ? '' : s.high[n - 1]);
    const lastCum = s.cumHigh[s.cumHigh.length - 1];
    r.push(lastCum === null ? '' : lastCum);
    r.push(lastCum !== null && lastCum >= 5 ? '是' : '否');
    return r;
  });
  sheets.push({
    title: '明细',
    header: detailHeader,
    rows: detailRows,
    meta: {
      numeric: [false, false, false, false, true, false, true, true,
        ...Array(opt.horizon).fill(true), ...Array(opt.horizon).fill(true), true, false],
      widths: [11, 12, 7, 8, 8, 17, 8, 9],
    },
    freeze: true,
    autoFilter: true,
  });

  fs.writeFileSync(outFile, buildXlsx({ sheets }));
  console.log('');
  console.log(`结果已保存：${outFile}`);
}

main().catch((error) => {
  console.error('');
  console.error('出错：', error.message);
  process.exit(1);
});
