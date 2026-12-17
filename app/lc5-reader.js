/**
 * 通达信 15 分钟 K 线读取（.lc5 → 15 分钟聚合）。
 *
 * `.lc5` 是 5 分钟线，每条记录 32 字节：
 *   uint16 压缩日期  (年-2004)*2048 + 月*100 + 日
 *   uint16 当日分钟数
 *   float32 open / high / low / close / amount
 *   uint32 volume
 *   uint32 reserved
 *
 * 15 分钟 K 线 = 每 3 根 5 分钟线合并：开=首根开、高=三根最高、低=三根最低、收=末根收、量额求和。
 *
 * @module dsh-tdx/app/lc5-reader
 */

import { closeSync, openSync, readSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { dayPriceDivisorOfFile } from './security-type.js';

/** 每条记录字节数（5 分钟线）。 */
const RECORD_BYTES = 32;

/** 每条记录字节数（日线）。 */
const RECORD_BYTES_DAY = 32;

/**
 * 解码一条 .lc5 记录。
 * @param {Buffer} buffer
 * @param {number} offset
 */
export function decodeRecord(buffer, offset) {
  const zip = buffer.readUInt16LE(offset);
  const minutes = buffer.readUInt16LE(offset + 2);
  return {
    year: (zip >> 11) + 2004,
    month: Math.trunc((zip % 2048) / 100),
    day: (zip % 2048) % 100,
    hour: Math.trunc(minutes / 60),
    minute: minutes % 60,
    open: buffer.readFloatLE(offset + 4),
    high: buffer.readFloatLE(offset + 8),
    low: buffer.readFloatLE(offset + 12),
    close: buffer.readFloatLE(offset + 16),
    amount: buffer.readFloatLE(offset + 20),
    volume: buffer.readUInt32LE(offset + 24),
  };
}

/**
 * 读取单个 .lc5 文件为 5 分钟 K 线数组。
 *
 * @param {string} file
 * @param {number} [tailRecords] 只读最后 N 条原始记录（0/省略 = 全部）
 *   ⚠️ 注意：这是相对**文件末尾**（最新日期）计算的。
 *   扫描历史区间请用 readLc5Range()，它按扫描结束日期锚定。
 * @returns {object[]}
 */
export function readLc5(file, tailRecords = 0) {
  const size = statSync(file).size;
  const total = Math.floor(size / RECORD_BYTES);
  if (total === 0) return [];

  // 只读尾部：跳过前面的记录，直接从 startRecord 开始读
  const skip = tailRecords > 0 && tailRecords < total ? total - tailRecords : 0;
  const count = total - skip;
  return readRecordsRange(file, skip, count);
}

/**
 * 在文件中二分查找「最后一条日期 ≤ 目标日期的记录」下标。
 *
 * @param {number} fd
 * @param {number} total
 * @param {number} targetDate YYYYMMDD
 * @returns {number} 找不到返回 -1
 */
function findLastIndexUpTo(fd, total, targetDate) {
  const buf = Buffer.alloc(2);
  let lo = 0;
  let hi = total - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    readSync(fd, buf, 0, 2, mid * RECORD_BYTES);
    const zip = buf.readUInt16LE(0);
    const year = (zip >> 11) + 2004;
    const month = Math.trunc((zip % 2048) / 100);
    const day = (zip % 2048) % 100;
    const date = year * 10000 + month * 100 + day;
    if (date <= targetDate) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * 在文件中二分查找「第一条日期 ≥ 目标日期的记录」下标。
 *
 * @param {number} fd
 * @param {number} total
 * @param {number} targetDate YYYYMMDD
 * @returns {number} 找不到返回 total
 */
function findFirstIndexFrom(fd, total, targetDate) {
  const buf = Buffer.alloc(2);
  let lo = 0;
  let hi = total - 1;
  let ans = total;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    readSync(fd, buf, 0, 2, mid * RECORD_BYTES);
    const zip = buf.readUInt16LE(0);
    const year = (zip >> 11) + 2004;
    const month = Math.trunc((zip % 2048) / 100);
    const day = (zip % 2048) % 100;
    const date = year * 10000 + month * 100 + day;
    if (date >= targetDate) {
      ans = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return ans;
}

/** 读取指定下标的记录区间并解码。 */
function readRecordsRange(file, startIndex, count) {
  if (count <= 0) return [];
  const buffer = Buffer.alloc(count * RECORD_BYTES);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, buffer, 0, count * RECORD_BYTES, startIndex * RECORD_BYTES);
  } finally {
    closeSync(fd);
  }
  const bars = new Array(count);
  for (let index = 0; index < count; index += 1) {
    bars[index] = decodeRecord(buffer, index * RECORD_BYTES);
  }
  return bars;
}

/**
 * 按扫描区间读取 .lc5，只取「起始日期前的暖机数据 + 扫描区间」。
 *
 * ============================================================
 * 为什么不能用「文件末尾往前 N 根」
 * ============================================================
 * 扫 2026-05-05 ~ 2026-05-31 时，若按文件末尾（2026-12-02）往前读 2400 根，
 * 得到的是 2026-10 ~ 2026-12 的数据，**完全不含 5 月**，扫描结果必然是 0 条。
 *
 * 正确的锚点是「扫描区间的结束日期」：
 *   读到 endDate 为止，再往前多读 warmup 根作为指标暖机。
 *
 * ============================================================
 * 参数语义
 * ============================================================
 * warmupRecords = 在 startDate **之前**额外多读多少根（用于指标暖机）。
 *   不是「总读取根数」。实际读取根数 = 区间内的根数 + warmupRecords。
 *
 * forwardRecords = 在 endDate **之后**额外多读多少根。
 *   为什么需要：回测要算 T+1/T+2 收益，必须能看到信号日之后的 K 线。
 *   只读到 endDate 的话，区间末尾几天的 T+1/T+2 全是空的。
 *   2 个交易日 = 96 根，取 300 根（≈6 天）留足余量。
 *
 * @param {string} file
 * @param {string|number} startDate YYYYMMDD
 * @param {string|number} endDate YYYYMMDD
 * @param {number} warmupRecords 起始日期前额外读取的根数（0 = 不裁剪，读全部）
 * @param {number} [forwardRecords] 结束日期后额外读取的根数（默认 300）
 * @returns {object[]}
 */
export function readLc5Range(file, startDate, endDate, warmupRecords = 0, forwardRecords = 300) {
  // warmup=0 表示不启用裁剪，沿用全量读取
  if (!warmupRecords || warmupRecords <= 0 || !startDate || !endDate) {
    return readLc5(file, 0);
  }

  const size = statSync(file).size;
  const total = Math.floor(size / RECORD_BYTES);
  if (total === 0) return [];

  const startNum = Number(String(startDate).replace(/[^\d]/g, ''));
  const endNum = Number(String(endDate).replace(/[^\d]/g, ''));

  const fd = openSync(file, 'r');
  let from;
  let to;
  try {
    // 结束位置：最后一条日期 ≤ endDate 的记录，再向后多读 forwardRecords 根
    const lastIdx = findLastIndexUpTo(fd, total, endNum);
    if (lastIdx < 0) return [];   // 文件全部晚于 endDate，无可用数据

    // 起始位置：第一条日期 ≥ startDate 的记录，再往前推 warmup 根
    const firstIdx = findFirstIndexFrom(fd, total, startNum);
    // firstIdx 可能等于 total（startDate 晚于文件末尾）→ 用 lastIdx+1 兜底
    const anchor = Math.min(firstIdx, lastIdx + 1);

    from = Math.max(0, anchor - warmupRecords);
    // 向后延伸，但不超过文件末尾
    to = Math.min(total - 1, lastIdx + Math.max(0, forwardRecords));
  } finally {
    closeSync(fd);
  }

  const count = to - from + 1;
  if (count <= 0) return [];
  return readRecordsRange(file, from, count);
}

/**
 * 各周期在交易日内的标准「结束时刻」（分钟数，从 0:00 起算）。
 * 用于把 5 分钟 K 线归入固定时间槽。
 */
const SLOT_ENDS = {
  1: [575, 580, 585, 590, 595, 600, 605, 610, 615, 620, 625, 630, 635, 640, 645,
    650, 655, 660, 665, 670, 675, 680, 685, 690,
    780, 785, 790, 795, 800, 805, 810, 815, 820, 825, 830, 835, 840, 845, 850,
    855, 860, 865, 870, 875, 880, 885, 890, 895, 900],
  3: [585, 600, 615, 630, 645, 660, 675, 690, 795, 810, 825, 840, 855, 870, 885, 900],
  6: [600, 630, 660, 690, 810, 840, 870, 900],
  12: [630, 690, 840, 900],
  24: [690, 900],
};

/**
 * 把 5 分钟 K 线聚合为任意更高周期。
 *
 * ============================================================
 * 为什么按「时间槽」而不是「每 N 根」
 * ============================================================
 * 老实现是「同一自然日内，每 N 根合成 1 根」。一旦某天缺一根 5 分钟数据
 * （实测很常见：bj920634 的 2026-12-03、12-04 只有 47 根），
 * 缺失点之后的所有分组都会整体前移一根，时间标签与实际内容错位。
 *
 * 后果：本地聚合出的 15 分钟时间戳与主站对不上，
 * hybrid 模式合并时会被当成不同 K 线，序列凭空变长
 * （实测 bj920634：本地 8078 根 → 混合 8091 根，导致信号有无相反）。
 *
 * 改为按固定时间槽归并：某槽只有 2 根就用 2 根合成（O=首、H=max、L=min、C=末），
 * 槽位永远对齐，缺数据既不会错位也不会污染相邻槽。
 *
 * @param {object[]} bars5
 * @param {number} groupSize 合并根数：1=5分钟，3=15分钟，6=30分钟，12=60分钟，24=120分钟
 * @returns {{date: string, time: string, open: number, high: number, low: number, close: number, amount: number, volume: number}[]}
 */
export function mergeBars(bars5, groupSize = 3) {
  const size = Math.max(1, Math.floor(groupSize));
  const slotEnds = SLOT_ENDS[size];
  // 没有预定义槽位就退化为「每 N 根」（仅用于非常规周期）
  if (!slotEnds) return mergeBarsByCount(bars5, size);

  // (日期, 槽位下标) → 该槽内的 5 分钟 K 线
  const slots = new Map();
  for (const bar of bars5) {
    const date = `${bar.year}${String(bar.month).padStart(2, '0')}${String(bar.day).padStart(2, '0')}`;
    const minutes = bar.hour * 60 + bar.minute;
    // 找第一个 >= 该 K 线结束时刻的槽
    let slot = -1;
    for (let i = 0; i < slotEnds.length; i += 1) {
      if (slotEnds[i] >= minutes) { slot = i; break; }
    }
    if (slot < 0) continue;   // 超出交易时段（脏数据）直接丢弃
    const key = `${date}#${slot}`;
    let group = slots.get(key);
    if (!group) { group = []; slots.set(key, group); }
    group.push(bar);
  }

  const out = [];
  for (const [key, group] of slots) {
    const hash = key.indexOf('#');
    const date = key.slice(0, hash);
    const slot = Number(key.slice(hash + 1));
    const first = group[0];
    const last = group[group.length - 1];
    let high = first.high;
    let low = first.low;
    let amount = 0;
    let volume = 0;
    for (const item of group) {
      if (item.high > high) high = item.high;
      if (item.low < low) low = item.low;
      amount += item.amount;
      volume += item.volume;
    }
    const end = slotEnds[slot];
    out.push({
      date,
      time: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`,
      open: first.open,
      high,
      low,
      close: last.close,
      amount,
      volume,
    });
  }
  // 按日期 + 时间排序（Map 插入顺序取决于原始顺序，这里显式排一次）
  return out.sort((a, b) => (a.date === b.date
    ? a.time.localeCompare(b.time)
    : a.date.localeCompare(b.date)));
}

/**
 * 退化路径：按「每 N 根」聚合（用于没有预定义时间槽的周期）。
 *
 * @param {object[]} bars5
 * @param {number} size
 */
function mergeBarsByCount(bars5, size) {
  const byDay = new Map();
  for (const bar of bars5) {
    const key = `${bar.year}${String(bar.month).padStart(2, '0')}${String(bar.day).padStart(2, '0')}`;
    let group = byDay.get(key);
    if (!group) {
      group = [];
      byDay.set(key, group);
    }
    group.push(bar);
  }

  const out = [];
  for (const [date, dayBars] of byDay) {
    for (let index = 0; index + size - 1 < dayBars.length; index += size) {
      const group = dayBars.slice(index, index + size);
      const last = group[group.length - 1];
      let high = group[0].high;
      let low = group[0].low;
      let amount = 0;
      let volume = 0;
      for (const item of group) {
        if (item.high > high) high = item.high;
        if (item.low < low) low = item.low;
        amount += item.amount;
        volume += item.volume;
      }
      out.push({
        date,
        time: `${String(last.hour).padStart(2, '0')}:${String(last.minute).padStart(2, '0')}`,
        open: group[0].open,
        high,
        low,
        close: last.close,
        amount,
        volume,
      });
    }
  }
  return out;
}

/**
 * 把 5 分钟线聚合为 15 分钟线（每 3 根合并）。
 * @param {object[]} bars5
 */
export function mergeTo15Min(bars5) {
  return mergeBars(bars5, 3);
}

/**
 * 按周期读取本地 5 分钟源文件，返回对应级别的 K 线。
 *
 * @param {string} file `.lc5` 文件路径
 * @param {number} groupSize 合并根数（1=5分钟，3=15分钟，6=30分钟）
 * @param {number} [tailRecords] 只读文件末尾 N 条（0/省略 = 全部）
 *   扫历史区间请改用 readLc5AsRange()
 */
export function readLc5As(file, groupSize, tailRecords = 0) {
  return mergeBars(readLc5(file, tailRecords), groupSize);
}

/**
 * 按周期读取，且按扫描区间裁剪（推荐用于扫描历史区间）。
 *
 * @param {string} file
 * @param {number} groupSize
 * @param {string|number} startDate
 * @param {string|number} endDate
 * @param {number} warmupRecords 起始日期前额外读取的 5 分钟根数
 * @param {number} [forwardRecords] 结束日期后额外读取的根数（默认 300，供 T+1/T+2 回测）
 */
export function readLc5AsRange(file, groupSize, startDate, endDate, warmupRecords = 0, forwardRecords = 300) {
  return mergeBars(readLc5Range(file, startDate, endDate, warmupRecords, forwardRecords), groupSize);
}

/**
 * 直接读取并聚合为 15 分钟线。
 * @param {string} file
 */
export function readLc5As15Min(file) {
  return mergeTo15Min(readLc5(file));
}

/* ------------------------------------------------------------ 日线 .day */

/**
 * 读取通达信日线 `.day` 文件。
 *
 * 每条记录 32 字节：
 *   uint32 日期 YYYYMMDD
 *   uint32 开盘价 ×100
 *   uint32 最高价 ×100
 *   uint32 最低价 ×100
 *   uint32 收盘价 ×100
 *   float32 成交额（元）
 *   uint32 成交量
 *   uint32 保留
 *
 * @param {string} file
 * @returns {{date: string, time: string, open: number, high: number, low: number, close: number, amount: number, volume: number}[]}
 */
export function readDayFile(file) {
  const size = statSync(file).size;
  const count = Math.floor(size / RECORD_BYTES_DAY);
  if (count === 0) return [];
  // 分母按品种：ETF 是 1000（报价 3 位小数），股票/指数是 100
  const div = dayPriceDivisorOfFile(file);
  const buffer = Buffer.alloc(count * RECORD_BYTES_DAY);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, buffer, 0, count * RECORD_BYTES_DAY, 0);
  } finally {
    closeSync(fd);
  }
  const bars = new Array(count);
  for (let index = 0; index < count; index += 1) {
    const offset = index * RECORD_BYTES_DAY;
    const dateInt = buffer.readUInt32LE(offset);
    bars[index] = {
      date: String(dateInt),
      time: '15:00',
      open: buffer.readUInt32LE(offset + 4) / div,
      high: buffer.readUInt32LE(offset + 8) / div,
      low: buffer.readUInt32LE(offset + 12) / div,
      close: buffer.readUInt32LE(offset + 16) / div,
      amount: buffer.readFloatLE(offset + 20),
      volume: buffer.readUInt32LE(offset + 24),
    };
  }
  return bars;
}

/** A 股代码判定（按 .lc5 文件名）。 */
export function isAShareFile(market, fileName) {
  const match = /^[a-z]{2}(\d{6})\.lc5$/i.exec(fileName);
  if (!match) return false;
  const code = match[1];
  if (market === 'sh') return /^(600|601|603|605|688|689)/.test(code);
  if (market === 'sz') return /^(000|001|002|003|300|301)/.test(code);
  if (market === 'bj') return /^(43\d|83\d|87\d|92\d)/.test(code);
  return false;
}

/**
 * 枚举某市场所有 A 股 .lc5 文件。
 * @param {string} tdxHome
 * @param {string} market `sh` / `sz` / `bj`
 * @returns {{code: string, market: string, file: string}[]}
 */
/**
 * 枚举某市场所有 .lc5 文件（不区分股票/ETF，交由调用方过滤）。
 * @param {string} tdxHome
 * @param {string} market
 * @returns {{code: string, market: string, file: string}[]}
 */
export function listLc5Files(tdxHome, market) {
  const dir = join(tdxHome, 'vipdoc', market, 'fzline');
  let files;
  try {
    files = readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const fileName of files) {
    if (!fileName.endsWith('.lc5')) continue;
    const match = /^[a-z]{2}(\d{6})\.lc5$/i.exec(fileName);
    if (!match) continue;
    out.push({ market, code: match[1], file: join(dir, fileName) });
  }
  return out;
}
