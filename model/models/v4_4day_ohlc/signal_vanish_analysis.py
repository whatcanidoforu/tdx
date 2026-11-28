# -*- coding: utf-8 -*-
"""信号消失分析 —— 盘中每个时点 vs 收盘

核心问题：
    盘中 14:45 看到 15 分钟 HJ10 底背离信号，
    但等到 15:00 收盘，信号又消失了（股价回落导致 HJ10 下降）。
    能否在信号出现的那一刻，用上方均线分布预判「信号会消失」？

方法：
    1. 读 .lc5，聚合成 15 分钟（每天 16 根：09:45 ~ 15:00）
    2. 对每个交易日，从第 2 根开始，逐根判断「截至此刻」是否有信号
    3. 同时用全天的数据判断「收盘是否有信号」
    4. 对比：盘中有时点信号，但收盘没有 → 信号消失

信号判定（严格复现 hj-pivot-scan.js）：
    threshold=20, minDownBars=1, minGap=3, reboundCap=25,
    minPivots=2, useDif=false, minTotalRise=0, minDropPct=0

用法：
    python signal_vanish_analysis.py --limit 200
    python signal_vanish_analysis.py --limit 2000
"""
from __future__ import annotations

import argparse
import bisect
import struct
import sys
from pathlib import Path

import numpy as np
import pandas as pd

TDX = Path(r"D:\MyTools\new_tdx")
OUT_DIR = Path(__file__).parent / "output_vanish"
OUT_DIR.mkdir(parents=True, exist_ok=True)

RECORD_BYTES = 32

# ---- 信号参数（与你手敲的命令一致）----
PARAMS = dict(threshold=20, minDownBars=1, minGap=3, reboundCap=25,
              minPivots=2, minTotalRise=0.0, minDropPct=0.0)

# 15 分钟 K 线一天的时点（索引 -> 时间标签）
TIME_LABELS = [
    "09:45", "10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30",
    "13:15", "13:30", "13:45", "14:00", "14:15", "14:30", "14:45", "15:00",
]


# ================================================================ 读数据

def decode_zip_date(zip_val: int) -> int | None:
    year = (zip_val >> 11) + 2004
    month = (zip_val % 2048) // 100
    day = (zip_val % 2048) % 100
    if year < 1990 or year > 2100 or not (1 <= month <= 12) or not (1 <= day <= 31):
        return None
    return year * 10000 + month * 100 + day


def read_lc5(path: Path) -> pd.DataFrame:
    try:
        raw = path.read_bytes()
    except OSError:
        return pd.DataFrame()
    n = len(raw) // RECORD_BYTES
    if n == 0:
        return pd.DataFrame()

    dates = np.empty(n, dtype=np.int32)
    minutes = np.empty(n, dtype=np.int32)
    o = np.empty(n, dtype=np.float32)
    h = np.empty(n, dtype=np.float32)
    l = np.empty(n, dtype=np.float32)
    c = np.empty(n, dtype=np.float32)
    vol = np.empty(n, dtype=np.float64)
    valid = 0
    for i in range(n):
        off = i * RECORD_BYTES
        d = decode_zip_date(struct.unpack_from("<H", raw, off)[0])
        if d is None:
            continue
        mins = struct.unpack_from("<H", raw, off + 2)[0]
        oo, hh, ll, cc = struct.unpack_from("<ffff", raw, off + 4)
        v = struct.unpack_from("<I", raw, off + 24)[0]
        if not (oo > 0 and hh > 0 and ll > 0 and cc > 0):
            continue
        dates[valid] = d
        minutes[valid] = mins
        o[valid] = oo
        h[valid] = hh
        l[valid] = ll
        c[valid] = cc
        vol[valid] = v
        valid += 1
    if valid == 0:
        return pd.DataFrame()

    df = pd.DataFrame({"date": dates[:valid], "minute": minutes[:valid],
                       "open": o[:valid], "high": h[:valid],
                       "low": l[:valid], "close": c[:valid], "volume": vol[:valid]})
    df = df.sort_values(["date", "minute"]).reset_index(drop=True)
    df["bar_idx"] = df.groupby("date").cumcount()
    return df


def to_15min(df5: pd.DataFrame) -> pd.DataFrame:
    """5 分钟聚合为 15 分钟（3 根一组）。只保留完整的一天（16 根）。"""
    tmp = df5.copy()
    tmp["bucket"] = tmp["bar_idx"] // 3
    g = tmp.groupby(["date", "bucket"])
    out = pd.DataFrame({
        "date": g["date"].first().values,
        "bucket": g["bucket"].first().values,
        "open": g["open"].first().values,
        "high": g["high"].max().values,
        "low": g["low"].min().values,
        "close": g["close"].last().values,
        "volume": g["volume"].sum().values,
    }).sort_values(["date", "bucket"]).reset_index(drop=True)
    # 只保留每天恰好 16 根的（完整交易日）
    cnt = out.groupby("date").size()
    full_dates = cnt[cnt == 16].index
    out = out[out["date"].isin(full_dates)].reset_index(drop=True)
    out["bar_idx"] = out.groupby("date").cumcount()
    return out


# ================================================================ HJ10

def compute_hj10(bars15: pd.DataFrame) -> np.ndarray:
    """复现 computeHJ 的 hj10。

    HJ_7 = (2C + H + L) / 4
    HJ_8 = LLV(L, 13)
    HJ_9 = HHV(H, 13)
    ratio = (HJ_7 - HJ_8) / (HJ_9 - HJ_8) * 100   （denom=0 时取 50）
    HJ10 = EMA(ratio, 13)
    """
    c = bars15["close"].to_numpy(dtype=np.float64)
    h = bars15["high"].to_numpy(dtype=np.float64)
    l = bars15["low"].to_numpy(dtype=np.float64)
    n = len(c)
    hj7 = (2.0 * c + h + l) / 4.0

    hj8 = np.full(n, np.nan)
    hj9 = np.full(n, np.nan)
    for i in range(12, n):
        hj8[i] = l[i - 12:i + 1].min()
        hj9[i] = h[i - 12:i + 1].max()

    denom = hj9 - hj8
    ratio = np.full(n, np.nan)
    ok = np.isfinite(denom) & (denom != 0)
    ratio[ok] = (hj7[ok] - hj8[ok]) / denom[ok] * 100.0
    ratio[np.isfinite(denom) & (denom == 0)] = 50.0

    # EMA(alpha=2/14)
    alpha = 2.0 / 14.0
    hj10 = np.full(n, np.nan)
    prev = np.nan
    for i in range(n):
        v = ratio[i]
        if not np.isfinite(v):
            continue
        prev = v if not np.isfinite(prev) else prev + alpha * (v - prev)
        hj10[i] = prev
    return hj10


# ================================================================ 信号判定

def find_turn_pairs(hj10: np.ndarray, threshold: float, min_down_bars: int):
    """找出「低点-拐点」对（复现 findTurnPairs）。"""
    pairs = []
    n = len(hj10)
    for i in range(1, n):
        prev = hj10[i - 1]
        cur = hj10[i]
        if not (np.isfinite(prev) and np.isfinite(cur)):
            continue
        if not (cur > prev):            # 拐点：相对前一根抬高
            continue
        if not (prev < threshold):      # 低点必须低于阈值
            continue
        down = 0
        k = i - 1
        while k >= 1:
            a = hj10[k]
            b = hj10[k - 1]
            if not (np.isfinite(a) and np.isfinite(b)):
                break
            if not (a < b):
                break
            down += 1
            k -= 1
        if down < min_down_bars:
            continue
        pairs.append((i - 1, i, down))   # (low_index, turn_index, down_bars)
    return pairs


def has_signal(hj10: np.ndarray, closes: np.ndarray, params: dict) -> bool:
    """判断截至当前序列末尾，是否构成底背离信号。"""
    pairs = find_turn_pairs(hj10, params["threshold"], params["minDownBars"])
    if len(pairs) < params["minPivots"]:
        return False

    # 构建背离链
    chains = []
    current = [pairs[0]]
    for idx in range(1, len(pairs)):
        p = pairs[idx - 1]
        q = pairs[idx]
        p_low, p_turn, _ = p
        q_low, q_turn, _ = q

        peak = -np.inf
        for k in range(p_turn, q_low):
            v = hj10[k]
            if np.isfinite(v) and v > peak:
                peak = v
        no_rebound = not (peak >= params["reboundCap"])
        gap = q_low - p_low
        rise_ok = hj10[q_low] > hj10[p_low]
        price_ok = closes[q_low] < closes[p_low]

        if no_rebound and gap >= params["minGap"] and rise_ok and price_ok:
            current.append(q)
        else:
            if len(current) >= 2:
                chains.append(current)
            current = [q]
    if len(current) >= 2:
        chains.append(current)

    if not chains:
        return False

    # 强度过滤 + 取链
    good = []
    for ch in chains:
        first_low = ch[0][0]
        last_low = ch[-1][0]
        rise = hj10[last_low] - hj10[first_low]
        drop = (closes[first_low] - closes[last_low]) / closes[first_low] * 100.0
        if rise >= params["minTotalRise"] and drop >= params["minDropPct"]:
            good.append(ch)
    return len(good) > 0


# ================================================================ 均线

def add_ma_lookup(bars15: pd.DataFrame, periods=(5, 10, 20, 60)):
    """构造 {date: [(bar_idx, ma5, ma10, ma20, ma60), ...]}。"""
    df = bars15.sort_values(["date", "bar_idx"]).reset_index(drop=True)
    for p in periods:
        df[f"ma{p}"] = df["close"].rolling(p, min_periods=p).mean()
    lookup: dict[int, list[tuple]] = {}
    arrays = {p: df[f"ma{p}"].to_numpy() for p in periods}
    for date_val, grp in df.groupby("date", sort=False):
        rows = []
        for pos in grp.index:
            rows.append((int(df.at[pos, "bar_idx"]), *(arrays[p][pos] for p in periods)))
        rows.sort(key=lambda r: r[0])
        lookup[int(date_val)] = rows
    return lookup


# ================================================================ 主分析

def analyze_stock(bars15: pd.DataFrame, ma15: dict, ma30: dict):
    """对单只股票，返回每个交易日 × 每个时点的信号状态。"""
    if len(bars15) == 0:
        return []

    closes = bars15["close"].to_numpy(dtype=np.float64)
    highs = bars15["high"].to_numpy(dtype=np.float64)
    dates = bars15["date"].to_numpy()
    bar_idx = bars15["bar_idx"].to_numpy()

    hj10 = compute_hj10(bars15)

    # 按日期切分位置
    day_pos: dict[int, list[int]] = {}
    for pos in range(len(dates)):
        day_pos.setdefault(int(dates[pos]), []).append(pos)

    # 每个交易日：先算「收盘信号」（全天数据）
    records = []

    for date_val, positions in day_pos.items():
        if len(positions) != 16:
            continue
        day_close = closes[positions[-1]]
        day_high = highs[positions].max()

        # 收盘信号：用截至当日最后一根的全序列（含历史）
        end_pos = positions[-1]
        close_signal = has_signal(hj10[:end_pos + 1], closes[:end_pos + 1], PARAMS)

        # 逐时点
        for j, pos in enumerate(positions):
            if j < 1:
                continue        # 时点太早，连前一根都没有
            has_sig = has_signal(hj10[:pos + 1], closes[:pos + 1], PARAMS)
            if not has_sig:
                continue        # 只记录「有时点信号」的
            price = closes[pos]
            # 该时点之后的最高价 / 收盘
            after_high = highs[positions[j:]].max()
            fade = (after_high - day_close) / after_high if after_high > 0 else np.nan

            # 该时点时刻的均线（15 分钟级别）
            ma15_row = None
            rows15 = ma15.get(date_val)
            if rows15:
                k = bisect.bisect_right([r[0] for r in rows15], int(bar_idx[pos])) - 1
                if k >= 0:
                    ma15_row = rows15[k]
            ma30_row = None
            rows30 = ma30.get(date_val)
            if rows30:
                # 30 分钟 bar 用 bucket 表示，这里近似用 bar_idx//2
                k = bisect.bisect_right([r[0] for r in rows30], int(bar_idx[pos]) // 2) - 1
                if k >= 0:
                    ma30_row = rows30[k]

            records.append({
                "date": date_val,
                "slot_idx": j,
                "slot": TIME_LABELS[j],
                "price": price,
                "day_close": day_close,
                "day_high": day_high,
                "after_high": after_high,
                "fade": fade,
                "close_signal": close_signal,
                # 15 分钟均线
                "m15_ma5": ma15_row[1] if ma15_row else np.nan,
                "m15_ma10": ma15_row[2] if ma15_row else np.nan,
                "m15_ma20": ma15_row[3] if ma15_row else np.nan,
                "m15_ma60": ma15_row[4] if ma15_row else np.nan,
                # 30 分钟均线
                "m30_ma5": ma30_row[1] if ma30_row else np.nan,
                "m30_ma10": ma30_row[2] if ma30_row else np.nan,
                "m30_ma20": ma30_row[3] if ma30_row else np.nan,
                "m30_ma60": ma30_row[4] if ma30_row else np.nan,
            })

    return records


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=300)
    args = ap.parse_args()

    files = []
    for mk in ["sh", "sz", "bj"]:
        d = TDX / "vipdoc" / mk / "fzline"
        if not d.exists():
            continue
        for f in d.glob("*.lc5"):
            code = f.stem[2:]
            if mk == "sh" and not (code.startswith("60") or code.startswith("68")
                                   or code.startswith("51") or code.startswith("58")):
                continue
            if mk == "sz" and not (code.startswith("00") or code.startswith("30")
                                   or code.startswith("15")):
                continue
            if mk == "bj" and not (code.startswith("43") or code.startswith("83")
                                   or code.startswith("87") or code.startswith("92")):
                continue
            files.append(f)
    files = sorted(files)
    step = max(1, len(files) // args.limit)
    files = files[::step][: args.limit]

    print(f"准备分析 {len(files)} 只标的（每只逐日逐时点判断信号）…", flush=True)

    all_records: list[dict] = []
    ok = 0
    for i, f in enumerate(files):
        df5 = read_lc5(f)
        if len(df5) < 48 * 10:
            continue

        # 5 分钟聚合 30 分钟用作均线参照
        tmp = df5.copy()
        tmp["bucket"] = tmp["bar_idx"] // 6
        g = tmp.groupby(["date", "bucket"])
        agg30 = pd.DataFrame({
            "date": g["date"].first().values,
            "bucket": g["bucket"].first().values,
            "close": g["close"].last().values,
        }).sort_values(["date", "bucket"]).reset_index(drop=True)
        agg30["bar_idx"] = agg30.groupby("date").cumcount()

        bars15 = to_15min(df5)
        if len(bars15) < 16 * 5:
            continue

        ma15 = add_ma_lookup(bars15)
        ma30 = add_ma_lookup(agg30)

        try:
            recs = analyze_stock(bars15, ma15, ma30)
            if recs:
                for r in recs:
                    r["symbol"] = f.stem
                all_records.extend(recs)
                ok += 1
        except Exception as e:
            continue
        if (i + 1) % 20 == 0:
            print(f"  已处理 {i+1}/{len(files)}，成功 {ok}，记录 {len(all_records):,}", flush=True)

    if not all_records:
        print("没有可分析的数据")
        sys.exit(1)

    panel = pd.DataFrame(all_records)
    print(f"\n成功 {ok} 只，共 {len(panel):,} 条「时点信号」记录\n")

    # 每个交易日视为一个独立观测（同一天多个时点信号是重复观测）
    # 但为了分析「时点可靠性」，这里保留所有时点记录

    lines: list[str] = []
    add = lines.append

    add("=" * 90)
    add("信号消失分析 —— 盘中时点 vs 收盘")
    add("=" * 90)
    add(f"标的数：{ok}   时点信号记录：{len(panel):,}")
    add("")

    # ---- 1. 各时点的信号出现率 ----
    add("-" * 90)
    add("【1】各时点「看到信号」的次数")
    add("-" * 90)
    add(f"{'时点':<8}{'出现次数':>10}{'占全部记录':>12}")
    total = len(panel)
    cnt_by_slot = panel["slot"].value_counts()
    for slot in TIME_LABELS[1:]:
        c = int(cnt_by_slot.get(slot, 0))
        bar = "█" * int(c / max(cnt_by_slot.max(), 1) * 40)
        add(f"{slot:<8}{c:>10,}{c/total*100:>11.1f}%  {bar}")
    add("")

    # ---- 2. 信号存活率 ----
    add("-" * 90)
    add("【2】关键：该时点的信号，到收盘还在吗？")
    add("-" * 90)
    add(f"{'时点':<8}{'信号数':>8}{'收盘仍在':>10}{'存活率':>9}{'消失时回落':>12}{'保持时回落':>12}")
    rows = []
    for slot in TIME_LABELS[1:]:
        g = panel[panel["slot"] == slot]
        if len(g) < 30:
            continue
        alive = g[g["close_signal"]]
        dead = g[~g["close_signal"]]
        if len(alive) + len(dead) == 0:
            continue
        rate = len(alive) / len(g) * 100
        fade_dead = dead["fade"].mean() if len(dead) else np.nan
        fade_alive = alive["fade"].mean() if len(alive) else np.nan
        dead_txt = f"{fade_dead*100:.2f}%" if np.isfinite(fade_dead) else "—"
        alive_txt = f"{fade_alive*100:.2f}%" if np.isfinite(fade_alive) else "—"
        rows.append({
            "时点": slot, "信号数": len(g), "收盘仍在": len(alive),
            "存活率%": round(rate, 1),
            "消失时平均回落%": round(fade_dead * 100, 2) if np.isfinite(fade_dead) else None,
            "保持时平均回落%": round(fade_alive * 100, 2) if np.isfinite(fade_alive) else None,
        })
        add(f"{slot:<8}{len(g):>8,}{len(alive):>10,}{rate:>8.1f}%"
            f"{dead_txt:>12}{alive_txt:>12}")
    add("")
    pd.DataFrame(rows).to_csv(OUT_DIR / "slot_survival.csv", index=False, encoding="utf-8-sig")

    # ---- 3. 消失 vs 保持：信号时刻的均线位置 ----
    add("-" * 90)
    add("【3】消失 vs 保持：信号时刻的价格相对均线位置（%）")
    add("-" * 90)
    add("正值 = 价格在均线上方，负值 = 在下方")
    add("")
    add(f"{'均线':<12}{'消失组':>10}{'保持组':>10}{'差值':>10}{'说明'}")
    ma_cols = ["m15_ma5", "m15_ma10", "m15_ma20", "m15_ma60",
               "m30_ma5", "m30_ma10", "m30_ma20", "m30_ma60"]
    rows = []
    for col in ma_cols:
        sub = panel[[col, "price", "close_signal"]].dropna()
        if len(sub) < 100:
            continue
        dev = (sub["price"] - sub[col]) / sub[col] * 100
        dead = dev[~sub["close_signal"]]
        alive = dev[sub["close_signal"]]
        if len(dead) < 30 or len(alive) < 30:
            continue
        diff = dead.mean() - alive.mean()
        name = col.replace("m15_", "15分").replace("m30_", "30分").replace("ma", "MA")
        note = "★ 消失组更靠上" if diff > 0.3 else ("★ 消失组更靠下" if diff < -0.3 else "")
        r = {"均线": name, "消失组偏离%": round(dead.mean(), 2),
             "保持组偏离%": round(alive.mean(), 2), "差值%": round(diff, 2)}
        rows.append(r)
        add(f"{name:<12}{dead.mean():>9.2f}%{alive.mean():>9.2f}%{diff:>+9.2f}%  {note}")
    add("")
    pd.DataFrame(rows).to_csv(OUT_DIR / "vanish_vs_keep_ma.csv", index=False, encoding="utf-8-sig")

    # ---- 4. 消失组内部：回落多少 / 触及哪条均线 ----
    add("-" * 90)
    add("【4】信号消失的案例：之后最高价涨到哪、回落到哪")
    add("-" * 90)
    dead = panel[~panel["close_signal"]].copy()
    if len(dead) > 0:
        dead["after_rise"] = (dead["after_high"] - dead["price"]) / dead["price"] * 100
        add(f"  样本：{len(dead):,} 个「信号消失」记录")
        add(f"  信号时刻 → 之后最高价 平均涨 {dead['after_rise'].mean():.2f}%")
        add(f"  最高点 → 收盘 平均回落 {dead['fade'].mean()*100:.2f}%")
        add(f"  信号时刻 → 收盘 净变化 {((dead['day_close']-dead['price'])/dead['price']*100).mean():.2f}%")
        add("")
        add(f"  回落幅度分布：")
        for q in [0.25, 0.5, 0.75, 0.9]:
            add(f"    P{int(q*100):2d} = {dead['fade'].quantile(q)*100:.2f}%")
    add("")

    # ---- 5. 按信号时刻的价格相对 15分MA20 分档 ----
    add("-" * 90)
    add("【5】信号时刻「价格相对 15分钟MA20」分档 → 存活率")
    add("-" * 90)
    sub = panel[["m15_ma20", "price", "close_signal"]].dropna()
    if len(sub) > 100:
        sub = sub.copy()
        sub["dev"] = (sub["price"] - sub["m15_ma20"]) / sub["m15_ma20"] * 100
        bins = [-100, -5, -2, 0, 2, 5, 100]
        lbl = ["<-5%", "-5~-2%", "-2~0%", "0~2%", "2~5%", ">5%"]
        add(f"{'价格相对15分MA20':<18}{'样本':>10}{'存活率':>10}")
        for i, lab in enumerate(lbl):
            m = (sub["dev"] > bins[i]) & (sub["dev"] <= bins[i + 1])
            g = sub[m]
            if len(g) < 30:
                continue
            add(f"{lab:<18}{len(g):>10,}{g['close_signal'].mean()*100:>9.1f}%")
    add("")

    text = "\n".join(lines)
    out_txt = OUT_DIR / "vanish_report.txt"
    out_txt.write_text(text, encoding="utf-8")
    panel.to_parquet(OUT_DIR / "vanish_panel.parquet", index=False)

    print(text)
    print(f"\n报告：{out_txt}")
    print(f"数据：{OUT_DIR / 'vanish_panel.parquet'}")


if __name__ == "__main__":
    main()
