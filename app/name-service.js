/**
 * 名称服务 —— 从通达信本地缓存或行情主站获取「代码 → 名称」，带文件缓存。
 *
 * 优先级：
 *   1) 本地缓存文件（当日有效，避免每次扫描都联网）；
 *   2) 行情主站 0x0450 证券列表（沪深北，含昨收）；
 *   3) 通达信本地 `T0002\hq_cache\` 下的 list 文件（离线兜底）。
 *
 * @module dsh-tdx/app/name-service
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * 把行情主站证券列表转成「symbol → 名称」映射。
 * @param {{market: string, code: string, name: string}[]} items market 用 `sh|sz|bj`
 * @returns {Map<string, string>}
 */
export function toNameMap(items) {
  const map = new Map();
  for (const item of items) {
    if (item.name) map.set(`${item.market}${item.code}`, item.name);
  }
  return map;
}

/**
 * 载入名称表，必要时联网刷新。
 *
 * @param {{
 *   cacheFile: string,
 *   tdxHome?: string,
 *   fetchFromServer: () => Promise<{market: string, code: string, name: string}[]>,
 *   log?: (line: string) => void,
 *   refresh?: boolean,
 *   now?: Date,
 * }} options
 * @returns {Promise<Map<string, string>>}
 */
export async function loadNameMap(options) {
  const log = options.log ?? (() => {});
  const today = (options.now ?? new Date()).toISOString().slice(0, 10);

  if (!options.refresh && existsSync(options.cacheFile)) {
    try {
      const raw = JSON.parse(readFileSync(options.cacheFile, 'utf8'));
      if (raw.date === today && Array.isArray(raw.entries) && raw.entries.length > 0) {
        const cached = new Map(raw.entries);
        // 缓存里若缺北交所，用本地 tnf 补齐（历史上主站 bj 列表常超时）
        const hasBj = [...cached.keys()].some((key) => key.startsWith('bj'));
        if (!hasBj && options.tdxHome) {
          const local = loadNameMapFromLocal(options.tdxHome, log);
          let added = 0;
          for (const [key, name] of local) {
            if (!cached.has(key)) { cached.set(key, name); added += 1; }
          }
          if (added > 0) {
            log(`  名称表：命中当日缓存（${raw.entries.length} 条）+ 本地补齐 ${added} 条`);
            try {
              writeFileSync(
                options.cacheFile,
                JSON.stringify({ date: today, entries: [...cached.entries()] }),
                'utf8',
              );
            } catch { /* 忽略 */ }
            return cached;
          }
        }
        log(`  名称表：命中当日缓存（${raw.entries.length} 条）`);
        return cached;
      }
    } catch {
      // 缓存损坏则忽略
    }
  }

  try {
    const items = await options.fetchFromServer();
    const map = toNameMap(items);
    if (map.size > 0) {
      // 主站可能缺某个市场（实测北交所列表常超时），用本地 tnf 补齐
      let localFilled = 0;
      if (options.tdxHome) {
        const local = loadNameMapFromLocal(options.tdxHome, () => {});
        for (const [key, name] of local) {
          if (!map.has(key)) { map.set(key, name); localFilled += 1; }
        }
      }
      try {
        mkdirSync(dirname(options.cacheFile), { recursive: true });
        writeFileSync(
          options.cacheFile,
          JSON.stringify({ date: today, entries: [...map.entries()] }),
          'utf8',
        );
      } catch {
        // 缓存写失败不影响主流程
      }
      log(`  名称表：从行情主站刷新 ${map.size - localFilled} 条`
        + `${localFilled > 0 ? `，本地补齐 ${localFilled} 条` : ''}`);
      return map;
    }
  } catch (error) {
    log(`  名称表：主站刷新失败（${error.message}），尝试本地缓存`);
  }

  // 离线兜底：本地 hq_cache 里的证券列表
  if (options.tdxHome) {
    const fallback = loadNameMapFromLocal(options.tdxHome, log);
    if (fallback.size > 0) return fallback;
  }
  return new Map();
}

/**
 * 本地兜底：解析 `T0002\hq_cache\*.tnf` 证券列表。
 *
 * 两种格式（实测）：
 *   shs.tnf / szs.tnf —— 旧格式，代码与名称均为明文，记录 360 字节
 *   bjs.tnf          —— 同上格式（2026-11 实测），共 395 条（含北交所股票与指数）
 *
 * .tnf 布局：
 *   0 ~ 32    文件头（服务器 IP 字符串 + 填充）
 *   32 ~ 50   额外头 18 字节
 *   50 开始   记录数组，每条 360 字节
 *   记录内 +0   = 代码（6 字节 ASCII 明文）
 *   记录内 +31  = 名称（16 字节 GBK 编码）
 *
 * 例：bjs.tnf 中 920699 → "海达尔"，899050 → "北证50"
 *
 * @param {string} tdxHome
 * @param {(line: string) => void} log
 */
export function loadNameMapFromLocal(tdxHome, log = () => {}) {
  const map = new Map();
  const cacheDir = join(tdxHome, 'T0002', 'hq_cache');
  const files = [
    ['shs.tnf', 'sh'],
    ['szs.tnf', 'sz'],
    ['bjs.tnf', 'bj'],
  ];
  const FIRST_RECORD = 50;
  const RECORD = 360;
  const NAME_OFF = 31;
  const NAME_LEN = 16;
  const gbk = new TextDecoder('gbk');

  for (const [fileName, market] of files) {
    const file = join(cacheDir, fileName);
    if (!existsSync(file)) continue;
    try {
      const buffer = readFileSync(file);
      const total = Math.floor((buffer.length - FIRST_RECORD) / RECORD);
      let count = 0;
      for (let i = 0; i < total; i += 1) {
        const base = FIRST_RECORD + i * RECORD;
        const code = buffer.toString('latin1', base, base + 6).replace(/\0+$/, '');
        if (!/^\d{6}$/.test(code)) continue;
        const name = gbk
          .decode(buffer.subarray(base + NAME_OFF, base + NAME_OFF + NAME_LEN))
          .replace(/\0+/g, '')
          .trim();
        if (!name) continue;
        map.set(`${market}${code}`, name);
        count += 1;
      }
      log(`  名称表：本地 ${fileName} 解析 ${count} 条`);
    } catch (error) {
      log(`  名称表：本地 ${fileName} 解析失败（${error.message}）`);
    }
  }
  return map;
}
