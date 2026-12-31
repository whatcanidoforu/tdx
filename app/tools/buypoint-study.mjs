#!/usr/bin/env node
/**
 * 买点研究 —— 验证「日线选股后，改用 30 分钟 HJ10 低位/拐点买入」是否更好
 *
 * ------------------------------------------------------------
 * 背景
 * ------------------------------------------------------------
 * 原策略：日线信号在 T 日收盘确认，按 T 日收盘价买入（买入价 = 日线收盘）。
 * 本脚本：T 日收盘不买，从 T+1 开始盯 30 分钟 HJ10，等它跌到低位（或低位
 * 出现拐头向上）再买；并对比其他候选买点（T+1 开盘 / 首根 30 分钟 / T+1 收盘 /
 * 回踩 T 日收盘 -x% / T+2 开盘 / 30 分钟 MACD 翻红 / 15 分钟 HJ10 拐点 等）。
 *
 * ------------------------------------------------------------
 * 口径（务必看清）
 * ------------------------------------------------------------
 * · 样本：日线扫描结果（默认取 hj-pivot-scan 最新 p日线 CSV）
 * · 只保留 5 分钟数据能覆盖 T .. T+10 的信号（本地 5 分钟数据自 2024-11-08 起）
 * · 30 分钟 K 线由 5 分钟按固定槽位聚合（10:00/10:30/11:00/11:30/13:30/14:00/14:30/15:00）
 * · 触发规则只用触发那一刻及之前的数据；买价 = 触发那根 30 分钟 K 线收盘价
 * · 触发窗口：T+1 ~ T+W（默认 W=5）
 * · 收益均相对「实际买入价」：
 *     次日开盘卖% = (买入日下一交易日开盘 − 买入价) / 买入价
 *     次日最高%   = (买入日下一交易日最高 − 买入价) / 买入价
 *     5日最高%    = 买入日之后 5 个交易日内最高价相对买入价
 *     T+10最高%   = 买入日之后至 T+10 期间最高价相对买入价（共同的终点，便于横向比较）
 *     T+10收盘%   = T+10 收盘价相对买入价（共同的终点）
 * · 「买价相对T收盘%」= (买入价 / T日收盘 − 1) × 100，负 = 买得更便宜
 *
 * 用法：
 *   node tools/buypoint-study.mjs
 *   node tools/buypoint-study.mjs --input=xxx.csv --window=5 --out=result.xlsx
 *
 * @module tools/buypoint-study
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDayFile, readLc5Range, mergeBars } from '../lc5-reader.js';
import { calcIndicators } from '../multi-period-state.js';
import { buildXlsx } from '../xlsx-writer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const TDX = 'D:\\MyTools\\new_tdx';

/* ---------------------------------------------------------- CSV */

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

function readResultCsv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    const row = {};
    header.forEach((name, j) => { row[name] = cells[j] ?? ''; });
    rows.push(row);
  }
  return rows;
}

/* ---------------------------------------------------------- 小工具 */

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const winRate = (a) => (a.length ? (a.filter((v) => v > 0).length / a.length) * 100 : null);
const pct = (a, n = 2) => (a === null || a === undefined || !Number.isFinite(a) ? null : Number(a.toFixed(n)));
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function pickLatestCsv(dir, contains) {
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.csv') && !n.includes('统计') && (!contains || n.includes(contains)));
  if (!names.length) return null;
  return names.map((n) => ({ full: path.join(dir, n), mtime: fs.statSync(path.join(dir, n)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)[0].full;
}

/* ---------------------------------------------------------- 主流程 */

function main() {
  const argv = process.argv.slice(2);
  const opt = { input: null, out: null, window: 5, minWarmup: 40 };
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') {
      console.log('用法: node tools/buypoint-study.mjs [--input=扫描.csv] [--window=5] [--out=结果.xlsx]');
      process.exit(0);
    } else if (arg.startsWith('--input=')) opt.input = arg.slice(8);
    else if (arg.startsWith('--out=')) opt.out = arg.slice(6);
    else if (arg.startsWith('--window=')) opt.window = Number(arg.slice(9));
    else if (arg.startsWith('--min-warmup=')) opt.minWarmup = Number(arg.slice(13));
    else throw new Error(`未知参数: ${arg}`);
  }

  const input = opt.input
    ? path.resolve(opt.input)
    : pickLatestCsv(path.join(APP_DIR, 'hj-pivot-scan'), 'p日线');
  if (!input || !fs.existsSync(input)) throw new Error('找不到日线扫描 CSV');

  const rows = readResultCsv(input);
  console.log(`读取 ${rows.length} 条日线信号（${path.basename(input)}）`);

  // 按代码分组
  const byCode = new Map();
  for (const row of rows) {
    const code = String(row['代码'] ?? '').trim().toLowerCase();
    if (!/^[a-z]{2}\d{6}$/.test(code)) continue;
    const buyTime = String(row['买入时间'] ?? '').trim();
    const T = buyTime.split(' ')[0].replace(/-/g, '');
    if (T.length !== 8) continue;
    const tClose = Number(row['买入价']);
    if (!(tClose > 0)) continue;
    // 可转债日线分母不统一（有的 ×100 有的 ×10000），本轮研究排除
    if (String(row['类型'] ?? '') === '可转债') continue;
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push({
      code,
      name: String(row['名称'] ?? ''),
      kind: String(row['类型'] ?? ''),
      grade: String(row['跌幅评级'] ?? ''),
      T,
      tClose,
      dropPct: Number(row['价格跌幅%']),
      signalFromOpen: Number(row['信号距开盘%']),
    });
  }

  // 策略列表（触发规则在下面实现）
  const strategyDefs = [
    // 固定日期买点
    ['T+1开盘', 'fixed:t1_open'],
    ['T+1首根30分钟(10:00)', 'fixed:t1_first30'],
    ['T+1收盘', 'fixed:t1_close'],
    ['T+2开盘', 'fixed:t2_open'],
    // 回踩限价
    ['回踩T收盘-1%', 'limit:0.01'],
    ['回踩T收盘-2%', 'limit:0.02'],
    ['回踩T收盘-3%', 'limit:0.03'],
    ['回踩T收盘-4%', 'limit:0.04'],
    ['回踩T收盘-5%', 'limit:0.05'],
    ['T+2收盘', 'fixed:t2_close'],
    ['T+3开盘', 'fixed:t3_open'],
    ['T+1低开才买', 'fixed:t1_gapdown'],
    // 30 分钟 HJ10 低位
    ['30m HJ10<20 首次', 'm30_low:20'],
    ['30m HJ10<25 首次', 'm30_low:25'],
    ['30m HJ10<30 首次', 'm30_low:30'],
    // 30 分钟 HJ10 低位拐头（前一根<X 且 当前>前一根）
    ['30m HJ10低位拐头(20)', 'm30_turn:20'],
    ['30m HJ10低位拐头(25)', 'm30_turn:25'],
    ['30m HJ10低位拐头(30)', 'm30_turn:30'],
    // 30 分钟 HJ10 回到 30 / 40
    ['30m HJ10上穿30', 'm30_cross:30'],
    ['30m HJ10上穿40', 'm30_cross:40'],
    // 30m HJ10<20 且价格拐头（当根收涨）
    ['30m HJ10<20 且当根收涨', 'm30_low_priceup:20'],
    // MACD
    ['30m MACD翻红', 'm30_macd:0'],
    // 15 分钟
    ['15m HJ10<20 首次', 'm15_low:20'],
    ['15m HJ10低位拐头(20)', 'm15_turn:20'],
  ];

  const results = []; // {sig, strategyKey, buyPrice, buyDate, buyDayOffset, outcomes}
  const baseOutcomes = []; // per usable signal
  const usableSigs = [];
  let skippedNotCovered = 0;
  let skippedWarmup = 0;
  let skippedForward = 0;

  // 处理
  const codes = [...byCode.keys()];
  let done = 0;

  for (const code of codes) {
    const sigs = byCode.get(code);
    const market = code.slice(0, 2);
    const dailyPath = path.join(TDX, 'vipdoc', market, 'lday', `${code}.day`);
    let daily = [];
    try { daily = readDayFile(dailyPath); } catch { daily = []; }
    if (!daily.length) continue;
    const dateIdx = new Map();
    daily.forEach((b, i) => dateIdx.set(b.date, i));

    // 确定该代码的信号里最早/最晚 T，读 5 分钟区间
    const validTs = sigs.map((s) => s.T).filter((d) => dateIdx.has(d));
    if (!validTs.length) { skippedNotCovered += sigs.length; continue; }
    const minT = validTs.reduce((a, b) => (a < b ? a : b));
    const maxT = validTs.reduce((a, b) => (a > b ? a : b));
    const minIdx = dateIdx.get(minT);
    const maxIdx = dateIdx.get(maxT);
    const endDate = daily[Math.min(daily.length - 1, maxIdx + 16)].date;

    const lc5Path = path.join(TDX, 'vipdoc', market, 'fzline', `${code}.lc5`);
    if (!fs.existsSync(lc5Path)) { skippedNotCovered += sigs.length; continue; }
    let bars5 = [];
    try {
      bars5 = readLc5Range(lc5Path, minT, endDate, 1200, 0);
    } catch { bars5 = []; }
    if (!bars5.length) { skippedNotCovered += sigs.length; continue; }

    const bars30 = mergeBars(bars5, 6);
    const bars15 = mergeBars(bars5, 3);
    const ind30 = calcIndicators(bars30);
    const ind15 = calcIndicators(bars15);
    const H30 = ind30.hj10;
    const M30 = ind30.macd;
    const H15 = ind15.hj10;

    // 索引：每根 30m / 15m 的最后一个 bar 的日期
    const last30 = new Map();
    bars30.forEach((b, i) => last30.set(b.date, i));
    const last15 = new Map();
    bars15.forEach((b, i) => last15.set(b.date, i));

    for (const sig of sigs) {
      const tIdx = dateIdx.get(sig.T);
      if (tIdx === undefined) { skippedNotCovered += 1; continue; }
      if (tIdx + 10 >= daily.length) { skippedForward += 1; continue; }
      const t30 = last30.get(sig.T);
      const t15 = last15.get(sig.T);
      if (t30 === undefined || t15 === undefined) { skippedNotCovered += 1; continue; }
      if (t30 < opt.minWarmup) { skippedWarmup += 1; continue; }

      const tClose = sig.tClose;
      const winEndDate = daily[Math.min(daily.length - 1, tIdx + opt.window)].date;

      // 找窗口末索引（30m / 15m）
      let end30 = t30;
      while (end30 + 1 < bars30.length && bars30[end30 + 1].date <= winEndDate) end30 += 1;
      let end15 = t15;
      while (end15 + 1 < bars15.length && bars15[end15 + 1].date <= winEndDate) end15 += 1;

      // 通用：根据 daily 索引算收益
      function outcomeFor(buyIdx, buyPrice) {
        if (buyIdx === undefined || !(buyPrice > 0)) return null;
        const next = daily[buyIdx + 1];
        const o = {
          buyDate: daily[buyIdx].date,
          buyIdx,
          buyPrice,
          discount: ((buyPrice / tClose) - 1) * 100,
          nextOpen: next ? ((next.open - buyPrice) / buyPrice) * 100 : null,
          nextHigh: next ? ((next.high - buyPrice) / buyPrice) * 100 : null,
          nextClose: next ? ((next.close - buyPrice) / buyPrice) * 100 : null,
        };
        // 5日最高
        let m5 = null;
        for (let k = buyIdx + 1; k <= Math.min(daily.length - 1, buyIdx + 5); k += 1) {
          m5 = m5 === null ? daily[k].high : Math.max(m5, daily[k].high);
        }
        o.max5 = m5 !== null ? ((m5 - buyPrice) / buyPrice) * 100 : null;
        // T+10最高（共同终点）
        let mT10 = null;
        for (let k = buyIdx + 1; k <= Math.min(daily.length - 1, tIdx + 10); k += 1) {
          mT10 = mT10 === null ? daily[k].high : Math.max(mT10, daily[k].high);
        }
        o.maxT10 = mT10 !== null ? ((mT10 - buyPrice) / buyPrice) * 100 : null;
        // T+10 收盘
        o.closeT10 = tIdx + 10 < daily.length ? ((daily[tIdx + 10].close - buyPrice) / buyPrice) * 100 : null;
        return o;
      }

      // 基准：T 日收盘买
      const base = outcomeFor(tIdx, tClose);
      if (base) {
        baseOutcomes.push({ sig, o: base });
        usableSigs.push(sig);
      }
      if (!base) continue;

      // 从 bars30 / bars15 找触发
      const find30 = (from, to, fn) => {
        for (let i = from; i <= to; i += 1) if (fn(i)) return i;
        return -1;
      };

      for (const [label, key] of strategyDefs) {
        let buyIdx = undefined;
        let buyPrice = null;
        const [kind, param] = key.split(':');

        if (kind === 'fixed') {
          if (param === 't1_open') {
            if (tIdx + 1 < daily.length) { buyIdx = tIdx + 1; buyPrice = daily[tIdx + 1].open; }
          } else if (param === 't1_gapdown') {
            // 只有 T+1 低开（开盘 < T 收盘）才买，买价 = T+1 开盘
            if (tIdx + 1 < daily.length && daily[tIdx + 1].open < tClose) {
              buyIdx = tIdx + 1; buyPrice = daily[tIdx + 1].open;
            }
          } else if (param === 't1_first30') {
            const i = find30(t30 + 1, end30, (k) => bars30[k].date === daily[tIdx + 1].date);
            if (i >= 0) { buyIdx = tIdx + 1; buyPrice = bars30[i].close; }
          } else if (param === 't1_close') {
            if (tIdx + 1 < daily.length) { buyIdx = tIdx + 1; buyPrice = daily[tIdx + 1].close; }
          } else if (param === 't2_open') {
            if (tIdx + 2 < daily.length) { buyIdx = tIdx + 2; buyPrice = daily[tIdx + 2].open; }
          } else if (param === 't2_close') {
            if (tIdx + 2 < daily.length) { buyIdx = tIdx + 2; buyPrice = daily[tIdx + 2].close; }
          } else if (param === 't3_open') {
            if (tIdx + 3 < daily.length) { buyIdx = tIdx + 3; buyPrice = daily[tIdx + 3].open; }
          }
        } else if (kind === 'limit') {
          const x = Number(param);
          const target = tClose * (1 - x);
          const i = find30(t30 + 1, end30, (k) => bars30[k].low <= target);
          if (i >= 0) {
            // 限价单：若开盘已在目标下方，按开盘价成交；否则按目标价
            buyPrice = Math.min(bars30[i].open, target);
            buyIdx = dateIdx.get(bars30[i].date);
          }
        } else if (kind === 'm30_low') {
          const X = Number(param);
          const i = find30(t30 + 1, end30, (k) => Number.isFinite(H30[k]) && H30[k] < X);
          if (i >= 0) { buyPrice = bars30[i].close; buyIdx = dateIdx.get(bars30[i].date); }
        } else if (kind === 'm30_low_priceup') {
          // HJ10 低位 + 当根 30 分钟收涨（收盘 > 开盘），即「低位止跌回升」
          const X = Number(param);
          const i = find30(t30 + 1, end30, (k) => Number.isFinite(H30[k]) && H30[k] < X
            && bars30[k].close > bars30[k].open);
          if (i >= 0) { buyPrice = bars30[i].close; buyIdx = dateIdx.get(bars30[i].date); }
        } else if (kind === 'm30_turn') {
          const X = Number(param);
          const i = find30(t30 + 2, end30, (k) => Number.isFinite(H30[k - 1]) && Number.isFinite(H30[k])
            && H30[k - 1] < X && H30[k] > H30[k - 1]);
          if (i >= 0) { buyPrice = bars30[i].close; buyIdx = dateIdx.get(bars30[i].date); }
        } else if (kind === 'm30_cross') {
          const Y = Number(param);
          const i = find30(t30 + 2, end30, (k) => Number.isFinite(H30[k - 1]) && Number.isFinite(H30[k])
            && H30[k - 1] < Y && H30[k] >= Y);
          if (i >= 0) { buyPrice = bars30[i].close; buyIdx = dateIdx.get(bars30[i].date); }
        } else if (kind === 'm30_macd') {
          const i = find30(t30 + 2, end30, (k) => Number.isFinite(M30[k - 1]) && Number.isFinite(M30[k])
            && M30[k - 1] <= 0 && M30[k] > 0);
          if (i >= 0) { buyPrice = bars30[i].close; buyIdx = dateIdx.get(bars30[i].date); }
        } else if (kind === 'm15_low') {
          const X = Number(param);
          const i = find30(t15 + 1, end15, (k) => Number.isFinite(H15[k]) && H15[k] < X);
          if (i >= 0) { buyPrice = bars15[i].close; buyIdx = dateIdx.get(bars15[i].date); }
        } else if (kind === 'm15_turn') {
          const X = Number(param);
          const i = find30(t15 + 2, end15, (k) => Number.isFinite(H15[k - 1]) && Number.isFinite(H15[k])
            && H15[k - 1] < X && H15[k] > H15[k - 1]);
          if (i >= 0) { buyPrice = bars15[i].close; buyIdx = dateIdx.get(bars15[i].date); }
        }

        if (buyIdx === undefined || !(buyPrice > 0)) continue;
        const o = outcomeFor(buyIdx, buyPrice);
        if (!o) continue;
        results.push({ sig, strategy: label, key, o });
      }
    }

    done += 1;
    if (done % 300 === 0) console.log(`  已处理 ${done}/${codes.length} 个代码…`);
  }

  console.log(`可用信号 ${usableSigs.length} 条（覆盖不足跳过 ${skippedNotCovered}，暖机不足 ${skippedWarmup}，T+10 数据不足 ${skippedForward}）`);

  // ---------- 基线 ----------
  const baseMetrics = (() => {
    const arr = baseOutcomes.map((x) => x.o);
    const nextOpen = arr.map((o) => o.nextOpen).filter(Number.isFinite);
    const nextHigh = arr.map((o) => o.nextHigh).filter(Number.isFinite);
    const max5 = arr.map((o) => o.max5).filter(Number.isFinite);
    const maxT10 = arr.map((o) => o.maxT10).filter(Number.isFinite);
    const closeT10 = arr.map((o) => o.closeT10).filter(Number.isFinite);
    return {
      n: arr.length,
      nextOpenMean: mean(nextOpen), nextOpenWin: winRate(nextOpen),
      nextHighMean: mean(nextHigh), nextHighWin: winRate(nextHigh),
      max5Mean: mean(max5), maxT10Mean: mean(maxT10),
      closeT10Mean: mean(closeT10),
      closeT10Win: winRate(closeT10),
      maxT10Hit5: maxT10.length ? (maxT10.filter((v) => v >= 5).length / maxT10.length) * 100 : null,
    };
  })();

  console.log('');
  console.log('══════════════════════════════════════════════════════════════════════');
  console.log(`  基线：T 日收盘买（n=${baseMetrics.n}）`);
  console.log(`  次日开盘卖 ${baseMetrics.nextOpenMean.toFixed(2)}%（胜率 ${baseMetrics.nextOpenWin.toFixed(1)}%）`);
  console.log(`  次日最高 ${baseMetrics.nextHighMean.toFixed(2)}%（胜率 ${baseMetrics.nextHighWin.toFixed(1)}%）`);
  console.log(`  5日最高均值 ${baseMetrics.max5Mean.toFixed(2)}%   T+10最高均值 ${baseMetrics.maxT10Mean.toFixed(2)}%（≥5% ${baseMetrics.maxT10Hit5.toFixed(0)}%）   T+10收盘均值 ${baseMetrics.closeT10Mean.toFixed(2)}%（胜率 ${baseMetrics.closeT10Win.toFixed(1)}%）`);
  console.log('══════════════════════════════════════════════════════════════════════');

  // ---------- 分策略统计 ----------
  // 每个信号的 T 日索引（从基准记录里取）
  const tIdxBySig = new Map();
  for (const b of baseOutcomes) tIdxBySig.set(b.sig, b.o.buyIdx);
  for (const r of results) {
    r.o.waitDays = r.o.buyIdx - (tIdxBySig.get(r.sig) ?? r.o.buyIdx);
  }

  const baseBySig = new Map(baseOutcomes.map((b) => [b.sig, b.o]));
  const rowsOut = [];
  for (const [label] of strategyDefs) {
    const rArr = results.filter((r) => r.strategy === label);
    const arr = rArr.map((r) => r.o);
    if (!arr.length) continue;
    // 同一批信号的「原策略 T 收盘买」对照
    const bs = rArr.map((r) => baseBySig.get(r.sig)).filter(Boolean);
    const baseMaxT10 = mean(bs.map((o) => o.maxT10).filter(Number.isFinite));
    const baseCloseT10 = mean(bs.map((o) => o.closeT10).filter(Number.isFinite));
    const baseNextHigh = mean(bs.map((o) => o.nextHigh).filter(Number.isFinite));
    const nextOpen = arr.map((o) => o.nextOpen).filter(Number.isFinite);
    const nextHigh = arr.map((o) => o.nextHigh).filter(Number.isFinite);
    const max5 = arr.map((o) => o.max5).filter(Number.isFinite);
    const maxT10 = arr.map((o) => o.maxT10).filter(Number.isFinite);
    const closeT10 = arr.map((o) => o.closeT10).filter(Number.isFinite);
    const disc = arr.map((o) => o.discount).filter(Number.isFinite);
    const waits = arr.map((o) => o.waitDays).filter(Number.isFinite);
    rowsOut.push({
      label,
      n: arr.length,
      rate: (arr.length / baseMetrics.n) * 100,
      wait: mean(waits),
      discount: mean(disc),
      nextOpenMean: mean(nextOpen), nextOpenWin: winRate(nextOpen),
      nextHighMean: mean(nextHigh), nextHighWin: winRate(nextHigh),
      max5Mean: mean(max5),
      maxT10Mean: mean(maxT10),
      maxT10Hit5: maxT10.length ? (maxT10.filter((v) => v >= 5).length / maxT10.length) * 100 : null,
      closeT10Mean: mean(closeT10),
      closeT10Win: winRate(closeT10),
      baseMaxT10, baseCloseT10, baseNextHigh,
      deltaMaxT10: mean(maxT10) !== null && baseMaxT10 !== null ? mean(maxT10) - baseMaxT10 : null,
      deltaCloseT10: mean(closeT10) !== null && baseCloseT10 !== null ? mean(closeT10) - baseCloseT10 : null,
      deltaNextHigh: mean(nextHigh) !== null && baseNextHigh !== null ? mean(nextHigh) - baseNextHigh : null,
    });
  }

  console.log('');
  console.log('触发日分布 %（T+k）:');
  for (const [label] of strategyDefs) {
    const rs = results.filter((r) => r.strategy === label);
    if (!rs.length) continue;
    const cnt = [0, 0, 0, 0, 0, 0];
    for (const r of rs) { const off = r.o.waitDays; if (off >= 1 && off <= 5) cnt[off - 1] += 1; else cnt[5] += 1; }
    const pct = cnt.map((v) => ((v / rs.length) * 100).toFixed(0) + '%');
    console.log('  ' + label.padEnd(26) + ' T+1 ' + pct[0].padStart(4) + '  T+2 ' + pct[1].padStart(4) + '  T+3 ' + pct[2].padStart(4) + '  T+4 ' + pct[3].padStart(4) + '  T+5 ' + pct[4].padStart(4) + '  >T+5 ' + pct[5].padStart(4));
  }
  console.log('');
  console.log('策略                          n     触发率   等待天  买价相对T收盘   次日开盘卖(均值/胜率)   次日最高(均值/胜率)   5日最高    T+10最高  ≥5%   T+10收盘  同子集原T+10最高  ΔT+10最高');
  console.log('-'.repeat(150));
  for (const r of rowsOut) {
    console.log(
      `${r.label.padEnd(26)} ${String(r.n).padStart(5)}  ${r.rate.toFixed(0).padStart(4)}%  ${r.wait === null ? '-' : r.wait.toFixed(1).padStart(5)}`
      + `  ${r.discount === null ? '-' : (r.discount >= 0 ? '+' : '') + r.discount.toFixed(2) + '%'}`.padStart(12)
      + `  ${r.nextOpenMean === null ? '-' : r.nextOpenMean.toFixed(2)}% / ${r.nextOpenWin === null ? '-' : r.nextOpenWin.toFixed(0) + '%'}`.padStart(22)
      + `  ${r.nextHighMean === null ? '-' : r.nextHighMean.toFixed(2)}% / ${r.nextHighWin === null ? '-' : r.nextHighWin.toFixed(0) + '%'}`.padStart(22)
      + `  ${r.max5Mean === null ? '-' : r.max5Mean.toFixed(2)}%`.padStart(10)
      + `  ${r.maxT10Mean === null ? '-' : r.maxT10Mean.toFixed(2)}%`.padStart(10)
      + `  ${r.maxT10Hit5 === null ? '-' : r.maxT10Hit5.toFixed(0) + '%'}`.padStart(6)
      + `  ${r.closeT10Mean === null ? '-' : r.closeT10Mean.toFixed(2)}%`.padStart(10)
      + `  ${r.baseMaxT10 === null ? '-' : r.baseMaxT10.toFixed(2)}%`.padStart(14)
      + `  ${r.deltaMaxT10 === null ? '-' : (r.deltaMaxT10 >= 0 ? '+' : '') + r.deltaMaxT10.toFixed(2) + 'pp'}`.padStart(10)
      + `  ${r.deltaCloseT10 === null ? '-' : (r.deltaCloseT10 >= 0 ? '+' : '') + r.deltaCloseT10.toFixed(2) + 'pp'}`.padStart(10),
    );
  }

  // ---------- 输出 xlsx ----------
  const outFile = opt.out ? path.resolve(opt.out) : input.replace(/\.csv$/i, `_买点研究.xlsx`);
  const sheets = [];
  const summaryHeader = ['策略', '样本', '触发率%', '平均等待天数', '买价相对T收盘%', '次日开盘卖均值%', '次日开盘胜率%',
    '次日最高均值%', '次日最高胜率%', '5日最高均值%', 'T+10最高均值%', 'T+10最高≥5%占比%', 'T+10收盘均值%', 'T+10收盘胜率%',
    '同子集原策略T+10最高均值%', 'ΔT+10最高pp', 'ΔT+10收盘pp'];
  const summaryRows = rowsOut.map((r) => [
    r.label, r.n, Number(r.rate.toFixed(1)), r.wait === null ? '' : Number(r.wait.toFixed(1)),
    r.discount === null ? '' : Number(r.discount.toFixed(2)),
    r.nextOpenMean === null ? '' : Number(r.nextOpenMean.toFixed(2)),
    r.nextOpenWin === null ? '' : Number(r.nextOpenWin.toFixed(1)),
    r.nextHighMean === null ? '' : Number(r.nextHighMean.toFixed(2)),
    r.nextHighWin === null ? '' : Number(r.nextHighWin.toFixed(1)),
    r.max5Mean === null ? '' : Number(r.max5Mean.toFixed(2)),
    r.maxT10Mean === null ? '' : Number(r.maxT10Mean.toFixed(2)),
    r.maxT10Hit5 === null ? '' : Number(r.maxT10Hit5.toFixed(1)),
    r.closeT10Mean === null ? '' : Number(r.closeT10Mean.toFixed(2)),
    r.closeT10Win === null ? '' : Number(r.closeT10Win.toFixed(1)),
    r.baseMaxT10 === null ? '' : Number(r.baseMaxT10.toFixed(2)),
    r.deltaMaxT10 === null ? '' : Number(r.deltaMaxT10.toFixed(2)),
    r.deltaCloseT10 === null ? '' : Number(r.deltaCloseT10.toFixed(2)),
  ]);
  sheets.push({
    title: '买点对比',
    header: summaryHeader,
    rows: summaryRows,
    meta: { numeric: [false, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true] },
    freeze: true,
    autoFilter: true,
  });
  sheets.push({
    title: '基线-T收盘买',
    header: ['指标', '值'],
    rows: [
      ['样本数', baseMetrics.n],
      ['次日开盘卖均值%', Number(baseMetrics.nextOpenMean.toFixed(2))],
      ['次日开盘卖胜率%', Number(baseMetrics.nextOpenWin.toFixed(1))],
      ['次日最高均值%', Number(baseMetrics.nextHighMean.toFixed(2))],
      ['次日最高胜率%', Number(baseMetrics.nextHighWin.toFixed(1))],
      ['5日最高均值%', Number(baseMetrics.max5Mean.toFixed(2))],
      ['T+10最高均值%', Number(baseMetrics.maxT10Mean.toFixed(2))],
      ['T+10最高≥5%占比%', Number(baseMetrics.maxT10Hit5.toFixed(1))],
      ['T+10收盘均值%', Number(baseMetrics.closeT10Mean.toFixed(2))],
      ['T+10收盘胜率%', Number(baseMetrics.closeT10Win.toFixed(1))],
    ],
    meta: { numeric: [false, true] },
  });
  // 年度稳定性（按策略 × 年份的 次日开盘卖均值）
  const years = [2024, 2025, 2026];
  const yearHeader = ['策略', 'n', ...years.flatMap((y) => [`${y}开盘卖均值%`, `${y}开盘胜率%`, `${y}样本`])];
  const yearRows = [];
  for (const [label] of strategyDefs) {
    const arr = results.filter((r) => r.strategy === label);
    if (!arr.length) continue;
    const row = [label, arr.length];
    for (const y of years) {
      const a = arr.filter((r) => r.o.buyDate.startsWith(String(y)));
      const vals = a.map((r) => r.o.nextOpen).filter(Number.isFinite);
      row.push(vals.length ? Number(mean(vals).toFixed(2)) : '');
      row.push(vals.length ? Number(winRate(vals).toFixed(1)) : '');
      row.push(a.length);
    }
    yearRows.push(row);
  }
  sheets.push({
    title: '分年度',
    header: yearHeader,
    rows: yearRows,
    meta: { numeric: [false, true, ...Array(9).fill(true)] },
    freeze: true,
    autoFilter: true,
  });
  // 触发时间分布（买点落在 T+k 的比例）
  const offsetHeader = ['策略', 'T+1', 'T+2', 'T+3', 'T+4', 'T+5', '>T+5'];
  const offsetRows = [];
  for (const [label] of strategyDefs) {
    const arr = results.filter((r) => r.strategy === label);
    if (!arr.length) continue;
    const cnt = [0, 0, 0, 0, 0, 0];
    for (const r of arr) {
      const off = r.o.waitDays;
      if (off === 1) cnt[0] += 1;
      else if (off === 2) cnt[1] += 1;
      else if (off === 3) cnt[2] += 1;
      else if (off === 4) cnt[3] += 1;
      else if (off === 5) cnt[4] += 1;
      else cnt[5] += 1;
    }
    offsetRows.push([label, ...cnt.map((v) => Number(((v / arr.length) * 100).toFixed(1)))]);
  }
  sheets.push({
    title: '触发日分布%',
    header: offsetHeader,
    rows: offsetRows,
    meta: { numeric: [false, true, true, true, true, true, true] },
    freeze: true,
    autoFilter: true,
  });

  fs.writeFileSync(outFile, buildXlsx({ sheets }));
  console.log('');
  console.log(`结果已保存：${outFile}`);
}

main();
