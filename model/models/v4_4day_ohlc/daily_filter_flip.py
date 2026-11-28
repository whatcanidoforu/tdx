# -*- coding: utf-8 -*-
"""日线过滤条件翻转分析 —— 「盘中信号消失」的真正机制

正确理解：
    你的扫描命令 = 15分钟底背离 AND 日线HJ10不降 AND 日线MACD不缩
    15分钟信号一旦形成不会消失（EMA 因果，历史值不变）
    真正会翻转的是【日线过滤条件】：
        盘中把「当前价」当作日线收盘价 → 临时算 HJ10 / MACD
        尾盘回落 → 收盘价低 → 日线 HJ10 下降 / MACD 柱缩小
        → 过滤条件不通过 → 信号消失

本脚本：
    1. 读 .day 历史日线（前一天及以前）
    2. 读 .lc5 → 聚合 15 分钟
    3. 对每个交易日 × 每个 15 分钟时点：
       - 用「截至此刻」的最高/最低/最新价 构造「临时日线」
       - 算 HJ10 / MACD，判断是否相对前一日上升
       - 记录
    4. 对比收盘状态 → 找出「盘中通过、收盘翻转」的案例
    5. 分析这些案例在盘中时刻的均线位置，看能否预判

用法：
    python daily_filter_flip.py --limit 100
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
OUT_DIR = Path(__file__).parent / "output_flip"
OUT_DIR.mkdir(parents=True, exist_ok=True)

RECORD_BYTES = 32
TIME_LABELS = [
    "09:45", "10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30",
    "13:15", "13:30", "13:45", "14:00", "14:15", "14:30", "14:45", "15:00",
]


# ============================================================ 读文件

def decode_zip_date(z: int) -> int | None:
    y = (z >> 11) + 2004
    m = (z % 2048) // 100
    d = (z % 2048) % 100
    if y < 1990 or y > 2100 or not (1 <= m <= 12) or not (1 <= d <= 31):
        return None
    return y * 10000 + m * 100 + d


def read_day(path: Path) -> pd.DataFrame:
    """读 .day：date/open/high/low/close。

    记录格式（32 字节，小端）：
        0-3   date    uint32  YYYYMMDD
        4-7   open    uint32  价格 × 100
        8-11  high    uint32  价格 × 100
        12-15 low     uint32  价格 × 100
        16-19 close   uint32  价格 × 100
        20-23 amount  float32
        24-27 volume  uint32
    """
    try:
        raw = path.read_bytes()
    except OSError:
        return pd.DataFrame()
    n = len(raw) // 32
    if n == 0:
        return pd.DataFrame()

    dates = np.empty(n, dtype=np.int64)
    o = np.empty(n); h = np.empty(n); l = np.empty(n); c = np.empty(n)
    for i in range(n):
        off = i * 32
        v = struct.unpack_from("<I", raw, off)[0]
        y, m, d = v // 10000, (v % 10000) // 100, v % 100
        if not (1990 <= y <= 2100 and 1 <= m <= 12 and 1 <= d <= 31):
            dates[i] = 0; o[i] = h[i] = l[i] = c[i] = np.nan
            continue
        dates[i] = y * 10000 + m * 100 + d
        # 价格是 uint32，单位 0.01 元
        o[i] = struct.unpack_from("<I", raw, off + 4)[0] / 100.0
        h[i] = struct.unpack_from("<I", raw, off + 8)[0] / 100.0
        l[i] = struct.unpack_from("<I", raw, off + 12)[0] / 100.0
        c[i] = struct.unpack_from("<I", raw, off + 16)[0] / 100.0
    df = pd.DataFrame({"date": dates, "open": o, "high": h, "low": l, "close": c})
    return df[df["date"] > 0].sort_values("date").reset_index(drop=True)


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
        oo, hh, ll, cc = struct.unpack_from("<ffff", raw, off + 4)
        if not (oo > 0 and hh > 0 and ll > 0 and cc > 0):
            continue
        rows.append((d, mins, oo, hh, ll, cc))
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows, columns=["date", "minute", "open", "high", "low", "close"])
    return df.sort_values(["date", "minute"]).reset_index(drop=True)


def to_15min(df5: pd.DataFrame) -> pd.DataFrame:
    tmp = df5.copy()
    tmp["bar_idx"] = tmp.groupby("date").cumcount()
    tmp["bucket"] = tmp["bar_idx"] // 3
    g = tmp.groupby(["date", "bucket"])
    out = pd.DataFrame({
        "date": g["date"].first().values,
        "bucket": g["bucket"].first().values,
        "open": g["open"].first().values,
        "high": g["high"].max().values,
        "low": g["low"].min().values,
        "close": g["close"].last().values,
        "volume": g["volume"].sum().values if "volume" in tmp else 0,
    }).sort_values(["date", "bucket"]).reset_index(drop=True)
    cnt = out.groupby("date").size()
    out = out[out["date"].isin(cnt[cnt == 16].index)].reset_index(drop=True)
    out["bar_idx"] = out.groupby("date").cumcount()
    return out


# ============================================================ 指标

def hj10_series(o: np.ndarray, h: np.ndarray, l: np.ndarray, c: np.ndarray) -> np.ndarray:
    """日线 HJ10（与 formulas/hj.js 一致）。"""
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
    alpha = 2.0 / 14.0
    out = np.full(n, np.nan)
    prev = np.nan
    for i in range(n):
        if not np.isfinite(ratio[i]):
            continue
        prev = ratio[i] if not np.isfinite(prev) else prev + alpha * (ratio[i] - prev)
        out[i] = prev
    return out


def macd_hist(c: np.ndarray) -> np.ndarray:
    """MACD 柱 = (DIF - DEA) * 2。"""
    def ema(arr, n):
        a = 2.0 / (n + 1)
        out = np.full(len(arr), np.nan)
        prev = np.nan
        for i in range(len(arr)):
            v = arr[i]
            if not np.isfinite(v):
                continue
            prev = v if not np.isfinite(prev) else prev + a * (v - prev)
            out[i] = prev
        return out
    dif = ema(c, 12) - ema(c, 26)
    dea = ema(dif, 9)
    return 2.0 * (dif - dea)


def eval_daily_filter(hist: pd.DataFrame, today_h: float, today_l: float,
                      today_c: float):
    """把「今天的临时 bar」接在历史后面，算日线条件。

    返回 (hj10_now, hj10_prev, hj10_ok, hist_now, hist_prev, macd_ok)
    hj10_ok = hj10_now >= hj10_prev  （对应 --daily-hj10-down=false）
    macd_ok = hist_now >= hist_prev  （对应 --daily-macd-down=false）
    """
    if len(hist) < 40:
        return None
    o = hist["open"].to_numpy(dtype=np.float64)
    h = hist["high"].to_numpy(dtype=np.float64)
    l = hist["low"].to_numpy(dtype=np.float64)
    c = hist["close"].to_numpy(dtype=np.float64)

    # 拼接今天的临时 bar
    o2 = np.append(o, today_c)      # 开盘价用不到，随便填
    h2 = np.append(h, today_h)
    l2 = np.append(l, today_l)
    c2 = np.append(c, today_c)

    hj = hj10_series(o2, h2, l2, c2)
    mh = macd_hist(c2)
    n = len(c2)
    if n < 2 or not (np.isfinite(hj[n - 1]) and np.isfinite(hj[n - 2])):
        return None
    if not (np.isfinite(mh[n - 1]) and np.isfinite(mh[n - 2])):
        return None
    return {
        "hj10_now": hj[n - 1], "hj10_prev": hj[n - 2],
        "hj10_ok": bool(hj[n - 1] >= hj[n - 2]),
        "mh_now": mh[n - 1], "mh_prev": mh[n - 2],
        "macd_ok": bool(mh[n - 1] >= mh[n - 2]),
    }


def ma_lookup(bars15: pd.DataFrame, periods=(5, 10, 20, 60)):
    df = bars15.sort_values(["date", "bar_idx"]).reset_index(drop=True)
    for p in periods:
        df[f"ma{p}"] = df["close"].rolling(p, min_periods=p).mean()
    out = {}
    arrays = {p: df[f"ma{p}"].to_numpy() for p in periods}
    for d, grp in df.groupby("date", sort=False):
        lst = [(int(df.at[pos, "bar_idx"]), *(arrays[p][pos] for p in periods))
               for pos in grp.index]
        lst.sort(key=lambda r: r[0])
        out[int(d)] = lst
    return out


# ============================================================ 主流程

def analyze_stock(day: pd.DataFrame, df5: pd.DataFrame):
    """返回每个交易日 × 时点的日线过滤状态。"""
    bars15 = to_15min(df5)
    if len(bars15) < 16 * 5:
        return []
    ma15 = ma_lookup(bars15)

    # 30 分钟：每 2 根 15 分钟聚合成 1 根
    b = bars15.copy()
    b["b30"] = b["bar_idx"] // 2
    g30 = b.groupby(["date", "b30"])
    agg30 = pd.DataFrame({
        "date": g30["date"].first().values,
        "close": g30["close"].last().values,
        "b30": g30["b30"].first().values,
    }).sort_values(["date", "b30"]).reset_index(drop=True)
    agg30["bar_idx"] = agg30["b30"]
    ma30 = ma_lookup(agg30)

    day_dates = day["date"].to_numpy()
    recs = []
    # 只用最近 120 天历史：HJ10 是 EMA(13)，MACD 是 EMA(26)+EMA(9)，
    # 120 天后初始值影响已衰减到 1e-4 以下，可安全截断（提速约 50 倍）
    LOOKBACK = 120
    for date_val, grp in bars15.groupby("date", sort=False):
        d = int(date_val)
        pos = day_dates.searchsorted(d)
        if pos < 60:
            continue
        start = max(0, pos - LOOKBACK)
        hist = day.iloc[start:pos]        # 严格只用前一天及以前
        if len(hist) < 60:
            continue

        closes = grp["close"].to_numpy(dtype=np.float64)
        highs = grp["high"].to_numpy(dtype=np.float64)
        lows = grp["low"].to_numpy(dtype=np.float64)
        idxs = grp["bar_idx"].to_numpy()

        # 收盘状态
        close_eval = eval_daily_filter(hist, highs.max(), lows.min(), closes[-1])
        if close_eval is None:
            continue
        close_pass = close_eval["hj10_ok"] and close_eval["macd_ok"]

        for j in range(len(grp)):
            h_ = highs[: j + 1].max()
            l_ = lows[: j + 1].min()
            c_ = closes[j]
            ev = eval_daily_filter(hist, h_, l_, c_)
            if ev is None:
                continue
            pass_ = ev["hj10_ok"] and ev["macd_ok"]

            # 均线状态
            rows15 = ma15.get(d)
            m15 = None
            if rows15:
                k = bisect.bisect_right([r[0] for r in rows15], int(idxs[j])) - 1
                if k >= 0:
                    m15 = rows15[k]
            rows30 = ma30.get(d)
            m30 = None
            if rows30:
                k = bisect.bisect_right([r[0] for r in rows30], int(idxs[j])) - 1
                if k >= 0:
                    m30 = rows30[k]

            recs.append({
                "date": d, "slot_idx": j, "slot": TIME_LABELS[j],
                "price": c_, "day_high": h_, "day_low": l_,
                "close_price": closes[-1],
                "close_high": highs.max(),
                "hj10_ok": ev["hj10_ok"], "macd_ok": ev["macd_ok"],
                "pass": pass_, "close_pass": close_pass,
                "hj10_now": ev["hj10_now"], "hj10_prev": ev["hj10_prev"],
                "mh_now": ev["mh_now"], "mh_prev": ev["mh_prev"],
                "m15_ma5": m15[1] if m15 else np.nan,
                "m15_ma10": m15[2] if m15 else np.nan,
                "m15_ma20": m15[3] if m15 else np.nan,
                "m15_ma60": m15[4] if m15 else np.nan,
                "m30_ma5": m30[1] if m30 else np.nan,
                "m30_ma10": m30[2] if m30 else np.nan,
                "m30_ma20": m30[3] if m30 else np.nan,
                "m30_ma60": m30[4] if m30 else np.nan,
            })
    return recs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=100)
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
            day_file = dd / f"{f.stem}.day"
            if day_file.exists():
                files.append((f, day_file))
    files.sort(key=lambda x: x[0])
    step = max(1, len(files) // args.limit)
    files = files[::step][: args.limit]

    print(f"准备分析 {len(files)} 只（逐日 × 逐时点算日线条件）…", flush=True)

    all_recs = []
    ok = 0
    for i, (f5, fd) in enumerate(files):
        day = read_day(fd)
        if len(day) < 60:
            continue
        df5 = read_lc5(f5)
        if len(df5) < 48 * 10:
            continue
        try:
            recs = analyze_stock(day, df5)
            if recs:
                for r in recs:
                    r["symbol"] = f5.stem
                all_recs.extend(recs)
                ok += 1
        except Exception as e:
            if ok == 0:
                import traceback
                traceback.print_exc()
                break
        if (i + 1) % 10 == 0:
            print(f"  {i+1}/{len(files)}  成功 {ok}  记录 {len(all_recs):,}", flush=True)

    if not all_recs:
        print("无数据")
        sys.exit(1)

    panel = pd.DataFrame(all_recs)
    print(f"\n成功 {ok} 只，{len(panel):,} 条时点记录\n")

    lines = []
    add = lines.append

    add("=" * 92)
    add("日线过滤条件翻转分析 —— 「盘中信号消失」的真正机制")
    add("=" * 92)
    add(f"标的：{ok}   时点记录：{len(panel):,}")
    add("")
    add("日线条件 = 日线HJ10不下降 AND 日线MACD柱不缩小")
    add("（对应命令里的 --daily-hj10-down=false --daily-macd-down=false）")
    add("")

    # 基准
    add("-" * 92)
    add("【基准】")
    add("-" * 92)
    add(f"  收盘时通过日线条件的比例：{panel.groupby(['symbol','date'])['close_pass'].first().mean()*100:.1f}%")
    add("")

    # 各时点通过率
    add("-" * 92)
    add("【1】各时点「日线条件通过率」 vs 收盘")
    add("-" * 92)
    add(f"{'时点':<8}{'记录数':>9}{'盘中通过率':>12}{'收盘通过率':>12}{'翻转率':>10}")
    rows = []
    for slot in TIME_LABELS:
        g = panel[panel["slot"] == slot]
        if len(g) < 50:
            continue
        intraday = g["pass"].mean() * 100
        close_rate = g["close_pass"].mean() * 100
        flip = ((g["pass"]) & (~g["close_pass"])).mean() * 100
        r = {"时点": slot, "记录数": len(g),
             "盘中通过率%": round(intraday, 1),
             "收盘通过率%": round(close_rate, 1),
             "翻转率%": round(flip, 1)}
        rows.append(r)
        add(f"{slot:<8}{len(g):>9,}{intraday:>11.1f}%{close_rate:>11.1f}%{flip:>9.1f}%")
    add("")
    pd.DataFrame(rows).to_csv(OUT_DIR / "flip_by_slot.csv", index=False, encoding="utf-8-sig")

    # 翻转样本：盘中通过、收盘不通过
    add("-" * 92)
    add("【2】「盘中通过 → 收盘翻转」的样本特征")
    add("-" * 92)
    flip = panel[(panel["pass"]) & (~panel["close_pass"])].copy()
    keep = panel[(panel["pass"]) & (panel["close_pass"])].copy()
    add(f"  翻转样本：{len(flip):,}    保持样本：{len(keep):,}")
    if len(flip) > 0:
        flip["drop_to_close"] = (flip["close_price"] - flip["price"]) / flip["price"] * 100
        flip["peak_to_close"] = (flip["close_price"] - flip["day_high"]) / flip["day_high"] * 100
        add(f"  翻转样本：时点价 → 收盘价 平均变化 {flip['drop_to_close'].mean():+.2f}%")
        add(f"           时点后最高 → 收盘 平均回落 {flip['peak_to_close'].mean():+.2f}%")
        add("")
        add(f"  收盘跌幅分布：")
        for q in [0.1, 0.25, 0.5, 0.75, 0.9]:
            add(f"    P{int(q*100):2d} = {flip['drop_to_close'].quantile(q):+.2f}%")
    add("")

    # 翻转 vs 保持：均线位置对比
    add("-" * 92)
    add("【3】翻转 vs 保持：时点时刻「价格相对均线」偏离（%）")
    add("-" * 92)
    add("正值=价格在均线上方")
    add("")
    add(f"{'均线':<14}{'翻转组':>10}{'保持组':>10}{'差值':>10}  说明")
    ma_cols = ["m15_ma5", "m15_ma10", "m15_ma20", "m15_ma60",
               "m30_ma5", "m30_ma10", "m30_ma20", "m30_ma60"]
    rows = []
    for col in ma_cols:
        sub_f = flip[[col, "price"]].dropna()
        sub_k = keep[[col, "price"]].dropna()
        if len(sub_f) < 50 or len(sub_k) < 50:
            continue
        dev_f = ((sub_f["price"] - sub_f[col]) / sub_f[col] * 100).mean()
        dev_k = ((sub_k["price"] - sub_k[col]) / sub_k[col] * 100).mean()
        diff = dev_f - dev_k
        name = col.replace("m15_", "15分").replace("m30_", "30分").replace("ma", "MA")
        note = "★ 翻转组更靠上（接近阻力）" if diff > 0.3 else (" 翻转组更靠下" if diff < -0.3 else "")
        rows.append({"均线": name, "翻转组偏离%": round(dev_f, 2),
                     "保持组偏离%": round(dev_k, 2), "差值%": round(diff, 2)})
        add(f"{name:<14}{dev_f:>9.2f}%{dev_k:>9.2f}%{diff:>+9.2f}%  {note}")
    add("")
    pd.DataFrame(rows).to_csv(OUT_DIR / "flip_vs_keep_ma.csv", index=False, encoding="utf-8-sig")

    # 关键：按「价格相对上方最近均线的距离」分档
    add("-" * 92)
    add("【4】时点价格距离上方最近均线多远 → 翻转率")
    add("-" * 92)
    tmp = panel[panel["pass"]].copy()
    ma_list = ["m15_ma5", "m15_ma20", "m15_ma60", "m30_ma20", "m30_ma60"]
    def nearest_above(row):
        best = np.inf
        for col in ma_list:
            ma = row[col]
            if np.isfinite(ma) and ma > row["price"]:
                d = (ma - row["price"]) / row["price"] * 100
                if d < best:
                    best = d
        return best if np.isfinite(best) else np.nan
    tmp["upside_ma_dist"] = tmp.apply(nearest_above, axis=1)
    sub = tmp.dropna(subset=["upside_ma_dist"])
    if len(sub) > 200:
        bins = [0, 0.5, 1, 2, 3, 5, 100]
        lbl = ["<0.5%", "0.5~1%", "1~2%", "2~3%", "3~5%", ">5%"]
        add(f"{'距上方最近均线':<16}{'样本':>10}{'翻转率':>10}{'收盘跌幅':>12}")
        for i, lab in enumerate(lbl):
            g = sub[(sub["upside_ma_dist"] > bins[i]) & (sub["upside_ma_dist"] <= bins[i + 1])]
            if len(g) < 30:
                continue
            gd = (g["close_price"] - g["price"]) / g["price"] * 100
            add(f"{lab:<16}{len(g):>10,}{((~g['close_pass']).mean()*100):>9.1f}%{gd.mean():>+11.2f}%")
    add("")

    text = "\n".join(lines)
    out_txt = OUT_DIR / "flip_report.txt"
    out_txt.write_text(text, encoding="utf-8")
    panel.to_parquet(OUT_DIR / "flip_panel.parquet", index=False)

    print(text)
    print(f"\n报告：{out_txt}")


if __name__ == "__main__":
    main()
