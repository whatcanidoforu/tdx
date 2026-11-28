# -*- coding: utf-8 -*-
"""换维度：找出真正能预测「收盘价低于时点价」的变量

均线位置已证明无效（收盘亏钱概率始终 45~49%）。
本脚本计算全新的候选特征，逐个检验区分度。

候选特征：
    A. 日内位置类
        ret_from_open        时点价相对当日开盘的涨幅
        ret_from_prev        时点价相对昨收的涨幅
        pos_in_day           时点价在当日最高-最低区间的位置（0~1）
        dist_day_high        时点价距当日最高（0 表示就是最高点）
        is_day_high          时点价是否就是当日最高
    B. 波动类
        amplitude_sofar      截至时点已实现振幅
        range_to_prev        振幅 / 昨收
    C. 量能类
        vol_pace             时点累计成交量 / 20日均量 / 时间进度
        amt_pace             同上的成交额版本
    D. 趋势类
        gap                  今开 vs 昨收
        dist_high20          时点价 vs 前 20 日最高
        dist_high5           时点价 vs 前 5 日最高
        up_days              连涨天数
        ret5 / ret20         前 5/20 日涨幅
    E. 时间类
        slot_idx             时点序号

标签：to_close < 0  （收盘价低于时点价 = 亏钱）

用法：
    python find_predictors.py --limit 200
"""
from __future__ import annotations

import argparse
import struct
import sys
from pathlib import Path

import numpy as np
import pandas as pd

TDX = Path(r"D:\MyTools\new_tdx")
OUT = Path(__file__).parent / "output_predict"
OUT.mkdir(parents=True, exist_ok=True)

TIME_LABELS = ["09:45", "10:00", "10:15", "10:30", "10:45", "11:00", "11:15",
               "11:30", "13:15", "13:30", "13:45", "14:00", "14:15", "14:30",
               "14:45", "15:00"]


# ------------------------------------------------------------ 读文件

def decode_zip_date(z: int):
    y = (z >> 11) + 2004
    m = (z % 2048) // 100
    d = (z % 2048) % 100
    if 1990 <= y <= 2100 and 1 <= m <= 12 and 1 <= d <= 31:
        return y * 10000 + m * 100 + d
    return None


def read_day(path: Path) -> pd.DataFrame:
    """读 .day（价格是 uint32 × 100）。"""
    try:
        raw = path.read_bytes()
    except OSError:
        return pd.DataFrame()
    n = len(raw) // 32
    if n == 0:
        return pd.DataFrame()
    rows = []
    for i in range(n):
        off = i * 32
        v = struct.unpack_from("<I", raw, off)[0]
        y, m, d = v // 10000, (v % 10000) // 100, v % 100
        if not (1990 <= y <= 2100 and 1 <= m <= 12 and 1 <= d <= 31):
            continue
        o = struct.unpack_from("<I", raw, off + 4)[0] / 100.0
        h = struct.unpack_from("<I", raw, off + 8)[0] / 100.0
        low = struct.unpack_from("<I", raw, off + 12)[0] / 100.0
        c = struct.unpack_from("<I", raw, off + 16)[0] / 100.0
        amt = struct.unpack_from("<f", raw, off + 20)[0]
        vol = struct.unpack_from("<I", raw, off + 24)[0]
        if not (o > 0 and h > 0 and low > 0 and c > 0):
            continue
        rows.append((y * 10000 + m * 100 + d, o, h, low, c, amt, vol))
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows, columns=["date", "open", "high", "low", "close", "amount", "volume"])
    return df.sort_values("date").reset_index(drop=True)


def read_lc5(path: Path) -> pd.DataFrame:
    try:
        raw = path.read_bytes()
    except OSError:
        return pd.DataFrame()
    n = len(raw) // 32
    if n == 0:
        return pd.DataFrame()
    rows = []
    for i in range(n):
        off = i * 32
        d = decode_zip_date(struct.unpack_from("<H", raw, off)[0])
        if d is None:
            continue
        mins = struct.unpack_from("<H", raw, off + 2)[0]
        o, h, low, c = struct.unpack_from("<ffff", raw, off + 4)
        amt = struct.unpack_from("<f", raw, off + 20)[0]
        vol = struct.unpack_from("<I", raw, off + 24)[0]
        if not (o > 0 and h > 0 and low > 0 and c > 0):
            continue
        rows.append((d, mins, o, h, low, c, amt, vol))
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows, columns=["date", "minute", "open", "high", "low",
                                     "close", "amount", "volume"])
    df = df.sort_values(["date", "minute"]).reset_index(drop=True)
    df["bar_idx"] = df.groupby("date").cumcount()
    return df


def to_15min(df5: pd.DataFrame) -> pd.DataFrame:
    t = df5.copy()
    t["bucket"] = t["bar_idx"] // 3
    g = t.groupby(["date", "bucket"])
    out = pd.DataFrame({
        "date": g["date"].first().values,
        "bucket": g["bucket"].first().values,
        "open": g["open"].first().values,
        "high": g["high"].max().values,
        "low": g["low"].min().values,
        "close": g["close"].last().values,
        "amount": g["amount"].sum().values,
        "volume": g["volume"].sum().values,
    }).sort_values(["date", "bucket"]).reset_index(drop=True)
    cnt = out.groupby("date").size()
    out = out[out["date"].isin(cnt[cnt == 16].index)].reset_index(drop=True)
    out["bar_idx"] = out.groupby("date").cumcount()
    return out


# ------------------------------------------------------------ 特征

def build_features(day: pd.DataFrame, bars15: pd.DataFrame) -> pd.DataFrame:
    """对每个交易日 × 时点构造特征。"""
    LOOKBACK = 60
    day_dates = day["date"].to_numpy()
    prev_close_map = {}
    vol_ma20_map = {}
    ret5_map = {}
    ret20_map = {}
    high20_map = {}
    high5_map = {}
    up_days_map = {}

    closes = day["close"].to_numpy(dtype=np.float64)
    highs = day["high"].to_numpy(dtype=np.float64)
    vols = day["volume"].to_numpy(dtype=np.float64)

    for i in range(len(day)):
        d = int(day_dates[i])
        prev_close_map[d] = closes[i - 1] if i > 0 else np.nan
        vol_ma20_map[d] = vols[max(0, i - 19):i + 1].mean() if i >= 5 else np.nan
        ret5_map[d] = closes[i] / closes[i - 5] - 1 if i >= 5 else np.nan
        ret20_map[d] = closes[i] / closes[i - 20] - 1 if i >= 20 else np.nan
        high20_map[d] = highs[max(0, i - 19):i + 1].max() if i >= 5 else np.nan
        high5_map[d] = highs[max(0, i - 4):i + 1].max() if i >= 4 else np.nan
        # 连涨天数
        k = 0
        j = i
        while j > 0 and closes[j] > closes[j - 1]:
            k += 1
            j -= 1
        up_days_map[d] = k

    recs = []
    for date_val, grp in bars15.groupby("date", sort=False):
        d = int(date_val)
        if d not in prev_close_map:
            continue
        prev_close = prev_close_map[d]
        if not np.isfinite(prev_close) or prev_close <= 0:
            continue

        o = grp["open"].to_numpy(dtype=np.float64)
        h = grp["high"].to_numpy(dtype=np.float64)
        l = grp["low"].to_numpy(dtype=np.float64)
        c = grp["close"].to_numpy(dtype=np.float64)
        amt = grp["amount"].to_numpy(dtype=np.float64)
        vol = grp["volume"].to_numpy(dtype=np.float64)

        day_open = o[0]
        cum_amt = np.cumsum(amt)
        cum_vol = np.cumsum(vol)

        for j in range(len(grp)):
            price = c[j]
            hi = h[: j + 1].max()
            lo = l[: j + 1].min()
            time_frac = (j + 1) / 16.0

            vma20 = vol_ma20_map[d]
            # 量能节奏：截至时点累计量 / (20日均量 × 时间进度)
            vol_pace = (cum_vol[j] / (vma20 * time_frac)) if (np.isfinite(vma20) and vma20 > 0) else np.nan

            rng = hi - lo
            recs.append({
                "date": d, "slot_idx": j, "slot": TIME_LABELS[j],
                "price": price,
                "close_price": c[-1],
                "day_high": hi, "day_low": lo, "day_open": day_open,
                "prev_close": prev_close,
                # A. 日内位置
                "ret_from_open": (price - day_open) / day_open * 100,
                "ret_from_prev": (price - prev_close) / prev_close * 100,
                "pos_in_day": ((price - lo) / rng) if rng > 0 else np.nan,
                "dist_day_high": (hi - price) / price * 100,
                "is_day_high": 1.0 if price >= hi - 1e-9 else 0.0,
                # B. 波动
                "amplitude_sofar": rng / prev_close * 100,
                # C. 量能
                "vol_pace": vol_pace,
                "amt_cum_log": np.log1p(cum_amt[j]),
                # D. 趋势
                "gap": (day_open - prev_close) / prev_close * 100,
                "dist_high20": (high20_map[d] - price) / price * 100 if np.isfinite(high20_map[d]) else np.nan,
                "dist_high5": (high5_map[d] - price) / price * 100 if np.isfinite(high5_map[d]) else np.nan,
                "up_days": up_days_map[d],
                "ret5": ret5_map[d] * 100 if np.isfinite(ret5_map[d]) else np.nan,
                "ret20": ret20_map[d] * 100 if np.isfinite(ret20_map[d]) else np.nan,
            })
    return pd.DataFrame(recs)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=200)
    args = ap.parse_args()

    files = []
    for mk in ["sh", "sz", "bj"]:
        d5 = TDX / "vipdoc" / mk / "fzline"
        dd = TDX / "vipdoc" / mk / "lday"
        if not d5.exists() or not dd.exists():
            continue
        for f in d5.glob("*.lc5"):
            code = f.stem[2:]
            if mk == "sh" and not (code.startswith("60") or code.startswith("68")):
                continue
            if mk == "sz" and not (code.startswith("00") or code.startswith("30")):
                continue
            if mk == "bj" and not (code.startswith("43") or code.startswith("83")
                                   or code.startswith("87") or code.startswith("92")):
                continue
            df_ = dd / f"{f.stem}.day"
            if df_.exists():
                files.append((f, df_))
    files.sort(key=lambda x: x[0])
    step = max(1, len(files) // args.limit)
    files = files[::step][: args.limit]

    print(f"分析 {len(files)} 只…", flush=True)
    frames = []
    ok = 0
    for i, (f5, fd) in enumerate(files):
        day = read_day(fd)
        if len(day) < 60:
            continue
        df5 = read_lc5(f5)
        if len(df5) < 48 * 10:
            continue
        b15 = to_15min(df5)
        if len(b15) < 16 * 5:
            continue
        try:
            feat = build_features(day, b15)
            if len(feat):
                feat["symbol"] = f5.stem
                frames.append(feat)
                ok += 1
        except Exception:
            continue
        if (i + 1) % 25 == 0:
            print(f"  {i+1}/{len(files)} 成功 {ok}", flush=True)

    if not frames:
        print("无数据")
        sys.exit(1)

    df = pd.concat(frames, ignore_index=True)
    # 去掉 15:00（收盘时点没有意义）
    df = df[df["slot"] != "15:00"].copy()
    df["to_close"] = (df["close_price"] - df["price"]) / df["price"] * 100
    df["lose"] = (df["to_close"] < 0).astype(int)

    print(f"\n成功 {ok} 只，{len(df):,} 条时点记录")
    print(f"基准：收盘亏钱概率 {df['lose'].mean()*100:.1f}%\n")

    lines = []
    add = lines.append
    add("=" * 96)
    add("寻找能预测「收盘价低于时点价」的变量")
    add("=" * 96)
    add(f"样本：{len(df):,}   基准亏钱率：{df['lose'].mean()*100:.1f}%")
    add("")

    features = [
        ("slot_idx", "时点序号(0=09:45)"),
        ("ret_from_open", "相对当日开盘涨幅"),
        ("ret_from_prev", "相对昨收涨幅"),
        ("pos_in_day", "当日区间位置(0底1顶)"),
        ("dist_day_high", "距当日最高"),
        ("is_day_high", "是否就是当日最高"),
        ("amplitude_sofar", "已实现振幅"),
        ("vol_pace", "量能节奏"),
        ("gap", "跳空"),
        ("dist_high20", "距20日最高"),
        ("dist_high5", "距5日最高"),
        ("up_days", "连涨天数"),
        ("ret5", "前5日涨幅"),
        ("ret20", "前20日涨幅"),
    ]

    # ---- 相关性 ----
    add("-" * 96)
    add("【1】各特征与「亏钱」的相关性（点二列相关，按|r|排序）")
    add("-" * 96)
    add(f"{'特征':<26}{'样本':>10}{'相关系数':>12}  方向")
    rows = []
    for col, name in features:
        sub = df[[col, "lose"]].dropna()
        if len(sub) < 5000:
            continue
        # 点二列相关 = Pearson
        r = np.corrcoef(sub[col], sub["lose"])[0, 1]
        rows.append({"特征": name, "字段": col, "样本": len(sub), "相关": round(r, 4)})
    tab = pd.DataFrame(rows)
    tab = tab.reindex(tab["相关"].abs().sort_values(ascending=False).index)
    for _, r in tab.iterrows():
        direction = "值越大越容易亏" if r["相关"] > 0 else "值越大越不容易亏"
        add(f"{r['特征']:<26}{r['样本']:>10,}{r['相关']:>+12.4f}  {direction}")
    add("")
    tab.to_csv(OUT / "predictor_corr.csv", index=False, encoding="utf-8-sig")

    # ---- 逐特征分档 ----
    add("-" * 96)
    add("【2】分档看：亏钱概率的跨度（跨度越大越有区分力）")
    add("-" * 96)
    add(f"{'特征':<26}{'最低档亏钱%':>13}{'最高档亏钱%':>13}{'跨度':>10}")

    detail = {}
    for col, name in features:
        sub = df[[col, "lose", "to_close"]].dropna()
        if len(sub) < 5000:
            continue
        # 按分位数切 5 档
        try:
            sub = sub.copy()
            sub["bucket"] = pd.qcut(sub[col], 5, duplicates="drop", labels=False)
        except ValueError:
            continue
        if sub["bucket"].nunique() < 3:
            continue
        stats = sub.groupby("bucket").agg(n=("lose", "size"), lose=("lose", "mean"))
        stats = stats[stats["n"] >= 300]
        if len(stats) < 3:
            continue
        lo_rate = stats["lose"].min() * 100
        hi_rate = stats["lose"].max() * 100
        span = hi_rate - lo_rate
        detail[name] = (stats, sub)
        add(f"{name:<26}{lo_rate:>12.1f}%{hi_rate:>12.1f}%{span:>9.1f}%")
    add("")

    # ---- 最强特征详细分档 ----
    add("-" * 96)
    add("【3】最强几个特征的详细分档")
    add("-" * 96)

    # 按跨度排序
    spans = []
    for col, name in features:
        sub = df[[col, "lose"]].dropna()
        if len(sub) < 5000:
            continue
        try:
            b = pd.qcut(sub[col], 5, duplicates="drop", labels=False)
        except ValueError:
            continue
        if pd.Series(b).nunique() < 3:
            continue
        g = sub.groupby(b)["lose"].agg(["size", "mean"])
        g = g[g["size"] >= 300]
        if len(g) < 3:
            continue
        spans.append((name, col, (g["mean"].max() - g["mean"].min()) * 100))
    spans.sort(key=lambda x: -x[2])

    for name, col, span in spans[:5]:
        sub = df[[col, "lose", "to_close", "slot_idx"]].dropna(subset=[col, "lose"]).copy()
        add(f"\n-- {name}（跨度 {span:.1f} 个百分点）--")
        try:
            sub["bucket"] = pd.qcut(sub[col], 6, duplicates="drop")
        except ValueError:
            continue
        g = sub.groupby("bucket", observed=True).agg(
            n=("lose", "size"), lose=("lose", "mean"),
            avg=("to_close", "mean"))
        g = g[g["n"] >= 200]
        add(f"{'区间':<24}{'样本':>9}{'亏钱概率':>10}{'平均变化':>11}")
        for idx, r in g.iterrows():
            add(f"{str(idx):<24}{int(r['n']):>9,}{r['lose']*100:>9.1f}%{r['avg']:>+10.2f}%")

    # ---- 组合：最优条件 ----
    add("")
    add("-" * 96)
    add("【4】组合条件尝试（降低亏钱概率）")
    add("-" * 96)
    add(f"{'条件':<46}{'样本':>10}{'亏钱概率':>11}{'平均变化':>11}")

    base = df["lose"].mean() * 100
    add(f"{'基准（全部）':<46}{len(df):>10,}{base:>10.1f}%{df['to_close'].mean():>+10.2f}%")

    combos = [
        ("时点 ≤ 11:30（只做上午）", df["slot_idx"] <= 7),
        ("时点 ≥ 13:15（只做下午）", df["slot_idx"] >= 8),
        ("相对开盘涨幅 0~2%", (df["ret_from_open"] >= 0) & (df["ret_from_open"] <= 2)),
        ("相对开盘涨幅 >3%", df["ret_from_open"] > 3),
        ("相对开盘涨幅 <0（已跌破开盘）", df["ret_from_open"] < 0),
        ("仍创新高（is_day_high=1）", df["is_day_high"] == 1),
        ("已离开当日最高 >1%", df["dist_day_high"] > 1),
        ("量能节奏 >1.5", df["vol_pace"] > 1.5),
        ("量能节奏 <0.6", df["vol_pace"] < 0.6),
        ("相对昨收 0~3%", (df["ret_from_prev"] >= 0) & (df["ret_from_prev"] <= 3)),
        ("相对昨收 >5%", df["ret_from_prev"] > 5),
        ("振幅 <2%", df["amplitude_sofar"] < 2),
        ("振幅 >5%", df["amplitude_sofar"] > 5),
        ("距20日最高 >5%（无压力）", df["dist_high20"] > 5),
        ("距20日最高 <1%（贴近前高）", (df["dist_high20"] >= -1) & (df["dist_high20"] < 1)),
        ("连涨 0 天", df["up_days"] == 0),
        ("连涨 ≥3 天", df["up_days"] >= 3),
        ("下午 + 仍创新高", (df["slot_idx"] >= 8) & (df["is_day_high"] == 1)),
        ("下午 + 量能节奏>1.5", (df["slot_idx"] >= 8) & (df["vol_pace"] > 1.5)),
        ("上午 + 相对开盘>3%", (df["slot_idx"] <= 7) & (df["ret_from_open"] > 3)),
    ]
    rows = []
    for lab, mask in combos:
        g = df[mask].dropna(subset=["to_close"])
        if len(g) < 300:
            continue
        r = g["lose"].mean() * 100
        chg = g["to_close"].mean()
        rows.append({"条件": lab, "样本": len(g), "亏钱概率%": round(r, 1),
                     "平均变化%": round(chg, 2)})
        mark = " ★" if r < base - 3 else (" ☆" if r > base + 3 else "")
        add(f"{lab:<46}{len(g):>10,}{r:>10.1f}%{chg:>+10.2f}%{mark}")
    add("")
    pd.DataFrame(rows).to_csv(OUT / "combo_conditions.csv", index=False, encoding="utf-8-sig")

    text = "\n".join(lines)
    (OUT / "predictors_report.txt").write_text(text, encoding="utf-8")
    df.to_parquet(OUT / "features_panel.parquet", index=False)

    print(text)
    print(f"\n报告：{OUT / 'predictors_report.txt'}")


if __name__ == "__main__":
    main()
