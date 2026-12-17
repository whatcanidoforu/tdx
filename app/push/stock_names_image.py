"""
生成股票名称图片 —— 多列布局，手机上一屏能看全。

用法（推荐，避免 PowerShell 管道编码问题）：
    python stock_names_image.py <输入json> <输出png>

输入 JSON 格式：
    {"title": "标题", "names": ["名称1", "名称2", ...]}
"""

import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# 中文字体候选（按优先级）
FONT_CANDIDATES = [
    r"C:\Windows\Fonts\msyhbd.ttc",   # 微软雅黑 粗体
    r"C:\Windows\Fonts\msyh.ttc",     # 微软雅黑
    r"C:\Windows\Fonts\simhei.ttf",   # 黑体
    r"C:\Windows\Fonts\simsun.ttc",   # 宋体
]

# 配色
BG_COLOR = (255, 255, 255)
TITLE_COLOR = (33, 33, 33)
NAME_COLOR = (25, 25, 25)
CHASE_COLOR = (200, 40, 40)      # 追高：红色
GRADE_S_COLOR = (200, 130, 0)    # S级（跌幅最大）：金色
STRIPE_COLOR = (246, 248, 251)
ACCENT_COLOR = (68, 114, 196)
FOOTER_COLOR = (140, 140, 140)
SEP_COLOR = (210, 216, 226)      # 15 分钟分组之间的分隔线

# 布局参数
PADDING = 44
TITLE_SIZE = 40
NAME_SIZE = 40
SLOT_SIZE = 32                    # 分组标题（如 "15:00 (4只)"）
ROW_GAP = 16
GROUP_GAP = 18                   # 分组块之间的间距
COL_GAP = 40
FOOTER_SIZE = 26

# 目标：图片高度控制在合理范围，宽度不超过上限
MAX_WIDTH = 1080
MAX_HEIGHT = 1600


def load_font(size):
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
    return ImageFont.load_default()


def text_size(text, font):
    if not text:
        return 0, 0
    bbox = font.getbbox(text)
    return bbox[2] - bbox[0], bbox[3] - bbox[1]


def choose_columns(count):
    """按数量选列数，让版面接近竖向矩形（手机上好看）。"""
    if count <= 6:
        return 1
    if count <= 15:
        return 2
    if count <= 30:
        return 3
    if count <= 48:
        return 4
    if count <= 80:
        return 5
    return 6


def group_by_slot(times, names):
    """按买入时间（HH:MM，15 分钟粒度）分组。

    返回 [(slot, [(index, name), ...]), ...]，slot 按时间倒序（最新在上）。
    times 为空或与 names 等长不足时，返回 None（调用方走旧版平铺布局）。
    """
    if not times:
        return None
    groups = {}
    order = []
    for i, name in enumerate(names):
        t = str(times[i]).strip() if i < len(times) else ""
        # 取时间部分 "YYYY-MM-DD HH:MM" → "HH:MM"
        hm = t.split(" ")[-1] if " " in t else t
        hm = hm[:5]
        if not hm:
            hm = "未知"
        # 对齐到 15 分钟刻：09:35 这种是 K 线结束时间，保留原样即可
        if hm not in groups:
            groups[hm] = []
            order.append(hm)
        groups[hm].append((i, name))
    if len(order) <= 1:
        return None
    order.sort(reverse=True)
    return [(slot, groups[slot]) for slot in order]


def build_display_names(names, grade_s, chase):
    display_names = []
    for i, name in enumerate(names):
        marks = ('★' if grade_s[i] else '') + ('!' if chase[i] else '')
        display_names.append(f"{name}{marks}" if marks else name)
    return display_names


def generate(output_path, title, names, chase=None, grade_s=None, times=None):
    """生成名称图片。

    chase:   与 names 等长的布尔数组，True 表示追高（红色 + ! 标记）
    grade_s: 与 names 等长的布尔数组，True 表示 S 级（跌幅≥2.24%，金色 + ★ 标记）
    times:   与 names 等长的买入时间数组；传入后按 15 分钟分组、组间用横线隔开
    """
    title_font = load_font(TITLE_SIZE)
    name_font = load_font(NAME_SIZE)
    footer_font = load_font(FOOTER_SIZE)

    if chase is None:
        chase = [False] * len(names)
    if len(chase) < len(names):
        chase = list(chase) + [False] * (len(names) - len(chase))
    if grade_s is None:
        grade_s = [False] * len(names)
    if len(grade_s) < len(names):
        grade_s = list(grade_s) + [False] * (len(names) - len(grade_s))

    count = len(names)
    chase_count = sum(1 for c in chase[:count] if c)
    s_count = sum(1 for g in grade_s[:count] if g)
    display_names = build_display_names(names, grade_s, chase)

    # 名称列宽（不含序号）
    name_w = 0
    name_h = 0
    for name in display_names:
        w, h = text_size(name, name_font)
        name_w = max(name_w, w)
        name_h = max(name_h, h)
    if name_h == 0:
        name_h = NAME_SIZE
    index_w, _ = text_size(f"{count}.", name_font)

    title_w, title_h = text_size(title, title_font)
    footer_text = f"HJ10 底背离 · 共 {count} 只"
    notes = []
    if s_count > 0:
        notes.append(f"S级 {s_count} 只（标★：跌幅≥2.24% 且 连涨1天）")
    if chase_count > 0:
        notes.append(f"追高 {chase_count} 只（标!）")
    if notes:
        footer_text += "　" + "　".join(notes)
    footer_w, footer_h = text_size(footer_text, footer_font)

    groups = group_by_slot(times, names)

    # ---------- 按 15 分钟分组布局 ----------
    if groups:
        slot_font = load_font(SLOT_SIZE)
        max_group = max(len(items) for _, items in groups)
        # 每组的列数：让组内尽量 1~2 行显示完
        # （用户要的是「每 15 分钟一行」；同组人太多时最多 2 行）
        columns = max(1, min(5, math.ceil(max_group / 2)))
        for _, items in groups:
            for i, _ in items:
                w, _ = text_size(display_names[i], name_font)
                name_w = max(name_w, w)
        cell_w = index_w + 10 + name_w

        content_w = max(
            columns * cell_w + (columns - 1) * COL_GAP,
            title_w,
            footer_w,
            220,  # 至少放得下 "15:00 (12只)" 这行
        )
        width = content_w + PADDING * 2

        slot_h = 0
        for label in [f"{s} ({len(items)}只)" for s, items in groups]:
            _, h = text_size(label, slot_font)
            slot_h = max(slot_h, h)
        if slot_h == 0:
            slot_h = SLOT_SIZE

        row_h = name_h + ROW_GAP
        body_h = 0
        for _, items in groups:
            rows_in_group = math.ceil(len(items) / columns)
            body_h += slot_h + 6 + rows_in_group * row_h + GROUP_GAP
        height = PADDING * 2 + title_h + 16 + 3 + 24 + body_h + 20 + footer_h

        img = Image.new("RGB", (width, height), BG_COLOR)
        draw = ImageDraw.Draw(img)

        y = PADDING
        draw.text((PADDING, y), title, font=title_font, fill=TITLE_COLOR)
        y += title_h + 16
        draw.line([(PADDING, y), (width - PADDING, y)], fill=ACCENT_COLOR, width=3)
        y += 3 + 24

        for gi, (slot, items) in enumerate(groups):
            # 分组标题：时间 + 数量
            label = f"{slot} ({len(items)}只)"
            draw.text((PADDING, y), label, font=slot_font, fill=ACCENT_COLOR)
            y += slot_h + 6

            # 该组内的多列网格
            for k, (idx, _) in enumerate(items):
                col = k % columns
                row = k // columns
                x = PADDING + col * (cell_w + COL_GAP)
                cy = y + row * row_h
                if row % 2 == 1:
                    draw.rectangle(
                        [x - 8, cy - 5, x + cell_w + 8, cy + name_h + 5],
                        fill=STRIPE_COLOR,
                    )
                draw.text((x, cy), f"{idx + 1}.", font=name_font, fill=(170, 170, 170))
                if grade_s[idx]:
                    color = GRADE_S_COLOR
                elif chase[idx]:
                    color = CHASE_COLOR
                else:
                    color = NAME_COLOR
                draw.text((x + index_w + 10, cy), display_names[idx], font=name_font, fill=color)

            y += math.ceil(len(items) / columns) * row_h
            # 组间分隔线（最后一组不画）
            if gi < len(groups) - 1:
                sep_y = y + GROUP_GAP // 2
                draw.line(
                    [(PADDING, sep_y), (width - PADDING, sep_y)],
                    fill=SEP_COLOR,
                    width=2,
                )
            y += GROUP_GAP

        draw.text((PADDING, y), footer_text, font=footer_font, fill=FOOTER_COLOR)

        if height > MAX_HEIGHT or width > MAX_WIDTH:
            ratio = min(MAX_WIDTH / width, MAX_HEIGHT / height, 1.0)
            new_size = (int(width * ratio), int(height * ratio))
            img = img.resize(new_size, Image.LANCZOS)
            width, height = new_size

        img.save(output_path, "PNG", optimize=True)
        return width, height

    # ---------- 旧版平铺布局（没有给 times 时） ----------
    columns = choose_columns(count)
    rows = max(1, math.ceil(count / columns)) if count else 1
    cell_w = index_w + 10 + name_w
    content_w = max(
        columns * cell_w + (columns - 1) * COL_GAP,
        title_w,
        footer_w,
    )
    width = content_w + PADDING * 2

    row_h = name_h + ROW_GAP
    height = PADDING * 2 + title_h + 16 + 3 + 24 + rows * row_h + 20 + footer_h

    img = Image.new("RGB", (width, height), BG_COLOR)
    draw = ImageDraw.Draw(img)

    y = PADDING
    draw.text((PADDING, y), title, font=title_font, fill=TITLE_COLOR)
    y += title_h + 16

    # 标题下强调线
    draw.line([(PADDING, y), (width - PADDING, y)], fill=ACCENT_COLOR, width=3)
    y += 3 + 24

    # 多列布局：先按行再按列填充（横向优先，读起来更顺）
    for i, name in enumerate(names):
        col = i % columns
        row = i // columns
        x = PADDING + col * (cell_w + COL_GAP)
        cy = y + row * row_h

        # 斑马纹
        if row % 2 == 1:
            draw.rectangle(
                [x - 8, cy - 5, x + cell_w + 8, cy + name_h + 5],
                fill=STRIPE_COLOR,
            )

        # 序号（灰色小字）
        index_text = f"{i + 1}."
        draw.text((x, cy), index_text, font=name_font, fill=(170, 170, 170))
        # 名称：S级金色，追高红色，普通黑色（S级优先）
        if grade_s[i]:
            color = GRADE_S_COLOR
        elif chase[i]:
            color = CHASE_COLOR
        else:
            color = NAME_COLOR
        draw.text((x + index_w + 10, cy), display_names[i], font=name_font, fill=color)

    y += rows * row_h + 20
    draw.text((PADDING, y), footer_text, font=footer_font, fill=FOOTER_COLOR)

    # 超过高度上限时等比缩小，避免手机上要滑很久
    if height > MAX_HEIGHT or width > MAX_WIDTH:
        ratio = min(MAX_WIDTH / width, MAX_HEIGHT / height, 1.0)
        new_size = (int(width * ratio), int(height * ratio))
        img = img.resize(new_size, Image.LANCZOS)
        width, height = new_size

    img.save(output_path, "PNG", optimize=True)
    return width, height


def main():
    if len(sys.argv) < 3:
        print("usage: python stock_names_image.py <input.json> <output.png>", file=sys.stderr)
        sys.exit(1)

    input_path = sys.argv[1]
    output_path = sys.argv[2]

    with open(input_path, encoding="utf-8") as f:
        data = json.load(f)

    names = data.get("names", [])
    chase = data.get("chase") or [False] * len(names)
    grade_s = data.get("grade_s") or [False] * len(names)
    times = data.get("times") or []
    width, height = generate(
        output_path,
        data.get("title", "Stock Names"),
        names,
        chase,
        grade_s,
        times,
    )
    chase_count = sum(1 for c in chase[: len(names)] if c)
    s_count = sum(1 for g in grade_s[: len(names)] if g)
    print(f"OK {output_path} {width}x{height} {len(names)} names (S {s_count}, chase {chase_count})")


if __name__ == "__main__":
    main()
