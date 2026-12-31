#!/usr/bin/env node
/**
 * 查询我的持仓股 —— 多周期 HJ10 趋势 / 拐点监控
 *
 * 读取 `查询我的持仓股.txt`（每行一个代码或名称；也支持 "代码 名称"），
 * 实时取 1分 / 5分 / 15分 / 30分 / 60分 / 120分 / 日 / 周 / 月 的 HJ10，
 * 输出每个级别的：
 *   1) 趋势：上加 / 上减 / 下加 / 下减（规则同扫描器 judgeState；另有 持平）
 *   2) 拐点情况：距离上一个 HJ10 拐点几个周期（0 = 拐点就是最新这一根）
 * 并把快照写入 `查询我的持仓股_输出\查询我的持仓股_<日期>_<时间>.xlsx`。
 *
 * 用法：
 *   node 查询我的持仓股.mjs                手动跑一次
 *   node 查询我的持仓股.mjs --auto         自动模式：仅交易时段运行，非交易日自动跳过
 *   node 查询我的持仓股.mjs --daemon       每 15 分钟（K线收盘后 30 秒）自动跑
 *   node 查询我的持仓股.mjs --codes=sh600000,sz000001   临时指定代码
 *
 * 数据：
 *   · 1分 / 5分 / 日 / 周 / 月：通达信行情主站实时 K 线（含当前未走完的周期）
 *   · 15/30/60/120 分：由 5 分按固定时间槽聚合（与扫描器口径一致）
 *   · 主站失败时回退本地 vipdoc 文件，并在「数据来源」中标注
 *
 * @module dsh-tdx/app/查询我的持仓股
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchBarsConcurrently } from './live-source.js';
import { PERIOD } from './market-bars.js';
import { calcIndicators, judgeState } from './multi-period-state.js';
import { mergeBars, readLc5, readDayFile } from './lc5-reader.js';
import { buildXlsx } from './xlsx-writer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = __dirname;
const TDX = 'D:\\MyTools\\new_tdx';
const DEFAULT_HOLDINGS = path.join(APP_DIR, '查询我的持仓股.txt');
const DEFAULT_OUT_DIR = path.join(APP_DIR, '查询我的持仓股_输出');
const DEFAULT_LOG = path.join(DEFAULT_OUT_DIR, '运行日志.log');
const NAMES_JSON = path.join(APP_DIR, 'hj-pivot-scan', 'names.json');

/** 9 个时间级别，顺序固定：1分/5分/15分/30分/60分/120分/日/周/月 */
const LEVELS = [
  { key: '1m', label: '1分', kind: 'min1' },
  { key: '5m', label: '5分', kind: 'min5' },
  { key: '15m', label: '15分', kind: 'agg', group: 3 },
  { key: '30m', label: '30分', kind: 'agg', group: 6 },
  { key: '60m', label: '60分', kind: 'agg', group: 12 },
  { key: '120m', label: '120分', kind: 'agg', group: 24 },
  { key: 'day', label: '日', kind: 'day' },
  { key: 'week', label: '周', kind: 'week' },
  { key: 'month', label: '月', kind: 'month' },
];

const STATE_SHORT = {
  '上升加速': '上加',
  '上升减速': '上减',
  '下降加速': '下加',
  '下降减速': '下减',
  '持平': '持平',
};

/* ---------------------------------------------------------- 小工具 */

const pad2 = (n) => String(n).padStart(2, '0');
const fmtDateTime = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
const stampForFile = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
const dateCompact = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 终端显示宽度：中文/全角字符占 2 格，ASCII 占 1 格 */
function displayWidth(text) {
  let width = 0;
  for (const ch of String(text ?? '')) {
    const code = ch.codePointAt(0);
    const wide = code >= 0x1100 && (
      code <= 0x115f || code === 0x2329 || code === 0x232a
      || (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f)
      || (code >= 0xac00 && code <= 0xd7a3)
      || (code >= 0xf900 && code <= 0xfaff)
      || (code >= 0xfe30 && code <= 0xfe6f)
      || (code >= 0xff00 && code <= 0xff60)
      || (code >= 0xffe0 && code <= 0xffe6)
      || (code >= 0x1f300 && code <= 0x1f64f)
      || (code >= 0x20000 && code <= 0x3fffd)
    );
    width += wide ? 2 : 1;
  }
  return width;
}

/** 按显示宽度左对齐补空格（不要用 \t，中文会错位） */
function padCell(text, width) {
  const str = String(text ?? '');
  return str + ' '.repeat(Math.max(0, width - displayWidth(str)));
}

function appendLog(opt, line) {
  try {
    const dir = opt.outDir || DEFAULT_OUT_DIR;
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, '运行日志.log'), `[${fmtDateTime(new Date())}] ${line}\n`, 'utf8');
  } catch { /* ignore */ }
}

function parseArgs(argv) {
  const opt = {
    holdings: DEFAULT_HOLDINGS, outDir: DEFAULT_OUT_DIR, auto: false, daemon: false,
    force: false, interval: 15, codes: null, help: false, quiet: false,
  };
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') opt.help = true;
    else if (arg === '--auto') opt.auto = true;
    else if (arg === '--daemon') opt.daemon = true;
    else if (arg === '--force') opt.force = true;
    else if (arg === '--quiet') opt.quiet = true;
    else if (arg.startsWith('--holdings=')) opt.holdings = path.resolve(arg.slice(11));
    else if (arg.startsWith('--out-dir=')) opt.outDir = path.resolve(arg.slice(10));
    else if (arg.startsWith('--interval=')) opt.interval = Math.max(1, Number(arg.slice(11)) || 15);
    else if (arg.startsWith('--codes=')) opt.codes = arg.slice(8).split(/[,，\s]+/).filter(Boolean);
    else throw new Error(`未知参数: ${arg}`);
  }
  return opt;
}

function printHelp() {
  console.log([
    '查询我的持仓股 —— 多周期 HJ10 趋势/拐点监控',
    '',
    '用法:',
    '  node 查询我的持仓股.mjs                  手动跑一次',
    '  node 查询我的持仓股.mjs --auto           自动模式（非交易时段/非交易日跳过）',
    '  node 查询我的持仓股.mjs --daemon         每 15 分钟自动跑（K线收盘后 30 秒）',
    '  node 查询我的持仓股.mjs --codes=sh600000,sz000001',
    '  node 查询我的持仓股.mjs --holdings=xxx.txt --out-dir=xxx',
    '',
    '持仓文件：查询我的持仓股.txt（每行一个代码或名称；或 "代码 名称"）',
    '输出目录：查询我的持仓股_输出  （文件名带时间戳）',
  ].join('\n'));
}

/* ---------------------------------------------------------- 持仓文件解析 */

function loadNameIndex() {
  try {
    const j = JSON.parse(fs.readFileSync(NAMES_JSON, 'utf8'));
    const entries = Array.isArray(j.entries) ? j.entries : Object.entries(j);
    const symToName = new Map();
    const nameToSym = new Map();
    for (const [sym, name] of entries) {
      if (!sym || !name) continue;
      symToName.set(sym, name);
      if (!nameToSym.has(name)) nameToSym.set(name, sym);
    }
    return { symToName, nameToSym };
  } catch {
    return { symToName: new Map(), nameToSym: new Map() };
  }
}

function inferMarket(code) {
  if (/^(60|68|5|900)/.test(code)) return 'sh';
  if (/^(0|1|2|3)/.test(code)) return 'sz';
  if (/^(4|8|920)/.test(code)) return 'bj';
  if (/^9/.test(code)) return 'bj';
  return null;
}

function parseHoldings(filePath, nameIndex) {
  const raw = fs.readFileSync(filePath);
  let text = raw.toString('utf8');
  if (text.includes('\uFFFD')) {
    try { text = new TextDecoder('gbk').decode(raw); } catch { /* keep utf8 */ }
  }
  text = text.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const items = [];
  const warnings = [];
  const seen = new Set();

  const push = (item) => {
    if (seen.has(item.symbol)) { warnings.push(`重复 ${item.symbol}，已忽略`); return; }
    seen.add(item.symbol);
    items.push(item);
  };

  for (let li = 0; li < lines.length; li += 1) {
    const line = lines[li].trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const m = line.match(/(?:^|[^0-9a-zA-Z])((?:sh|sz|bj)?\d{6})(?![0-9a-zA-Z])/i);
    if (m) {
      const token = m[1].toLowerCase();
      let market; let code;
      if (/^(sh|sz|bj)/.test(token)) { market = token.slice(0, 2); code = token.slice(2); } else { code = token; market = inferMarket(code); }
      if (!market) { warnings.push(`第 ${li + 1} 行：无法判断市场（${line}），已跳过`); continue; }
      const symbol = `${market}${code}`;
      const known = nameIndex.symToName.get(symbol) || '';
      // 行内除代码外的文字当作名称提示（去掉数字/分隔符）
      const rest = line.replace(m[0], ' ');
      let hint = '';
      const cn = rest.match(/[\u4e00-\u9fa5A-Za-z*]+/g);
      if (cn) hint = cn.join('').replace(/\d+/g, '');
      if (known && hint && !hint.includes(known) && !known.includes(hint)) {
        warnings.push(`第 ${li + 1} 行：代码 ${symbol} 在通达信的名称是「${known}」，行内文字是「${hint}」；按代码 ${symbol} 监控`);
      }
      push({ symbol, market, code, name: known || hint || symbol, origin: '代码', sourceLine: li + 1 });
    } else {
      const name = line.replace(/[\s,，、;；\t]+/g, '');
      const symbol = nameIndex.nameToSym.get(name);
      if (!symbol) {
        warnings.push(`第 ${li + 1} 行：「${line}」既不是 6 位代码，也不在本地名称表；已跳过（可写代码）`);
        continue;
      }
      const market = symbol.slice(0, 2);
      const code = symbol.slice(2);
      push({ symbol, market, code, name: nameIndex.symToName.get(symbol) || name, origin: '名称', sourceLine: li + 1 });
    }
  }
  return { items, warnings };
}

/* ---------------------------------------------------------- K线格式转换 */

function lc5LikeToBars(records) {
  return records.map((b) => ({
    date: `${b.year}${pad2(b.month)}${pad2(b.day)}`,
    time: `${pad2(b.hour)}:${pad2(b.minute)}`,
    open: b.open, high: b.high, low: b.low, close: b.close,
    volume: b.volume, amount: b.amount,
  }));
}

function barsToLc5Like(bars) {
  return bars.map((b) => ({
    year: +b.date.slice(0, 4), month: +b.date.slice(4, 6), day: +b.date.slice(6, 8),
    hour: +b.time.slice(0, 2), minute: +b.time.slice(3, 5),
    open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume, amount: b.amount,
  }));
}

function weekKeyOf(dateStr) {
  const dt = new Date(Date.UTC(+dateStr.slice(0, 4), +dateStr.slice(4, 6) - 1, +dateStr.slice(6, 8)));
  const off = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - off);
  return `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}`;
}

/** 日线 → 周线 / 月线（本地兜底用；周从周一起算，月按自然月） */
function aggregateDayBars(dayBars, mode) {
  const map = new Map();
  for (const b of dayBars) {
    const key = mode === 'week' ? weekKeyOf(b.date) : b.date.slice(0, 6);
    let g = map.get(key);
    if (!g) {
      g = { date: b.date, time: '15:00', open: b.open, high: b.high, low: b.low, close: b.close, volume: 0, amount: 0 };
      map.set(key, g);
    } else {
      g.date = b.date;
      if (b.high > g.high) g.high = b.high;
      if (b.low < g.low) g.low = b.low;
      g.close = b.close;
    }
    g.volume += Number(b.volume) || 0;
    g.amount += Number(b.amount) || 0;
  }
  return [...map.values()];
}

/* ---------------------------------------------------------- 抓取 */

async function fetchCategory(plan, targets, log) {
  const out = new Map();
  let remaining = targets;
  for (let round = 0; round < 3 && remaining.length > 0; round += 1) {
    let r;
    try {
      r = await fetchBarsConcurrently({ targets: remaining, category: plan.category, count: plan.count, concurrency: Math.min(4, remaining.length) });
    } catch (error) {
      log(`  ! ${plan.name} 拉取异常：${error.message}`);
      break;
    }
    for (const [sym, bars] of r.results) if (bars && bars.length) out.set(sym, bars);
    const before = remaining.length;
    remaining = remaining.filter((t) => !out.has(t.symbol));
    if (remaining.length) log(`  ${plan.name} 第 ${round + 1} 轮还缺 ${remaining.length} 只（${remaining.map((t) => t.symbol).join(',')}）`);
    if (remaining.length === before) break;
  }
  return out;
}

const FETCH_PLAN = [
  { key: 'min1', name: '1分', category: PERIOD.MIN1, count: 600 },
  { key: 'min5', name: '5分', category: PERIOD.MIN5, count: 1600 },
  { key: 'day', name: '日线', category: PERIOD.DAY, count: 300 },
  { key: 'week', name: '周线', category: PERIOD.WEEK, count: 240 },
  { key: 'month', name: '月线', category: PERIOD.MONTH, count: 120 },
];

function localBars(item, kind, cache) {
  const base = path.join(TDX, 'vipdoc', item.market);
  try {
    if (kind === 'min1') {
      const file = path.join(base, 'minline', `${item.symbol}.lc1`);
      return lc5LikeToBars(readLc5(file));
    }
    if (kind === 'min5') {
      const file = path.join(base, 'fzline', `${item.symbol}.lc5`);
      return lc5LikeToBars(readLc5(file));
    }
    if (kind === 'day' || kind === 'week' || kind === 'month') {
      if (!cache.day) {
        const file = path.join(base, 'lday', `${item.symbol}.day`);
        cache.day = readDayFile(file);
      }
      if (kind === 'day') return cache.day;
      if (!cache.week) cache.week = aggregateDayBars(cache.day, 'week');
      if (!cache.month) cache.month = aggregateDayBars(cache.day, 'month');
      return cache[kind];
    }
  } catch { /* ignore */ }
  return null;
}

/* ---------------------------------------------------------- HJ10 分析 */

const BAR_EPS = 1e-9;

function barLabel(bar) {
  if (!bar) return '';
  const d = String(bar.date);
  const dd = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
  return bar.time ? `${dd} ${bar.time}` : dd;
}

/** 找最后一个「方向翻转确认根」：由降转升=上拐，由升转降=下拐 */
function lastPivot(H) {
  let lastDir = 0;
  let pivotIndex = -1;
  let pivotDir = 0;
  for (let i = 1; i < H.length; i += 1) {
    if (!Number.isFinite(H[i]) || !Number.isFinite(H[i - 1])) continue;
    const d = H[i] - H[i - 1];
    const dir = d > BAR_EPS ? 1 : d < -BAR_EPS ? -1 : 0;
    if (dir === 0) continue;
    if (lastDir !== 0 && dir !== lastDir) { pivotIndex = i; pivotDir = dir; }
    lastDir = dir;
  }
  return pivotIndex < 0 ? null : { index: pivotIndex, dir: pivotDir };
}

function analyzeLevel(bars, source) {
  if (!bars || bars.length < 20) {
    return { ok: false, source: source || '', stateFull: '数据不足', stateShort: '--', hj10: null, lastBar: null, lastBarLabel: '', pivot: null };
  }
  let ind;
  try { ind = calcIndicators(bars); } catch { return { ok: false, source, stateFull: '计算失败', stateShort: '--', hj10: null, lastBar: null, lastBarLabel: '', pivot: null }; }
  const H = ind.hj10;
  const n = H.length;
  const stateFull = judgeState(H[n - 3], H[n - 2], H[n - 1]);
  const pv = lastPivot(H);
  const last = bars[n - 1];
  const out = {
    ok: true,
    source,
    stateFull: stateFull || '数据不足',
    stateShort: STATE_SHORT[stateFull] || '--',
    hj10: Number.isFinite(H[n - 1]) ? Number(H[n - 1].toFixed(2)) : null,
    lastBar: last,
    lastBarLabel: barLabel(last),
    pivot: null,
  };
  if (pv) {
    out.pivot = {
      dir: pv.dir,
      type: pv.dir > 0 ? '上拐' : '下拐',
      label: barLabel(bars[pv.index]),
      hj10: Number.isFinite(H[pv.index]) ? Number(H[pv.index].toFixed(2)) : null,
      distance: n - 1 - pv.index,
    };
  }
  return out;
}

/* ---------------------------------------------------------- 运行一次 */

async function runOnce(opt, opts = {}) {
  const log = (line) => { if (!opt.quiet) console.log(line); };
  const now = new Date();
  const queryTime = fmtDateTime(now);
  const today = dateCompact(now);

  if (opts.auto && !opt.force && !isTradingSession(now)) {
    log(`[${queryTime}] 非交易时段，跳过（--auto）。`);
    return 0;
  }

  // 1) 持仓
  let items; let parseWarnings = [];
  if (opt.codes) {
    const nidx = loadNameIndex();
    items = [];
    for (const tok of opt.codes) {
      const m = /^(?:(sh|sz|bj))?(\d{6})$/i.exec(tok.trim());
      if (!m) continue;
      const market = (m[1] || inferMarket(m[2]) || '').toLowerCase();
      if (!market) continue;
      const symbol = `${market}${m[2]}`;
      items.push({ symbol, market, code: m[2], name: nidx.symToName.get(symbol) || symbol, origin: '参数', sourceLine: 0 });
    }
  } else {
    if (!fs.existsSync(opt.holdings)) {
      console.error(`找不到持仓文件：${opt.holdings}`);
      return 2;
    }
    const nameIndex = loadNameIndex();
    const parsed = parseHoldings(opt.holdings, nameIndex);
    items = parsed.items;
    parseWarnings = parsed.warnings;
  }
  if (!items.length) {
    console.error('没有解析到任何持仓（请检查 查询我的持仓股.txt 的格式）。');
    if (parseWarnings.length) for (const w of parseWarnings) console.error('  ' + w);
    return 2;
  }
  log(`查询时间 ${queryTime}；持仓 ${items.length} 只：${items.map((it) => `${it.name}(${it.symbol})`).join('、')}`);
  for (const w of parseWarnings) log('  提示：' + w);

  // 2) 抓取（主站；失败回退本地）
  const targets = items.map((it) => ({
    market: it.market === 'sh' ? 1 : it.market === 'sz' ? 0 : 2,
    code: it.code,
    symbol: it.symbol,
  }));

  const fetched = {};
  if (opts.auto && !opt.force && !isTradingSession(now)) {
    log('非交易时段，跳过。');
    return 0;
  }
  for (const plan of FETCH_PLAN) {
    fetched[plan.key] = await fetchCategory(plan, targets, log);
  }

  // 3) 逐只分析
  const stockRows = [];
  const detailRows = [];
  let latestDayDate = '';

  for (let si = 0; si < items.length; si += 1) {
    const it = items[si];
    const sym = it.symbol;
    const localCache = {};

    // 各级别 K 线（先主站，缺则本地）
    const getSrc = (key) => {
      const f = fetched[key] && fetched[key].get(sym);
      if (f && f.length) return { bars: f, source: '主站' };
      const lb = localBars(it, key, localCache);
      if (lb && lb.length) return { bars: lb, source: '本地' };
      return { bars: null, source: '无' };
    };
    const srcMin1 = getSrc('min1');
    const srcMin5 = getSrc('min5');
    const srcDay = getSrc('day');
    const srcWeek = getSrc('week');
    const srcMonth = getSrc('month');

    const levelsData = {};
    levelsData['1m'] = { bars: srcMin1.bars, source: srcMin1.source };
    levelsData['5m'] = { bars: srcMin5.bars, source: srcMin5.source };
    if (srcMin5.bars) {
      const lc5 = barsToLc5Like(srcMin5.bars);
      for (const lv of LEVELS) {
        if (lv.kind === 'agg') {
          let agg = [];
          try { agg = mergeBars(lc5, lv.group); } catch { agg = []; }
          levelsData[lv.key] = { bars: agg, source: srcMin5.source };
        }
      }
    }
    levelsData['day'] = { bars: srcDay.bars, source: srcDay.source };
    levelsData['week'] = { bars: srcWeek.bars, source: srcWeek.source };
    levelsData['month'] = { bars: srcMonth.bars, source: srcMonth.source };

    const levels = {};
    for (const lv of LEVELS) {
      const d = levelsData[lv.key] || { bars: null, source: '无' };
      levels[lv.key] = analyzeLevel(d.bars, d.source);
      if (lv.key === 'day' && d.bars && d.bars.length) {
        const lastDate = String(d.bars[d.bars.length - 1].date);
        if (lastDate > latestDayDate) latestDayDate = lastDate;
      }
    }

    // 现价 / 涨跌幅
    let price = null; let priceSrc = '';
    if (srcMin1.bars && srcMin1.bars.length) { price = srcMin1.bars[srcMin1.bars.length - 1].close; priceSrc = '1分'; }
    else if (srcMin5.bars && srcMin5.bars.length) { price = srcMin5.bars[srcMin5.bars.length - 1].close; priceSrc = '5分'; }
    else if (srcDay.bars && srcDay.bars.length) { price = srcDay.bars[srcDay.bars.length - 1].close; priceSrc = '日线'; }
    let changePct = null;
    if (srcDay.bars && srcDay.bars.length >= 2) {
      const d = srcDay.bars;
      const prev = d[d.length - 2].close;
      if (prev > 0) changePct = ((d[d.length - 1].close - prev) / prev) * 100;
    }

    stockRows.push({
      index: si + 1,
      code: it.code,
      name: it.name,
      symbol: it.symbol,
      price,
      priceSrc,
      changePct,
      levels,
      origin: it.origin,
    });

    for (const lv of LEVELS) {
      const L = levels[lv.key];
      detailRows.push([
        it.code, it.name, lv.label,
        L.stateFull || '--',
        L.stateShort,
        L.hj10 ?? '',
        L.lastBarLabel || '',
        L.pivot ? L.pivot.type : '',
        L.pivot ? L.pivot.label : '',
        L.pivot ? L.pivot.hj10 : '',
        L.pivot ? L.pivot.distance : '',
        L.source || '',
      ]);
    }
  }

  // 自动模式：若所有个股的日线最新日期都早于今天 → 今天未开盘/非交易日，跳过
  if (opts.auto && !opt.force && (!latestDayDate || latestDayDate < today)) {
    log(`今日(${today}) 尚无行情数据（latestDay=${latestDayDate || '-'}），自动模式跳过。`);
    appendLog(opt, `自动模式跳过：今日无行情 latestDay=${latestDayDate}`);
    return 0;
  }

  // 4) 生成 Excel
  fs.mkdirSync(opt.outDir, { recursive: true });
  const outFile = path.join(opt.outDir, `查询我的持仓股_${stampForFile(now)}.xlsx`);

  const header = ['序号', '代码', '名称', '现价', '涨跌幅%', '查询时间', ...LEVELS.map((l) => l.label), ...LEVELS.map((l) => `${l.label}拐点`)];
  const tableRows = stockRows.map((r) => [
    r.index, r.code, r.name, r.price ?? '', r.changePct === null ? '' : Number(r.changePct.toFixed(2)), queryTime,
    ...LEVELS.map((l) => r.levels[l.key].stateShort),
    ...LEVELS.map((l) => (r.levels[l.key].pivot ? r.levels[l.key].pivot.distance : '')),
  ]);
  const tableMeta = {
    numeric: [true, false, false, true, true, false, ...Array(LEVELS.length).fill(false), ...Array(LEVELS.length).fill(true)],
    widths: [5, 9, 14, 8, 8, 20, ...Array(LEVELS.length).fill(6), ...Array(LEVELS.length).fill(8)],
  };

  const detailHeader = ['代码', '名称', '周期', '当前趋势(全称)', '趋势简称', '当前HJ10', '最新K线时间', '上一拐点', '拐点时间', '拐点HJ10', '距上一拐点(周期)', '数据来源'];
  const detailMeta = {
    numeric: [false, false, false, false, false, true, false, false, false, true, true, false],
    widths: [9, 14, 7, 14, 9, 9, 19, 9, 19, 9, 14, 9],
  };

  const hjHeader = ['代码', '名称', ...LEVELS.map((l) => `${l.label}HJ10`), ...LEVELS.map((l) => `${l.label}最新K线`)];
  const hjRows = stockRows.map((r) => [
    r.code, r.name,
    ...LEVELS.map((l) => (r.levels[l.key].hj10 === null ? '' : r.levels[l.key].hj10)),
    ...LEVELS.map((l) => r.levels[l.key].lastBarLabel || ''),
  ]);
  const hjMeta = {
    numeric: [false, false, ...Array(LEVELS.length).fill(true), ...Array(LEVELS.length).fill(false)],
    widths: [9, 14, ...Array(LEVELS.length).fill(9), ...Array(LEVELS.length).fill(19)],
  };

  const notes = [
    ['查询时间', queryTime],
    ['持仓文件', opt.holdings],
    ['持仓只数', items.length],
    ['持仓解析', items.map((it) => `${it.name}(${it.symbol}，来自${it.origin})`).join('；')],
    ['数据源', '1分/5分/日/周/月：通达信行情主站实时K线（含当前未走完周期）；15/30/60/120分：由5分按固定时间槽聚合；主站失败时用本地 vipdoc 兜底，见「数据来源」列'],
    ['现价', '取最新1分K线收盘（无1分则5分/日线）；涨跌幅% = 最新日线收盘 / 前一日收盘 - 1，盘中为当日实时涨跌'],
    ['HJ10 公式', 'HJ7=(2C+H+L)/4；HJ8=LLV(L,13)；HJ9=HHV(H,13)；ratio=(HJ7-HJ8)/(HJ9-HJ8)*100（分母0→50）；HJ10=EMA(ratio,13)'],
    ['趋势（上加/上减/下加/下减）', '取最后三根HJ10：d1=H[t-1]-H[t-2]，d2=H[t]-H[t-1]；上加=上升加速(d1>0,d2>d1)，上减=上升减速(d1>0,d2<=d1)，下加=下降加速(d1<0,d2<d1)，下减=下降减速(d1<0,d2>=d1)；持平=无变化。同扫描器 judgeState'],
    ['拐点定义', 'HJ10 斜率方向翻转的确认K线：由降转升的那根=上拐（低点拐点），由升转降的那根=下拐（高点拐点）；与扫描器「低点→上行拐点」口径一致'],
    ['「距上一拐点」', '= 最新一根K线的序号 - 上一拐点K线序号（周期数）；0 表示最新这一根就是拐点；数字越大说明离拐点越久'],
    ['盘中说明', '分钟级别以及当前日/周/月的最后一根通常尚未走完，按最新价计入；盘中可能反复变化，以收盘确认为准'],
    ['说明', '「趋势」列的值是简称（上加/上减/下加/下减/持平）；完整名称见「拐点明细」的当前趋势(全称)'],
    ['运行日志', path.join(opt.outDir, '运行日志.log')],
  ];
  if (parseWarnings.length) notes.push(['持仓解析提示', parseWarnings.join('；')]);

  const wb = buildXlsx({
    sheets: [
      { title: '持仓趋势与拐点', header, rows: tableRows, meta: tableMeta, freeze: true, autoFilter: true },
      { title: '拐点明细', header: detailHeader, rows: detailRows, meta: detailMeta, freeze: true, autoFilter: true },
      { title: '各周期HJ10', header: hjHeader, rows: hjRows, meta: hjMeta, freeze: true, autoFilter: true },
      { title: '说明', header: ['项目', '内容'], rows: notes, meta: { numeric: [false, false], widths: [22, 110] }, freeze: true },
    ],
  });
  fs.writeFileSync(outFile, wb);

  // 5) 控制台摘要
  if (!opt.quiet) {
    console.log('');
    const headerCells = ['代码', '名称', '现价', ...LEVELS.map((l) => l.label), ...LEVELS.map((l) => `${l.label}拐`)];
    const rowCells = stockRows.map((r) => [
      r.code, r.name, r.price === null ? '-' : r.price.toFixed(3),
      ...LEVELS.map((l) => r.levels[l.key].stateShort),
      ...LEVELS.map((l) => (r.levels[l.key].pivot ? r.levels[l.key].pivot.distance : '-')),
    ]);
    const widths = headerCells.map((_, col) => Math.max(displayWidth(headerCells[col]), ...rowCells.map((cells) => displayWidth(cells[col]))));
    // 数字列右对齐，其余左对齐
    const numericCol = (col) => col === 2 || col >= 3 + LEVELS.length; // 现价 + 拐点列
    const formatRow = (cells) => cells.map((c, col) => (numericCol(col) ? ' '.repeat(Math.max(0, widths[col] - displayWidth(c))) + String(c) : padCell(c, widths[col]))).join('  ');
    console.log(formatRow(headerCells));
    for (const cells of rowCells) console.log(formatRow(cells));
    console.log('');
    console.log(`已生成：${outFile}`);
    if (parseWarnings.length) for (const w of parseWarnings) console.log('  提示：' + w);
  }
  appendLog(opt, `手动/自动运行成功 持仓${items.length}只 -> ${path.basename(outFile)}${parseWarnings.length ? ' | ' + parseWarnings.join('；') : ''}`);
  return 0;
}

/* ---------------------------------------------------------- 交易时段 & 定时 */

function isTradingSession(now) {
  const day = now.getDay();
  if (day === 0 || day === 6) return false;
  const secs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const morning = secs >= 9 * 3600 + 30 * 60 && secs <= 11 * 3600 + 35 * 60;
  const afternoon = secs >= 12 * 3600 + 55 * 60 && secs <= 15 * 3600 + 5 * 60;
  return morning || afternoon;
}

/** 每 15 分钟、K线收盘后 30 秒的时点（09:45:30 ... 11:30:30, 13:15:30 ... 15:00:30） */
function daemonSlots() {
  const slots = [];
  for (let m = 9 * 60 + 45; m <= 11 * 60 + 30; m += 15) slots.push(m * 60 + 30);
  for (let m = 13 * 60 + 15; m <= 15 * 60; m += 15) slots.push(m * 60 + 30);
  return slots;
}

function nextSlotDate(now, slots) {
  const secs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  let next = slots.find((s) => s > secs + 1);
  const d = new Date(now);
  if (next === undefined) {
    next = slots[0];
    d.setDate(d.getDate() + 1);
  }
  d.setHours(0, 0, 0, 0);
  d.setSeconds(next);
  return d;
}

async function runDaemon(opt) {
  const slots = daemonSlots();
  console.log(`启动定时监控（每15分钟，K线收盘后30秒）：${fmtDateTime(new Date())}`);
  console.log('运行期间请保持此窗口开启；Ctrl+C 退出。');
  if (isTradingSession(new Date())) {
    console.log('当前在交易时段，先立即查询一次…');
    await runOnce(opt, { auto: true });
  }
  for (;;) {
    const target = nextSlotDate(new Date(), daemonSlots());
    const wait = target - Date.now();
    if (wait > 0) await sleep(wait);
    await sleep(600);
    try {
      await runOnce(opt, { auto: true });
    } catch (error) {
      console.error('本轮异常：', error.message);
      appendLog(opt, `运行异常：${error.message}`);
    }
    await sleep(1500);
  }
}

/* ---------------------------------------------------------- 入口 */

async function main() {
  let opt;
  try { opt = parseArgs(process.argv.slice(2)); } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  if (opt.help) { printHelp(); return; }
  try {
    if (opt.daemon) { await runDaemon(opt); return; }
    const code = await runOnce(opt, { auto: opt.auto });
    process.exitCode = code;
  } catch (error) {
    console.error('运行失败：', error && error.stack ? error.stack : error);
    appendLog(opt || {}, `运行失败：${error && error.message ? error.message : error}`);
    process.exitCode = 1;
  }
}

main();
