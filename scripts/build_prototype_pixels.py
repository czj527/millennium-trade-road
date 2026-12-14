#!/usr/bin/env python3
"""Pixel-art quantization & matting pipeline + crisp procedural desk/map/item builder.

Demonstrates ART_BIBLE v3.0:
- Exact integer pixel grid (zero mixels)
- Curated 2000s "Tungsten & Green Train" indexed palette (<= 32 / 24 colors)
- Ordered 4x4 Bayer dithering (zero noisy AI grain or smooth anti-aliased gradients)
- Clean background removal + 1px dark-ink pixel outline for character portraits
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
PIXEL_DIR = ROOT / "godot" / "assets" / "pixel"
DESK_TEX_DIR = ROOT / "godot" / "assets" / "models" / "desk_2000" / "textures"

SCENE_SRC = ROOT / "public" / "assets" / "scenes" / "era-2000-dusk.webp"
PORTRAIT_SRC = ROOT / "public" / "assets" / "portraits" / "merchant-2000.webp"

# Curated 2000s "Tungsten & Green Train" indexed palette
PAL = {
    "ink": (27, 25, 28, 255),
    "ink_soft": (52, 46, 48, 255),
    "wood_dark": (49, 32, 24, 255),
    "wood_mid": (74, 49, 35, 255),
    "wood_light": (98, 67, 47, 255),
    "wood_hi": (122, 87, 61, 255),
    "paper_hi": (236, 228, 209, 255),
    "paper_mid": (222, 212, 189, 255),
    "paper_shd": (196, 184, 158, 255),
    "paper_fold": (166, 153, 129, 255),
    "rail_dark": (30, 62, 52, 255),
    "rail_mid": (45, 94, 76, 255),
    "rail_light": (72, 128, 104, 255),
    "ledger_dark": (32, 52, 74, 255),
    "ledger_mid": (48, 76, 106, 255),
    "ledger_hi": (72, 104, 136, 255),
    "seal_red": (182, 66, 50, 255),
    "seal_dark": (136, 44, 34, 255),
    "amber_hi": (244, 198, 114, 255),
    "amber_mid": (222, 162, 78, 255),
    "amber_dark": (166, 112, 48, 255),
    "water_deep": (68, 96, 116, 255),
    "water_mid": (92, 124, 142, 255),
    "water_hi": (126, 156, 168, 255),
    "hill_dark": (108, 122, 86, 255),
    "hill_mid": (140, 152, 108, 255),
    "hill_light": (176, 182, 134, 255),
    "plain_mid": (208, 202, 168, 255),
    "plain_hi": (224, 217, 186, 255),
    "road_red": (178, 86, 62, 255),
    "phone_dark": (38, 42, 46, 255),
    "phone_mid": (62, 68, 74, 255),
    "phone_hi": (92, 99, 106, 255),
    "lcd_bg": (143, 176, 124, 255),
    "lcd_ink": (34, 52, 34, 255),
    "trans": (0, 0, 0, 0),
}

# 28-color curated dusk cinema palette for pixelizing 2000 town scenes (warm tungsten + wet teal)
SCENE_PALETTE_28 = [
    (22, 24, 28), (36, 40, 44), (54, 60, 64), (76, 84, 86),
    (104, 112, 110), (138, 144, 138), (174, 178, 166), (212, 210, 194),
    (238, 232, 214), (32, 54, 52), (48, 78, 72), (72, 106, 94),
    (108, 136, 120), (46, 36, 30), (76, 56, 44), (112, 82, 62),
    (152, 112, 80), (192, 146, 98), (228, 184, 116), (246, 214, 146),
    (68, 42, 38), (118, 56, 46), (168, 76, 58), (64, 82, 98),
    (96, 118, 132), (134, 152, 160), (168, 144, 118), (124, 102, 84),
]

# 22-color portrait palette (grounded 2000s skin tones + faded blue denim + warm cream enamel mug)
PORTRAIT_PALETTE_22 = [
    (26, 24, 28), (44, 42, 46), (68, 66, 70), (96, 94, 94),
    (44, 58, 72), (66, 84, 100), (92, 112, 128), (122, 140, 152),
    (158, 168, 174), (108, 74, 58), (144, 102, 78), (178, 132, 102),
    (208, 164, 132), (232, 194, 162), (244, 218, 192), (162, 148, 132),
    (194, 184, 166), (222, 214, 196), (240, 234, 218), (146, 62, 48),
    (186, 86, 64), (72, 92, 84),
]

BAYER4 = (
    (0, 8, 2, 10),
    (12, 4, 14, 6),
    (3, 11, 1, 9),
    (15, 7, 13, 5),
)


def bayer2(x: int, y: int) -> float:
    return ((0, 2), (3, 1))[y & 1][x & 1] / 4.0


def quantize_ordered_bayer(
    src_rgba: Image.Image, palette: list[tuple[int, int, int]], dither_strength: float = 18.0
) -> Image.Image:
    """Map an RGBA image cleanly onto a fixed palette with crisp 4x4 ordered Bayer dithering."""
    w, h = src_rgba.size
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sp = src_rgba.load()
    op = out.load()

    for y in range(h):
        for x in range(w):
            r, g, b, a = sp[x, y]
            if a < 128:
                op[x, y] = (0, 0, 0, 0)
                continue
            b_off = ((BAYER4[y & 3][x & 3] / 16.0) - 0.5) * dither_strength
            rr = r + b_off
            gg = g + b_off
            bb = b + b_off
            best = palette[0]
            best_d = 1e18
            for pr, pg, pb in palette:
                # Perceptual RGB distance
                dr = rr - pr
                dg = gg - pg
                db = bb - pb
                dist = 0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db
                if dist < best_d:
                    best_d = dist
                    best = (pr, pg, pb)
            op[x, y] = (best[0], best[1], best[2], 255)
    return out


def build_desk_textures() -> None:
    DESK_TEX_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Weathered wooden tabletop (256x128 pixel art planks)
    w, h = 256, 128
    img = Image.new("RGBA", (w, h), PAL["wood_mid"])
    px = img.load()
    for y in range(h):
        plank_idx = y // 32
        is_seam = (y % 32 == 0) or (y % 32 == 31)
        for x in range(w):
            if is_seam:
                px[x, y] = PAL["wood_dark"]
                continue
            wave = math.sin((x * 0.065) + plank_idx * 1.9 + math.sin(y * 0.35) * 1.4)
            knot = math.hypot((x - (56 + plank_idx * 53) % 220) * 0.6, (y % 32) - 16)
            v = wave * 0.5 + 0.5
            if knot < 6.0:
                px[x, y] = PAL["wood_dark"] if knot < 2.8 else PAL["wood_mid"]
            elif v < 0.28 + bayer2(x, y) * 0.12:
                px[x, y] = PAL["wood_dark"]
            elif v > 0.78 + bayer2(x, y) * 0.10:
                px[x, y] = PAL["wood_hi"]
            elif v > 0.54:
                px[x, y] = PAL["wood_light"]
            else:
                px[x, y] = PAL["wood_mid"]
        joint_x = (78 + plank_idx * 91) % 230 + 12
        px[joint_x, y] = PAL["wood_dark"]
    img.save(DESK_TEX_DIR / "desk_wood.png")

    # 2. Stitched Blue Cloth Ledger Cover (128x128)
    cw, ch = 128, 128
    cov = Image.new("RGBA", (cw, ch), PAL["ledger_mid"])
    cpx = cov.load()
    for y in range(ch):
        for x in range(cw):
            if (x + y) % 4 == 0 and (x % 2 == 0):
                cpx[x, y] = PAL["ledger_hi"]
            elif (x - y) % 6 == 0:
                cpx[x, y] = PAL["ledger_dark"]
    d = ImageDraw.Draw(cov)
    d.rectangle([0, 0, 14, ch - 1], fill=PAL["ledger_dark"])
    d.line([15, 0, 15, ch - 1], fill=PAL["ink"])
    for sy in (20, 48, 78, 106):
        d.line([0, sy, 14, sy], fill=PAL["paper_hi"])
        d.line([14, sy - 6, 14, sy + 6], fill=PAL["paper_mid"])
    d.rectangle([78, 18, 108, 92], fill=PAL["paper_hi"], outline=PAL["ink"])
    d.rectangle([80, 20, 106, 90], outline=PAL["seal_red"])
    for by in range(28, 78, 6):
        bw = 10 if (by % 12 == 4) else 14
        d.rectangle([93 - bw // 2, by, 93 + bw // 2, by + 2], fill=PAL["ink"])
    d.rectangle([89, 78, 97, 86], fill=PAL["seal_red"])
    d.point((91, 80), fill=PAL["paper_hi"])
    d.point((95, 84), fill=PAL["paper_hi"])
    cov.save(DESK_TEX_DIR / "ledger_cover.png")

    # 3. Folded Road Atlas Cover (128x128)
    mc = Image.new("RGBA", (128, 128), PAL["paper_mid"])
    md = ImageDraw.Draw(mc)
    md.rectangle([0, 0, 127, 127], fill=PAL["paper_mid"], outline=PAL["ink"])
    md.rectangle([4, 4, 123, 123], fill=PAL["paper_hi"], outline=PAL["rail_dark"])
    md.rectangle([6, 6, 121, 30], fill=PAL["rail_mid"])
    md.rectangle([6, 28, 121, 30], fill=PAL["amber_mid"])
    md.rectangle([16, 42, 111, 104], fill=PAL["plain_hi"], outline=PAL["paper_fold"])
    for x in range(18, 110):
        ry = int(76 + math.sin(x * 0.09) * 10)
        md.line([x, ry, x, ry + 2], fill=PAL["water_mid"])
        hy = int(60 - math.cos(x * 0.07) * 8)
        md.point((x, hy), fill=PAL["road_red"])
        md.point((x, hy + 1), fill=PAL["road_red"])
    for tx, ty in ((32, 62), (58, 52), (86, 64), (98, 54)):
        md.rectangle([tx - 2, ty - 2, tx + 2, ty + 2], fill=PAL["seal_red"], outline=PAL["ink"])
    md.line([63, 0, 63, 127], fill=PAL["paper_fold"])
    md.line([0, 63, 127, 63], fill=PAL["paper_fold"])
    mc.save(DESK_TEX_DIR / "map_cover.png")

    # 4. 2000 Feature Phone Casing & Keypad (64x128)
    ph = Image.new("RGBA", (64, 128), PAL["phone_mid"])
    pd = ImageDraw.Draw(ph)
    pd.rectangle([0, 0, 63, 127], fill=PAL["phone_mid"], outline=PAL["phone_dark"])
    pd.rectangle([3, 3, 60, 124], fill=PAL["phone_hi"], outline=PAL["phone_dark"])
    for sx in range(22, 42, 4):
        pd.rectangle([sx, 8, sx + 1, 11], fill=PAL["ink"])
    pd.rectangle([8, 16, 55, 62], fill=PAL["phone_dark"], outline=PAL["ink"])
    pd.rectangle([11, 19, 52, 59], fill=PAL["lcd_bg"])
    pd.rectangle([10, 67, 24, 73], fill=PAL["rail_mid"], outline=PAL["ink"])
    pd.rectangle([39, 67, 53, 73], fill=PAL["seal_red"], outline=PAL["ink"])
    pd.rectangle([26, 66, 37, 75], fill=PAL["phone_dark"], outline=PAL["ink"])
    for r in range(4):
        for c in range(3):
            kx = 10 + c * 16
            ky = 80 + r * 10
            pd.rectangle([kx, ky, kx + 11, ky + 6], fill=PAL["paper_shd"], outline=PAL["ink"])
            pd.rectangle([kx + 1, ky + 1, kx + 10, ky + 2], fill=PAL["paper_hi"])
    ph.save(DESK_TEX_DIR / "phone_body.png")

    # 5. Enamel Mug (64x64)
    mg = Image.new("RGBA", (64, 64), PAL["paper_hi"])
    mgd = ImageDraw.Draw(mg)
    mgd.rectangle([0, 0, 63, 5], fill=PAL["ledger_dark"])
    mgd.rectangle([0, 58, 63, 63], fill=PAL["paper_shd"])
    mgd.rectangle([0, 24, 63, 27], fill=PAL["seal_red"])
    mgd.rectangle([0, 30, 63, 31], fill=PAL["seal_red"])
    mgd.rectangle([18, 42, 23, 46], fill=PAL["ink_soft"])
    mgd.rectangle([19, 43, 22, 45], fill=PAL["ink"])
    mg.save(DESK_TEX_DIR / "enamel_mug.png")

    # 6. Vintage Bus Ticket Stub (64x32)
    tk = Image.new("RGBA", (64, 32), PAL["paper_hi"])
    tkd = ImageDraw.Draw(tk)
    tkd.rectangle([0, 0, 63, 31], fill=PAL["paper_hi"], outline=PAL["seal_red"])
    tkd.rectangle([3, 3, 60, 8], fill=PAL["seal_red"])
    for ly in (13, 18, 23):
        tkd.line([6, ly, 42, ly], fill=PAL["ink_soft"])
    tkd.rectangle([46, 12, 57, 25], outline=PAL["seal_red"])
    tk.save(DESK_TEX_DIR / "bus_ticket.png")


def build_pixel_grand_map() -> None:
    """Render a crisp 640x360 pixel-art topographic map of the Zhe-Wan-Gan 10-town corridor."""
    out_dir = PIXEL_DIR / "map"
    out_dir.mkdir(parents=True, exist_ok=True)
    w, h = 640, 360
    img = Image.new("RGBA", (w, h), PAL["plain_hi"])
    px = img.load()

    lon_min, lon_max = 114.6, 122.4
    lat_min, lat_max = 27.6, 31.8

    def to_xy(lon: float, lat: float) -> tuple[int, int]:
        u = (lon - lon_min) / (lon_max - lon_min)
        v = 1.0 - (lat - lat_min) / (lat_max - lat_min)
        return int(round(u * (w - 1))), int(round(v * (h - 1)))

    for y in range(h):
        lat = lat_max - (y / (h - 1)) * (lat_max - lat_min)
        for x in range(w):
            lon = lon_min + (x / (w - 1)) * (lon_max - lon_min)

            # East China Sea + Hangzhou Bay coast
            bay_indent = 0.85 * math.exp(-((lat - 30.25) / 0.42) ** 2)
            coast_lon = 121.85 - bay_indent - 0.25 * (30.5 - lat) + 0.18 * math.sin(lat * 4.5)
            if lon > coast_lon:
                dist = lon - coast_lon
                if dist < 0.12:
                    px[x, y] = PAL["water_hi"]
                elif dist < 0.45 + bayer2(x, y) * 0.18:
                    px[x, y] = PAL["water_mid"]
                else:
                    px[x, y] = PAL["water_deep"]
                continue

            # Organic Poyang Lake (116.30, 29.15) & Taihu Lake (120.18, 31.22)
            poyang_r = math.hypot((lon - 116.30) / 0.22, (lat - 29.15) / 0.28) + 0.22 * math.sin(lat * 18 + lon * 11)
            taihu_r = math.hypot((lon - 120.18) / 0.26, (lat - 31.22) / 0.18) + 0.18 * math.cos(lon * 16 - lat * 12)
            if poyang_r < 0.88 or taihu_r < 0.85:
                edge = (poyang_r > 0.72 and poyang_r < 0.88) or (taihu_r > 0.68 and taihu_r < 0.85)
                px[x, y] = PAL["water_deep"] if edge else PAL["water_mid"]
                continue

            # Mountain topography (Huangshan, Wuyi, Zhe-Zhong hills, Lushan/Mufu)
            elev = 0.0
            elev += 0.96 * math.exp(-(((lon - 118.2) / 0.95) ** 2 + ((lat - 29.9) / 0.65) ** 2))
            elev += 0.92 * math.exp(-(((lon - 118.3) / 1.15) ** 2 + ((lat - 28.0) / 0.72) ** 2))
            elev += 0.75 * math.exp(-(((lon - 120.3) / 0.85) ** 2 + ((lat - 28.9) / 0.68) ** 2))
            elev += 0.68 * math.exp(-(((lon - 115.6) / 0.75) ** 2 + ((lat - 29.4) / 0.60) ** 2))
            elev += 0.18 * math.sin(lon * 3.8 + lat * 2.4) * math.cos(lat * 4.1 - lon * 1.9)

            dither = bayer2(x, y) * 0.11
            if elev > 0.72 + dither:
                px[x, y] = PAL["hill_dark"]
            elif elev > 0.44 + dither:
                px[x, y] = PAL["hill_mid"]
            elif elev > 0.24 + dither:
                px[x, y] = PAL["hill_light"]
            elif elev > 0.06 + dither:
                px[x, y] = PAL["plain_mid"]
            else:
                px[x, y] = PAL["plain_hi"]

            if x % 80 == 0 or y % 60 == 0:
                if (x + y) % 2 == 0:
                    px[x, y] = PAL["paper_fold"]

    d = ImageDraw.Draw(img)

    # Rivers with crisp 2-tone banks
    yangtze = [
        (114.6, 29.85), (115.3, 29.78), (116.0, 29.72), (116.65, 30.12),
        (117.3, 30.65), (118.2, 31.25), (118.9, 31.80),
    ]
    y_pts = [to_xy(lo, la) for lo, la in yangtze]
    d.line(y_pts, fill=PAL["water_deep"], width=5)
    d.line(y_pts, fill=PAL["water_mid"], width=3)

    qiantang = [(121.0, 30.25), (120.2, 30.22), (119.6, 29.65), (119.3, 29.15), (118.85, 28.95)]
    d.line([to_xy(lo, la) for lo, la in qiantang], fill=PAL["water_deep"], width=4)
    d.line([to_xy(lo, la) for lo, la in qiantang], fill=PAL["water_mid"], width=2)

    gan = [(115.6, 27.6), (115.88, 28.68), (116.25, 29.12), (116.18, 29.68)]
    d.line([to_xy(lo, la) for lo, la in gan], fill=PAL["water_deep"], width=4)
    d.line([to_xy(lo, la) for lo, la in gan], fill=PAL["water_mid"], width=2)

    # Pixel mountain range peaks + tiny pixel pine clusters
    peaks = [
        (118.18, 30.12), (118.45, 29.85), (117.85, 29.65),
        (118.25, 28.05), (118.75, 28.18), (117.70, 28.08),
        (120.35, 28.92), (120.68, 28.65), (115.62, 29.55),
    ]
    for lo, la in peaks:
        mx, my = to_xy(lo, la)
        d.polygon([(mx, my - 8), (mx - 10, my + 4), (mx + 10, my + 4)], fill=PAL["hill_dark"])
        d.polygon([(mx, my - 8), (mx - 10, my + 4), (mx - 1, my + 4)], fill=PAL["hill_mid"])
        d.line([(mx - 10, my + 4), (mx, my - 8), (mx + 10, my + 4)], fill=PAL["ink_soft"])
        # Tiny snow/mist cap pixel
        d.point((mx, my - 6), fill=PAL["paper_hi"])
        d.point((mx - 1, my - 5), fill=PAL["paper_hi"])

    # Outer vintage atlas paper frame
    d.rectangle([0, 0, w - 1, h - 1], outline=PAL["ink"])
    d.rectangle([2, 2, w - 3, h - 3], outline=PAL["rail_dark"])
    img.save(out_dir / "zhe_wan_gan_base.png")

    # Pixel van sprite (20x12)
    van = Image.new("RGBA", (20, 12), PAL["trans"])
    vd = ImageDraw.Draw(van)
    vd.rectangle([1, 2, 17, 9], fill=PAL["paper_hi"], outline=PAL["ink"])
    vd.rectangle([14, 4, 18, 9], fill=PAL["paper_hi"], outline=PAL["ink"])
    vd.rectangle([2, 6, 17, 7], fill=PAL["rail_mid"])
    vd.rectangle([4, 3, 7, 5], fill=PAL["water_hi"])
    vd.rectangle([9, 3, 12, 5], fill=PAL["water_hi"])
    vd.rectangle([14, 4, 17, 6], fill=PAL["amber_hi"])
    vd.rectangle([4, 9, 6, 11], fill=PAL["ink"])
    vd.rectangle([13, 9, 15, 11], fill=PAL["ink"])
    vd.point((5, 10), fill=PAL["paper_shd"])
    vd.point((14, 10), fill=PAL["paper_shd"])
    van.save(out_dir / "van_2000.png")


def build_pixel_items() -> None:
    out_dir = PIXEL_DIR / "items"
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Yiwu Woven Bag
    bag = Image.new("RGBA", (24, 24), PAL["trans"])
    d = ImageDraw.Draw(bag)
    d.rectangle([4, 7, 19, 20], fill=PAL["paper_hi"], outline=PAL["ink"])
    for x in range(6, 19, 3):
        d.line([x, 8, x, 19], fill=PAL["seal_red"] if x % 2 == 0 else PAL["ledger_mid"])
    d.line([5, 11, 18, 11], fill=PAL["ledger_dark"])
    d.line([5, 16, 18, 16], fill=PAL["seal_red"])
    d.arc([7, 2, 16, 11], 180, 360, fill=PAL["ink"])
    d.arc([8, 3, 15, 10], 180, 360, fill=PAL["ledger_mid"])
    bag.save(out_dir / "yiwu_sundries.png")

    # 2. Jingdezhen Porcelain
    vase = Image.new("RGBA", (24, 24), PAL["trans"])
    d = ImageDraw.Draw(vase)
    d.polygon(
        [(9, 3), (14, 3), (13, 8), (17, 12), (16, 19), (14, 21), (9, 21), (7, 19), (6, 12), (10, 8)],
        fill=PAL["paper_hi"],
        outline=PAL["ink"],
    )
    d.rectangle([10, 4, 13, 5], fill=PAL["ledger_mid"])
    d.rectangle([8, 12, 15, 15], fill=PAL["ledger_mid"])
    d.rectangle([9, 13, 14, 14], fill=PAL["paper_hi"])
    d.point((10, 13), fill=PAL["ledger_dark"])
    d.point((13, 13), fill=PAL["ledger_dark"])
    d.line([14, 10, 15, 17], fill=PAL["paper_shd"])
    vase.save(out_dir / "jingdezhen_porcelain.png")

    # 3. Huangshan Spring Tea Tin
    tea = Image.new("RGBA", (24, 24), PAL["trans"])
    d = ImageDraw.Draw(tea)
    d.rectangle([6, 6, 17, 20], fill=PAL["rail_mid"], outline=PAL["ink"])
    d.rectangle([7, 4, 16, 6], fill=PAL["amber_mid"], outline=PAL["ink"])
    d.rectangle([8, 10, 15, 16], fill=PAL["paper_hi"], outline=PAL["rail_dark"])
    d.line([10, 12, 13, 12], fill=PAL["seal_red"])
    d.line([10, 14, 13, 14], fill=PAL["ink"])
    tea.save(out_dir / "spring_tea.png")

    # 4. County Honey Peach
    peach = Image.new("RGBA", (24, 24), PAL["trans"])
    d = ImageDraw.Draw(peach)
    d.ellipse([5, 7, 18, 20], fill=PAL["amber_hi"], outline=PAL["ink"])
    d.ellipse([8, 7, 18, 17], fill=PAL["seal_red"])
    d.ellipse([6, 9, 14, 18], fill=PAL["amber_mid"])
    d.polygon([(11, 7), (15, 3), (18, 6), (13, 8)], fill=PAL["rail_light"], outline=PAL["ink"])
    peach.save(out_dir / "county_peach.png")

    # 5. Cassette Walkman
    walk = Image.new("RGBA", (24, 24), PAL["trans"])
    d = ImageDraw.Draw(walk)
    d.rectangle([5, 5, 18, 20], fill=PAL["phone_hi"], outline=PAL["ink"])
    d.rectangle([7, 8, 16, 14], fill=PAL["phone_dark"], outline=PAL["ink"])
    d.rectangle([9, 10, 10, 12], fill=PAL["paper_hi"])
    d.rectangle([13, 10, 14, 12], fill=PAL["paper_hi"])
    d.rectangle([7, 16, 16, 18], fill=PAL["ledger_mid"])
    d.point((15, 7), fill=PAL["seal_red"])
    walk.save(out_dir / "walkman_2000.png")


def build_pixel_town_and_portrait() -> None:
    """Pixelize high-craft reference compositions onto exact integer pixel grids & fixed palettes."""
    town_dir = PIXEL_DIR / "towns"
    port_dir = PIXEL_DIR / "portraits"
    town_dir.mkdir(parents=True, exist_ok=True)
    port_dir.mkdir(parents=True, exist_ok=True)

    # 1. Town Scene: 320x180 true pixel pass -> 2x NEAREST -> 640x360 (<= 28 colors, crisp 2px grid)
    with Image.open(SCENE_SRC) as src:
        rgb = src.convert("RGB")
        rgb = ImageEnhance.Contrast(rgb).enhance(1.18)
        rgb = ImageEnhance.Color(rgb).enhance(1.15)
        small = rgb.resize((320, 180), Image.Resampling.BOX).convert("RGBA")
        quant = quantize_ordered_bayer(small, SCENE_PALETTE_28, dither_strength=22.0)
        bg_640 = quant.resize((640, 360), Image.Resampling.NEAREST)
        bg_640.save(town_dir / "station_2000_rain.png")

    # 2. Half-body Portrait: flood-fill neutral backdrop removal + 96x120 crisp pixel pass + 1px dark ink outline
    with Image.open(PORTRAIT_SRC) as src:
        rgba = src.convert("RGBA")
        # Downsample cleanly to 96x120 (fits comfortably on 640x360 stage at 1.5x/2x or 128x160!)
        # Actually use 128x160 from a 64x80 logical grid? No: 96x120 gives awesome VA-11 Hall-A facial detail!
        # Let's render 128x160 natively at 1px pixel precision so faces look rich & expressive like VA-11 Hall-A / Eastward!
        w_t, h_t = 128, 160
        rgb_enh = ImageEnhance.Contrast(rgba.convert("RGB")).enhance(1.16)
        rgb_enh = ImageEnhance.Color(rgb_enh).enhance(1.12)
        small = rgb_enh.resize((w_t, h_t), Image.Resampling.BOX).convert("RGBA")
        spx = small.load()

        # Sample corner neutral backdrop color and flood-fill outward from border pixels
        bg_r, bg_g, bg_b, _ = spx[2, 2]
        visited = [[False] * w_t for _ in range(h_t)]
        stack: list[tuple[int, int]] = []
        for x in range(w_t):
            stack.append((x, 0))
            stack.append((x, h_t - 1))
        for y in range(h_t):
            stack.append((0, y))
            stack.append((w_t - 1, y))

        while stack:
            cx, cy = stack.pop()
            if cx < 0 or cx >= w_t or cy < 0 or cy >= h_t or visited[cy][cx]:
                continue
            r, g, b, _a = spx[cx, cy]
            if abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b) < 52:
                visited[cy][cx] = True
                spx[cx, cy] = (0, 0, 0, 0)
                stack.append((cx + 1, cy))
                stack.append((cx - 1, cy))
                stack.append((cx, cy + 1))
                stack.append((cx, cy - 1))

        # Strip 1-2px light-beige fringe specks bordering transparent background
        for _pass in range(2):
            fringe: list[tuple[int, int]] = []
            for y in range(1, h_t - 1):
                for x in range(1, w_t - 1):
                    r, g, b, a = spx[x, y]
                    if a == 0:
                        continue
                    touches_bg = (
                        spx[x - 1, y][3] == 0
                        or spx[x + 1, y][3] == 0
                        or spx[x, y - 1][3] == 0
                        or spx[x, y + 1][3] == 0
                    )
                    if touches_bg and abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b) < 88:
                        fringe.append((x, y))
            for fx, fy in fringe:
                spx[fx, fy] = (0, 0, 0, 0)

        # Quantize foreground onto curated 22-color portrait palette
        quant = quantize_ordered_bayer(small, PORTRAIT_PALETTE_22, dither_strength=14.0)

        # Add clean 1px dark-ink silhouette outline (classic pixel VN readability!)
        qpx = quant.load()
        outline_pts: list[tuple[int, int]] = []
        for y in range(1, h_t - 1):
            for x in range(1, w_t - 1):
                if qpx[x, y][3] == 0:
                    if (
                        qpx[x - 1, y][3] > 0
                        or qpx[x + 1, y][3] > 0
                        or qpx[x, y - 1][3] > 0
                        or qpx[x, y + 1][3] > 0
                    ):
                        outline_pts.append((x, y))
        for ox, oy in outline_pts:
            qpx[ox, oy] = PAL["ink"]

        quant.save(port_dir / "qiang_2000.png")


def main() -> None:
    build_desk_textures()
    build_pixel_grand_map()
    build_pixel_items()
    build_pixel_town_and_portrait()
    print("Generated crisp indexed-palette pixel-art assets successfully.")


if __name__ == "__main__":
    main()
