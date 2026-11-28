/**
 * 寻找「市场环境」的领先指标
 *
 * ============================================================
 * 名词定义（本脚本严格按此计算）
 * ============================================================
 *
 * 目标变量（要预测的东西）：
 *   y = 该信号之后的 T+1最高收益%
 *     = (T+1日最高价 − 买入价) / 买入价 × 100
 *     买入价 = 信号拐点那根 15 分钟 K 线的收盘价
 *
 * 待检验的领先指标（在「信号出现之前」就能算出来的）：
 *   指数类（在信号日 T 的收盘时即可知）：
 *     idx_ret1     指数 T日涨跌幅 = (T日收盘 − T-1日收盘)/T-1日收盘 × 100
 *     idx_ret5     指数近5日涨幅 = (T日收盘 − T-5日收盘)/T-5日收盘 × 100
 *     idx_ret20    指数近20日涨幅
 *     idx_ma20_pos 指数收盘相对 MA20 偏离 = (T日收盘/MA20 − 1) × 100
 *     idx_ma60_pos 指数收盘相对 MA60 偏离
 *     idx_vol20    指数近20日波动率（日收益标准差）
 *
 *   全市场宽度类（用当日所有股票的日线算）：
 *     breadth_up   当日上涨家数占比 = 上涨家数 / 总家数 × 100
 *     breadth_ma20 当日收盘站上 MA20 的家数占比
 *
 *   信号数量类：
 *     signal_count 当日信号数量（本数据可算，但事后才知道，仅作参考）
 *
 * 注意：所有指标都用「信号日 T 及以前」的数据，不含未来信息。
 *      严格起来 idx 用 T 日收盘，而信号可能在 T 日盘中出现，
 *      所以 T日收盘指数严格来说也是「未来」。为此额外提供：
 *     idx_ret1_prev   = T-1日的指数涨跌幅（完全无未来信息）
 */
import fs from 'node:fs';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const dir = process.argv[2] ?? 'st1';

/* ---------------------------------------------------------- 读指数日线 */

function readDayIndex(file) {
  const buf = fs.readFileSync(file);
  const n = Math.floor(buf.length / 32);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = i * 32;
    const date = buf.readUInt32LE(off);
    if (date < 19900101 || date > 21001231) continue;
    out.push({
      date,
      open: buf.readUInt32LE(off + 4) / 100,
      high: buf.readUInt32LE(off + 8) / 100,
      low: buf.readUInt32LE(off + 12) / 100,
      close: buf.readUInt32LE(off + 16) / 100,
      amount: buf.readFloatLE(off + 20),
      volume: buf.readUInt32LE(off + 24),
    });
  }
  return out.sort((a, b) => a.date - b.date);
}

const INDEXES = {
  sh: [['000001', '上证指数'], ['000688', '科创50']],
  sz: [['399001', '深证成指'], ['399006', '创业板指'], ['399005', '中小板指']],
  bj: [['899050', '北证50']],
};

/** 计算指数的各种指标，返回 Map<date, indicators> */
function buildIndexIndicators(bars) {
  const map = new Map();
  const closes = bars.map((b) => b.close);
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const rec = {};
    rec.ret1 = i >= 1 ? ((closes[i] - closes[i - 1]) / closes[i - 1]) * 100 : null;
    rec.ret1_prev = i >= 2 ? ((closes[i - 1] - closes[i - 2]) / closes[i - 2]) * 100 : null;
    rec.ret5 = i >= 5 ? ((closes[i] - closes[i - 5]) / closes[i - 5]) * 100 : null;
    rec.ret20 = i >= 20 ? ((closes[i] - closes[i - 20]) / closes[i - 20]) * 100 : null;
    // MA20 / MA60 偏离
    if (i >= 19) {
      const ma20 = closes.slice(i - 19, i + 1).reduce((a, c) => a + c, 0) / 20;
      rec.ma20_pos = (closes[i] / ma20 - 1) * 100;
    } else rec.ma20_pos = null;
    if (i >= 59) {
      const ma60 = closes.slice(i - 59, i + 1).reduce((a, c) => a + c, 0) / 60;
      rec.ma60_pos = (closes[i] / ma60 - 1) * 100;
    } else rec.ma60_pos = null;
    // 20日波动率
    if (i >= 20) {
      const rets = [];
      for (let k = i - 19; k <= i; k += 1) {
        rets.push((closes[k] - closes[k - 1]) / closes[k - 1]);
      }
      const m = rets.reduce((a, c) => a + c, 0) / rets.length;
      const v = rets.reduce((a, c) => a + (c - m) ** 2, 0) / rets.length;
      rec.vol20 = Math.sqrt(v) * 100;
    } else rec.vol20 = null;
    map.set(b.date, rec);
  }
  return map;
}

/* ---------------------------------------------------------- 读信号 CSV */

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

function loadSignals(dirPath) {
  const files = fs.readdirSync(dirPath).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
  const txt = fs.readFileSync(`${dirPath}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '');
  const lines = txt.split(/\r?\n/).filter(Boolean);
  const header = parseCsv(lines[0]);
  const idx = (n) => header.indexOf(n);
  const iBuyTime = idx('买入时间');
  const iT1 = idx('T+1最高收益%');
  const iDrop = idx('价格跌幅%');
  const iCode = idx('代码');
  const out = [];
  for (let i = 1; i < lines.length; i += 1) {
    const c = parseCsv(lines[i]);
    const m = /(\d{4})-(\d{2})-(\d{2})/.exec((c[iBuyTime] ?? '').trim());
    if (!m) continue;
    const t1 = Number(c[iT1]);
    if (!Number.isFinite(t1)) continue;
    const raw = (c[iCode] ?? '').trim();
    const mm = /^([a-z]{2})(\d{6})$/.exec(raw);
    out.push({
      symbol: raw,
      market: mm ? mm[1] : raw.slice(0, 2),
      date: Number(m[1] + m[2] + m[3]),
      t1,
      drop: Number(c[iDrop]),
    });
  }
  return out;
}

/* ---------------------------------------------------------- 统计工具 */

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const corr = (pairs, minN = 30) => {
  const v = pairs.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
  if (v.length < minN) return null;
  const xa = mean(v.map((p) => p[0])); const xb = mean(v.map((p) => p[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of v) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  return { r: num / Math.sqrt(da * db), n: v.length };
};

/* ---------------------------------------------------------- 主流程 */

const signals = loadSignals(dir);
console.log(`信号数：${signals.length}\n`);

// 加载所有指数的指标
const indexData = {};   // { '上证指数': Map<date, ind> }
for (const [mk, list] of Object.entries(INDEXES)) {
  for (const [code, name] of list) {
    const file = path.join(TDX, 'vipdoc', mk, 'lday', `${mk}${code}.day`);
    if (!fs.existsSync(file)) continue;
    const bars = readDayIndex(file);
    if (bars.length < 100) continue;
    indexData[name] = buildIndexIndicators(bars);
  }
}
console.log(`可用指数：${Object.keys(indexData).join('、')}\n`);

// 给每个信号附加指数指标
const indicators = ['ret1', 'ret1_prev', 'ret5', 'ret20', 'ma20_pos', 'ma60_pos', 'vol20'];
for (const sig of signals) {
  for (const [name, map] of Object.entries(indexData)) {
    const ind = map.get(sig.date);
    if (!ind) continue;
    for (const k of indicators) {
      sig[`${name}_${k}`] = ind[k] ?? null;
    }
  }
}

const out = [];
const add = (s) => { out.push(s); console.log(s); };

add('='.repeat(96));
add('寻找市场环境的「领先指标」');
add('='.repeat(96));
add('');
add('目标变量 y = T+1最高收益% = (T+1日最高价 − 买入价) / 买入价 × 100');
add('           买入价 = 信号拐点那根 15 分钟 K 线的收盘价');
add('');
add('基准：y 均值 = ' + mean(signals.map((s) => s.t1)).toFixed(2) + '%');
add('');

// ============ 1. 各指数指标与 y 的相关性 ============
add('='.repeat(96));
add('【1】各指数指标 vs T+1最高收益% 的相关性');
add('='.repeat(96));
add('');
add('指标说明：');
add('  ret1       指数当日涨跌幅 = (T日收盘 − T-1日收盘)/T-1日收盘 × 100');
add('  ret1_prev  指数前一日涨跌幅（完全无未来信息）');
add('  ret5       指数近5日涨幅 = (T日收盘 − T-5日收盘)/T-5日收盘 × 100');
add('  ret20      指数近20日涨幅');
add('  ma20_pos   指数收盘相对MA20偏离 = (T日收盘/MA20 − 1) × 100');
add('  ma60_pos   指数收盘相对MA60偏离');
add('  vol20      指数近20日波动率（日收益标准差，%）');
add('');
add('指数            指标         样本    相关系数r');
const rows1 = [];
for (const name of Object.keys(indexData)) {
  for (const k of indicators) {
    const key = `${name}_${k}`;
    const c = corr(signals.map((s) => [s[key] ?? null, s.t1]));
    if (!c) continue;
    rows1.push({ name, k, r: c.r, n: c.n });
  }
}
rows1.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
for (const row of rows1) {
  const mark = Math.abs(row.r) >= 0.15 ? ' ★' : '';
  add(`${row.name.padEnd(10)}${row.k.padEnd(12)}${String(row.n).padStart(6)}${row.r.toFixed(3).padStart(12)}${mark}`);
}
add('');

// ============ 2. 最强指标的详细分档 ============
add('='.repeat(96));
add('【2】最强指标分档验证');
add('='.repeat(96));
const top3 = rows1.slice(0, 3);
for (const { name, k, r } of top3) {
  add('');
  add(`-- ${name} 的 ${k}（r = ${r.toFixed(3)}）--`);
  const vals = signals.map((s) => s[`${name}_${k}`]).filter((v) => v !== null && Number.isFinite(v));
  vals.sort((a, b) => a - b);
  const q = (p) => vals[Math.floor(vals.length * p)];
  const cuts = [q(0.2), q(0.4), q(0.6), q(0.8)];
  const labels = ['最低20%', '20~40%', '40~60%', '60~80%', '最高20%'];
  add(`${'区间'.padEnd(10)}${'范围'.padEnd(24)}${'样本'.padStart(6)}${'y均值'.padStart(10)}${'胜率'.padStart(8)}`);
  for (let i = 0; i <= 4; i += 1) {
    const lo = i === 0 ? -Infinity : cuts[i - 1];
    const hi = i === 4 ? Infinity : cuts[i];
    const sub = signals.filter((s) => {
      const v = s[`${name}_${k}`];
      return v !== null && Number.isFinite(v) && v > lo && v <= hi;
    });
    if (sub.length < 10) continue;
    const ys = sub.map((s) => s.t1);
    const range = i === 0 ? `< ${cuts[0].toFixed(2)}` : i === 4 ? `> ${cuts[3].toFixed(2)}` : `${lo.toFixed(2)} ~ ${hi.toFixed(2)}`;
    add(`${labels[i].padEnd(10)}${range.padEnd(24)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(10)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(7)}%`);
  }
}
add('');

// ============ 3. 全市场宽度指标 ============
add('='.repeat(96));
add('【3】全市场宽度指标（用当日所有股票的日线算）');
add('='.repeat(96));
add('');
add('计算方式：对每个交易日 T，遍历当日有日线的股票：');
add('  breadth_up   = 上涨家数 / 总家数 × 100   （T日收盘 > T-1日收盘）');
add('  breadth_ma20 = 收盘价>MA20 的家数 / 总家数 × 100');
add('  median_ret   = 当日全市场涨跌幅的中位数');
add('');

// 加载全市场日线（只取需要的日期范围）
const needDates = new Set(signals.map((s) => s.date));
let minDate = Infinity; let maxDate = 0;
for (const d of needDates) { if (d < minDate) minDate = d; if (d > maxDate) maxDate = d; }
add(`需要的日期范围：${minDate} ~ ${maxDate}`);

const breadth = new Map();   // date -> {up, total, ma20above, rets}
for (const mk of ['sh', 'sz', 'bj']) {
  const ld = path.join(TDX, 'vipdoc', mk, 'lday');
  if (!fs.existsSync(ld)) continue;
  for (const f of fs.readdirSync(ld)) {
    if (!f.endsWith('.day')) continue;
    const code = f.slice(2, 8);
    if (!/^\d{6}$/.test(code)) continue;
    // 只要 A 股
    if (mk === 'sh' && !/^(60|68)/.test(code)) continue;
    if (mk === 'sz' && !/^(00|30)/.test(code)) continue;
    if (mk === 'bj' && !/^(43|83|87|92)/.test(code)) continue;
    let bars;
    try { bars = readDayIndex(path.join(ld, f)); } catch { continue; }
    if (bars.length < 25) continue;
    const closes = bars.map((b) => b.close);
    for (let i = 0; i < bars.length; i += 1) {
      const d = bars[i].date;
      if (d < minDate - 100 || d > maxDate) continue;
      if (!breadth.has(d)) breadth.set(d, { up: 0, total: 0, ma20above: 0, ma20total: 0, rets: [] });
      const rec = breadth.get(d);
      rec.total += 1;
      if (i >= 1 && closes[i] > closes[i - 1]) rec.up += 1;
      if (i >= 1) rec.rets.push(((closes[i] - closes[i - 1]) / closes[i - 1]) * 100);
      if (i >= 19) {
        const ma20 = closes.slice(i - 19, i + 1).reduce((a, c) => a + c, 0) / 20;
        rec.ma20total += 1;
        if (closes[i] > ma20) rec.ma20above += 1;
      }
    }
  }
}
add(`已计算 ${breadth.size} 个交易日的宽度指标`);

for (const sig of signals) {
  const rec = breadth.get(sig.date);
  if (!rec || rec.total < 100) {
    sig.breadth_up = null; sig.breadth_ma20 = null; sig.median_ret = null;
    continue;
  }
  sig.breadth_up = (rec.up / rec.total) * 100;
  sig.breadth_ma20 = rec.ma20total > 0 ? (rec.ma20above / rec.ma20total) * 100 : null;
  sig.median_ret = rec.rets.length ? medOf(rec.rets) : null;
}

function medOf(arr) { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }

add('');
add('宽度指标       样本    相关系数r');
for (const [label, key] of [['breadth_up（上涨占比%）', 'breadth_up'],
  ['breadth_ma20（站上MA20占比%）', 'breadth_ma20'],
  ['median_ret（全市场涨跌中位%）', 'median_ret']]) {
  const c = corr(signals.map((s) => [s[key] ?? null, s.t1]));
  if (!c) { add(`${label.padEnd(30)}  样本不足`); continue; }
  add(`${label.padEnd(30)}${String(c.n).padStart(6)}${c.r.toFixed(3).padStart(12)}`);
}
add('');

// ============ 4. 宽度指标分档 ============
add('='.repeat(96));
add('【4】宽度指标分档验证（breadth_up 最直观）');
add('='.repeat(96));
add('');
const buCuts = [[0, 20], [20, 40], [40, 60], [60, 80], [80, 100]];
add('当天上涨占比   样本    y均值    胜率    ≥3%占比');
for (const [lo, hi] of buCuts) {
  const sub = signals.filter((s) => s.breadth_up !== null && s.breadth_up >= lo && s.breadth_up < hi);
  if (sub.length < 10) continue;
  const ys = sub.map((s) => s.t1);
  add(`${(lo + '~' + hi + '%').padEnd(14)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(9)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(7)}%${((ys.filter((y) => y >= 3).length / ys.length) * 100).toFixed(0).padStart(9)}%`);
}
add('');

// ============ 5. 组合：最强指数指标 + 宽度 ============
add('='.repeat(96));
add('【5】组合筛选：最强指数指标 + breadth_up');
add('='.repeat(96));
add('');
const best = rows1[0];
if (best) {
  const key = `${best.name}_${best.k}`;
  add(`最强单指标：${best.name} 的 ${best.k}（r = ${best.r.toFixed(3)}）`);
  add('');
  const medVals = signals.map((s) => s[key]).filter((v) => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  const medCut = medVals[Math.floor(medVals.length / 2)];
  add(`该指标中位数：${medCut.toFixed(2)}`);
  add('');
  add('分组                          样本    y均值    胜率');
  const combos = [
    ['全部', () => true],
    [`${best.k} > ${medCut.toFixed(2)}（强）`, (s) => s[key] !== null && s[key] > medCut],
    [`${best.k} <= ${medCut.toFixed(2)}（弱）`, (s) => s[key] !== null && s[key] <= medCut],
    ['breadth_up > 50%', (s) => s.breadth_up !== null && s.breadth_up > 50],
    ['breadth_up <= 50%', (s) => s.breadth_up !== null && s.breadth_up <= 50],
    ['双强（指数+宽度）', (s) => s[key] !== null && s[key] > medCut && s.breadth_up !== null && s.breadth_up > 50],
    ['双弱（指数+宽度）', (s) => s[key] !== null && s[key] <= medCut && s.breadth_up !== null && s.breadth_up <= 50],
  ];
  for (const [label, test] of combos) {
    const sub = signals.filter(test);
    if (sub.length < 20) continue;
    const ys = sub.map((s) => s.t1);
    add(`${label.padEnd(30)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(9)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(7)}%`);
  }
}
add('');

fs.writeFileSync(`${dir}/leading-indicators-report.txt`, out.join('\n'), 'utf8');
console.log(`\n报告已保存：${dir}/leading-indicators-report.txt`);
