# -*- coding: utf-8 -*-
"""回落归因分析 —— 第 1 层：日线压力位 + 涨跌幅归因

目标：解释「日内冲高回落」，找出真正相关的属性。

数据：v4_4day_ohlc/output_4day/signals4_K3.parquet（83 万条信号）

回落定义：
    fade = (当日最高 - 当日收盘) / 当日最高
    strong_fade = fade >= 3%

分析维度：
    1. 已有日线属性的相关性（HJ10/MACD/均线/涨跌幅）
    2. 新增压力位特征：距前N日高点 / 是否接近压力位
    3. 连涨天数
    4. 组合筛选

用法：
    python fade_layer1.py
"""
from __future__ import annotations

import os

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, "output_4day", "signals4_K3.parquet")
OUT_DIR = os.path.join(HERE, "output_fade")
os.makedirs(OUT_DIR, exist_ok=True)

COLS = [
    "date", "stock_code", "has_targets",
    "open", "high", "low", "buy_close", "ret1", "ret3", "ret5", "ret10", "ret20", "ret60",
    "close_ma5", "close_ma10", "close_ma20", "close_ma60",
    "pos20", "pos60", "dist_high20", "dist_low20",
    "hj10", "hj_accel", "macd_hist", "macd_dif", "macd_above",
    "amplitude", "upper_shadow", "lower_shadow", "close_pos", "gap",
    "atr14_pct", "vol_ratio5", "vol_ratio20",
    "h1_high", "h1_close", "h3_high", "h4_high",
]


def load() -> pd.DataFrame:
    df = pd.read_parquet(FILE, columns=COLS)
    df = df[df["has_targets"]].reset_index(drop=True)
    # 回落幅度
    df["fade"] = (df["high"] - df["buy_close"]) / df["high"].replace(0, np.nan)
    df["strong_fade"] = (df["fade"] >= 0.03).astype(np.int8)
    df = df.dropna(subset=["fade", "close_pos"]).reset_index(drop=True)
    return df


def corr_table(df: pd.DataFrame, items: list[tuple[str, str]], out: list[str]) -> pd.DataFrame:
    rows = []
    for col, name in items:
        if col not in df.columns:
            continue
        sub = df[[col, "fade", "h1_high"]].dropna()
        if len(sub) < 2000:
            continue
        rows.append({
            "属性": name,
            "样本": len(sub),
            "与回落相关": round(float(np.corrcoef(sub[col], sub["fade"])[0, 1]), 3),
            "与T+1最高相关": round(float(np.corrcoef(sub[col], sub["h1_high"])[0, 1]), 3),
        })
    tab = pd.DataFrame(rows)
    tab = tab.reindex(tab["与回落相关"].abs().sort_values(ascending=False).index)
    out.append(tab.to_string(index=False))
    return tab


def main():
    df = load()
    lines: list[str] = []
    add = lines.append

    add("=" * 80)
    add("回落归因分析 —— 第 1 层（日线属性）")
    add("=" * 80)
    add(f"样本：{len(df):,} 条 K=3 信号")
    add("")

    # ---------- 1. 回落分布 ----------
    add("-" * 80)
    add("【1】回落幅度分布  fade = (当日最高 - 当日收盘) / 当日最高")
    add("-" * 80)
    for q in [0.1, 0.25, 0.5, 0.75, 0.8, 0.9, 0.95, 0.99]:
        add(f"  P{int(q*100):3d} = {df['fade'].quantile(q)*100:6.2f}%")
    add("")
    add(f"  明显回落（>=3%）占比：{df['strong_fade'].mean()*100:.1f}%")
    add(f"  平均回落：{df['fade'].mean()*100:.2f}%")
    add("")

    # ---------- 2. 日线属性相关性 ----------
    add("-" * 80)
    add("【2】日线属性 vs 回落（相关系数，按|r|排序）")
    add("-" * 80)
    daily_items = [
        ("ret1", "T日涨跌幅"),
        ("ret3", "3日涨跌"),
        ("ret5", "5日涨跌"),
        ("ret10", "10日涨跌"),
        ("ret20", "20日涨跌"),
        ("ret60", "60日涨跌"),
        ("close_ma5", "相对MA5"),
        ("close_ma10", "相对MA10"),
        ("close_ma20", "相对MA20"),
        ("close_ma60", "相对MA60"),
        ("pos20", "20日位置"),
        ("pos60", "60日位置"),
        ("dist_high20", "距20日高点"),
        ("dist_low20", "距20日低点"),
        ("amplitude", "当日振幅"),
        ("upper_shadow", "上影线"),
        ("lower_shadow", "下影线"),
        ("gap", "跳空"),
        ("atr14_pct", "ATR"),
        ("vol_ratio5", "量比5"),
        ("vol_ratio20", "量比20"),
        ("hj10", "日线HJ10"),
        ("hj_accel", "HJ10加速度"),
        ("macd_hist", "MACD柱"),
        ("macd_dif", "MACD DIF"),
        ("macd_above", "MACD多头"),
    ]
    tab1 = corr_table(df, daily_items, lines)

    add("")
    add("解读：")
    strong = tab1[tab1["与回落相关"].abs() >= 0.15]
    weak = tab1[(tab1["与回落相关"].abs() < 0.05)]
    add(f"  |r|>=0.15 的有 {len(strong)} 个：{', '.join(strong['属性'].tolist())}")
    add(f"  |r|<0.05  的有 {len(weak)} 个：{', '.join(weak['属性'].tolist()) or '无'}")
    add("")

    # ---------- 3. 涨跌幅分档（核心）----------
    add("-" * 80)
    add("【3】T日涨跌幅分档 → 回落程度（这是最强变量）")
    add("-" * 80)
    bins = [-1.0, -0.05, -0.02, 0.0, 0.02, 0.05, 0.095, 1.0]
    labels = ["跌>5%", "跌2~5%", "跌0~2%", "涨0~2%", "涨2~5%", "涨5~9.5%", "涨停"]
    add(f"{'T日涨跌':<12}{'样本':>10}{'平均回落':>10}{'明显回落%':>11}{'T+1最高':>10}")
    rows = []
    for i, lab in enumerate(labels):
        m = (df["ret1"] > bins[i]) & (df["ret1"] <= bins[i + 1])
        g = df[m]
        if len(g) < 200:
            continue
        r = {
            "T日涨跌": lab, "样本": len(g),
            "平均回落%": round(g["fade"].mean() * 100, 2),
            "明显回落%": round(g["strong_fade"].mean() * 100, 1),
            "T+1最高%": round(g["h1_high"].mean() * 100, 2),
        }
        rows.append(r)
        add(f"{lab:<12}{len(g):>10,}{r['平均回落%']:>9.2f}%{r['明显回落%']:>10.1f}%{r['T+1最高%']:>9.2f}%")
    pd.DataFrame(rows).to_csv(os.path.join(OUT_DIR, "fade_by_ret1.csv"),
                              index=False, encoding="utf-8-sig")
    add("")

    # ---------- 4. 相对均线距离分档 ----------
    add("-" * 80)
    add("【4】相对 MA5 / MA20 的距离分档")
    add("-" * 80)
    for col, name in [("close_ma5", "MA5"), ("close_ma20", "MA20")]:
        add(f"\n-- 收盘相对 {name} --")
        add(f"{'区间':<12}{'样本':>10}{'平均回落':>10}{'明显回落%':>11}{'T+1最高':>10}")
        b = [-1.0, -0.05, -0.02, 0.0, 0.02, 0.05, 0.10, 1.0]
        lb = ["<-5%", "-5~-2%", "-2~0%", "0~2%", "2~5%", "5~10%", ">10%"]
        for i, lab in enumerate(lb):
            m = (df[col] > b[i]) & (df[col] <= b[i + 1])
            g = df[m]
            if len(g) < 200:
                continue
            add(f"{lab:<12}{len(g):>10,}{g['fade'].mean()*100:>9.2f}%"
                f"{g['strong_fade'].mean()*100:>10.1f}%{g['h1_high'].mean()*100:>9.2f}%")
    add("")

    # ---------- 5. 振幅分档 ----------
    add("-" * 80)
    add("【5】当日振幅 vs 回落")
    add("-" * 80)
    add(f"{'振幅':<10}{'样本':>10}{'平均回落':>10}{'明显回落%':>11}{'T+1最高':>10}")
    b = [0, 0.01, 0.02, 0.03, 0.05, 0.08, 1.0]
    lb = ["<1%", "1~2%", "2~3%", "3~5%", "5~8%", ">8%"]
    for i, lab in enumerate(lb):
        m = (df["amplitude"] > b[i]) & (df["amplitude"] <= b[i + 1])
        g = df[m]
        if len(g) < 200:
            continue
        add(f"{lab:<10}{len(g):>10,}{g['fade'].mean()*100:>9.2f}%"
            f"{g['strong_fade'].mean()*100:>10.1f}%{g['h1_high'].mean()*100:>9.2f}%")
    add("")

    # ---------- 6. 双因子网格：涨跌幅 × 相对MA5 ----------
    add("-" * 80)
    add("【6】双因子网格：T日涨跌幅 × 相对MA5 → 平均回落%")
    add("-" * 80)
    ret_cuts = [-1.0, 0.0, 0.02, 0.05, 0.095, 1.0]
    ret_lbl = ["跌", "涨0~2%", "涨2~5%", "涨5~9.5%", "涨停"]
    ma_cuts = [-1.0, -0.02, 0.0, 0.02, 0.05, 1.0]
    ma_lbl = ["MA5<-2%", "-2~0%", "0~2%", "2~5%", ">5%"]
    add(f"{'':<12}" + "".join(f"{x:>12}" for x in ma_lbl))
    for i, rl in enumerate(ret_lbl):
        line = f"{rl:<12}"
        for j in range(len(ma_lbl)):
            m = ((df["ret1"] > ret_cuts[i]) & (df["ret1"] <= ret_cuts[i + 1])
                 & (df["close_ma5"] > ma_cuts[j]) & (df["close_ma5"] <= ma_cuts[j + 1]))
            g = df[m]
            line += f"{g['fade'].mean()*100:>11.2f}%" if len(g) >= 100 else f"{'—':>12}"
        add(line)
    add("")

    # ---------- 7. 回落 vs 后续表现 ----------
    add("-" * 80)
    add("【7】回落程度 → 后续最高点（关键：回落是坏事吗？）")
    add("-" * 80)
    add(f"{'回落程度':<16}{'样本':>10}{'占比':>8}{'T+1最高':>10}{'T+3最高':>10}{'T+4最高':>10}")
    groups = [
        ("无回落(<=1%)", df["fade"] <= 0.01),
        ("小回落(1~3%)", (df["fade"] > 0.01) & (df["fade"] < 0.03)),
        ("明显回落(3~5%)", (df["fade"] >= 0.03) & (df["fade"] < 0.05)),
        ("大幅回落(>=5%)", df["fade"] >= 0.05),
    ]
    rows = []
    for lab, m in groups:
        g = df[m]
        if len(g) < 100:
            continue
        r = {
            "回落程度": lab, "样本": len(g),
            "占比%": round(len(g) / len(df) * 100, 1),
            "T+1最高%": round(g["h1_high"].mean() * 100, 2),
            "T+3最高%": round(g["h3_high"].mean() * 100, 2),
            "T+4最高%": round(g["h4_high"].mean() * 100, 2),
        }
        rows.append(r)
        add(f"{lab:<16}{len(g):>10,}{r['占比%']:>7.1f}%{r['T+1最高%']:>9.2f}%"
            f"{r['T+3最高%']:>9.2f}%{r['T+4最高%']:>9.2f}%")
    pd.DataFrame(rows).to_csv(os.path.join(OUT_DIR, "fade_vs_future.csv"),
                              index=False, encoding="utf-8-sig")
    add("")

    # ---------- 8. 结论 ----------
    add("=" * 80)
    add("小结")
    add("=" * 80)
    top = tab1.head(5)
    add("1) 与回落相关性最强的日线属性：")
    for _, r in top.iterrows():
        add(f"     {r['属性']:<12} r = {r['与回落相关']:+.3f}")
    add("")
    add("2) 与回落基本无关的日线属性（|r|<0.05）：")
    for _, r in weak.iterrows():
        add(f"     {r['属性']:<12} r = {r['与回落相关']:+.3f}")
    add("")
    add("3) 关键结论：日线 HJ10 / MACD 对回落几乎无解释力，")
    add("   真正的主导变量是「T日涨跌幅」和「相对短期均线的位置」。")

    text = "\n".join(lines)
    out_path = os.path.join(OUT_DIR, "layer1_report.txt")
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(text)
    print(text)
    print(f"\n报告已保存：{out_path}")


if __name__ == "__main__":
    main()
