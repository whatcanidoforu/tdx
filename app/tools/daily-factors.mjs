#!/usr/bin/env node
/**
 * 日线买点 · 因子观察（哪些条件能提高胜率）
 *
 * ============================================================
 * 口径
 * ============================================================
 * 样本：日线扫描结果 CSV（默认 hj-pivot-scan 里最新的 p日线 结果）
 * 买点：T 日收盘买入（买入价 = 扫描结果里的「买入价」）
 * 结果：
 *   T+1最高收益% = (T+1最高价 − 买入价) / 买入价 × 100
 *   T+1开盘卖%   = (T+1开盘价 − 买入价) / 买入价 × 100
 *   胜率(最高)   = T+1最高收益% > 0 的比例（与历史报告「胜率」同口径）
 *   胜率(开盘)   = T+1开盘卖% > 0 的比例（可执行口径）
 *   ≥3% / ≥5%    = T+1最高收益% ≥ 3% / 5% 的比例
 *
 * 所有因子只用 T 日及之前的数据（含 T 日收盘），无未来函数。
 * 周线由日线聚合（自然周，周一到周日；信号日所在周为「截至 T 的部分周」）。
 *
 * 用法：
 *   node tools/daily-factors.mjs
 *   node tools/daily-factors.mjs --input=xxx.csv --min-n=80 --out=report.xlsx
 *
 * @module tools/daily-factors
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDayFile } from '../lc5-reader.js';
import { calcIndicators, judgeState } from '../multi-period-state.js';
import { buildXlsx } from '../xlsx-writer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const TDX = 'D:\\MyTools\\new_tdx';

/* ---------------------------------------------------------- CSV 读取 */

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

function readResultCsv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    const row = {};
    header.forEach((name, j) => { row[name] = cells[j] ?? ''; });
    rows.push(row);
  }
  return rows;
}

/* ---------------------------------------------------------- 日期工具 */

function weekKeyOf(dateStr) {
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(4, 6)) - 1;
  const d = Number(dateStr.slice(6, 8));
  const dt = new Date(Date.UTC(y, m, d));
  const dow = dt.getUTCDay(); // 0=Sun
  const offset = (dow + 6) % 7; // Mon=0
  dt.setUTCDate(dt.getUTCDate() - offset);
  return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function weekdayOf(dateStr) {
  const dt = new Date(Date.UTC(Number(dateStr.slice(0, 4)), Number(dateStr.slice(4, 6)) - 1, Number(dateStr.slice(6, 8))));
  return dt.getUTCDay(); // 0=Sun..6=Sat
}

/* ---------------------------------------------------------- 数学工具 */

const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : NaN);
const pct = (v) => (Number.isFinite(v) ? Number(v.toFixed(2)) : null);

function smaAt(closes, end, n) {
  if (end < n - 1) return NaN;
  let s = 0;
  for (let i = end - n + 1; i <= end; i += 1) s += closes[i];
  return s / n;
}

function median(arr) {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/* ---------------------------------------------------------- 指标特性 */

function featureList(s) {
  return [
    // ── 周线 ──
    { key: 'wHj10', name: '周线HJ10位置', value: s.wHj10, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 20) return '低位 <20';
      if (v < 40) return '中低位 20~40';
      if (v < 60) return '中位 40~60';
      if (v < 80) return '中高位 60~80';
      return '高位 ≥80';
    } },
    { key: 'wHj10Dir', name: '周线HJ10方向', value: s.wHj10Dir, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v > 0.5) return '上升';
      if (v < -0.5) return '下降';
      return '走平';
    } },
    { key: 'wCloseVsMa5', name: '周线收盘 vs 周MA5', value: s.wCloseVsMa5, bucket: (v) => v === null ? null : (v ? '站上MA5' : 'MA5下方') },
    { key: 'wCloseVsMa10', name: '周线收盘 vs 周MA10', value: s.wCloseVsMa10, bucket: (v) => v === null ? null : (v ? '站上MA10' : 'MA10下方') },
    { key: 'wCloseVsMa20', name: '周线收盘 vs 周MA20', value: s.wCloseVsMa20, bucket: (v) => v === null ? null : (v ? '站上MA20' : 'MA20下方') },
    { key: 'wAboveMa20Weeks', name: '周线站上MA20连续周数', value: s.wAboveMa20Weeks, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v === 0) return '0周(下方)';
      if (v <= 2) return '1~2周';
      if (v <= 5) return '3~5周';
      if (v <= 10) return '6~10周';
      return '≥11周';
    } },
    { key: 'wUpWeeks', name: '周线连涨周数', value: s.wUpWeeks, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v === 0) return '0周';
      if (v === 1) return '1周';
      if (v === 2) return '2周';
      return '≥3周';
    } },
    { key: 'wDownWeeks', name: '周线连跌周数', value: s.wDownWeeks, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v === 0) return '0周';
      if (v === 1) return '1周';
      if (v === 2) return '2周';
      return '≥3周';
    } },
    { key: 'wPos52', name: '周线52周位置', value: s.wPos52, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 20) return '<20%';
      if (v < 40) return '20~40%';
      if (v < 60) return '40~60%';
      if (v < 80) return '60~80%';
      return '≥80%';
    } },
    { key: 'wMacdSign', name: '周线MACD柱', value: s.wMacdSign, bucket: (v) => v === null ? null : (v ? '红柱(>0)' : '绿柱(≤0)') },
    { key: 'wMacdState', name: '周线MACD状态', value: s.wMacdState, bucket: (v) => v ?? null },
    { key: 'wMa20Rising', name: '周线MA20方向', value: s.wMa20Rising, bucket: (v) => v === null ? null : (v ? '向上' : '向下') },

    // ── 日线均线 ──
    { key: 'closeVsMa5', name: '收盘 vs MA5', value: s.closeVsMa5, bucket: (v) => v === null ? null : (v ? '站上' : '下方') },
    { key: 'closeVsMa10', name: '收盘 vs MA10', value: s.closeVsMa10, bucket: (v) => v === null ? null : (v ? '站上' : '下方') },
    { key: 'closeVsMa20', name: '收盘 vs MA20', value: s.closeVsMa20, bucket: (v) => v === null ? null : (v ? '站上' : '下方') },
    { key: 'closeVsMa30', name: '收盘 vs MA30', value: s.closeVsMa30, bucket: (v) => v === null ? null : (v ? '站上' : '下方') },
    { key: 'closeVsMa60', name: '收盘 vs MA60', value: s.closeVsMa60, bucket: (v) => v === null ? null : (v ? '站上' : '下方') },
    { key: 'aboveMa20Days', name: '站上MA20连续天数', value: s.aboveMa20Days, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v === 0) return '0天';
      if (v <= 2) return '1~2天';
      if (v <= 5) return '3~5天';
      if (v <= 10) return '6~10天';
      return '≥11天';
    } },
    { key: 'ma20Break', name: 'T日上穿MA20', value: s.ma20Break, bucket: (v) => v === null ? null : (v ? '首日突破' : '未突破') },
    { key: 'ma20Up', name: 'MA20方向', value: s.ma20Up, bucket: (v) => v === null ? null : (v ? '向上' : '向下') },
    { key: 'maAlign', name: '均线排列(5/10/20)', value: s.maAlign, bucket: (v) => v ?? null },
    { key: 'bias20', name: '距MA20乖离率%', value: s.bias20, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -10) return '<-10%';
      if (v < -5) return '-10~-5%';
      if (v < 0) return '-5~0%';
      if (v < 5) return '0~5%';
      if (v < 10) return '5~10%';
      return '≥10%';
    } },

    // ── 成交量 ──
    { key: 'volRatio5', name: '量比(对5日均量)', value: s.volRatio5, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 0.8) return '<0.8 缩量';
      if (v < 1.2) return '0.8~1.2 平量';
      if (v < 1.5) return '1.2~1.5 微放';
      if (v < 2) return '1.5~2 放量';
      if (v < 3) return '2~3 明显放量';
      if (v < 5) return '3~5 大幅放量';
      return '≥5 巨量';
    } },
    { key: 'volRatio20', name: '量比(对20日均量)', value: s.volRatio20, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 0.8) return '<0.8 缩量';
      if (v < 1.2) return '0.8~1.2 平量';
      if (v < 1.5) return '1.2~1.5 微放';
      if (v < 2) return '1.5~2 放量';
      if (v < 3) return '2~3 明显放量';
      if (v < 5) return '3~5 大幅放量';
      return '≥5 巨量';
    } },
    { key: 'volExpandDays', name: '连续放量天数(>1.5×5日均量)', value: s.volExpandDays, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v === 0) return '0天';
      if (v === 1) return '1天';
      if (v === 2) return '2天';
      if (v === 3) return '3天';
      return '≥4天';
    } },
    { key: 'volUpDays', name: '成交量连续递增天数', value: s.volUpDays, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v === 0) return '0天';
      if (v === 1) return '1天';
      if (v === 2) return '2天';
      return '≥3天';
    } },
    { key: 'volMax60', name: 'T日量是否60日最大', value: s.volMax60, bucket: (v) => v === null ? null : (v ? '60日天量' : '非天量') },
    { key: 'amountRatio20', name: '成交额比(对20日均额)', value: s.amountRatio20, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 0.8) return '<0.8';
      if (v < 1.2) return '0.8~1.2';
      if (v < 2) return '1.2~2';
      if (v < 3) return '2~3';
      return '≥3';
    } },

    // ── T 日价格行为 ──
    { key: 'tChange', name: 'T日涨跌幅%', value: s.tChange, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -3) return '<-3%';
      if (v < 0) return '-3~0%';
      if (v < 3) return '0~3%';
      if (v < 6) return '3~6%';
      if (v < 9.5) return '6~9.5%';
      return '≥9.5%';
    } },
    { key: 'tAmp', name: 'T日振幅%', value: s.tAmp, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 2) return '<2%';
      if (v < 4) return '2~4%';
      if (v < 6) return '4~6%';
      if (v < 8) return '6~8%';
      return '≥8%';
    } },
    { key: 'tOpenGap', name: 'T日跳空%', value: s.tOpenGap, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -2) return '低开<-2%';
      if (v < 0) return '低开0~-2%';
      if (v < 2) return '高开0~2%';
      return '高开≥2%';
    } },
    { key: 'tLimitUp', name: 'T日是否涨停', value: s.tLimitUp, bucket: (v) => v === null ? null : (v ? '涨停' : '未涨停') },
    { key: 'closePos', name: 'T日收盘在当日区间位置%', value: s.closePos, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 30) return '<30% (收在低位)';
      if (v < 50) return '30~50%';
      if (v < 70) return '50~70%';
      if (v < 90) return '70~90%';
      return '≥90% (收在最高)';
    } },
    { key: 'tUp', name: 'T日收阳线', value: s.tUp, bucket: (v) => v === null ? null : (v ? '收阳' : '收阴') },
    // ── 用户补充条件 1 ──
    { key: 'lowGtPrevLow', name: '今低 > 昨低', value: s.lowGtPrevLow, bucket: (v) => v === null ? null : (v ? '是' : '否') },
    { key: 'highGtPrevHigh', name: '今高 > 昨高', value: s.highGtPrevHigh, bucket: (v) => v === null ? null : (v ? '是' : '否') },
    { key: 'closeGtPrevOpen', name: '今收 > 昨开', value: s.closeGtPrevOpen, bucket: (v) => v === null ? null : (v ? '是' : '否') },
    { key: 'volVsPrev', name: '量 / 昨日量（倍）', value: s.volVsPrev, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 0.8) return '<0.8 缩量';
      if (v < 1) return '0.8~1 微缩';
      if (v < 1.5) return '1~1.5 温和放量';
      if (v < 2) return '1.5~2 放量';
      if (v < 3) return '2~3 明显放量';
      return '≥3 巨量';
    } },
    { key: 'amtVsPrev', name: '成交额 / 昨日额（倍）', value: s.amtVsPrev, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 0.8) return '<0.8 缩量';
      if (v < 1) return '0.8~1 微缩';
      if (v < 1.5) return '1~1.5 温和放量';
      if (v < 2) return '1.5~2 放量';
      if (v < 3) return '2~3 明显放量';
      return '≥3 巨量';
    } },
    { key: 'pattern3', name: '三价格条件(低高高收上)', value: s.pattern3, bucket: (v) => (v ? '全部满足' : '未满足') },
    { key: 'pattern4_1', name: '四条件(低/高/收 + 量>昨)', value: s.pattern4_1, bucket: (v) => (v ? '全部满足' : '未满足') },
    { key: 'pattern4_15', name: '四条件(低/高/收 + 量>1.5×昨)', value: s.pattern4_15, bucket: (v) => (v ? '全部满足' : '未满足') },
    { key: 'pattern4_2', name: '四条件(低/高/收 + 量>2×昨)', value: s.pattern4_2, bucket: (v) => (v ? '全部满足' : '未满足') },
    // ── 用户补充条件 2：60/120/250 日均线支撑 ──
    { key: 'aboveMa120', name: '收盘 vs MA120', value: s.aboveMa120, bucket: (v) => v === null ? null : (v ? '上方' : '下方') },
    { key: 'aboveMa250', name: '收盘 vs MA250', value: s.aboveMa250, bucket: (v) => v === null ? null : (v ? '上方' : '下方') },
    { key: 'distMa60', name: '距MA60%', value: s.distMa60, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -20) return '<-20%';
      if (v < -10) return '-20~-10%';
      if (v < -5) return '-10~-5%';
      if (v < 0) return '-5~0%';
      if (v < 5) return '0~5%(线上)';
      if (v < 10) return '5~10%';
      return '≥10%';
    } },
    { key: 'distMa120', name: '距MA120%', value: s.distMa120, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -20) return '<-20%';
      if (v < -10) return '-20~-10%';
      if (v < -5) return '-10~-5%';
      if (v < 0) return '-5~0%';
      if (v < 5) return '0~5%(线上)';
      if (v < 10) return '5~10%';
      return '≥10%';
    } },
    { key: 'distMa250', name: '距MA250%', value: s.distMa250, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -20) return '<-20%';
      if (v < -10) return '-20~-10%';
      if (v < -5) return '-10~-5%';
      if (v < 0) return '-5~0%';
      if (v < 5) return '0~5%(线上)';
      if (v < 10) return '5~10%';
      return '≥10%';
    } },
    { key: 'touchMa60', name: '回踩MA60后收回', value: s.touchMa60, bucket: (v) => v === null ? null : (v ? '回踩收回' : '未触及') },
    { key: 'touchMa120', name: '回踩MA120后收回', value: s.touchMa120, bucket: (v) => v === null ? null : (v ? '回踩收回' : '未触及') },
    { key: 'touchMa250', name: '回踩MA250后收回', value: s.touchMa250, bucket: (v) => v === null ? null : (v ? '回踩收回' : '未触及') },
    { key: 'distNearestMa', name: '距最近均线(60/120/250)%', value: s.distNearestMa, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -10) return '<-10%';
      if (v < -5) return '-10~-5%';
      if (v < -2) return '-5~-2%';
      if (v < 2) return '±2%(贴近线)';
      if (v < 5) return '2~5%';
      if (v < 10) return '5~10%';
      return '≥10%';
    } },
    { key: 'aboveMaCount', name: '收盘站上 60/120/250 条数', value: s.aboveMaCount, bucket: (v) => (Number.isFinite(v) ? `${v}条` : null) },
    { key: 'maLongAlign', name: '均线(60/120/250)排列', value: s.maLongAlign, bucket: (v) => v ?? null },
    { key: 'volPrice', name: '量价配合', value: s.volPrice, bucket: (v) => v ?? null },
    { key: 'ma5Up', name: 'MA5方向', value: s.ma5Up, bucket: (v) => v === null ? null : (v ? '向上' : '向下') },
    { key: 'wMa5Rising', name: '周线MA5方向', value: s.wMa5Rising, bucket: (v) => v === null ? null : (v ? '向上' : '向下') },
    { key: 'wMa10Rising', name: '周线MA10方向', value: s.wMa10Rising, bucket: (v) => v === null ? null : (v ? '向上' : '向下') },
    { key: 'distHigh60', name: '距60日高点%', value: s.distHigh60, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -20) return '<-20%';
      if (v < -10) return '-20~-10%';
      if (v < -5) return '-10~-5%';
      if (v < 0) return '-5~0%';
      return '≥0% (新高)';
    } },
    { key: 'distLow60', name: '距60日低点%', value: s.distLow60, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 3) return '0~3%';
      if (v < 8) return '3~8%';
      if (v < 15) return '8~15%';
      if (v < 30) return '15~30%';
      return '≥30%';
    } },
    { key: 'newLow60', name: 'T日创60日新低', value: s.newLow60, bucket: (v) => v === null ? null : (v ? '创60日新低' : '未创新低') },
    { key: 'ret20', name: '20日涨跌幅%', value: s.ret20, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -20) return '<-20%';
      if (v < -10) return '-20~-10%';
      if (v < 0) return '-10~0%';
      if (v < 10) return '0~10%';
      if (v < 20) return '10~20%';
      return '≥20%';
    } },
    { key: 'ret60', name: '60日涨跌幅%', value: s.ret60, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -30) return '<-30%';
      if (v < -15) return '-30~-15%';
      if (v < 0) return '-15~0%';
      if (v < 15) return '0~15%';
      if (v < 30) return '15~30%';
      return '≥30%';
    } },
    { key: 'atrPct', name: '20日波动率%(ATR)', value: s.atrPct, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 2) return '<2%';
      if (v < 3) return '2~3%';
      if (v < 4) return '3~4%';
      if (v < 6) return '4~6%';
      return '≥6%';
    } },
    { key: 'price', name: '股价', value: s.price, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 5) return '<5元';
      if (v < 10) return '5~10元';
      if (v < 20) return '10~20元';
      if (v < 50) return '20~50元';
      return '≥50元';
    } },
    { key: 'amountWan', name: 'T日成交额(万元)', value: s.amountWan, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 2000) return '<2000万';
      if (v < 5000) return '2000~5000万';
      if (v < 20000) return '5000万~2亿';
      if (v < 100000) return '2~10亿';
      return '≥10亿';
    } },

    // ── 扫描结果自带因子 ──
    { key: 'grade', name: '跌幅评级', value: s.grade, bucket: (v) => v || null },
    { key: 'upDays', name: '连涨天数', value: s.upDays, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v === 0) return '0天';
      if (v === 1) return '1天';
      if (v === 2) return '2天';
      return '≥3天';
    } },
    { key: 'dropPct', name: '价格跌幅%', value: s.dropPct, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      const a = Math.abs(v);
      if (a < 2) return '<2%';
      if (a < 4) return '2~4%';
      if (a < 7) return '4~7%';
      if (a < 10) return '7~10%';
      return '≥10%';
    } },
    { key: 'signalFromOpen', name: '信号距开盘%', value: s.signalFromOpen, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 0) return '<0%';
      if (v < 2) return '0~2%';
      if (v < 5) return '2~5%';
      if (v < 8) return '5~8%';
      return '≥8%';
    } },
    { key: 'reversal', name: '反转评价', value: s.reversal, bucket: (v) => v || null },
    { key: 'negative', name: '负面状态', value: s.negative, bucket: (v) => v ? '有负面状态' : '无' },
    { key: 'dayHj10State', name: '日线HJ10态', value: s.dayHj10State, bucket: (v) => v || null },
    { key: 'dayMacdState', name: '日线MACD态', value: s.dayMacdState, bucket: (v) => v || null },
    { key: 'kind', name: '品种', value: s.kind, bucket: (v) => v || null },

    // ── 大盘环境 ──
    { key: 'mktAboveMa20', name: '上证 vs MA20', value: s.mktAboveMa20, bucket: (v) => v === null ? null : (v ? '站上MA20' : 'MA20下方') },
    { key: 'mktChange', name: '上证T日涨跌%', value: s.mktChange, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -1) return '<-1%';
      if (v < 0) return '-1~0%';
      if (v < 1) return '0~1%';
      return '≥1%';
    } },
    { key: 'mktHj10', name: '上证HJ10位置', value: s.mktHj10, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < 20) return '<20';
      if (v < 40) return '20~40';
      if (v < 60) return '40~60';
      if (v < 80) return '60~80';
      return '≥80';
    } },
    { key: 'mktRet20', name: '上证20日涨跌%', value: s.mktRet20, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v < -5) return '<-5%';
      if (v < 0) return '-5~0%';
      if (v < 5) return '0~5%';
      return '≥5%';
    } },

    // ── 时间 ──
    { key: 'year', name: '年份', value: s.year, bucket: (v) => (v ? String(v) : null) },
    { key: 'month', name: '月份', value: s.month, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      if (v <= 3) return 'Q1';
      if (v <= 6) return 'Q2';
      if (v <= 9) return 'Q3';
      return 'Q4';
    } },
    { key: 'weekday', name: '星期', value: s.weekday, bucket: (v) => {
      if (!Number.isFinite(v)) return null;
      return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][v] ?? null;
    } },
  ];
}

/* ---------------------------------------------------------- 主流程 */

function parseArgs(argv) {
  const opt = { input: null, out: null, minN: 80 };
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') {
      console.log('用法: node tools/daily-factors.mjs [--input=扫描.csv] [--min-n=80] [--out=结果.xlsx]');
      process.exit(0);
    } else if (arg.startsWith('--input=')) opt.input = arg.slice(8);
    else if (arg.startsWith('--out=')) opt.out = arg.slice(6);
    else if (arg.startsWith('--min-n=')) opt.minN = Number(arg.slice(8));
    else if (arg.startsWith('--')) throw new Error(`未知参数: ${arg}`);
    else opt.input = arg;
  }
  return opt;
}

function pickLatestCsv(dir) {
  const names = fs.readdirSync(dir).filter((n) => n.endsWith('.csv') && !n.includes('统计') && n.includes('p日线'));
  if (!names.length) return null;
  return names.map((n) => ({ full: path.join(dir, n), mtime: fs.statSync(path.join(dir, n)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)[0].full;
}

function main() {
  const opt = parseArgs(process.argv.slice(2));
  const input = opt.input ? path.resolve(opt.input) : pickLatestCsv(path.join(APP_DIR, 'hj-pivot-scan'));
  if (!input || !fs.existsSync(input)) throw new Error('找不到日线扫描 CSV');

  const rows = readResultCsv(input);
  console.log(`读取 ${rows.length} 条信号（${path.basename(input)}）`);

  // 大盘（上证指数）
  const indexBars = readDayFile(path.join(TDX, 'vipdoc', 'sh', 'lday', 'sh000001.day'));
  const indexDateIdx = new Map();
  indexBars.forEach((b, i) => indexDateIdx.set(b.date, i));
  const indexCloses = indexBars.map((b) => b.close);
  const indexInd = calcIndicators(indexBars);

  // 按代码缓存日线/周线
  const codeCache = new Map();
  function getCodeInfo(code) {
    if (codeCache.has(code)) return codeCache.get(code);
    const market = code.slice(0, 2);
    const file = path.join(TDX, 'vipdoc', market, 'lday', `${code}.day`);
    let bars = [];
    try { bars = readDayFile(file); } catch { bars = []; }
    const dateIdx = new Map();
    bars.forEach((b, i) => dateIdx.set(b.date, i));
    // 周线分组
    const weeks = [];
    let cur = null;
    for (let i = 0; i < bars.length; i += 1) {
      const k = weekKeyOf(bars[i].date);
      if (!cur || cur.key !== k) {
        cur = { key: k, start: i, end: i, open: bars[i].open, high: bars[i].high, low: bars[i].low, close: bars[i].close };
        weeks.push(cur);
      } else {
        cur.end = i;
        cur.high = Math.max(cur.high, bars[i].high);
        cur.low = Math.min(cur.low, bars[i].low);
        cur.close = bars[i].close;
      }
    }
    const info = { bars, dateIdx, weeks };
    codeCache.set(code, info);
    return info;
  }

  const signals = [];
  let skipped = 0;

  for (const row of rows) {
    const code = String(row['代码'] ?? '').trim().toLowerCase();
    if (!/^[a-z]{2}\d{6}$/.test(code)) { skipped += 1; continue; }
    const buyDate = String(row['买入时间'] ?? '').split(' ')[0].replace(/-/g, '');
    const buyPrice = Number(row['买入价']);
    if (buyDate.length !== 8 || !(buyPrice > 0)) { skipped += 1; continue; }

    const info = getCodeInfo(code);
    const t = info.dateIdx.get(buyDate);
    if (t === undefined) { skipped += 1; continue; }
    const { bars, weeks } = info;

    // ---------- 结果（T+1） ----------
    const next = bars[t + 1];
    const t1HighRet = next ? ((next.high - buyPrice) / buyPrice) * 100 : NaN;
    const t1OpenRet = next ? ((next.open - buyPrice) / buyPrice) * 100 : NaN;
    // T+5 开盘卖
    const t5bar = bars[t + 5];
    const t5OpenRet = t5bar ? ((t5bar.open - buyPrice) / buyPrice) * 100 : NaN;

    // ---------- 日线因子 ----------
    const closes = bars.map((b) => b.close);
    const highs = bars.map((b) => b.high);
    const lows = bars.map((b) => b.low);
    const vols = bars.map((b) => Number(b.volume) || 0);
    const amounts = bars.map((b) => Number(b.amount) || 0);
    const close = bars[t].close;
    const high = bars[t].high;
    const low = bars[t].low;
    const open = bars[t].open;
    const prevClose = bars[t - 1]?.close ?? NaN;

    const ma5 = smaAt(closes, t, 5);
    const ma10 = smaAt(closes, t, 10);
    const ma20 = smaAt(closes, t, 20);
    const ma30 = smaAt(closes, t, 30);
    const ma60 = smaAt(closes, t, 60);
    const ma120 = smaAt(closes, t, 120);
    const ma250 = smaAt(closes, t, 250);
    const ma20Prev = smaAt(closes, t - 1, 20);
    const ma20Prev5 = smaAt(closes, t - 5, 20);

    let aboveMa20Days = 0;
    for (let i = t; i >= 20; i -= 1) {
      if (closes[i] > smaAt(closes, i, 20)) aboveMa20Days += 1; else break;
    }

    const ma5Prev5 = smaAt(closes, t - 5, 5);
    const ma5Up = Number.isFinite(ma5) && Number.isFinite(ma5Prev5) ? ma5 > ma5Prev5 : null;

    const ma20Up = Number.isFinite(ma20) && Number.isFinite(ma20Prev5) ? ma20 > ma20Prev5 : null;
    const ma20Break = Number.isFinite(ma20) && Number.isFinite(ma20Prev) ? (close > ma20 && closes[t - 1] <= ma20Prev) : null;
    let maAlign = null;
    if (Number.isFinite(ma5) && Number.isFinite(ma10) && Number.isFinite(ma20)) {
      if (ma5 > ma10 && ma10 > ma20) maAlign = '多头(5>10>20)';
      else if (ma5 < ma10 && ma10 < ma20) maAlign = '空头(5<10<20)';
      else maAlign = '交叉';
    }
    const bias20 = Number.isFinite(ma20) && ma20 > 0 ? ((close - ma20) / ma20) * 100 : NaN;

    // 成交量
    const vol = vols[t];
    const avgVol5 = t >= 5 ? mean(vols.slice(t - 5, t)) : NaN;
    const avgVol20 = t >= 20 ? mean(vols.slice(t - 20, t)) : NaN;
    const volRatio5 = avgVol5 > 0 ? vol / avgVol5 : NaN;
    const volRatio20 = avgVol20 > 0 ? vol / avgVol20 : NaN;
    const avgAmt20 = t >= 20 ? mean(amounts.slice(t - 20, t)) : NaN;
    const amountRatio20 = avgAmt20 > 0 ? amounts[t] / avgAmt20 : NaN;

    // 连续放量：vol[i] > 1.5 * avg(vol[i-5..i-1])
    let volExpandDays = 0;
    for (let i = t; i >= 5; i -= 1) {
      const avg = mean(vols.slice(i - 5, i));
      if (avg > 0 && vols[i] > 1.5 * avg) volExpandDays += 1; else break;
    }
    // 连续递增
    let volUpDays = 0;
    for (let i = t; i >= 1; i -= 1) {
      if (vols[i] > vols[i - 1]) volUpDays += 1; else break;
    }
    const volMax60 = t >= 59 ? vol >= Math.max(...vols.slice(t - 59, t + 1)) : null;

    // 价格行为
    const tChange = prevClose > 0 ? ((close - prevClose) / prevClose) * 100 : NaN;
    const tAmp = prevClose > 0 ? ((high - low) / prevClose) * 100 : NaN;
    const tOpenGap = prevClose > 0 ? ((open - prevClose) / prevClose) * 100 : NaN;
    // 涨跌停幅度按板块：创业板/科创板 20%，北交所 30%，其余 10%
    const limitPct = /^(sz30|sh68)/.test(code) ? 19.5 : code.startsWith('bj') ? 29.5 : 9.5;
    const tLimitUp = tChange >= limitPct ? true : false;
    const closePos = high > low ? ((close - low) / (high - low)) * 100 : 50;
    const tUp = close > open;

    // ── 用户补充条件 1：今低>昨低、今高>昨高、今收>昨开、M今>M昨（倍）──
    const prevLow = bars[t - 1]?.low ?? NaN;
    const prevHigh = bars[t - 1]?.high ?? NaN;
    const prevOpen = bars[t - 1]?.open ?? NaN;
    const prevVol = vols[t - 1] ?? NaN;
    const prevAmt = amounts[t - 1] ?? NaN;
    const lowGtPrevLow = Number.isFinite(prevLow) ? low > prevLow : null;
    const highGtPrevHigh = Number.isFinite(prevHigh) ? high > prevHigh : null;
    const closeGtPrevOpen = Number.isFinite(prevOpen) ? close > prevOpen : null;
    const volVsPrev = prevVol > 0 ? vol / prevVol : NaN;
    const amtVsPrev = prevAmt > 0 ? amounts[t] / prevAmt : NaN;
    // 三个价格条件同时满足（不含量）
    const pattern3 = Boolean(lowGtPrevLow && highGtPrevHigh && closeGtPrevOpen);
    // 四条件：三价格 + 量 > 昨日 × 阈值
    const pattern4 = (th) => Boolean(pattern3 && Number.isFinite(volVsPrev) && volVsPrev > th);

    // ── 用户补充条件 2：60 / 120 / 250 日均线支撑 ──
    const aboveMa60 = Number.isFinite(ma60) ? close > ma60 : null;
    const aboveMa120 = Number.isFinite(ma120) ? close > ma120 : null;
    const aboveMa250 = Number.isFinite(ma250) ? close > ma250 : null;
    const distMa60 = Number.isFinite(ma60) && ma60 > 0 ? ((close - ma60) / ma60) * 100 : NaN;
    const distMa120 = Number.isFinite(ma120) && ma120 > 0 ? ((close - ma120) / ma120) * 100 : NaN;
    const distMa250 = Number.isFinite(ma250) && ma250 > 0 ? ((close - ma250) / ma250) * 100 : NaN;
    // 回踩均线后收回：最低价触及均线下方，收盘又站回均线上方
    const touchMa60 = Number.isFinite(ma60) ? (low <= ma60 && close > ma60) : null;
    const touchMa120 = Number.isFinite(ma120) ? (low <= ma120 && close > ma120) : null;
    const touchMa250 = Number.isFinite(ma250) ? (low <= ma250 && close > ma250) : null;
    // 距最近一条均线的距离（取最小 |dist|）
    const dists = [distMa60, distMa120, distMa250].filter(Number.isFinite);
    const distNearestMa = dists.length ? dists.reduce((a, b) => (Math.abs(a) < Math.abs(b) ? a : b)) : NaN;
    const aboveMaCount = [aboveMa60, aboveMa120, aboveMa250].filter((x) => x === true).length
      + (aboveMa60 === null && aboveMa120 === null && aboveMa250 === null ? NaN : 0);
    // 60/120/250 多头排列
    let maLongAlign = null;
    if (Number.isFinite(ma60) && Number.isFinite(ma120) && Number.isFinite(ma250)) {
      if (ma60 > ma120 && ma120 > ma250) maLongAlign = '多头(60>120>250)';
      else if (ma60 < ma120 && ma120 < ma250) maLongAlign = '空头(60<120<250)';
      else maLongAlign = '交叉';
    }
    let volPrice = null;
    if (Number.isFinite(volRatio20)) {
      const big = volRatio20 >= 1.5;
      if (tChange > 0) volPrice = big ? '放量上涨' : '缩量/平量上涨';
      else volPrice = big ? '放量下跌' : '缩量/平量下跌';
    }
    const high60 = t >= 59 ? Math.max(...highs.slice(t - 59, t + 1)) : NaN;
    const low60 = t >= 59 ? Math.min(...lows.slice(t - 59, t + 1)) : NaN;
    const distHigh60 = Number.isFinite(high60) && high60 > 0 ? ((close - high60) / high60) * 100 : NaN;
    const distLow60 = Number.isFinite(low60) && low60 > 0 ? ((close - low60) / low60) * 100 : NaN;
    const newLow60 = Number.isFinite(low60) ? low <= low60 + 1e-9 : null;
    const ret20 = t >= 20 ? ((close - closes[t - 20]) / closes[t - 20]) * 100 : NaN;
    const ret60 = t >= 60 ? ((close - closes[t - 60]) / closes[t - 60]) * 100 : NaN;

    // ATR20 百分比
    let atrPct = NaN;
    if (t >= 20) {
      let sum = 0;
      for (let i = t - 19; i <= t; i += 1) {
        const tr = Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
        sum += tr;
      }
      const atr = sum / 20;
      atrPct = close > 0 ? (atr / close) * 100 : NaN;
    }

    // ---------- 周线因子 ----------
    const wIdx = weeks.findIndex((g) => t >= g.start && t <= g.end);
    let wHj10 = NaN; let wHj10Prev = NaN; let wMacdSign = null; let wMacdState = null;
    let wCloseVsMa5 = null; let wCloseVsMa10 = null; let wCloseVsMa20 = null;
    let wAboveMa20Weeks = null; let wUpWeeks = null; let wDownWeeks = null; let wPos52 = null; let wMa20Rising = null;
    let wMa5Rising = null; let wMa10Rising = null;
    if (wIdx >= 0) {
      const wBars = [];
      const wStart = Math.max(0, wIdx - 79);
      for (let k = wStart; k <= wIdx; k += 1) {
        const g = weeks[k];
        if (k < wIdx) {
          wBars.push({ open: g.open, high: g.high, low: g.low, close: g.close });
        } else {
          let o = bars[g.start].open;
          let h = -Infinity; let l = Infinity; let c = bars[g.start].close;
          for (let i = g.start; i <= t; i += 1) {
            h = Math.max(h, bars[i].high); l = Math.min(l, bars[i].low); c = bars[i].close;
          }
          wBars.push({ open: o, high: h, low: l, close: c });
        }
      }
      const wInd = calcIndicators(wBars);
      const wCloses = wBars.map((b) => b.close);
      const lastW = wBars.length - 1;
      wHj10 = wInd.hj10[lastW];
      wHj10Prev = wInd.hj10[lastW - 1];
      const wMacd = wInd.macd;
      wMacdSign = Number.isFinite(wMacd[lastW]) ? wMacd[lastW] > 0 : null;
      if (lastW >= 2) wMacdState = judgeState(wMacd[lastW - 2], wMacd[lastW - 1], wMacd[lastW]);

      const wMa5 = smaAt(wCloses, lastW, 5);
      const wMa5Prev = smaAt(wCloses, lastW - 1, 5);
      const wMa10 = smaAt(wCloses, lastW, 10);
      const wMa10Prev = smaAt(wCloses, lastW - 1, 10);
      const wMa20 = smaAt(wCloses, lastW, 20);
      const wMa20Prev = smaAt(wCloses, lastW - 1, 20);
      if (Number.isFinite(wMa5)) wCloseVsMa5 = wCloses[lastW] > wMa5;
      if (Number.isFinite(wMa10)) wCloseVsMa10 = wCloses[lastW] > wMa10;
      if (Number.isFinite(wMa20)) wCloseVsMa20 = wCloses[lastW] > wMa20;
      if (Number.isFinite(wMa5) && Number.isFinite(wMa5Prev)) wMa5Rising = wMa5 > wMa5Prev;
      if (Number.isFinite(wMa10) && Number.isFinite(wMa10Prev)) wMa10Rising = wMa10 > wMa10Prev;
      if (Number.isFinite(wMa20) && Number.isFinite(wMa20Prev)) wMa20Rising = wMa20 > wMa20Prev;

      // 连续周收盘 > wMA20
      let cntAbove = 0;
      for (let k = lastW; k >= 19; k -= 1) {
        const ma20k = smaAt(wCloses, k, 20);
        if (wCloses[k] > ma20k) cntAbove += 1; else break;
      }
      wAboveMa20Weeks = cntAbove;

      // 连续上涨/下跌周
      let up = 0;
      for (let k = lastW; k >= 1; k -= 1) { if (wCloses[k] > wCloses[k - 1]) up += 1; else break; }
      let down = 0;
      for (let k = lastW; k >= 1; k -= 1) { if (wCloses[k] < wCloses[k - 1]) down += 1; else break; }
      wUpWeeks = up; wDownWeeks = down;

      // 52 周区间位置
      const from = Math.max(0, lastW - 51);
      let h52 = -Infinity; let l52 = Infinity;
      for (let k = from; k <= lastW; k += 1) { h52 = Math.max(h52, wBars[k].high); l52 = Math.min(l52, wBars[k].low); }
      wPos52 = h52 > l52 ? ((wCloses[lastW] - l52) / (h52 - l52)) * 100 : 50;
    }

    // ---------- 大盘 ----------
    const mi = indexDateIdx.get(buyDate);
    let mktAboveMa20 = null; let mktChange = NaN; let mktHj10 = NaN; let mktRet20 = NaN;
    if (mi !== undefined) {
      const mMa20 = smaAt(indexCloses, mi, 20);
      mktAboveMa20 = Number.isFinite(mMa20) ? indexCloses[mi] > mMa20 : null;
      mktChange = mi >= 1 ? ((indexCloses[mi] - indexCloses[mi - 1]) / indexCloses[mi - 1]) * 100 : NaN;
      mktHj10 = indexInd.hj10[mi];
      mktRet20 = mi >= 20 ? ((indexCloses[mi] - indexCloses[mi - 20]) / indexCloses[mi - 20]) * 100 : NaN;
    }

    signals.push({
      code, name: String(row['名称'] ?? ''), kind: String(row['类型'] ?? ''),
      grade: String(row['跌幅评级'] ?? ''),
      upDays: Number(row['连涨天数']),
      reversal: String(row['反转评价'] ?? ''),
      negative: String(row['负面状态'] ?? '') !== '',
      dayHj10State: String(row['日线HJ10态'] ?? ''),
      dayMacdState: String(row['日线MACD态'] ?? ''),
      dropPct: Number(row['价格跌幅%']),
      signalFromOpen: Number(row['信号距开盘%']),
      buyDate, buyPrice,
      year: Number(buyDate.slice(0, 4)), month: Number(buyDate.slice(4, 6)), weekday: weekdayOf(buyDate),
      // 结果
      t1HighRet, t1OpenRet, t5OpenRet,
      // 因子
      wHj10, wHj10Dir: Number.isFinite(wHj10) && Number.isFinite(wHj10Prev) ? wHj10 - wHj10Prev : NaN,
      wMacdSign, wMacdState, wCloseVsMa5, wCloseVsMa10, wCloseVsMa20,
      wAboveMa20Weeks, wUpWeeks, wDownWeeks, wPos52, wMa20Rising, wMa5Rising, wMa10Rising,
      closeVsMa5: Number.isFinite(ma5) ? close > ma5 : null,
      closeVsMa10: Number.isFinite(ma10) ? close > ma10 : null,
      closeVsMa20: Number.isFinite(ma20) ? close > ma20 : null,
      closeVsMa30: Number.isFinite(ma30) ? close > ma30 : null,
      closeVsMa60: Number.isFinite(ma60) ? close > ma60 : null,
      aboveMa20Days, ma20Break, ma20Up, maAlign, bias20, ma5Up,
      volRatio5, volRatio20, volExpandDays, volUpDays, volMax60, amountRatio20,
      tChange, tAmp, tOpenGap, tLimitUp, closePos, tUp, volPrice,
      lowGtPrevLow, highGtPrevHigh, closeGtPrevOpen, volVsPrev, amtVsPrev,
      pattern3, pattern4_1: pattern4(1), pattern4_15: pattern4(1.5), pattern4_2: pattern4(2),
      aboveMa60, aboveMa120, aboveMa250, distMa60, distMa120, distMa250,
      touchMa60, touchMa120, touchMa250, distNearestMa, aboveMaCount, maLongAlign,
      distHigh60, distLow60, newLow60, ret20, ret60, atrPct,
      price: close, amountWan: amounts[t] / 10000,
      mktAboveMa20, mktChange, mktHj10, mktRet20,
      weekdayNum: weekdayOf(buyDate),
    });
  }

  console.log(`有效信号 ${signals.length} 条（跳过 ${skipped}）`);

  const valid = signals.filter((s) => Number.isFinite(s.t1HighRet) && Number.isFinite(s.t1OpenRet));
  const base = {
    n: valid.length,
    winHigh: (valid.filter((s) => s.t1HighRet > 0).length / valid.length) * 100,
    winOpen: (valid.filter((s) => s.t1OpenRet > 0).length / valid.length) * 100,
    hit3: (valid.filter((s) => s.t1HighRet >= 3).length / valid.length) * 100,
    hit5: (valid.filter((s) => s.t1HighRet >= 5).length / valid.length) * 100,
    meanHigh: mean(valid.map((s) => s.t1HighRet)),
    medianHigh: median(valid.map((s) => s.t1HighRet)),
    meanOpen: mean(valid.map((s) => s.t1OpenRet)),
    winOpenT5: (() => { const a = valid.filter((s) => Number.isFinite(s.t5OpenRet)); return a.length ? (a.filter((s) => s.t5OpenRet > 0).length / a.length) * 100 : NaN; })(),
  };

  console.log('');
  console.log('══════════════════════════════════ 基线 ══════════════════════════════════');
  console.log(`  T+1最高胜率 ${base.winHigh.toFixed(1)}%  |  T+1开盘胜率 ${base.winOpen.toFixed(1)}%  |  ≥3% ${base.hit3.toFixed(1)}%  |  ≥5% ${base.hit5.toFixed(1)}%`);
  console.log(`  T+1最高均值 ${base.meanHigh.toFixed(2)}%（中位 ${base.medianHigh.toFixed(2)}%）  |  T+1开盘均值 ${base.meanOpen.toFixed(2)}%`);

  // ---- 逐因子分档统计 ----
  const factorRows = [];
  const factorMeta = [];
  const feats = featureList(signals[0]);
  for (const f of feats) {
    const groups = new Map();
    for (const s of signals) {
      if (!Number.isFinite(s.t1HighRet) || !Number.isFinite(s.t1OpenRet)) continue;
      const b = f.bucket(s[f.key]);
      if (b === null || b === undefined) continue;
      if (!groups.has(b)) groups.set(b, []);
      groups.get(b).push(s);
    }
    const rowsOut = [];
    for (const [label, arr] of groups) {
      if (arr.length < opt.minN) continue;
      const winHigh = (arr.filter((s) => s.t1HighRet > 0).length / arr.length) * 100;
      const winOpen = (arr.filter((s) => s.t1OpenRet > 0).length / arr.length) * 100;
      const hit3 = (arr.filter((s) => s.t1HighRet >= 3).length / arr.length) * 100;
      const hit5 = (arr.filter((s) => s.t1HighRet >= 5).length / arr.length) * 100;
      const meanHigh = mean(arr.map((s) => s.t1HighRet));
      const meanOpen = mean(arr.map((s) => s.t1OpenRet));
      const yr = {};
      for (const y of [2024, 2025, 2026]) {
        const a = arr.filter((s) => s.year === y);
        yr[y] = a.length ? (a.filter((s) => s.t1HighRet > 0).length / a.length) * 100 : NaN;
      }
      const t5 = arr.filter((s) => Number.isFinite(s.t5OpenRet));
      const winOpenT5 = t5.length ? (t5.filter((s) => s.t5OpenRet > 0).length / t5.length) * 100 : NaN;
      rowsOut.push({
        factor: f.name, label, n: arr.length,
        winHigh, winOpen, hit3, hit5, meanHigh, medianHigh: median(arr.map((s) => s.t1HighRet)), meanOpen, winOpenT5,
        liftHigh: winHigh - base.winHigh,
        liftOpen: winOpen - base.winOpen,
        liftHit5: hit5 - base.hit5,
        y24: yr[2024], y25: yr[2025], y26: yr[2026],
      });
    }
    for (const r of rowsOut) factorRows.push(r);
    factorMeta.push({
      name: f.name,
      bestHigh: rowsOut.slice().sort((a, b) => b.winHigh - a.winHigh)[0] ?? null,
      bestOpen: rowsOut.slice().sort((a, b) => b.winOpen - a.winOpen)[0] ?? null,
      bestHit5: rowsOut.slice().sort((a, b) => b.hit5 - a.hit5)[0] ?? null,
    });
  }

  // ---- 输出控制台 ----
  function printFactor(name) {
    const rowsF = factorRows.filter((r) => r.factor === name);
    if (!rowsF.length) return;
    console.log(`\n【${name}】  (基线：胜率(最高) ${base.winHigh.toFixed(1)}% / 开盘胜率 ${base.winOpen.toFixed(1)}% / ≥5% ${base.hit5.toFixed(1)}%)`);
    for (const r of rowsF.sort((a, b) => b.winHigh - a.winHigh)) {
      console.log(
        `  ${r.label.padEnd(20)} n=${String(r.n).padStart(4)}  胜率(最高) ${r.winHigh.toFixed(1)}% (${r.liftHigh >= 0 ? '+' : ''}${r.liftHigh.toFixed(1)})`
        + `  开盘胜率 ${r.winOpen.toFixed(1)}%  开盘均值 ${r.meanOpen.toFixed(2)}%  ≥5% ${r.hit5.toFixed(1)}%  最高均值 ${r.meanHigh.toFixed(2)}%`
        + `  年: ${Number.isFinite(r.y24) ? r.y24.toFixed(0) : '-'}/${Number.isFinite(r.y25) ? r.y25.toFixed(0) : '-'}/${Number.isFinite(r.y26) ? r.y26.toFixed(0) : '-'}`,
      );
    }
  }

  // 重点因子
  for (const name of ['周线HJ10位置', '周线52周位置', '周线收盘 vs 周MA5', '周线收盘 vs 周MA10', '周线收盘 vs 周MA20',
    '周线站上MA20连续周数', '周线连涨周数', '周线连跌周数', '周线MACD状态', '周线MA20方向', '周线MA5方向', '周线MA10方向',
    '量比(对5日均量)', '量比(对20日均量)', '连续放量天数(>1.5×5日均量)', '成交量连续递增天数', 'T日量是否60日最大', '量价配合',
    '收盘 vs MA5', '收盘 vs MA10', '收盘 vs MA20', '收盘 vs MA30', '收盘 vs MA60', '站上MA20连续天数', 'T日上穿MA20', 'MA20方向', 'MA5方向', '均线排列(5/10/20)', '距MA20乖离率%',
    'T日涨跌幅%', 'T日振幅%', 'T日跳空%', 'T日收盘在当日区间位置%', 'T日收阳线',
    '今低 > 昨低', '今高 > 昨高', '今收 > 昨开', '量 / 昨日量（倍）', '成交额 / 昨日额（倍）', '三价格条件(低高高收上)',
    '四条件(低/高/收 + 量>昨)', '四条件(低/高/收 + 量>1.5×昨)', '四条件(低/高/收 + 量>2×昨)',
    '收盘 vs MA120', '收盘 vs MA250', '距MA60%', '距MA120%', '距MA250%',
    '回踩MA60后收回', '回踩MA120后收回', '回踩MA250后收回', '距最近均线(60/120/250)%', '收盘站上 60/120/250 条数', '均线(60/120/250)排列',
    '距60日高点%', '距60日低点%', 'T日创60日新低', '20日涨跌幅%', '60日涨跌幅%', '20日波动率%(ATR)',
    '跌幅评级', '连涨天数', '价格跌幅%', '信号距开盘%', '反转评价', '负面状态', '品种',
    '上证 vs MA20', '上证T日涨跌%', '上证HJ10位置', '年份', '星期']) {
    printFactor(name);
  }

  // ---- 最佳分档汇总（按胜率提升排序） ----
  console.log('\n══════════════════════════════════ 最佳分档（按胜率(最高)提升排序，n≥' + opt.minN + '）══════════════════════════════════');
  const bestAll = factorRows.slice().sort((a, b) => b.liftHigh - a.liftHigh);
  for (const r of bestAll.slice(0, 25)) {
    console.log(`  ${r.liftHigh >= 0 ? '+' : ''}${r.liftHigh.toFixed(1)}pp  ${r.factor} = ${r.label}  (n=${r.n})  胜率 ${r.winHigh.toFixed(1)}%  ≥5% ${r.hit5.toFixed(1)}%  年 ${Number.isFinite(r.y24) ? r.y24.toFixed(0) : '-'}/${Number.isFinite(r.y25) ? r.y25.toFixed(0) : '-'}/${Number.isFinite(r.y26) ? r.y26.toFixed(0) : '-'}`);
  }

  console.log('\n══════════════════════════════════ 最佳分档（按开盘胜率提升排序）══════════════════════════════════');
  const bestOpen = factorRows.slice().sort((a, b) => b.liftOpen - a.liftOpen);
  for (const r of bestOpen.slice(0, 25)) {
    console.log(`  ${r.liftOpen >= 0 ? '+' : ''}${r.liftOpen.toFixed(1)}pp  ${r.factor} = ${r.label}  (n=${r.n})  开盘胜率 ${r.winOpen.toFixed(1)}%  开盘均值 ${r.meanOpen.toFixed(2)}%  年 ${Number.isFinite(r.y24) ? r.y24.toFixed(0) : '-'}/${Number.isFinite(r.y25) ? r.y25.toFixed(0) : '-'}/${Number.isFinite(r.y26) ? r.y26.toFixed(0) : '-'}`);
  }

  console.log('\n══════════════════════════════════ 最佳分档（按 ≥5% 提升排序）══════════════════════════════════');
  const best5 = factorRows.slice().sort((a, b) => b.liftHit5 - a.liftHit5);
  for (const r of best5.slice(0, 20)) {
    console.log(`  ${r.liftHit5 >= 0 ? '+' : ''}${r.liftHit5.toFixed(1)}pp  ${r.factor} = ${r.label}  (n=${r.n})  ≥5% ${r.hit5.toFixed(1)}%  最高均值 ${r.meanHigh.toFixed(2)}%`);
  }

  // ---------- 组合条件验证 ----------
  const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v < hi;
  const comboDefs = [
    ['距开盘≥5%', (s) => s.signalFromOpen >= 5],
    ['距开盘≥8%', (s) => s.signalFromOpen >= 8],
    ['跌幅≥7%', (s) => Math.abs(s.dropPct) >= 7],
    ['跌幅≥10%', (s) => Math.abs(s.dropPct) >= 10],
    ['上证T日≥1%', (s) => s.mktChange >= 1],
    ['上证站上MA20', (s) => s.mktAboveMa20 === true],
    ['T日涨停(按板块)', (s) => s.tLimitUp === true],
    ['T日涨幅6~9.5%', (s) => s.tChange >= 6 && s.tChange < 9.5],
    ['T日低开<-2%', (s) => s.tOpenGap < -2],
    ['周线HJ10 40~60', (s) => inRange(s.wHj10, 40, 60)],
    ['周线HJ10 40~60 且 周线连涨1周', (s) => inRange(s.wHj10, 40, 60) && s.wUpWeeks === 1],
    ['周线MACD下降减速', (s) => s.wMacdState === '下降减速'],
    ['周线站上MA20≥11周', (s) => s.wAboveMa20Weeks >= 11],
    ['周线连涨1周', (s) => s.wUpWeeks === 1],
    ['量比20 1.5~2', (s) => inRange(s.volRatio20, 1.5, 2)],
    ['量比20 2~3', (s) => inRange(s.volRatio20, 2, 3)],
    ['量比20 1.5~3', (s) => inRange(s.volRatio20, 1.5, 3)],
    ['连续放量2天', (s) => s.volExpandDays === 2],
    ['成交量连续递增≥3天', (s) => s.volUpDays >= 3],
    ['距60日低点 8~30%', (s) => inRange(s.distLow60, 8, 30)],
    ['距60日低点 8~30% 且 距开盘≥5%', (s) => inRange(s.distLow60, 8, 30) && s.signalFromOpen >= 5],
    ['T日收盘在区间≥70%', (s) => s.closePos >= 70],
    ['跌幅≥7% 且 上证≥1%', (s) => Math.abs(s.dropPct) >= 7 && s.mktChange >= 1],
    ['距开盘≥5% 且 上证≥1%', (s) => s.signalFromOpen >= 5 && s.mktChange >= 1],
    ['距开盘≥5% 且 跌幅≥7%', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7],
    ['距开盘≥5% 且 量比20 1.5~3', (s) => s.signalFromOpen >= 5 && inRange(s.volRatio20, 1.5, 3)],
    ['距开盘≥5% 且 周线HJ10 40~60', (s) => s.signalFromOpen >= 5 && inRange(s.wHj10, 40, 60)],
    ['距开盘≥5% 且 周线连涨1周', (s) => s.signalFromOpen >= 5 && s.wUpWeeks === 1],
    ['跌幅≥7% 且 周线连涨1周', (s) => Math.abs(s.dropPct) >= 7 && s.wUpWeeks === 1],
    ['跌幅≥7% 且 量比20 1.5~3', (s) => Math.abs(s.dropPct) >= 7 && inRange(s.volRatio20, 1.5, 3)],
    ['周线连涨1周 且 上证≥1%', (s) => s.wUpWeeks === 1 && s.mktChange >= 1],
    ['周线连涨1周 且 量比20 1.5~3', (s) => s.wUpWeeks === 1 && inRange(s.volRatio20, 1.5, 3)],
    ['周线HJ10 40~60 且 量比20 1.5~3', (s) => inRange(s.wHj10, 40, 60) && inRange(s.volRatio20, 1.5, 3)],
    ['距开盘≥5% + 上证≥1% + 跌幅≥7%', (s) => s.signalFromOpen >= 5 && s.mktChange >= 1 && Math.abs(s.dropPct) >= 7],
    ['距开盘≥5% + 周线连涨1周 + 量比20 1.5~3', (s) => s.signalFromOpen >= 5 && s.wUpWeeks === 1 && inRange(s.volRatio20, 1.5, 3)],
    ['周线连涨1周 + 量比20 1.5~3 + 上证≥1%', (s) => s.wUpWeeks === 1 && inRange(s.volRatio20, 1.5, 3) && s.mktChange >= 1],
    ['距开盘≥5% + 周线HJ10 40~60 + 量比20 1.5~3', (s) => s.signalFromOpen >= 5 && inRange(s.wHj10, 40, 60) && inRange(s.volRatio20, 1.5, 3)],
    // 去掉涨停（涨停封板通常买不到）后的「距开盘」强弱
    ['距开盘≥5% 且 非涨停', (s) => s.signalFromOpen >= 5 && !s.tLimitUp],
    ['距开盘≥5% 且 当日非涨停', (s) => s.signalFromOpen >= 5 && !s.tLimitUp],
    ['距开盘≥5% 且 跌幅≥7% 且 非涨停', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && !s.tLimitUp],
    ['距开盘≥5% 且 上证≥1% 且 非涨停', (s) => s.signalFromOpen >= 5 && s.mktChange >= 1 && !s.tLimitUp],
    ['距开盘≥5% 且 周线MACD下降减速', (s) => s.signalFromOpen >= 5 && s.wMacdState === '下降减速'],
    ['距开盘≥5% 且 周线MA10向上', (s) => s.signalFromOpen >= 5 && s.wMa10Rising === true],
    ['距开盘≥5% 且 距60日低点8~30%', (s) => s.signalFromOpen >= 5 && inRange(s.distLow60, 8, 30)],
    ['距开盘≥5% 且 量比20 1.5~3 且 非涨停', (s) => s.signalFromOpen >= 5 && inRange(s.volRatio20, 1.5, 3) && !s.tLimitUp],
    ['距开盘≥5% 且 跌幅≥7% 且 量比20 1.5~3', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && inRange(s.volRatio20, 1.5, 3)],
    ['非涨停 + 跌幅≥10% + 上证≥1%', (s) => !s.tLimitUp && Math.abs(s.dropPct) >= 10 && s.mktChange >= 1],
    ['周线MACD非恶化(剔除上升减速/下降加速)', (s) => s.wMacdState !== '上升减速' && s.wMacdState !== '下降加速'],
    ['距开盘≥5% 且 周线MACD非恶化', (s) => s.signalFromOpen >= 5 && s.wMacdState !== '上升减速' && s.wMacdState !== '下降加速'],
    ['距开盘≥5% + 跌幅≥7% + 周线连涨1周', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.wUpWeeks === 1],
    ['跌幅≥7% + 周线连涨1周 + 上证≥1%', (s) => Math.abs(s.dropPct) >= 7 && s.wUpWeeks === 1 && s.mktChange >= 1],
    ['距开盘≥5% + 跌幅≥7% + 上证≥1% + 非涨停', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.mktChange >= 1 && !s.tLimitUp],
    ['距开盘≥5% + 跌幅≥7% + 周线连涨1周 + 非涨停', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.wUpWeeks === 1 && !s.tLimitUp],
    ['距开盘≥5% + 跌幅≥7% + 周线MACD非恶化', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.wMacdState !== '上升减速' && s.wMacdState !== '下降加速'],
    // 独立性检查：在「T日不强」的信号里，各因子是否仍有效
    ['距开盘<5% (子样本基准)', (s) => s.signalFromOpen < 5],
    ['距开盘<5% 且 周线连涨1周', (s) => s.signalFromOpen < 5 && s.wUpWeeks === 1],
    ['距开盘<5% 且 跌幅≥7%', (s) => s.signalFromOpen < 5 && Math.abs(s.dropPct) >= 7],
    ['距开盘<5% 且 上证≥1%', (s) => s.signalFromOpen < 5 && s.mktChange >= 1],
    ['距开盘<5% 且 周线MACD非恶化', (s) => s.signalFromOpen < 5 && s.wMacdState !== '上升减速' && s.wMacdState !== '下降加速'],
    ['距开盘<5% 且 距60日低点8~30%', (s) => s.signalFromOpen < 5 && inRange(s.distLow60, 8, 30)],
    ['距开盘<5% 且 量比20 1.5~3', (s) => s.signalFromOpen < 5 && inRange(s.volRatio20, 1.5, 3)],
    ['距开盘<5% 且 周线MA10向上', (s) => s.signalFromOpen < 5 && s.wMa10Rising === true],
    ['距开盘<5% 且 周线HJ10 40~60', (s) => s.signalFromOpen < 5 && inRange(s.wHj10, 40, 60)],
    ['距开盘<5% 且 连续放量2天', (s) => s.signalFromOpen < 5 && s.volExpandDays === 2],
    ['距开盘<5% 且 量连续递增≥3天', (s) => s.signalFromOpen < 5 && s.volUpDays >= 3],
    ['距开盘<5% 且 20日ATR≥6%', (s) => s.signalFromOpen < 5 && s.atrPct >= 6],
    ['距开盘<5% 且 T日振幅≥8%', (s) => s.signalFromOpen < 5 && s.tAmp >= 8],
    ['距开盘<5% 且 T日低开<-2%', (s) => s.signalFromOpen < 5 && s.tOpenGap < -2],
    ['距开盘<5% 且 跌幅≥10%', (s) => s.signalFromOpen < 5 && Math.abs(s.dropPct) >= 10],
    ['距开盘<5% 且 周线MACD下降减速', (s) => s.signalFromOpen < 5 && s.wMacdState === '下降减速'],
    // ── 用户补充条件 1：今低>昨低、今高>昨高、今收>昨开、量>昨（倍）──
    ['今低>昨低', (s) => s.lowGtPrevLow === true],
    ['今高>昨高', (s) => s.highGtPrevHigh === true],
    ['今收>昨开', (s) => s.closeGtPrevOpen === true],
    ['量>昨量(>1倍)', (s) => s.volVsPrev > 1],
    ['量>昨量(>1.5倍)', (s) => s.volVsPrev > 1.5],
    ['量>昨量(>2倍)', (s) => s.volVsPrev > 2],
    ['成交额>昨日(>1倍)', (s) => s.amtVsPrev > 1],
    ['三价格条件(低/高/收)', (s) => s.pattern3 === true],
    ['四条件(量>昨)', (s) => s.pattern4_1 === true],
    ['四条件(量>1.5×昨)', (s) => s.pattern4_15 === true],
    ['四条件(量>2×昨)', (s) => s.pattern4_2 === true],
    ['四条件(量>昨) 且 距开盘≥5%', (s) => s.pattern4_1 === true && s.signalFromOpen >= 5],
    ['四条件(量>昨) 且 跌幅≥7%', (s) => s.pattern4_1 === true && Math.abs(s.dropPct) >= 7],
    ['四条件(量>昨) 且 上证≥1%', (s) => s.pattern4_1 === true && s.mktChange >= 1],
    ['四条件(量>昨) 且 跌幅≥10%', (s) => s.pattern4_1 === true && Math.abs(s.dropPct) >= 10],
    ['四条件(量>1.5×昨) 且 跌幅≥7%', (s) => s.pattern4_15 === true && Math.abs(s.dropPct) >= 7],
    ['四条件(量>昨) + 距开盘≥5% + 跌幅≥7%', (s) => s.pattern4_1 === true && s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7],
    ['四条件(量>昨) + 距开盘≥5% + 上证≥1%', (s) => s.pattern4_1 === true && s.signalFromOpen >= 5 && s.mktChange >= 1],
    // ── 用户补充条件 2：60/120/250 日均线支撑 ──
    ['站上MA60', (s) => s.aboveMa60 === true],
    ['站上MA120', (s) => s.aboveMa120 === true],
    ['站上MA250', (s) => s.aboveMa250 === true],
    ['站上MA60/120/250全部', (s) => s.aboveMa60 === true && s.aboveMa120 === true && s.aboveMa250 === true],
    ['回踩MA60后收回', (s) => s.touchMa60 === true],
    ['回踩MA120后收回', (s) => s.touchMa120 === true],
    ['回踩MA250后收回', (s) => s.touchMa250 === true],
    ['距MA60 0~5%(线上)', (s) => inRange(s.distMa60, 0, 5)],
    ['距MA120 0~5%(线上)', (s) => inRange(s.distMa120, 0, 5)],
    ['距MA250 0~5%(线上)', (s) => inRange(s.distMa250, 0, 5)],
    ['距最近均线 ±2%', (s) => inRange(s.distNearestMa, -2, 2)],
    ['跌幅≥7% 且 站上MA60', (s) => Math.abs(s.dropPct) >= 7 && s.aboveMa60 === true],
    ['跌幅≥7% 且 站上MA120', (s) => Math.abs(s.dropPct) >= 7 && s.aboveMa120 === true],
    ['跌幅≥7% 且 站上MA250', (s) => Math.abs(s.dropPct) >= 7 && s.aboveMa250 === true],
    ['距开盘≥5% 且 站上MA60', (s) => s.signalFromOpen >= 5 && s.aboveMa60 === true],
    ['距开盘≥5% 且 站上MA120', (s) => s.signalFromOpen >= 5 && s.aboveMa120 === true],
    ['距开盘≥5% 且 站上MA250', (s) => s.signalFromOpen >= 5 && s.aboveMa250 === true],
    ['四条件(量>昨) 且 站上MA60', (s) => s.pattern4_1 === true && s.aboveMa60 === true],
    ['四条件(量>昨) 且 站上MA120', (s) => s.pattern4_1 === true && s.aboveMa120 === true],
    ['四条件(量>昨) 且 站上MA250', (s) => s.pattern4_1 === true && s.aboveMa250 === true],
    ['距开盘≥5% + 跌幅≥7% + 上证≥1% + 非涨停 + 四条件(量>昨)', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.mktChange >= 1 && !s.tLimitUp && s.pattern4_1 === true],
    ['距开盘≥5% + 跌幅≥7% + 上证≥1% + 非涨停 + 四条件(量>1.5×昨)', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.mktChange >= 1 && !s.tLimitUp && s.pattern4_15 === true],
    ['距开盘≥5% + 跌幅≥7% + 上证≥1% + 非涨停 + 站上MA60', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.mktChange >= 1 && !s.tLimitUp && s.aboveMa60 === true],
    ['距开盘≥5% + 跌幅≥7% + 上证≥1% + 非涨停 + 站上MA120', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.mktChange >= 1 && !s.tLimitUp && s.aboveMa120 === true],
    ['距开盘≥5% + 跌幅≥7% + 上证≥1% + 非涨停 + 站上MA250', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.mktChange >= 1 && !s.tLimitUp && s.aboveMa250 === true],
    // ── 用户补充条件的组合 ──
    ['量<昨量', (s) => s.volVsPrev < 1],
    ['三价格条件 + 距开盘≥5%', (s) => s.pattern3 === true && s.signalFromOpen >= 5],
    ['三价格条件 + 跌幅≥7%', (s) => s.pattern3 === true && Math.abs(s.dropPct) >= 7],
    ['三价格条件 + 距开盘≥5% + 跌幅≥7%', (s) => s.pattern3 === true && s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7],
    ['三价格条件 + 距开盘≥5% + 上证≥1%', (s) => s.pattern3 === true && s.signalFromOpen >= 5 && s.mktChange >= 1],
    ['三价格条件 + 站上MA120', (s) => s.pattern3 === true && s.aboveMa120 === true],
    ['三价格条件 + 站上MA250', (s) => s.pattern3 === true && s.aboveMa250 === true],
    ['三价格条件 + 量<昨量', (s) => s.pattern3 === true && s.volVsPrev < 1],
    ['三价格条件 + 量>1.5×昨', (s) => s.pattern3 === true && s.volVsPrev > 1.5],
    ['距开盘≥5% + 跌幅≥7% + 上证≥1% + 非涨停 + 三价格条件', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.mktChange >= 1 && !s.tLimitUp && s.pattern3 === true],
    ['距开盘≥5% + 跌幅≥7% + 上证≥1% + 非涨停 + 量<昨量', (s) => s.signalFromOpen >= 5 && Math.abs(s.dropPct) >= 7 && s.mktChange >= 1 && !s.tLimitUp && s.volVsPrev < 1],
  ];
  const comboRows = [];
  console.log('\n══════════════════════════════════ 组合条件验证 ══════════════════════════════════');
  for (const [label, fn] of comboDefs) {
    const arr = valid.filter(fn);
    if (arr.length < opt.minN) continue;
    const winHigh = (arr.filter((s) => s.t1HighRet > 0).length / arr.length) * 100;
    const winOpen = (arr.filter((s) => s.t1OpenRet > 0).length / arr.length) * 100;
    const hit3 = (arr.filter((s) => s.t1HighRet >= 3).length / arr.length) * 100;
    const hit5 = (arr.filter((s) => s.t1HighRet >= 5).length / arr.length) * 100;
    const meanHigh = mean(arr.map((s) => s.t1HighRet));
    const meanOpen = mean(arr.map((s) => s.t1OpenRet));
    const yr = {};
    for (const y of [2024, 2025, 2026]) {
      const a = arr.filter((s) => s.year === y);
      yr[y] = a.length ? (a.filter((s) => s.t1HighRet > 0).length / a.length) * 100 : NaN;
    }
    const row = {
      label, n: arr.length, winHigh, winOpen, hit3, hit5, meanHigh, meanOpen,
      liftHigh: winHigh - base.winHigh, liftOpen: winOpen - base.winOpen, liftHit5: hit5 - base.hit5,
      y24: yr[2024], y25: yr[2025], y26: yr[2026],
    };
    comboRows.push(row);
    console.log(`  ${label.padEnd(34)} n=${String(arr.length).padStart(4)}  胜率(最高) ${winHigh.toFixed(1)}% (${row.liftHigh >= 0 ? '+' : ''}${row.liftHigh.toFixed(1)})  开盘胜率 ${winOpen.toFixed(1)}%  ≥5% ${hit5.toFixed(1)}%  最高均值 ${meanHigh.toFixed(2)}%  年 ${Number.isFinite(yr[2024]) ? yr[2024].toFixed(0) : '-'}/${Number.isFinite(yr[2025]) ? yr[2025].toFixed(0) : '-'}/${Number.isFinite(yr[2026]) ? yr[2026].toFixed(0) : '-'}`);
  }

  // ---- 输出 xlsx ----
  const outFile = opt.out ? path.resolve(opt.out) : input.replace(/\.csv$/i, '_因子观察.xlsx');
  const sheets = [];

  sheets.push({
    title: '基线',
    header: ['指标', '值'],
    rows: [
      ['样本数', base.n],
      ['T+1最高胜率%', Number(base.winHigh.toFixed(2))],
      ['T+1开盘胜率%', Number(base.winOpen.toFixed(2))],
      ['T+1最高≥3%占比%', Number(base.hit3.toFixed(2))],
      ['T+1最高≥5%占比%', Number(base.hit5.toFixed(2))],
      ['T+1最高收益均值%', Number(base.meanHigh.toFixed(2))],
      ['T+1最高收益中位%', Number(base.medianHigh.toFixed(2))],
      ['T+1开盘卖均值%', Number(base.meanOpen.toFixed(2))],
      ['T+5开盘胜率%', Number(base.winOpenT5.toFixed(2))],
    ],
    meta: { numeric: [false, true] },
  });

  const detailHeader = ['因子', '分档', '样本', '胜率(最高)%', '胜率提升pp', '开盘胜率%', '开盘胜率提升pp', '开盘卖均值%',
    '≥3%占比%', '≥5%占比%', '≥5%提升pp', '最高收益均值%', '最高收益中位%', '2024胜率%', '2025胜率%', '2026胜率%', 'T+5开盘胜率%'];
  const detailRows = factorRows.map((r) => [
    r.factor, r.label, r.n,
    Number(r.winHigh.toFixed(1)), Number(r.liftHigh.toFixed(1)),
    Number(r.winOpen.toFixed(1)), Number(r.liftOpen.toFixed(1)), Number(r.meanOpen.toFixed(2)),
    Number(r.hit3.toFixed(1)), Number(r.hit5.toFixed(1)), Number(r.liftHit5.toFixed(1)),
    Number(r.meanHigh.toFixed(2)), Number(r.medianHigh.toFixed(2)),
    Number.isFinite(r.y24) ? Number(r.y24.toFixed(1)) : '',
    Number.isFinite(r.y25) ? Number(r.y25.toFixed(1)) : '',
    Number.isFinite(r.y26) ? Number(r.y26.toFixed(1)) : '',
    Number.isFinite(r.winOpenT5) ? Number(r.winOpenT5.toFixed(1)) : '',
  ]);
  sheets.push({
    title: '因子明细',
    header: detailHeader,
    rows: detailRows,
    meta: { numeric: [false, false, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true] },
    freeze: true,
    autoFilter: true,
  });

  const rankHeader = ['排名', '因子', '分档', '样本', '胜率(最高)%', '提升pp', '开盘胜率%', '≥5%占比%', '2024%', '2025%', '2026%'];
  const rankRows = (list) => list.map((r, i) => [
    i + 1, r.factor, r.label, r.n, Number(r.winHigh.toFixed(1)), Number(r.liftHigh.toFixed(1)),
    Number(r.winOpen.toFixed(1)), Number(r.hit5.toFixed(1)),
    Number.isFinite(r.y24) ? Number(r.y24.toFixed(1)) : '',
    Number.isFinite(r.y25) ? Number(r.y25.toFixed(1)) : '',
    Number.isFinite(r.y26) ? Number(r.y26.toFixed(1)) : '',
  ]);
  sheets.push({
    title: '排行-胜率最高',
    header: rankHeader,
    rows: rankRows(bestAll.slice(0, 40)),
    meta: { numeric: [true, false, false, true, true, true, true, true, true, true, true] },
    freeze: true,
    autoFilter: true,
  });
  sheets.push({
    title: '排行-开盘胜率',
    header: rankHeader,
    rows: (() => {
      const list = bestOpen.slice(0, 40);
      return list.map((r, i) => [
        i + 1, r.factor, r.label, r.n, Number(r.winOpen.toFixed(1)), Number(r.liftOpen.toFixed(1)),
        Number(r.winHigh.toFixed(1)), Number(r.hit5.toFixed(1)),
        Number.isFinite(r.y24) ? Number(r.y24.toFixed(1)) : '',
        Number.isFinite(r.y25) ? Number(r.y25.toFixed(1)) : '',
        Number.isFinite(r.y26) ? Number(r.y26.toFixed(1)) : '',
      ]);
    })(),
    meta: { numeric: [true, false, false, true, true, true, true, true, true, true, true] },
    freeze: true,
    autoFilter: true,
  });
  sheets.push({
    title: '排行-≥5%',
    header: rankHeader,
    rows: (() => {
      const list = best5.slice(0, 40);
      return list.map((r, i) => [
        i + 1, r.factor, r.label, r.n, Number(r.hit5.toFixed(1)), Number(r.liftHit5.toFixed(1)),
        Number(r.winHigh.toFixed(1)), Number(r.winOpen.toFixed(1)),
        Number.isFinite(r.y24) ? Number(r.y24.toFixed(1)) : '',
        Number.isFinite(r.y25) ? Number(r.y25.toFixed(1)) : '',
        Number.isFinite(r.y26) ? Number(r.y26.toFixed(1)) : '',
      ]);
    })(),
    meta: { numeric: [true, false, false, true, true, true, true, true, true, true, true] },
    freeze: true,
    autoFilter: true,
  });

  // 最佳分档一览（每因子一行）
  const bestHeader = ['因子', '最佳分档(胜率最高)', '样本', '胜率(最高)%', '提升pp', '2024%', '2025%', '2026%',
    '最佳分档(开盘胜率)', '开盘胜率%', '开盘提升pp'];
  const bestRows = factorMeta.filter((m) => m.bestHigh).map((m) => [
    m.name, m.bestHigh.label, m.bestHigh.n, Number(m.bestHigh.winHigh.toFixed(1)), Number(m.bestHigh.liftHigh.toFixed(1)),
    Number.isFinite(m.bestHigh.y24) ? Number(m.bestHigh.y24.toFixed(1)) : '',
    Number.isFinite(m.bestHigh.y25) ? Number(m.bestHigh.y25.toFixed(1)) : '',
    Number.isFinite(m.bestHigh.y26) ? Number(m.bestHigh.y26.toFixed(1)) : '',
    m.bestOpen ? m.bestOpen.label : '', m.bestOpen ? Number(m.bestOpen.winOpen.toFixed(1)) : '',
    m.bestOpen ? Number(m.bestOpen.liftOpen.toFixed(1)) : '',
  ]);
  sheets.push({
    title: '每因子最佳分档',
    header: bestHeader,
    rows: bestRows,
    meta: { numeric: [false, false, true, true, true, true, true, true, false, true, true] },
    freeze: true,
    autoFilter: true,
  });

  if (comboRows.length) {
    const comboHeader = ['组合条件', '样本', '胜率(最高)%', '提升pp', '开盘胜率%', '开盘提升pp', '≥3%占比%', '≥5%占比%', '最高均值%', '开盘均值%', '2024%', '2025%', '2026%'];
    sheets.push({
      title: '组合条件',
      header: comboHeader,
      rows: comboRows.map((r) => [
        r.label, r.n, Number(r.winHigh.toFixed(1)), Number(r.liftHigh.toFixed(1)),
        Number(r.winOpen.toFixed(1)), Number(r.liftOpen.toFixed(1)),
        Number(r.hit3.toFixed(1)), Number(r.hit5.toFixed(1)), Number(r.meanHigh.toFixed(2)), Number(r.meanOpen.toFixed(2)),
        Number.isFinite(r.y24) ? Number(r.y24.toFixed(1)) : '',
        Number.isFinite(r.y25) ? Number(r.y25.toFixed(1)) : '',
        Number.isFinite(r.y26) ? Number(r.y26.toFixed(1)) : '',
      ]),
      meta: { numeric: [false, true, true, true, true, true, true, true, true, true, true, true, true] },
      freeze: true,
      autoFilter: true,
    });
  }

  fs.writeFileSync(outFile, buildXlsx({ sheets }));
  console.log(`\n结果已保存：${outFile}`);
}

main();
