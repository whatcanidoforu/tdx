/**
 * 钉钉群机器人推送。
 *
 * 支持的消息类型（Webhook 方式的全部能力）：
 *   · markdown —— 正文，支持标题/列表/链接/粗体，**不支持表格**
 *   · text     —— 纯文本
 *
 * 关键词校验：机器人配置了自定义关键词「通知」，每条消息必须包含它。
 *
 * @module app/push/dingtalk
 */

/** 默认关键词（钉钉机器人「自定义关键词」安全设置）。 */
export const DEFAULT_KEYWORD = '通知';

/**
 * 发送 markdown 消息。
 *
 * @param {{
 *   webhook: string,
 *   title: string,
 *   text: string,
 *   keyword?: string,
 *   atMobiles?: string[],
 *   atAll?: boolean,
 * }} options
 * @returns {Promise<{ok: boolean, errcode: number, errmsg: string}>}
 */
export async function sendMarkdown(options) {
  const keyword = options.keyword ?? DEFAULT_KEYWORD;
  // 关键词必须出现，否则钉钉会拒收（errcode 310000）
  const ensureKeyword = (value) => (String(value).includes(keyword) ? String(value) : `${keyword}｜${value}`);

  const body = {
    msgtype: 'markdown',
    markdown: {
      title: ensureKeyword(options.title),
      text: ensureKeyword(options.text),
    },
  };
  if (options.atMobiles && options.atMobiles.length > 0) {
    body.at = { atMobiles: options.atMobiles };
    // @某人需要在正文里出现手机号才有实际提示效果
    body.markdown.text += `\n\n${options.atMobiles.map((m) => `@${m}`).join(' ')}`;
  }
  if (options.atAll) {
    body.at = { ...(body.at ?? {}), isAtAll: true };
  }

  const response = await fetch(options.webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  const raw = await response.text();
  let json = { errcode: -1, errmsg: raw };
  try {
    json = JSON.parse(raw);
  } catch {
    // 保持原始文本
  }
  return {
    ok: json.errcode === 0,
    errcode: json.errcode ?? -1,
    errmsg: json.errmsg ?? raw,
  };
}

/**
 * 发送纯文本消息（用于简单通知/错误告警）。
 *
 * @param {{webhook: string, content: string, keyword?: string}} options
 */
export async function sendText(options) {
  const keyword = options.keyword ?? DEFAULT_KEYWORD;
  const content = String(options.content).includes(keyword)
    ? String(options.content)
    : `${keyword}｜${options.content}`;
  const response = await fetch(options.webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msgtype: 'text', text: { content } }),
    signal: AbortSignal.timeout(15000),
  });
  const raw = await response.text();
  let json = { errcode: -1, errmsg: raw };
  try {
    json = JSON.parse(raw);
  } catch {
    // 忽略
  }
  return { ok: json.errcode === 0, errcode: json.errcode ?? -1, errmsg: json.errmsg ?? raw };
}

/**
 * 把命中结果渲染成钉钉 markdown（列表形式，钉钉不支持表格）。
 *
 * 要求：列出**全部**股票，不截断、不提「新增」。
 *
 * @param {object[]} hits
 * @param {{
 *   date: string,
 *   time: string,
 *   total?: number,
 *   downloadUrl?: string,
 * }} meta
 * @returns {string}
 */
/**
 * 综合评级（双维度：价格跌幅 + 连涨天数）—— 与 hj-pivot-scanner.mjs 保持一致
 *
 * 【价格跌幅%】= (末低点收盘价 − 首低点收盘价) / 首低点收盘价 × 100
 * 【连涨天数】= 买入日往前数，连续「收盘价 > 前一日收盘价」的天数
 *              连涨1天 = T-1 日收阳（止跌确认）
 *
 * 25 个月实证（3765 条，y = T+1最高收益%）：
 *   S 级（跌幅≥2.24% 且 连涨1天）→ 11.07%，胜率 99%
 *   A 级（满足其一）              → 4.33~6.10%
 *   B 级（都不满足）              → 2.09~4.64%
 */
const DEEP_DROP = 2.24;

function dropGradeOf(hit) {
  const absDrop = Math.abs(Number(hit.priceDropPct));
  const days = Number(hit.upDays);
  const hasDrop = Number.isFinite(absDrop) && absDrop >= DEEP_DROP;
  const hasUp = Number.isFinite(days) && days === 1;
  if (hasDrop && hasUp) return 'S';
  if (hasDrop || hasUp) return 'A';
  return 'B';
}

export function renderMarkdown(hits, meta) {
  const total = meta.total ?? hits.length;
  const lines = [];

  // 追高统计：信号出现时股价已高于当日开盘
  const chaseList = hits.filter((hit) => isChasing(hit));
  const chaseCount = chaseList.length;
  // 综合评级统计
  const gradeCount = { S: 0, A: 0, B: 0 };
  for (const hit of hits) gradeCount[dropGradeOf(hit)] += 1;

  lines.push(`## ${DEFAULT_KEYWORD}｜HJ10底背离 ${meta.date} ${meta.time}`);
  lines.push('');
  // 安全评价统计
  const evalCount = { safe: 0, warn: 0, risk: 0, na: 0 };
  for (const hit of hits) evalCount[dailyDeltaEval(hit).level] += 1;

  const summary = [`当天共 **${total}** 只买点`];
  if (gradeCount.S > 0) summary.push(`**S级 ${gradeCount.S}**`);
  if (evalCount.safe > 0) summary.push(`稳健 ${evalCount.safe}`);
  if (evalCount.risk > 0) summary.push(`⚠️临界 ${evalCount.risk}`);
  if (chaseCount > 0) summary.push(`追高 ${chaseCount}`);
  lines.push(`> ${summary.join('｜')}`);
  lines.push('');
  if (gradeCount.S > 0) {
    lines.push('> **评级**：S = 价格跌幅≥2.24% **且** 连涨1天，实证 T+1最高收益 11.07%（胜率 99%）');
  }
  lines.push('> **日线Δ评价**：`HJ10Δ` / `MACDΔ` = 日线指标当日减前一日');
  lines.push('> 　稳健（Δ>1，收盘翻转率 0%）｜一般（Δ 0.2~1，<5%）｜临界（Δ<0.2，约 20%）');
  lines.push('');

  if (hits.length === 0) {
    lines.push('今天没有符合条件的股票。');
    return lines.join('\n');
  }

  for (const hit of hits) {
    lines.push(formatHitLine(hit));
  }

  if (chaseCount > 0) {
    lines.push('');
    lines.push('> ⚠️ **追高提醒**：标 ⚠️ 的股票在信号出现时已高于当日开盘价，');
    lines.push('> 属于追高买入，实证胜率偏低，建议谨慎。');
  }

  lines.push('');
  lines.push('> 完整 xlsx 已通过「工作通知」发送，请在钉钉工作通知里查看');

  return lines.join('\n');
}

/**
 * 日线 Delta 安全评价
 *
 * Delta = 日线指标当日值 − 前一日值
 *   HJ10Δ  = 日线HJ10(T) − 日线HJ10(T-1)
 *   MACDΔ  = 日线MACD柱(T) − 日线MACD柱(T-1)
 *
 * 实测（14:45 扫描时）：
 *   Delta > 1        → 收盘翻转率 0.0%
 *   Delta 0.5~1      → 0.5%
 *   Delta 0.2~0.5    → 3.9%
 *   Delta 0~0.2      → 19.8%（临界，风险高）
 *
 * @param {object} hit
 * @returns {{level: 'safe'|'warn'|'risk'|'na', text: string}}
 */
function dailyDeltaEval(hit) {
  const dc = hit.dailyCompare;
  if (!dc) return { level: 'na', text: '' };
  const hj = dc.hj10Delta;
  const md = dc.macdDelta;
  if (!Number.isFinite(hj) && !Number.isFinite(md)) return { level: 'na', text: '' };
  const minD = Math.min(
    Number.isFinite(hj) ? hj : Infinity,
    Number.isFinite(md) ? md : Infinity,
  );
  if (!Number.isFinite(minD)) return { level: 'na', text: '' };
  if (minD > 1) return { level: 'safe', text: '稳健' };
  if (minD >= 0.2) return { level: 'warn', text: '一般' };
  return { level: 'risk', text: '临界' };
}

/** 追高统计：信号出现时股价已高于当日开盘 */
function isChasing(hit) {
  const v = hit.perf?.signalFromOpen;
  return Number.isFinite(v) && v > 0;
}

/**
 * 单只买点渲染成一行列表。
 *
 * 输出格式（含 4 个关键值和 1 个评价）：
 *   - **【S】** `sh600000` 浦发银行｜10:30｜买入 10.50
 *     ｜跌幅 -3.21%｜连涨 1天｜距开盘 -1.20%｜HJ10Δ +0.85 / MACDΔ +0.012｜稳健
 *
 * 字段含义：
 *   跌幅    = 价格跌幅% = (末低点收盘 − 首低点收盘) / 首低点收盘 × 100
 *             代表背离链的价差幅度，越大越强
 *   连涨    = 连涨天数（买入日往前数连续「收盘价>前一日收盘价」的天数）
 *             连涨1天 = T-1 日收阳（止跌确认）
 *   距开盘  = 信号距开盘% = (买入价 − T日开盘价) / T日开盘价 × 100
 *             正数=追高（信号出现时已高于开盘）
 *   HJ10Δ  = 日线HJ10(T) − 日线HJ10(T-1)，> 0 且越大越安全
 *   MACDΔ  = 日线MACD柱(T) − 日线MACD柱(T-1)，> 0 且越大越安全
 *   评价    = 综合 Delta 的安全评级
 *             稳健（Δ>1，翻转率 0%）/ 一般（Δ 0.2~1，翻转率 <5%）/ 临界（Δ<0.2，翻转率 20%）
 */
function formatHitLine(hit) {
  const buyTime = hit.buyDatetime ?? hit.chain?.[hit.chain.length - 1]?.turn?.datetime ?? '';
  const clock = buyTime.includes(' ') ? buyTime.split(' ')[1] : buyTime;
  const scale = hit.scale ?? 1;
  const price = Number.isFinite(hit.perf?.buyPrice) ? (hit.perf.buyPrice * scale).toFixed(2) : '-';
  const name = hit.name || '';

  // 维度 1：价格跌幅%
  const drop = Number.isFinite(hit.priceDropPct) ? `${hit.priceDropPct.toFixed(2)}%` : '-';
  // 维度 2：连涨天数
  const upDays = Number.isFinite(hit.upDays) ? `${hit.upDays}天` : '-';
  // 辅助：信号距开盘
  const fromOpen = hit.perf?.signalFromOpen;
  const openText = Number.isFinite(fromOpen)
    ? `｜距开盘 ${fromOpen > 0 ? '+' : ''}${fromOpen.toFixed(2)}%`
    : '';
  // 日线 Delta
  const hj = hit.dailyCompare?.hj10Delta;
  const md = hit.dailyCompare?.macdDelta;
  const deltaParts = [];
  if (Number.isFinite(hj)) deltaParts.push(`HJ10Δ ${hj > 0 ? '+' : ''}${hj.toFixed(2)}`);
  if (Number.isFinite(md)) deltaParts.push(`MACDΔ ${md > 0 ? '+' : ''}${md.toFixed(3)}`);
  const deltaText = deltaParts.length ? `｜${deltaParts.join(' / ')}` : '';
  // 安全评价
  const evalResult = dailyDeltaEval(hit);
  const evalText = evalResult.text ? `｜**${evalResult.text}**` : '';

  const warn = isChasing(hit) ? '⚠️ ' : '';
  const grade = dropGradeOf(hit);
  const gradeText = grade === 'S' ? '**【S】** ' : '';

  return `- ${warn}${gradeText}\`${hit.market}${hit.code}\` ${name}｜${clock}｜买入 ${price}｜跌幅 ${drop}｜连涨 ${upDays}${openText}${deltaText}${evalText}`;
}

/**
 * 只含股票名称的极简消息 —— 用于「一目了然」扫一眼。
 *
 * 格式：名称用顿号/空格连成一整段，不列代码、不列价格。
 * 钉钉 markdown 对超长单行会自动换行，所以整段连排也看得清。
 *
 * @param {object[]} hits
 * @param {{date: string, time: string, total?: number}} meta
 * @returns {{title: string, text: string}}
 */
export function renderNamesOnly(hits, meta) {
  const total = meta.total ?? hits.length;
  const chaseList = hits.filter((hit) => isChasing(hit));
  const chaseCount = chaseList.length;
  const gradeCount = { S: 0, A: 0, B: 0 };
  for (const hit of hits) gradeCount[dropGradeOf(hit)] += 1;

  // S 级名称后加「★」，追高的加「*」
  const names = hits.map((hit) => {
    const base = hit.name || `${hit.market}${hit.code}`;
    const grade = dropGradeOf(hit);
    const marks = (grade === 'S' ? '★' : '') + (isChasing(hit) ? '*' : '');
    return marks ? `${base}${marks}` : base;
  });
  const titleParts = [`共${total}只`];
  if (gradeCount.S > 0) titleParts.push(`S级${gradeCount.S}`);
  if (chaseCount > 0) titleParts.push(`追高${chaseCount}`);
  const title = `${DEFAULT_KEYWORD}｜股票名称 ${meta.date} ${meta.time} ${titleParts.join(' ')}`;

  const lines = [];
  lines.push(`## ${DEFAULT_KEYWORD}｜股票名称（${total} 只）`);
  lines.push('');
  lines.push(`**${meta.time}**`);
  lines.push('');
  if (names.length === 0) {
    lines.push('今天没有符合条件的股票。');
  } else {
    // 每行 8 个名称，便于手机端阅读
    const perLine = 8;
    for (let i = 0; i < names.length; i += perLine) {
      lines.push(names.slice(i, i + perLine).join('　'));
    }
    const legends = [];
    if (gradeCount.S > 0) {
      legends.push('带★ = S级（价格跌幅≥2.24% 且 连涨1天，实证 T+1最高收益 11.07%，胜率99%）');
    }
    if (chaseCount > 0) legends.push('带* = 追高（信号出现时已高于当日开盘）');
    if (legends.length > 0) {
      lines.push('');
      for (const l of legends) lines.push(`> ${l}`);
    }
  }
  return { title, text: lines.join('\n') };
}
