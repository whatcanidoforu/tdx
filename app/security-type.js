/**
 * 标的类型识别 —— 股票 / ETF / 排除。
 *
 * 通达信的代码前缀规则：
 *
 *   股票
 *     沪市：600/601/603/605（主板）、688/689（科创板）
 *     深市：000/001/002/003（主板）、300/301（创业板）
 *     北交所：43x/83x/87x/89x/92x
 *
 *   ETF（基金）
 *     沪市：51x（股票ETF）、52x/56x/58x（科创/行业）、588xxx
 *     深市：159xxx（ETF）
 *
 * 注意价格精度差异：ETF 的分钟线（.lc5）价格是真实价的 1/10，
 * 股票则是 1:1。因为 HJ10/DIF 是相对指标，1/10 不影响判定结果，
 * 只在展示时乘以倍数还原真实价。
 *
 * @module app/security-type
 */

/** 标的类型。 */
export const SECURITY_KIND = Object.freeze({
  STOCK: 'stock',
  ETF: 'etf',
  BOND: 'bond',     // 可转债
  INDEX: 'index',   // 指数
});

/**
 * 判断代码属于哪一类标的。
 *
 * @param {string} market sh/sz/bj
 * @param {string} code 6 位代码
 * @returns {'stock'|'etf'|'bond'|'index'|null} null 表示不支持的标的
 */
export function classifySecurity(market, code) {
  if (!/^\d{6}$/.test(code)) return null;

  if (market === 'sh') {
    if (/^(600|601|603|605|688|689)/.test(code)) return SECURITY_KIND.STOCK;
    // 沪市 ETF：510000-511999、512000-513999、515000-516999、517000-518999、520000-522999、560000-563999、588000-588999
    if (/^(51[0-8]|52[0-2]|56[0-3]|588)\d{3}$/.test(code)) return SECURITY_KIND.ETF;
    // 沪市可转债：110/111/113（主板）、118（科创板）、120/132（老券/可交换债）
    if (/^(110|111|113|118|120|132)\d{3}$/.test(code)) return SECURITY_KIND.BOND;
    // 沪市指数：000xxx（注意与深市 000xxx 股票区分，这里按市场判断）
    if (/^000\d{3}$/.test(code)) return SECURITY_KIND.INDEX;
    return null;
  }

  if (market === 'sz') {
    if (/^(000|001|002|003|300|301)/.test(code)) return SECURITY_KIND.STOCK;
    // 深市 ETF：159xxx
    if (/^15[0-9]\d{3}$/.test(code)) return SECURITY_KIND.ETF;
    // 深市可转债：123/127/128（新券）、125/126（老券）、12xxxx
    if (/^(123|127|128|125|126|120|121|124)\d{3}$/.test(code)) return SECURITY_KIND.BOND;
    // 深市指数：399xxx
    if (/^399\d{3}$/.test(code)) return SECURITY_KIND.INDEX;
    return null;
  }

  if (market === 'bj') {
    // 注意：898/899 开头是北证指数，不是股票。
    // 指数用不同的 K 线接口，价格/日期编码与股票不一致，混进来会污染数据，必须排除。
    if (/^(43\d|83\d|87\d|92\d)/.test(code)) return SECURITY_KIND.STOCK;
    // 北证指数：899xxx（.lc5 实测编码正常，但 5 分钟历史只有约 90 天）
    if (/^899\d{3}$/.test(code)) return SECURITY_KIND.INDEX;
    return null;
  }

  return null;
}

/** 兼容旧接口：是否 A 股股票。 */
export function isStockCode(market, code) {
  return classifySecurity(market, code) === SECURITY_KIND.STOCK;
}

/**
 * 价格还原倍数（用于分钟线 .lc5）。
 *
 * **各类标的的 .lc5 存的都是真实价**，不需要任何倍数：
 *   实测 sh510050: .lc5=2.917 就是 2.917 元
 *        sh110076: .lc5=109.924 就是 109.9 元（可转债）
 *        sh000001: .lc5=3476.88 就是 3476.88 点（指数）
 *
 * 历史教训：这里曾返回 10（以为 ETF 分钟线是 1/10），
 * 导致 ETF 的买入价显示成 28.7 而不是 2.87。
 * 那个误判来自「日线 ÷100」的笔误 —— 见 dayPriceDivisor。
 *
 * @param {string} kind
 * @returns {number} 恒为 1
 */
export function priceScale(kind) {
  return 1;
}

/**
 * 日线 .day 里价格的存储分母。
 *
 * .day 把价格存成整数，但**不同品种的分母不同**（实测 2026-12-11）：
 *
 *   ETF      原始 2870 → 真实 2.870   → 分母 1000
 *   ETF      原始  913 → 真实 0.913   → 分母 1000
 *   股票     原始 1038 → 真实 10.38   → 分母 100
 *   指数     原始 365322 → 真实 3653.22 → 分母 100
 *
 * 原因：ETF 报价到 3 位小数（0.001 元），用 100 会丢精度，所以通达信
 * 对基金类用 1000。用错分母会让 ETF 价格差 10 倍。
 *
 * @param {string} kind
 * @returns {number} 100 或 1000
 */
export function dayPriceDivisor(kind) {
  return kind === SECURITY_KIND.ETF ? 1000 : 100;
}

/**
 * 从 `sh510050.day` 这种文件名推断日线价格分母。
 *
 * @param {string} file 形如 `.../sh510050.day`
 * @returns {number} 100 或 1000
 */
export function dayPriceDivisorOfFile(file) {
  const m = /([a-z]{2})(\d{6})\.(?:day|lc5)$/i.exec(String(file ?? ''));
  if (!m) return 100;
  return dayPriceDivisor(classifySecurity(m[1].toLowerCase(), m[2]));
}

/**
 * 标的的中文标签。
 * @param {string} kind
 */
export function kindLabel(kind) {
  if (kind === SECURITY_KIND.ETF) return 'ETF';
  if (kind === SECURITY_KIND.BOND) return '可转债';
  if (kind === SECURITY_KIND.INDEX) return '指数';
  return '股票';
}
