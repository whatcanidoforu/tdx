/**
 * 数据维护工具共用的「品种筛选」。
 *
 * ============================================================
 * 为什么只开放 股票 + ETF + 可转债
 * ============================================================
 * 实测主站对各类标的的支持情况（2026-12-11 / 12-14）：
 *
 *   ETF     日线 ✔  5分钟 ✔   → 可以补
 *   .day 分母是 1000（ETF 报价 3 位小数），.lc5 是真实价
 *
 *   可转债  日线 ✔  5分钟 ✔   → 可以补
 *           （抽样：沪转债/深123/深127 各约 9/10 可取，
 *            被拒的是已退市/已赎回的，如 sh110076、sz123001）
 *           .day 分母是 100（实测 sh110076 raw 109924 → 109.924）
 *           注意：可转债 5 分钟历史只回溯到约 2026-07，
 *           而且本地通达信常常几天不更新（实测 12-11 时停在 11-26）
 *
 *   指数    日线 ✘  5分钟 ✘   → 主站返回的日期/价格是乱的
 *           （sh000001: date=1526827015, close=3667；
 *             MIN15 date=20050200）
 *           说明指数走另一套接口/周期码。强行写入 .day/.lc5 会**污染本地数据**，
 *           所以默认排除，且不提供 --include-index 开关。
 *           本地 .lc5 里的指数数据（通达信自己落盘的）是正常的，扫描器可以直接读。
 *
 * ============================================================
 * 用法
 * ============================================================
 *   --include-etf=no|yes|only      ETF：含（默认）/ 不含 / 只含
 *   --include-bond=no|yes|only     可转债：不含（默认）/ 含 / 只含
 *   --include-stock=no|yes|only    股票：含（默认）/ 不含 / 只含
 *
 * @module tools/kinds-filter
 */

import { classifySecurity, SECURITY_KIND } from '../security-type.js';

/** 主站对指数的 K 线接口不兼容，tools 里一律排除。 */
export const SUPPORTED_KINDS = Object.freeze([
  SECURITY_KIND.STOCK, SECURITY_KIND.ETF, SECURITY_KIND.BOND,
]);

/**
 * 把三态字符串解析成 mode。
 * @param {string} raw
 * @param {string} name 参数名（报错用）
 * @returns {'no'|'yes'|'only'}
 */
function parseMode(raw, name) {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === '' || v === 'yes' || v === 'true' || v === '1' || v === 'on') return 'yes';
  if (v === 'no' || v === 'false' || v === '0' || v === 'off') return 'no';
  if (v === 'only' || v === 'just') return 'only';
  throw new Error(`${name} 的取值只能是 no / yes / only，收到: ${raw}`);
}

/**
 * 从命令行参数里收集品种开关。
 *
 * 约定：这些参数由调用方先摘掉，不要继续往下传。
 *
 * @param {string[]} argv
 * @returns {{rest: string[], modes: {stock: string, etf: string}}}
 */
export function splitKindArgs(argv, defaults = {}) {
  const rest = [];
  // 默认值用 null 表示"未指定"，这样才能区分「用户显式写了 yes」和「默认是 yes」
  // defaults 可覆盖默认：例如日线类工具传 { bond: 'no' }
  const modes = {
    stock: defaults.stock ?? null,
    etf: defaults.etf ?? null,
    bond: defaults.bond ?? null,
  };
  for (const arg of argv) {
    if (arg.startsWith('--include-etf=')) {
      modes.etf = parseMode(arg.slice('--include-etf='.length), '--include-etf');
    } else if (arg === '--include-etf') {
      modes.etf = 'yes';
    } else if (arg.startsWith('--include-bond=')) {
      modes.bond = parseMode(arg.slice('--include-bond='.length), '--include-bond');
    } else if (arg === '--include-bond') {
      modes.bond = 'yes';
    } else if (arg.startsWith('--include-stock=')) {
      modes.stock = parseMode(arg.slice('--include-stock='.length), '--include-stock');
    } else if (arg === '--include-stock') {
      modes.stock = 'yes';
    } else if (arg.startsWith('--include-index')) {
      throw new Error(`${arg.split('=')[0]} 不支持：主站返回的指数 K 线日期/价格是乱的`
        + '（如 sh000001 date=1526827015），强行写入会污染本地数据。'
        + '指数只能由通达信自己落盘');
    } else {
      rest.push(arg);
    }
  }
  return { rest, modes };
}

/**
 * 根据 modes 生成分类判断函数。
 *
 * @param {{stock: string, etf: string}} modes
 * @returns {(market: string, code: string) => boolean}
 */
export function makeAccept(modes) {
  const on = (m) => m === 'yes' || m === 'only';
  const stockMode = modes.stock ?? null;
  const stockOnly = stockMode === 'only';
  const anyKindOnly = ['etf', 'bond'].some((k) => modes[k] === 'only');

  // 与扫描器 resolveKinds 同一套规则：
  //   · 显式 yes/no 优先
  //   · 未指定时：默认含股票+ETF；只要其它品种用了 only 就排除股票
  const stock = stockOnly ? true
    : stockMode === 'yes' ? true
      : stockMode === 'no' ? false
        : !anyKindOnly;

  const etf = stockOnly ? false
    : modes.etf === null || modes.etf === undefined
      ? !(modes.bond === 'only')
      : on(modes.etf);

  // 可转债默认也纳入（数据维护要覆盖全；本地通达信常几天不更新转债）
  const bond = stockOnly ? false
    : modes.bond === null || modes.bond === undefined
      ? !(modes.etf === 'only')
      : on(modes.bond);

  return (market, code) => {
    const kind = classifySecurity(market, code);
    if (kind === SECURITY_KIND.STOCK) return stock;
    if (kind === SECURITY_KIND.ETF) return etf;
    if (kind === SECURITY_KIND.BOND) return bond;
    // 指数 / 其它：一律排除
    return false;
  };
}

/**
 * 人类可读的品种描述。
 * @param {{stock: string, etf: string}} modes
 * @returns {string}
 */
export function describeKinds(modes) {
  const on = (m) => m === 'yes' || m === 'only';
  const stockMode = modes.stock ?? null;
  const stockOnly = stockMode === 'only';
  const anyKindOnly = ['etf', 'bond'].some((k) => modes[k] === 'only');

  const stock = stockOnly ? true
    : stockMode === 'yes' ? true
      : stockMode === 'no' ? false
        : !anyKindOnly;
  const etf = stockOnly ? false
    : modes.etf === null || modes.etf === undefined
      ? !(modes.bond === 'only')
      : on(modes.etf);
  const bond = stockOnly ? false
    : modes.bond === null || modes.bond === undefined
      ? !(modes.etf === 'only')
      : on(modes.bond);

  const parts = [];
  if (stock) parts.push('股票');
  if (etf) parts.push('ETF');
  if (bond) parts.push('可转债');
  if (parts.length === 0) return '（空）';
  return parts.join(' + ');
}
