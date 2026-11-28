# -*- coding: utf-8 -*-
"""澄清：均线偏离度与「实际回落」的关系

问题：我之前用「翻转率」衡量风险，但翻转率 ≠ 回落幅度。
      需要直接看：价格高于 MA60 时，到底会不会回落？

分析维度（都基于「时点 → 收盘」的实际价格变化）：
    1. 收盘价 < 时点价 的比例（有多少比例是跌的）
    2. 跌幅分位数（跌的时候跌多少）
    3. 时点之后是否创新高
    4. 创新高后从最高点回落到收盘多少

输入：output_flip/flip_panel.parquet
"""
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).parent
PANEL = HERE / "output_flip" / "flip_panel.parquet"
OUT = HERE / "output_flip"

df = pd.read_parquet(PANEL)
df = df[df["slot"] != "15:00"].copy()

# 只用「盘中通过日线条件」的（这是实际会看到的信号）
passed = df[df["pass"]].copy()

# 基础派生
passed["to_close"] = (passed["close_price"] - passed["price"]) / passed["price"] * 100
passed["new_high"] = passed["close_high"] > passed["day_high"] * 1.0001
# 从时点之后到全天最高，再回落到收盘
passed["peak_to_close"] = np.where(
    passed["close_high"] > 0,
    (passed["close_price"] - passed["close_high"]) / passed["close_high"] * 100,
    np.nan,
)
# 时点价 → 全天最高（说明之后还涨了多少）
passed["price_to_peak"] = (passed["close_high"] - passed["price"]) / passed["price"] * 100

lines = []
add = lines.append

add("=" * 96)
add("澄清：价格高于 MA60 时，到底会不会「回落」？")
add("=" * 96)
add(f"样本：{len(passed):,} 条「盘中通过日线条件」的时点记录")
add("")
add("两个不同的概念：")
add("  · 翻转率 = 日线 HJ10/MACD 条件是否改变（微小波动即可触发）")
add("  · 回落幅度 = 股价实际跌了多少（这才是钱）")
add("=" * 96)
add("")

for col, name in [("m15_ma60", "15分钟 MA60"), ("m30_ma60", "30分钟 MA60")]:
    sub = passed[[col, "price", "close_price", "close_high", "day_high",
                  "to_close", "peak_to_close", "price_to_peak",
                  "new_high", "close_pass"]].dropna(subset=[col]).copy()
    if len(sub) < 500:
        continue
    sub["dev"] = (sub["price"] - sub[col]) / sub[col] * 100

    add("-" * 96)
    add(f"【{name}】按偏离分档 → 实际价格表现")
    add("-" * 96)
    add(f"{'偏离':<10}{'样本':>8}{'翻转率':>8}{'收盘<时点%':>11}{'平均变化':>10}"
        f"{'跌幅中位':>10}{'创新高%':>9}{'峰值回落':>10}")

    bins = [-100, -3, -1, 0, 1, 2, 3, 5, 100]
    lbl = ["<-3%", "-3~-1%", "-1~0%", "0~1%", "1~2%", "2~3%", "3~5%", ">5%"]
    rows = []
    for i, lab in enumerate(lbl):
        g = sub[(sub["dev"] > bins[i]) & (sub["dev"] <= bins[i + 1])]
        if len(g) < 100:
            continue
        flip = (~g["close_pass"]).mean() * 100
        down_share = (g["to_close"] < 0).mean() * 100
        avg_chg = g["to_close"].mean()
        # 跌幅中位数（只统计下跌的）
        down_only = g[g["to_close"] < 0]["to_close"]
        med_down = down_only.median() if len(down_only) > 0 else np.nan
        new_high = g["new_high"].mean() * 100
        peak_fade = g["peak_to_close"].mean()

        rows.append({"偏离": lab, "样本": len(g), "翻转率%": round(flip, 1),
                     "收盘低于时点%": round(down_share, 1),
                     "平均变化%": round(avg_chg, 2),
                     "跌幅中位%": round(med_down, 2) if np.isfinite(med_down) else None,
                     "时点后创新高%": round(new_high, 1),
                     "峰值到收盘%": round(peak_fade, 2)})
        add(f"{lab:<10}{len(g):>8,}{flip:>7.1f}%{down_share:>10.1f}%"
            f"{avg_chg:>+9.2f}%"
            f"{(f'{med_down:.2f}%' if np.isfinite(med_down) else '—'):>10}"
            f"{new_high:>8.1f}%{peak_fade:>+9.2f}%")
    add("")
    pd.DataFrame(rows).to_csv(OUT / f"real_move_{col}.csv", index=False, encoding="utf-8-sig")

# 关键对比：>1% vs <0% vs 全部
add("=" * 96)
add("直接回答：站在不同位置，收盘时亏钱的概率有多大？")
add("=" * 96)
sub = passed[["m15_ma60", "price", "to_close", "peak_to_close",
              "new_high", "close_pass"]].dropna(subset=["m15_ma60"]).copy()
sub["dev"] = (sub["price"] - sub["m15_ma60"]) / sub["m15_ma60"] * 100

add(f"{'分组':<24}{'样本':>9}{'收盘亏钱%':>11}{'平均变化%':>11}"
    f"{'跌>1%占':>10}{'跌>2%占':>10}{'跌>3%占':>10}")
for lab, mask in [
    ("全部", pd.Series(True, index=sub.index)),
    ("低于 MA60（<0%）", sub["dev"] < 0),
    ("MA60 上方 0~1%", (sub["dev"] >= 0) & (sub["dev"] < 1)),
    ("MA60 上方 1~3%", (sub["dev"] >= 1) & (sub["dev"] < 3)),
    ("MA60 上方 3~5%", (sub["dev"] >= 3) & (sub["dev"] < 5)),
    ("MA60 上方 >5%", sub["dev"] >= 5),
]:
    g = sub[mask]
    if len(g) < 100:
        continue
    add(f"{lab:<24}{len(g):>9,}"
        f"{(g['to_close'] < 0).mean()*100:>10.1f}%"
        f"{g['to_close'].mean():>+10.2f}%"
        f"{(g['to_close'] < -1).mean()*100:>9.1f}%"
        f"{(g['to_close'] < -2).mean()*100:>9.1f}%"
        f"{(g['to_close'] < -3).mean()*100:>9.1f}%")
add("")

# 追高风险：如果价格已经很高，是不是更容易跌？
add("=" * 96)
add("追高风险检查：价格越高，是不是越容易跌？")
add("=" * 96)
add("如果「涨多了要回调」成立，那么偏离越大，收盘亏钱概率应该越高。")
add("")

sub2 = passed[["m15_ma60", "m15_ma20", "price", "to_close", "day_high"]].dropna(subset=["m15_ma60"]).copy()
sub2["dev60"] = (sub2["price"] - sub2["m15_ma60"]) / sub2["m15_ma60"] * 100
# 当日已涨幅（时点价相对全天最高之前的位置不好算，用「时点价 vs MA20」近似短期涨幅）
sub2["dev20"] = (sub2["price"] - sub2["m15_ma20"]) / sub2["m15_ma20"] * 100

add(f"{'15分MA20 偏离':<18}{'样本':>9}{'收盘亏钱%':>11}{'平均变化%':>11}")
bins2 = [-100, 0, 1, 2, 3, 5, 100]
lbl2 = ["<0%", "0~1%", "1~2%", "2~3%", "3~5%", ">5%"]
for i, lab in enumerate(lbl2):
    g = sub2[(sub2["dev20"] > bins2[i]) & (sub2["dev20"] <= bins2[i + 1])]
    if len(g) < 100:
        continue
    add(f"{lab:<18}{len(g):>9,}{(g['to_close'] < 0).mean()*100:>10.1f}%"
        f"{g['to_close'].mean():>+10.2f}%")
add("")

text = "\n".join(lines)
(OUT / "real_move_report.txt").write_text(text, encoding="utf-8")
print(text)
print(f"\n报告：{OUT / 'real_move_report.txt'}")
