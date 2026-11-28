# -*- coding: utf-8 -*-
"""分钟级「触及均线」分析 —— 找出最高点时刻的均线状态

核心思路：
    日线数据只有 O/H/L/C，丢失了「最高点是几点、当时均线在哪」。
    分钟数据可以回答：股价在盘中触及某个周期的均线时，
    是否更容易停止上涨并回落。

方法：
    1. 读 .lc5（5 分钟原始数据）
    2. 聚合出 5/15/30 分钟三个周期
    3. 每个交易日找出「最高点所在的 5 分钟 bar」
    4. 计算那一刻各周期均线（MA5/10/20/60）
    5. 判断最高点是否「触及」均线（价格在均线 ±0.3% 内）
    6. 对比：触及 vs 未触及 时的回落幅度

数据：D:\\MyTools\\new_tdx\\vipdoc\\{sh,sz,bj}\\fzline\\*.lc5

用法：
    python minute_touch_analysis.py                    # 抽样 200 只
    python minute_touch_analysis.py --limit 500        # 指定数量
    python minute_touch_analysis.py --all              # 全市场（慢）
"""
from __future__ import annotations

import argparse
import os
import struct
import sys
from pathlib import Path

import numpy as np
import pandas as pd

TDX = Path(r"D:\MyTools\new_tdx")
OUT_DIR = Path(__file__).parent / "output_fade"
OUT_DIR.mkdir(parents=True, exist_ok=True)

RECORD_BYTES = 32
TOUCH_TOL = 0.003   # 触及判定容差 ±0.3%


# ---------------------------------------------------------------- 读 lc5

def decode_zip_date(zip_val: int) -> int | None:
    """压缩日期 -> YYYYMMDD int。"""
    year = (zip_val >> 11) + 2004
    month = (zip_val % 2048) // 100
    day = (zip_val % 2048) % 100
    if year < 1990 or year > 2100 or not (1 <= month <= 12) or not (1 <= day <= 31):
        return None
    return year * 10000 + month * 100 + day


def read_lc5(path: Path) -> pd.DataFrame:
    """读 .lc5 为 DataFrame（只读需要的字段）。"""
    try:
        raw = path.read_bytes()
    except OSError:
        return pd.DataFrame()
    n = len(raw) // RECORD_BYTES
    if n == 0:
        return pd.DataFrame()

    dates = np.empty(n, dtype=np.int32)
    minutes = np.empty(n, dtype=np.int32)
    opens = np.empty(n, dtype=np.float32)
    highs = np.empty(n, dtype=np.float32)
    lows = np.empty(n, dtype=np.float32)
    closes = np.empty(n, dtype=np.float32)
    volumes = np.empty(n, dtype=np.float64)

    valid = 0
    for i in range(n):
        off = i * RECORD_BYTES
        zip_val = struct.unpack_from("<H", raw, off)[0]
        d = decode_zip_date(zip_val)
        if d is None:
            continue
        mins = struct.unpack_from("<H", raw, off + 2)[0]
        o, h, l, c = struct.unpack_from("<ffff", raw, off + 4)
        vol = struct.unpack_from("<I", raw, off + 24)[0]
        if not (o > 0 and h > 0 and l > 0 and c > 0):
            continue
        dates[valid] = d
        minutes[valid] = mins
        opens[valid] = o
        highs[valid] = h
        lows[valid] = l
        closes[valid] = c
        volumes[valid] = vol
        valid += 1

    if valid == 0:
        return pd.DataFrame()

    df = pd.DataFrame({
        "date": dates[:valid],
        "minute": minutes[:valid],
        "open": opens[:valid],
        "high": highs[:valid],
        "low": lows[:valid],
        "close": closes[:valid],
        "volume": volumes[:valid],
    })
    df = df.sort_values(["date", "minute"]).reset_index(drop=True)
    # 每日内的 bar 序号
    df["bar_idx"] = df.groupby("date").cumcount()
    return df


# ---------------------------------------------------------------- 聚合

def aggregate(df5: pd.DataFrame, group: int) -> pd.DataFrame:
    """把 5 分钟聚合成 group*5 分钟。"""
    tmp = df5.copy()
    tmp["bucket"] = tmp["bar_idx"] // group
    g = tmp.groupby(["date", "bucket"])
    out = pd.DataFrame({
        "date": g["date"].first().values,
        "bucket": g["bucket"].first().values,
        "bar_idx_end": g["bar_idx"].last().values,
        "open": g["open"].first().values,
        "high": g["high"].max().values,
        "low": g["low"].min().values,
        "close": g["close"].last().values,
        "volume": g["volume"].sum().values,
    })
    return out.sort_values(["date", "bar_idx_end"]).reset_index(drop=True)


def add_ma(df: pd.DataFrame, periods=(5, 10, 20, 60)) -> pd.DataFrame:
    for p in periods:
        df[f"ma{p}"] = df["close"].rolling(p, min_periods=p).mean()
    return df


# ---------------------------------------------------------------- 主分析

def analyze_stock(df5: pd.DataFrame, periods_ma=(5, 10, 20, 60)):
    """对单只股票，找出每个交易日的最高点 bar，并计算当时的均线状态。

    返回每个交易日一行：
        date, day_open/high/low/close, prev_close, ret1, fade,
        high_bar_idx, m{period}_ma{p}   （最高点那一刻的均线值）
    """
    if len(df5) == 0:
        return pd.DataFrame()

    # ---- 三个周期的 bar 序列（统一用 bar_idx_end 表示该 bar 在当日 5 分钟序列中的结束位置）----
    base = df5[["date", "bar_idx", "close"]].copy()
    base["bar_idx_end"] = base["bar_idx"]
    series = {
        5: base[["date", "bar_idx_end", "close"]],
        15: aggregate(df5, 3)[["date", "bar_idx_end", "close"]],
        30: aggregate(df5, 6)[["date", "bar_idx_end", "close"]],
    }

    # ---- 每个交易日的统计 ----
    day_stat = df5.groupby("date").agg(
        day_open=("open", "first"),
        day_high=("high", "max"),
        day_low=("low", "min"),
        day_close=("close", "last"),
    ).reset_index()

    # 最高价所在 bar
    idx = df5.groupby("date")["high"].idxmax()
    high_bars = df5.loc[idx, ["date", "bar_idx"]].rename(
        columns={"bar_idx": "high_bar_idx"})
    day_stat = day_stat.merge(high_bars, on="date", how="left")
    day_stat = day_stat.sort_values("date").reset_index(drop=True)

    # 前收 / 涨跌幅 / 回落
    day_stat["prev_close"] = day_stat["day_close"].shift(1)
    day_stat["ret1"] = day_stat["day_close"] / day_stat["prev_close"] - 1.0
    day_stat["fade"] = (day_stat["day_high"] - day_stat["day_close"]) / day_stat["day_high"]

    # ---- 对每个周期：算均线，再把「最高点那一刻」的均线对齐过来 ----
    for period in (5, 15, 30):
        bars = series[period].copy().reset_index(drop=True)
        # 均线跨日连续计算
        for p in periods_ma:
            bars[f"ma{p}"] = bars["close"].rolling(p, min_periods=p).mean()

        # 构造 {date: [(bar_idx_end, ma5, ma10, ma20, ma60), ...]}（已按 bar_idx_end 升序）
        lookup: dict[int, list[tuple]] = {}
        arrays = {p: bars[f"ma{p}"].to_numpy() for p in periods_ma}
        for date_val, grp in bars.groupby("date", sort=False):
            rows = []
            for pos in grp.index:
                rows.append((int(bars.at[pos, "bar_idx_end"]), *(arrays[p][pos] for p in periods_ma)))
            rows.sort(key=lambda r: r[0])
            lookup[int(date_val)] = rows

        # 对每个交易日：二分找 <= high_bar_idx 的最后一根
        import bisect
        cols = {p: np.full(len(day_stat), np.nan) for p in periods_ma}
        dates_arr = day_stat["date"].to_numpy()
        hbi_arr = day_stat["high_bar_idx"].to_numpy()
        for i in range(len(day_stat)):
            d = int(dates_arr[i])
            hbi = hbi_arr[i]
            rows = lookup.get(d)
            if not rows or not np.isfinite(hbi):
                continue
            j = bisect.bisect_right([r[0] for r in rows], int(hbi)) - 1
            if j < 0:
                continue
            for k, p in enumerate(periods_ma):
                cols[p][i] = rows[j][k + 1]

        for p in periods_ma:
            day_stat[f"m{period}_ma{p}"] = cols[p]

    return day_stat


def touch_flags(day_stat: pd.DataFrame, periods_ma=(5, 10, 20, 60)):
    """计算「最高点是否触及均线」。"""
    out = day_stat.copy()
    for period in (5, 15, 30):
        for p in periods_ma:
            ma = out[f"m{period}_ma{p}"]
            high = out["day_high"]
            # 距离均线的偏离比例
            dist = (high - ma) / ma
            out[f"d{period}_{p}"] = dist
            # 触及：最高价在均线 ±0.3% 内
            out[f"t{period}_{p}"] = (dist.abs() <= TOUCH_TOL).astype("float")
            out.loc[ma.isna(), f"t{period}_{p}"] = np.nan
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=200)
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--market", default="sh")
    args = ap.parse_args()

    markets = ["sh", "sz", "bj"] if (args.all or True) else [args.market]
    files: list[Path] = []
    for mk in markets:
        d = TDX / "vipdoc" / mk / "fzline"
        if not d.exists():
            continue
        for f in d.glob("*.lc5"):
            name = f.stem  # e.g. sh600000
            code = name[2:]
            # 只要 A 股 / ETF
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
    if not args.all:
        # 均匀抽样，避免集中在某一段
        step = max(1, len(files) // args.limit)
        files = files[::step][: args.limit]

    print(f"准备分析 {len(files)} 只标的…", flush=True)

    all_days: list[pd.DataFrame] = []
    ok = 0
    for i, f in enumerate(files):
        df5 = read_lc5(f)
        if len(df5) < 48 * 5:   # 至少 5 天
            continue
        try:
            ds = analyze_stock(df5)
            if len(ds) > 0:
                ds["symbol"] = f.stem
                all_days.append(ds)
                ok += 1
        except Exception:
            continue
        if (i + 1) % 50 == 0:
            print(f"  已处理 {i+1}/{len(files)}，成功 {ok}", flush=True)

    if not all_days:
        print("没有可分析的数据")
        sys.exit(1)

    panel = pd.concat(all_days, ignore_index=True)
    panel = touch_flags(panel)
    panel = panel.dropna(subset=["fade"])

    print(f"\n成功 {ok} 只，共 {len(panel):,} 个交易日\n", flush=True)

    # ---------------------------------------------------------- 报告
    lines: list[str] = []
    add = lines.append

    add("=" * 84)
    add("分钟级「触及均线」分析")
    add("=" * 84)
    add(f"标的数：{ok}   交易日数：{len(panel):,}")
    add(f"触及容差：±{TOUCH_TOL*100:.1f}%")
    add("")

    # 基准
    add("-" * 84)
    add("【基准】")
    add("-" * 84)
    add(f"  平均回落（高点到收盘）：{panel['fade'].mean()*100:.2f}%")
    add(f"  明显回落（>=3%）占比：  {(panel['fade'] >= 0.03).mean()*100:.1f}%")
    add("")

    # 逐个周期 × 均线
    add("-" * 84)
    add("【1】最高点是否触及均线 → 回落对比")
    add("-" * 84)
    add(f"{'周期·均线':<14}{'触及数':>8}{'触及后回落':>12}{'未触及回落':>12}{'差异':>10}{'触及后明显回落%':>16}")
    rows = []
    for period in (5, 15, 30):
        for p in (5, 10, 20, 60):
            t = panel[f"t{period}_{p}"]
            fade = panel["fade"]
            touched = fade[t == 1].dropna()
            untouched = fade[t == 0].dropna()
            if len(touched) < 50:
                continue
            r = {
                "周期": f"{period}分钟MA{p}",
                "触及数": len(touched),
                "触及后平均回落%": round(touched.mean() * 100, 2),
                "未触及平均回落%": round(untouched.mean() * 100, 2),
                "差异%": round((touched.mean() - untouched.mean()) * 100, 2),
                "触及后明显回落占比%": round((touched >= 0.03).mean() * 100, 1),
            }
            rows.append(r)
            add(f"{r['周期']:<14}{r['触及数']:>8,}{r['触及后平均回落%']:>11.2f}%"
                f"{r['未触及平均回落%']:>11.2f}%{r['差异%']:>+9.2f}%"
                f"{r['触及后明显回落占比%']:>15.1f}%")
    add("")
    pd.DataFrame(rows).to_csv(OUT_DIR / "touch_summary.csv", index=False, encoding="utf-8-sig")

    # 按差异排序
    if rows:
        tab = pd.DataFrame(rows).sort_values("差异%", ascending=False)
        add("按「触及后回落 - 未触及回落」排序：")
        for _, r in tab.iterrows():
            mark = " ★" if abs(r["差异%"]) >= 0.3 else ""
            add(f"  {r['周期']:<14} 差异 {r['差异%']:+.2f}%{mark}")
        add("")

    # 最高点时刻分布
    add("-" * 84)
    add("【2】最高点出现在一天中的什么时候")
    add("-" * 84)
    # bar_idx 0 = 9:35（第一根 5 分钟）
    panel["high_hour"] = 9 + (panel["high_bar_idx"] * 5 + 35) // 60
    dist = panel["high_hour"].value_counts().sort_index()
    total = len(panel)
    for h, c in dist.items():
        bar = "█" * int(c / total * 100)
        add(f"  {int(h):02d}点  {c:>8,}  {c/total*100:>5.1f}%  {bar}")
    add("")

    # 最高点时刻 × 回落
    add("-" * 84)
    add("【3】最高点出现时间 → 回落程度")
    add("-" * 84)
    add(f"{'最高点时段':<14}{'样本':>10}{'平均回落':>11}{'明显回落%':>12}")
    for h in sorted(dist.index):
        g = panel[panel["high_hour"] == h]
        if len(g) < 200:
            continue
        add(f"  {int(h):02d}点{'':<9}{len(g):>10,}{g['fade'].mean()*100:>10.2f}%"
            f"{(g['fade'] >= 0.03).mean()*100:>11.1f}%")
    add("")

    text = "\n".join(lines)
    out_txt = OUT_DIR / "minute_touch_report.txt"
    out_txt.write_text(text, encoding="utf-8")
    panel.to_parquet(OUT_DIR / "minute_panel.parquet", index=False)
    print(text)
    print(f"\n报告：{out_txt}")
    print(f"数据：{OUT_DIR / 'minute_panel.parquet'}")


if __name__ == "__main__":
    main()
