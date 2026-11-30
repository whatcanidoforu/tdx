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

  // 多周期状态分布：日线双降（好）/ 日线升减（差）
  const stateCount = { good: 0, bad: 0, mid: 0, na: 0 };
  for (const hit of hits) {
    const ms = hit.multiState;
    if (!ms) { stateCount.na += 1; continue; }
    const dh = ms.hj10?.Day;
    const dm = ms.macd?.Day;
    if (dh === '下降减速' && dm === '下降减速') stateCount.good += 1;
    else if (dh === '上升减速' || dm === '上升减速') stateCount.bad += 1;
    else stateCount.mid += 1;
  }
  if (stateCount.good > 0) summary.push(`日线双降 ${stateCount.good}`);
  if (stateCount.bad > 0) summary.push(`⚠日线升减 ${stateCount.bad}`);

  lines.push(`> ${summary.join('｜')}`);
  lines.push('');
  // 图例：说明三行的字段含义
  lines.push('> 每只 3 行：');
  lines.push('> 1) 代码 名称 评级连涨 反转');
  lines.push('> 2) 时间 买入价 跌幅(相对昨收)');
  lines.push('> 3) 日/30分的 HJ10态/MACD态');
  lines.push('> 评级 S = 跌幅≥2.24% 且 连涨1天');
  lines.push('> 升加=涨且加速 升减=涨但减慢 降减=跌但减慢 降加=跌且加速');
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
 * HJ10 和 MACD 量级差约 10 倍，必须用不同阈值：
 *   HJ10Δ  : 典型 ±4，最大 10.91
 *   MACDΔ  : 典型 ±0.13，最大 9.82
 *
 * 分档依据（60 只股票 28997 个交易日，14:45 时点实测）：
 *   HJ10Δ ≥ 0.5   → 单独翻转率 0.09%
 *   MACDΔ ≥ 0.01  → 单独翻转率 0.45%
 *   两者同时达标 → 联合翻转率 0.32%，保留 78.5% 的信号
 *
 * 「翻转」= 盘中满足日线条件，收盘后不满足（信号消失）
 *
 * @param {object} hit
 * @returns {{level: 'safe'|'warn'|'risk'|'na', text: string}}
 */
function dailyDeltaEval(hit) {
  const dc = hit.dailyCompare;
  if (!dc) return { level: 'na', text: '' };
  const hj = dc.hj10Delta;
  const md = dc.macdDelta;
  const hjOk = Number.isFinite(hj);
  const mdOk = Number.isFinite(md);
  if (!hjOk && !mdOk) return { level: 'na', text: '' };

  const hjSafe = hjOk && hj >= 0.5;
  const mdSafe = mdOk && md >= 0.01;
  const hjRisk = hjOk && hj < 0.2;
  const mdRisk = mdOk && md < 0.005;

  if (hjSafe && mdSafe) return { level: 'safe', text: '稳健' };
  if (hjRisk && mdRisk) return { level: 'risk', text: '临界' };
  if (hjSafe || mdSafe) return { level: 'warn', text: '一般' };
  if (hjRisk || mdRisk) return { level: 'risk', text: '临界' };
  return { level: 'warn', text: '一般' };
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
/**
 * 单只买点渲染成两行（钉钉会自动换行，所以主动分行保证整齐）。
 *
 * 第一行：代码 | 名称 | 跌幅评级 | 连涨天 | 反转评价 |
 * 第二行：买入时间 | 买入价 | 目前跌幅(相对昨收) |
 * 第三行：多周期状态
 *
 * 字段含义：
 *   代码     = sh600000 完整代码
 *   名称     = 股票名称
 *   跌幅评级 = S/A/B，S = 价格跌幅≥2.24% 且 连涨1天
 *   连涨天   = 连涨天数（0 也显示，代表没连涨）
 *   反转评价 = 稳健 / 一般 / 临界
 *   买入时间 = 信号出现时刻 HH:MM
 *   买入价   = 信号拐点那根 15 分钟 K 线的收盘价
 *   目前跌幅 = 信号距昨收% = (买入价 − T-1日收盘价) / T-1日收盘价 × 100
 *              负数 = 当前价低于昨收（在跌），正数 = 高于昨收
 *   状态     = H=HJ10 M=MACD柱，日/30 两个周期
 *              升加=上升加速 升减=上升减速 降减=下降减速 降加=下降加速
 */
function formatHitLine(hit) {
  const buyTime = hit.buyDatetime ?? '';
  const clock = buyTime.includes(' ') ? buyTime.split(' ')[1] : buyTime;
  const scale = hit.scale ?? 1;
  const price = Number.isFinite(hit.perf?.buyPrice) ? (hit.perf.buyPrice * scale).toFixed(2) : '-';
  const name = hit.name || '';
  const fullCode = `${hit.market}${hit.code}`;

  // 跌幅评级
  const grade = hit.gradeFromCsv || dropGradeOf(hit);
  // 连涨天数：0 是有效值
  const upDays = Number.isFinite(hit.upDays) ? String(hit.upDays) : '-';
  // 反转评价
  const evalText = dailyDeltaEval(hit).text || '-';

  // 目前跌幅（相对昨收）
  const fromPrev = hit.perf?.signalFromPrev;
  const curDrop = Number.isFinite(fromPrev)
    ? `${fromPrev > 0 ? '+' : ''}${fromPrev.toFixed(2)}%`
    : '-';

  // 多周期状态简写（四象限 → 两字缩写）
  //   上升加速→升加  上升减速→升减  下降加速→降加  下降减速→降减
  const abbr = (s) => {
    if (!s) return '-';
    if (s === '上升加速') return '升加';
    if (s === '上升减速') return '升减';
    if (s === '下降加速') return '降加';
    if (s === '下降减速') return '降减';
    return '平';
  };
  const ms = hit.multiState;

  // 拆成 3 行，每行控制在钉钉手机端可显示宽度内（约 28 个字符）
  //
  // ⚠️ 钉钉 markdown 换行的坑（逐一实测）：
  //    · 单个 \n                → 被吞掉，两行合并
  //    · 行尾两个空格 + \n      → 不稳定（部分客户端仍合并）
  //    · \n\n（空行）           → 断开列表项，间距过大
  //    · <br>                   → ✅ 稳定生效，钉钉 markdown 支持 HTML 换行
  //
  // 布局（每只股票占 3 行）：
  //   第1行：代码 名称 **S**连1 **稳健**
  //   第2行：时间 买入价 跌幅
  //   第3行：日HJ10态/MACD态 30分HJ10态/MACD态
  //
  // 加粗规则（用户指定）：
  //   · 跌幅评级 S → **S**（A/B 不加粗，避免满屏粗体）
  //   · 反转评价 稳健 → **稳健**
  //   · 状态中的「降减」→ **降减**（实测最优状态，三年稳定 +1.6%~+2.1%）
  //
  // ⚠️ 加粗会占用字符宽度（** 算 2 字符），所以每加一处必须相应省字。

  // 状态缩写：降减要加粗，所以单独处理
  const stateCell = (s) => {
    const a = abbr(s);
    return a === '降减' ? '**降减**' : a;
  };

  const dayPair = `${stateCell(ms?.hj10?.Day)}/${stateCell(ms?.macd?.Day)}`;
  const h30Pair = `${stateCell(ms?.hj10?.['30'])}/${stateCell(ms?.macd?.['30'])}`;

  // 评级：S 加粗
  const gradeText = grade === 'S' ? '**S**' : grade;
  // 反转评价：稳健加粗
  const evalBold = evalText === '稳健' ? '**稳健**' : evalText;

  const line1 = `**${fullCode}** ${name || '-'} ${gradeText}连${upDays} ${evalBold}`;
  const line2 = `　${clock} 买${price} ${curDrop}`;
  const line3 = `　日${dayPair} 30${h30Pair}`;
  return `- ${line1}<br>${line2}<br>${line3}`;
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
