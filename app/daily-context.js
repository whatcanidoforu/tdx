/**
 * 买入日的日线指标对比 —— 观察大周期（日线）状态对小周期信号的影响。
 *
 * 三项判断（都在**日线**上比较，买入日 vs 前一交易日）：
 *   1. 买入日 HJ10 是否低于前一日
 *   2. 买入日 MACD 柱值是否小于前一日
 *   3. HJ10 连续下跌天数
 *
 * 数据来源与「滞后」问题：
 *   本地 `lday\*.day` 往往缺当天（通达信收盘后不一定立刻写盘）。
 *   如果直接用本地数据，买入日是今天时会静默回退到昨天，指标方向可能是反的。
 *   所以支持传入主站补丁 `tailBars`：合并后重算指标，保证是买入日当天。
 *
 * @module app/daily-context
 */

import { join } from 'node:path';

import { computeHJ } from '../src/formulas/hj.js';
import { readDayFile } from './lc5-reader.js';
import { computeMacd } from './macd.js';

/** 本地日线原始 K 线缓存：同一只股票只读一次文件。 */
const barsCache = new Map();
/** 指标结果缓存（只对「不用补丁」的情况有效）。 */
const indicatorCache = new Map();

/**
 * 读本地日线原始 K 线（缓存）。
 *
 * @param {string} tdxHome
 * @param {string} market
 * @param {string} code
 * @returns {object[]}
 */
export function loadDailyBars(tdxHome, market, code) {
  const key = `${market}${code}`;
  if (barsCache.has(key)) return barsCache.get(key);
  let bars = [];
  try {
    bars = readDayFile(join(tdxHome, 'vipdoc', market, 'lday', `${market}${code}.day`));
  } catch {
    bars = [];
  }
  barsCache.set(key, bars);
  return bars;
}

/** 本地日线的最后日期（YYYYMMDD），没有数据返回 null。 */
export function localDailyLastDate(tdxHome, market, code) {
  const bars = loadDailyBars(tdxHome, market, code);
  return bars.length > 0 ? bars[bars.length - 1].date : null;
}

/**
 * 合并本地日线与主站补丁（按日期去重，补丁优先）。
 *
 * @param {object[]} local
 * @param {object[]} tail
 * @returns {object[]}
 */
export function mergeDailyBars(local, tail) {
  if (!tail || tail.length === 0) return local;
  if (local.length === 0) return [...tail].sort((a, b) => (a.date < b.date ? -1 : 1));
  const map = new Map();
  for (const bar of local) map.set(bar.date, bar);
  for (const bar of tail) map.set(bar.date, bar);
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * 由 K 线算出日线指标序列。
 * @param {object[]} bars
 */
/** 20 日均线周期。 */
export const MA20_PERIOD = 20;

export function buildDailyIndicators(bars) {
  if (bars.length === 0) return { dates: [], hj10: [], macd: [], ma20: [], close: [], high: [], open: [] };
  const hj = computeHJ(bars);
  const { macd } = computeMacd(bars.map((bar) => bar.close));
  // 20 日均线（收盘价简单移动平均）
  const closes = bars.map((bar) => bar.close);
  const ma20 = [];
  let sum = 0;
  for (let i = 0; i < closes.length; i += 1) {
    sum += closes[i];
    if (i >= MA20_PERIOD) sum -= closes[i - MA20_PERIOD];
    ma20.push(i >= MA20_PERIOD - 1 ? sum / MA20_PERIOD : null);
  }
  return {
    dates: bars.map((bar) => bar.date),
    hj10: hj.map((item) => item.hj10),
    macd,
    ma20,
    close: closes,
    high: bars.map((bar) => bar.high),
    // 开盘价：用于校正「5 分钟首根 open 被填充成昨收」的问题，见 fixDayOpenFromDaily
    open: bars.map((bar) => bar.open),
  };
}

/**
 * 读取某只股票的日线指标（HJ10 + MACD柱）。
 *
 * @param {string} tdxHome
 * @param {string} market
 * @param {string} code
 * @param {object[]|null} [tailBars] 主站补丁（合并后重算，保证含当天）
 * @returns {{dates: string[], hj10: number[], macd: number[]}}
 */
/**
 * 读取某只股票的日线指标（HJ10 + MACD柱）。
 *
 * @param {string} tdxHome
 * @param {string} market
 * @param {string} code
 * @param {object[]|null} [tailBars] 主站补丁（合并后重算，保证含当天）
 * @param {object|null} [tDayBar] 当日 bar 的权威值（由 5 分钟聚合得到）
 *   为什么需要：主站的「当日日线 bar」可能是几小时前的盘中快照。
 *   实测 sz300488 2026-12-04：15:01 扫描时主站给的当日 bar 是
 *   上午 10:46 的状态（H=35.37 L=32.73 C≈33.37），而当天真实收盘是 32.80。
 *   用那个旧快照算出的 MACD 柱在「上升」，收盘后实际在「缩小」，
 *   导致盘中有信号、收盘后消失。
 *   5 分钟数据是自己聚合的、和信号同源，用它覆盖当日日线 bar 才是自洽的。
 * @returns {{dates: string[], hj10: number[], macd: number[], ma20: (number|null)[],
 *   close: number[], high: number[], open: number[]}}
 */
export function loadDailyIndicators(tdxHome, market, code, tailBars = null, tDayBar = null) {
  const key = `${market}${code}`;

  // 无补丁且无需覆盖当日 bar：走缓存
  if ((!tailBars || tailBars.length === 0) && !tDayBar) {
    if (indicatorCache.has(key)) return indicatorCache.get(key);
    const result = buildDailyIndicators(loadDailyBars(tdxHome, market, code));
    indicatorCache.set(key, result);
    return result;
  }

  const local = loadDailyBars(tdxHome, market, code);
  let merged = tailBars && tailBars.length > 0 ? mergeDailyBars(local, tailBars) : local;

  // 用 5 分钟聚合出的当日 bar 覆盖（同源、自洽）
  if (tDayBar) {
    const target = Number(String(tDayBar.date).replace(/-/g, ''));
    const patched = merged.slice();
    const i = patched.findIndex((b) => Number(b.date) === target);
    const bar = {
      date: target,
      open: tDayBar.open,
      high: tDayBar.high,
      low: tDayBar.low,
      close: tDayBar.close,
      amount: tDayBar.amount ?? 0,
      volume: tDayBar.volume ?? 0,
    };
    if (i >= 0) patched[i] = { ...patched[i], ...bar };
    else patched.push(bar);
    merged = patched.sort((a, b) => Number(a.date) - Number(b.date));
  }

  return buildDailyIndicators(merged);
}

/** 兼容旧名。 */
export const loadDailyHJ10 = loadDailyIndicators;

/** 清空缓存（测试用）。 */
export function clearDailyCache() {
  barsCache.clear();
  indicatorCache.clear();
}

/**
 * 找到买入日（或之前最近交易日）在日线序列中的下标。
 * @param {string[]} dates
 * @param {string} date YYYYMMDD
 */
export function findDailyIndex(dates, date) {
  for (let i = dates.length - 1; i >= 0; i -= 1) {
    if (dates[i] <= date) return i;
  }
  return -1;
}

/**
 * 计算某个日期时，日线 HJ10 已经连续下跌了几天。
 *
 * @param {{dates: string[], hj10: number[]}} daily
 * @param {string} date YYYYMMDD（买入日）
 * @returns {{days: number, date: string|null, hj10: number|null}}
 */
export function countDailyDecline(daily, date) {
  const { dates, hj10 } = daily;
  if (dates.length === 0) return { days: 0, date: null, hj10: null };

  const index = findDailyIndex(dates, date);
  if (index < 0) return { days: 0, date: null, hj10: null };

  let days = 0;
  let cursor = index;
  while (cursor > 0) {
    const today = hj10[cursor];
    const yesterday = hj10[cursor - 1];
    if (!Number.isFinite(today) || !Number.isFinite(yesterday)) break;
    if (!(today < yesterday)) break;
    days += 1;
    cursor -= 1;
  }

  return {
    days,
    date: dates[index],
    hj10: Number.isFinite(hj10[index]) ? Number(hj10[index].toFixed(2)) : null,
  };
}

/**
 * 计算买入日时，日线已经连续上涨了几天。
 *
 * 连涨天数 = 从 T 日往前数，只要「当日收盘 > 前一日收盘」就 +1。
 *   · T 日收盘 ≤ 前收  →  0 天（当天没涨）
 *   · 连续 4 天收涨    →  4 天
 *
 * 用途：实证发现「连涨天数」是预测日内回落的最强因子
 *      （连涨 0 天 → 尾盘亏钱概率 66.9%；连涨≥3 天 → 29.9%）。
 *
 * @param {{dates: string[], close?: number[]}} daily
 * @param {string} date YYYYMMDD
 * @returns {{days: number, date: string|null, close: number|null}}
 */
export function countUpDays(daily, date) {
  const { dates, close } = daily;
  if (!dates || dates.length === 0 || !close) return { days: 0, date: null, close: null };

  const index = findDailyIndex(dates, date);
  if (index < 0) return { days: 0, date: null, close: null };

  let days = 0;
  let cursor = index;
  while (cursor > 0) {
    const today = close[cursor];
    const yesterday = close[cursor - 1];
    if (!Number.isFinite(today) || !Number.isFinite(yesterday)) break;
    if (!(today > yesterday)) break;
    days += 1;
    cursor -= 1;
  }

  return {
    days,
    date: dates[index],
    close: Number.isFinite(close[index]) ? Number(close[index].toFixed(2)) : null,
  };
}

/**
 * 买入日的日线指标前后对比。
 *
 * @param {{dates: string[], hj10: number[], macd: number[]}} daily
 * @param {string} date 买入日
 * @returns {{
 *   date: string|null,
 *   hj10: number|null, hj10Prev: number|null, hj10Lower: boolean|null,
 *   macdHist: number|null, macdHistPrev: number|null, macdLower: boolean|null,
 * }|null}
 */
export function compareDailyAt(daily, date) {
  const { dates, hj10, macd } = daily;
  if (!dates || dates.length === 0) return null;
  const index = findDailyIndex(dates, date);
  if (index < 1) return null;

  const hj10Now = hj10[index];
  const hj10Prev = hj10[index - 1];
  const macdNow = macd[index];
  const macdPrev = macd[index - 1];

  const result = {
    date: dates[index],
    hj10: Number.isFinite(hj10Now) ? Number(hj10Now.toFixed(2)) : null,
    hj10Prev: Number.isFinite(hj10Prev) ? Number(hj10Prev.toFixed(2)) : null,
    hj10Lower: null,
    // Delta = 当日值 − 前一日值
    //   正值表示日在上升/不下降，越大越安全（收盘时不容易翻转）
    //   Delta 接近 0 属于临界区，收盘价轻微变化即可翻转
    hj10Delta: null,
    macdHist: Number.isFinite(macdNow) ? Number(macdNow.toFixed(4)) : null,
    macdHistPrev: Number.isFinite(macdPrev) ? Number(macdPrev.toFixed(4)) : null,
    macdLower: null,
    macdDelta: null,
  };
  if (result.hj10 !== null && result.hj10Prev !== null) {
    result.hj10Lower = result.hj10 < result.hj10Prev;
    result.hj10Delta = Number((hj10Now - hj10Prev).toFixed(2));
  }
  if (result.macdHist !== null && result.macdHistPrev !== null) {
    result.macdLower = result.macdHist < result.macdHistPrev;
    result.macdDelta = Number((macdNow - macdPrev).toFixed(4));
  }
  return result;
}

/**
 * 给一批命中结果补上「日线 HJ10 连续下跌天数」与「日线指标前后对比」。
 *
 * @param {object[]} hits
 * @param {string} tdxHome
 * @param {{dailyTails?: Map<string, object[]>}} [options] 主站日线补丁（key = sh600000）
 */
export function attachDailyContext(hits, tdxHome, options = {}) {
  const tails = options.dailyTails ?? null;
  for (const hit of hits) {
    const buyDate = hit.perf?.buyDate;
    if (!buyDate) {
      hit.dailyDecline = null;
      hit.dailyCompare = null;
      hit.ma20 = null;
      continue;
    }
    const symbol = `${hit.market}${hit.code}`;
    const tail = tails ? tails.get(symbol) : null;
    // hit.dayBar：由 5 分钟聚合出的当日 bar（优先于主站的日线快照，见 loadDailyIndicators 注释）
    const daily = loadDailyIndicators(tdxHome, hit.market, hit.code, tail, hit.dayBar ?? null);
    const info = countDailyDecline(daily, buyDate);
    hit.dailyDecline = info.days;
    hit.dailyHj10 = info.hj10;
    hit.dailyCompare = compareDailyAt(daily, buyDate);
    hit.ma20 = compareMa20(daily, buyDate);
    // 连涨天数（实证：预测日内回落的最强因子）
    hit.upDays = countUpDays(daily, buyDate).days;
    // 用日线开盘价校正「T日开盘价 / 信号距开盘%」
    fixDayOpenFromDaily(hit, daily, buyDate);
  }
  return hits;
}

/**
 * 用日线的开盘价校正 hit.perf 里的开盘价与「信号距开盘%」。
 *
 * ============================================================
 * 为什么需要
 * ============================================================
 * backtestSignal 里的 dayOpen() 取的是「当日第一根 5 分钟 K 线的 open」。
 * 但 TDX 在开盘瞬间无成交时（一字板、停牌复牌、低流动性北交所股），
 * 会用**昨收**填充该 bar 的 open，导致算出的开盘价是错的。
 *
 * 实测 2024-11 ~ 2026-12 共 270 万个股票日里，有 12 天出现这种填充，
 * 偏差最大 4.73%（sh603559 2024-12-27：5分钟 7.850 / 日线 8.240）。
 * 这些错误会传导到「信号距开盘%」、「追高」标记、--max-signal-open 过滤。
 *
 * 日线文件里的 open 是权威的集合竞价价，用它覆盖。
 *
 * ============================================================
 * 安全边界
 * ============================================================
 * 只在偏差 < 20% 时覆盖。超过 20% 说明 5 分钟与日线可能是不同的复权基准，
 * 此时静默覆盖反而会引入新错误，故保持原值并留痕到 perf.tOpen5min。
 *
 * @param {object} hit
 * @param {object} daily loadDailyIndicators 的返回值（含 dates/open）
 * @param {string} buyDate YYYYMMDD
 */
function fixDayOpenFromDaily(hit, daily, buyDate) {
  const perf = hit.perf;
  if (!perf || !daily || !Array.isArray(daily.dates) || !Array.isArray(daily.open)) return;

  const index = findDailyIndex(daily.dates, buyDate);
  if (index < 0) return;
  // 只有日线确实包含「买入日当天」才可用（否则是回退到前一天的价格）
  if (daily.dates[index] !== buyDate) return;

  const dailyOpen = daily.open[index];
  if (!(dailyOpen > 0)) return;

  const buyPrice = perf.buyPrice;
  const oldOpen = perf.tOpen;
  if (!Number.isFinite(buyPrice)) return;

  // 偏差过大视为复权基准不一致，不覆盖
  if (Number.isFinite(oldOpen) && oldOpen > 0) {
    const diff = Math.abs(oldOpen - dailyOpen) / dailyOpen;
    if (diff >= 0.2) {
      perf.tOpen5min = Number(oldOpen.toFixed(3));
      return;
    }
  }

  perf.tOpen = dailyOpen;
  perf.signalFromOpen = Number((((buyPrice - dailyOpen) / dailyOpen) * 100).toFixed(2));
  // 留痕：原来的 5 分钟开盘价（用于排查）
  if (Number.isFinite(oldOpen)) perf.tOpen5min = Number(oldOpen.toFixed(3));
}

/**
 * T 日收盘价 / 最高价 是否大于 20 日均线。
 *
 * @param {{dates: string[], ma20: (number|null)[], close: number[], high: number[]}} daily
 * @param {string} date 买入日（T 日）
 * @returns {{ma20: number|null, close: number|null, high: number|null,
 *   closeAbove: boolean|null, highAbove: boolean|null}|null}
 */
export function compareMa20(daily, date) {
  const { dates, ma20, close, high } = daily;
  if (!dates || dates.length === 0 || !ma20) return null;
  const index = findDailyIndex(dates, date);
  if (index < 0) return null;

  const ma = ma20[index];
  const closeValue = close?.[index];
  const highValue = high?.[index];
  const result = {
    date: dates[index],
    ma20: Number.isFinite(ma) ? Number(ma.toFixed(2)) : null,
    close: Number.isFinite(closeValue) ? Number(closeValue.toFixed(2)) : null,
    high: Number.isFinite(highValue) ? Number(highValue.toFixed(2)) : null,
    closeAbove: null,
    highAbove: null,
  };
  if (result.ma20 !== null && result.close !== null) {
    result.closeAbove = result.close > result.ma20;
  }
  if (result.ma20 !== null && result.high !== null) {
    result.highAbove = result.high > result.ma20;
  }
  return result;
}
