#!/usr/bin/env python3
"""Build high-resolution PBR textures, 2K vintage paper atlas, and zero-fringe A/B character probe assets.

Replaces the old 640x360 low-res prototype textures with native 1080p Forward+ cinema-grade assets:
- 1024px-2048px PBR Albedo + Tangent-Space Normal + Roughness maps for the 3D Era Desk
- 1920x1080 vintage physical paper Zhe-Wan-Gan atlas + matching paper-crease normal map
- 1920x1080 cinematic rainy 2000 county coach station stage backdrop
- Zero-fringe Option A (HD-2D crisp modern pixel bust, chroma-keyed + despilled + grid-snapped)
- Zero-fringe Option B (expressive impasto literary portrait mounted in physical frame)
"""

from __future__ import annotations

from collections import deque
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ARTIFACT_DIR = Path(
    r"C:\Users\czj\.gemini\antigravity\brain\22a229ec-797b-4348-9afa-3fed0274a16d"
)
SCRATCH_DIR = ARTIFACT_DIR / "scratch"

PBR_DIR = ROOT / "godot" / "assets" / "models" / "desk_2000" / "pbr"
HD_MAP_DIR = ROOT / "godot" / "assets" / "hd" / "map"
HD_TOWNS_DIR = ROOT / "godot" / "assets" / "hd" / "towns"
HD_PORTRAITS_DIR = ROOT / "godot" / "assets" / "hd" / "portraits"
HD_UI_DIR = ROOT / "godot" / "assets" / "hd" / "ui"

ATLAS_SRC = ARTIFACT_DIR / "zhe_wan_gan_vintage_atlas_base_1797258261861.jpg"
STATION_SRC = ARTIFACT_DIR / "y2k_county_coach_station_rainy_dusk_1797258273287.jpg"
PORTRAIT_B_SRC = ARTIFACT_DIR / "qiang_ge_portrait_1797258270638.jpg"
PORTRAIT_A_SRC = ARTIFACT_DIR / "qiang_ge_pixel_bust_1797258262438.jpg"
INK_PROBE1_SRC = ARTIFACT_DIR / "qiang_probe1_lianhuanhua_1797300896784.jpg"
INK_PROBE2_SRC = ARTIFACT_DIR / "qiang_probe2_ligne_claire_1797300898881.jpg"
INK_PROBE3_SRC = ARTIFACT_DIR / "qiang_probe3_ink_sketch_1797300903340.jpg"


def ensure_dirs() -> None:
    for d in (PBR_DIR, HD_MAP_DIR, HD_TOWNS_DIR, HD_PORTRAITS_DIR, HD_UI_DIR, SCRATCH_DIR):
        d.mkdir(parents=True, exist_ok=True)


def load_serif_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        Path(r"C:\Windows\Fonts\NotoSerifSC-VF.ttf"),
        Path(r"C:\Windows\Fonts\STSONG.TTF"),
        Path(r"C:\Windows\Fonts\simsun.ttc"),
        Path(r"C:\Windows\Fonts\simfang.ttf"),
        ROOT / "godot" / "assets" / "fonts" / "fusion-pixel-12px-proportional-zh_hans.ttf",
    ]
    for p in candidates:
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size)
            except Exception:
                continue
    return ImageFont.load_default()


def smooth_noise_2d(h: int, w: int, scale_y: int, scale_x: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    grid = rng.random((scale_y, scale_x), dtype=np.float32)
    img = Image.fromarray((grid * 255.0).astype(np.uint8), mode="L")
    up = img.resize((w, h), Image.Resampling.BICUBIC)
    return np.asarray(up, dtype=np.float32) / 255.0


def height_to_normal(height: np.ndarray, strength: float = 2.4) -> Image.Image:
    # Wrap-friendly Sobel/central difference for tangent-space OpenGL normal map (+X right, +Y up, +Z out)
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height, dtype=np.float32)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    r = np.clip((nx / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    g = np.clip((ny / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    b = np.clip((nz / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(np.stack([r, g, b], axis=-1), mode="RGB")


def build_walnut_wood_pbr() -> None:
    w, h = 1024, 1024
    y = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]

    # Multi-octave anisotropic wood grain (flows horizontally across desk X)
    n1 = smooth_noise_2d(h, w, 14, 4, seed=101)
    n2 = smooth_noise_2d(h, w, 64, 12, seed=102)
    n3 = smooth_noise_2d(h, w, 256, 32, seed=103)
    fine = smooth_noise_2d(h, w, 512, 128, seed=104)

    warp = y * 36.0 + n1 * 3.8 + n2 * 1.15
    rings = 0.5 + 0.5 * np.sin(warp * math.pi * 2.0)
    rings = np.power(rings, 0.72)

    # 5 horizontal solid walnut planks with subtle color offset & bevel groove seams
    plank_idx = np.floor(y * 5.0).astype(np.int32)
    plank_offset = np.array([0.0, 0.04, -0.03, 0.025, -0.02, 0.0], dtype=np.float32)[
        np.clip(plank_idx, 0, 4)
    ]
    plank_frac = (y * 5.0) % 1.0
    seam = np.exp(-np.minimum(plank_frac, 1.0 - plank_frac) * 140.0)

    # Subtle micro-scratches & aged center desk wear
    scratch = np.clip((smooth_noise_2d(h, w, 180, 90, seed=105) - 0.86) * 7.0, 0.0, 1.0)
    wear = np.exp(-((x - 0.50) ** 2 / 0.14 + (y - 0.55) ** 2 / 0.12))

    # Rich oiled dark walnut palette (warm espresso-mahogany, never flat orange)
    grain = np.clip(rings * 0.55 + n3 * 0.25 + fine * 0.20, 0.0, 1.0)
    base_r = 0.24 + grain * 0.15 + plank_offset + wear * 0.04 - seam * 0.14 - scratch * 0.04
    base_g = 0.145 + grain * 0.095 + plank_offset * 0.7 + wear * 0.028 - seam * 0.09 - scratch * 0.025
    base_b = 0.095 + grain * 0.055 + plank_offset * 0.4 + wear * 0.015 - seam * 0.06 - scratch * 0.015

    albedo = np.stack(
        [
            np.clip(base_r * 255.0, 0, 255),
            np.clip(base_g * 255.0, 0, 255),
            np.clip(base_b * 255.0, 0, 255),
        ],
        axis=-1,
    ).astype(np.uint8)
    Image.fromarray(albedo, mode="RGB").save(PBR_DIR / "desk_wood_albedo.png", optimize=True)

    height = np.clip(0.5 + (grain - 0.5) * 0.35 - seam * 0.55 - scratch * 0.18, 0.0, 1.0)
    height_to_normal(height, strength=3.2).save(PBR_DIR / "desk_wood_normal.png", optimize=True)

    # Satin aged varnish: smoother in worn center (~0.36), rougher in grain pores & seams (~0.68)
    rough = np.clip(0.54 - wear * 0.14 + (1.0 - grain) * 0.14 + seam * 0.35 + scratch * 0.18, 0.26, 0.92)
    Image.fromarray((rough * 255.0).astype(np.uint8), mode="L").save(
        PBR_DIR / "desk_wood_roughness.png", optimize=True
    )


def build_plaster_wall_pbr() -> None:
    w, h = 512, 512
    n1 = smooth_noise_2d(h, w, 10, 10, seed=201)
    n2 = smooth_noise_2d(h, w, 40, 40, seed=202)
    n3 = smooth_noise_2d(h, w, 180, 180, seed=203)
    y = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]

    # Subtle lower-wall moisture patina + aged plaster warmth
    patina = np.clip(0.55 * n1 + 0.30 * n2 + 0.15 * n3, 0.0, 1.0)
    damp = np.clip((y - 0.65) * 2.5, 0.0, 1.0) * 0.06
    r = np.clip((0.18 + patina * 0.07 - damp) * 255.0, 0, 255)
    g = np.clip((0.21 + patina * 0.07 - damp) * 255.0, 0, 255)
    b = np.clip((0.22 + patina * 0.06 - damp * 0.6) * 255.0, 0, 255)
    Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), mode="RGB").save(
        PBR_DIR / "plaster_wall_albedo.png", optimize=True
    )
    height_to_normal(patina, strength=2.2).save(PBR_DIR / "plaster_wall_normal.png", optimize=True)


def build_ledger_cloth_pbr() -> None:
    w, h = 512, 640
    y = np.arange(h, dtype=np.float32)[:, None]
    x = np.arange(w, dtype=np.float32)[None, :]
    # Woven indigo linen cloth weave
    weave_h = 0.5 + 0.5 * np.sin(y * 1.45)
    weave_v = 0.5 + 0.5 * np.sin(x * 1.45)
    weave = 0.5 * weave_h + 0.5 * weave_v
    macro = smooth_noise_2d(h, w, 16, 16, seed=301)

    r = np.clip((0.10 + weave * 0.04 + macro * 0.035) * 255.0, 0, 255)
    g = np.clip((0.17 + weave * 0.05 + macro * 0.045) * 255.0, 0, 255)
    b = np.clip((0.26 + weave * 0.06 + macro * 0.055) * 255.0, 0, 255)
    img = Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)

    # Traditional 4-hole thread-bound ledger stitching along left spine
    draw.rectangle([0, 0, 56, h], fill=(22, 34, 52))
    draw.line([(56, 0), (56, h)], fill=(14, 22, 34), width=3)
    for sy in (95, 245, 395, 545):
        draw.line([(12, sy), (52, sy)], fill=(216, 206, 184), width=3)
        draw.ellipse([48, sy - 4, 56, sy + 4], fill=(12, 18, 28))
    draw.line([(52, 95), (52, 545)], fill=(216, 206, 184), width=2)

    # Cream paper title slip pasted neatly on upper-right cover
    slip = [332, 72, 446, 376]
    draw.rectangle(slip, fill=(236, 228, 208), outline=(146, 134, 114), width=3)
    draw.rectangle([342, 82, 436, 366], outline=(168, 64, 48), width=2)

    title_font = load_serif_font(42)
    sub_font = load_serif_font(20)
    for i, ch in enumerate("行商手记"):
        draw.text((368, 102 + i * 54), ch, fill=(30, 26, 24), font=title_font)
    draw.text((366, 326), "2000", fill=(166, 56, 42), font=sub_font)

    # Subtle weathered corner edge wear
    img.save(PBR_DIR / "ledger_cloth_albedo.png", optimize=True)

    height = np.clip(0.5 + (weave - 0.5) * 0.35 + (macro - 0.5) * 0.15, 0.0, 1.0)
    height[72:376, 332:446] = 0.72
    height_to_normal(height, strength=2.6).save(PBR_DIR / "ledger_cloth_normal.png", optimize=True)


def build_map_cover_and_clutter_hd() -> None:
    # 1. Crisp vintage year-2000 provincial highway atlas cover (folded front face)
    w, h = 768, 1024
    paper = smooth_noise_2d(h, w, 48, 48, seed=401) * 0.5 + smooth_noise_2d(h, w, 256, 256, seed=402) * 0.5
    r = np.clip((0.88 + (paper - 0.5) * 0.07) * 255.0, 0, 255)
    g = np.clip((0.84 + (paper - 0.5) * 0.07) * 255.0, 0, 255)
    b = np.clip((0.74 + (paper - 0.5) * 0.06) * 255.0, 0, 255)
    img = Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)

    # Vintage railway-green header band + double frame rules
    draw.rectangle([38, 42, w - 38, h - 42], outline=(42, 84, 68), width=6)
    draw.rectangle([52, 56, w - 52, h - 56], outline=(168, 62, 46), width=2)
    draw.rectangle([52, 56, w - 52, 240], fill=(38, 78, 62))

    f_big = load_serif_font(56)
    f_mid = load_serif_font(34)
    f_sm = load_serif_font(24)

    draw.text((112, 92), "中国分省公路图志", fill=(242, 234, 214), font=f_big)
    draw.text((228, 174), "浙 · 皖 · 赣 商 路 卷", fill=(228, 198, 134), font=f_mid)

    # Decorative engraved mini highway vignette box in center (embedded real atlas preview!)
    if ATLAS_SRC.exists():
        with Image.open(ATLAS_SRC) as src_atlas:
            mini = src_atlas.convert("RGB").crop((240, 80, 1180, 740)).resize(
                (w - 224, 382), Image.Resampling.LANCZOS
            )
            img.paste(mini, (112, 304))
    else:
        draw.rectangle([108, 300, w - 108, 690], fill=(228, 220, 198))
    draw.rectangle([108, 300, w - 108, 690], outline=(82, 74, 62), width=4)
    draw.rectangle([114, 306, w - 114, 684], outline=(168, 62, 46), width=2)

    draw.text((180, 742), "国道 · 省道 · 客货站场详图", fill=(48, 44, 40), font=f_mid)
    draw.text((236, 824), "2000 年 1 月 审定印刷", fill=(116, 102, 86), font=f_sm)

    # Red round archival seal
    draw.ellipse([546, 796, 646, 896], outline=(178, 56, 42), width=5)
    draw.text((572, 826), "详图", fill=(178, 56, 42), font=f_sm)

    img.save(PBR_DIR / "map_cover_hd_albedo.png", optimize=True)
    height_to_normal(paper, strength=1.6).save(PBR_DIR / "map_cover_hd_normal.png", optimize=True)

    # 2. Enamel mug texture
    mw, mh = 512, 256
    mn = smooth_noise_2d(mh, mw, 32, 64, seed=405)
    mr = np.clip((0.91 + (mn - 0.5) * 0.04) * 255.0, 0, 255)
    mg = np.clip((0.89 + (mn - 0.5) * 0.04) * 255.0, 0, 255)
    mb = np.clip((0.83 + (mn - 0.5) * 0.04) * 255.0, 0, 255)
    mug = Image.fromarray(np.stack([mr, mg, mb], axis=-1).astype(np.uint8), mode="RGB")
    md = ImageDraw.Draw(mug)
    md.rectangle([0, 0, mw, 22], fill=(28, 52, 86))
    md.rectangle([0, 178, mw, 190], fill=(172, 54, 42))
    md.rectangle([0, 194, mw, 198], fill=(172, 54, 42))
    # Tiny authentic enamel chip near rim
    md.ellipse([212, 10, 232, 24], fill=(42, 40, 38))
    mug.save(PBR_DIR / "enamel_mug_hd.png", optimize=True)

    # 3. 2000 graphite feature phone faceplate (crisp high-res molded plastic + rubber keys)
    pw, ph = 512, 1024
    pn = smooth_noise_2d(ph, pw, 64, 32, seed=408)
    pr = np.clip((0.18 + (pn - 0.5) * 0.04) * 255.0, 0, 255)
    pg = np.clip((0.20 + (pn - 0.5) * 0.04) * 255.0, 0, 255)
    pb = np.clip((0.23 + (pn - 0.5) * 0.04) * 255.0, 0, 255)
    phone = Image.fromarray(np.stack([pr, pg, pb], axis=-1).astype(np.uint8), mode="RGB")
    pd = ImageDraw.Draw(phone)
    # Brushed silver inner bezel frame around earpiece & LCD
    pd.rounded_rectangle([38, 36, pw - 38, 500], radius=34, fill=(40, 44, 50), outline=(126, 134, 144), width=5)
    # Speaker grille slots
    for gx in range(196, 320, 18):
        pd.rounded_rectangle([gx, 62, gx + 10, 84], radius=3, fill=(14, 16, 18))
    # LCD recess frame
    pd.rounded_rectangle([68, 128, pw - 68, 456], radius=14, fill=(24, 28, 30), outline=(88, 94, 102), width=3)
    # Nav key + Call/End keys
    pd.rounded_rectangle([188, 530, 324, 594], radius=22, fill=(110, 118, 128), outline=(168, 176, 184), width=3)
    pd.rounded_rectangle([64, 536, 162, 588], radius=16, fill=(54, 122, 74))
    pd.rounded_rectangle([350, 536, 448, 588], radius=16, fill=(166, 58, 52))
    # 3x4 tactile rubber numeric keypad
    f_key = load_serif_font(34)
    keys = [
        ["1", "2", "3"],
        ["4", "5", "6"],
        ["7", "8", "9"],
        ["*", "0", "#"],
    ]
    for r_i, row in enumerate(keys):
        for c_i, label in enumerate(row):
            kx = 62 + c_i * 136
            ky = 628 + r_i * 86
            pd.rounded_rectangle([kx, ky, kx + 114, ky + 66], radius=18, fill=(68, 74, 82), outline=(112, 118, 126), width=2)
            pd.text((kx + 46, ky + 12), label, fill=(226, 228, 222), font=f_key)
    phone.save(PBR_DIR / "phone_face_hd.png", optimize=True)

    # 4. Crisp 2000 Zhejiang coach bus ticket
    tw, th = 640, 320
    tn = smooth_noise_2d(th, tw, 32, 64, seed=412)
    tr = np.clip((0.93 + (tn - 0.5) * 0.05) * 255.0, 0, 255)
    tg = np.clip((0.88 + (tn - 0.5) * 0.05) * 255.0, 0, 255)
    tb = np.clip((0.78 + (tn - 0.5) * 0.05) * 255.0, 0, 255)
    tk = Image.fromarray(np.stack([tr, tg, tb], axis=-1).astype(np.uint8), mode="RGB")
    td = ImageDraw.Draw(tk)
    td.rectangle([18, 18, tw - 18, th - 18], outline=(176, 62, 46), width=4)
    td.rectangle([26, 26, tw - 26, 86], fill=(176, 62, 46))
    f_t1 = load_serif_font(34)
    f_t2 = load_serif_font(26)
    f_t3 = load_serif_font(20)
    td.text((130, 34), "浙江省公路客运车票", fill=(246, 238, 222), font=f_t1)
    td.text((48, 114), "义乌客运站  →  景德镇", fill=(32, 28, 26), font=f_t1)
    td.text((48, 184), "日期：2000年01月   座号：14", fill=(74, 66, 58), font=f_t2)
    td.text((48, 236), "票价：¥38.00   检票口：2号", fill=(166, 54, 42), font=f_t2)
    td.ellipse([488, 152, 592, 256], outline=(182, 56, 44), width=4)
    td.text((514, 190), "已检", fill=(182, 56, 44), font=f_t3)
    tk.save(PBR_DIR / "bus_ticket_hd.png", optimize=True)


def build_hd_map_and_station() -> None:
    # 1. 2K Vintage Paper Road Atlas + matching physical paper-crease normal map
    with Image.open(ATLAS_SRC) as src:
        atlas = src.convert("RGB").resize((1920, 1080), Image.Resampling.LANCZOS)
        atlas.save(HD_MAP_DIR / "zhe_wan_gan_atlas_2k.png", optimize=True)

        # Build matching physical paper normal map: subtle cotton fiber + 3x2 fold creases!
        w, h = 1024, 576
        grain = smooth_noise_2d(h, w, 128, 220, seed=501) * 0.6 + smooth_noise_2d(h, w, 320, 540, seed=502) * 0.4
        y = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
        x = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
        # Soft valley/ridge along 3x2 fold creases (x = 0.25, 0.50, 0.75; y = 0.50)
        crease_x = (
            np.exp(-((x - 0.25) ** 2) / 0.00018)
            + np.exp(-((x - 0.50) ** 2) / 0.00022)
            + np.exp(-((x - 0.75) ** 2) / 0.00018)
        )
        crease_y = np.exp(-((y - 0.50) ** 2) / 0.00024)
        # Subtle gentle paper undulation across panels so lamp light grazes naturally
        wave = 0.08 * np.sin(x * math.pi * 4.0) * np.sin(y * math.pi * 2.0)
        height = np.clip(0.5 + (grain - 0.5) * 0.14 - crease_x * 0.28 - crease_y * 0.28 + wave, 0.0, 1.0)
        height_to_normal(height, strength=2.6).save(
            HD_MAP_DIR / "zhe_wan_gan_atlas_normal.png", optimize=True
        )

    # 2. 1080p Cinematic Rainy 2000 Coach Station backdrop
    with Image.open(STATION_SRC) as src:
        st = src.convert("RGB").resize((1920, 1080), Image.Resampling.LANCZOS)
        st.save(HD_TOWNS_DIR / "station_2000_rain_hd.png", optimize=True)

    # 3. Option B Zero-Fringe Impasto Portrait (mounted in vintage frame, zero cutout needed)
    with Image.open(PORTRAIT_B_SRC) as src:
        pb = src.convert("RGB").resize((768, 768), Image.Resampling.LANCZOS)
        pb.save(HD_PORTRAITS_DIR / "qiang_2000_impasto_b.png", optimize=True)


def build_zero_fringe_hd2d_pixel_portrait() -> None:
    """Chroma-key pure #FF00FF magenta background cleanly + despill + snap to native crisp pixel grid."""
    with Image.open(PORTRAIT_A_SRC) as src:
        rgb_img = src.convert("RGB")
        # Snap cleanly onto a crisp 256x256 high-craft modern pixel sprite grid (exact 4x down from 1024)
        # Sample cell centers (offset +2) to avoid JPEG block boundaries on the pixel grid!
        arr_full = np.asarray(rgb_img, dtype=np.float32)
        fh, fw, _ = arr_full.shape
        target = 256
        # Measure native cell centers carefully using 2x2 center crop median per cell
        step_y = fh / target
        step_x = fw / target
        grid = np.zeros((target, target, 3), dtype=np.uint8)
        for gy in range(target):
            cy = int(round((gy + 0.5) * step_y))
            y0, y1 = max(0, cy - 1), min(fh, cy + 1)
            for gx in range(target):
                cx = int(round((gx + 0.5) * step_x))
                x0, x1 = max(0, cx - 1), min(fw, cx + 1)
                patch = arr_full[y0:y1, x0:x1]
                grid[gy, gx] = np.median(patch.reshape(-1, 3), axis=0).astype(np.uint8)

    r = grid[:, :, 0].astype(np.float32)
    g = grid[:, :, 1].astype(np.float32)
    b = grid[:, :, 2].astype(np.float32)

    # Identify pure & JPEG-compressed magenta pixels: R and B strongly dominate G
    magenta_score = np.minimum(r, b) - g
    is_bg_candidate = (magenta_score > 38.0) & (r > 105.0) & (b > 105.0)

    # Flood-fill from all 4 outer edges so any internal warm skin/highlight is NEVER touched
    h, w = target, target
    bg_mask = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if is_bg_candidate[y, x] and not bg_mask[y, x]:
                bg_mask[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if is_bg_candidate[y, x] and not bg_mask[y, x]:
                bg_mask[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx]:
                if is_bg_candidate[ny, nx]:
                    bg_mask[ny, nx] = True
                    q.append((ny, nx))

    # Also catch any tiny enclosed magenta pockets between hair strands
    isolated_magenta = (magenta_score > 70.0) & (r > 140.0) & (b > 140.0)
    bg_mask |= isolated_magenta

    # Strict 2-pass anti-fringe cleanup along the outer silhouette boundary:
    # Any pixel bordering transparency that has magenta spill or high-luminance JPEG halo is stripped or snapped to espresso ink!
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = grid
    rgba[:, :, 3] = np.where(bg_mask, 0, 255).astype(np.uint8)

    for _pass in range(2):
        alpha = rgba[:, :, 3]
        trans = alpha == 0
        near_trans = (
            np.roll(trans, 1, axis=0)
            | np.roll(trans, -1, axis=0)
            | np.roll(trans, 1, axis=1)
            | np.roll(trans, -1, axis=1)
        ) & (~trans)
        pr = rgba[:, :, 0].astype(np.float32)
        pg = rgba[:, :, 1].astype(np.float32)
        pb = rgba[:, :, 2].astype(np.float32)
        m_spill = np.minimum(pr, pb) - pg
        # Remove semi-magenta fringe pixels cleanly
        drop = near_trans & (m_spill > 18.0)
        rgba[drop, 3] = 0
        # Despill remaining slight purple/pink cast on dark outline pixels bordering transparency
        recolor = near_trans & (~drop) & ((pr + pb) * 0.5 - pg > 12.0)
        rgba[recolor, 0] = np.minimum(rgba[recolor, 0], 46)
        rgba[recolor, 1] = np.minimum(rgba[recolor, 1], 36)
        rgba[recolor, 2] = np.minimum(rgba[recolor, 2], 34)

    # Zero out RGB in transparent pixels so linear/bilinear preview tools never bleed magenta
    rgba[rgba[:, :, 3] == 0, :3] = 0

    # Trim empty margins horizontally and top, keep bottom aligned cleanly to chest crop
    ys, xs = np.where(rgba[:, :, 3] > 0)
    top = max(0, int(ys.min()) - 4)
    left = max(0, int(xs.min()) - 4)
    right = min(w, int(xs.max()) + 5)
    cropped = rgba[top:h, left:right]
    out_img = Image.fromarray(cropped, mode="RGBA")
    out_path = HD_PORTRAITS_DIR / "qiang_2000_hd2d_a.png"
    out_img.save(out_path, optimize=True)

    # Generate diagnostic edge audit image: 3x integer scale on pure dark + on real rainy station!
    up = out_img.resize((out_img.width * 3, out_img.height * 3), Image.Resampling.NEAREST)
    diag_w = up.width * 2 + 48
    diag_h = up.height + 32
    diag = Image.new("RGB", (diag_w, diag_h), (16, 18, 22))
    # Right half uses real rainy station crop to prove zero white/magenta fringe in context!
    with Image.open(HD_TOWNS_DIR / "station_2000_rain_hd.png") as st:
        crop_bg = st.crop((0, st.height - diag_h, diag_w // 2, st.height)).resize(
            (up.width + 24, diag_h), Image.Resampling.LANCZOS
        )
        diag.paste(crop_bg, (up.width + 24, 0))
    diag.paste(up, (12, 16), up)
    diag.paste(up, (up.width + 36, 16), up)
    diag.save(SCRATCH_DIR / "qiang_hd2d_edge_check.png", optimize=True)
    print(f"HD2D_SPRITE_SAVED path={out_path} size={out_img.size}")


def build_editorial_ui_textures() -> None:
    """Generate subtle dark-charcoal rag paper & warm cotton stationery textures for refined indie UI."""
    # 1. Dark ink-dyed cotton paper for Town Stage narrative folio (no flat plastic solid fills)
    w, h = 512, 256
    n1 = smooth_noise_2d(h, w, 24, 48, seed=701)
    n2 = smooth_noise_2d(h, w, 128, 256, seed=702)
    fine = smooth_noise_2d(h, w, 256, 512, seed=703)
    y = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    grain = 0.45 * n1 + 0.35 * n2 + 0.20 * fine
    # Slight warm top-to-bottom falloff + delicate organic paper fiber grain
    r = np.clip((0.068 + (grain - 0.5) * 0.028 - y * 0.012) * 255.0, 0, 255)
    g = np.clip((0.076 + (grain - 0.5) * 0.028 - y * 0.010) * 255.0, 0, 255)
    b = np.clip((0.092 + (grain - 0.5) * 0.030 - y * 0.008) * 255.0, 0, 255)
    Image.fromarray(np.stack([r, g, b], axis=-1).astype(np.uint8), mode="RGB").save(
        HD_UI_DIR / "folio_dark_paper.png", optimize=True
    )

    # 2. Warm cotton rag paper for Map ticket stub & Cargo Slip
    wn1 = smooth_noise_2d(h, w, 20, 40, seed=711)
    wn2 = smooth_noise_2d(h, w, 120, 240, seed=712)
    wfine = smooth_noise_2d(h, w, 256, 512, seed=713)
    wgrain = 0.45 * wn1 + 0.35 * wn2 + 0.20 * wfine
    wr = np.clip((0.945 + (wgrain - 0.5) * 0.045) * 255.0, 0, 255)
    wg = np.clip((0.912 + (wgrain - 0.5) * 0.045) * 255.0, 0, 255)
    wb = np.clip((0.838 + (wgrain - 0.5) * 0.045) * 255.0, 0, 255)
    Image.fromarray(np.stack([wr, wg, wb], axis=-1).astype(np.uint8), mode="RGB").save(
        HD_UI_DIR / "ticket_warm_paper.png", optimize=True
    )


def _render_rag_paper_sketch_card(
    src_path: Path,
    out_path: Path,
    caption: str,
    chop_char: str,
    seed: int,
) -> None:
    """Mount an ink-and-wash character illustration directly onto an organic hand-torn rag paper journal card.

    Uses paper-luminance normalization + multiply compositing so real cotton fibers flow naturally
    through the illustration with zero cutout fringe and cohesive physical-stationery warmth.
    """
    cw, ch = 540, 680
    pad_x, pad_top, pad_bot = 36, 42, 42
    inner_w = cw - pad_x * 2
    inner_h = ch - pad_top - pad_bot

    # 1. Build organic deckled cotton rag-paper card alpha mask (slightly irregular hand-torn edges)
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:ch, 0:cw].astype(np.float32)

    # Smooth 1D edge wobble along all 4 sides
    def edge_wobble(length: int, amp: float) -> np.ndarray:
        coarse = rng.normal(0.0, 1.0, max(12, length // 22)).astype(np.float32)
        fine = rng.normal(0.0, 0.45, max(32, length // 6)).astype(np.float32)
        c_up = np.interp(np.linspace(0, len(coarse) - 1, length), np.arange(len(coarse)), coarse)
        f_up = np.interp(np.linspace(0, len(fine) - 1, length), np.arange(len(fine)), fine)
        return (c_up * 0.7 + f_up * 0.3) * amp

    w_left = pad_x + edge_wobble(ch, 3.2)[:, None]
    w_right = (cw - pad_x) + edge_wobble(ch, 3.2)[:, None]
    w_top = pad_top + edge_wobble(cw, 3.0)[None, :]
    w_bot = (ch - pad_bot) + edge_wobble(cw, 3.0)[None, :]

    # Signed distance inside deckled rectangle
    d_inside = np.minimum(
        np.minimum(xx - w_left, w_right - xx),
        np.minimum(yy - w_top, w_bot - yy),
    )
    card_alpha = np.clip((d_inside + 0.8) / 1.8, 0.0, 1.0)

    # 2. Rich warm cotton rag paper surface (slightly aged margins + fine fiber grain)
    n_macro = smooth_noise_2d(ch, cw, 20, 16, seed=seed + 1)
    n_mid = smooth_noise_2d(ch, cw, 96, 80, seed=seed + 2)
    n_fine = smooth_noise_2d(ch, cw, 320, 260, seed=seed + 3)
    fiber = 0.42 * n_macro + 0.36 * n_mid + 0.22 * n_fine

    # Subtle natural aging vignette near torn margins
    edge_age = np.exp(-np.maximum(d_inside, 0.0) / 26.0) * 0.055
    pr = np.clip(0.935 + (fiber - 0.5) * 0.055 - edge_age * 0.7, 0.0, 1.0)
    pg = np.clip(0.896 + (fiber - 0.5) * 0.055 - edge_age * 0.9, 0.0, 1.0)
    pb = np.clip(0.818 + (fiber - 0.5) * 0.055 - edge_age * 1.25, 0.0, 1.0)
    paper_rgb = np.stack([pr, pg, pb], axis=-1)

    # 3. Normalize source ink-wash artwork background to pure 1.0 white, then multiply onto rag paper!
    with Image.open(src_path) as src:
        art = src.convert("RGB")
        # Crop slightly to keep generous editorial margins inside card
        target_w = inner_w - 36
        target_h = inner_h - 94
        art_resized = art.resize((target_w, target_h), Image.Resampling.LANCZOS)
        art_arr = np.asarray(art_resized, dtype=np.float32) / 255.0

    # Sample outer border median of artwork so its flat cream background maps cleanly to 1.0
    border_samples = np.concatenate(
        [art_arr[:12, :, :].reshape(-1, 3), art_arr[-12:, :, :].reshape(-1, 3)], axis=0
    )
    bg_ref = np.median(border_samples, axis=0)
    bg_ref = np.maximum(bg_ref, 0.75)
    art_norm = np.clip(art_arr / bg_ref[None, None, :], 0.0, 1.0)
    # Softly lift any near-paper pixels (>0.96) to 1.0 so no rectangular paste seam ever appears
    lum_art = 0.299 * art_norm[:, :, 0] + 0.587 * art_norm[:, :, 1] + 0.114 * art_norm[:, :, 2]
    lift = np.clip((lum_art - 0.94) / 0.05, 0.0, 1.0)[:, :, None]
    art_clean = art_norm * (1.0 - lift) + 1.0 * lift

    # Slight cool-neutral balance so artwork sits harmoniously in rainy dusk without turning neon warm
    ax0 = pad_x + 18
    ay0 = pad_top + 18
    paper_rgb[ay0 : ay0 + target_h, ax0 : ax0 + target_w] *= art_clean

    # 4. Composite soft drop shadow + card + delicate double hairline rule + serif caption + red chop + kraft tape
    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))

    # Soft cast shadow behind torn paper card
    shadow_alpha = (card_alpha * 145.0).astype(np.uint8)
    shadow_img = Image.new("RGBA", (cw, ch), (10, 11, 14, 0))
    shadow_img.putalpha(Image.fromarray(shadow_alpha, mode="L"))
    shadow_img = shadow_img.filter(ImageFilter.GaussianBlur(radius=14))
    canvas.alpha_composite(shadow_img, dest=(4, 10))

    # Build crisp paper card RGBA
    card_u8 = np.zeros((ch, cw, 4), dtype=np.uint8)
    card_u8[:, :, :3] = np.clip(paper_rgb * 255.0, 0, 255).astype(np.uint8)
    card_u8[:, :, 3] = np.clip(card_alpha * 255.0, 0, 255).astype(np.uint8)
    card_img = Image.fromarray(card_u8, mode="RGBA")
    draw = ImageDraw.Draw(card_img)

    # Subtle letterpress hairline frame & bottom caption band inside paper
    rx0, ry0, rx1, ry1 = pad_x + 14, pad_top + 14, cw - pad_x - 14, ch - pad_bot - 14
    draw.rectangle([rx0, ry0, rx1, ry1], outline=(112, 98, 82, 130), width=1)
    cap_y = ry1 - 54
    draw.line([(rx0 + 18, cap_y), (rx1 - 18, cap_y)], fill=(138, 118, 94, 150), width=1)

    f_cap = load_serif_font(22)
    f_sub = load_serif_font(15)
    draw.text((rx0 + 22, cap_y + 13), caption, fill=(40, 34, 30, 235), font=f_cap)

    # Small weathered cinnabar-red square chop seal at bottom-right
    sx1, sy1 = rx1 - 20, ry1 - 10
    sx0, sy0 = sx1 - 34, sy1 - 34
    draw.rectangle([sx0, sy0, sx1, sy1], outline=(172, 54, 40, 215), width=2)
    draw.text((sx0 + 9, sy0 + 7), chop_char, fill=(172, 54, 40, 215), font=f_sub)

    canvas.alpha_composite(card_img)

    # Subtle translucent kraft masking tape strip pinning the top edge of the card
    tape_w, tape_h = 112, 28
    tape = Image.new("RGBA", (tape_w, tape_h), (212, 192, 152, 165))
    td = ImageDraw.Draw(tape)
    td.rectangle([0, 0, tape_w - 1, tape_h - 1], outline=(176, 154, 114, 185), width=1)
    # Torn tape ends
    for tx in (0, 1, tape_w - 2, tape_w - 1):
        for ty in range(0, tape_h, 4):
            td.point((tx, ty), fill=(0, 0, 0, 0))
    tape_rot = tape.rotate(-2.4, resample=Image.Resampling.BICUBIC, expand=True)
    canvas.alpha_composite(tape_rot, dest=((cw - tape_rot.width) // 2 + 6, pad_top - 14))

    canvas.save(out_path, optimize=True)
    print(f"SKETCH_CARD_SAVED path={out_path} size={canvas.size}")


def build_zero_fringe_ink_cutout_probe2() -> None:
    """Extract Ligne Claire Probe 2 cleanly from uniform cream paper with strict zero-white-fringe ink edges."""
    with Image.open(INK_PROBE2_SRC) as src:
        rgb = src.convert("RGB")
        # Resize to crisp 1080p-ready standing bust height (~760px) before matting cleanly
        rgb = rgb.resize((620, 826), Image.Resampling.LANCZOS)
        arr = np.asarray(rgb, dtype=np.float32)

    h, w, _ = arr.shape
    # Sample uniform cream background from corners
    corners = np.concatenate(
        [
            arr[:20, :20].reshape(-1, 3),
            arr[:20, -20:].reshape(-1, 3),
            arr[-20:, :20].reshape(-1, 3),
            arr[-20:, -20:].reshape(-1, 3),
        ],
        axis=0,
    )
    bg_col = np.median(corners, axis=0)
    dist = np.linalg.norm(arr - bg_col[None, None, :], axis=-1)
    is_bg_cand = dist < 28.0

    # Prevent flood-fill from leaking up through the open bottom hem of the pale undershirt:
    # Any pixel strictly between the leftmost and rightmost jacket/ink columns on the same lower-torso row
    # lies inside the character's shirt interior and can NEVER be background!
    lum_all = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    is_solid_body = (dist >= 28.0) | (lum_all < 180.0)
    for row_y in range(int(h * 0.55), h):
        xs_body = np.where(is_solid_body[row_y])[0]
        if len(xs_body) >= 2:
            x0, x1 = int(xs_body[0]), int(xs_body[-1])
            if x1 - x0 > int(w * 0.28):
                is_bg_cand[row_y, x0 + 10 : x1 - 10] = False

    bg_mask = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if is_bg_cand[y, x] and not bg_mask[y, x]:
                bg_mask[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if is_bg_cand[y, x] and not bg_mask[y, x]:
                bg_mask[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx]:
                if is_bg_cand[ny, nx]:
                    bg_mask[ny, nx] = True
                    q.append((ny, nx))

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(arr, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.where(bg_mask, 0, 255).astype(np.uint8)

    # Strict 3-pass anti-white-fringe edge cleanup along silhouette boundary:
    # Remove any bright cream anti-alias halo pixels bordering transparency, and snap rim pixels cleanly to dark ink!
    for pass_idx in range(3):
        trans = rgba[:, :, 3] == 0
        near = (
            np.roll(trans, 1, axis=0)
            | np.roll(trans, -1, axis=0)
            | np.roll(trans, 1, axis=1)
            | np.roll(trans, -1, axis=1)
        ) & (~trans)
        r = rgba[:, :, 0].astype(np.float32)
        g = rgba[:, :, 1].astype(np.float32)
        b = rgba[:, :, 2].astype(np.float32)
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        d_bg = np.linalg.norm(rgba[:, :, :3].astype(np.float32) - bg_col[None, None, :], axis=-1)

        # Strip cream halo pixels on outer edge (keep bottom undershirt hem intact!)
        strip_thresh = 135.0 if pass_idx < 2 else 165.0
        yy_grid = np.arange(h)[:, None]
        is_bottom_hem = (yy_grid > h - 135) & (np.arange(w)[None, :] > int(w * 0.34)) & (np.arange(w)[None, :] < int(w * 0.72))
        drop = near & (~is_bottom_hem) & ((d_bg < 72.0) | (lum > strip_thresh))
        rgba[drop, 3] = 0

        # Remaining boundary outline pixels: desaturate/darken cream bleed to charcoal ink #201E1C
        rim = near & (~drop) & (~is_bottom_hem) & (lum > 78.0)
        rgba[rim, 0] = np.minimum(rgba[rim, 0], 42)
        rgba[rim, 1] = np.minimum(rgba[rim, 1], 38)
        rgba[rim, 2] = np.minimum(rgba[rim, 2], 35)

    # Subtle 1px alpha feather on outer ink edge (RGB already dark ink -> smooth anti-alias, ZERO white fringe!)
    alpha_img = Image.fromarray(rgba[:, :, 3], mode="L").filter(ImageFilter.GaussianBlur(radius=0.6))
    rgba[:, :, 3] = np.minimum(rgba[:, :, 3], np.asarray(alpha_img, dtype=np.uint8))

    # Zero RGB on transparent pixels so Linear filtering in Godot NEVER bleeds cream!
    rgba[rgba[:, :, 3] == 0, :3] = 0

    ys, xs = np.where(rgba[:, :, 3] > 10)
    top = max(0, int(ys.min()) - 8)
    bot = min(h, int(ys.max()) + 6)
    left = max(0, int(xs.min()) - 8)
    right = min(w, int(xs.max()) + 8)
    cropped = rgba[top:bot, left:right]
    out_img = Image.fromarray(cropped, mode="RGBA")
    out_path = HD_PORTRAITS_DIR / "qiang_2000_ink_cutout_2.png"
    out_img.save(out_path, optimize=True)

    # Diagnostic check over pure dark #101216 AND real rainy station crop
    dw = out_img.width * 2 + 48
    dh = out_img.height + 32
    diag = Image.new("RGB", (dw, dh), (16, 18, 22))
    with Image.open(HD_TOWNS_DIR / "station_2000_rain_hd.png") as st:
        crop_bg = st.crop((0, max(0, st.height - dh), min(st.width, dw // 2), st.height)).resize(
            (out_img.width + 24, dh), Image.Resampling.LANCZOS
        )
        diag.paste(crop_bg, (out_img.width + 24, 0))
    diag.paste(out_img, (12, 16), out_img)
    diag.paste(out_img, (out_img.width + 36, 16), out_img)
    diag.save(SCRATCH_DIR / "qiang_ink_cutout_edge_check.png", optimize=True)
    print(f"INK_CUTOUT_SAVED path={out_path} size={out_img.size}")


def build_ink_wash_character_probes() -> None:
    if INK_PROBE1_SRC.exists():
        _render_rag_paper_sketch_card(
            INK_PROBE1_SRC,
            HD_PORTRAITS_DIR / "qiang_2000_ink_card_1.png",
            "强哥 · 义乌老货运",
            "强",
            seed=801,
        )
    if INK_PROBE2_SRC.exists():
        build_zero_fringe_ink_cutout_probe2()
    if INK_PROBE3_SRC.exists():
        _render_rag_paper_sketch_card(
            INK_PROBE3_SRC,
            HD_PORTRAITS_DIR / "qiang_2000_ink_sketch_3.png",
            "强哥 · 义乌老货运",
            "强",
            seed=803,
        )


def main() -> None:
    ensure_dirs()
    build_walnut_wood_pbr()
    build_plaster_wall_pbr()
    build_ledger_cloth_pbr()
    build_map_cover_and_clutter_hd()
    build_hd_map_and_station()
    build_zero_fringe_hd2d_pixel_portrait()
    build_editorial_ui_textures()
    build_ink_wash_character_probes()
    print("BUILD_CINEMATIC_ASSETS_OK")


if __name__ == "__main__":
    main()
