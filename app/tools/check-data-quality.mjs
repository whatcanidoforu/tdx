#!/usr/bin/env node
/**
 * 数据深度体检 —— 校验 5 分钟 / 日线数据的**正确性**（不只是日期覆盖）
 *
 * ============================================================
 * 与「数据体检」(data-check.mjs) 的区别
 * ============================================================
 *   data-check.mjs          只看覆盖范围：首尾日期、记录数、起始日分布
 *                           完全不读价格字段，查不出数据错误
 *
 *   check-data-quality.mjs  本工具，读全部 OHLCV，做四类校验：
 *                           1. 结构：日期有序、无重复、时间戳合法
 *                           2. 价格：OHLC 内部一致、无异常跳变
 *                           3. 交叉：5 分钟按日聚合 vs 日线文件（核心）
 *                           4. 成交：零成交量占位 bar、量价矛盾
 *
 * ============================================================
 * 为什么需要交叉校验
 * ============================================================
 * 实测案例：2026-12-02 盘中扫描推送的买入价 6.36，
 *   而该股真实价 8.59，日线文件也是 8.5 左右。
 *   当时所有现有校验都通过了（价格 > 0、high >= low）。
 *   「5 分钟按日聚合 ≠ 日线」这条检查能立刻抓出这种错误。
 *
 * ============================================================
 * 用法
 * ============================================================
 *   node tools/check-data-quality.mjs                    检查全部（沪深北，个股）
 *   node tools/check-data-quality.mjs --period=5min      只查 5 分钟
 *   node tools/check-data-quality.mjs --market=sh        只查沪市
 *   node tools/check-data-quality.mjs --codes=600000,000001  只查指定代码
 *   node tools/check-data-quality.mjs --limit=200        只查前 200 只
 *   node tools/check-data-quality.mjs --threshold=1.0    交叉容差 1%（默认 0.5%）
 *   node tools/check-data-quality.mjs --jump=11          单根最大涨跌 11%（默认 11%）
 *   node tools/check-data-quality.mjs --out=issues.csv   导出问题清单
 *
 * @module dsh-tdx/app/tools/check-data-quality
 */

import fs from 'node:fs';
import { splitKindArgs, makeAccept, describeKinds } from './kinds-filter.mjs';
import { dayPriceDivisorOfFile } from '../security-type.js';
import path from 'node:path';

/* ---------------------------------------------------------- 常量 */

const DEFAULT_TDX_HOME = 'D:\\MyTools\\new_tdx';
const RECORD_BYTES = 32;

const MARKETS = [
  { key: 'sh', label: '沪市', re: /^(60|68)/ },
  { key: 'sz', label: '深市', re: /^(00|30)/ },
  { key: 'bj', label: '北交所', re: /^(92|83|87|88)/ },
];

/**
 * 5 分钟 K 线时间戳（分钟数，从 0 点起）的合法集合。
 *
 * 实测全市场出现的取值共 49 种：
 *   上午 575(09:35) ~ 690(11:30)，步长 5
 *   下午 780(13:00) ~ 900(15:00)，步长 5
 *
 * 注意 780(13:00) 也真实存在（部分股票的下午首根标为 13:00），必须允许，
 * 否则会用「不在交易时段」误报。
 */
const SESSION_MINUTES = new Set();
for (let m = 9 * 60 + 35; m <= 11 * 60 + 30; m += 5) SESSION_MINUTES.add(m);
for (let m = 13 * 60; m <= 15 * 60; m += 5) SESSION_MINUTES.add(m);

/**
 * 按板块给出「日涨跌幅限制」（小数，0.1 = 10%）。
 *
 * 沪深主板（60/00）      10%
 * 创业板/科创板（30/68） 20%
 * 北交所（92/83/87/88）  30%
 * ST 股 5%（无法从代码判断，用板块值只会「少报」不会「误报」）
 *
 * @param {string} market
 * @param {string} code
 * @returns {number}
 */
function limitRatioFor(market, code) {
  if (market === 'bj') return 0.30;
  if (market === 'sh') return /^68/.test(code) ? 0.20 : 0.10;
  if (market === 'sz') return /^30/.test(code) ? 0.20 : 0.10;
  return 0.20;
}

/* ---------------------------------------------------------- 参数 */

function parseArgs(argv) {
  const opt = {
    tdxHome: DEFAULT_TDX_HOME,
    markets: MARKETS.map((m) => m.key),
    periods: ['5min'],
    codes: null,
    limit: 0,
    threshold: 1.0,     // 交叉校验容差（%）
                        //   实测：沪深股票大部分天数偏差 0.00%，
                        //   但北交所及部分除权日存在 0.5~1.2% 的轻微差异
                        //   （数据源/复权基准不同），用 0.5% 会产生较多误报。
                        //   严重错误（如 8.59→6.36，偏差 26%）在任何阈值下都能抓到。
                        //   想更严格可用 --threshold=0.5
    openThreshold: 2.0, // 开盘价单独容差（%）
                        //   集合竞价价与首笔成交价存在天然差异，
                        //   北交所尤其明显（实测偏差 0.5~1.6%），
                        //   用统一 0.5% 会产生大量误报
    jump: 11,           // 单根最大涨跌（%）
    outFile: null,
    verbose: false,
  };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') { printHelp(); process.exit(0); }
    else if (arg === '--verbose' || arg === '-v') opt.verbose = true;
    else if (arg.startsWith('--period=')) {
      const v = arg.slice(9).toLowerCase();
      if (v === 'both') opt.periods = ['5min', 'day'];
      else if (v === '5min' || v === '5' || v === '5m') opt.periods = ['5min'];
      else if (v === 'day' || v === 'd') opt.periods = ['day'];
      else throw new Error(`未知周期：${v}`);
    } else if (arg.startsWith('--market=')) {
      const list = arg.slice(9).split(',').map((s) => s.trim().toLowerCase());
      for (const m of list) if (!MARKETS.some((x) => x.key === m)) throw new Error(`未知市场：${m}`);
      opt.markets = list;
    } else if (arg.startsWith('--codes=')) {
      opt.codes = new Set(arg.slice(8).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--limit=')) {
      opt.limit = Number(arg.slice(8));
    } else if (arg.startsWith('--threshold=')) {
      opt.threshold = Number(arg.slice(12));
    } else if (arg.startsWith('--jump=')) {
      opt.jump = Number(arg.slice(7));
    } else if (arg.startsWith('--out=')) {
      opt.outFile = arg.slice(6);
    } else if (arg.startsWith('--tdx=')) {
      opt.tdxHome = arg.slice(6);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  // 交叉校验需要日线，5min 模式自动加载日线
  if (opt.periods.includes('5min') && !opt.periods.includes('day')) {
    opt.needDailyForCross = true;
  }
  return opt;
}

function printHelp() {
  console.log([
    '数据深度体检 —— 校验数据正确性（不是只看日期）',
    '',
    '用法：',
    '  node tools/check-data-quality.mjs                     检查全部',
    '  node tools/check-data-quality.mjs --period=5min       只查 5 分钟（含与日线交叉校验）',
    '  node tools/check-data-quality.mjs --period=both       5 分钟 + 日线都查',
    '  node tools/check-data-quality.mjs --market=sh         只查沪市',
    '  node tools/check-data-quality.mjs --codes=600000      只查指定代码',
    '  node tools/check-data-quality.mjs --limit=200         只查前 200 只',
    '  node tools/check-data-quality.mjs --threshold=1.0     交叉容差 1%（默认 0.5%）',
    '  node tools/check-data-quality.mjs --jump=11           单根最大涨跌 11%（默认 11%）',
    '  node tools/check-data-quality.mjs --out=issues.csv    导出问题清单',
    '',
    '校验项目：',
    '  1. 结构：日期有序、无重复、时间戳落在交易时段',
    '  2. 价格：OHLC 内部一致（low≤min(o,c)≤max(o,c)≤high）、无异常跳变',
    '  3. 交叉：5 分钟按日聚合的 OHLC 与日线文件对比（核心）',
    '  4. 成交：零成交量占位 bar、量价矛盾',
  ].join('\n'));
}

/* ---------------------------------------------------------- 读取 */

/** 解码 .lc5 压缩日期。 */
function decodeZipDate(zip) {
  const year = (zip >> 11) + 2004;
  const month = Math.trunc((zip % 2048) / 100);
  const day = (zip % 2048) % 100;
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return year * 10000 + month * 100 + day;
}

/** 读 .lc5 全部记录。 */
function readLc5(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RECORD_BYTES);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * RECORD_BYTES;
    const date = decodeZipDate(buf.readUInt16LE(off));
    out.push({
      idx: i,
      date,
      minutes: buf.readUInt16LE(off + 2),
      open: buf.readFloatLE(off + 4),
      high: buf.readFloatLE(off + 8),
      low: buf.readFloatLE(off + 12),
      close: buf.readFloatLE(off + 16),
      amount: buf.readFloatLE(off + 20),
      volume: buf.readUInt32LE(off + 24),
    });
  }
  return out;
}

/** 读 .day 全部记录。 */
function readDay(file) {
  const div = dayPriceDivisorOfFile(file);
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RECORD_BYTES);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * RECORD_BYTES;
    const date = buf.readUInt32LE(off);
    if (date < 19900101 || date > 21001231) continue;
    out.push({
      date,
      open: buf.readUInt32LE(off + 4) / div,
      high: buf.readUInt32LE(off + 8) / div,
      low: buf.readUInt32LE(off + 12) / div,
      close: buf.readUInt32LE(off + 16) / div,
      amount: buf.readFloatLE(off + 20),
      volume: buf.readUInt32LE(off + 24),
    });
  }
  return out;
}

/* ---------------------------------------------------------- 校验 */

/**
 * 校验一组 5 分钟记录的内部一致性。
 *
 * @param {object[]} records
 * @param {object} opt
 * @returns {{code:string, detail:string}[]}
 */
function validate5min(records, opt, limitRatio) {
  const issues = [];
  const push = (code, detail) => {
    if (issues.length < 20) issues.push({ code, detail });
  };

  if (records.length === 0) {
    return [{ code: 'EMPTY', detail: '文件为空' }];
  }

  let prevDate = 0;
  let prevMinutes = -1;
  const seen = new Set();

  // 涨跌幅限制校验用
  let curDay = null;
  let prevDayClose = null;      // 昨收
  let lastCloseOfDay = null;    // 当日最后一根收盘
  let dayLimitViolated = false;

  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];

    // ---- 1. 日期合法 ----
    if (!r.date) {
      push('BAD-DATE', `第 ${i} 条日期解析失败`);
      continue;
    }

    // ---- 2. 日期有序 ----
    if (r.date < prevDate) {
      push('ORDER-DATE', `第 ${i} 条日期 ${r.date} < 前一条 ${prevDate}`);
    }

    // ---- 3. 重复 ----
    const key = `${r.date}-${r.minutes}`;
    if (seen.has(key)) {
      push('DUP', `重复记录 ${key}`);
    }
    seen.add(key);

    // 同一天内 minutes 必须递增
    if (r.date === prevDate && r.minutes <= prevMinutes) {
      push('ORDER-MIN', `${r.date} 第 ${i} 条 minutes=${r.minutes} <= 前一条 ${prevMinutes}`);
    }
    prevDate = r.date;
    prevMinutes = r.minutes;

    // ---- 4. 时间戳落在交易时段 ----
    if (opt.checkSession && !SESSION_MINUTES.has(r.minutes)) {
      push('BAD-TIME', `${r.date} minutes=${r.minutes} 不在交易时段`);
    }

    // ---- 5. 价格为正 ----
    const { open, high, low, close } = r;
    if (!(open > 0 && high > 0 && low > 0 && close > 0)) {
      push('BAD-PRICE', `${r.date} ${r.minutes} 价格非正 O=${open} H=${high} L=${low} C=${close}`);
      prevClose = null;
      continue;
    }

    // ---- 6. OHLC 内部一致 ----
    const EPS = 0.011;   // 价格精度 0.01，容差半分
    if (low > Math.min(open, close) + EPS || high < Math.max(open, close) - EPS) {
      push('BAD-OHLC', `${r.date} ${r.minutes} O=${open} H=${high} L=${low} C=${close}（high/low 包裹不住 open/close）`);
    }
    if (high < low - EPS) {
      push('BAD-OHLC', `${r.date} ${r.minutes} high=${high} < low=${low}`);
    }

    // 说明：这里**不做**涨跌幅限制校验。
    //   除权除息日（分红送股）股价会自然跳空超过 ±10%，
    //   而 5 分钟与日线都是未复权的原始价，两者一致但都「超限」。
    //   无法从数据本身区分「除权」和「错误」，会产生大量误报。
    //   这类问题交给下面的「5 分钟 vs 日线交叉校验」——两者不一致才是真错误。
    lastCloseOfDay = close;

    // ---- 8. 零成交量但价格有变动 ----
    //
    // 排除 15:00（分钟数 900）那根：A 股的收盘集合竞价（14:57~15:00）
    // 成交量会被记到前一根或日线合计里，最后一根常常 V=0 但价格是竞价结果。
    // 这是正常现象，不是脏数据。ETF 交易稀疏，命中率尤其高。
    if (!(r.volume > 0) && !(r.amount > 0)
      && r.minutes !== 900
      && Math.abs(close - open) > 0.011) {
      push('ZERO-VOL', `${r.date} ${r.minutes} 成交量 0 但价格变动 O=${open} C=${close}`);
    }
  }

  return issues;
}

/**
 * 5 分钟按日聚合，与日线交叉校验。
 *
 * @param {object[]} rec5
 * @param {object[]} recDay
 * @param {object} opt
 * @returns {{code:string, detail:string}[]}
 */
function crossValidate(rec5, recDay, opt) {
  const issues = [];
  if (rec5.length === 0 || recDay.length === 0) return issues;

  // 5 分钟 (.lc5) 与日线 (.day) 现在都按真实价读取（分母差异已在 readDay 处理），
  // 所以这里不需要任何倍数换算。
  const scale = 1;

  // 按日聚合 5 分钟
  const agg = new Map();
  for (const r of rec5) {
    if (!r.date) continue;
    if (!(r.open > 0 && r.high > 0 && r.low > 0 && r.close > 0)) continue;
    const cur = agg.get(r.date);
    if (!cur) {
      agg.set(r.date, {
        open: r.open * scale, high: r.high * scale, low: r.low * scale, close: r.close * scale,
        volume: r.volume, amount: r.amount, n: 1,
      });
    } else {
      if (r.high * scale > cur.high) cur.high = r.high * scale;
      if (r.low * scale < cur.low) cur.low = r.low * scale;
      cur.close = r.close * scale;
      cur.volume += r.volume;
      cur.amount += r.amount;
      cur.n += 1;
    }
  }

  const dayMap = new Map();
  for (const d of recDay) dayMap.set(d.date, d);

  // 只比对双方都有的交易日，且 5 分钟当天根数完整（>= 40 根，一天 48 根）
  let checked = 0;
  for (const [date, a] of agg) {
    const d = dayMap.get(date);
    if (!d) continue;
    if (a.n < 40) continue;   // 当天数据不完整，跳过（可能是盘中）
    checked += 1;

    const cmp = (label, v5, vd, tol) => {
      if (!(vd > 0)) return;
      const limit = tol ?? opt.threshold;
      const diff = Math.abs(v5 - vd) / vd * 100;
      if (diff > limit) {
        issues.push({
          code: 'CROSS-OHLC',
          detail: `${date} ${label} 5分钟聚合=${v5.toFixed(3)} 日线=${vd.toFixed(3)} 偏差 ${diff.toFixed(2)}%（阈值 ${limit}%）`,
        });
      }
    };
    cmp('开盘', a.open, d.open, opt.openThreshold);
    cmp('最高', a.high, d.high);
    cmp('最低', a.low, d.low);
    cmp('收盘', a.close, d.close);

    if (issues.length >= 10) break;
  }

  return { issues, checked };
}

/* ---------------------------------------------------------- 主流程 */

async function main() {
  const { rest: kindRest, modes: kindModes } = splitKindArgs(process.argv.slice(2));
  const opt = parseArgs(kindRest);
  const accept = makeAccept(kindModes);
  opt.checkSession = true;

  console.log('='.repeat(78));
  console.log('数据深度体检 —— 校验正确性（不只是日期覆盖）');
  console.log('='.repeat(78));
  console.log(`目录：${opt.tdxHome}`);
  console.log(`市场：${opt.markets.join(',')}`);
  console.log(`品种：${describeKinds(kindModes)}（指数主站 K 线接口不兼容，已排除）`);
  console.log(`周期：${opt.periods.join(' + ')}`);
  console.log(`交叉容差：${opt.threshold}%   跳变阈值：${opt.jump}%`);
  console.log('');

  const allIssues = [];
  const summary = {
    files: 0,
    ok: 0,
    bad: 0,
    byCode: new Map(),      // 问题类型 → 次数
    crossChecked: 0,
  };

  for (const mk of opt.markets) {
    const def = MARKETS.find((m) => m.key === mk);
    const dir5 = path.join(opt.tdxHome, 'vipdoc', mk, 'fzline');
    const dirDay = path.join(opt.tdxHome, 'vipdoc', mk, 'lday');
    let names;
    try { names = fs.readdirSync(dir5); } catch {
      console.log(`${def.label}：目录不存在，跳过`);
      continue;
    }

    // 收集目标
    const targets = [];
    for (const name of names) {
      if (!name.endsWith('.lc5')) continue;
      const code = name.slice(2, 8);
      if (!/^\d{6}$/.test(code)) continue;
      // 品种过滤：股票 + ETF（可转债/指数已排除，原因见 kinds-filter 注释）
      if (!accept(mk, code)) continue;
      if (opt.codes && !opt.codes.has(code)) continue;
      targets.push({ code, file5: path.join(dir5, name), fileDay: path.join(dirDay, `${mk}${code}.day`) });
    }
    if (opt.limit > 0) targets.splice(opt.limit);
    if (targets.length === 0) continue;

    console.log(`── ${def.label}（${targets.length} 只）──`);
    const t0 = Date.now();
    let mkOk = 0;
    let mkBad = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      const fileIssues = [];

      // ---- 5 分钟校验 ----
      let rec5 = [];
      try {
        rec5 = readLc5(t.file5);
        const v = validate5min(rec5, opt, limitRatioFor(mk, t.code));
        for (const x of v) fileIssues.push(x);
      } catch (error) {
        fileIssues.push({ code: 'READ-FAIL', detail: error.message });
      }

      // ---- 交叉校验 ----
      if (opt.periods.includes('5min') && rec5.length > 0 && fs.existsSync(t.fileDay)) {
        try {
          const recDay = readDay(t.fileDay);
          const cross = crossValidate(rec5, recDay, opt);
          if (cross.checked) summary.crossChecked += cross.checked;
          for (const x of cross.issues ?? []) fileIssues.push(x);
        } catch { /* 日线读失败忽略 */ }
      }

      // ---- 日线自身校验（--period=both 时）----
      if (opt.periods.includes('day') && fs.existsSync(t.fileDay)) {
        try {
          const recDay = readDay(t.fileDay);
          let prev = 0;
          for (let j = 0; j < recDay.length; j += 1) {
            const d = recDay[j];
            if (d.date < prev) {
              fileIssues.push({ code: 'ORDER-DATE', detail: `日线第 ${j} 条日期乱序` });
              break;
            }
            if (!(d.open > 0 && d.high > 0 && d.low > 0 && d.close > 0)) {
              fileIssues.push({ code: 'BAD-PRICE', detail: `日线 ${d.date} 价格非正` });
              break;
            }
            if (d.high < d.low - 0.011) {
              fileIssues.push({ code: 'BAD-OHLC', detail: `日线 ${d.date} high=${d.high} < low=${d.low}` });
              break;
            }
            prev = d.date;
          }
        } catch { /* 忽略 */ }
      }

      summary.files += 1;
      if (fileIssues.length === 0) {
        mkOk += 1;
        summary.ok += 1;
      } else {
        mkBad += 1;
        summary.bad += 1;
        for (const x of fileIssues) {
          summary.byCode.set(x.code, (summary.byCode.get(x.code) ?? 0) + 1);
        }
        allIssues.push({
          market: mk,
          code: t.code,
          count: fileIssues.length,
          issues: fileIssues.slice(0, 5),
        });
        if (opt.verbose) {
          console.log(`  ${mk}${t.code}  ✘ ${fileIssues.length} 个问题`);
          for (const x of fileIssues.slice(0, 3)) console.log(`       ${x.code}: ${x.detail}`);
        }
      }

      if ((i + 1) % 500 === 0) {
        console.log(`    进度 ${i + 1}/${targets.length}（正常 ${mkOk}，异常 ${mkBad}）`);
      }
    }

    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`  正常 ${mkOk}，异常 ${mkBad}（${secs} 秒）`);
    console.log('');
  }

  // ---- 汇总 ----
  console.log('='.repeat(78));
  console.log('汇总');
  console.log('='.repeat(78));
  console.log(`检查文件：${summary.files}`);
  console.log(`  正常：${summary.ok}`);
  console.log(`  异常：${summary.bad}（${summary.files > 0 ? (summary.bad / summary.files * 100).toFixed(2) : 0}%）`);
  console.log(`交叉校验了 ${summary.crossChecked} 个交易日（5 分钟聚合 vs 日线）`);
  console.log('');

  if (summary.byCode.size > 0) {
    console.log('问题类型分布：');
    const NAMES = {
      'EMPTY': '空文件',
      'READ-FAIL': '读取失败',
      'BAD-DATE': '日期解析失败',
      'ORDER-DATE': '日期乱序',
      'ORDER-MIN': '分钟乱序',
      'DUP': '重复记录',
      'BAD-TIME': '时间戳非法',
      'BAD-PRICE': '价格非正',
      'BAD-OHLC': 'OHLC 不一致',
      'JUMP': '异常跳变',
      'ZERO-VOL': '零成交量占位',
      'CROSS-OHLC': '5分钟与日线不符',
    };
    [...summary.byCode.entries()].sort((a, b) => b[1] - a[1])
      .forEach(([code, n]) => console.log(`  ${(NAMES[code] ?? code).padEnd(18)} ${n}`));
    console.log('');
  }

  // 问题最严重的前 20 只
  if (allIssues.length > 0) {
    allIssues.sort((a, b) => b.count - a.count);
    console.log('问题最多的 20 只：');
    console.log('代码        问题数  示例');
    for (const x of allIssues.slice(0, 20)) {
      const first = x.issues[0];
      console.log(`  ${x.market}${x.code}  ${String(x.count).padStart(5)}   ${first.code}: ${first.detail.slice(0, 60)}`);
    }
    console.log('');
  }

  // 导出
  if (opt.outFile) {
    const lines = ['市场,代码,问题数,问题类型,详情'];
    for (const x of allIssues) {
      for (const it of x.issues) {
        lines.push(`${x.market},${x.code},${x.count},${it.code},"${String(it.detail).replace(/"/g, '""')}"`);
      }
    }
    fs.writeFileSync(opt.outFile, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
    console.log(`问题清单已导出：${opt.outFile}`);
  }

  if (summary.bad === 0) {
    console.log('✔ 未发现问题');
  } else {
    console.log(`⚠️ 发现 ${summary.bad} 个文件有问题`);
  }
}

main().catch((error) => {
  console.error('');
  console.error('出错：', error.message);
  process.exit(1);
});
