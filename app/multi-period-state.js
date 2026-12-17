/**
 * 多周期「四象限状态」计算 —— 30 / 60 / 120 分钟 与 日线
 *
 * ============================================================
 * ★ 状态的精确定义 ★
 * ============================================================
 * 对某个周期的指标（HJ10 或 MACD柱），取连续三根已收盘 K 线：
 *   v1 = 倒数第3根（T-2）
 *   v2 = 倒数第2根（T-1）
 *   v3 = 倒数第1根（T，即信号确认时刻或之前最后一根）
 *
 *   d1 = v2 − v1   前一段变化量
 *   d2 = v3 − v2   当前段变化量
 *
 *   上升加速 = d1 > 0 且 d2 > d1
 *              价格在涨，且涨速在加快（动能增强）
 *   上升减速 = d1 > 0 且 0 < d2 <= d1
 *              价格在涨，但涨速在放慢（动能衰竭）← 实测是负面信号
 *   下降加速 = d1 < 0 且 d2 < d1
 *              在跌，且跌速在加快（动能向下增强）
 *   下降减速 = d1 < 0 且 d1 <= d2 < 0
 *              在跌，但跌速在放慢（跌势衰减）← 实测偏向正面
 *   持平     = d1 与 d2 都接近 0
 *
 * ============================================================
 * 实证结论（25 个月 3743 条信号）
 * ============================================================
 * 【负面状态】—— 亏损率显著高于基准
 *   日线 MACD「上升减速」：hold 一天亏损率 54.29%（基准 23.54%）
 *   日线 HJ10「上升减速」：hold 一天亏损率 46.87%
 *   120分 HJ10「上升减速」：亏损率 38.44%
 *
 * 【剔除效果】—— 剔除日线双「上升减速」后
 *   保留 73.2% 的信号
 *   A 亏损率（T+1最高<买入价）  4.09% → 2.59%
 *   B 亏损率（T+1开盘卖<0）    15.20% → 7.92%
 *   C 亏损率（T+1收盘卖<0）    23.54% → 14.82%
 *   收益均值                     6.22% → 7.49%
 *   2024/2025/2026 三年全部改善
 */

import fs from 'node:fs';
import { dayPriceDivisorOfFile } from './security-type.js';
import path from 'node:path';

const RECORD_BYTES = 32;

/** 状态枚举。 */
export const STATE = Object.freeze({
  RISE_ACCEL: '上升加速',
  RISE_DECEL: '上升减速',
  FALL_DECEL: '下降减速',
  FALL_ACCEL: '下降加速',
  FLAT: '持平',
});

/** 全部状态（用于展示 / 过滤）。 */
export const ALL_STATES = Object.freeze([
  STATE.RISE_ACCEL, STATE.RISE_DECEL, STATE.FALL_DECEL, STATE.FALL_ACCEL, STATE.FLAT,
]);

/**
 * 判断四象限状态。
 *
 * @param {number} v1 倒数第3根的值
 * @param {number} v2 倒数第2根的值
 * @param {number} v3 倒数第1根的值
 * @returns {string|null} 状态名，数据不足时返回 null
 */
export function judgeState(v1, v2, v3) {
  if (!Number.isFinite(v1) || !Number.isFinite(v2) || !Number.isFinite(v3)) return null;
  const d1 = v2 - v1;
  const d2 = v3 - v2;
  const EPS = 1e-9;
  if (Math.abs(d1) < EPS && Math.abs(d2) < EPS) return STATE.FLAT;
  if (d1 > 0) return d2 > d1 ? STATE.RISE_ACCEL : STATE.RISE_DECEL;
  if (d1 < 0) return d2 < d1 ? STATE.FALL_ACCEL : STATE.FALL_DECEL;
  // d1 == 0
  if (d2 > 0) return STATE.RISE_ACCEL;
  if (d2 < 0) return STATE.FALL_ACCEL;
  return STATE.FLAT;
}

/* ---------------------------------------------------------- 指标计算 */

function ema(values, n) {
  const a = 2 / (n + 1);
  const out = new Array(values.length).fill(NaN);
  let prev = NaN;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    prev = Number.isFinite(prev) ? prev + a * (v - prev) : v;
    out[i] = prev;
  }
  return out;
}

/**
 * 在 bar 序列上计算 HJ10 和 MACD 柱。
 *
 * @param {{open:number,high:number,low:number,close:number}[]} bars
 * @returns {{hj10:number[], macd:number[]}}
 */
export function calcIndicators(bars) {
  const n = bars.length;
  const hj7 = bars.map((b) => (2 * b.close + b.high + b.low) / 4);
  const hj8 = new Array(n).fill(NaN);
  const hj9 = new Array(n).fill(NaN);
  for (let i = 12; i < n; i += 1) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = i - 12; k <= i; k += 1) {
      if (bars[k].low < lo) lo = bars[k].low;
      if (bars[k].high > hi) hi = bars[k].high;
    }
    hj8[i] = lo;
    hj9[i] = hi;
  }
  const ratio = new Array(n).fill(NaN);
  for (let i = 0; i < n; i += 1) {
    const d = hj9[i] - hj8[i];
    if (!Number.isFinite(d)) continue;
    ratio[i] = d === 0 ? 50 : ((hj7[i] - hj8[i]) / d) * 100;
  }
  const hj10 = ema(ratio, 13);

  const closes = bars.map((b) => b.close);
  const e12 = ema(closes, 12);
  const e26 = ema(closes, 26);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = ema(dif, 9);
  const macd = dif.map((v, i) => 2 * (v - dea[i]));
  return { hj10, macd };
}

/* ---------------------------------------------------------- 15 分钟 → 高周期 */

/**
 * 把 15 分钟 bar 序列聚合成更大周期。
 *
 * 返回的每根 bar 带 endIdx 字段 = 该高周期 bar 在 15 分钟序列中的**结束位置**。
 * 用它可以把「15 分钟信号时刻」映射到「已收盘的高周期 bar」。
 *
 * @param {object[]} bars15
 * @param {number} factor 每根包含几根 15 分钟
 * @returns {object[]}
 */
export function aggregate15(bars15, factor) {
  const out = [];
  for (let i = 0; i + factor - 1 < bars15.length; i += factor) {
    const g = bars15.slice(i, i + factor);
    let hi = -Infinity;
    let lo = Infinity;
    for (const b of g) {
      if (b.high > hi) hi = b.high;
      if (b.low < lo) lo = b.low;
    }
    out.push({
      open: g[0].open,
      high: hi,
      low: lo,
      close: g[factor - 1].close,
      endIdx: i + factor - 1,
    });
  }
  return out;
}

/**
 * 找到「截至 15 分钟位置 idx15 已收盘」的高周期 bar 索引。
 *
 * @param {object[]} highBars aggregate15 的输出
 * @param {number} idx15
 * @returns {number} 索引，找不到返回 -1
 */
export function mapToHigher(highBars, idx15) {
  let best = -1;
  for (let i = 0; i < highBars.length; i += 1) {
    if (highBars[i].endIdx <= idx15) best = i;
    else break;
  }
  return best;
}

/* ---------------------------------------------------------- 读日线 */

function decodeDayDate(v) {
  const y = Math.floor(v / 10000);
  const m = Math.floor((v % 10000) / 100);
  const d = v % 100;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return v;
}

/**
 * 读 .day 文件为 bar 数组。
 *
 * @param {string} tdxHome
 * @param {string} market sh|sz|bj
 * @param {string} code 6 位代码
 * @returns {object[]}
 */
export function readDayBars(tdxHome, market, code) {
  const file = path.join(tdxHome, 'vipdoc', market, 'lday', `${market}${code}.day`);
  // 分母按品种：ETF 是 1000（报价 3 位小数），股票/指数是 100
  const div = dayPriceDivisorOfFile(file);
  let buf;
  try { buf = fs.readFileSync(file); } catch { return []; }
  const n = Math.floor(buf.length / RECORD_BYTES);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * RECORD_BYTES;
    const date = decodeDayDate(buf.readUInt32LE(off));
    if (date === null) continue;
    out.push({
      date,
      open: buf.readUInt32LE(off + 4) / div,
      high: buf.readUInt32LE(off + 8) / div,
      low: buf.readUInt32LE(off + 12) / div,
      close: buf.readUInt32LE(off + 16) / div,
    });
  }
  return out.sort((a, b) => a.date - b.date);
}

/**
 * 为一组命中结果补上「多周期状态」。
 *
 * 需要每只股票完整的 15 分钟序列。这里采取的做法是：
 * 只对命中股票读取其 .lc5 文件并聚合，成本与命中数成正比（通常几十只）。
 *
 * @param {object[]} hits 命中结果，需要含 market / code / buyDatetime
 * @param {object} options
 * @param {string} options.tdxHome 通达信目录
 * @param {function} [options.readLc5As] 15 分钟读取函数（llc5-reader 的 readLc5As）
 * @returns {object[]} 原地修改 hits，写入 hit.multiState
 */
export function attachMultiPeriodState(hits, options) {
  const tdxHome = options.tdxHome;
  const readLc5As = options.readLc5As;
  // 主站补的日线（Map: symbol → bars），用于补齐「本地日线缺当天」的情况
  const dailyTails = options.dailyTails ?? null;
  if (!readLc5As) return hits;

  // 按股票聚合，避免重复读文件
  const bySymbol = new Map();
  for (const hit of hits) {
    const sym = `${hit.market}${hit.code}`;
    if (!bySymbol.has(sym)) bySymbol.set(sym, []);
    bySymbol.get(sym).push(hit);
  }

  // 15 分钟时点 → 分钟数
  const SLOT_MINUTES = [585, 600, 615, 630, 645, 660, 675, 690, 795, 810, 825, 840, 855, 870, 885, 900];

  for (const [sym, list] of bySymbol) {
    const market = sym.slice(0, 2);
    const code = sym.slice(2);
    const file = path.join(tdxHome, 'vipdoc', market, 'fzline', `${sym}.lc5`);
    let bars15;
    try { bars15 = readLc5As(file, 3); } catch { continue; }
    if (!bars15 || bars15.length < 100) continue;

    // 建立 date -> 该日在 bars15 中的起始索引
    // 注意：readLc5As 返回的 date 是字符串 "YYYYMMDD"，这里统一用字符串做键
    const dayStart = new Map();
    for (let i = 0; i < bars15.length; i += 1) {
      const d = String(bars15[i].date);
      if (!dayStart.has(d)) dayStart.set(d, i);
    }

    const ind15 = calcIndicators(bars15);
    const bars30 = aggregate15(bars15, 2);
    const bars60 = aggregate15(bars15, 4);
    const bars120 = aggregate15(bars15, 8);
    const ind30 = calcIndicators(bars30);
    const ind60 = calcIndicators(bars60);
    const ind120 = calcIndicators(bars120);

    let dayBars = null;
    let indDay = null;

    for (const hit of list) {
      const buyTime = hit.buyDatetime ?? '';
      const m = /(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/.exec(buyTime);
      if (!m) continue;
      const dateStr = `${m[1]}${m[2]}${m[3]}`;
      const dateNum = Number(dateStr);
      const minutes = Number(m[4]) * 60 + Number(m[5]);
      const slotIdx = SLOT_MINUTES.indexOf(minutes);
      if (slotIdx < 0) continue;
      const startIdx = dayStart.get(dateStr);
      if (startIdx === undefined) continue;
      const idx15 = startIdx + slotIdx;

      const state = {
        '15': null, '30': null, '60': null, '120': null, Day: null,
      };
      const stateMacd = {
        '15': null, '30': null, '60': null, '120': null, Day: null,
      };

      // 15 分钟自身
      state['15'] = judgeState(ind15.hj10[idx15 - 2], ind15.hj10[idx15 - 1], ind15.hj10[idx15]);
      stateMacd['15'] = judgeState(ind15.macd[idx15 - 2], ind15.macd[idx15 - 1], ind15.macd[idx15]);

      // 30/60/120
      for (const [period, highBars, ind] of [
        ['30', bars30, ind30], ['60', bars60, ind60], ['120', bars120, ind120],
      ]) {
        const hi = mapToHigher(highBars, idx15);
        if (hi < 2) continue;
        state[period] = judgeState(ind.hj10[hi - 2], ind.hj10[hi - 1], ind.hj10[hi]);
        stateMacd[period] = judgeState(ind.macd[hi - 2], ind.macd[hi - 1], ind.macd[hi]);
      }

      // 日线（延迟加载）
      if (dayBars === null) {
        dayBars = readDayBars(tdxHome, market, code);
        // 本地日线可能缺当天（通达信收盘后不一定立刻落盘）。
        // 有主站补丁时先合并，否则「日线HJ10态/日线MACD态」会是空的。
        const patch = dailyTails ? dailyTails.get(sym) : null;
        if (patch && patch.length > 0 && patch[0]) {
          const map = new Map();
          for (const b of dayBars) map.set(Number(b.date), b);
          for (const b of patch) {
            const d = Number(String(b.date).replace(/-/g, ''));
            if (!d) continue;
            map.set(d, {
              date: d,
              open: b.open, high: b.high, low: b.low, close: b.close,
            });
          }
          dayBars = [...map.values()].sort((a, b) => a.date - b.date);
        }
        indDay = dayBars.length >= 60 ? calcIndicators(dayBars) : null;
      }
      if (indDay) {
        // 若命中带了「由 5 分钟聚合出的当日 bar」，用它覆盖日线当日 bar 再算状态。
        // 原因同 daily-context：主站的当日日线可能是几小时前的盘中快照，
        // 会让「日线HJ10态/日线MACD态」与最终收盘不一致。
        let useBars = dayBars;
        let useInd = indDay;
        const db = hit.dayBar;
        if (db && Number(String(db.date).replace(/-/g, '')) === dateNum) {
          const patched = dayBars.slice();
          const bi = patched.findIndex((b) => Number(b.date) === dateNum);
          if (bi >= 0) {
            patched[bi] = {
              ...patched[bi],
              open: db.open, high: db.high, low: db.low, close: db.close,
            };
            useBars = patched;
            useInd = calcIndicators(patched);
          }
        }
        const di = useBars.findIndex((b) => Number(b.date) === dateNum);
        if (di >= 2) {
          state.Day = judgeState(useInd.hj10[di - 2], useInd.hj10[di - 1], useInd.hj10[di]);
          stateMacd.Day = judgeState(useInd.macd[di - 2], useInd.macd[di - 1], useInd.macd[di]);
        }
      }
      hit.multiState = { hj10: state, macd: stateMacd };
    }
  }
  return hits;
}

/**
 * 判断是否命中「负面状态」。
 *
 * 实证：日线 HJ10 或 MACD 出现「上升减速」时，
 * 持一天亏损率从 23.5% 升到 47~54%。
 *
 * @param {object} hit
 * @returns {{hit: boolean, reasons: string[]}}
 */
export function isNegativeState(hit) {
  const ms = hit.multiState;
  if (!ms) return { hit: false, reasons: [] };
  const reasons = [];
  if (ms.hj10?.Day === STATE.RISE_DECEL) reasons.push('日线HJ10上升减速');
  if (ms.macd?.Day === STATE.RISE_DECEL) reasons.push('日线MACD上升减速');
  return { hit: reasons.length > 0, reasons };
}

/** 把多周期状态格式化成一行简短文字，便于展示。 */
export function formatMultiState(hit) {
  const ms = hit.multiState;
  if (!ms) return '';
  const parts = [];
  for (const [period, label] of [['30', '30分'], ['60', '60分'], ['120', '120分'], ['Day', '日线']]) {
    const hj = ms.hj10?.[period];
    const md = ms.macd?.[period];
    if (!hj && !md) continue;
    const seg = [];
    if (hj) seg.push(`H:${hj}`);
    if (md) seg.push(`M:${md}`);
    parts.push(`${label}[${seg.join(' ')}]`);
  }
  return parts.join(' ');
}
