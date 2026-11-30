/**
 * 多周期状态分析 —— 30/60/120分钟/日线 的 HJ10 和 MACD 状态
 *
 * ============================================================
 * ★ 状态定义（四象限，必须精确理解）★
 * ============================================================
 *
 * 对任意周期的指标（HJ10 或 MACD柱），用连续三根 K 线的值判断：
 *   v1 = 前两根之前那根（T-2）
 *   v2 = 前一根（T-1）
 *   v3 = 当前根（T，即信号确认的那根）
 *
 *   d1 = v2 - v1   （前一段的变化量）
 *   d2 = v3 - v2   （当前段的变化量）
 *
 * 四种状态：
 *   上升加速 = d1 > 0 且 d2 > d1        （涨且在涨得更快）
 *   上升减速 = d1 > 0 且 0 < d2 <= d1   （涨但在涨得慢）
 *   下降加速 = d1 < 0 且 d2 < d1        （跌且在跌得更快）
 *   下降减速 = d1 < 0 且 d1 <= d2 < 0   （跌但在跌得慢，即衰减）
 *
 * 边界情况：
 *   d1 == 0 时，看 d2 的符号：
 *     d2 > 0 → 上升加速
 *     d2 < 0 → 下降加速
 *     d2 == 0 → 持平（单独一类）
 *
 * ============================================================
 * 多周期定义
 * ============================================================
 *   30 分钟  = 2 根 15 分钟聚合成 1 根（一天 8 根）
 *   60 分钟  = 4 根 15 分钟聚合成 1 根（一天 4 根）
 *   120 分钟 = 8 根 15 分钟聚合成 1 根（一天 2 根）
 *   日线     = 直接读 .day 文件
 *
 * ============================================================
 * 目标变量
 * ============================================================
 *   y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100
 *   买入价 = 信号拐点那根 15 分钟 K 线的收盘价
 */
import fs from 'node:fs';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const RB = 32;

function decodeZipDate(zip) {
  const y = (zip >> 11) + 2004;
  const m = Math.trunc((zip % 2048) / 100);
  const d = (zip % 2048) % 100;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return y * 10000 + m * 100 + d;
}

function readDay(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RB);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * RB;
    const date = buf.readUInt32LE(off);
    if (date < 19900101 || date > 21001231) continue;
    out.push({
      date,
      open: buf.readUInt32LE(off + 4) / 100,
      high: buf.readUInt32LE(off + 8) / 100,
      low: buf.readUInt32LE(off + 12) / 100,
      close: buf.readUInt32LE(off + 16) / 100,
    });
  }
  return out.sort((a, b) => a.date - b.date);
}

function readLc5(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / RB);
  const byDay = new Map();
  for (let i = 0; i < n; i += 1) {
    const off = i * RB;
    const date = decodeZipDate(buf.readUInt16LE(off));
    if (!date) continue;
    const o = buf.readFloatLE(off + 4);
    const h = buf.readFloatLE(off + 8);
    const l = buf.readFloatLE(off + 12);
    const c = buf.readFloatLE(off + 16);
    if (!(o > 0 && h > 0 && l > 0 && c > 0)) continue;
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date).push({ mins: buf.readUInt16LE(off + 2), open: o, high: h, low: l, close: c });
  }
  for (const arr of byDay.values()) arr.sort((a, b) => a.mins - b.mins);
  return byDay;
}

function emaSeries(values, n) {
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

/** 在任意 bar 序列上算 HJ10 和 MACD */
function calcIndicators(bars) {
  const n = bars.length;
  const hj7 = bars.map((b) => (2 * b.close + b.high + b.low) / 4);
  const hj8 = new Array(n).fill(NaN);
  const hj9 = new Array(n).fill(NaN);
  for (let i = 12; i < n; i += 1) {
    let lo = Infinity; let hi = -Infinity;
    for (let k = i - 12; k <= i; k += 1) { lo = Math.min(lo, bars[k].low); hi = Math.max(hi, bars[k].high); }
    hj8[i] = lo; hj9[i] = hi;
  }
  const ratio = new Array(n).fill(NaN);
  for (let i = 0; i < n; i += 1) {
    const d = hj9[i] - hj8[i];
    if (!Number.isFinite(d)) continue;
    ratio[i] = d === 0 ? 50 : ((hj7[i] - hj8[i]) / d) * 100;
  }
  const hj10 = emaSeries(ratio, 13);

  const closes = bars.map((b) => b.close);
  const e12 = emaSeries(closes, 12);
  const e26 = emaSeries(closes, 26);
  const dif = closes.map((_, i) => e12[i] - e26[i]);
  const dea = emaSeries(dif, 9);
  const macd = dif.map((v, i) => 2 * (v - dea[i]));
  return { hj10, macd };
}

/**
 * 判断「四象限状态」
 *
 * @param {number} v1 T-2 的值
 * @param {number} v2 T-1 的值
 * @param {number} v3 T 的值
 * @returns {'上升加速'|'上升减速'|'下降加速'|'下降减速'|'持平'|null}
 */
function judgeState(v1, v2, v3) {
  if (!Number.isFinite(v1) || !Number.isFinite(v2) || !Number.isFinite(v3)) return null;
  const d1 = v2 - v1;
  const d2 = v3 - v2;
  const EPS = 1e-9;
  if (Math.abs(d1) < EPS && Math.abs(d2) < EPS) return '持平';
  if (d1 > 0) {
    return d2 > d1 ? '上升加速' : '上升减速';
  }
  if (d1 < 0) {
    return d2 < d1 ? '下降加速' : '下降减速';
  }
  // d1 == 0，按 d2 判
  if (d2 > 0) return '上升加速';
  if (d2 < 0) return '下降加速';
  return '持平';
}

/**
 * 把 15 分钟 bar 序列聚合成更大的周期。
 *
 * @param {object[]} bars15 按时间排序的 15 分钟 bar
 * @param {number} factor 每根包含几根 15 分钟
 * @returns {object[]}
 */
function aggregate(bars15, factor) {
  const out = [];
  for (let i = 0; i + factor - 1 < bars15.length; i += factor) {
    const g = bars15.slice(i, i + factor);
    out.push({
      open: g[0].open,
      high: Math.max(...g.map((b) => b.high)),
      low: Math.min(...g.map((b) => b.low)),
      close: g[factor - 1].close,
      endIdx: i + factor - 1,   // 在 15 分钟序列中的结束位置
    });
  }
  return out;
}

/* ---------------------------------------------------------- 主流程 */

const dir = process.argv[2] ?? '_new';
const limit = Number(process.argv[3] ?? 300);

// 读信号列表
const csvFiles = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
if (csvFiles.length === 0) { console.log('找不到信号 CSV'); process.exit(1); }

function parseCsv(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}

const lines = fs.readFileSync(`${dir}/${csvFiles[0]}`, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const header = parseCsv(lines[0]);
const idx = (n) => header.indexOf(n);
const signals = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const rawCode = (c[idx('代码')] ?? '').trim();
  const mm = /^([a-z]{2})(\d{6})$/.exec(rawCode);
  if (!mm) continue;
  const buyTime = c[idx('买入时间')] ?? '';
  const dt = /(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/.exec(buyTime);
  if (!dt) continue;
  const t1 = Number(c[idx('T+1最高收益%')]);
  if (!Number.isFinite(t1)) continue;
  signals.push({
    market: mm[1], code: mm[2],
    date: Number(dt[1] + dt[2] + dt[3]),
    hm: `${dt[4]}:${dt[5]}`,
    t1,
    drop: Number(c[idx('价格跌幅%')]),
    upDays: Number(c[idx('连涨天数')]),
    grade: c[idx('跌幅评级')],
  });
}

console.log(`信号数：${signals.length}`);

// 按股票分组处理
const bySymbol = new Map();
for (const s of signals) {
  const k = `${s.market}${s.code}`;
  if (!bySymbol.has(k)) bySymbol.set(k, []);
  bySymbol.get(k).push(s);
}
console.log(`涉及股票：${bySymbol.size} 只\n`);

// 逐股票处理（只处理有信号的）
const results = [];
let processed = 0;
const symbols = [...bySymbol.keys()].slice(0, limit);

for (const sym of symbols) {
  const market = sym.slice(0, 2);
  const code = sym.slice(2);
  const lc5File = path.join(TDX, 'vipdoc', market, 'fzline', `${sym}.lc5`);
  const dayFile = path.join(TDX, 'vipdoc', market, 'lday', `${sym}.day`);
  if (!fs.existsSync(lc5File)) continue;

  let byDay5; let dayBars;
  try {
    byDay5 = readLc5(lc5File);
    dayBars = fs.existsSync(dayFile) ? readDay(dayFile) : [];
  } catch { continue; }

  // 构建全量 15 分钟序列
  const dates = [...byDay5.keys()].sort();
  const all15 = [];
  const dayStart = new Map();   // date -> 该日在 all15 中的起始 index
  const dayBarCount = new Map();
  for (const d of dates) {
    const raw = byDay5.get(d);
    if (!raw || raw.length !== 48) continue;
    dayStart.set(d, all15.length);
    let cnt = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) {
      const g = raw.slice(i, i + 3);
      all15.push({
        open: g[0].open, high: Math.max(...g.map((x) => x.high)),
        low: Math.min(...g.map((x) => x.low)), close: g[2].close,
      });
      cnt += 1;
    }
    dayBarCount.set(d, cnt);
  }
  if (all15.length < 100) continue;

  // 各周期指标
  const ind15 = calcIndicators(all15);
  const bars30raw = aggregate(all15, 2);
  const bars60raw = aggregate(all15, 4);
  const bars120raw = aggregate(all15, 8);
  const ind30 = calcIndicators(bars30raw);
  const ind60 = calcIndicators(bars60raw);
  const ind120 = calcIndicators(bars120raw);
  const indDay = dayBars.length >= 60 ? calcIndicators(dayBars) : null;

  // 建立「15分钟 index → 各周期 index」映射
  // 对每个 15分钟位置，找到「截至该位置已收盘」的高周期 bar 索引
  function mapToHigher(rawBars, idx15) {
    // rawBars[i].endIdx 是该高周期 bar 对应的最后一个 15 分钟位置
    let best = -1;
    for (let i = 0; i < rawBars.length; i += 1) {
      if (rawBars[i].endIdx <= idx15) best = i;
      else break;
    }
    return best;
  }

  // 处理该股票的所有信号
  for (const sig of bySymbol.get(sym)) {
    const d = sig.date;
    const startIdx = dayStart.get(d);
    if (startIdx === undefined) continue;
    const [hh, mm] = sig.hm.split(':').map(Number);
    const minutes = hh * 60 + mm;
    // 15 分钟 bar 索引：09:45=0, 10:00=1 ...
    const SLOT_MINUTES = [585, 600, 615, 630, 645, 660, 675, 690, 795, 810, 825, 840, 855, 870, 885, 900];
    const slotIdx = SLOT_MINUTES.indexOf(minutes);
    if (slotIdx < 0) continue;
    const idx15 = startIdx + slotIdx;

    const rec = { ...sig, symbol: sym };

    // ---- 15分钟自身状态（作为对照）----
    rec['15_HJ10'] = judgeState(
      ind15.hj10[idx15 - 2], ind15.hj10[idx15 - 1], ind15.hj10[idx15],
    );
    rec['15_MACD'] = judgeState(
      ind15.macd[idx15 - 2], ind15.macd[idx15 - 1], ind15.macd[idx15],
    );

    // ---- 30/60/120 分钟 ----
    for (const [period, rawBars, ind] of [
      ['30', bars30raw, ind30],
      ['60', bars60raw, ind60],
      ['120', bars120raw, ind120],
    ]) {
      const hi = mapToHigher(rawBars, idx15);
      if (hi < 2) continue;
      rec[`${period}_HJ10`] = judgeState(ind.hj10[hi - 2], ind.hj10[hi - 1], ind.hj10[hi]);
      rec[`${period}_MACD`] = judgeState(ind.macd[hi - 2], ind.macd[hi - 1], ind.macd[hi]);
    }

    // ---- 日线 ----
    if (indDay) {
      const di = dayBars.findIndex((b) => b.date === d);
      if (di >= 2) {
        rec['Day_HJ10'] = judgeState(indDay.hj10[di - 2], indDay.hj10[di - 1], indDay.hj10[di]);
        rec['Day_MACD'] = judgeState(indDay.macd[di - 2], indDay.macd[di - 1], indDay.macd[di]);
      }
    }

    results.push(rec);
  }

  processed += 1;
  if (processed % 100 === 0) console.log(`  已处理 ${processed}/${symbols.length} 只，累计 ${results.length} 条`);
}

console.log(`\n完成：${processed} 只股票，${results.length} 条信号记录\n`);

// 保存
fs.writeFileSync('multi-period-states.json', JSON.stringify(results, null, 1), 'utf8');
console.log('数据已保存：multi-period-states.json');

// 快速统计
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const out = [];
const add = (x) => { out.push(x); console.log(x); };

add('');
add('='.repeat(100));
add('各周期状态分布（信号出现时的状态）');
add('='.repeat(100));
add('');

const STATES = ['上升加速', '上升减速', '下降减速', '下降加速', '持平'];

for (const period of ['15', '30', '60', '120', 'Day']) {
  for (const kind of ['HJ10', 'MACD']) {
    const key = `${period}_${kind}`;
    const valid = results.filter((r) => r[key]);
    if (valid.length < 100) continue;
    add(`--- ${period}分钟 ${kind} ---`);
    add('状态        样本    占比    T+1均值   胜率');
    for (const st of STATES) {
      const sub = valid.filter((r) => r[key] === st);
      if (sub.length < 10) continue;
      const ys = sub.map((r) => r.t1);
      add(`${st.padEnd(10)}${String(sub.length).padStart(6)}${((sub.length / valid.length) * 100).toFixed(1).padStart(7)}%${mean(ys).toFixed(2).padStart(10)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(6)}%`);
    }
    add('');
  }
}

fs.writeFileSync('multi-period-quick-report.txt', out.join('\n'), 'utf8');
