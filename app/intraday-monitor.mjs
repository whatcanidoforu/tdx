#!/usr/bin/env node
/**
 * 盘中定时监控 —— 在指定时点扫描当天买点并推送到钉钉。
 *
 * 时间点（每个 15 分钟 K 线收盘后 0.5 分钟）：
 *   09:45:30 10:00:30 10:15:30 ...
 *   13:16 13:31 13:46 14:01 14:16 14:31 14:46 15:01
 *
 * 每个时点执行：
 *   node hj-pivot-scanner.mjs --start=<当天> --end=<当天> --th=20 --md=1 --rc=25 --no-dif --period=15
 * 然后把结果摘要 + 局域网下载链接推到钉钉。
 *
 * 用法：
 *   node intraday-monitor.mjs                    常驻，到点自动执行
 *   node intraday-monitor.mjs --once             立即执行一次（测试用）
 *   node intraday-monitor.mjs --once --force     忽略交易日/时间限制，强制跑一次
 *   node intraday-monitor.mjs --times=09:45:30,10:00:30 自定义时点（支持到秒）
 *
 * 配置文件（自动创建）：push/config.json
 *
 * @module app/intraday-monitor
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { sendMarkdown, sendText, renderMarkdown, renderNamesOnly } from './push/dingtalk.js';
import { sendFile, sendImage as sendFileImage } from './push/dingtalk-file.js';
import { generateNamesImage } from './push/names-image.js';
import { startLanServer } from './push/lan-server.js';

const APP_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)));
const CONFIG_FILE = join(APP_DIR, 'push', 'config.json');
const STATE_FILE = join(APP_DIR, 'push', 'state.json');
/** 日志统一放在项目根目录的 logs/ 下（已被 .gitignore 忽略）。 */
const LOG_DIR = join(APP_DIR, 'logs');
const OUT_DIR = join(APP_DIR, 'intraday-output');

/** 默认时点：每个 15 分钟 K 线收盘后 0.5 分钟。
 *  15 分钟 K 线收盘在 :45 / :00 / :15 / :30，收盘后 30 秒取数（原为 +1 分钟）。 */
export const DEFAULT_TIMES = Object.freeze([
  '09:45:30', '10:00:30', '10:15:30', '10:30:30', '10:45:30', '11:00:30', '11:15:30', '11:30:30',
  '13:15:30', '13:30:30', '13:45:30', '14:00:30', '14:15:30', '14:30:30', '14:45:30', '15:00:30',
]);

/**
 * 扫描参数（必须与你手敲的命令完全一致）。
 *
 * 特别注意最后两个日线条件：不加它们会从 5 只变成 234 只。
 * false 表示「筛选日线 HJ10 不下降 / MACD 柱不缩小」，不是「不过滤」。
 *
 * --stream（必需）：
 *   5 分钟数据深挖到 25 个月后（单只约 24000 根），非流式模式会把全量 K 线
 *   同时留在内存里，需要约 20 GB，7 GB 堆直接 OOM。
 *   流式模式边读边扫、用完即弃，实测 7 GB 堆稳定跑通。
 *
 * --sort=time：
 *   按买入时间倒序（最新买点在最前），钉钉文案、名称图片和 xlsx 保持同一顺序。
 *   （曾经用 --sort=score，但那样同一只股票的时间会乱跳，不便按时间跟踪。）
 *
 * 故意不加 --min-daily-delta：
 *   该阈值为规避「盘中信号收盘消失」而设，但实测会过滤掉 77%~90% 的信号
 *   （早盘尤其严重）。盘中监控需要尽量多的信号，故不启用。
 */
const SCAN_ARGS = Object.freeze([
  '--th=20',
  '--md=1',
  '--rc=25',
  '--no-dif',
  '--period=15',
  // 日线筛选：false=只留「不下降/不缩小」的信号。
  // 想取消筛选，启动时加 --daily-hj10-down=null / --no-daily-filter，
  // 命令行透传的参数排在 SCAN_ARGS 之后，会覆盖这里的默认值。
  '--daily-hj10-down=null', // false true null
  '--daily-macd-down=null', // false true null
  '--stream',
  // 按买入时间倒序（最新买点在最前），与钉钉文案/图片/xlsx 保持一致
  '--sort=time',
  // 速度优化（实测 97 秒 → 27 秒，结果完全一致）：
  //   1) 本地只读尾部 2400 根（约 50 天），不再每次读全量 2 万+ 根
  //   2) 并发 12（6 台主机 × 2 连接），拉取阶段近似线性加快
  //   注意：--gap-probe 不能调小（实测 80 会让结果从 111 变 112），保持默认 400
  '--tail-bars=2400',
  '--concurrency=12',
]);

/* ------------------------------------------------------------ 工具 */

const pad = (v) => String(v).padStart(2, '0');

/** 当天日期 YYYYMMDD。 */
function todayCompact(now = new Date()) {
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
}

/** 当天日期 YYYY-MM-DD。 */
function todayDash(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * 求「最近的交易日」。
 *
 *   今天是交易日 → 返回今天
 *   今天是周末   → 回退到最近的周五
 *   今天已开盘前（09:30 之前）→ 仍是今天（当天 K 线还没生成，但扫描器会处理）
 *
 * 法定节假日无法只靠日期判断（需要交易日历），这里只处理周末。
 * 如果撞上节假日，扫描结果为 0 只，不会误报。
 *
 * @param {Date} [now]
 * @returns {{dateDash: string, dateCompact: string, isToday: boolean}}
 */
export function resolveTradingDate(now = new Date()) {
  const probe = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let back = 0;
  // 最多回退 7 天，避免死循环
  while (back < 7) {
    const day = probe.getDay();
    if (day !== 0 && day !== 6) break;
    probe.setDate(probe.getDate() - 1);
    back += 1;
  }
  const dateDash = todayDash(probe);
  return {
    dateDash,
    dateCompact: dateDash.replace(/-/g, ''),
    isToday: back === 0,
  };
}

/** 当前时钟 HH:mm。 */
function clock(now = new Date()) {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** 当前时钟 HH:mm:ss。 */
function clockSec(now = new Date()) {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

/** 把 "HH:MM" 或 "HH:MM:SS" 解析成当天秒数。 */
export function parseClockSeconds(t) {
  const parts = String(t).split(':').map(Number);
  return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0);
}

/** 当天秒数。 */
function nowSeconds(now = new Date()) {
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

/** 距离下一个时点还有多少毫秒（今天剩余优先，否则明天第一个）。 */
function msUntilNextTime(sortedTimes, now = new Date()) {
  const nowSec = nowSeconds(now);
  const ms = now.getMilliseconds();
  for (const t of sortedTimes) {
    const s = parseClockSeconds(t);
    if (s > nowSec) return (s - nowSec) * 1000 - ms;
  }
  const first = parseClockSeconds(sortedTimes[0] ?? '00:00');
  return (86400 - nowSec + first) * 1000 - ms;
}

/** 是否周末。 */
function isWeekend(now = new Date()) {
  const day = now.getDay();
  return day === 0 || day === 6;
}

/** 追加日志（控制台 + 文件）。 */
function createLogger() {
  if (!existsSync(LOG_DIR)) mkdirSync(LOG_DIR, { recursive: true });
  return (line, options = {}) => {
    const stamp = new Date().toLocaleString('zh-CN', { hour12: false });
    const text = `[${stamp}] ${line}`;
    console.log(text);
    if (options.file !== false) {
      try {
        const date = todayCompact();
        writeFileSync(join(LOG_DIR, `${date}.log`), `${text}\n`, { flag: 'a', encoding: 'utf8' });
      } catch {
        // 日志失败不影响主流程
      }
    }
  };
}

/* ------------------------------------------------------------ 配置 */

/** 读取或创建默认配置。 */
function loadConfig() {
  if (!existsSync(CONFIG_FILE)) {
    const defaultConfig = {
      webhook: '',
      keyword: '通知',
      times: [...DEFAULT_TIMES],
      lanServerPort: 8899,
      enableLanServer: true,
      maxListItems: 20,
      tdxHome: 'D:\\MyTools\\new_tdx',
      note: '把钉钉机器人 webhook 填到 webhook 字段（含 access_token）',
    };
    mkdirSync(join(APP_DIR, 'push'), { recursive: true });
    writeFileSync(CONFIG_FILE, `${JSON.stringify(defaultConfig, null, 2)}\n`, 'utf8');
    return defaultConfig;
  }
  try {
    return JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
  } catch (error) {
    throw new Error(`配置文件损坏：${CONFIG_FILE}（${error.message}）`);
  }
}

/** 记录最近一次运行（仅用于排查，不参与推送逻辑）。 */
function saveState(state) {
  try {
    writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  } catch {
    // 忽略
  }
}

/* ------------------------------------------------------------ 扫描 */

/**
 * 拼出「调用扫描器」的完整参数表。
 *
 * 单独抽成函数，是为了让 --dry-run 打印的命令与真正执行的**完全一致**，
 * 不会出现「打印一套、跑另一套」。
 *
 * @param {{tdxHome: string, dateDash: string, scanArgs?: string[], outDir: string}} options
 * @returns {string[]}
 */
function buildScanArgs(options) {
  return [
    join(APP_DIR, 'hj-pivot-scanner.mjs'),
    `--start=${options.dateDash}`,
    `--end=${options.dateDash}`,
    ...SCAN_ARGS,
    // 命令行透传的参数放最后，这样能覆盖 SCAN_ARGS 里的默认值
    //   例：--daily-hj10-down=null 取消默认的日线筛选
    ...(options.scanArgs ?? []),
    `--tdx=${options.tdxHome}`,
    `--out=${options.outDir}`,
  ];
}

/**
 * 调用扫描器，返回 { outDir, stdout }。
 *
 * 输出目录按【扫描日期】建（不是今天），否则用 --date 测历史日期时会
 * 读到别的日期的旧文件，导致「0 只命中」时误发上次结果。
 *
 * @param {{tdxHome: string, dateDash: string, dateCompact: string, log: Function,
 *   scanArgs?: string[]}} options
 */
function runScanner(options) {
  return new Promise((resolvePromise, rejectPromise) => {
    const outDir = join(OUT_DIR, options.dateCompact);
    const args = buildScanArgs({ ...options, outDir });
    const child = spawn(process.execPath, args, {
      cwd: APP_DIR,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    // 实时透传扫描器输出到屏幕和日志文件，同时累积起来供后续解析
    const forward = (text) => {
      for (const line of text.split(/\r?\n/)) {
        if (line.trim() === '') continue;
        options.log(`  │ ${line}`);
      }
    };
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdout += text;
      forward(text);
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderr += text;
      forward(text);
    });

    const timer = setTimeout(() => {
      child.kill();
      rejectPromise(new Error('扫描超时（10 分钟）'));
    }, 10 * 60 * 1000);

    child.on('error', (error) => {
      clearTimeout(timer);
      rejectPromise(error);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        rejectPromise(new Error(`扫描失败（退出码 ${code}）：${stderr || stdout.slice(-500)}`));
        return;
      }
      resolvePromise({ outDir, stdout, stderr });
    });
  });
}

/** 从扫描输出目录里找最新的 xlsx 和 csv。 */
function findOutputFiles(outDir) {
  if (!existsSync(outDir)) return { xlsx: null, csv: null };
  let names = [];
  try {
    names = readdirSync(outDir);
  } catch {
    return { xlsx: null, csv: null };
  }
  // 按修改时间取最新，避免名字排序误判
  const pick = (ext, exclude = []) => {
    const candidates = names
      .filter((name) => name.endsWith(ext) && !exclude.some((e) => name.includes(e)))
      .map((name) => {
        const full = join(outDir, name);
        let mtime = 0;
        try {
          mtime = statSync(full).mtimeMs;
        } catch {
          mtime = 0;
        }
        return { full, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime);
    return candidates.length > 0 ? candidates[0].full : null;
  };
  return {
    xlsx: pick('.xlsx'),
    csv: pick('.csv', ['统计']),
  };
}

/** 读目录下的文件名列表（容错）。 */
function readdirNames(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/**
 * 从扫描日志里提取命中数。扫描器把表格打到 stdout，
 * 这里改用更可靠的方式：直接读 CSV 行数。
 *
 * @param {string} outDir
 * @returns {number}
 */
function countCsvRows(outDir) {
  // 与 findOutputFiles 保持一致：按修改时间取最新，不能用文件名排序
  // （同一天可能同时存在 _drop2.csv 等不同参数的历史产物）
  const csv = findOutputFiles(outDir).csv;
  if (!csv) return 0;
  try {
    const content = readFileSync(csv, 'utf8').replace(/^\uFEFF/, '');
    const lines = content.split(/\r?\n/).filter(Boolean);
    return Math.max(0, lines.length - 1);
  } catch {
    return 0;
  }
}

/** 从扫描日志里解析命中列表（代码 + 名称 + 买入时间）。 */
function parseHitsFromLog(stdout) {
  const hits = [];
  const rowRegex = /^\s*(\d+)\s+([a-z]{2}\d{6})\s+(\S+)\s+(\d+)\s+([\d.]+)→([\d.]+)\s+(-?[\d.]+)%\s+([\d.]+)/gm;
  let match;
  while ((match = rowRegex.exec(stdout)) !== null) {
    const [, , code, name, , , , dropPct, price] = match;
    hits.push({
      market: code.slice(0, 2),
      code: code.slice(2),
      name: name === '-' ? '' : name,
      priceDropPct: Number(dropPct),
      perf: { buyPrice: Number(price) },
      scale: 1,
      buyDatetime: '',
      chain: [],
    });
  }
  return hits;
}

/**
 * 从 CSV 里解析全部命中。
 *
 * 必须把推送要用的字段全部带上，否则 renderMarkdown 拿不到数据：
 *   基础：代码 / 名称 / 买入时间 / 买入价 / 价格跌幅% / 连涨天数 / 跌幅评级
 *   日线：HJ10Δ / MACDΔ（反转评价由推送侧用这两个值算）
 *   多周期：30/60/120分 与 日线的 HJ10态、MACD态
 */
export function parseHitsFromCsv(outDir) {
  // 按修改时间取最新（与 findOutputFiles 一致）。
  // 曾经按文件名排最后一个，会误选 _drop2.csv 这类历史文件：
  // 实测 2026-12-16 出现「xlsx 111 只 / 钉钉图片 36 只」不一致。
  const csvPath = findOutputFiles(outDir).csv;
  if (!csvPath) return [];
  let content;
  try {
    content = readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return [];
  }
  const lines = content.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]);
  const idx = (name) => header.indexOf(name);

  const iCode = idx('代码');
  const iName = idx('名称');
  const iBuy = idx('买入时间');
  const iPrice = idx('买入价');
  const iDrop = idx('价格跌幅%');
  const iUpDays = idx('连涨天数');
  const iGrade = idx('跌幅评级');
  const iHjDelta = idx('日线HJ10_T减T1');
  const iMacdDelta = idx('日线MACD_T减T1');
  const iSignalOpen = idx('信号距开盘%');
  const iSignalPrev = idx('信号距昨收%');
  // 多周期状态列
  const stateCols = {
    '30H': idx('30分HJ10态'),
    '30M': idx('30分MACD态'),
    '60H': idx('60分HJ10态'),
    '60M': idx('60分MACD态'),
    '120H': idx('120分HJ10态'),
    '120M': idx('120分MACD态'),
    DayH: idx('日线HJ10态'),
    DayM: idx('日线MACD态'),
  };

  // 解析数值：空串 → null
  const num = (cells, i) => {
    if (i < 0) return null;
    const v = cells[i];
    if (v === undefined || v === '') return null;
    const x = Number(v);
    return Number.isFinite(x) ? x : null;
  };

  const hits = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    const code = cells[iCode] ?? '';
    if (!/^[a-z]{2}\d{6}$/.test(code)) continue;
    hits.push({
      market: code.slice(0, 2),
      code: code.slice(2),
      name: cells[iName] ?? '',
      buyDatetime: cells[iBuy] ?? '',
      priceDropPct: num(cells, iDrop),
      // 连涨天数：0 也要保留（0 是有效值，代表没连涨）
      upDays: num(cells, iUpDays),
      gradeFromCsv: iGrade >= 0 ? (cells[iGrade] ?? '') : '',
      perf: {
        buyPrice: num(cells, iPrice),
        signalFromOpen: num(cells, iSignalOpen),
        // 目前跌幅 = (买入价 − T-1日收盘价) / T-1日收盘价 × 100
        signalFromPrev: num(cells, iSignalPrev),
      },
      dailyCompare: {
        hj10Delta: num(cells, iHjDelta),
        macdDelta: num(cells, iMacdDelta),
      },
      multiState: {
        hj10: {
          '30': stateCols['30H'] >= 0 ? (cells[stateCols['30H']] || null) : null,
          '60': stateCols['60H'] >= 0 ? (cells[stateCols['60H']] || null) : null,
          '120': stateCols['120H'] >= 0 ? (cells[stateCols['120H']] || null) : null,
          Day: stateCols.DayH >= 0 ? (cells[stateCols.DayH] || null) : null,
        },
        macd: {
          '30': stateCols['30M'] >= 0 ? (cells[stateCols['30M']] || null) : null,
          '60': stateCols['60M'] >= 0 ? (cells[stateCols['60M']] || null) : null,
          '120': stateCols['120M'] >= 0 ? (cells[stateCols['120M']] || null) : null,
          Day: stateCols.DayM >= 0 ? (cells[stateCols.DayM] || null) : null,
        },
      },
      scale: 1,
      chain: [],
    });
  }
  // 统一按「买入时间」倒序（最新在上，旧的在下）。
  // 这样推送文案、名称图片、以及透传给钉钉的 xlsx 都是同一个顺序。
  hits.sort((a, b) => {
    const ta = a.buyDatetime ?? '';
    const tb = b.buyDatetime ?? '';
    if (ta === tb) return 0;
    return ta < tb ? 1 : -1;
  });
  return hits;
}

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

/* ------------------------------------------------------------ 单次执行 */

/**
 * 执行一次「扫描 + 推送」。
 *
 * @param {object} options
 */
async function runOnce(options) {
  const log = options.log;
  const config = options.config;
  const now = new Date();
  // 支持 --date=YYYY-MM-DD 覆盖（用于非交易日测试）
  const overrideDate = options.dateOverride ?? null;
  // 日期范围用「最近的交易日」：今天交易日就是今天，周末回退到上一个周五
  const trading = resolveTradingDate(now);
  const dateDash = overrideDate ?? trading.dateDash;
  const dateCompact = dateDash.replace(/-/g, '');
  const time = clock(now);

  log(`── 开始执行 ${dateDash} ${time}${(!overrideDate && !trading.isToday) ? '（今天是周末，自动回退到最近交易日）' : ''} ──`);

  // 1. 扫描
  const scanStart = Date.now();
  let scanResult;
  try {
    scanResult = await runScanner({
      tdxHome: config.tdxHome ?? 'D:\\MyTools\\new_tdx',
      dateDash,
      dateCompact,
      log,
      // 命令行透传的扫描参数（会覆盖 SCAN_ARGS 的默认值）
      scanArgs: options.scanArgs ?? [],
    });
  } catch (error) {
    log(`✘ 扫描失败：${error.message}`);
    if (options.push !== false && config.webhook) {
      await sendText({
        webhook: config.webhook,
        keyword: config.keyword,
        content: `${dateDash} ${time} 扫描失败：${error.message}`,
      }).catch(() => {});
    }
    return { ok: false, error: error.message };
  }
  const scanSeconds = ((Date.now() - scanStart) / 1000).toFixed(0);
  log(`  扫描完成，耗时 ${scanSeconds} 秒`);

  // 2. 解析结果
  const hits = parseHitsFromCsv(scanResult.outDir);
  const files = findOutputFiles(scanResult.outDir);
  log(`  当天买点：${hits.length} 只`);

  // --push=false：只扫描 + 本地保存文件，不发任何钉钉消息
  if (options.push === false) {
    log('  推送已关闭（--push=false），结果仅保存在本地');
    if (files.xlsx) log(`     xlsx：${files.xlsx}`);
    if (files.csv) log(`     csv ：${files.csv}`);
    log(`── 执行结束 ${clock()} ──`);
    return { ok: true, hits: hits.length, pushed: false, outDir: scanResult.outDir };
  }

  // 3. 推送
  //
  // 顺序：先发 xlsx 文件（企业内部应用，手机可直接预览），再发文字列表（Webhook）。
  // 文字列表列出**全部**股票，不截断、不提「新增」。
  const pushFile = config.pushFile !== false;
  const pushSummary = config.pushSummary !== false;

  {
    // 5.1 发文件
    //
    // 注意：扫描器在「0 只命中」时不生成 xlsx，但输出目录里可能还留着
    // 同一天早先时点生成的文件。直接发会发出旧数据，所以这里必须判断。
    if (pushFile && hits.length === 0) {
      log('  本次 0 只命中，不发文件（避免发出当日早先时点的旧文件）');
    } else if (pushFile && files.xlsx) {
      if (!config.agentId || !config.userIds || config.userIds.length === 0) {
        log('  ⚠️ 未配置 agentId/userIds，跳过文件推送（编辑 push/config.json）');
      } else {
        try {
          const result = await sendFile({
            appKey: config.appKey,
            appSecret: config.appSecret,
            agentId: config.agentId,
            userIds: config.userIds,
            filePath: files.xlsx,
          });
          log(`  ✔ xlsx 已发送（${(statSync(files.xlsx).size / 1024).toFixed(0)} KB，task_id=${result.taskId}）`);
        } catch (error) {
          log(`  ✘ xlsx 发送失败：${error.message}`);
          log('    将改用文本摘要推送');
        }
      }
    } else if (pushFile && !files.xlsx) {
      log('  ⚠️ 没找到生成的 xlsx（可能本次 0 只命中）');
    }

    // 5.2 发文本摘要（列出全部股票，不截断、不提新增）
    if (pushSummary && config.webhook) {
      const chunks = chunkHitsForMessage(hits, 3500);
      const totalChunks = chunks.length;
      let sentOk = 0;
      for (const [index, chunk] of chunks.entries()) {
        const partLabel = totalChunks > 1 ? `（${index + 1}/${totalChunks}）` : '';
        const text = renderMarkdown(chunk, {
          date: dateDash,
          time,
          total: hits.length,
        });
        const title = `${config.keyword}｜HJ10 ${dateDash} ${time} 选出 ${hits.length} 只${partLabel}`;
        const result = await sendMarkdown({
          webhook: config.webhook,
          keyword: config.keyword,
          title,
          text,
        });
        if (!result.ok) {
          log(`  ✘ 摘要第 ${index + 1}/${totalChunks} 条推送失败：${result.errmsg}（errcode ${result.errcode}）`);
        } else {
          sentOk += 1;
        }
        // 钉钉机器人限流 20 条/分钟，多批之间等一下
        if (index < totalChunks - 1) await sleep(3000);
      }
      if (sentOk === totalChunks) {
        log(`  ✔ 文本摘要已推送：${hits.length} 只全部列出（${totalChunks} 条消息）`);
      } else {
        log(`  ⚠️ 文本摘要部分失败：成功 ${sentOk}/${totalChunks} 条`);
      }

      // 5.3 追加一条「只含股票名称」的消息，便于一目了然
      if (config.pushNames !== false) {
        await sleep(1500);
        const namesMsg = renderNamesOnly(hits, {
          date: dateDash,
          time,
          total: hits.length,
        });
        const namesResult = await sendMarkdown({
          webhook: config.webhook,
          keyword: config.keyword,
          title: namesMsg.title,
          text: namesMsg.text,
        });
        if (namesResult.ok) {
          log(`  ✔ 股票名称消息已推送（${hits.length} 只）`);
        } else {
          log(`  ✘ 股票名称消息推送失败：${namesResult.errmsg}（errcode ${namesResult.errcode}）`);
        }
      }

      // 5.4 生成股票名称图片并作为工作通知发送
      //     钉钉 Webhook 只能显示公网图片 URL，本地图片必须走企业内部应用
      if (config.pushNamesImage !== false && hits.length > 0) {
        if (!config.agentId || !config.userIds || config.userIds.length === 0) {
          log('  ⚠️ 未配置 agentId/userIds，跳过名称图片');
        } else {
          await sleep(1500);
          const imageResult = await generateNamesImage({
            title: `HJ10底背离 ${dateDash} ${time}（${hits.length}只）`,
            names: hits.map((hit) => hit.name || `${hit.market}${hit.code}`),
            // 追高标记：信号出现时股价已高于当日开盘
            chase: hits.map((hit) => {
              const v = hit.perf?.signalFromOpen;
              return Number.isFinite(v) && v > 0;
            }),
            // S 级标记：价格跌幅≥2.24% 且 连涨1天（实证 T+1最高收益 11.07%，胜率 99%）
            gradeS: hits.map((hit) => {
              const absDrop = Math.abs(Number(hit.priceDropPct));
              const days = Number(hit.upDays);
              return Number.isFinite(absDrop) && absDrop >= 2.24
                && Number.isFinite(days) && days === 1;
            }),
            // 买入时间：图片按 15 分钟分组显示（最新一组在上）
            times: hits.map((hit) => hit.buyDatetime ?? ''),
            outputPath: join(OUT_DIR, dateCompact, 'names.png'),
          });
          if (!imageResult.ok) {
            log(`  ⚠️ 名称图片生成失败：${imageResult.error}`);
          } else {
            log(`  · 名称图片已生成（${(imageResult.sizeBytes / 1024).toFixed(0)} KB）`);
            try {
              const sent = await sendFileImage({
                appKey: config.appKey,
                appSecret: config.appSecret,
                agentId: config.agentId,
                userIds: config.userIds,
                imagePath: imageResult.path,
              });
              log(`  ✔ 名称图片已发送（task_id=${sent.taskId}）`);
            } catch (error) {
              log(`  ✘ 名称图片发送失败：${error.message}`);
            }
          }
        }
      }
    } else if (!config.webhook) {
      log('  ⚠️ 未配置 webhook，跳过文本摘要');
    }
  }

  // 6. 保存运行状态（仅用于日志/排查，不再用于「新增」判断）
  saveState({
    date: dateCompact,
    lastTime: time,
    lastRunAt: now.toISOString(),
  });

  log(`── 执行结束 ${clock()} ──`);
  return { ok: true, hits: hits.length, outDir: scanResult.outDir };
}

/** 数组分块。 */
function chunkArray(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out.length > 0 ? out : [[]];
}

/**
 * 按「估算的 markdown 字节数」把命中结果分条。
 *
 * 钉钉 markdown 正文上限 20000 字节，但留足余量更稳（中文 1 字约 3 字节 + markdown 开销）。
 * 这里按每条预估字符数上限切分，保证每条都能发出去。
 *
 * @param {object[]} hits
 * @param {number} maxChars 每条消息最多包含的股票行字符预算
 * @returns {object[][]}
 */
function chunkHitsForMessage(hits, maxChars = 3500) {
  if (hits.length === 0) return [[]];
  const out = [];
  let current = [];
  let budget = maxChars;
  for (const hit of hits) {
    // 估算这一行占用的字符数（代码+名称+时间+价格+跌幅 ≈ 45）
    const cost = 50;
    if (current.length > 0 && budget - cost < 0) {
      out.push(current);
      current = [];
      budget = maxChars;
    }
    current.push(hit);
    budget -= cost;
  }
  if (current.length > 0) out.push(current);
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------ 常驻调度 */

function printBanner(times, extraArgs = [], push = null) {
  console.log('══════════════════════════════════════════');
  console.log('  盘中监控 - HJ10 底背离定时扫描');
  console.log('══════════════════════════════════════════');
  console.log('');
  console.log('  执行时点（每个 15 分钟 K 线收盘后 30 秒）：');
  console.log(`    ${times.slice(0, 8).join('  ')}`);
  console.log(`    ${times.slice(8).join('  ')}`);
  console.log('');
  console.log(`  扫描参数：${SCAN_ARGS.join(' ')}`);
  if (extraArgs.length > 0) {
    console.log(`  覆盖参数：${extraArgs.join(' ')}`);
  }
  console.log('  日期范围：当天 ~ 当天');
  console.log('  推送目标：钉钉（xlsx 工作通知 + 群文字摘要）');
  if (push === false) {
    console.log('  ⚠️ 推送已关闭（--push=false）：只扫描、本地保存，不发钉钉');
  }
  console.log('');
  console.log('  按 Ctrl+C 停止');
  console.log('══════════════════════════════════════════');
  console.log('');
}

/**
 * 常驻模式：等到下一个时点再执行。
 *
 * @param {object} options
 */
async function runDaemon(options) {
  const log = options.log;
  const config = options.config;
  const times = options.times ?? config.times ?? [...DEFAULT_TIMES];
  const sorted = [...times].sort();

  printBanner(sorted, options.scanArgs ?? [], options.push ?? null);
  log('✔ 监控已启动，程序会一直运行，请保持窗口开着（可最小化）');

  // 局域网服务：默认不启用（文件走钉钉工作通知，不需要本地下载）
  let lanServer = null;
  if (config.enableLanServer === true) {
    try {
      lanServer = await startLanServer({
        rootDir: OUT_DIR,
        port: config.lanServerPort ?? 8899,
        log,
      });
    } catch (error) {
      log(`  ⚠️ 局域网服务启动失败：${error.message}（不影响推送）`);
    }
  }

  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    log('收到退出信号，正在停止…');
    if (lanServer) await lanServer.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  // 主循环：每分钟检查一次是否到点，并定期打印倒计时
  let lastFiredKey = null;
  let lastStatusAt = 0;

  for (;;) {
    if (stopped) break;
    const now = new Date();
    const nowSec = nowSeconds(now);

    // 每周/每日状态提示（首次启动立即打印，之后每 10 分钟一次）
    if (Date.now() - lastStatusAt > 10 * 60 * 1000) {
      lastStatusAt = Date.now();
      const status = describeNextRun(sorted, now, options.force === true);
      log(`  ⏳ ${status}`);
    }

    // 到点判断：按秒比较（支持 HH:MM 与 HH:MM:SS）。
    // 允许 2 秒容差，避免定时器抖动导致错过。
    for (const t of sorted) {
      const target = parseClockSeconds(t);
      if (nowSec >= target && nowSec <= target + 2) {
        const fireKey = `${todayCompact(now)}|${t}`;
        if (lastFiredKey !== fireKey) {
          lastFiredKey = fireKey;
          try {
            await runOnce({
              log,
              config,
              lanPort: lanServer?.port ?? config.lanServerPort ?? 8899,
              dateOverride: options.dateOverride,
              force: options.force,
              scanArgs: options.scanArgs ?? [],
              push: options.push,
            });
          } catch (error) {
            log(`✘ 执行异常：${error.message}`);
          }
          break;
        }
      }
    }

    // 睡到下一个时点（最长 1 秒轮询，保证秒级精度；空闲时可睡到下一个整秒）
    const msUntil = msUntilNextTime(sorted, new Date());
    const wait = msUntil > 1000 ? 1000 : Math.max(50, msUntil);
    await sleep(wait);
  }
}

/**
 * 描述「下一次什么时候跑」，让用户知道程序在等而不是卡住。
 *
 * @param {string[]} sortedTimes
 * @param {Date} now
 * @returns {string}
 */
function describeNextRun(sortedTimes, now, force = false) {
  const nowSec = nowSeconds(now);
  const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const todayName = weekdayNames[now.getDay()];
  const trading = resolveTradingDate(now);

  const remainingToday = sortedTimes.filter((t) => parseClockSeconds(t) > nowSec);

  // 今天还有时点
  if (remainingToday.length > 0) {
    const next = remainingToday[0];
    const target = parseClockSeconds(next);
    const seconds = target - nowSec;
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    const dateHint = trading.isToday
      ? '扫描今天的行情'
      : `扫描 ${trading.dateDash}（最近的交易日）的行情`;
    return `等待下一个时点 ${next}（还有 ${minutes} 分钟）｜${todayName}｜${dateHint}`;
  }

  // 今天已结束，找下一个有行情的工作日
  let daysAhead = 1;
  for (;;) {
    const probe = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
    if (!isWeekend(probe)) {
      const nextTime = sortedTimes[0];
      const name = weekdayNames[probe.getDay()];
      return `今天（${todayName}）的时点已全部结束，下次执行：${name} ${nextTime}`;
    }
    daysAhead += 1;
  }
}

/* ------------------------------------------------------------ 入口 */

/**
 * 判断是否作为主脚本被直接运行（被 import 时不启动）。
 * 这样测试文件可以安全 import 工具函数。
 */
function isMainModule() {
  if (!process.argv[1]) return false;
  const normalize = (value) => resolve(value).replace(/\\/g, '/').toLowerCase();
  return normalize(import.meta.url.replace(/^file:\/\/\/?/, '')) === normalize(process.argv[1]);
}

function parseCliArgs(argv) {
  const options = {
    once: false, force: false, times: null, help: false, dryRun: false,
    // 是否推送钉钉：null = 未指定（按 config 走），true/false = 强制
    push: null,
    // 未识别的参数原样透传给扫描器，会拼在 SCAN_ARGS 之后（后者优先覆盖）
    scanArgs: [],
  };
  for (const arg of argv) {
    if (arg === '--once') options.once = true;
    else if (arg === '--force') options.force = true;
    else if (arg === '--dry-run' || arg === '--print-args') options.dryRun = true;
    else if (arg === '--no-push') options.push = false;
    else if (arg.startsWith('--push=')) {
      const raw = arg.slice(7).trim().toLowerCase();
      if (raw === 'true' || raw === '1' || raw === 'yes' || raw === 'on') options.push = true;
      else if (raw === 'false' || raw === '0' || raw === 'no' || raw === 'off') options.push = false;
      else {
        // 记到 scanArgs 会让扫描器报错；这里直接抛，提示更清楚
        throw new Error(`--push 的取值只能是 true 或 false，收到: ${arg.slice(7)}`);
      }
    } else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg.startsWith('--date=')) options.dateOverride = arg.slice(7);
    else if (arg.startsWith('--times=')) {
      options.times = arg.slice(8).split(',').map((t) => t.trim()).filter(Boolean);
    } else if (arg.startsWith('--port=')) {
      options.port = Number(arg.slice(7));
    } else if (arg.startsWith('--')) {
      // 透传给 hj-pivot-scanner.mjs
      //   例：--daily-hj10-down=null  取消默认的日线筛选
      options.scanArgs.push(arg);
    }
  }
  return options;
}

function printHelp() {
  console.log([
    '盘中定时监控 —— 在指定时点扫描当天买点并推送钉钉',
    '',
    '用法：',
    '  node intraday-monitor.mjs              常驻，到点自动执行',
    '  node intraday-monitor.mjs --once       立即执行一次（测试）',
    '  node intraday-monitor.mjs --once --force  忽略交易日限制强制跑',
    '  node intraday-monitor.mjs --times=09:45:30,10:00:30  自定义时点（支持 HH:MM:SS）',
    '  node intraday-monitor.mjs --port=8899  局域网服务端口',
    '',
    '推送开关：',
    '  --push=true    正常推送（默认）',
    '  --push=false   只扫描 + 本地保存，不发任何钉钉消息',
    '  --no-push      等价于 --push=false',
    '',
    '覆盖扫描参数（未识别的参数会透传给扫描器，并覆盖上面的默认值）：',
    '  node intraday-monitor.mjs --once --daily-hj10-down=null',
    '      取消「日线HJ10不下降」筛选',
    '  node intraday-monitor.mjs --once --no-daily-filter',
    '      同时取消日线 HJ10 与 MACD 两个筛选',
    '  node intraday-monitor.mjs --once --min-drop=2 --rc=50',
    '      追加其它扫描参数',
    '',
    `默认时点：${DEFAULT_TIMES.join(' ')}`,
    '',
    `配置文件：${CONFIG_FILE}`,
    `输出目录：${OUT_DIR}`,
    `日志目录：${LOG_DIR}`,
  ].join('\n'));
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    printHelp();
    return;
  }
  const log = createLogger();
  const config = loadConfig();
  if (cli.port) config.lanServerPort = cli.port;

  // --dry-run：只打印最终会执行的扫描命令，不扫描、不推送
  if (cli.dryRun) {
    const now = new Date();
    const trading = resolveTradingDate(now);
    const dateDash = cli.dateOverride ?? trading.dateDash;
    const args = buildScanArgs({
      tdxHome: config.tdxHome ?? 'D:\\MyTools\\new_tdx',
      dateDash,
      scanArgs: cli.scanArgs,
      outDir: join(OUT_DIR, dateDash.replace(/-/g, '')),
    });
    console.log(`扫描日期：${dateDash}`);
    console.log(`透传参数：${cli.scanArgs.length > 0 ? cli.scanArgs.join(' ') : '（无）'}`);
    console.log('');
    console.log('最终执行的命令：');
    console.log(`  "${process.execPath}" ${args.map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ')}`);
    return;
  }

  if (cli.once) {
    // 立刻执行一次：周末不拦截，而是自动用最近交易日
    await runOnce({
      log,
      config,
      lanPort: config.lanServerPort,
      dateOverride: cli.dateOverride,
      force: cli.force,
      scanArgs: cli.scanArgs,
      push: cli.push,
    });
    return;
  }

  await runDaemon({
    log,
    config,
    times: cli.times,
    force: cli.force,
    dateOverride: cli.dateOverride,
    scanArgs: cli.scanArgs,
    push: cli.push,
  });
}

if (isMainModule()) {
  main().catch((error) => {
    console.error(`启动失败：${error.message}`);
    process.exit(1);
  });
}
