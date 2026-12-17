#!/usr/bin/env node
/**
 * 通达信 · HJ10 底背离扫描（15 分钟级别）
 *
 * 判定口径（以 603578 三星新材 2026-10-08/09 为例）：
 *
 *   低点1  10-08 14:45  HJ10=10.37  收=13.78
 *   拐点1  10-08 15:00  HJ10=18.17  收=14.18   ← HJ10 比低点抬高，即成拐点
 *   低点2  10-09 11:30  HJ10=15.69  收=13.27
 *   拐点2  10-09 13:15  HJ10=16.22  收=13.38   ← HJ10 比低点抬高，即成拐点
 *
 *   判定：低点2.HJ10(15.69) > 低点1.HJ10(10.37)  → 指标抬高
 *         低点2.收盘(13.27)  < 低点1.收盘(13.78)  → 价格创新低
 *         两个低点 HJ10 都 < 25
 *         → 底背离成立
 *
 * 用法：
 *
 *   扫描全部 A 股（默认最近 30 个交易日）
 *     node hj-pivot-scanner.mjs
 *
 *   指定时间范围
 *     node hj-pivot-scanner.mjs --start=2026-10-01 --end=2026-11-06
 *
 *   只看某只股票
 *     node hj-pivot-scanner.mjs --code=sh603578 --start=2026-10-08 --end=2026-10-10
 *
 * 输出：控制台表格 + `hj-pivot-scan\result-<时间戳>.csv` + `hj-pivot-scan\latest.csv`
 *
 * @module dsh-tdx/app/hj-pivot-scanner
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { listLc5Files, readLc5As, readLc5AsRange, readDayFile } from './lc5-reader.js';
import { readdirSync } from 'node:fs';
import { resolvePeriod, periodNames } from './period.js';
import { classifySecurity, SECURITY_KIND, priceScale, kindLabel } from './security-type.js';
import { attachDailyContext } from './daily-context.js';
import { attachMultiPeriodState, isNegativeState, formatMultiState, STATE } from './multi-period-state.js';
import { buildXlsx } from './xlsx-writer.js';
import { detectDivergence } from './hj-pivot-scan.js';
import { backtestSignal, summarize } from './backtest.js';
import { loadNameMap } from './name-service.js';
import { fetchBarsConcurrently } from './live-source.js';
import { PERIOD } from './market-bars.js';
import { fetchBarsHybrid } from './hybrid-source.js';
import { formatStamp } from './time-format.js';
import { getHeapStatistics } from 'node:v8';

/** ETF 默认流动性门槛：近 20 期平均成交额 10 万元。 */
const DEFAULT_ETF_MIN_AMOUNT = 10 * 1e4;
/** 可转债默认流动性门槛：10 万元（转债成交额普遍远低于股票）。 */
const DEFAULT_BOND_MIN_AMOUNT = 10 * 1e4;
/** 指数默认流动性门槛：10 万元（指数按成分股成交额统计，量级更大）。 */
const DEFAULT_INDEX_MIN_AMOUNT = 10 * 1e4;

/**
 * 按标的类型取流动性门槛（单位：元）。
 *
 * 各类标的天差地别：股票日成交额动辄上亿，可转债常只有几十万，
 * 指数则是成分股合计。用同一个门槛会把转债/指数全部滤掉或全部放行。
 *
 * 优先级：专用参数 > 通用 --min-amount > 内置默认值。
 * 股票默认 0（不筛），保持历史行为不变。
 *
 * @param {string} kind SECURITY_KIND
 * @param {object} options
 * @returns {number}
 */
function minAmountFor(kind, options) {
  if (kind === SECURITY_KIND.ETF) {
    return options.etfMinAmount ?? options.minAmount ?? DEFAULT_ETF_MIN_AMOUNT;
  }
  if (kind === SECURITY_KIND.BOND) return options.bondMinAmount ?? DEFAULT_BOND_MIN_AMOUNT;
  if (kind === SECURITY_KIND.INDEX) return options.indexMinAmount ?? DEFAULT_INDEX_MIN_AMOUNT;
  return options.stockMinAmount ?? 0;
}

/**
 * 把四个品种开关（三态）解析成「要不要扫」的布尔值。
 *
 * 规则：
 *   · 某品种 = 'only' → 只扫该品种，股票和其它品种都不扫
 *   · 某品种 = 'yes'  → 在股票基础上加上该品种
 *   · 某品种 = 'no'   → 不扫（默认）
 *   · 股票未显式指定（null）→ 只要有任一种类用了 'only' 就不扫股票，否则扫
 *
 * 例：
 *   （不传）                                  → 只扫股票
 *   --include-bond=yes                        → 股票 + 可转债
 *   --include-bond=only                       → 只扫可转债
 *   --include-bond=yes --include-etf=yes      → 股票 + 可转债 + ETF
 *   --include-bond=only --include-etf=yes     → 可转债 + ETF（无股票）
 *   --include-stock=no --include-bond=yes     → 同 only 的效果
 *
 * @param {object} options
 * @returns {{stock: boolean, etf: boolean, bond: boolean, index: boolean}}
 */
export function resolveKinds(options) {
  const etf = options.includeETF ?? 'no';
  const bond = options.includeBond ?? 'no';
  const index = options.includeIndex ?? 'no';
  const stockMode = options.includeStock ?? null;

  // --include-stock=only → 真的只要股票
  if (stockMode === 'only') {
    return { stock: true, etf: false, bond: false, index: false };
  }

  const on = (mode) => mode === 'yes' || mode === 'only';
  const anyOtherOnly = [etf, bond, index].includes('only');

  // 股票：显式 yes/no 优先；否则只要有 other 用了 only 就排除
  const stock = stockMode === 'yes' ? true
    : stockMode === 'no' ? false
      : !anyOtherOnly;

  return { stock, etf: on(etf), bond: on(bond), index: on(index) };
}

/**
 * 把某一交易日的分钟 K 线聚合成「当日 bar」。
 *
 * 为什么需要：主站的「当日日线 bar」可能是几小时前的盘中快照。
 * 实测 sz300488 2026-12-04：15:01 扫描时主站返回的当日日线 bar 是
 * 上午 10:46 的状态（H=35.37 L=32.73 C≈33.37），真实收盘是 32.80。
 * 用它算出的日线 MACD 柱在「上升」→ 通过日线过滤；
 * 用真实收盘算却在「缩小」→ 被剔除。
 * 于是出现「盘中有信号、收盘后消失」。
 *
 * 5 分钟 K 线是自己聚合的、与信号同源，用它算当日日线 bar 才自洽。
 *
 * @param {object[]} bars 分钟 K 线（已按周期聚合，date 为 'YYYYMMDD' 字符串）
 * @param {string} date 目标日期
 * @returns {{date:string, open:number, high:number, low:number, close:number, amount:number, volume:number}|null}
 */
function aggregateDayBar(bars, date) {
  if (!date) return null;
  const target = String(date);
  let open = null;
  let high = -Infinity;
  let low = Infinity;
  let close = null;
  let amount = 0;
  let volume = 0;
  let count = 0;
  for (const b of bars) {
    if (String(b.date) !== target) continue;
    if (open === null) open = b.open;
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
    close = b.close;
    amount += b.amount ?? 0;
    volume += b.volume ?? 0;
    count += 1;
  }
  if (count === 0) return null;
  if (!(open > 0 && high > 0 && low > 0 && close > 0)) return null;
  return { date: target, open, high, low, close, amount, volume };
}

/** 默认通达信目录。 */
const DEFAULT_TDX_HOME = 'D:\\MyTools\\new_tdx';

/* --------------------------------------------------------------- 参数解析 */

/** 把 `2026-09-01` / `20260901` / `2026/09/01` 统一成 `YYYYMMDD`。 */
function normalizeDate(value) {
  if (!value) return null;
  const digits = String(value).replace(/[^\d]/g, '');
  return digits.length === 8 ? digits : null;
}

/**
 * 解析命令行。
 * @param {string[]} argv
 */
/**
 * 参数别名表：长名 + 短名 → 内部字段。
 *
 * 短名是为了手敲方便（--th=10 等价于 --threshold=10）。
 * 注意：无法识别的参数会直接报错，不再静默忽略——否则手滑写错一个参数，
 * 结果会悄悄按默认值跑，文件和内容都对不上。
 */
const OPTION_ALIASES = new Map([
  ['threshold', 'threshold'], ['th', 'threshold'],
  ['minpivots', 'minPivots'], ['min-pivots', 'minPivots'], ['mp', 'minPivots'],
  ['mingap', 'minGap'], ['min-gap', 'minGap'], ['gp', 'minGap'],
  ['mindown', 'minDownBars'], ['min-down', 'minDownBars'], ['md', 'minDownBars'],
  ['reboundcap', 'reboundCap'], ['rebound-cap', 'reboundCap'], ['rc', 'reboundCap'],
  ['minrise', 'minTotalRise'], ['min-rise', 'minTotalRise'], ['rise', 'minTotalRise'],
  ['mindrop', 'minDropPct'], ['min-drop', 'minDropPct'], ['drop', 'minDropPct'],
  ['min-up-days', 'minUpDays'], ['up-days', 'minUpDays'], ['updays', 'minUpDays'],
  ['min-hj10-delta', 'minHj10Delta'], ['hj10-delta', 'minHj10Delta'],
  ['min-macd-delta', 'minMacdDelta'], ['macd-delta', 'minMacdDelta'],
  ['max-signal-open', 'maxSignalOpen'], ['signal-open', 'maxSignalOpen'],
  ['start', 'startDate'],
  ['end', 'endDate'],
  ['tdx', 'tdxHome'],
  ['out', 'outDir'],
  ['limit', 'limit'],
  ['tail-count', 'tailCount'], ['tail', 'tailCount'],
  ['tail-bars', 'tailBars'], ['read-tail', 'tailBars'],
  ['gap-probe', 'gapProbeCount'], ['probe-count', 'gapProbeCount'],
  ['period', 'period'], ['p', 'period'],
  ['min-amount', 'minAmount'], ['liquidity', 'minAmount'],
  ['min-amount-etf', 'etfMinAmount'], ['etf-min-amount', 'etfMinAmount'],
  ['min-amount-bond', 'bondMinAmount'], ['bond-min-amount', 'bondMinAmount'],
  ['min-amount-index', 'indexMinAmount'], ['index-min-amount', 'indexMinAmount'],
  ['min-amount-stock', 'stockMinAmount'], ['stock-min-amount', 'stockMinAmount'],
  ['lookback', 'liquidityLookback'],
  ['concurrency', 'concurrency'], ['jobs', 'concurrency'],
  ['sort', 'sortBy'], ['order', 'sortBy'], ['sort-by', 'sortBy'],
  ['code', 'code'],
  ['market', 'markets'],
]);

/** 开关型参数（不带值）。 */
const FLAG_ALIASES = new Map([
  ['help', 'help'], ['h', 'help'],
  ['verbose', 'verbose'], ['v', 'verbose'],
  ['include-st', 'includeST'],
  ['no-dif', 'noDif'],
  ['live', 'live'],
  ['local', 'local'],
  ['include-etf', 'includeETF'], ['etf', 'includeETF'],
  ['include-bond', 'includeBond'], ['bond', 'includeBond'], ['可转债', 'includeBond'],
  ['include-index', 'includeIndex'], ['index', 'includeIndex'], ['指数', 'includeIndex'],
  ['strict-gap', 'strictGap'],
  ['stream', 'stream'], ['low-mem', 'stream'], ['流式', 'stream'],
  ['avoid-negative-state', 'avoidNegativeState'], ['avoid-bad-state', 'avoidNegativeState'],
  ['require-day-both-down', 'requireDayBothDown'], ['day-both-down', 'requireDayBothDown'],
  ['require-60hj10-down', 'require60Hj10Down'], ['60hj10-down', 'require60Hj10Down'],
  ['require-30macd-down', 'require30MacdDown'], ['30macd-down', 'require30MacdDown'],
  ['no-multi-period', 'noMultiPeriod'],
  ['daily-hj10-down', 'dailyHj10Down'],
  ['daily-macd-down', 'dailyMacdDown'],
  // 显式取消日线筛选（等价于 --daily-xxx-down=null）
  ['no-daily-hj10', 'noDailyHj10'], ['no-day-hj10', 'noDailyHj10'],
  ['no-daily-macd', 'noDailyMacd'], ['no-day-macd', 'noDailyMacd'],
  ['no-daily-filter', 'noDailyFilter'], ['no-day-filter', 'noDailyFilter'],
  ['hybrid', 'hybrid'],
]);

/** 参数说明，用于报错提示。 */
const KNOWN_OPTIONS_HINT = '--start --end --code --market --threshold/--th --min-down/--md '
  + '--rebound-cap/--rc --min-gap/--gp --min-rise --min-drop --min-pivots --no-dif '
  + '--include-st --tdx --out --limit --verbose';

export function parseArgs(argv) {
  const options = {
    tdxHome: DEFAULT_TDX_HOME,
    threshold: 25,
    minPivots: 2,
    minGap: 3,
    minDownBars: 2,
    reboundCap: 25,
    useDif: true,
    source: 'hybrid',
    period: '15',
    // 品种开关：三态 'no' | 'yes' | 'only'（默认只看股票）
    includeStock: null,   // null = 自动：没有 other 用 only 时才含股票
    includeETF: 'no',
    includeBond: 'no',
    includeIndex: 'no',
    minAmount: null,
    // 分品种流动性门槛（null = 用内置默认值：ETF/转债/指数 10 万，股票 0）
    etfMinAmount: null,
    bondMinAmount: null,
    indexMinAmount: null,
    stockMinAmount: 0,
    liquidityLookback: 20,
    concurrency: 5,
    tailCount: 16,
    // 只读 .lc5 尾部 N 根原始记录（0 = 读全部）
    //   扫单日时只需尾部几千根，实测读取+扫描从 36ms 降到 2ms
    //   hybrid 模式下同样生效（本地读尾部，再向主站补当天/缺口）
    tailBars: 0,
    // 缺口探测时向主站请求多少根（默认 400 ≈ 25 天 15 分钟线）
    //   盘中只看当天，不需要探测 25 天，传 80（≈5 天）可少传一半数据
    gapProbeCount: 400,
    strictGap: false,
    // 流式模式：边读边扫，不把全量 K 线留在内存（25 个月历史必需）
    stream: false,
    // 排序方式：'time'（默认，买入时间倒序）| 'drop'（跌幅降序）| 'score'（评级优先）
    sortBy: 'time',
    // 多周期状态：默认开启（attachMultiPeriodState）
    multiPeriod: true,
    // 剔除负面状态（日线 HJ10/MACD「上升减速」）
    //   实证：剔除后亏损率降 37~48%，收益 +1.27%，三年全部改善
    avoidNegativeState: false,
    // 以下三个是「正向筛选」，默认全关（避免信号过少）
    //   实证（25个月 3765 条信号，三年全部同向为正）：
    //   日线双降              保留47%  收益 6.19%→8.21%  C亏损 23.5%→10.9%
    //   日线双降 + 60分HJ10降减  保留31%  收益 →8.77%  C亏损 →10.5%  三年最小提升+1.76%
    //   日线双降 + 30分MACD降减  保留14%  收益 →10.01% C亏损 →5.8%
    requireDayBothDown: false,   // 要求 日线HJ10 = 下降减速 且 日线MACD = 下降减速
    require60Hj10Down: false,    // 另要求 60分HJ10 = 下降减速
    require30MacdDown: false,    // 另要求 30分MACD = 下降减速
    // 日线条件取值：null=不筛选（不传参数），true/false=按该条件筛选
    dailyHj10Down: null,
    dailyMacdDown: null,
    minTotalRise: 0,
    minDropPct: 0,
    minUpDays: 0,
    // 日线 Delta 安全阈值（两个指标分别设，因为量级差约 40 倍）
    //   用于规避「盘中信号收盘消失」——Delta 接近 0 时条件容易翻转
    //   HJ10Δ 典型 ±4，MACDΔ 典型 ±0.13
    //   null = 不过滤
    //   推荐：--min-hj10-delta=0.5  --min-macd-delta=0.01
    //   （实测：单独翻转率 0.09% / 0.45%，联合 0.32%，保留 78.5% 信号）
    minHj10Delta: null,
    minMacdDelta: null,
    // 信号新鲜度过滤：信号出现时相对当日开盘涨幅的上限（null = 不过滤）
    maxSignalOpen: null,
    startDate: null,
    endDate: null,
    markets: ['sh', 'sz', 'bj'],
    code: null,
    outDir: null,
    verbose: false,
    limit: null,
    includeST: false,
    help: false,
  };

  const errors = [];
  const applyValue = (field, value, rawArg) => {
    switch (field) {
      case 'threshold': options.threshold = Number(value); break;
      case 'minPivots': options.minPivots = Number(value); break;
      case 'minGap': options.minGap = Number(value); break;
      case 'minDownBars': options.minDownBars = Number(value); break;
      case 'reboundCap': options.reboundCap = Number(value); break;
      case 'minTotalRise': options.minTotalRise = Number(value); break;
      case 'minDropPct': options.minDropPct = Number(value); break;
      case 'minUpDays': options.minUpDays = Number(value); break;
      case 'minHj10Delta': options.minHj10Delta = Number(value); break;
      case 'minMacdDelta': options.minMacdDelta = Number(value); break;
      case 'maxSignalOpen': options.maxSignalOpen = Number(value); break;
      case 'startDate': options.startDate = normalizeDate(value); break;
      case 'endDate': options.endDate = normalizeDate(value); break;
      case 'tdxHome': options.tdxHome = value; break;
      case 'outDir': options.outDir = value; break;
      case 'limit': options.limit = Number(value); break;
      case 'tailCount': options.tailCount = Number(value); break;
      case 'tailBars': options.tailBars = Number(value); break;
      case 'gapProbeCount': options.gapProbeCount = Number(value); break;
      case 'period': options.period = String(value).toLowerCase(); break;
      case 'minAmount': options.minAmount = Number(value) * 1e4; break;
      // 分品种流动性门槛（单位：万元，与 --min-amount 一致）
      case 'etfMinAmount': options.etfMinAmount = Number(value) * 1e4; break;
      case 'bondMinAmount': options.bondMinAmount = Number(value) * 1e4; break;
      case 'indexMinAmount': options.indexMinAmount = Number(value) * 1e4; break;
      case 'stockMinAmount': options.stockMinAmount = Number(value) * 1e4; break;
      case 'liquidityLookback': options.liquidityLookback = Number(value); break;
      case 'concurrency': options.concurrency = Number(value); break;
      case 'sortBy': options.sortBy = String(value).trim().toLowerCase(); break;
      case 'code': options.code = String(value).trim(); break;
      case 'markets':
        options.markets = String(value).split(',').map((m) => m.trim().toLowerCase()).filter(Boolean);
        break;
      default: break;
    }
    if (value === '' || value === undefined) {
      errors.push(`参数 ${rawArg} 缺少取值`);
    }
  };

  for (const arg of argv) {
    // 支持 -v / -h 这类单横线开关
    if (arg === '-v' || arg === '-h') {
      if (arg === '-v') options.verbose = true;
      else options.help = true;
      continue;
    }
    if (!arg.startsWith('--')) {
      errors.push(`无法识别的参数: ${arg}（参数要以 -- 开头）`);
      continue;
    }
    const body = arg.slice(2);
    const equals = body.indexOf('=');
    const name = (equals >= 0 ? body.slice(0, equals) : body).toLowerCase();

    // 开关型：支持两种写法
    //   --include-etf（等于 true）
    //   --daily-hj10=true / --daily-hj10=false / --daily-hj10=null（显式赋值）
    const flag = FLAG_ALIASES.get(name);
    if (flag) {
      // ===== 品种开关：三态（no / yes / only）=====
      //   --include-bond=no     不考虑可转债（默认）
      //   --include-bond=yes    股票 + 可转债
      //   --include-bond=only   只扫可转债（排除股票和其它品种）
      // 不带 = 视为 yes（兼容旧写法 --include-bond）
      if (flag === 'includeETF' || flag === 'includeBond'
        || flag === 'includeIndex' || flag === 'includeStock') {
        const raw = equals >= 0 ? body.slice(equals + 1).trim().toLowerCase() : 'yes';
        let mode;
        if (raw === 'yes' || raw === 'true' || raw === '1' || raw === 'on' || raw === '') mode = 'yes';
        else if (raw === 'no' || raw === 'false' || raw === '0' || raw === 'off') mode = 'no';
        else if (raw === 'only' || raw === 'just' || raw === '仅') mode = 'only';
        else {
          errors.push(`参数 --${name} 的取值只能是 no / yes / only，收到: ${body.slice(equals + 1)}`);
          continue;
        }
        options[flag] = mode;
        continue;
      }

      // 解析取值：不带 = 视为 true；带 = 则要求 true/false/1/0，
      // 或者 null/none/off/all/-（表示「不筛选」，仅对三态参数有意义）
      let enabled = true;
      let isNull = false;
      if (equals >= 0) {
        const rawValue = body.slice(equals + 1).trim().toLowerCase();
        if (rawValue === 'true' || rawValue === '1' || rawValue === 'yes') enabled = true;
        else if (rawValue === 'false' || rawValue === '0' || rawValue === 'no') enabled = false;
        else if (rawValue === 'null' || rawValue === 'none' || rawValue === 'off'
          || rawValue === 'all' || rawValue === '-') {
          isNull = true;
        } else {
          errors.push(`参数 --${name} 的取值只能是 true / false / null，收到: ${body.slice(equals + 1)}`);
          continue;
        }
      }

      if (flag === 'help') options.help = enabled;
      else if (flag === 'verbose') options.verbose = enabled;
      else if (flag === 'includeST') options.includeST = enabled;
      else if (flag === 'strictGap') options.strictGap = enabled;
      else if (flag === 'stream') options.stream = enabled;
      else if (flag === 'avoidNegativeState') options.avoidNegativeState = enabled;
      else if (flag === 'requireDayBothDown') options.requireDayBothDown = enabled;
      else if (flag === 'require60Hj10Down') options.require60Hj10Down = enabled;
      else if (flag === 'require30MacdDown') options.require30MacdDown = enabled;
      else if (flag === 'noMultiPeriod') options.multiPeriod = !enabled;
      else if (flag === 'dailyHj10Down') options.dailyHj10Down = isNull ? null : enabled;
      else if (flag === 'dailyMacdDown') options.dailyMacdDown = isNull ? null : enabled;
      // 显式取消开关：--no-daily-hj10 / --no-daily-macd
      //   enabled=true 时清空该筛选；=false 时恢复默认（不改变）
      else if (flag === 'noDailyHj10') { if (enabled) options.dailyHj10Down = null; }
      else if (flag === 'noDailyMacd') { if (enabled) options.dailyMacdDown = null; }
      else if (flag === 'noDailyFilter') {
        if (enabled) { options.dailyHj10Down = null; options.dailyMacdDown = null; }
      }
      // 以下三个是「唯一数据源」型开关：=false 表示关掉该项
      else if (flag === 'noDif') options.useDif = !enabled;
      else if (flag === 'live') { if (enabled) options.source = 'live'; else if (options.source === 'live') options.source = 'hybrid'; }
      else if (flag === 'local') { if (enabled) options.source = 'local'; else if (options.source === 'local') options.source = 'hybrid'; }
      else if (flag === 'hybrid') { if (enabled) options.source = 'hybrid'; }
      continue;
    }

    // 取值型
    const field = OPTION_ALIASES.get(name);
    if (!field) {
      errors.push(`无法识别的参数: --${name}`);
      continue;
    }
    const value = equals >= 0 ? body.slice(equals + 1) : undefined;
    if (value === undefined) {
      errors.push(`参数 --${name} 需要用 = 给值，例如 --${name}=10`);
      continue;
    }
    applyValue(field, value, `--${name}`);
  }

  if (errors.length > 0) {
    options.errors = errors;
    options.errorHint = `可用参数：${KNOWN_OPTIONS_HINT}`;
  }
  return options;
}

/* ---------------------------------------------------------------- 输出 */

const EW = (text) => {
  let width = 0;
  for (const ch of String(text ?? '')) width += ch.codePointAt(0) > 0x2e80 ? 2 : 1;
  return width;
};
const pad = (text, width) => String(text ?? '') + ' '.repeat(Math.max(0, width - EW(text)));
const padR = (text, width) => ' '.repeat(Math.max(0, width - EW(text))) + String(text ?? '');

/**
 * 综合评级（双维度：价格跌幅 + 连涨天数）
 *
 * 两个维度都是「信号时刻已知」，无未来信息。
 *
 * 【价格跌幅%】
 *   = (末低点收盘价 − 首低点收盘价) / 首低点收盘价 × 100   （负值，越大越强）
 *
 * 【连涨天数】
 *   = 买入日 T 往前数，连续「当日收盘价 > 前一日收盘价」的天数
 *   连涨 1 天 = T-1 日收阳（止跌信号出现）
 *   连涨 0 天 = T-1 日收阴（下跌趋势未结束）
 *
 * 25 个月样本验证（2024-11 ~ 2026-11，3765 条）：
 *   T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 *   买入价 = 信号拐点那根 15 分钟 K 线的收盘价
 *
 *   跌幅≥2.24% 且 连涨1天 → 11.07%，胜率 99%（三年最差 9.74%）
 *   跌幅≥2.24% 但 连涨0天 → 4.33%，胜率 89%
 *   跌幅0.27~2.24% 且 连涨1天 → 6.10%
 *   其余                    → 2.09~4.64%
 */
export const GRADE_DEF = Object.freeze({
  S: '跌幅≥2.24% 且 连涨1天（实证 T+1最高收益 11.07%，胜率99%）',
  A: '跌幅≥2.24% 或 连涨1天',
  B: '跌幅<2.24% 且 连涨0天',
  DEEP_DROP: 2.24,
});

/**
 * 按「价格跌幅 + 连涨天数」双维度给出评级。
 *
 * @param {number} dropPct 价格跌幅%（负数）
 * @param {number} upDays 连涨天数
 * @returns {'S'|'A'|'B'}
 */
export function dropGrade(dropPct, upDays) {
  const absDrop = Math.abs(Number(dropPct));
  const days = Number(upDays);
  const hasDrop = Number.isFinite(absDrop) && absDrop >= GRADE_DEF.DEEP_DROP;
  const hasUp = Number.isFinite(days) && days === 1;
  if (hasDrop && hasUp) return 'S';
  if (hasDrop || hasUp) return 'A';
  return 'B';
}

/**
 * 日线 Delta 安全评价 —— 衡量「盘中看到的日线状态，收盘后是否还成立」
 *
 * ============================================================
 * ⚠️ 重要局限（必须知道）
 * ============================================================
 * 盘中扫描时，日线指标的 T 日值用「最新价」代入，收盘后会变。
 * 24~29 万交易日实测的双向偏差：
 *
 *   · 盘中判「达标」→ 收盘不达标（消失）：14.4%（14:45 时点）
 *   · 收盘「达标」→ 盘中判不达标（无中生有）：17.6%
 *
 * 也就是说，这个评价在盘中并不稳定。而且提高阈值没用——
 * 指标存在均值回归，盘中 Delta 越大，收盘下滑越多，翻转率反而上升。
 *
 * 实测各规则的「双向稳定分」：
 *   当前规则（HJ10Δ≥0.5 且 MACDΔ≥0.01）  稳定分 84.0
 *   改用 HJ10 绝对值（>20）               稳定分 99.6（但对收益无预测力 r=-0.056）
 *   双条件区间约束                         稳定分 65.6（更差）
 *
 * 结论：这个评价**仅适合盘后参考**（15:00 后扫描时偏差为 0%）。
 *      盘中扫描时请当作「粗略参考」，不要作为硬性过滤依据。
 *
 * ============================================================
 * 分档阈值（HJ10 与 MACD 量级差约 40 倍，必须分别设）
 * ============================================================
 *   HJ10Δ 典型 ±4，MACDΔ 典型 ±0.13
 *   HJ10Δ ≥ 0.5   → 收盘后仍达标的概率 91.2%（盘后口径）
 *   MACDΔ ≥ 0.01  → 收盘后仍达标的概率 86.0%（盘后口径）
 *
 * @param {object} dailyCompare compareDailyAt() 的返回值
 * @returns {{level: 'safe'|'warn'|'risk'|'na', text: string}}
 */
export function dailyDeltaEval(dailyCompare) {
  if (!dailyCompare) return { level: 'na', text: '-' };
  const hj = dailyCompare.hj10Delta;
  const md = dailyCompare.macdDelta;
  const hjOk = Number.isFinite(hj);
  const mdOk = Number.isFinite(md);
  if (!hjOk && !mdOk) return { level: 'na', text: '-' };

  // 各自独立判断是否达到安全线
  const hjSafe = hjOk && hj >= 0.5;
  const mdSafe = mdOk && md >= 0.01;
  const hjRisk = hjOk && hj < 0.2;
  const mdRisk = mdOk && md < 0.005;

  if (hjSafe && mdSafe) return { level: 'safe', text: '稳健' };
  if (hjRisk && mdRisk) return { level: 'risk', text: '临界' };
  // 只有一边达标，或都没达到安全线但也没到临界 → 一般
  if (hjSafe || mdSafe) return { level: 'warn', text: '一般' };
  if (hjRisk || mdRisk) return { level: 'risk', text: '临界' };
  return { level: 'warn', text: '一般' };
}

/** 评级转分数（用于综合排序）。 */
function gradeOf(hit) {
  const g = dropGrade(hit.priceDropPct, hit.upDays);
  return g === 'S' ? 3 : g === 'A' ? 2 : 1;
}

/**
 * 渲染结果表格。
 * @param {object[]} hits
 * @param {boolean} verbose
 */
export function renderTable(hits, verbose = false) {
  if (hits.length === 0) return '  （没有符合条件的股票）';
  const lines = [];
  lines.push(
    `${pad('#', 4)}${pad('代码', 10)}${pad('名称', 12)}`
    + `${pad('级别', 6)}${pad('低点数', 8)}${padR('HJ10', 18)}${padR('跌幅', 9)}${padR('买入价', 10)}${padR('距开盘', 10)}${padR('日线连跌', 10)}`
    + `${padR('连涨', 6)}${padR('日HJ10降', 10)}${padR('日MACD降', 10)}${padR('反转', 6)}  ${pad('买入时间', 18)}`,
  );
  lines.push('-'.repeat(164));
  hits.forEach((hit, index) => {
    const first = hit.chain[0].low;
    const last = hit.chain[hit.chain.length - 1].low;
    // 买入价 = 最后一个拐点的收盘价（看到拐点才能确认信号）
    const scale = hit.scale ?? 1;
    const buyPrice = hit.perf?.buyPrice;
    const buyText = Number.isFinite(buyPrice) ? (buyPrice * scale).toFixed(3) : '-';
    // 日线 HJ10 连跌天数
    const dailyText = Number.isFinite(hit.dailyDecline) ? `${hit.dailyDecline}天` : '-';
    // 日线指标：买入日 vs 前一交易日
    const dc = hit.dailyCompare;
    const hj10LowerText = dc?.hj10Lower === true ? '是' : dc?.hj10Lower === false ? '否' : '-';
    const macdLowerText = dc?.macdLower === true ? '是' : dc?.macdLower === false ? '否' : '-';
    const buyTime = hit.buyDatetime ?? last.datetime;
    lines.push(
      `${pad(String(index + 1), 4)}`
      + `${pad(`${hit.market}${hit.code}`, 10)}`
      + `${pad(hit.name || '-', 12)}`
      + `${pad(dropGrade(hit.priceDropPct, hit.upDays), 6)}`
      + `${pad(String(hit.chain.length), 8)}`
      + `${padR(`${first.hj10}→${last.hj10}`, 18)}`
      + `${padR(`${hit.priceDropPct.toFixed(2)}%`, 9)}`
      + `${padR(buyText, 10)}`
      + `${padR(Number.isFinite(hit.perf?.signalFromOpen)
        ? `${hit.perf.signalFromOpen > 0 ? '+' : ''}${hit.perf.signalFromOpen.toFixed(2)}%${hit.perf.signalFromOpen > 0 ? '!' : ''}`
        : '-', 10)}`
      + `${padR(dailyText, 10)}`
      + `${padR(Number.isFinite(hit.upDays) ? `${hit.upDays}天` : '-', 6)}`
      + `${padR(hj10LowerText, 10)}`
      + `${padR(macdLowerText, 10)}`
      + `${padR(dailyDeltaEval(dc).text, 6)}  `
      + `${pad(buyTime, 18)}`,
    );
    if (verbose) {
      for (const node of hit.chain) {
        const difText = node.low.dif === null || node.low.dif === undefined ? '' : ` DIF=${node.low.dif.toFixed(3)}`;
        lines.push(
          `      低点 ${pad(node.low.datetime, 18)} HJ10=${padR(node.low.hj10.toFixed(2), 7)}${pad(difText, 14)} 收=${padR((node.low.close * scale).toFixed(3), 8)}`
          + `  → 拐点 ${pad(node.turn.datetime, 18)} HJ10=${padR(node.turn.hj10.toFixed(2), 7)}`,
        );
      }
    }
  });
  return lines.join('\n');
}

/* ---------------------------------------------------------------- 周期数据 */

/**
 * 枚举某个市场、某个周期的所有可用标的文件。
 *
 * @param {string} tdxHome
 * @param {string} market sh/sz/bj
 * @param {object} period 周期定义
 * @param {{includeETF?: boolean}} [options] 是否包含 ETF
 */
export function listKlineFiles(tdxHome, market, period, options = {}) {
  const includeStock = options.includeStock ?? true;
  const includeETF = options.includeETF ?? false;
  const includeBond = options.includeBond ?? false;
  const includeIndex = options.includeIndex ?? false;

  /** 判断代码是否纳入。 */
  const accept = (code) => {
    const kind = classifySecurity(market, code);
    if (kind === SECURITY_KIND.STOCK) return includeStock;
    if (kind === SECURITY_KIND.ETF) return includeETF;
    if (kind === SECURITY_KIND.BOND) return includeBond;
    if (kind === SECURITY_KIND.INDEX) return includeIndex;
    return false;
  };

  if (period.source === 'day') {
    const dir = join(tdxHome, 'vipdoc', market, 'lday');
    let files;
    try {
      files = readdirSync(dir);
    } catch {
      return [];
    }
    const out = [];
    for (const fileName of files) {
      const match = /^[a-z]{2}(\d{6})\.day$/i.exec(fileName);
      if (!match) continue;
      if (!accept(match[1])) continue;
      out.push({
        market,
        code: match[1],
        file: join(dir, fileName),
        size: 1,
        kind: classifySecurity(market, match[1]),
      });
    }
    return out;
  }

  return listLc5Files(tdxHome, market)
    .filter((item) => accept(item.code))
    .map((item) => ({
      ...item,
      size: period.groupSize,
      kind: classifySecurity(market, item.code),
    }));
}

/**
 * 读本地文件，按周期聚合。
 *
 * @param {string} file
 * @param {object} period 周期定义
 * @param {number} [tailBars] 只读 .lc5 尾部 N 根原始记录（0/省略 = 全部）
 */
export function readKlineFile(file, period, tailBars = 0, startDate = null, endDate = null) {
  if (period.source === 'day') return readDayFile(file);
  // 有时间区间 + 指定了暖机根数 → 按区间裁剪（锚点为区间结束日期）
  if (tailBars > 0 && startDate && endDate) {
    return readLc5AsRange(file, period.groupSize, startDate, endDate, tailBars);
  }
  return readLc5As(file, period.groupSize);
}

/**
 * 流动性过滤：按最近 N 根 K 线的平均成交额筛选。
 *
 * 成交额单位是元。日线取最近 20 个交易日，分钟级取最近 N 根。
 * 只针对 ETF 生效（股票不筛，避免误杀），除非显式指定 --min-amount 用于全部标的。
 *
 * @param {object[]} bars K 线（升序）
 * @param {number} minAmount 日均成交额下限（元）
 * @param {number} lookback 取最近多少根
 * @returns {{pass: boolean, avgAmount: number}}
 */
export function checkLiquidity(bars, minAmount, lookback = 20) {
  if (!(minAmount > 0)) return { pass: true, avgAmount: Number.NaN };
  if (!bars || bars.length === 0) return { pass: false, avgAmount: 0 };
  const recent = bars.slice(-lookback);
  let total = 0;
  let counted = 0;
  for (const bar of recent) {
    const amount = Number(bar.amount);
    if (Number.isFinite(amount) && amount > 0) {
      total += amount;
      counted += 1;
    }
  }
  if (counted === 0) return { pass: false, avgAmount: 0 };
  const avgAmount = total / counted;
  return { pass: avgAmount >= minAmount, avgAmount };
}

/** A 股代码判定。 */
function isAShareCode(market, code) {
  if (market === 'sh') return /^(600|601|603|605|688|689)/.test(code);
  if (market === 'sz') return /^(000|001|002|003|300|301)/.test(code);
  if (market === 'bj') return /^(43\d|83\d|87\d|89\d|92\d)/.test(code);
  return false;
}

/* ---------------------------------------------------------------- 主流程 */

/**
 * 执行扫描。
 * @param {object} options
 */
export async function scan(options) {
  const startedAt = new Date();
  const log = (line) => process.stdout.write(`${line}\n`);

  const period = options.periodDef ?? resolvePeriod(options.period ?? '15');
  if (!period) {
    log(`  无法识别的周期：${options.period}（可用：${periodNames().join(' / ')}）`);
    return { hits: [], scanned: 0, skipped: 0 };
  }
  const periodLabel = period.label;

  log(`\nHJ10 底背离扫描（${periodLabel}）`);
  log(`  通达信目录：${options.tdxHome}`);
  log(`  口径：HJ10<${options.threshold} 的低点，连续 ≥${options.minPivots} 个，后低点 HJ10 抬高 + 收盘价新低`);

  // 候选池
  let candidates = [];
  if (options.code) {
    const match = /^([a-z]{2})(\d{6})$/i.exec(options.code);
    if (!match) {
      log(`  --code 格式错误，应为 sh603578 这种形式`);
      return { hits: [], scanned: 0, skipped: 0 };
    }
    const market = match[1].toLowerCase();
    // 显式指定代码时无条件支持（含 ETF），不受 --include-etf 限制
    const found = listKlineFiles(options.tdxHome, market, period, { includeETF: true })
      .find((f) => f.code === match[2]);
    if (!found) {
      log(`  找不到 ${options.code} 的 ${periodLabel} 数据`);
      return { hits: [], scanned: 0, skipped: 0 };
    }
    candidates = [found];
    log(`  只扫描：${options.code}（${kindLabel(found.kind ?? SECURITY_KIND.STOCK)}）`);
  } else {
    const kinds = resolveKinds(options);
    // 只扫某些品种时提示一下，避免"怎么没结果"的困惑
    if (!kinds.stock) {
      const names = [kinds.bond && '可转债', kinds.etf && 'ETF', kinds.index && '指数'].filter(Boolean);
      log(`  品种：仅 ${names.join(' + ') || '（空）'}（股票已排除）`);
    } else if (kinds.bond || kinds.etf || kinds.index) {
      const names = [kinds.bond && '可转债', kinds.etf && 'ETF', kinds.index && '指数'].filter(Boolean);
      log(`  品种：股票 + ${names.join(' + ')}`);
    }
    for (const market of options.markets) {
      candidates.push(...listKlineFiles(options.tdxHome, market, period, {
        includeStock: kinds.stock,
        includeETF: kinds.etf,
        includeBond: kinds.bond,
        includeIndex: kinds.index,
      }));
    }
    if (options.limit) candidates.splice(options.limit);
    for (const [kind, label] of [
      [SECURITY_KIND.ETF, '--include-etf'],
      [SECURITY_KIND.BOND, '--include-bond'],
      [SECURITY_KIND.INDEX, '--include-index'],
    ]) {
      const n = candidates.filter((c) => c.kind === kind).length;
      if (n > 0) {
        const threshold = minAmountFor(kind, options);
        log(`  其中 ${kindLabel(kind)} ${n} 只（${label}），流动性门槛 `
          + `${threshold > 0 ? `${(threshold / 1e4).toFixed(0)} 万元` : '不筛'}`);
      }
    }
  }

  // 未指定范围 → 最近 30 个交易日
  let startDate = options.startDate;
  const endDate = options.endDate;
  if (!startDate && !endDate && candidates.length > 0) {
    const probe = readKlineFile(candidates[0].file, period, options.tailBars ?? 0, options.startDate, options.endDate);
    const days = [...new Set(probe.map((b) => b.date))].sort();
    startDate = days[Math.max(0, days.length - 30)];
    log(`  未指定范围，自动取最近 30 个交易日：${startDate} 起`);
  }
  if (startDate || endDate) log(`  范围：${startDate ?? '最长'} ~ ${endDate ?? '最新'}`);
  if (options.minAmount > 0) {
    log(`  流动性过滤：ETF 近 ${options.liquidityLookback ?? 20} 期均价成交额 ≥ `
      + `${(options.minAmount / 1e4).toFixed(0)} 万元`);
  }
  log(`  候选标的：${candidates.length} 只`);
  // 提示堆上限：范围大（>3 个月）时全量 K 线可能超过默认 4GB
  const heapLimitMb = Math.round(getHeapStatistics().heap_size_limit / 1024 / 1024);
  log(`  堆上限：${heapLimitMb} MB`);
  if (heapLimitMb < 6000) {
    log('  ⚠️ 堆上限偏小：扫描超过 3 个月可能内存溢出（OOM）');
    log('     解决：用 node --max-old-space-size=8192 启动，或改用 HJ背离扫描.bat');
  }
  log('');

  const hits = [];
  let scanned = 0;
  let skipped = 0;
  let illiquid = 0;
  /** 未命中原因统计（用于解释 0 只结果） */
  const rejectReasons = new Map();
  /** 数据质量警告（缺口等），最后统一汇总输出 */
  const dataWarnings = [];
  const t0 = Date.now();

  // 数据源选择：
  //   hybrid（默认）本地历史 + 主站补当天
  //   live          全部从主站拉
  //   local         只读本地文件
  let liveBars = null;
  let dataSource = 'local';

  /**
   * 扫描单只股票，命中则把结果 push 进 hits。
   *
   * 提取成函数是为了支持「流式模式」：读完一只马上扫，数据用完即可丢弃，
   * 避免把所有股票的全量 K 线同时留在内存里（25 个月历史约需 20 GB）。
   *
   * @param {object} candidate
   * @param {object[]} bars
   * @returns {{scanned: boolean, illiquid: boolean}}
   */
  const scanOne = (candidate, bars) => {
    if (!bars || bars.length < 30) return { scanned: false, illiquid: false };
    // 流动性过滤：按标的类型取门槛（ETF/转债/指数有各自默认值，股票默认 0）
    const kind = candidate.kind ?? SECURITY_KIND.STOCK;
    const minAmount = minAmountFor(kind, options);
    if (minAmount > 0) {
      const liquidity = checkLiquidity(bars, minAmount, options.liquidityLookback ?? 20);
      if (!liquidity.pass) return { scanned: false, illiquid: true };
    }

    const result = detectDivergence(bars, {
      threshold: options.threshold,
      minPivots: options.minPivots,
      minGap: options.minGap,
      minDownBars: options.minDownBars,
      reboundCap: options.reboundCap,
      useDif: options.useDif,
      minHj10Rise: options.minHj10Rise ?? 0,
      minTotalRise: options.minTotalRise,
      minDropPct: options.minDropPct,
      startDate,
      endDate,
    });
    if (!result.matched) {
      const reason = result.reason ?? '未知原因';
      rejectReasons.set(reason, (rejectReasons.get(reason) ?? 0) + 1);
    }
    if (result.matched) {
      for (const match of result.matches ?? [{ chain: result.chain, buyIndex: result.chain[result.chain.length - 1].turnIndex }]) {
        const lastTurnIndex = match.buyIndex
          ?? match.chain[match.chain.length - 1].turnIndex;
        const perf = backtestSignal(bars, lastTurnIndex);
        hits.push({
          market: candidate.market,
          code: candidate.code,
          name: '',
          kind,
          scale: priceScale(kind),
          chain: match.chain,
          hj10Rise: match.hj10Rise ?? result.hj10Rise,
          priceDropPct: match.priceDropPct ?? result.priceDropPct,
          buyDatetime: match.buyDatetime
            ?? match.chain[match.chain.length - 1].turn.datetime,
          reason: result.reason,
          perf,
          // 当日日线 bar 由 5 分钟聚合，避免主站日线快照滞后导致过滤结论翻转
          dayBar: aggregateDayBar(bars, perf?.buyDate),
        });
      }
    }
    return { scanned: true, illiquid: false };
  };

  // ===== 流式模式（优先判断）：边读边扫，不保留全量 K 线 =====
  //   25 个月历史全量加载约需 20 GB，必须走这条路径
  if (options.stream && options.source === 'hybrid') {
    dataSource = 'hybrid-stream';
    const bySymbol = new Map(candidates.map((c) => [`${c.market}${c.code}`, c]));
    const streamTargets = candidates.map((candidate) => ({
      market: candidate.market === 'sh' ? 1 : candidate.market === 'sz' ? 0 : 2,
      code: candidate.code,
      symbol: `${candidate.market}${candidate.code}`,
      file: candidate.file,
    }));
    log(`  流式模式：边读边扫 ${streamTargets.length} 只（不保留全量 K 线）…`);
    const streamResult = await fetchBarsHybrid({
      targets: streamTargets,
      concurrency: options.concurrency ?? 5,
      tailCount: options.tailCount ?? Math.max(period.barsPerDay * 2, 16),
      category: period.tdxCategory,
      groupSize: period.source === 'day' ? null : period.groupSize,
      // 本地只读尾部 N 根（盘中看最近几十天足够），再向主站补当天/缺口
      localTailRecords: options.tailBars ?? 0,
      localStartDate: options.startDate ?? null,
      localEndDate: options.endDate ?? null,
      gapProbeCount: options.gapProbeCount ?? 400,
      // 扫描历史区间时不需要今天之后的数据，避免把「今天」误判成缺口
      cutoffDate: options.endDate,
      log,
      onBars: (target, bars) => {
        const candidate = bySymbol.get(target.symbol);
        if (!candidate) return;
        const r = scanOne(candidate, bars);
        if (r.illiquid) illiquid += 1;
        if (r.scanned) scanned += 1;
      },
    });
    log(`  流式扫完：扫描 ${scanned} 只，失败 ${streamResult.failed} 只，`
      + `耗时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
    // 流式模式已在回调里扫完，清空候选避免重复扫描
    candidates.length = 0;
  }

  if (options.source === 'hybrid' && !options.stream) {
    dataSource = 'hybrid';
    const targets = candidates.map((candidate) => ({
      market: candidate.market === 'sh' ? 1 : candidate.market === 'sz' ? 0 : 2,
      code: candidate.code,
      symbol: `${candidate.market}${candidate.code}`,
      file: candidate.file,
    }));
    log(`  混合模式：本地历史 + 主站补当天（${targets.length} 只，${periodLabel}）…`);
    const fetched = await fetchBarsHybrid({
      targets,
      concurrency: options.concurrency ?? 5,
      tailCount: options.tailCount ?? Math.max(period.barsPerDay * 2, 16),
      category: period.tdxCategory,
      groupSize: period.source === 'day' ? null : period.groupSize,
      localTailRecords: options.tailBars ?? 0,
      localStartDate: options.startDate ?? null,
      localEndDate: options.endDate ?? null,
      gapProbeCount: options.gapProbeCount ?? 400,
      // 扫描历史区间时不需要今天之后的数据，避免把「今天」误判成缺口
      cutoffDate: options.endDate,
      log,
    });
    liveBars = fetched.results;
    log(`  数据就绪：${liveBars.size} 只（含本地历史 ${fetched.localOnly + fetched.merged} 只，`
      + `其中补了实时 ${fetched.merged} 只），耗时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);

    // 缺口处理报告
    const gap = fetched.gap;
    if (gap) {
      if (gap.filled > 0) {
        log(`  ✅ 自动补齐缺口：${gap.filled} 只股票，缺失日期 ${gap.missingDates.join('、')}`);
        for (const sample of gap.samples) log(`     ${sample}`);
      }
      if (gap.missingDates.length > 0 && gap.filled === 0) {
        log(`  ⚠️ 检测到数据缺口但未能补齐：${gap.missingDates.join('、')}`);
        log(`     部分股票的历史不连续，指标可能失真，建议先做盘后数据下载`);
        dataWarnings.push(`数据缺口未补齐：${gap.missingDates.join('、')}`);
      }
      if (gap.filled > 0) {
        dataWarnings.push(`已自动补齐缺口：${gap.missingDates.join('、')}（${gap.filled} 只）`);
      }
    }
    if (options.strictGap && gap && gap.missingDates.length > 0 && gap.filled === 0) {
      log('  --strict-gap 已开启：数据缺口未补齐，终止扫描');
      return { hits: [], scanned: 0, skipped: 0 };
    }
  } else if (options.source === 'live') {
    dataSource = 'live';
    const targets = candidates.map((candidate) => ({
      market: candidate.market === 'sh' ? 1 : candidate.market === 'sz' ? 0 : 2,
      code: candidate.code,
      symbol: `${candidate.market}${candidate.code}`,
    }));
    log(`  正在从行情主站实时拉取 ${targets.length} 只股票的 ${periodLabel} K 线…`);
    const fetched = await fetchBarsConcurrently({
      targets,
      concurrency: options.concurrency ?? 5,
      count: options.liveCount ?? Math.max(period.barsPerDay * 76, 400),
      category: period.tdxCategory,
      log,
    });
    liveBars = fetched.results;
    log(`  实时数据就绪：成功 ${liveBars.size} 只，失败 ${fetched.failed} 只，`
      + `耗时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  }



  let progressDone = 0;
  for (const candidate of candidates) {
    // 进度日志：每 500 只报一次（--local 模式没有网络进度，需要这个）
    progressDone += 1;
    if (progressDone % 500 === 0) {
      log(`  扫描进度 ${progressDone}/${candidates.length}`
        + `（原始命中 ${hits.length} 只，无数据 ${skipped} 只，`
        + `耗时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
    }
    let bars;
    if (liveBars) {
      bars = liveBars.get(`${candidate.market}${candidate.code}`);
      if (!bars || bars.length === 0) {
        skipped += 1;
        continue;
      }
    } else {
      try {
        bars = readKlineFile(candidate.file, period, options.tailBars ?? 0, options.startDate, options.endDate);
      } catch {
        skipped += 1;
        continue;
      }
    }
    if (bars.length < 30) {
      skipped += 1;
      continue;
    }
    // 流动性过滤：按标的类型取门槛（ETF/转债/指数有各自默认值，股票默认 0）
    const kind = candidate.kind ?? SECURITY_KIND.STOCK;
    const minAmount = minAmountFor(kind, options);
    if (minAmount > 0) {
      const liquidity = checkLiquidity(bars, minAmount, options.liquidityLookback ?? 20);
      if (!liquidity.pass) {
        illiquid += 1;
        continue;
      }
    }

    const result = detectDivergence(bars, {
      threshold: options.threshold,
      minPivots: options.minPivots,
      minGap: options.minGap,
      minDownBars: options.minDownBars,
      reboundCap: options.reboundCap,
      useDif: options.useDif,
      minHj10Rise: options.minHj10Rise ?? 0,
      minTotalRise: options.minTotalRise,
      minDropPct: options.minDropPct,
      startDate,
      endDate,
    });
    scanned += 1;
    if (!result.matched) {
      // 统计未命中的原因，便于判断是「本来就没有」还是「参数太严」
      const reason = result.reason ?? '未知原因';
      rejectReasons.set(reason, (rejectReasons.get(reason) ?? 0) + 1);
    }
    if (result.matched) {
      // 每个买点输出一条记录：同一只股票在范围内多次出现买点就输出多行
      for (const match of result.matches ?? [{ chain: result.chain, buyIndex: result.chain[result.chain.length - 1].turnIndex }]) {
        const lastTurnIndex = match.buyIndex
          ?? match.chain[match.chain.length - 1].turnIndex;
        const perf = backtestSignal(bars, lastTurnIndex);
        hits.push({
          market: candidate.market,
          code: candidate.code,
          name: '',
          kind,
          scale: priceScale(kind),
          chain: match.chain,
          hj10Rise: match.hj10Rise ?? result.hj10Rise,
          priceDropPct: match.priceDropPct ?? result.priceDropPct,
          buyDatetime: match.buyDatetime
            ?? match.chain[match.chain.length - 1].turn.datetime,
          reason: result.reason,
          perf,
          // 当日日线 bar 由 5 分钟聚合，避免主站日线快照滞后导致过滤结论翻转
          dayBar: aggregateDayBar(bars, perf?.buyDate),
        });
      }
    }
  }

  log(`  已扫描 ${scanned} 只（跳过 ${skipped} 只无数据`
    + `${illiquid > 0 ? `，${illiquid} 只流动性不足` : ''}），耗时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);

  // 补名称
  const outDir = options.outDir ?? join(process.cwd(), 'hj-pivot-scan');
  if (hits.length > 0) {
    const nameMap = await loadNameMap({
      cacheFile: join(outDir, 'names.json'),
      tdxHome: options.tdxHome,
      log,
      refresh: false,
      fetchFromServer: async () => {
        const { MarketDataClient } = await import('./market-data.js');
        const client = new MarketDataClient({ log });
        try {
          await client.connect();
          const items = [];
          for (const [id, marketCode] of [[1, 'sh'], [0, 'sz'], [2, 'bj']]) {
            try {
              const list = await client.fetchListPages(id);
              for (const item of list) items.push({ market: marketCode, code: item.code, name: item.name });
            } catch (error) {
              log(`  ${marketCode} 名称获取失败：${error.message}`);
            }
          }
          return items;
        } finally {
          await client.disconnect();
        }
      },
    });
    for (const hit of hits) hit.name = nameMap.get(`${hit.market}${hit.code}`) ?? '';
  }

  // 大周期背景：日线 HJ10 / MACD（用来看大周期方向对小周期信号的影响）
  //
  // 关键：本地 .day 常常缺当天（通达信收盘后不一定立刻写盘）。
  // 如果买入日是今天而本地日线只到昨天，指标会静默回退到昨天、方向可能是反的。
  // 所以先检测滞后，需要时从主站补最近几根日线再算。
  let dailyTails = null;
  let dailyLagCount = 0;
  if (hits.length > 0) {
    const { loadDailyBars, mergeDailyBars, localDailyLastDate } = await import('./daily-context.js');
    // 找出「买入日晚于本地日线最后日期」的股票
    const lagging = new Map();
    for (const hit of hits) {
      const buyDate = hit.perf?.buyDate;
      if (!buyDate) continue;
      const symbol = `${hit.market}${hit.code}`;
      if (lagging.has(symbol)) continue;
      const lastDate = localDailyLastDate(options.tdxHome, hit.market, hit.code);
      if (!lastDate || lastDate < buyDate) {
        lagging.set(symbol, { market: hit.market, code: hit.code, buyDate });
      }
    }

    if (lagging.size > 0) {
      dailyLagCount = lagging.size;
      log(`  日线数据滞后：${lagging.size} 只股票的本地日线不含买入日，正在从主站补齐…`);
      const targets = [...lagging.entries()].map(([symbol, info]) => ({
        market: info.market === 'sh' ? 1 : info.market === 'sz' ? 0 : 2,
        code: info.code,
        symbol,
      }));
      try {
        const fetched = await fetchBarsConcurrently({
          targets,
          category: PERIOD.DAY,
          count: 10,
          concurrency: 5,
        });
        dailyTails = fetched.results;
        let patched = 0;
        for (const [symbol, bars] of dailyTails) {
          const info = lagging.get(symbol);
          if (!info) continue;
          const local = loadDailyBars(options.tdxHome, info.market, info.code);
          const merged = mergeDailyBars(local, bars);
          // 补齐后能覆盖买入日才算成功
          if (merged.length > 0 && merged[merged.length - 1].date >= info.buyDate) patched += 1;
        }
        log(`  日线补齐完成：${patched}/${lagging.size} 只已覆盖买入日`);
        if (patched < lagging.size) {
          dataWarnings.push(`日线补齐不完整：${lagging.size - patched} 只仍缺买入日数据`);
        }
      } catch (error) {
        log(`  ⚠️ 日线补齐失败（将使用本地数据，可能滞后）：${error.message}`);
        dataWarnings.push('日线数据滞后且补齐失败');
        dailyTails = null;
      }
    }
  }

  attachDailyContext(hits, options.tdxHome, { dailyTails: dailyTails ?? undefined });

  // 多周期状态（30/60/120分钟 + 日线的 HJ10/MACD 四象限）
  //   实证：日线「上升减速」时持一天亏损率 47~54%（基准 23.5%）
  //   需要读命中股票的 .lc5 做聚合，成本与命中数成正比
  if (hits.length > 0 && options.multiPeriod !== false) {
    try {
      attachMultiPeriodState(hits, {
        tdxHome: options.tdxHome,
        readLc5As: (file, groupSize) => readLc5As(file, groupSize),
        // 传入主站补的日线，避免「本地日线缺当天」导致日线状态为空
        dailyTails: dailyTails ?? null,
      });
    } catch (error) {
      log(`  ⚠️ 多周期状态计算失败：${error.message}`);
    }
  }

  // 剔除负面状态：日线 HJ10 或 MACD 出现「上升减速」
  let filteredByState = 0;
  if (hits.length > 0 && options.avoidNegativeState) {
    const before = hits.length;
    const keptState = hits.filter((hit) => !isNegativeState(hit).hit);
    filteredByState = before - keptState.length;
    hits.length = 0;
    hits.push(...keptState);
  }

  // 正向筛选：多周期「下降减速」组合（默认全关，避免信号过少）
  //   实证（3765 条，2024-11~2026-11，三年全部同向为正）：
  //     日线双降             保留 47.2%  收益→8.21%  C亏损→10.9%
  //     日线双降+60分HJ10降减  保留 31.1%  收益→8.77%  C亏损→10.5%
  //     日线双降+30分MACD降减  保留 14.3%  收益→10.01% C亏损→5.8%
  let filteredByPositive = 0;
  const wantDayBothDown = options.requireDayBothDown
    || options.require60Hj10Down
    || options.require30MacdDown;   // 后两个参数隐含要求日线双降
  if (hits.length > 0 && wantDayBothDown) {
    const before = hits.length;
    const keptPos = hits.filter((hit) => {
      const ms = hit.multiState;
      if (!ms) return false;   // 没有状态数据时剔除（无法判断）
      const dayHj = ms.hj10?.Day;
      const dayMacd = ms.macd?.Day;
      if (dayHj !== STATE.FALL_DECEL || dayMacd !== STATE.FALL_DECEL) return false;
      if (options.require60Hj10Down && ms.hj10?.['60'] !== STATE.FALL_DECEL) return false;
      if (options.require30MacdDown && ms.macd?.['30'] !== STATE.FALL_DECEL) return false;
      return true;
    });
    filteredByPositive = before - keptPos.length;
    hits.length = 0;
    hits.push(...keptPos);
  }

  // 日线条件筛选：null=不筛选，true=只要该条件成立，false=只要该条件不成立
  let filteredByDaily = 0;
  const hasDailyFilter = options.dailyHj10Down !== null || options.dailyMacdDown !== null;
  if (hasDailyFilter) {
    const before = hits.length;
    const kept2 = hits.filter((hit) => {
      const dc = hit.dailyCompare;
      if (options.dailyHj10Down !== null) {
        if (dc?.hj10Lower !== options.dailyHj10Down) return false;
      }
      if (options.dailyMacdDown !== null) {
        if (dc?.macdLower !== options.dailyMacdDown) return false;
      }
      return true;
    });
    filteredByDaily = before - kept2.length;
    hits.length = 0;
    hits.push(...kept2);
  }

  // 日线 Delta 安全阈值：规避「盘中信号收盘消失」
  //   Delta = 日线指标当日值 − 前一日值
  //   Delta 接近 0 时，收盘价轻微变化就会让条件翻转
  //   HJ10Δ 与 MACDΔ 量级差约 40 倍，必须分别设阈值：
  //     HJ10Δ  典型 ±4    推荐阈值 0.5
  //     MACDΔ  典型 ±0.13 推荐阈值 0.01
  //   实测（14:45）：HJ10Δ≥0.5 翻转率 0.09%，MACDΔ≥0.01 翻转率 0.45%，
  //                 两者同时达标 0.32%，保留 78.5% 信号
  let filteredByDelta = 0;
  const hj10Th = Number.isFinite(options.minHj10Delta) ? options.minHj10Delta : null;
  const macdTh = Number.isFinite(options.minMacdDelta) ? options.minMacdDelta : null;
  if (hj10Th !== null || macdTh !== null) {
    const before = hits.length;
    const keptD = hits.filter((hit) => {
      const dc = hit.dailyCompare;
      if (!dc) return true;   // 数据缺失时保留（不因缺数据误杀）
      // HJ10Δ 检查
      if (hj10Th !== null) {
        const v = dc.hj10Delta;
        if (Number.isFinite(v) && v < hj10Th) return false;
      }
      // MACDΔ 检查
      if (macdTh !== null) {
        const v = dc.macdDelta;
        if (Number.isFinite(v) && v < macdTh) return false;
      }
      return true;
    });
    filteredByDelta = before - keptD.length;
    hits.length = 0;
    hits.push(...keptD);
  }

  // 连涨天数过滤（实证：连涨天数越少，日内回落概率越高）
  //   连涨 0 天  → 尾盘亏钱概率 66.9%
  //   连涨 ≥3 天 → 29.9%（基准 50.3%）
  let filteredByUpDays = 0;
  if (options.minUpDays > 0) {
    const before = hits.length;
    const kept3 = hits.filter((hit) => (hit.upDays ?? 0) >= options.minUpDays);
    filteredByUpDays = before - kept3.length;
    hits.length = 0;
    hits.push(...kept3);
  }

  // 信号新鲜度过滤：信号出现时股价相对当日开盘已涨多少
  //   实证：信号出现时仍在下跌（<0%）→ T+1 平均 7.09%，≥3% 占 87%
  //         信号出现时已涨 3~5%          → T+1 平均 2.78%，≥3% 占 30%
  let filteredByFresh = 0;
  if (options.maxSignalOpen !== null && Number.isFinite(options.maxSignalOpen)) {
    const before = hits.length;
    const kept4 = hits.filter((hit) => {
      const v = hit.perf?.signalFromOpen;
      if (!Number.isFinite(v)) return true;   // 数据缺失时保留
      return v <= options.maxSignalOpen;
    });
    filteredByFresh = before - kept4.length;
    hits.length = 0;
    hits.push(...kept4);
  }

  // ST 过滤
  const beforeFilter = hits.length;
  const kept = options.includeST ? hits : hits.filter((hit) => !/ST|\*|退/.test(hit.name ?? ''));
  hits.length = 0;
  hits.push(...kept);

  // 排序：默认按买入时间倒序（最近的买点在最前）
  //   --sort=drop  改为按价格跌幅降序（跌幅越大越靠前，实证最稳的因子）
  //   --sort=score 综合评分（跌幅评级 + 新鲜度）
  if (options.sortBy === 'drop') {
    hits.sort((a, b) => (a.priceDropPct - b.priceDropPct));
  } else if (options.sortBy === 'score') {
    hits.sort((a, b) => gradeOf(b) - gradeOf(a) || (a.priceDropPct - b.priceDropPct));
  } else {
    hits.sort((a, b) => {
      const buyA = a.buyDatetime ?? a.chain[a.chain.length - 1].turn.datetime;
      const buyB = b.buyDatetime ?? b.chain[b.chain.length - 1].turn.datetime;
      if (buyA !== buyB) return buyA < buyB ? 1 : -1;
      return (b.chain.length - a.chain.length) || (b.hj10Rise - a.hj10Rise);
    });
  }

  const stockCount = new Set(hits.map((hit) => `${hit.market}${hit.code}`)).size;
  log(`\n  符合条件：${hits.length} 条记录（${stockCount} 只标的）`);
  if (hasDailyFilter) {
    const conditions = [];
    if (options.dailyHj10Down !== null) {
      conditions.push(`日线HJ10${options.dailyHj10Down ? '下降' : '不下降'}`);
    }
    if (options.dailyMacdDown !== null) {
      conditions.push(`日线MACD柱${options.dailyMacdDown ? '缩小' : '不缩小'}`);
    }
    log(`  （日线条件：${conditions.join(' + ')}；过滤掉 ${filteredByDaily} 只）`);
  }
  if (!options.includeST && beforeFilter > hits.length) {
    log(`  （已过滤 ${beforeFilter - hits.length} 只 ST/退市股，加 --include-st 可保留）`);
  }
  if (filteredByUpDays > 0) {
    log(`  （连涨条件：连涨 ≥${options.minUpDays} 天；过滤掉 ${filteredByUpDays} 只）`);
  }
  if (hj10Th !== null || macdTh !== null) {
    const parts = [];
    if (hj10Th !== null) parts.push(`HJ10Δ ≥ ${hj10Th}`);
    if (macdTh !== null) parts.push(`MACDΔ ≥ ${macdTh}`);
    log(`  （日线Delta阈值：${parts.join(' + ')}；过滤掉 ${filteredByDelta} 只）`);
  }
  if (filteredByFresh > 0) {
    log(`  （新鲜度条件：信号距开盘 ≤${options.maxSignalOpen}%；过滤掉 ${filteredByFresh} 只）`);
  }
  if (filteredByState > 0) {
    log(`  （剔除负面状态：日线HJ10或MACD=上升减速；过滤掉 ${filteredByState} 只）`);
  }
  if (wantDayBothDown) {
    const parts = ['日线HJ10降减', '日线MACD降减'];
    if (options.require60Hj10Down) parts.push('60分HJ10降减');
    if (options.require30MacdDown) parts.push('30分MACD降减');
    log(`  （正向筛选：${parts.join(' + ')}；过滤掉 ${filteredByPositive} 只）`);
  }

  // 跌幅评级分布（实证：跌幅是最稳定的因子，S 级收益最高）
  if (hits.length > 0) {
    const gradeCount = { S: 0, A: 0, B: 0 };
    for (const hit of hits) gradeCount[dropGrade(hit.priceDropPct, hit.upDays)] += 1;
    const parts = [];
    for (const g of ['S', 'A', 'B']) {
      if (gradeCount[g] > 0) parts.push(`${g}=${gradeCount[g]}`);
    }
    log(`  （综合评级：${parts.join('  ')}；S级=${GRADE_DEF.S}）`);
  }
  log('');
  log(renderTable(hits, options.verbose));

  // 收益统计
  const stats = summarize(hits.map((hit) => hit.perf).filter(Boolean));
  log('');
  log(renderStats(stats));

  // T+1/T+2 缺数据提示：信息本身算不出来，要让用户知道原因，而不是以为出错
  if (hits.length > 0) {
    const noT1 = hits.filter((hit) => !Number.isFinite(hit.perf?.t1)).length;
    const noT2 = hits.filter((hit) => !Number.isFinite(hit.perf?.t2)).length;
    if (noT1 > 0 || noT2 > 0) {
      log('');
      if (noT1 > 0) log(`  ⚠️ ${noT1}/${hits.length} 条信号的 T+1 收益为空`);
      if (noT2 > 0) log(`  ⚠️ ${noT2}/${hits.length} 条信号的 T+2 收益为空`);
      log('     原因：买入日之后没有可用的 K 线（多半是扫描结束日 = 数据最后一天）');
      log('     处理：先补全数据（补全5分钟数据.bat）或把 --end 往前挪几个交易日');
    }
  }

  // 按日线连跌天数分组，观察大周期影响
  const dailyBreakdown = renderDailyBreakdown(hits);
  if (dailyBreakdown) {
    log('');
    log(dailyBreakdown);
  }

  // 按买入日指标状态分组
  const metricBreakdown = renderMetricBreakdown(hits);
  if (metricBreakdown) {
    log('');
    log(metricBreakdown);
  }

  // 落盘：同时生成 CSV（便于程序处理）和 XLSX（WPS/Excel 直接打开，列宽已设好）
  if (hits.length > 0) {
    await mkdir(outDir, { recursive: true });
    const baseName = buildFileBaseName(options, startDate, endDate);
    const resultCsv = join(outDir, `${baseName}.csv`);
    const statsCsv = join(outDir, `${baseName}_统计.csv`);
    const resultXlsx = join(outDir, `${baseName}.xlsx`);

    await writeFile(resultCsv, toCsv(hits), 'utf8');
    await writeFile(statsCsv, toStatsCsv(hits, stats, options, startDate, endDate), 'utf8');

    // XLSX：日期列设为文本（避免 #### ）、数值右对齐、百分比带 %
    try {
      const rows = buildResultRows(hits);
      const xlsxBuffer = buildXlsx({
        sheets: [{
          title: '选股结果',
          header: RESULT_COLUMNS.header,
          rows,
          meta: { numeric: RESULT_COLUMNS.numeric, percent: RESULT_COLUMNS.percent },
          freeze: true,
          autoFilter: true,
        }],
      });
      await writeFile(resultXlsx, xlsxBuffer);
      log(`\n  选股结果：${resultXlsx}  ← 用 WPS/Excel 打开，列宽已设好`);
    } catch (error) {
      log(`\n  ⚠️ XLSX 生成失败（CSV 不受影响）：${error.message}`);
      log(`  选股结果：${resultCsv}`);
    }
    log(`  CSV 版本：${resultCsv}`);
    log(`  收益统计：${statsCsv}`);
  }

  return { hits, stats, scanned, skipped, startDate, endDate, startedAt };
}

/**
 * 用指令参数拼文件名。
 * 例：hj_20261008_20261106_md2_rc25_mr0_md0p0
 */
/**
 * 用指令参数拼文件名。
 *
 * 每个参数都带上完整的短名标识，便于一眼看出跑的什么配置：
 *   hj_20260716-20261106_th10_md1_rc15_nodif_gp3
 *   └ 日期范围 ┘      └阈值┘└连跌┘└反弹上限┘└DIF┘└间隔┘
 */
export function buildFileBaseName(options, startDate, endDate) {
  const parts = ['hj'];
  const rangeStart = startDate ?? 'all';
  parts.push(endDate ? `${rangeStart}-${endDate}` : rangeStart);
  if (options.code) parts.push(options.code);
  if (options.markets && options.markets.length < 3 && !options.code) {
    parts.push(options.markets.join('+'));
  }
  // 周期：15 分钟是默认值，其它级别显式标出
  const periodKey = options.periodDef?.key ?? options.period ?? '15';
  parts.push(periodKey === 'day' ? 'day' : `p${periodKey}`);
  parts.push(`th${options.threshold}`);
  parts.push(`md${options.minDownBars}`);
  parts.push(`rc${options.reboundCap}`);
  parts.push(options.useDif ? 'dif' : 'nodif');
  parts.push(`gp${options.minGap}`);
  if (options.minPivots !== 2) parts.push(`mp${options.minPivots}`);
  if (options.minTotalRise > 0) parts.push(`rise${options.minTotalRise}`);
  if (options.minDropPct > 0) parts.push(`drop${String(options.minDropPct).replace('.', 'p')}`);
  if (options.includeST) parts.push('st');
  // 日线过滤条件：不传不标记，true/false 分别记为 1/0
  if (options.dailyHj10Down !== null && options.dailyHj10Down !== undefined) {
    parts.push(`dh${options.dailyHj10Down ? 1 : 0}`);
  }
  if (options.dailyMacdDown !== null && options.dailyMacdDown !== undefined) {
    parts.push(`dm${options.dailyMacdDown ? 1 : 0}`);
  }
  return parts.join('_');
}

/**
 * 生成参数的完整文字描述，用于统计文件。
 *
 * 每个参数写清楚「名称 + 当前值 + 默认值」，方便日后回看当时的配置。
 */
export function describeParams(options, startDate, endDate) {
  const rows = [
    ['K线周期', options.periodDef?.label ?? `${options.period ?? '15'}分钟`],
    ['时间范围', endDate ? `${startDate ?? '最早'} ~ ${endDate}` : `${startDate ?? '最近30个交易日'} ~ 最新`],
    ['市场', options.code ? `单只 ${options.code}` : (options.markets ?? ['sh', 'sz', 'bj']).join('/')],
    ['HJ10低点阈值', `${options.threshold}（低于此值的点才作低点）`],
    ['左侧连跌根数', `${options.minDownBars}（小于此值视为抖动，跳过）`],
    ['反弹上限', `${options.reboundCap}（两低点之间 HJ10 涨过此值即算已反弹）`],
    ['DIF条件', options.useDif ? '开启（前低点DIF < 后低点DIF）' : '关闭（--no-dif）'],
    ['相邻低点最小间隔', `${options.minGap} 根（每根 ${options.periodDef?.label ?? (options.period ?? "15") + "分钟"}）`],
    ['最少低点数', `${options.minPivots}`],
    ['整链HJ10最小抬升', options.minTotalRise > 0 ? `${options.minTotalRise}` : '不限制'],
    ['整链最小跌幅', options.minDropPct > 0 ? `${options.minDropPct}%` : '不限制'],
    ['ST股', options.includeST ? '包含' : '排除'],
  ];
  return rows;
}

/** 结果转 CSV（含买入与 T+0/T+1/T+2 收益）。 */
/** 选股结果的列定义（表头 + 类型标记，供 CSV 与 XLSX 共用）。 */
export const RESULT_COLUMNS = Object.freeze({
  header: [
    // ── 关键判断位 ──
    '代码', '名称', '类型', '跌幅评级', '连涨天数', '反转评价', '负面状态',
    '买入价', '买入时间', '低点数', '首个低点', '末个低点', '信号距开盘%', '信号距昨收%',
    // ── 背离链与日线指标 ──
    '首HJ10', '首DIF', '首收盘',
    '末HJ10', '末DIF', '末收盘',
    'HJ10抬高', '价格跌幅%', '日线HJ10_T',
    '日线HJ10_T1', '日线HJ10_T减T1', '日线HJ10_T1vsT2下降',
    '日线HJ10连跌天数', '日线MACD_T', '日线MACD_T1',
    '日线MACD_T减T1', '日线MACD_T1vsT2缩小',
    // ── 均线 + 多周期四象限状态 ──
    'T日收盘>20日线', 'T日最高>20日线', '30分HJ10态', '30分MACD态',
    '60分HJ10态', '60分MACD态', '120分HJ10态', '120分MACD态',
    '日线HJ10态', '日线MACD态',
    // ── T日 ──
    'T+0最高价', 'T+0最高收益%', 'T日收盘价', 'T日收盘涨跌幅%', 'T日开盘价',
    // ── T+1 ──
    'T+1开盘卖%', 'T+1最高收益%', 'T+1收盘卖%', 'T+1竞价收益%',
    'T+1开盘价', 'T+1最高价', 'T+1日内最高涨幅%', 'T+1跳空%',
    // ── T+2 ──
    'T+2开盘卖%', 'T+2最高收益%', 'T+2收盘卖%',
    'T+2最高价', 'T+2日内最高涨幅%', 'T+2竞价收益%',
    // ── 明细 ──
    '拐点明细',
  ],
  // 数值列（写入 xlsx 时作为数字，右对齐）
  numeric: [
    false, false, false, false, true, false, false, true,
    false, true, false, false, true, true, true, true,
    true, true, true, true, true, true, true, true,
    true, false, true, true, true, true, false, false,
    false, false, false, false, false, false, false, false,
    false, true, true, true, true, true, true, true,
    true, true, true, true, true, true, true, true,
    true, true, true, true, false,
  ],
  // 百分比列（写入 xlsx 时套用 % 格式）
  percent: [
    false, false, false, false, false, false, false, false,
    false, false, false, false, true, true, false, false,
    false, false, false, false, false, true, false, false,
    false, false, false, false, false, false, false, false,
    false, false, false, false, false, false, false, false,
    false, false, true, false, true, false, true, true,
    true, true, false, false, true, true, true, true,
    true, false, true, true, false,
  ],
});

/**
 * 把命中结果转成「行数组」，供 CSV 和 XLSX 共用。
 * @param {object[]} hits
 * @returns {(string|number)[][]}
 */
export function buildResultRows(hits) {
  const rows = [];
  for (const hit of hits) {
    const first = hit.chain[0].low;
    const last = hit.chain[hit.chain.length - 1].low;
    const lastTurn = hit.chain[hit.chain.length - 1].turn;
    const perf = hit.perf ?? {};
    const scale = hit.scale ?? 1;
    const detail = hit.chain
      .map((n) => `低点${n.low.datetime}(HJ10=${n.low.hj10.toFixed(2)},收=${(n.low.close * scale).toFixed(3)}`
        + `${n.low.dif === null || n.low.dif === undefined ? '' : `,DIF=${n.low.dif.toFixed(3)}`})`
        + `→拐点${n.turn.datetime}(HJ10=${n.turn.hj10.toFixed(2)})`)
      .join(' | ');
    const num = (v, digits = 2) => (Number.isFinite(v) ? v.toFixed(digits) : '');
    // 价格需要乘以精度倍数（ETF 是 10），但 null/undefined 不能参与乘法（会变成 0）
    const price = (v) => (Number.isFinite(v) ? (v * scale).toFixed(3) : '');
    rows.push([
      // ── 基础信息 ──
      `${hit.market}${hit.code}`,                                                                              // 代码
      hit.name || '',                                                                                          // 名称
      kindLabel(hit.kind ?? SECURITY_KIND.STOCK),                                                              // 类型
      dropGrade(hit.priceDropPct, hit.upDays),                                                                 // 跌幅评级
      Number.isFinite(hit.upDays) ? hit.upDays : '',                                                           // 连涨天数
      dailyDeltaEval(hit.dailyCompare).text,                                                                   // 反转评价
      (() => { const neg = isNegativeState(hit); return neg.hit ? neg.reasons.join('+') : ''; })(),            // 负面状态
      price(perf.buyPrice),                                                                                    // 买入价
      lastTurn.datetime,                                                                                       // 买入时间
      hit.chain.length,                                                                                        // 低点数
      first.datetime,                                                                                          // 首个低点
      last.datetime,                                                                                           // 末个低点
      num(perf.signalFromOpen),                                                                                // 信号距开盘%
      num(perf.signalFromPrev),                                                                                // 信号距昨收%
      // ── 背离链与日线指标 ──
      first.hj10.toFixed(2),                                                                                   // 首HJ10
      num(first.dif, 3),                                                                                       // 首DIF
      price(first.close),                                                                                      // 首收盘
      last.hj10.toFixed(2),                                                                                    // 末HJ10
      num(last.dif, 3),                                                                                        // 末DIF
      price(last.close),                                                                                       // 末收盘
      hit.hj10Rise.toFixed(2),                                                                                 // HJ10抬高
      hit.priceDropPct.toFixed(2),                                                                             // 价格跌幅%
      num(hit.dailyHj10),                                                                                      // 日线HJ10_T
      num(hit.dailyCompare?.hj10Prev),                                                                         // 日线HJ10_T1
      num(hit.dailyCompare?.hj10Delta, 2),                                                                     // 日线HJ10_T减T1
      hit.dailyCompare?.hj10Lower === true ? '是' : hit.dailyCompare?.hj10Lower === false ? '否' : '',           // 日线HJ10_T1vsT2下降
      Number.isFinite(hit.dailyDecline) ? hit.dailyDecline : '',                                               // 日线HJ10连跌天数
      num(hit.dailyCompare?.macdHist, 4),                                                                      // 日线MACD_T
      num(hit.dailyCompare?.macdHistPrev, 4),                                                                  // 日线MACD_T1
      num(hit.dailyCompare?.macdDelta, 4),                                                                     // 日线MACD_T减T1
      hit.dailyCompare?.macdLower === true ? '是' : hit.dailyCompare?.macdLower === false ? '否' : '',           // 日线MACD_T1vsT2缩小
      // ── 均线 + 多周期状态 ──
      hit.ma20?.closeAbove === true ? '是' : hit.ma20?.closeAbove === false ? '否' : '',                         // T日收盘>20日线
      hit.ma20?.highAbove === true ? '是' : hit.ma20?.highAbove === false ? '否' : '',                           // T日最高>20日线
      hit.multiState?.hj10?.['30'] ?? '',                                                                      // 30分HJ10态
      hit.multiState?.macd?.['30'] ?? '',                                                                      // 30分MACD态
      hit.multiState?.hj10?.['60'] ?? '',                                                                      // 60分HJ10态
      hit.multiState?.macd?.['60'] ?? '',                                                                      // 60分MACD态
      hit.multiState?.hj10?.['120'] ?? '',                                                                     // 120分HJ10态
      hit.multiState?.macd?.['120'] ?? '',                                                                     // 120分MACD态
      hit.multiState?.hj10?.Day ?? '',                                                                         // 日线HJ10态
      hit.multiState?.macd?.Day ?? '',                                                                         // 日线MACD态
      // ── T日 ──
      price(perf.t0High),                                                                                      // T+0最高价
      num(perf.t0),                                                                                            // T+0最高收益%
      price(perf.tClose),                                                                                      // T日收盘价
      num(perf.tDayChange),                                                                                    // T日收盘涨跌幅%
      price(perf.tOpen),                                                                                       // T日开盘价
      // ── T+1 ──
      num(perf.sell?.t1Open),                                                                                  // T+1开盘卖%
      num(perf.t1),                                                                                            // T+1最高收益%
      num(perf.sell?.t1Close),                                                                                 // T+1收盘卖%
      num(perf.t1Auction),                                                                                     // T+1竞价收益%
      price(perf.t1Open),                                                                                      // T+1开盘价
      price(perf.t1High),                                                                                      // T+1最高价
      num(perf.t1Rise),                                                                                        // T+1日内最高涨幅%
      num(perf.t1Gap),                                                                                         // T+1跳空%
      // ── T+2 ──
      num(perf.sell?.t2Open),                                                                                  // T+2开盘卖%
      num(perf.t2),                                                                                            // T+2最高收益%
      num(perf.sell?.t2Close),                                                                                 // T+2收盘卖%
      price(perf.t2High),                                                                                      // T+2最高价
      num(perf.t2Rise),                                                                                        // T+2日内最高涨幅%
      num(perf.t2Auction),                                                                                     // T+2竞价收益%
      // ── 明细 ──
      detail,                                                                                                  // 拐点明细
    ]);
  }
  return rows;
}

/** 结果转 CSV 文本。 */
export function toCsv(hits) {
  const lines = [RESULT_COLUMNS.header.join(',')];
  for (const row of buildResultRows(hits)) {
    // 每个单元格都要转义：明细里含逗号、引号的情况
    lines.push(row.map((cell) => escapeCsv(cell)).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * 收益统计 CSV。
 *
 * 结构：
 *   1. 汇总行（T+0/T+1/T+2 的样本数、平均、最大、最小、胜率）
 *   2. 分段明细（1% 一段：区间、笔数、占比）
 *   3. 逐笔明细
 */
export function toStatsCsv(hits, stats, options, startDate, endDate) {
  const lines = [];
  lines.push('HJ10底背离 收益统计');
  lines.push('');
  lines.push('【运行参数】');
  lines.push('参数项,取值,说明');
  for (const [name, value, note] of describeParams(options, startDate, endDate)) {
    const [mainValue, ...rest] = String(value).split('（');
    const inlineNote = rest.length > 0 ? rest.join('（').replace(/）$/, '') : '';
    lines.push([name, mainValue, note ?? inlineNote].join(','));
  }
  lines.push(`实际信号数,${hits.length},符合条件的股票数`);
  lines.push('');
  lines.push('【收益口径】');
  lines.push('项目,说明');
  lines.push('买入价,最后一个拐点的收盘价（看到拐点才能确认信号）');
  lines.push('T+0,买入之后同一交易日剩余15分钟K线的最高价');
  lines.push('T+1,下一个交易日的最高价');
  lines.push('T+2,再下一个交易日的最高价');
  lines.push('收益公式,（卖出最高价 - 买入价） / 买入价 x 100%');
  lines.push('');
  lines.push('【周期汇总】');
  lines.push('周期,样本数,平均收益%,最大%,最小%,胜率%');
  for (const [key, label] of [['t0', 'T+0（买入当日）'], ['t1', 'T+1（次日）'], ['t2', 'T+2（第三日）']]) {
    const s = stats[key];
    lines.push([
      label,
      s.count,
      s.avg ?? '',
      s.max ?? '',
      s.min ?? '',
      s.winRate ?? '',
    ].join(','));
  }
  lines.push('');
  lines.push('【分段明细】1% 一段');
  lines.push('区间,T+0笔数,T+0占比%,T+1笔数,T+1占比%,T+2笔数,T+2占比%');
  // 收集所有出现过的分段
  const labels = new Set();
  for (const key of ['t0', 't1', 't2']) {
    for (const bucket of stats[key].buckets) labels.add(bucket.label);
  }
  const sortedLabels = [...labels].sort((a, b) => Number(a.split('~')[0]) - Number(b.split('~')[0]));
  for (const label of sortedLabels) {
    const cells = [label];
    for (const key of ['t0', 't1', 't2']) {
      const bucket = stats[key].buckets.find((b) => b.label === label);
      cells.push(bucket ? bucket.count : 0);
      cells.push(bucket ? Number(bucket.ratio.toFixed(2)) : 0);
    }
    lines.push(cells.join(','));
  }
  lines.push('');
  lines.push('【逐笔明细】');
  lines.push('代码,名称,买入时间,买入价,T+0最高收益%,T+1最高收益%,T+2最高收益%');
  for (const hit of hits) {
    const perf = hit.perf;
    if (!perf) continue;
    const fmt = (v) => (Number.isFinite(v) ? v.toFixed(2) : '');
    lines.push([
      `${hit.market}${hit.code}`,
      escapeCsv(hit.name || ''),
      `${perf.buyDate} ${perf.buyTime}`,
      perf.buyPrice.toFixed(2),
      fmt(perf.t0),
      fmt(perf.t1),
      fmt(perf.t2),
    ].join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** 控制台渲染收益统计。 */
export function renderStats(stats) {
  const lines = ['  收益统计（买入价 = 最后一个拐点收盘价）'];
  lines.push('  周期      样本数    平均     最大     最小    胜率');
  for (const [key, label] of [['t0', 'T+0'], ['t1', 'T+1'], ['t2', 'T+2']]) {
    const s = stats[key];
    const f = (v) => (v === null ? '-' : `${v.toFixed(2)}%`);
    lines.push(
      `  ${pad(label, 8)}${padR(String(s.count), 8)}${padR(f(s.avg), 10)}${padR(f(s.max), 9)}`
      + `${padR(f(s.min), 9)}${padR(s.winRate === null ? '-' : `${s.winRate.toFixed(1)}%`, 8)}`,
    );
  }
  return lines.join('\n');
}

/**
 * 按「日线 HJ10 连跌天数」分组统计收益。
 *
 * 用来观察大周期方向对小周期信号胜率的影响：
 *   日线连跌越久，说明大周期跌得越深，小周期的底背离信号是否更弱？
 *
 * @param {object[]} hits
 * @returns {string} 渲染好的表格
 */
export function renderDailyBreakdown(hits) {
  const valid = hits.filter((hit) => hit.perf && Number.isFinite(hit.dailyDecline));
  if (valid.length === 0) return '';

  // 分组：0天 / 1-2天 / 3-5天 / 6-10天 / 11天以上
  const groups = [
    { label: '0天（日线走强或走平）', test: (d) => d === 0 },
    { label: '1-2天', test: (d) => d >= 1 && d <= 2 },
    { label: '3-5天', test: (d) => d >= 3 && d <= 5 },
    { label: '6-10天', test: (d) => d >= 6 && d <= 10 },
    { label: '11天以上（日线持续走弱）', test: (d) => d >= 11 },
  ];

  const lines = ['  按日线 HJ10 连跌天数分组（看大周期影响）'];
  lines.push('  日线连跌    样本   T+1平均    T+1胜率   T+2平均    T+2胜率');
  let printed = 0;
  for (const group of groups) {
    const subset = valid.filter((hit) => group.test(hit.dailyDecline));
    if (subset.length === 0) continue;
    const t1 = subset.map((h) => h.perf.t1).filter((v) => Number.isFinite(v));
    const t2 = subset.map((h) => h.perf.t2).filter((v) => Number.isFinite(v));
    const avg = (arr) => (arr.length === 0 ? '-' : `${(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)}%`);
    const win = (arr) => (arr.length === 0 ? '-' : `${((arr.filter((v) => v > 0).length / arr.length) * 100).toFixed(1)}%`);
    lines.push(
      `  ${pad(group.label, 24)}${padR(String(subset.length), 6)}`
      + `${padR(avg(t1), 10)}${padR(win(t1), 10)}`
      + `${padR(avg(t2), 10)}${padR(win(t2), 10)}`,
    );
    printed += 1;
  }
  if (printed === 0) return '';
  return lines.join('\n');
}

/**
 * 按买入日指标状态分组统计（HJ10 是否下降、MACD柱是否缩小）。
 *
 * 观察：买入时指标本身还在走弱，是否影响后续胜率？
 *
 * @param {object[]} hits
 * @returns {string}
 */
export function renderMetricBreakdown(hits) {
  const valid = hits.filter((hit) => hit.perf && hit.dailyCompare);
  if (valid.length === 0) return '';

  const groups = [
    { label: '日线双降（HJ10+MACD）', test: (m) => m.hj10Lower === true && m.macdLower === true },
    { label: '仅日线HJ10降', test: (m) => m.hj10Lower === true && m.macdLower === false },
    { label: '仅日线MACD降', test: (m) => m.hj10Lower === false && m.macdLower === true },
    { label: '日线双升（都不降）', test: (m) => m.hj10Lower === false && m.macdLower === false },
  ];

  const lines = ['  按买入日的【日线】指标状态分组（买入日 vs 前一交易日）'];
  lines.push('  分组                     样本   T+1平均    T+1胜率   T+2平均    T+2胜率');
  let printed = 0;
  for (const group of groups) {
    const subset = valid.filter((hit) => group.test(hit.dailyCompare));
    if (subset.length === 0) continue;
    const t1 = subset.map((h) => h.perf.t1).filter((v) => Number.isFinite(v));
    const t2 = subset.map((h) => h.perf.t2).filter((v) => Number.isFinite(v));
    const avg = (arr) => (arr.length === 0 ? '-' : `${(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)}%`);
    const win = (arr) => (arr.length === 0 ? '-' : `${((arr.filter((v) => v > 0).length / arr.length) * 100).toFixed(1)}%`);
    lines.push(
      `  ${pad(group.label, 26)}${padR(String(subset.length), 6)}`
      + `${padR(avg(t1), 10)}${padR(win(t1), 10)}`
      + `${padR(avg(t2), 10)}${padR(win(t2), 10)}`,
    );
    printed += 1;
  }
  if (printed === 0) return '';
  return lines.join('\n');
}

function escapeCsv(text) {
  const value = String(text ?? '');
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/* ---------------------------------------------------------------- 入口 */

function printHelp() {
  process.stdout.write([
    '通达信 · HJ10 底背离扫描（支持 5/15/30 分钟 与 日线）',
    '',
    '判定：HJ10<25 的低点，连续 >=2 个，后一个低点的 HJ10 抬高、收盘价创新低',
    '',
    '用法：',
    '  node hj-pivot-scanner.mjs --period=5                       5分钟级别',
    '  node hj-pivot-scanner.mjs --period=30                      30分钟级别',
    '  node hj-pivot-scanner.mjs --period=day                     日线级别',
    '  node hj-pivot-scanner.mjs                                       扫描全部A股（最近30个交易日）',
    '  node hj-pivot-scanner.mjs --start=2026-10-01 --end=2026-11-06   指定时间范围',
    '  node hj-pivot-scanner.mjs --code=sh603578 --verbose             只看单只股票',
    '',
    '参数：',
    '  --start=YYYY-MM-DD   起始日期（含）',
    '  --end=YYYY-MM-DD     结束日期（含）',
    '  --code=sh603578      只扫描指定股票',
    '  --period=15          K线周期：5 / 15 / 30 / day（默认 15，可简写 --p）',
    '  --threshold=25       低点 HJ10 阈值（默认 25，可简写 --th）',
    '  --min-pivots=2       最少低点数（默认 2，可简写 --mp）',
    '  --min-down=2         低点左侧最小连续下跌根数（默认 2，可简写 --md）',
    '  --min-gap=3          相邻低点最小间隔（根，默认 3，可简写 --gp）',
    '  --rebound-cap=25     两低点之间 HJ10 上限（默认 25，可简写 --rc）',
    '  --no-dif             关闭 DIF 条件（默认要求 前低点DIF < 后低点DIF）',
    '',
    '日线附加条件（默认都不过滤，仅筛选）:',
    '  --daily-hj10-down=true   只保留日线HJ10低于前一交易日的',
    '  --daily-hj10-down=false  只保留日线HJ10不低于前一交易日的（不传则不过滤）',
    '  --daily-hj10-down=null   取消该筛选（也可写 none/off/all/-）',
    '  --daily-macd-down=true   只保留日线MACD柱小于前一交易日的',
    '  --daily-macd-down=false  只保留日线MACD柱不小于前一交易日的（不传则不过滤）',
    '  --daily-macd-down=null   取消该筛选（也可写 none/off/all/-）',
    '  --no-daily-hj10          取消日线HJ10筛选（等价于 --daily-hj10-down=null）',
    '  --no-daily-macd          取消日线MACD筛选（等价于 --daily-macd-down=null）',
    '  --no-daily-filter        两个都取消',
    '                           后传的参数覆盖先传的，所以可以写',
    '                           --daily-hj10-down=false ... --daily-hj10-down=null',
    '  --avoid-negative-state   剔除「日线HJ10或MACD = 上升减速」的信号',
    '                           实证：日线上升减速时持一天亏损率 47~54%',
    '                                 （基准 23.5%）。剔除后保留 73% 信号，',
    '                                 亏损率降 37~48%，收益 +1.27%，三年全部改善',
    '  --require-day-both-down  只保留「日线HJ10=下降减速 且 日线MACD=下降减速」',
    '                           实证：保留 47% 信号，收益 6.19%→8.21%，',
    '                                 C亏损率 23.5%→10.9%，三年全部为正',
    '  --require-60hj10-down    在上面基础上再加「60分HJ10=下降减速」（隐含日线双降）',
    '                           实证：保留 31% 信号，收益→8.77%，C亏损率→10.5%',
    '                                 三年最小提升 +1.76%（所有组合中最稳）',
    '  --require-30macd-down    在上面基础上再加「30分MACD=下降减速」（隐含日线双降）',
    '                           实证：保留 14% 信号，收益→10.01%，C亏损率→5.8%',
    '                           注意：这三个参数默认全关，因为会大幅减少信号数',
    '                           如需组合，可同时传多个（会叠加）',
    '  --no-multi-period        不计算多周期状态（默认开启）',
    '                           状态列：30/60/120分钟/日线 的 HJ10 与 MACD 四象限',
    '                           定义：上升加速=d1>0且d2>d1，上升减速=d1>0且0<d2<=d1',
    '                                 下降加速=d1<0且d2<d1，下降减速=d1<0且d1<=d2<0',
    '  --min-up-days=N          只保留日线连涨 ≥N 天的（默认 0 不过滤）',
    '                           实证：连涨0天尾盘亏钱率66.9%，连涨≥3天仅29.9%',
    '--min-hj10-delta=N       只保留 日线HJ10_T减T1 ≥ N 的（默认不过滤）',
    '                           ⚠️ 仅限盘后使用：盘中扫描时该值用最新价算，',
    '                              收盘会变。实测 14:45 时双向偏差：',
    '                              · 盘中达标但收盘不达标（消失）14.4%',
    '                              · 收盘达标但盘中抓不到（凭空出现）17.6%',
    '                              15:00 后扫描偏差为 0%。',
    '                           参考值 0.5（盘后用它筛「日线指标在上升」）',
    '  --min-macd-delta=N       只保留 日线MACD_T减T1 ≥ N 的（默认不过滤）',
    '                           ⚠️ 同上，仅限盘后使用（HJ10 与 MACD 量级差约 40 倍）',
    '                           参考值 0.01',
    '  --max-signal-open=N      只保留「信号距开盘涨幅 ≤N%」的（默认不过滤）',
    '                           实证：信号出现时仍在跌 → T+1平均7.09%，≥3%占87%',
    '                                 信号出现时已涨3~5% → T+1平均2.78%，≥3%占30%',
    '                           推荐 --max-signal-open=0 （只要信号时还在跌的）',
    '',
    '数据源（默认 --hybrid）:',
    '  --hybrid             本地历史 + 主站补当天（推荐，盘中用这个）',
    '  --local              只读本地 .lc5 文件（盘后，最快约 7 秒）',
    '  --live               全部从行情主站拉历史（约 85 秒）',
    '  --jobs=5             并发连接数（配合 hybrid/live；上限 = 主机数×2 = 12）',
    '  --concurrency=12     同上（--jobs 的别名）；并发 10~12 实测最快',
    '  --tail=16            混合模式每只补多少根实时K线（默认16）',
    '  --gap-probe=N        混合模式缺口探测向主站请求多少根（默认 400 ≈ 25 天）',
    '                       注意：调小会改变结果（实测 80 时 111→112），不建议动',
    '  --tail-bars=N        只读扫描区间所需的数据（默认 0 = 读全部）',
    '                       含义：从 --start 日期【往前】多读 N 根 5 分钟K线做暖机',
    '                       读取范围 = (start 前 N 根) ~ (end 后自动多留 300 根)',
    '                       向后留 300 根是为了让 T+1/T+2 回测有数据可算，',
    '                       否则区间最后几天的收益列会是空的',
    '                       例：--start=2026-05-05 --end=2026-05-25 --tail-bars=2400',
    '                            → 实际读取 2026-02-11 ~ 2026-06-03',
    '                       实测：扫 5 月区间 82 秒 → 53 秒，结果完全一致',
    '                       推荐 2400（≈50 个交易日，留足背离链回看余量）',
    '                       对 --local 与混合模式都生效（混合模式按日期锚定读本地尾部）',
    '  --stream             流式模式：边读边扫，不保留全量K线（省内存）',
    '                       扫描超过 6 个月历史时必须加，否则内存溢出',
    '  --min-rise=0         整链 HJ10 最小抬升量（默认 0，调大更严格）',
    '  --min-drop=0         整链最小跌幅百分比（默认 0，调大更严格）',
    '  --market=sh,sz,bj    只扫指定市场（默认全部）',
    '  --include-st         包含 ST 股（默认排除）',
    '  --include-etf=no|yes|only      ETF：不扫（默认）/ 股票+ETF / 只扫 ETF',
    '  --include-bond=no|yes|only     可转债：不扫（默认）/ 股票+转债 / 只扫转债',
    '  --include-index=no|yes|only    指数：不扫（默认）/ 股票+指数 / 只扫指数',
    '  --include-stock=no|yes|only    股票：默认扫；=no 排除；=only 只要股票',
    '                       也可以简写成本身名字，如 --include-bond',
    '                       （等价于 =yes）',
    '  --min-amount=1000    ETF 流动性门槛：近20期平均成交额（万元，默认10）',
    '  --min-amount-etf=10    同上（ETF 专用，默认 10 万元）',
    '  --min-amount-bond=10   可转债流动性门槛（默认 10 万元）',
    '  --min-amount-index=10  指数流动性门槛（默认 10 万元）',
    '  --min-amount-stock=0   股票流动性门槛（默认 0 = 不筛）',
    '                       说明：股票/转债/指数的成交额量级差几十倍，',
    '                       统一门槛会把转债全滤掉或全放行，所以分开设。',
    '                       传 0 表示不筛。',
    '  --lookback=20        流动性统计取最近多少根',
    '  --sort=time          按买入时间倒序（默认，最新买点在最前）',
    '  --sort=drop          按价格跌幅降序（跌幅越大越靠前）',
    '  --sort=score         按综合评级（S/A/B，再按跌幅）',
    '  --tdx=<目录>         通达信目录（默认 D:\\MyTools\\new_tdx）',
    '  --out=<目录>         输出目录（默认 ./hj-pivot-scan）',
    '  --limit=N            只扫前 N 只（调试用）',
    '  -v, --verbose        打印每个低点/拐点明细',
    '  -h, --help           显示帮助',
    '',
  ].join('\n'));
}

function isMainModule() {
  if (!process.argv[1]) return false;
  const norm = (v) => resolve(v).replace(/\\/g, '/').toLowerCase();
  return norm(import.meta.url.replace(/^file:\/\/\/?/, '')) === norm(process.argv[1]);
}

if (isMainModule()) {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
  } else if (options.errors && options.errors.length > 0) {
    process.stdout.write('参数有误：\n');
    for (const error of options.errors) process.stdout.write(`  · ${error}\n`);
    process.stdout.write(`\n${options.errorHint}\n`);
    process.exit(2);
  } else if (!existsSync(options.tdxHome)) {
    process.stdout.write(`通达信目录不存在：${options.tdxHome}\n`);
    process.exit(1);
  } else {
    await scan(options);
    process.exit(0);
  }
}
