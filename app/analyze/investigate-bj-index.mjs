/**
 * 深入检验：北证50 为什么是反向指标？
 *
 * 假设 A：北证50 的样本集中在特定时期，是时间效应而非真实预测力
 * 假设 B：北证50 数据本身有质量问题（停牌、早期数据缺失）
 * 假设 C：北证50 确实反映「资金从小盘转向大盘」的跷跷板效应
 */
import fs from 'node:fs';
import path from 'node:path';

const TDX = 'D:\\MyTools\\new_tdx';
const dir = process.argv[2] ?? 'st1';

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
      close: buf.readUInt32LE(off + 16) / 100,
    });
  }
  return out.sort((a, b) => a.date - b.date);
}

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

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.csv') && !f.includes('统计'));
const txt = fs.readFileSync(`${dir}/${files[0]}`, 'utf8').replace(/^\uFEFF/, '');
const lines = txt.split(/\r?\n/).filter(Boolean);
const header = parseCsv(lines[0]);
const iBuyTime = header.indexOf('买入时间');
const iT1 = header.indexOf('T+1最高收益%');
const iCode = header.indexOf('代码');

const signals = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const m = /(\d{4})-(\d{2})/.exec((c[iBuyTime] ?? '').trim());
  if (!m) continue;
  const t1 = Number(c[iT1]);
  if (!Number.isFinite(t1)) continue;
  signals.push({ ym: m[0], date: Number(m[0].replace('-', '') + '01'), t1, symbol: c[iCode] });
}
// 修正：需要完整日期
const signals2 = [];
for (let i = 1; i < lines.length; i += 1) {
  const c = parseCsv(lines[i]);
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec((c[iBuyTime] ?? '').trim());
  if (!m) continue;
  const t1 = Number(c[iT1]);
  if (!Number.isFinite(t1)) continue;
  signals2.push({ ym: `${m[1]}-${m[2]}`, date: Number(m[1] + m[2] + m[3]), t1, symbol: c[iCode] });
}

console.log(`信号数：${signals2.length}\n`);

// 读指数
const idx = {};
for (const [mk, code, name] of [
  ['bj', '899050', '北证50'],
  ['sh', '000001', '上证指数'],
  ['sz', '399001', '深证成指'],
]) {
  const f = path.join(TDX, 'vipdoc', mk, 'lday', `${mk}${code}.day`);
  if (!fs.existsSync(f)) continue;
  const bars = readDayIndex(f);
  const closes = bars.map((b) => b.close);
  const map = new Map();
  for (let i = 0; i < bars.length; i += 1) {
    map.set(bars[i].date, {
      pos: i, close: closes[i],
      ret1: i >= 1 ? ((closes[i] - closes[i - 1]) / closes[i - 1]) * 100 : null,
      ret1_prev: i >= 2 ? ((closes[i - 1] - closes[i - 2]) / closes[i - 2]) * 100 : null,
      ret5: i >= 5 ? ((closes[i] - closes[i - 5]) / closes[i - 5]) * 100 : null,
      ma20_pos: i >= 19 ? (closes[i] / (closes.slice(i - 19, i + 1).reduce((a, c) => a + c, 0) / 20) - 1) * 100 : null,
    });
  }
  idx[name] = { map, bars };
}

// 附加指标
for (const s of signals2) {
  for (const [name, { map }] of Object.entries(idx)) {
    const rec = map.get(s.date);
    for (const k of ['ret1', 'ret1_prev', 'ret5', 'ma20_pos']) {
      s[`${name}_${k}`] = rec ? rec[k] : null;
    }
  }
}

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const corr = (pairs, minN = 30) => {
  const v = pairs.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
  if (v.length < minN) return null;
  const xa = mean(v.map((p) => p[0])); const xb = mean(v.map((p) => p[1]));
  let num = 0; let da = 0; let db = 0;
  for (const [a, b] of v) { num += (a - xa) * (b - xb); da += (a - xa) ** 2; db += (b - xb) ** 2; }
  return { r: num / Math.sqrt(da * db), n: v.length };
};

const out = [];
const add = (s) => { out.push(s); console.log(s); };

add('='.repeat(92));
add('深入检验：北证50 为什么是「反向指标」？');
add('='.repeat(92));
add('');

// ============ 1. 北证50 数据覆盖情况 ============
add('【1】北证50 数据覆盖检查');
add('='.repeat(92));
const bj = idx['北证50'];
if (bj) {
  add(`北证50 日线总数：${bj.bars.length}`);
  add(`日期范围：${bj.bars[0].date} ~ ${bj.bars[bj.bars.length - 1].date}`);
  // 信号日期有多少能匹配上北证50
  const matched = signals2.filter((s) => bj.map.has(s.date)).length;
  add(`信号日期能匹配北证50的：${matched} / ${signals2.length}（${((matched / signals2.length) * 100).toFixed(1)}%）`);
  const unmatched = signals2.filter((s) => !bj.map.has(s.date));
  if (unmatched.length > 0) {
    const byMonth = {};
    for (const s of unmatched) byMonth[s.ym] = (byMonth[s.ym] ?? 0) + 1;
    add(`未匹配的按月份：${Object.entries(byMonth).sort().map(([k, v]) => `${k}(${v})`).join(' ')}`);
  }
} else {
  add('北证50 数据不存在');
}
add('');

// ============ 2. 按时间段切分，看相关性是否稳定 ============
add('【2】分年度看「北证50 前一日涨跌」的相关性（检验是否时间效应）');
add('='.repeat(92));
add('');
add('年份     样本    北证50 ret1_prev r    上证 ret1_prev r');
const years = [...new Set(signals2.map((s) => s.ym.slice(0, 4)))].sort();
for (const y of years) {
  const sub = signals2.filter((s) => s.ym.startsWith(y));
  if (sub.length < 30) continue;
  const cBj = corr(sub.map((s) => [s['北证50_ret1_prev'] ?? null, s.t1]));
  const cSh = corr(sub.map((s) => [s['上证指数_ret1_prev'] ?? null, s.t1]));
  add(`${y}  ${String(sub.length).padStart(6)}${(cBj ? cBj.r.toFixed(3) : '—').padStart(20)}${(cSh ? cSh.r.toFixed(3) : '—').padStart(20)}`);
}
add('');

// ============ 3. 北证50 与上证的价差关系 ============
add('【3】检验「跷跷板效应」：北证50 强 → 上证弱？');
add('='.repeat(92));
add('');
add('计算：北证50 前一日涨跌 vs 上证前一日涨跌 的相关性');
const cCross = corr(signals2.map((s) => [s['北证50_ret1_prev'] ?? null, s['上证指数_ret1_prev'] ?? null]));
if (cCross) add(`  r = ${cCross.r.toFixed(3)}  (n=${cCross.n})`);
add('');
add('如果 r 接近 0 或负数 → 存在跷跷板效应');
add('如果 r 接近 +1 → 两个指数同涨同跌，那北证50的反向预测力是假象');
add('');

// ============ 4. 控制时间效应后的相关性 ============
add('【4】控制「时间效应」后的相关性（月度去均值）');
add('='.repeat(92));
add('');
add('方法：对每个月内的指标和收益分别减去该月均值，再算相关性');
add('      这样可以剥离「某些月份整体强/弱」的影响');
add('');
// 按月去均值
const byMonth = new Map();
for (const s of signals2) {
  if (!byMonth.has(s.ym)) byMonth.set(s.ym, []);
  byMonth.get(s.ym).push(s);
}
const demeaned = [];
for (const [, list] of byMonth) {
  if (list.length < 5) continue;
  const mT1 = mean(list.map((s) => s.t1));
  const mBj = mean(list.map((s) => s['北证50_ret1_prev'] ?? 0));
  const mSh = mean(list.map((s) => s['上证指数_ret1_prev'] ?? 0));
  for (const s of list) {
    if (s['北证50_ret1_prev'] === null) continue;
    demeaned.push({
      t1: s.t1 - mT1,
      bj: (s['北证50_ret1_prev'] ?? 0) - mBj,
      sh: (s['上证指数_ret1_prev'] ?? 0) - mSh,
    });
  }
}
const cBjDe = corr(demeaned.map((d) => [d.bj, d.t1]));
const cShDe = corr(demeaned.map((d) => [d.sh, d.t1]));
add(`北证50 ret1_prev：原始 r = ${(corr(signals2.map((s) => [s['北证50_ret1_prev'] ?? null, s.t1])) || { r: NaN }).r.toFixed(3)}  →  去月度均值后 r = ${cBjDe ? cBjDe.r.toFixed(3) : '—'}`);
add(`上证 ret1_prev：  原始 r = ${(corr(signals2.map((s) => [s['上证指数_ret1_prev'] ?? null, s.t1])) || { r: NaN }).r.toFixed(3)}  →  去月度均值后 r = ${cShDe ? cShDe.r.toFixed(3) : '—'}`);
add('');
add('解读：如果去均值后相关性大幅下降 → 主要是「时间效应」不是真实预测力');
add('');

// ============ 5. 北证50 分档（只用可用数据） ============
add('【5】北证50 前一日涨跌 分档 → T+1最高收益%');
add('='.repeat(92));
add('');
const bjVals = signals2.map((s) => s['北证50_ret1_prev']).filter((v) => v !== null && Number.isFinite(v));
bjVals.sort((a, b) => a - b);
const cuts = [-2, -1, 0, 1, 2];
add('北证50前一日涨跌   样本    y均值    胜率');
const ranges = [
  ['< -2%', -Infinity, -2],
  ['-2 ~ -1%', -2, -1],
  ['-1 ~ 0%', -1, 0],
  ['0 ~ 1%', 0, 1],
  ['1 ~ 2%', 1, 2],
  ['> 2%', 2, Infinity],
];
for (const [label, lo, hi] of ranges) {
  const sub = signals2.filter((s) => {
    const v = s['北证50_ret1_prev'];
    return v !== null && Number.isFinite(v) && v > lo && v <= hi;
  });
  if (sub.length < 10) continue;
  const ys = sub.map((s) => s.t1);
  add(`${label.padEnd(18)}${String(sub.length).padStart(6)}${mean(ys).toFixed(2).padStart(9)}%${((ys.filter((y) => y > 0).length / ys.length) * 100).toFixed(0).padStart(7)}%`);
}
add('');

fs.writeFileSync(`${dir}/bj-index-investigation.txt`, out.join('\n'), 'utf8');
console.log(`\n报告已保存：${dir}/bj-index-investigation.txt`);
