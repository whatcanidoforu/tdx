# -*- coding: utf-8 -*-
"""补充分析：用「价格相对各周期均线的偏离」预判日线条件翻转。

输入：output_flip/flip_panel.parquet（由 daily_filter_flip.py 生成）
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).parent
PANEL = HERE / "output_flip" / "flip_panel.parquet"
OUT = HERE / "output_flip"

df = pd.read_parquet(PANEL)
# 只看盘中时点（不看 15:00）
df = df[df["slot"] != "15:00"].copy()
print(f"样本：{len(df):,} 条盘中时点记录\n")

# 只保留「盘中通过日线条件」的 —— 这才是可能出现翻转的
passed = df[df["pass"]].copy()
print(f"其中盘中通过日线条件：{len(passed):,}")
print(f"这批的翻转率：{(~passed['close_pass']).mean()*100:.1f}%\n")

lines = []
add = lines.append
add("=" * 92)
add("预判：用均线偏离度判断「日线条件是否会翻转」")
add("=" * 92)
add(f"样本：{len(passed):,} 条「盘中通过」记录，整体翻转率 {(~passed['close_pass']).mean()*100:.1f}%")
add("")

for col, name in [("m15_ma20", "15分钟 MA20"), ("m15_ma60", "15分钟 MA60"),
                  ("m30_ma20", "30分钟 MA20"), ("m30_ma60", "30分钟 MA60")]:
    sub = passed[[col, "price", "close_pass", "close_price"]].dropna().copy()
    if len(sub) < 500:
        continue
    sub["dev"] = (sub["price"] - sub[col]) / sub[col] * 100

    add("-" * 92)
    add(f"【{name}】时点价格相对该均线的偏离 → 翻转率")
    add("-" * 92)
    add(f"{'偏离区间':<14}{'样本':>10}{'翻转率':>10}{'时点→收盘':>12}")

    bins = [-100, -3, -1, 0, 1, 2, 3, 5, 100]
    lbl = ["<-3%", "-3~-1%", "-1~0%", "0~1%", "1~2%", "2~3%", "3~5%", ">5%"]
    rows = []
    for i, lab in enumerate(lbl):
        g = sub[(sub["dev"] > bins[i]) & (sub["dev"] <= bins[i + 1])]
        if len(g) < 100:
            continue
        flip = (~g["close_pass"]).mean() * 100
        chg = ((g["close_price"] - g["price"]) / g["price"] * 100).mean()
        rows.append({"偏离": lab, "样本": len(g), "翻转率%": round(flip, 1),
                     "时点→收盘%": round(chg, 2)})
        add(f"{lab:<14}{len(g):>10,}{flip:>9.1f}%{chg:>+11.2f}%")
    add("")

    if rows:
        tab = pd.DataFrame(rows)
        tab.to_csv(OUT / f"predict_{col}.csv", index=False, encoding="utf-8-sig")

# 组合：15分MA60 达标 + 时点位置
add("=" * 92)
add("可操作规则：用「15分钟MA60 偏离」过滤，减少信号消失")
add("=" * 92)
sub = passed[["m15_ma60", "price", "close_pass", "slot"]].dropna().copy()
sub["dev"] = (sub["price"] - sub["m15_ma60"]) / sub["m15_ma60"] * 100

for th in [0, 1, 2, 3]:
    g = sub[sub["dev"] > th]
    if len(g) < 100:
        continue
    add(f"  偏离 > {th}%：样本 {len(g):>7,}  翻转率 {(~g['close_pass']).mean()*100:>5.1f}%")
add("")
add(f"  不过滤（全部）：样本 {len(sub):>7,}  翻转率 {(~sub['close_pass']).mean()*100:>5.1f}%")
add("")

# 按时点看：不同时点使用该规则的效果
add("-" * 92)
add("分时点效果：15分MA60 偏离 > 1% 的过滤能力")
add("-" * 92)
add(f"{'时点':<8}{'全部翻转率':>12}{'过滤后翻转率':>14}{'保留比例':>10}")
for slot in ["09:45", "10:00", "10:30", "11:00", "11:30", "13:15", "13:45", "14:00", "14:30", "14:45"]:
    g = sub[sub["slot"] == slot]
    if len(g) < 200:
        continue
    gf = g[g["dev"] > 1.0]
    if len(gf) < 50:
        continue
    add(f"{slot:<8}{((~g['close_pass']).mean()*100):>11.1f}%"
        f"{((~gf['close_pass']).mean()*100):>13.1f}%"
        f"{(len(gf)/len(g)*100):>9.1f}%")
add("")

text = "\n".join(lines)
(OUT / "predict_report.txt").write_text(text, encoding="utf-8")
print(text)
print(f"\n报告：{OUT / 'predict_report.txt'}")
