#!/usr/bin/env node
/**
 * 场景研究：HJ10「先升后降再拐头」的上升趋势→下降趋势→拐点买点
 *
 * 用户描述：
 *   第一阶段：多头上升趋势（5/10/20/30、甚至 60 日均线上升）+ HJ10 不断上升
 *             （基本单边，从低位比如 20 一路到高位比如 80）
 *   第二阶段：反转为下降趋势（可能只有 5/10/20 日均线下降）+ HJ10 不断下降
 *             （基本单边，从高位比如 80 一路到低位比如 20）
 *   买点：第二阶段结束（HJ10 由下降转为上升）当天，并且叠加两个条件：
 *          1) 今低>昨低；今高>昨高；今收>昨开；量今>量昨（倍）
 *          2) 60/120/250 日线支撑（股价站上支撑线更好）
 *
 * ------------------------------------------------------------
 * 口径 / 无未来函数说明
 * ------------------------------------------------------------
 * · 全市场 A 股（sh60/68、sz00/30、bj），日线；T 限定 2024-01-01..2026-12-17
 * · HJ10 用日线按扫描器同一公式计算；均线为日线 SMA(5/10/20/30/60/120/250)
 * · 「基本单边」：上升过程中 HJ10 自最高点回撤 ≤ rev 点；下降过程中 HJ10 自最低点
 *   反弹 ≤ rev 点。rev 默认 2（越小越严格，rev=0.5 近似逐日不回头）。
 * · 阶段 1 低点：峰值 P 之前最近一个 HJ10 ≤ lowT 的日子 A；要求 A..P 期间回撤 ≤ rev。
 * · 阶段 2 买点 T：P 之后，HJ10 首次出现「昨日 ≤ lowT 且 今日 > 昨日」（由降到升）。
 *   只用到 T 及之前的数据，不含未来函数。
 * · 阶段 1 判定用峰值 P 当天的均线（MA5/10/20/30 相对 5 日前是否上升）。
 *   阶段 2 判定用 T 日当天的均线（MA5/10/20 相对 5 日前是否下降）。
 * · 收益均以 T 日收盘价买入计算：T+1 开盘卖 / T+1 最高 / T+3 最高 / T+5 最高。
 *
 * 用法：
 *   node tools/pattern-rise-fall.mjs
 *   node tools/pattern-rise-fall.mjs --rev=2 --low=25 --high=75 --out=xxx.xlsx
 *
 * @module tools/pattern-rise-fall
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDayFile } from '../lc5-reader.js';
import { calcIndicators } from '../multi-period-state.js';
import { buildXlsx } from '../xlsx-writer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const TDX = 'D:\\MyTools\\new_tdx';

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const wrate = (a) => (a.length ? (a.filter((v) => v > 0).length / a.length) * 100 : null);
const pctH = (a, t) => (a.length ? (a.filter((v) => v >= t).length / a.length) * 100 : null);
const n2 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(2)));

function smaArr(c, n) {
  const out = new Array(c.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < c.length; i += 1) {
    sum += c[i];
    if (i >= n) sum -= c[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

/* 增量累加器：避免把全市场所有交易日都存进数组 */
function accNew() {
  return {
    n: 0, t1oSum: 0, t1oWin: 0, t1hSum: 0, t1hWin: 0, hit3: 0, hit5: 0,
    c1Sum: 0, c1Win: 0, c3Sum: 0, c3Win: 0, c5Sum: 0, c5Win: 0,
    t3n: 0, t3sum: 0, t3win: 0, t5n: 0, t5sum: 0, t5win: 0,
    yr: { 2024: { n: 0, w: 0 }, 2025: { n: 0, w: 0 }, 2026: { n: 0, w: 0 } },
  };
}
function accAdd(acc, o) {
  acc.n += 1;
  acc.t1oSum += o.t1Open; acc.t1hSum += o.t1High;
  if (o.t1Open > 0) acc.t1oWin += 1;
  if (o.t1High > 0) acc.t1hWin += 1;
  if (o.t1High >= 3) acc.hit3 += 1;
  if (o.t1High >= 5) acc.hit5 += 1;
  if (Number.isFinite(o.t1Close)) { acc.c1Sum += o.t1Close; if (o.t1Close > 0) acc.c1Win += 1; }
  if (Number.isFinite(o.t3Close)) { acc.c3Sum += o.t3Close; if (o.t3Close > 0) acc.c3Win += 1; }
  if (Number.isFinite(o.t5Close)) { acc.c5Sum += o.t5Close; if (o.t5Close > 0) acc.c5Win += 1; }
  if (Number.isFinite(o.t3High)) { acc.t3n += 1; acc.t3sum += o.t3High; if (o.t3High > 0) acc.t3win += 1; }
  if (Number.isFinite(o.t5High)) { acc.t5n += 1; acc.t5sum += o.t5High; if (o.t5High > 0) acc.t5win += 1; }
  const y = Number(String(o.tDate).slice(0, 4));
  if (acc.yr[y]) { acc.yr[y].n += 1; if (o.t1High > 0) acc.yr[y].w += 1; }
}
function accShape(acc) {
  const n = acc.n || 0;
  if (!n) return { n: 0 };
  return {
    n,
    winHigh: (acc.t1hWin / n) * 100, winOpen: (acc.t1oWin / n) * 100,
    hit3: (acc.hit3 / n) * 100, hit5: (acc.hit5 / n) * 100,
    meanHigh: acc.t1hSum / n, meanOpen: acc.t1oSum / n,
    close1Mean: acc.c1Sum / n, close1Win: (acc.c1Win / n) * 100,
    close3Mean: acc.c3Sum / n, close3Win: (acc.c3Win / n) * 100,
    close5Mean: acc.c5Sum / n, close5Win: (acc.c5Win / n) * 100,
    t3HighMean: acc.t3n ? acc.t3sum / acc.t3n : null, t3HighWin: acc.t3n ? (acc.t3win / acc.t3n) * 100 : null,
    t5HighMean: acc.t5n ? acc.t5sum / acc.t5n : null, t5HighWin: acc.t5n ? (acc.t5win / acc.t5n) * 100 : null,
    yr: acc.yr,
  };
}

function parseArgs() {  const opt = { rev: 2, low: 25, high: 75, minUp: 4, minDn: 4, maxUp: 90, maxDn: 80, out: null, limit: 0 };
  for (const arg of process.argv.slice(2)) {
    if (arg === '-h' || arg === '--help') {
      console.log('用法: node tools/pattern-rise-fall.mjs [--rev=2] [--low=25] [--high=75] [--out=结果.xlsx]');
      process.exit(0);
    } else if (arg.startsWith('--rev=')) opt.rev = Number(arg.slice(6));
    else if (arg.startsWith('--low=')) opt.low = Number(arg.slice(6));
    else if (arg.startsWith('--high=')) opt.high = Number(arg.slice(7));
    else if (arg.startsWith('--min-up=')) opt.minUp = Number(arg.slice(9));
    else if (arg.startsWith('--min-dn=')) opt.minDn = Number(arg.slice(9));
    else if (arg.startsWith('--max-up=')) opt.maxUp = Number(arg.slice(9));
    else if (arg.startsWith('--max-dn=')) opt.maxDn = Number(arg.slice(9));
    else if (arg.startsWith('--out=')) opt.out = arg.slice(6);
    else if (arg.startsWith('--limit=')) opt.limit = Number(arg.slice(8));
    else throw new Error(`未知参数: ${arg}`);
  }
  return opt;
}

function listStockCodes() {
  const re = /^(sh(60|68)\d{4}|sz(00|30)\d{4}|bj\d{6})$/;
  const out = [];
  for (const m of ['sh', 'sz', 'bj']) {
    const d = path.join(TDX, 'vipdoc', m, 'lday');
    let names = [];
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const f of names) {
      if (!f.endsWith('.day')) continue;
      const code = f.slice(0, -4);
      if (re.test(code)) out.push({ market: m, code });
    }
  }
  return out;
}

/* ---------------------------------------------------------- 形态检测 */

function detectCandidates(H, opt) {
  const { rev, low: L, high: Hi, minUp, minDn, maxUp, maxDn } = opt;
  const n = H.length;
  const cands = [];
  for (let t = 31; t < n - 1; t += 1) {
    // 买点 T：昨日 ≤ low 且今日 > 昨日（由降转升）
    if (!(Number.isFinite(H[t]) && Number.isFinite(H[t - 1]) && H[t] > H[t - 1] + 0.01 && H[t - 1] <= L)) continue;
    // 阶段 2 峰值 P：T 之前 maxDn 内的最高 HJ10
    const ws = Math.max(30, t - maxDn);
    let p = -1; let pv = -Infinity;
    for (let k = ws; k <= t - 1; k += 1) if (Number.isFinite(H[k]) && H[k] > pv) { pv = H[k]; p = k; }
    if (p < 0 || pv < Hi) continue;
    if (t - 1 - p < minDn) continue;
    // 阶段 2 下降过程：自阶段最低点算，反弹 ≤ rev
    let mn = H[p]; let ok = true;
    for (let k = p + 1; k <= t - 1; k += 1) {
      if (H[k] < mn) mn = H[k];
      if (H[k] - mn > rev + 0.01) { ok = false; break; }
    }
    if (!ok) continue;
    // 阶段 1：P 之前最近一个 HJ10 ≤ low 的日子 A（maxUp 内），要求 A..P 回撤 ≤ rev
    let a = -1;
    for (let k = p - 1; k >= Math.max(30, p - maxUp); k -= 1) { if (H[k] <= L) { a = k; break; } }
    if (a < 0) continue;
    if (p - a < minUp) continue;
    let rmax = H[a]; let ok2 = true;
    for (let k = a + 1; k <= p; k += 1) {
      if (H[k] > rmax) rmax = H[k];
      if (H[k] < rmax - rev - 0.01) { ok2 = false; break; }
    }
    if (!ok2) continue;
    cands.push({ a, p, t, upLen: p - a + 1, dnLen: t - p, lowBefore: H[a], peak: H[p], lowEnd: H[t - 1] });
  }
  // 同一峰值 P 只保留最早出现的 T
  const best = new Map();
  for (const c of cands) {
    const prev = best.get(c.p);
    if (!prev || c.t < prev.t) best.set(c.p, c);
  }
  return [...best.values()].sort((x, y) => x.t - y.t);
}

/* ---------------------------------------------------------- 主流程 */

function main() {
  const opt = parseArgs();
  const stocks = listStockCodes();
  console.log(`股票池 ${stocks.length} 只；形态参数 rev=${opt.rev} low=${opt.low} high=${opt.high} minUp=${opt.minUp} minDn=${opt.minDn}`);
  const cands = [];
  const accAll = accNew(); // 全市场任意日买
  const accLow = accNew(); // HJ10 低位拐头（不要求前后阶段）
  const accLowC1 = accNew();
  const accLowC2 = accNew();
  const accLowBoth = accNew();
  let done = 0;

  for (const { market, code } of stocks) {
    let bars;
    try { bars = readDayFile(path.join(TDX, 'vipdoc', market, 'lday', `${code}.day`)); } catch { continue; }
    if (!bars.length) continue;
    // 从 2022-01-01 开始（给 MA250 / HJ10 留足暖机；T 限定 2024 起）
    const startIdx = bars.findIndex((b) => b.date >= '20220101');
    if (startIdx < 0) continue;
    const take = bars.slice(startIdx);
    if (take[take.length - 1].date < '20240101') continue;
    const dates = take.map((b) => b.date);
    const closes = take.map((b) => b.close);
    const ma5 = smaArr(closes, 5); const ma10 = smaArr(closes, 10); const ma20 = smaArr(closes, 20);
    const ma30 = smaArr(closes, 30); const ma60 = smaArr(closes, 60); const ma120 = smaArr(closes, 120); const ma250 = smaArr(closes, 250);
    const H = calcIndicators(take).hj10;
    const n = take.length;

    // 成交量 20 日均量（不含当日）+ 涨跌停幅度 + 阶段内「异常/干预」代理
    const vols = take.map((b) => Number(b.volume) || 0);
    const vol20 = new Array(n).fill(NaN);
    {
      let sumV = 0;
      for (let k = 0; k < n; k += 1) {
        if (k > 0) sumV += vols[k - 1];
        if (k > 20) sumV -= vols[k - 21];
        if (k >= 20) vol20[k] = sumV / 20;
      }
    }
    const limitPct = /^(sz30|sh68)/.test(code) ? 19.5 : code.startsWith('bj') ? 29.5 : 9.5;
    function rangeStats(from, to) {
      const r = { n: 0, limitUp: 0, limitDown: 0, bigVol: 0, hugeVol: 0, maxVR: 0, maxAmp: 0, maxAbsChg: 0, maxUp: 0, maxDown: 0 };
      for (let k = from; k <= to; k += 1) {
        const b = take[k]; const pv = take[k - 1];
        if (!pv || !(pv.close > 0)) continue;
        r.n += 1;
        const chg = (b.close / pv.close - 1) * 100;
        const amp = ((b.high - b.low) / pv.close) * 100;
        const vr = Number.isFinite(vol20[k]) && vol20[k] > 0 ? (Number(b.volume) || 0) / vol20[k] : NaN;
        if (chg >= limitPct) r.limitUp += 1;
        if (chg <= -limitPct) r.limitDown += 1;
        if (Number.isFinite(vr) && vr >= 3) r.bigVol += 1;
        if (Number.isFinite(vr) && vr >= 5) r.hugeVol += 1;
        if (Number.isFinite(vr)) r.maxVR = Math.max(r.maxVR, vr);
        r.maxAmp = Math.max(r.maxAmp, amp);
        r.maxAbsChg = Math.max(r.maxAbsChg, Math.abs(chg));
        r.maxUp = Math.max(r.maxUp, chg);
        r.maxDown = Math.min(r.maxDown, chg);
      }
      return r;
    }

    function outcome(t) {
      const b = take[t]; const next = take[t + 1];
      if (!next) return null;
      const o = {
        code, tDate: dates[t], close: b.close,
        t1Open: ((next.open - b.close) / b.close) * 100,
        t1High: ((next.high - b.close) / b.close) * 100,
        t1Close: ((next.close - b.close) / b.close) * 100,
      };
      const highs = []; let high3 = -Infinity; let high5 = -Infinity;
      for (let k = t + 1; k <= Math.min(n - 1, t + 5); k += 1) highs.push(take[k].high);
      for (let k = 0; k < Math.min(3, highs.length); k += 1) high3 = Math.max(high3, highs[k]);
      for (let k = 0; k < Math.min(5, highs.length); k += 1) high5 = Math.max(high5, highs[k]);
      o.t3High = Number.isFinite(high3) ? ((high3 - b.close) / b.close) * 100 : null;
      o.t5High = Number.isFinite(high5) ? ((high5 - b.close) / b.close) * 100 : null;
      o.t3Close = t + 3 < n ? ((take[t + 3].close - b.close) / b.close) * 100 : null;
      o.t5Close = t + 5 < n ? ((take[t + 5].close - b.close) / b.close) * 100 : null;
      return o;
    }
    function conds(t) {
      const b = take[t]; const pv = take[t - 1];
      const lowUp = b.low > pv.low; const highUp = b.high > pv.high; const closeUp = b.close > pv.open;
      const price = lowUp && highUp && closeUp;
      const volRatio = pv.volume > 0 ? b.volume / pv.volume : NaN;
      const c1Price = price;
      const c1 = price && volRatio > 1;
      const c1_15 = price && volRatio > 1.5;
      const c1_2 = price && volRatio > 2;
      const c1LowVol = price && volRatio < 1;
      const above60 = Number.isFinite(ma60[t]) ? b.close > ma60[t] : null;
      const above120 = Number.isFinite(ma120[t]) ? b.close > ma120[t] : null;
      const above250 = Number.isFinite(ma250[t]) ? b.close > ma250[t] : null;
      const c2 = Boolean(above60 || above120 || above250);
      const c2All = Boolean(above60 && above120 && above250);
      const touch250 = Number.isFinite(ma250[t]) ? (b.low <= ma250[t] && b.close > ma250[t]) : null;
      const dist250 = Number.isFinite(ma250[t]) && ma250[t] > 0 ? ((b.close - ma250[t]) / ma250[t]) * 100 : NaN;
      return { lowUp, highUp, closeUp, price, volRatio, c1, c1_15, c1_2, c1LowVol, above60, above120, above250, c2, c2All, touch250, dist250 };
    }

    // ---- 全市场任意日 / HJ10 低位拐头 基线 ----
    const firstT = dates.findIndex((d) => d >= '20240101');
    for (let t = Math.max(31, firstT); t < n - 1; t += 1) {
      const o = outcome(t);
      if (!o) continue;
      accAdd(accAll, o);
      if (H[t] > H[t - 1] + 0.01 && H[t - 1] <= opt.low) {
        accAdd(accLow, o);
        const c = conds(t);
        if (c.c1) accAdd(accLowC1, o);
        if (c.c2) accAdd(accLowC2, o);
        if (c.c1 && c.c2) accAdd(accLowBoth, o);
      }    }

    // ---- 形态买点 ----
    const list = detectCandidates(H, opt);
    for (const cy of list) {
      const t = cy.t;
      if (dates[t] < '20240101') continue;
      const o = outcome(t);
      if (!o) continue;
      const c = conds(t);
      const pk = cy.p;
      const rising = (m) => Number.isFinite(m[pk]) && Number.isFinite(m[pk - 5]) && m[pk] > m[pk - 5];
      const falling = (m) => Number.isFinite(m[t]) && Number.isFinite(m[t - 5]) && m[t] < m[t - 5];
      const ma1 = rising(ma5) && rising(ma10) && rising(ma20) && rising(ma30);
      const ma1_60 = ma1 && rising(ma60);
      const ma1_align = Number.isFinite(ma5[pk]) && Number.isFinite(ma10[pk]) && Number.isFinite(ma20[pk]) && Number.isFinite(ma30[pk])
        && ma5[pk] > ma10[pk] && ma10[pk] > ma20[pk] && ma20[pk] > ma30[pk];
      const ma2 = falling(ma5) && falling(ma10) && falling(ma20);
      const ma2_30 = falling(ma30);
      const ma2_60 = falling(ma60);
      const p1 = rangeStats(cy.a + 1, pk);
      const p2 = rangeStats(pk + 1, t);
      const tChg = (take[t].close / take[t - 1].close - 1) * 100;
      const tLimitUp = tChg >= limitPct;
      const clean1 = p1.limitUp === 0 && p1.limitDown === 0 && p1.bigVol === 0 && p1.maxAmp < 15;
      const clean2 = p2.limitUp === 0 && p2.limitDown === 0 && p2.bigVol === 0 && p2.maxAmp < 15;
      const rise1 = (take[pk].close / take[cy.a].close - 1) * 100;
      const dd2 = (take[t].close / take[pk].close - 1) * 100;
      cands.push({
        code, aDate: dates[cy.a], pDate: dates[pk], tDate: dates[t],
        upLen: cy.upLen, dnLen: cy.dnLen, lowBefore: cy.lowBefore, peak: cy.peak, lowEnd: cy.lowEnd,
        year: Number(dates[t].slice(0, 4)),
        ma1, ma1_60, ma1_align, ma2, ma2_30, ma2_60,
        tChg, tLimitUp,
        p1LimitUp: p1.limitUp > 0, p1LimitDown: p1.limitDown > 0, p1BigVol: p1.bigVol > 0, p1MaxVR: p1.maxVR, p1MaxAmp: p1.maxAmp, p1MaxAbsChg: p1.maxAbsChg,
        p2LimitUp: p2.limitUp > 0, p2LimitDown: p2.limitDown > 0, p2BigVol: p2.bigVol > 0, p2MaxVR: p2.maxVR, p2MaxAmp: p2.maxAmp, p2MaxAbsChg: p2.maxAbsChg,
        clean1, clean2, cleanBoth: clean1 && clean2, rise1, dd2,
        ...c,
        ...o,
      });
    }

    done += 1;
    if (done % 500 === 0) console.log(`  已处理 ${done}/${stocks.length} …`);
  }

  /* ---------------------------------------------------------- 统计 */

  function stat(rows) {
    if (!rows.length) return { n: 0 };
    const t1o = rows.map((r) => r.t1Open).filter(Number.isFinite);
    const t1h = rows.map((r) => r.t1High).filter(Number.isFinite);
    const t3h = rows.map((r) => r.t3High).filter(Number.isFinite);
    const t5h = rows.map((r) => r.t5High).filter(Number.isFinite);
    const c1 = rows.map((r) => r.t1Close).filter(Number.isFinite);
    const c3 = rows.map((r) => r.t3Close).filter(Number.isFinite);
    const c5 = rows.map((r) => r.t5Close).filter(Number.isFinite);
    return {
      n: rows.length,
      winHigh: wrate(t1h), winOpen: wrate(t1o),
      hit3: pctH(t1h, 3), hit5: pctH(t1h, 5),
      meanHigh: mean(t1h), meanOpen: mean(t1o),
      close1Mean: mean(c1), close1Win: wrate(c1),
      close3Mean: mean(c3), close3Win: wrate(c3),
      close5Mean: mean(c5), close5Win: wrate(c5),
      t3HighMean: mean(t3h), t3HighWin: wrate(t3h),
      t5HighMean: mean(t5h), t5HighWin: wrate(t5h),
    };
  }
  function yearStat(rows) {
    const out = {};
    for (const y of [2024, 2025, 2026]) {
      const a = rows.filter((r) => r.year === y);
      out[y] = a.length ? wrate(a.map((r) => r.t1High).filter(Number.isFinite)) : null;
    }
    return out;
  }
  function fm(x, w) {
    return x === null || x === undefined || !Number.isFinite(x) ? '-' : `${x.toFixed(2)}%/${w === null ? '-' : w.toFixed(1)}%`;
  }
  function line(label, rows) {
    const s = stat(rows);
    if (!s.n) { console.log(`  ${label.padEnd(44)} n=   0`); return; }
    const ys = yearStat(rows);
    console.log(
      `  ${label.padEnd(44)} n=${String(s.n).padStart(5)}  胜率(最高) ${s.winHigh.toFixed(1).padStart(5)}%  开盘胜率 ${s.winOpen.toFixed(1).padStart(5)}%  ≥5% ${s.hit5.toFixed(1).padStart(5)}%  最高均值 ${s.meanHigh.toFixed(2).padStart(5)}%  开盘均值 ${s.meanOpen.toFixed(2).padStart(6)}%  收1 ${fm(s.close1Mean, s.close1Win)}  收5 ${fm(s.close5Mean, s.close5Win)}  年 ${ys[2024] === null ? '-' : ys[2024].toFixed(0)}/${ys[2025] === null ? '-' : ys[2025].toFixed(0)}/${ys[2026] === null ? '-' : ys[2026].toFixed(0)}`,
    );
  }

  function lineAcc(label, acc) {
    const s = accShape(acc);
    if (!s.n) { console.log(`  ${label.padEnd(44)} n=   0`); return; }
    const ys = { 2024: acc.yr[2024].n ? (acc.yr[2024].w / acc.yr[2024].n) * 100 : null, 2025: acc.yr[2025].n ? (acc.yr[2025].w / acc.yr[2025].n) * 100 : null, 2026: acc.yr[2026].n ? (acc.yr[2026].w / acc.yr[2026].n) * 100 : null };
    console.log(
      `  ${label.padEnd(44)} n=${String(s.n).padStart(5)}  胜率(最高) ${s.winHigh.toFixed(1).padStart(5)}%  开盘胜率 ${s.winOpen.toFixed(1).padStart(5)}%  ≥5% ${s.hit5.toFixed(1).padStart(5)}%  最高均值 ${s.meanHigh.toFixed(2).padStart(5)}%  开盘均值 ${s.meanOpen.toFixed(2).padStart(6)}%  收1 ${fm(s.close1Mean, s.close1Win)}  收5 ${fm(s.close5Mean, s.close5Win)}  年 ${ys[2024] === null ? '-' : ys[2024].toFixed(0)}/${ys[2025] === null ? '-' : ys[2025].toFixed(0)}/${ys[2026] === null ? '-' : ys[2026].toFixed(0)}`,
    );
  }

  console.log('\n══════════════════════════════════ 基线 ══════════════════════════════════');
  lineAcc('全市场任意日买(2024-2026)', accAll);
  lineAcc('HJ10低位拐头(昨≤25、今>昨) 全部', accLow);
  lineAcc('HJ10低位拐头 + 条件1(三价+量>昨)', accLowC1);
  lineAcc('HJ10低位拐头 + 条件2(站上任一长均线)', accLowC2);
  lineAcc('HJ10低位拐头 + 条件1 + 条件2', accLowBoth);
  console.log('  （参考：旧日线扫描信号池 T+1最高胜率 85.7% / 开盘胜率 34.2% / ≥5% 14.3%）');

  console.log('\n══════════════════════════════════ 形态（阶段1升 + 阶段2降）══════════════════════════════════');
  line('形态全部买点', cands);
  line('+ 阶段1 峰值 MA5/10/20/30 上升', cands.filter((c) => c.ma1));
  line('+ 阶段1 MA 上升 + MA60 上升', cands.filter((c) => c.ma1_60));
  line('+ 阶段1 MA 多头排列(5>10>20>30)', cands.filter((c) => c.ma1_align));
  line('+ 阶段2 T日 MA5/10/20 下降', cands.filter((c) => c.ma2));
  line('+ 阶段1 MA升 + 阶段2 MA降 (主形态)', cands.filter((c) => c.ma1 && c.ma2));
  line('+ 主形态 + MA60在阶段1也上升 [阶段2 MA30/60不约束]', cands.filter((c) => c.ma1_60 && c.ma2));
  line('+ 主形态 + MA60在阶段1未上升 [阶段2 MA30/60不约束]', cands.filter((c) => c.ma1 && !c.ma1_60 && c.ma2));
  line('+ 主形态 + 阶段2 MA30/60 也下降', cands.filter((c) => c.ma1 && c.ma2 && c.ma2_30 && c.ma2_60));
  line('+ 主形态 + 阶段2 MA30/60 都不降', cands.filter((c) => c.ma1 && c.ma2 && !c.ma2_30 && !c.ma2_60));
  line('+ 主形态 + 阶段2 MA30/60 一降一不降', cands.filter((c) => c.ma1 && c.ma2 && (c.ma2_30 !== c.ma2_60)));
  line('+ 加严版(MA60升+阶段2仅短均线降) [上轮口径]', cands.filter((c) => c.ma1_60 && c.ma2 && !c.ma2_30 && !c.ma2_60));

  const mainC = cands.filter((c) => c.ma1 && c.ma2);
  console.log('\n══════════════════════════════════ 主形态 + 条件1（用户条件）══════════════════════════════════');
  line('主形态', mainC);
  line('+ 今低>昨低', mainC.filter((c) => c.lowUp));
  line('+ 今高>昨高', mainC.filter((c) => c.highUp));
  line('+ 今收>昨开', mainC.filter((c) => c.closeUp));
  line('+ 条件1 价格三项(低>昨低、高>昨高、收>昨开)', mainC.filter((c) => c.price));
  line('+ 条件1 三价 + 量>昨', mainC.filter((c) => c.c1));
  line('+ 条件1 三价 + 量>1.5×昨', mainC.filter((c) => c.c1_15));
  line('+ 条件1 三价 + 量>2×昨', mainC.filter((c) => c.c1_2));
  line('+ 条件1 三价 + 量<昨', mainC.filter((c) => c.c1LowVol));
  line('+ 条件1 三价 + 量>昨 (仅做多放量)', mainC.filter((c) => c.price && c.volRatio > 1));

  console.log('\n══════════════════════════════════ 主形态 + 条件2（60/120/250 支撑）══════════════════════════════════');
  line('主形态', mainC);
  line('+ 站上 MA60', mainC.filter((c) => c.above60 === true));
  line('+ 站上 MA120', mainC.filter((c) => c.above120 === true));
  line('+ 站上 MA250', mainC.filter((c) => c.above250 === true));
  line('+ 站上任一长均线 (MA60/120/250)', mainC.filter((c) => c.c2));
  line('+ 站上全部三条长均线', mainC.filter((c) => c.c2All));
  line('+ 回踩 MA250 后收回', mainC.filter((c) => c.touch250 === true));
  line('+ 距MA250 5~10%', mainC.filter((c) => Number.isFinite(c.dist250) && c.dist250 >= 5 && c.dist250 < 10));

  console.log('\n══════════════════════════════════ 主形态 + 条件1 + 条件2 ══════════════════════════════════');
  line('主形态', mainC);
  line('+ 条件1(三价+量>昨)', mainC.filter((c) => c.c1));
  line('+ 条件1(三价+量>昨) + 条件2', mainC.filter((c) => c.c1 && c.c2));
  line('+ 条件1(三价+量>昨) + 站上MA250', mainC.filter((c) => c.c1 && c.above250 === true));
  line('+ 条件1(三价+量>昨) + 回踩MA250收回', mainC.filter((c) => c.c1 && c.touch250 === true));
  line('+ 条件1(三价，不含量) + 条件2', mainC.filter((c) => c.price && c.c2));
  line('+ 条件1(三价，不含量) + 站上MA250', mainC.filter((c) => c.price && c.above250 === true));
  line('+ 条件1(三价，不含量) + 回踩MA250收回', mainC.filter((c) => c.price && c.touch250 === true));
  line('+ 条件1(三价+量<昨) + 条件2', mainC.filter((c) => c.c1LowVol && c.c2));
  line('+ 条件1(三价+量<昨) + 站上MA250', mainC.filter((c) => c.c1LowVol && c.above250 === true));

  console.log('\n══════════════════════════════════ 主形态 × 可执行性 / 异常(干预)代理 ══════════════════════════════════');
  line('主形态', mainC);
  line('  T日涨停(收盘买不进)', mainC.filter((c) => c.tLimitUp));
  line('  T日非涨停(可买)', mainC.filter((c) => !c.tLimitUp));
  line('  干净: 两阶段无涨停/跌停/巨量(≥3×20d)/振幅≥15%', mainC.filter((c) => c.cleanBoth));
  line('    阶段1干净', mainC.filter((c) => c.clean1));
  line('    阶段2干净', mainC.filter((c) => c.clean2));
  line('    干净 且 T日非涨停', mainC.filter((c) => c.cleanBoth && !c.tLimitUp));
  line('  阶段1 有涨停', mainC.filter((c) => c.p1LimitUp));
  line('  阶段1 有跌停', mainC.filter((c) => c.p1LimitDown));
  line('  阶段1 有巨量(≥3×20日均量)', mainC.filter((c) => c.p1BigVol));
  line('  阶段1 最大振幅≥15%', mainC.filter((c) => c.p1MaxAmp >= 15));
  line('  阶段2 有涨停', mainC.filter((c) => c.p2LimitUp));
  line('  阶段2 有跌停', mainC.filter((c) => c.p2LimitDown));
  line('  阶段2 有巨量(≥3×20日均量)', mainC.filter((c) => c.p2BigVol));
  line('  阶段2 最大振幅≥15%', mainC.filter((c) => c.p2MaxAmp >= 15));
  line('  阶段1涨幅 <20%', mainC.filter((c) => c.rise1 < 20));
  line('  阶段1涨幅 20~40%', mainC.filter((c) => c.rise1 >= 20 && c.rise1 < 40));
  line('  阶段1涨幅 40~70%', mainC.filter((c) => c.rise1 >= 40 && c.rise1 < 70));
  line('  阶段1涨幅 ≥70%', mainC.filter((c) => c.rise1 >= 70));
  line('  阶段2跌幅 >-10%', mainC.filter((c) => c.dd2 > -10));
  line('  阶段2跌幅 -20~-10%', mainC.filter((c) => c.dd2 <= -10 && c.dd2 > -20));
  line('  阶段2跌幅 -30~-20%', mainC.filter((c) => c.dd2 <= -20 && c.dd2 > -30));
  line('  阶段2跌幅 ≤-30%', mainC.filter((c) => c.dd2 <= -30));

  const userC = cands.filter((c) => c.ma1_60 && c.ma2 && !c.ma2_30 && !c.ma2_60);
  console.log('\n══════════════════════════════════ 加严版(上轮口径): MA60升(阶段1) + 阶段2仅5/10/20降 ══════════════════════════════════');
  line('加严版(MA60升+阶段2仅短均线降)', userC);
  line('  + 条件1价格', userC.filter((c) => c.price));
  line('  + 条件1(三价+量>昨)', userC.filter((c) => c.c1));
  line('  + 条件1(三价+量>1.5×昨)', userC.filter((c) => c.c1_15));
  line('  + 条件1(三价+量<昨)', userC.filter((c) => c.c1LowVol));
  line('  + 量<昨 (不要求三价)', userC.filter((c) => c.volRatio < 1));
  line('  + 条件2任一长均线', userC.filter((c) => c.c2));
  line('  + 站上MA250', userC.filter((c) => c.above250 === true));
  line('  + 站上全部三条长均线', userC.filter((c) => c.c2All));
  line('  + 回踩MA250收回', userC.filter((c) => c.touch250 === true));
  line('  + 条件1 + 条件2', userC.filter((c) => c.c1 && c.c2));
  line('  + 条件1价格 + 条件2', userC.filter((c) => c.price && c.c2));
  line('  + 条件1 + 回踩MA250收回', userC.filter((c) => c.c1 && c.touch250 === true));
  line('  + 条件1价格 + 回踩MA250收回', userC.filter((c) => c.price && c.touch250 === true));

  // 条件1 子条件单独拆解
  console.log('\n══════════════════════════════════ 条件1 子条件（主形态内）══════════════════════════════════');
  // 这些字段需在主循环里记录；用近似：只能看到 price/c1 等；为完整起见另在明细里保留
  line('主形态', mainC);
  line('主形态 且 量>昨', mainC.filter((c) => c.volRatio > 1));
  line('主形态 且 量<昨', mainC.filter((c) => Number.isFinite(c.volRatio) && c.volRatio < 1));
  line('主形态 且 量>1.5×昨', mainC.filter((c) => c.volRatio > 1.5));
  line('主形态 且 量>2×昨', mainC.filter((c) => c.volRatio > 2));

  /* ---------------------------------------------------------- xlsx */
  const outFile = opt.out ? path.resolve(opt.out) : path.join(APP_DIR, 'hj-pivot-scan', `形态_先升后降_${opt.low}-${opt.high}_rev${opt.rev}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.xlsx`);
  const groupDefs = [
    ['基线-全市场任意日', { acc: accAll }],
    ['基线-HJ10低位拐头', { acc: accLow }],
    ['形态-全部', cands],
    ['形态-阶段1MA升', cands.filter((c) => c.ma1)],
    ['形态-阶段1MA升+阶段2MA降(主形态)', mainC],
    ['主形态+条件1三价', mainC.filter((c) => c.price)],
    ['主形态+条件1(三价+量>昨)', mainC.filter((c) => c.c1)],
    ['主形态+条件1(三价+量<昨)', mainC.filter((c) => c.c1LowVol)],
    ['主形态+条件2任一长均线', mainC.filter((c) => c.c2)],
    ['主形态+站上MA250', mainC.filter((c) => c.above250 === true)],
    ['主形态+条件1+条件2', mainC.filter((c) => c.c1 && c.c2)],
    ['主形态+条件1价格+条件2', mainC.filter((c) => c.price && c.c2)],
    ['主形态+条件1(三价+量>昨)+站上MA250', mainC.filter((c) => c.c1 && c.above250 === true)],
    ['主形态+条件1(三价+量<昨)+站上MA250', mainC.filter((c) => c.c1LowVol && c.above250 === true)],
    ['加严版(MA60升+阶段2仅短均线降)', userC],
    ['加严版+站上MA250', userC.filter((c) => c.above250 === true)],
    ['加严版+条件1', userC.filter((c) => c.c1)],
    ['加严版+条件1+条件2', userC.filter((c) => c.c1 && c.c2)],
    ['加严版+回踩MA250', userC.filter((c) => c.touch250 === true)],
    ['主形态+MA60未升', mainC.filter((c) => !c.ma1_60)],
    ['主形态+T日非涨停', mainC.filter((c) => !c.tLimitUp)],
    ['主形态+干净(两阶段无涨停/跌停/巨量/大振幅)', mainC.filter((c) => c.cleanBoth)],
    ['主形态+干净+条件1', mainC.filter((c) => c.cleanBoth && c.c1)],
    ['主形态+干净+条件2', mainC.filter((c) => c.cleanBoth && c.c2)],
    ['主形态+阶段1干净', mainC.filter((c) => c.clean1)],
    ['主形态+阶段2干净', mainC.filter((c) => c.clean2)],
  ];
  const groupRows = groupDefs.map(([label, item]) => {
    let s; let ys;
    if (item && item.acc) {
      const a = item.acc; s = accShape(a);
      ys = { 2024: a.yr[2024].n ? (a.yr[2024].w / a.yr[2024].n) * 100 : null, 2025: a.yr[2025].n ? (a.yr[2025].w / a.yr[2025].n) * 100 : null, 2026: a.yr[2026].n ? (a.yr[2026].w / a.yr[2026].n) * 100 : null };
    } else { s = stat(item); ys = yearStat(item); }
    return [label, s.n, n2(s.winHigh), n2(s.winOpen), n2(s.hit3), n2(s.hit5), n2(s.meanHigh), n2(s.meanOpen),
      n2(s.close1Mean), n2(s.close1Win), n2(s.close5Mean), n2(s.close5Win),
      n2(s.t3HighMean), n2(s.t3HighWin), n2(s.t5HighMean), n2(s.t5HighWin), n2(ys[2024]), n2(ys[2025]), n2(ys[2026])];
  });
  const detailRows = cands.map((c) => [
    c.code, c.aDate, c.pDate, c.tDate, c.upLen, c.dnLen, n2(c.lowBefore), n2(c.peak), n2(c.lowEnd),
    c.ma1 ? 1 : 0, c.ma1_60 ? 1 : 0, c.ma1_align ? 1 : 0, c.ma2 ? 1 : 0, c.ma2_30 ? 1 : 0, c.ma2_60 ? 1 : 0,
    c.lowUp ? 1 : 0, c.highUp ? 1 : 0, c.closeUp ? 1 : 0, c.price ? 1 : 0, c.c1 ? 1 : 0, c.c1_15 ? 1 : 0, c.c1_2 ? 1 : 0, c.c1LowVol ? 1 : 0, n2(c.volRatio),
    c.above60 === true ? 1 : 0, c.above120 === true ? 1 : 0, c.above250 === true ? 1 : 0, c.c2 ? 1 : 0, c.c2All ? 1 : 0,
    c.touch250 === true ? 1 : 0, n2(c.dist250),
    n2(c.tChg), c.tLimitUp ? 1 : 0,
    c.p1LimitUp ? 1 : 0, c.p1LimitDown ? 1 : 0, c.p1BigVol ? 1 : 0, n2(c.p1MaxVR), n2(c.p1MaxAmp),
    c.p2LimitUp ? 1 : 0, c.p2LimitDown ? 1 : 0, c.p2BigVol ? 1 : 0, n2(c.p2MaxVR), n2(c.p2MaxAmp),
    c.clean1 ? 1 : 0, c.clean2 ? 1 : 0, n2(c.rise1), n2(c.dd2),
    n2(c.t1Open), n2(c.t1High), n2(c.t1Close), n2(c.t3Close), n2(c.t3High), n2(c.t5Close), n2(c.t5High),
  ]);

  const sheets = [
    {
      title: '主表',
      header: ['分组', 'n', '胜率(最高)%', '开盘胜率%', '≥3%', '≥5%', '最高均值%', '开盘均值%', 'T+1收盘均值%', 'T+1收盘胜率%', 'T+5收盘均值%', 'T+5收盘胜率%', 'T+3最高均值%', 'T+3胜率%', 'T+5最高均值%', 'T+5胜率%', '2024胜率', '2025胜率', '2026胜率'],
      rows: groupRows,
      freeze: true,
      autoFilter: true,
    },
    {
      title: '明细',
      header: ['代码', '阶段1起点', '峰值日', '买点T', '上升天数', '下降天数', '阶段1低点', '峰值', 'T前低点', 'MA1升', 'MA1+MA60升', 'MA多头排列', 'MA2降', 'MA30降', 'MA60降',
        '今低>昨低', '今高>昨高', '今收>昨开', '条件1价格', '条件1(量>昨)', '条件1(量>1.5)', '条件1(量>2)', '条件1(量<昨)', '量/昨', '站上MA60', '站上MA120', '站上MA250', '条件2任一', '条件2全部', '回踩MA250', '距MA250%',
        'T日涨跌%', 'T日涨停', '阶段1涨停', '阶段1跌停', '阶段1巨量', '阶段1最大量比', '阶段1最大振幅%', '阶段2涨停', '阶段2跌停', '阶段2巨量', '阶段2最大量比', '阶段2最大振幅%', '阶段1干净', '阶段2干净', '阶段1涨幅%', '阶段2跌幅%',
        'T+1开盘%', 'T+1最高%', 'T+1收盘%', 'T+3收盘%', 'T+3最高%', 'T+5收盘%', 'T+5最高%'],
      rows: detailRows,
      freeze: true,
      autoFilter: true,
    },
  ];

  fs.writeFileSync(outFile, buildXlsx({ sheets }));
  console.log('\n明细：');
  console.log(`  cands=${cands.length} (阶段1MA升=${cands.filter((c) => c.ma1).length}, 主形态=${mainC.length}, 主形态+条件1=${mainC.filter((c) => c.c1).length}, 主形态+条件2=${mainC.filter((c) => c.c2).length}, 主形态+两者=${mainC.filter((c) => c.c1 && c.c2).length})`);
  console.log(`结果已保存：${outFile}`);
}

main();
