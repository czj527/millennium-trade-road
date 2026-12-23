#!/usr/bin/env python3
"""
Builds the clean Option A v2 ("De-Uncanny Crisp 16-bit Pixel + Restrained Atmospheric Lighting")
visual benchmark asset bundle.

Outputs to public/assets/lab-a/:
  - sprites.png, sprites_emissive.png
  - tiles.png,   tiles_emissive.png
  - manifest.json

Key visual guarantees (fixing every uncanny flaw of v1):
  1. True architectural scale: Hero trike (76x46) vs 2-story Qilou (108x110 / 110x112),
     Night Market shop (94x115), Solar Workshop (134x95), Tidal Harbor & Lighthouse (154x121).
  2. Zero twin duplicates: Uses BOTH unique Qilou buildings + Snack Shop + Tidal Port + Solar Workshop.
  3. Zero RGB-threshold emissive mold: Every window pane, hanging lantern, signboard, lighthouse lamp,
     and trike headlight/taillight is painted inside verified pixel bounds — never on cream plaster.
  4. Zero per-pixel RNG salt-and-pepper noise: Clean calm sunlit asphalt road, mortar sidewalk,
     stone promenade balustrade, hand-clustered foliage with warm espresso/pine outlines.
  5. Single unified coastal palette shared across every resampled hero sprite and custom tile/prop.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import sanitize_pixel_sprites as sps  # noqa: E402

DEFAULT_SRC_DIR = ROOT / "art-src" / "lab-a"
DEFAULT_OUT_DIR = ROOT / "public" / "assets" / "lab-a"


def crisp_downsample(cut: Image.Image, max_w: int, max_h: int) -> Image.Image:
    """Premultiplied area downsample + gentle RGB unsharp mask to preserve crisp 1px dark outlines."""
    down = sps.premult_downsample(cut, max_w, max_h)
    down = sps.drop_orphan_pixels(down)
    r, g, b, a = down.split()
    rgb = Image.merge("RGB", (r, g, b)).filter(
        ImageFilter.UnsharpMask(radius=0.85, percent=65, threshold=8)
    )
    sr, sg, sb = rgb.split()
    return Image.merge("RGBA", (sr, sg, sb, a))


def extract_palette(images: list[Image.Image]) -> list[tuple[int, int, int]]:
    colors: set[tuple[int, int, int]] = set()
    for im in images:
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if a >= 128:
                    colors.add((r, g, b))
    return sorted(colors)


def quantize_to_palette(
    img: Image.Image, palette: list[tuple[int, int, int]]
) -> Image.Image:
    w, h = img.size
    src = img.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    opx = out.load()
    cache: dict[tuple[int, int, int], tuple[int, int, int]] = {}
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a < 128:
                continue
            key = (r, g, b)
            m = cache.get(key)
            if m is None:
                m = min(palette, key=lambda p: sps.color_dist_sq(key, p))
                cache[key] = m
            opx[x, y] = (m[0], m[1], m[2], 255)
    return out


# ---------------------------------------------------------------------------
# Surgical Geometric Emissive Masks (ZERO RGB-threshold plaster mold!)
# ---------------------------------------------------------------------------


def paint_emissive_rect(
    em: Image.Image,
    albedo: Image.Image,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    rgba: tuple[int, int, int, int],
    *,
    skip_dark_mullion: bool = True,
    mullion_lum: int = 86,
    preserve_detail: bool = True,
) -> None:
    """
    Paints clean interior glass/sign emissive glow strictly inside (x0..x1, y0..y1).
    Preserves crisp wooden window mullions, hanging icons, and interior tool silhouettes
    so lit windows look like genuine glowing rooms rather than flat pasted yellow boxes.
    """
    w, h = albedo.size
    apx = albedo.load()
    epx = em.load()
    span_y = max(1, y1 - y0)
    er, eg, eb, ea = rgba
    for y in range(max(0, y0), min(h, y1 + 1)):
        # Subtle warm interior falloff (brighter near overhead ceiling lamp, softer near sill)
        vy = (y - y0) / span_y
        vert_grad = 1.0 - vy * 0.24
        for x in range(max(0, x0), min(w, x1 + 1)):
            r, g, b, a = apx[x, y]
            if a < 128:
                continue
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            if skip_dark_mullion and lum < mullion_lum:
                continue
            if preserve_detail:
                # Modulate emissive intensity by interior albedo brightness so mullions, tools,
                # coffee/fish sign icons, and glass reflections stay crisp and legible!
                detail = 0.45 + 0.55 * max(0.0, min(1.0, (lum - 50.0) / 165.0))
                alpha = int(max(36, min(255, round(ea * detail * vert_grad))))
                # Blend emissive tint slightly with the sprite's actual color for natural sign/glass hues
                nr = int(round(er * 0.78 + r * 0.22))
                ng = int(round(eg * 0.78 + g * 0.22))
                nb = int(round(eb * 0.78 + b * 0.22))
                epx[x, y] = (nr, ng, nb, alpha)
            else:
                epx[x, y] = (er, eg, eb, int(round(ea * vert_grad)))


def paint_emissive_ellipse(
    em: Image.Image,
    albedo: Image.Image,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    core_rgba: tuple[int, int, int, int],
    edge_rgba: tuple[int, int, int, int],
) -> None:
    w, h = albedo.size
    apx = albedo.load()
    epx = em.load()
    for y in range(max(0, int(cy - ry - 1)), min(h, int(cy + ry + 2))):
        for x in range(max(0, int(cx - rx - 1)), min(w, int(cx + rx + 2))):
            if apx[x, y][3] < 128:
                continue
            d2 = ((x - cx) / max(0.5, rx)) ** 2 + ((y - cy) / max(0.5, ry)) ** 2
            if d2 <= 0.42:
                epx[x, y] = core_rgba
            elif d2 <= 1.0:
                epx[x, y] = edge_rgba


def build_sprite_emissive(key: str, albedo: Image.Image) -> Image.Image:
    """
    Hand-mapped surgical emissive regions verified against lab_a_v2_ruler.png.
    Only glass panes, open glowing doorways, lantern globes, neon signs, lighthouse
    beacon, and vehicle lamps glow — never cream plaster columns or arch edges.
    """
    em = Image.new("RGBA", albedo.size, (0, 0, 0, 0))
    warm_win = (255, 198, 108, 205)
    warm_soft = (255, 186, 102, 165)
    warm_dim = (255, 178, 96, 120)
    cyan_sign = (128, 220, 248, 190)
    gold_sign = (255, 204, 106, 205)

    if key == "road.alley1":
        # Two vertical hanging blue-gold street signs
        paint_emissive_rect(em, albedo, 1, 39, 6, 52, cyan_sign, skip_dark_mullion=True, mullion_lum=78)
        paint_emissive_rect(em, albedo, 70, 40, 74, 52, cyan_sign, skip_dark_mullion=True, mullion_lum=78)
        # 2nd-floor open wooden windows
        paint_emissive_rect(em, albedo, 34, 37, 43, 47, warm_soft, skip_dark_mullion=True, mullion_lum=78)
        paint_emissive_rect(em, albedo, 83, 37, 89, 46, warm_soft, skip_dark_mullion=True, mullion_lum=72)
        # 1st-floor cozy recessed shopfront glass panes (preserving wooden grid mullions!)
        paint_emissive_rect(em, albedo, 23, 84, 35, 95, warm_win, skip_dark_mullion=True, mullion_lum=94)
        paint_emissive_rect(em, albedo, 40, 86, 45, 93, warm_win, skip_dark_mullion=True, mullion_lum=90)
        paint_emissive_rect(em, albedo, 49, 84, 61, 95, warm_win, skip_dark_mullion=True, mullion_lum=94)
        # Subtle warm interior depth inside right arcade doorway
        paint_emissive_rect(em, albedo, 77, 82, 85, 97, warm_dim, skip_dark_mullion=True, mullion_lum=70)

    elif key == "road.alley2":
        # Hanging fish sign (cyan) & coffee sign (amber) — keeping fish & cup icons legible!
        paint_emissive_rect(em, albedo, 55, 42, 64, 48, cyan_sign, skip_dark_mullion=True, mullion_lum=75)
        paint_emissive_rect(em, albedo, 100, 42, 108, 48, gold_sign, skip_dark_mullion=True, mullion_lum=75)
        # 2nd-floor open window interiors
        paint_emissive_rect(em, albedo, 25, 34, 31, 47, warm_soft, skip_dark_mullion=False)
        paint_emissive_rect(em, albedo, 81, 35, 86, 47, warm_soft, skip_dark_mullion=True, mullion_lum=78)
        # 1st-floor left shop door glass + display window
        paint_emissive_rect(em, albedo, 24, 88, 30, 96, warm_win, skip_dark_mullion=True, mullion_lum=88)
        paint_emissive_rect(em, albedo, 35, 86, 46, 97, warm_win, skip_dark_mullion=True, mullion_lum=92)
        # 1st-floor right cafe display window + warm open doorway
        paint_emissive_rect(em, albedo, 60, 84, 70, 97, warm_win, skip_dark_mullion=True, mullion_lum=88)
        paint_emissive_rect(em, albedo, 73, 86, 82, 102, warm_soft, skip_dark_mullion=False)

    elif key == "road.night":
        # 2nd-floor warm apartment windows
        paint_emissive_rect(em, albedo, 29, 36, 36, 48, warm_win, skip_dark_mullion=True, mullion_lum=92)
        paint_emissive_rect(em, albedo, 60, 36, 69, 48, warm_soft, skip_dark_mullion=True, mullion_lum=92)
        # Recessed cozy stall counter opening (warm interior behind steam & food trays)
        paint_emissive_rect(em, albedo, 24, 82, 70, 96, (255, 184, 102, 145), skip_dark_mullion=False)
        # Side menu boards (subtle warm accent)
        paint_emissive_rect(em, albedo, 13, 86, 18, 94, (132, 224, 214, 115), skip_dark_mullion=True, mullion_lum=75)
        paint_emissive_rect(em, albedo, 76, 86, 81, 94, (255, 168, 118, 120), skip_dark_mullion=True, mullion_lum=75)
        # Exact 11 hanging red-gold lantern globes under striped awning eaves
        lantern_pts = [
            (7, 76), (15, 78), (24, 76), (32, 78), (40, 79), (48, 79),
            (56, 79), (65, 78), (73, 76), (82, 78), (88, 76),
        ]
        for lx, ly in lantern_pts:
            paint_emissive_ellipse(
                em,
                albedo,
                lx,
                ly,
                2.8,
                3.2,
                (255, 228, 138, 255),
                (255, 122, 74, 235),
            )

    elif key == "road.factory":
        # Exact two warm interior workbench windows (preserving tool & mullion silhouettes!)
        paint_emissive_rect(em, albedo, 8, 60, 29, 75, (255, 206, 116, 210), skip_dark_mullion=True, mullion_lum=104)
        paint_emissive_rect(em, albedo, 42, 60, 66, 75, (255, 206, 116, 210), skip_dark_mullion=True, mullion_lum=104)
        # Wall-mounted porch lantern right of garage door
        paint_emissive_ellipse(
            em, albedo, 122, 69, 2.2, 2.8, (255, 244, 184, 255), (255, 198, 102, 220)
        )

    elif key == "road.tidal":
        # Lighthouse top glass beacon room
        paint_emissive_rect(em, albedo, 132, 20, 142, 27, (255, 248, 196, 255), skip_dark_mullion=True, mullion_lum=84, preserve_detail=False)
        # Lighthouse shaft small windows
        paint_emissive_rect(em, albedo, 136, 42, 138, 45, warm_win, skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 136, 58, 138, 61, warm_win, skip_dark_mullion=False, preserve_detail=False)
        # Harbor warehouse attic & side square windows
        paint_emissive_rect(em, albedo, 96, 70, 101, 72, warm_soft, skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 83, 81, 86, 84, warm_win, skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 111, 81, 114, 84, warm_win, skip_dark_mullion=False, preserve_detail=False)

    elif key == "vehicles.trike":
        # Crisp LED headlight lens & rear red taillight
        paint_emissive_rect(em, albedo, 60, 18, 63, 22, (255, 248, 204, 255), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 1, 34, 3, 36, (255, 72, 64, 255), skip_dark_mullion=False, preserve_detail=False)

    elif key == "road.glass":
        # Restrained night-office illumination (~35% lit panes with mixed warm/cool depth,
        # preventing uniform billboard glare on dark office desktops).
        cool_office = (146, 218, 242, 138)
        # 3rd floor: left wing warm overtime desk + dark center/right bays
        paint_emissive_rect(em, albedo, 10, 26, 30, 44, warm_dim, skip_dark_mullion=True, mullion_lum=88)
        paint_emissive_rect(em, albedo, 84, 30, 100, 44, cool_office, skip_dark_mullion=True, mullion_lum=88)
        # 2nd floor: center bay cool tech monitor light + right bay warm soft glow (left bay unlit)
        paint_emissive_rect(em, albedo, 49, 56, 62, 74, cool_office, skip_dark_mullion=True, mullion_lum=88)
        paint_emissive_rect(em, albedo, 70, 56, 94, 74, warm_soft, skip_dark_mullion=True, mullion_lum=88)
        # 1st floor: cozy grand atrium doorway + subtle cafe corner (side bay mostly dimmed)
        paint_emissive_rect(em, albedo, 13, 96, 29, 110, warm_dim, skip_dark_mullion=True, mullion_lum=86)
        paint_emissive_rect(em, albedo, 41, 94, 70, 112, (255, 206, 122, 178), skip_dark_mullion=True, mullion_lum=82)
        # Rooftop stairhead skylight
        paint_emissive_rect(em, albedo, 51, 6, 60, 14, (144, 222, 238, 128), skip_dark_mullion=True, mullion_lum=78)
        # Twin exterior stone column sconces
        paint_emissive_rect(em, albedo, 4, 93, 6, 99, (255, 232, 152, 220), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 105, 93, 107, 99, (255, 232, 152, 220), skip_dark_mullion=False, preserve_detail=False)

    elif key == "vehicles.microvan":
        # Crisp headlamp, amber side marker, red-amber taillight & faint warm cab dash glow
        paint_emissive_rect(em, albedo, 81, 32, 84, 38, (255, 246, 200, 255), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 83, 42, 85, 44, (255, 178, 68, 240), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 1, 31, 4, 38, (255, 78, 66, 250), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 49, 13, 68, 26, (255, 214, 150, 52), skip_dark_mullion=True, mullion_lum=96)

    elif key == "vehicles.boxTruck":
        # Forward-cab stacked headlamp, amber clearance lamps, rear red-orange taillight & soft cab dash glow
        paint_emissive_rect(em, albedo, 107, 40, 110, 47, (255, 246, 198, 255), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 101, 46, 104, 47, (255, 184, 72, 235), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 2, 46, 5, 49, (255, 82, 64, 250), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 14, 46, 16, 47, (255, 184, 72, 225), skip_dark_mullion=False, preserve_detail=False)
        paint_emissive_rect(em, albedo, 85, 13, 102, 28, (255, 214, 152, 54), skip_dark_mullion=True, mullion_lum=96)

    return em


# ---------------------------------------------------------------------------
# Hand-Clustered Clean 16-bit Pixel Tiles & Props (ZERO random noise!)
# All outlines use warm espresso (#3E2924) or deep bay pine/slate (#262E44)
# matching the resampled sprites cleanly.
# ---------------------------------------------------------------------------


def make_wheel_frames() -> list[Image.Image]:
    """4-frame crisp rotating spoked pixel wheel (13x13) matching the 76x46 trike hubs."""
    frames: list[Image.Image] = []
    size = 13
    cx, cy = 6, 6
    out_dk = (42, 34, 38, 255)
    tire_mid = (72, 64, 68, 255)
    rim_hi = (224, 226, 228, 255)
    rim_mid = (154, 162, 174, 255)
    hub_hi = (244, 236, 218, 255)
    inner = (52, 54, 66, 255)

    for f in range(4):
        im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        px = im.load()
        base_ang = f * (math.pi / 6.0)
        for y in range(size):
            for x in range(size):
                dx, dy = x - cx, y - cy
                d = math.hypot(dx, dy)
                if 4.3 <= d <= 6.2:
                    px[x, y] = out_dk if (d > 5.4 or dy > 2) else tire_mid
                elif 3.0 <= d < 4.3:
                    px[x, y] = rim_hi if dy <= 0 else rim_mid
                elif d < 3.0:
                    px[x, y] = inner
        for s in range(6):
            ang = base_ang + s * (math.pi / 3.0)
            for r in (1.4, 2.5):
                sx = int(round(cx + math.cos(ang) * r))
                sy = int(round(cy + math.sin(ang) * r))
                if 0 <= sx < size and 0 <= sy < size:
                    px[sx, sy] = rim_hi if (s % 2 == 0) else rim_mid
        px[cx, cy] = hub_hi
        frames.append(im)
    return frames


def make_scarf_frames() -> list[Image.Image]:
    """2-frame fluttering warm courier scarf tail (13x7) matching A-Tao's scarf."""
    out = (74, 42, 36, 255)
    c_hi = (238, 122, 74, 255)
    c_mid = (204, 78, 48, 255)
    c_dk = (146, 52, 38, 255)
    frames: list[Image.Image] = []
    for phase in (0, 1):
        im = Image.new("RGBA", (13, 7), (0, 0, 0, 0))
        px = im.load()
        for x in range(1, 13):
            t = (x - 1) / 11.0
            wave = math.sin(t * 4.2 + phase * math.pi) * (0.9 if x < 9 else 0.35)
            cy = int(round(3.1 + wave))
            for dy in (-1, 0, 1):
                yy = max(0, min(6, cy + dy))
                if dy == -1:
                    px[x, yy] = c_hi if x > 2 else out
                elif dy == 0:
                    px[x, yy] = c_mid
                else:
                    px[x, yy] = c_dk if x > 3 else out
        frames.append(im)
    return frames


def make_cargo_crate(kind: str) -> Image.Image:
    """12x9 proportional pixel cargo crate with warm espresso outline."""
    im = Image.new("RGBA", (12, 9), (0, 0, 0, 0))
    px = im.load()
    if kind == "fruit":
        hi, mid, dk, out = (242, 184, 102, 255), (206, 138, 72, 255), (146, 90, 50, 255), (66, 44, 38, 255)
        accent = (224, 94, 68, 255)
    elif kind == "tech":
        hi, mid, dk, out = (176, 214, 224, 255), (108, 154, 178, 255), (66, 98, 122, 255), (42, 52, 70, 255)
        accent = (94, 206, 176, 255)
    else:
        hi, mid, dk, out = (238, 222, 188, 255), (198, 172, 134, 255), (144, 118, 88, 255), (66, 46, 38, 255)
        accent = (244, 192, 84, 255)

    for y in range(9):
        for x in range(12):
            if y in (0, 8) or x in (0, 11):
                px[x, y] = out
            elif y == 1:
                px[x, y] = hi
            elif y == 2:
                px[x, y] = accent if x in (3, 4, 7, 8) else hi
            elif y == 3 or y == 6 or x in (4, 7):
                px[x, y] = dk
            else:
                px[x, y] = mid
    return im


def make_road_strip_tile() -> Image.Image:
    """
    Seamless 96x48 grounded coastal road tile (ZERO random noise!):
      y  0..10 : Clean warm cream-limestone promenade sidewalk pavers
      y 11..13 : Sunlit granite curbstone + crisp drop shadow
      y 14..43 : Calm, deliberate 3-value coastal asphalt + clean dashed lane line
      y 44..47 : Warm coastal stone base curb grounding the bottom edge cleanly
    """
    w, h = 96, 48
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    sw_hi = (238, 224, 196, 255)
    sw_mid = (218, 198, 166, 255)
    sw_sh = (192, 168, 138, 255)
    sw_line = (146, 122, 98, 255)
    curb_hi = (248, 238, 218, 255)
    curb_mid = (196, 178, 152, 255)
    curb_sh = (118, 102, 88, 255)

    asp_sh = (62, 70, 84, 255)
    asp_track = (78, 88, 102, 255)
    asp_mid = (90, 100, 114, 255)
    asp_hi = (102, 112, 126, 255)
    dash_hi = (244, 228, 178, 255)
    dash_edge = (210, 190, 144, 255)

    base_cap = (182, 164, 142, 255)
    base_mid = (132, 118, 102, 255)
    base_dk = (74, 64, 62, 255)

    # 1) Warm limestone sidewalk pavers (y 0..10)
    for y in range(11):
        row = y // 5
        for x in range(w):
            tx = (x + row * 8) % 16
            ty = y % 5
            if y == 0:
                px[x, y] = sw_line
            elif ty == 0 or tx == 0:
                px[x, y] = sw_line if y > 1 else sw_sh
            elif ty == 1:
                px[x, y] = sw_hi
            elif y <= 2:
                px[x, y] = sw_sh
            else:
                px[x, y] = sw_mid

    # 2) Curbstone (y 11..13)
    for x in range(w):
        joint = (x % 16 == 0)
        px[x, 11] = sw_line if joint else curb_hi
        px[x, 12] = curb_sh if joint else curb_mid
        px[x, 13] = curb_sh

    # 3) Clean calm coastal asphalt road (y 14..43) — ZERO RNG buzz!
    for y in range(14, 44):
        for x in range(w):
            if y == 14:
                px[x, y] = asp_sh
            elif y == 15 or y == 43:
                px[x, y] = asp_track
            elif y in (20, 21, 36, 37):
                # Subtle longitudinal tire wear bands (clean 2px rhythm, never noisy!)
                px[x, y] = asp_track if (x // 6) % 3 != 0 else asp_mid
            elif 25 <= y <= 32:
                # Gently sunlit road crown
                px[x, y] = asp_hi if (y in (26, 27) and (x // 8) % 2 == 0) else asp_mid
            else:
                px[x, y] = asp_mid

            # Crisp rounded dashed road divider (y 28..29, 18px dash every 48px)
            if y in (28, 29):
                m = x % 48
                if 6 <= m <= 23:
                    edge = (m in (6, 23))
                    px[x, y] = dash_edge if edge else dash_hi

    # 4) Grounded bottom promenade curb lip (y 44..47)
    for x in range(w):
        joint = (x % 24 == 0)
        px[x, 44] = base_dk if joint else base_cap
        px[x, 45] = base_dk if joint else base_mid
        px[x, 46] = base_mid
        px[x, 47] = base_dk

    return im


def make_coastal_railing() -> Image.Image:
    """
    Seamless 64x22 warm limestone & wrought-iron coastal promenade balustrade.
    Sits along the back edge of the sidewalk in open sea-view stretches so the
    shimmering bay water shows cleanly through the balusters.
    """
    w, h = 64, 22
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    out = (68, 52, 46, 255)
    st_hi = (246, 236, 214, 255)
    st_mid = (212, 194, 166, 255)
    st_dk = (158, 138, 114, 255)
    rail_hi = (104, 118, 134, 255)
    rail_dk = (52, 62, 78, 255)

    # Low stone plinth at base (y 16..21)
    for y in range(16, 22):
        for x in range(w):
            if y == 16 or y == 21:
                px[x, y] = out
            elif y == 17:
                px[x, y] = st_hi
            elif y <= 19:
                px[x, y] = st_mid
            else:
                px[x, y] = st_dk

    # Top handrail (y 5..7) & subtle lower bar (y 13)
    for x in range(w):
        px[x, 5] = out
        px[x, 6] = st_hi
        px[x, 7] = st_dk
        px[x, 13] = rail_dk

    # Crisp wrought-iron vertical balusters every 8px
    for bx in range(4, w, 8):
        if bx in (4, 36):
            continue
        for y in range(8, 16):
            px[bx, y] = rail_hi if y < 12 else rail_dk
            if bx + 1 < w:
                px[bx + 1, y] = rail_dk

    # Carved stone piers at x=4 and x=36 (width 7)
    for cx in (4, 36):
        for y in range(3, 21):
            hw = 4 if y in (3, 4, 5) else 3
            for dx in range(-hw, hw + 1):
                xx = (cx + dx) % w
                if abs(dx) == hw or y == 3:
                    px[xx, y] = out
                elif dx < 0 or y == 4:
                    px[xx, y] = st_hi
                elif dx <= 1:
                    px[xx, y] = st_mid
                else:
                    px[xx, y] = st_dk

    return im


def make_park_bench() -> Image.Image:
    """Cozy 32x16 seaside wooden promenade bench with warm espresso outline."""
    w, h = 32, 16
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    out = (64, 44, 38, 255)
    wd_hi = (218, 158, 98, 255)
    wd_mid = (176, 116, 68, 255)
    wd_dk = (122, 76, 46, 255)
    iron = (54, 64, 80, 255)

    # Backrest slats (y 3..4, 6..7)
    for sy in (3, 6):
        for x in range(4, 28):
            px[x, sy - 1] = out
            px[x, sy] = wd_hi
            px[x, sy + 1] = wd_mid
        px[3, sy] = out
        px[28, sy] = out
    # Seat plank (y 10..11)
    for x in range(3, 29):
        px[x, 9] = out
        px[x, 10] = wd_hi
        px[x, 11] = wd_dk
        px[x, 12] = out
    # Iron frame legs & armrests
    for lx in (5, 6, 25, 26):
        for y in range(2, 16):
            px[lx, y] = iron if lx in (5, 25) else out
    for ax in (3, 4, 27, 28):
        px[ax, 8] = iron
        px[ax, 9] = out
    return im


def make_banyan_tree() -> Image.Image:
    """
    High-craft 78x88 coastal banyan tree with hand-clustered 16-bit pixel foliage:
      - Gnarled multi-root buttress trunk & visible interior V-boughs with bark grain
      - Braided hanging aerial roots with warm/shadow depth
      - Overlapping scalloped leaf-tuft clusters (NOT smooth ovals!) with sunlit lime crescents,
        deep pine shadow pockets underneath each upper tuft, and subtle selective outlines.
    """
    w, h = 78, 88
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    out_bark = (58, 38, 34, 255)
    bark_hi = (190, 144, 102, 255)
    bark_mid = (146, 102, 70, 255)
    bark_dk = (98, 66, 48, 255)
    bark_deep = (72, 48, 38, 255)

    # 1) Sculpted trunk, flaring buttress roots & forked upper boughs (y 34..86)
    for y in range(44, 87):
        t = (y - 44) / 42.0
        flare = (t ** 2.1) * 9.5
        half_w = 4.6 + flare
        cx = 39.0 + math.sin(y * 0.14) * 1.2
        for x in range(int(cx - half_w - 1), int(cx + half_w + 2)):
            if not (0 <= x < w):
                continue
            d = (x - cx) / max(1.0, half_w)
            if abs(d) <= 1.0:
                # Carve hollow arch between buttress roots near base
                if y >= 81 and abs(x - (cx + 1)) <= (y - 80) * 0.9:
                    continue
                if abs(d) > 0.85 or y == 86:
                    px[x, y] = out_bark
                else:
                    # Organic vertical bark ridge striation
                    ridge = math.sin((x - cx) * 1.45 + y * 0.18)
                    if d < -0.32 or (d < 0.05 and ridge > 0.55):
                        px[x, y] = bark_hi
                    elif d < 0.30 and ridge > -0.4:
                        px[x, y] = bark_mid
                    elif d < 0.65:
                        px[x, y] = bark_dk
                    else:
                        px[x, y] = bark_deep

    # Exposed upper forked branches extending into lower canopy hollows
    branches = [
        (37.0, 50.0, 22.0, 36.0, 2.3),
        (41.0, 49.0, 57.0, 37.0, 2.2),
        (39.0, 46.0, 38.0, 32.0, 2.0),
    ]
    for x0, y0, x1, y1, rad in branches:
        for i in range(28):
            s = i / 27.0
            bx = x0 + (x1 - x0) * s
            by = y0 + (y1 - y0) * s
            r = rad * (1.0 - s * 0.4)
            for oy in range(-int(r) - 1, int(r) + 2):
                for ox in range(-int(r) - 1, int(r) + 2):
                    ix, iy = int(round(bx + ox)), int(round(by + oy))
                    if 0 <= ix < w and 0 <= iy < h and ox * ox + oy * oy <= r * r:
                        px[ix, iy] = bark_hi if oy < 0 else (bark_mid if oy == 0 else bark_deep)

    # Braided hanging banyan aerial roots (layered left/right with subtle sway & root tips)
    aerial = [
        (18, 45, 25), (21, 47, 17), (26, 46, 22),
        (51, 47, 23), (56, 46, 18), (60, 45, 14),
    ]
    for rx, ry0, rlen in aerial:
        for dy in range(rlen):
            sw = int(round(math.sin(dy * 0.25 + rx) * 0.6))
            xx, yy = rx + sw, ry0 + dy
            if 0 <= xx < w and 0 <= yy < h:
                px[xx, yy] = bark_dk if dy < rlen - 3 else bark_deep
                if dy < rlen - 5 and xx - 1 >= 0:
                    px[xx - 1, yy] = bark_mid if (dy % 3 != 0) else bark_hi

    # Tiny sunlit coastal grass tuft grounding trunk base
    out_leaf = (28, 54, 46, 255)
    c_rim = (212, 236, 148, 255)
    c_hi = (150, 202, 104, 255)
    c_mid = (88, 154, 86, 255)
    c_sh = (50, 106, 70, 255)
    c_dk = (34, 72, 56, 255)
    for gx, gh in ((27, 4), (29, 5), (31, 3), (48, 3), (50, 5), (52, 4)):
        for dy in range(gh):
            px[gx, 86 - dy] = c_hi if dy >= gh - 2 else c_sh

    # 2) Hand-clustered multi-tier leaf canopy:
    # Build from back/deep shadow clusters forward to bright sunlit crown tufts,
    # stamping scalloped leaf-mounds so EVERY tuft casts a tiny dark underside pocket!
    def stamp_leaf_tuft(
        buf: list[list[tuple[int, int, int, int] | None]],
        cx: int,
        cy: int,
        rx: int,
        ry: int,
        tier: int,
        seed: int,
    ) -> None:
        # tier: 0=deep backdrop, 1=mid-shade, 2=mid-lit, 3=sunlit top crown
        for y in range(max(2, cy - ry - 2), min(h - 2, cy + ry + 3)):
            for x in range(max(2, cx - rx - 2), min(w - 2, cx + rx + 3)):
                nx = (x - cx) / max(1.0, rx)
                ny = (y - cy) / max(1.0, ry)
                ang = math.atan2(ny, nx)
                # Multi-frequency organic pixel leaf scallop silhouette
                scallop = (
                    math.sin(ang * 5.0 + seed * 1.3) * 0.13
                    + math.cos(ang * 9.0 - seed * 0.7) * 0.08
                )
                dist = nx * nx + ny * ny
                if dist > 1.0 + scallop:
                    continue
                # Sub-cluster scalloped highlight inside each tuft (sun from top-left!)
                lv = -(nx * 0.48 + ny * 0.92) + math.sin(ang * 6.0 + seed) * 0.12
                # Crisp leaf-shingle micro-pattern (deterministic, never noisy salt/pepper)
                shingle = ((x + (y // 2) * 3 + seed) % 5 == 0) and ny < 0.25
                if tier == 0:
                    col = c_sh if lv > 0.38 else c_dk
                elif tier == 1:
                    if lv > 0.55:
                        col = c_mid
                    elif lv > -0.1:
                        col = c_sh
                    else:
                        col = c_dk
                elif tier == 2:
                    if lv > 0.72 or (lv > 0.45 and shingle):
                        col = c_hi
                    elif lv > 0.08:
                        col = c_mid
                    elif lv > -0.35:
                        col = c_sh
                    else:
                        col = c_dk
                else:
                    if lv > 0.80 or (lv > 0.55 and shingle):
                        col = c_rim
                    elif lv > 0.24:
                        col = c_hi
                    elif lv > -0.22:
                        col = c_mid
                    else:
                        col = c_sh
                buf[y][x] = col

    canopy: list[list[tuple[int, int, int, int] | None]] = [[None] * w for _ in range(h)]

    # Layer 0: Deep underside backdrop pockets (visible between trunk boughs)
    for idx, (cx, cy, rx, ry) in enumerate([
        (20, 44, 11, 7), (33, 45, 11, 7), (46, 45, 11, 7), (58, 43, 10, 7),
        (13, 38, 9, 7), (65, 38, 9, 7),
    ]):
        stamp_leaf_tuft(canopy, cx, cy, rx, ry, 0, idx + 1)

    # Layer 1: Mid-shadow structural bough mounds
    for idx, (cx, cy, rx, ry) in enumerate([
        (16, 36, 11, 8), (28, 39, 12, 8), (41, 40, 12, 8), (53, 39, 12, 8), (63, 35, 10, 8),
        (23, 27, 11, 8), (55, 28, 11, 8),
    ]):
        stamp_leaf_tuft(canopy, cx, cy, rx, ry, 1, idx + 11)

    # Layer 2: Rich sunlit mid-canopy overlapping foliage clusters (leaving branch peeks!)
    for idx, (cx, cy, rx, ry) in enumerate([
        (14, 31, 9, 7), (25, 32, 10, 7), (38, 33, 11, 7), (51, 33, 10, 7), (62, 31, 9, 7),
        (20, 23, 10, 7), (33, 25, 11, 7), (47, 25, 10, 7), (58, 24, 9, 7),
    ]):
        stamp_leaf_tuft(canopy, cx, cy, rx, ry, 2, idx + 23)

    # Layer 3: Sun-kissed top crown leaf-puffs catching golden-lime daylight!
    for idx, (cx, cy, rx, ry) in enumerate([
        (22, 18, 9, 6), (34, 14, 11, 7), (46, 16, 10, 7), (55, 20, 8, 6),
        (16, 26, 7, 5), (29, 22, 9, 6), (42, 22, 9, 6), (38, 10, 8, 5),
        (30, 30, 8, 5), (47, 29, 8, 5),
    ]):
        stamp_leaf_tuft(canopy, cx, cy, rx, ry, 3, idx + 41)

    # Add subtle asymmetric deep leaf-pocket shading (never symmetric holes that read like eyes!)
    for hx, hy in ((22, 35), (53, 33)):
        canopy[hy][hx] = c_dk
        canopy[hy][hx + 1] = c_dk
        canopy[hy + 1][hx] = out_leaf

    # Composite canopy with selective pixel outline (lighter green along top sunlit rim, deep pine below)
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            col = canopy[y][x]
            if col is None:
                continue
            is_edge = (
                canopy[y - 1][x] is None
                or canopy[y + 1][x] is None
                or canopy[y][x - 1] is None
                or canopy[y][x + 1] is None
            )
            if is_edge:
                top_lit = canopy[y - 1][x] is None and y < 29 and col in (c_rim, c_hi)
                px[x, y] = c_sh if top_lit else out_leaf
            else:
                px[x, y] = col

    return im


def make_palm_tree() -> Image.Image:
    """
    High-craft 62x98 coastal coconut palm tree with feathered pinnate leaflets:
      - Curved ringed warm-tan trunk with diagonal chevron bark notches & sandy root grass
      - Layered crown of 3 deep back fronds + 6 bright sunlit front fronds
      - Every frond features an arching spine + distinct hanging pixel leaflets (serrated tips!)
      - Detailed shaded coconut cluster tucked into the frond crown.
    """
    w, h = 62, 98
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    out = (58, 42, 36, 255)
    t_hi = (218, 178, 132, 255)
    t_mid = (168, 126, 88, 255)
    t_dk = (120, 84, 58, 255)
    t_deep = (86, 58, 42, 255)

    # 1) Curved ringed palm trunk (y 25..96) with stepped bark segments
    for y in range(25, 97):
        t = (y - 25) / 71.0
        cx = 31.0 + math.sin(t * 2.25) * 4.4 - (1.0 - t) * 2.6
        # Slight bulge on each 5px trunk segment ring + root flare at bottom
        ring_phase = y % 5
        ring_flare = 0.45 if ring_phase == 4 else 0.0
        root_flare = ((max(0.0, t - 0.85) / 0.15) ** 1.7) * 3.0
        hw = 2.0 + t * 2.3 + ring_flare + root_flare
        for x in range(int(cx - hw - 1), int(cx + hw + 2)):
            if not (0 <= x < w):
                continue
            d = (x - cx) / max(1.0, hw)
            if abs(d) <= 1.0:
                if abs(d) > 0.82 or y == 96:
                    px[x, y] = out
                elif ring_phase == 0:
                    px[x, y] = t_deep if d > 0.0 else t_dk
                elif ring_phase == 1 and d < 0.25:
                    px[x, y] = t_hi
                elif d < -0.2:
                    px[x, y] = t_hi
                elif d < 0.35:
                    px[x, y] = t_mid
                else:
                    px[x, y] = t_dk

    # Coastal grass blades at trunk base
    out_l = (28, 54, 46, 255)
    c_rim = (210, 234, 144, 255)
    c_hi = (146, 200, 102, 255)
    c_mid = (84, 150, 84, 255)
    c_sh = (48, 102, 68, 255)
    c_dk = (34, 72, 56, 255)
    for gx, gh in ((24, 4), (26, 6), (28, 3), (35, 4), (37, 5), (39, 3)):
        for dy in range(gh):
            px[gx, 96 - dy] = c_hi if dy >= gh - 2 else c_sh

    # 2) Feathered Pinnate Fronds (back shadow layer first, then sunlit foreground fronds!)
    ox, oy = 28.5, 25.0

    def draw_pinnate_frond(
        dx: float,
        dy: float,
        droop: float,
        back_layer: bool,
        leaflet_scale: float = 1.0,
    ) -> None:
        steps = 44
        # First draw drooping serrated leaflets hanging off the curved central rib
        for i in range(4, steps - 1, 2):
            s = i / steps
            fx = ox + dx * s
            fy = oy + dy * s + (s * s) * droop
            # Leaflet length peaks at mid-frond, tapers sharply near crown & tip
            llen = (2.4 + 6.8 * math.sin(s * math.pi)) * leaflet_scale
            # Leaflets hang mostly downward with subtle wind-sweep along frond direction
            dir_x = 0.22 * (1.0 if dx >= 0 else -1.0)
            for k in range(int(round(llen)) + 1):
                u = k / max(1.0, llen)
                lx = int(round(fx + dir_x * k))
                ly = int(round(fy + k * 0.92 + (u * u) * 0.8))
                if not (1 <= lx < w - 1 and 1 <= ly < h - 1):
                    continue
                if back_layer:
                    px[lx, ly] = out_l if k >= int(llen) else (c_sh if u < 0.45 else c_dk)
                else:
                    if k >= int(llen):
                        px[lx, ly] = out_l
                    elif u < 0.28 and s < 0.72:
                        px[lx, ly] = c_hi if (i % 4 == 0) else c_mid
                    elif u < 0.65:
                        px[lx, ly] = c_mid
                    else:
                        px[lx, ly] = c_sh
                # Add 1px width to thicker mid-frond leaflets so they read cleanly at 1:1 scale
                if 0.2 < s < 0.78 and k < llen * 0.65:
                    lx2 = lx + (1 if dx >= 0 else -1)
                    if 1 <= lx2 < w - 1:
                        px[lx2, ly] = c_dk if back_layer else (c_sh if u > 0.4 else c_mid)

        # Draw crisp upper sunlit frond rib (rachis) arching cleanly across the top
        for i in range(steps + 1):
            s = i / steps
            fx = ox + dx * s
            fy = oy + dy * s + (s * s) * droop
            ix, iy = int(round(fx)), int(round(fy))
            if 1 <= ix < w - 1 and 1 <= iy < h - 1:
                if back_layer:
                    px[ix, iy] = c_mid if s < 0.6 else c_sh
                    px[ix, iy - 1] = out_l
                else:
                    px[ix, iy - 1] = c_sh if s < 0.55 else out_l
                    px[ix, iy] = c_rim if s < 0.58 else c_hi
                    px[ix, iy + 1] = c_hi if s < 0.4 else c_mid

    # Back fronds (deeper shade for lush 3D crown volume)
    for dx, dy, droop in [(-24.0, -5.0, 12.0), (25.0, -3.0, 12.0), (-5.0, -18.0, 7.0)]:
        draw_pinnate_frond(dx, dy, droop, True, 0.92)

    # Crown husk collar + 4 glossy coconuts
    for cx, cy in ((26, 25), (30, 25), (28, 27), (27, 23)):
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if abs(dx) + abs(dy) <= 1:
                    col = out if (dy == 1 and dx == 0) else (t_hi if (dx == -1 or dy == -1) else t_dk)
                    px[cx + dx, cy + dy] = col

    # Front sunlit fronds (graceful coastal breeze arc)
    for dx, dy, droop, sc in [
        (-25.0, 2.0, 14.0, 1.05),
        (-20.0, -12.0, 10.0, 0.96),
        (-8.0, -19.0, 7.0, 0.85),
        (9.0, -18.0, 7.5, 0.88),
        (22.0, -10.0, 10.5, 0.98),
        (27.0, 3.0, 13.5, 1.05),
        (16.0, 11.0, 9.5, 0.82),
    ]:
        draw_pinnate_frond(dx, dy, droop, False, sc)

    return im


def make_planter_bush() -> Image.Image:
    """High-craft 34x22 carved terracotta street planter with scalloped shrubs & bougainvillea."""
    w, h = 34, 22
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    out = (58, 42, 38, 255)
    pot_rim = (234, 158, 112, 255)
    pot_hi = (212, 126, 86, 255)
    pot_mid = (176, 94, 64, 255)
    pot_dk = (122, 62, 46, 255)
    c_rim = (206, 232, 148, 255)
    c_hi = (146, 198, 104, 255)
    c_mid = (84, 150, 84, 255)
    c_sh = (46, 98, 66, 255)
    c_dk = (32, 66, 52, 255)
    blossom = (234, 98, 86, 255)
    blossom_hi = (254, 188, 162, 255)

    # Carved terracotta planter box (y 13..21) with recessed front panel
    for y in range(13, 22):
        x0 = 3 if y <= 15 else 5
        x1 = 30 if y <= 15 else 28
        for x in range(x0, x1 + 1):
            if y in (13, 21) or x in (x0, x1) or (y == 15 and x in (4, 29)):
                px[x, y] = out
            elif y == 14:
                px[x, y] = pot_rim if x < 24 else pot_hi
            elif y == 16:
                px[x, y] = pot_dk
            elif 17 <= y <= 19 and 9 <= x <= 24:
                # Subtle inset relief panel
                px[x, y] = pot_dk if (y == 17 or x == 9) else (pot_hi if (y == 19 or x == 24) else pot_mid)
            elif x < 12:
                px[x, y] = pot_hi
            elif x < 23:
                px[x, y] = pot_mid
            else:
                px[x, y] = pot_dk

    # Scalloped multi-tuft foliage crown (layered back-to-front)
    tufts = [
        (8, 11, 5, 4, 0), (17, 10, 6, 4, 0), (26, 11, 5, 4, 0),
        (11, 8, 5, 4, 1), (22, 8, 5, 4, 1), (16, 6, 6, 4, 2),
        (7, 10, 4, 3, 1), (27, 10, 4, 3, 1),
    ]
    canopy: list[list[tuple[int, int, int, int] | None]] = [[None] * w for _ in range(h)]
    for idx, (cx, cy, rx, ry, tier) in enumerate(tufts):
        for y in range(1, 14):
            for x in range(1, w - 1):
                nx = (x - cx) / rx
                ny = (y - cy) / ry
                sc = math.sin(math.atan2(ny, nx) * 5.0 + idx) * 0.14
                if nx * nx + ny * ny <= 1.0 + sc:
                    lv = -(nx * 0.4 + ny * 0.9)
                    if tier == 0:
                        canopy[y][x] = c_sh if lv > 0.2 else c_dk
                    elif tier == 1:
                        canopy[y][x] = c_hi if lv > 0.5 else (c_mid if lv > -0.1 else c_sh)
                    else:
                        canopy[y][x] = c_rim if lv > 0.7 else (c_hi if lv > 0.2 else c_mid)

    for y in range(1, 14):
        for x in range(1, w - 1):
            col = canopy[y][x]
            if col is None:
                continue
            edge = (
                canopy[y - 1][x] is None
                or canopy[y + 1][x] is None
                or canopy[y][x - 1] is None
                or canopy[y][x + 1] is None
            )
            px[x, y] = (28, 54, 46, 255) if edge else col

    # Deliberate bougainvillea blossom sprigs
    for fx, fy in ((8, 9), (15, 5), (21, 7), (25, 10), (12, 10), (18, 9)):
        px[fx, fy] = blossom_hi
        px[fx + 1, fy] = blossom
        px[fx, fy + 1] = blossom
    return im


def make_vending_machine() -> tuple[Image.Image, Image.Image]:
    """
    28x44 coastal sidewalk retro cold-drink vending machine with surgical glowing showcase.
    Adds contemporary seaside town texture & cozy night lighting accent along open stretches.
    """
    w, h = 28, 44
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    out = (48, 46, 56, 255)
    body_hi = (246, 240, 226, 255)
    body_mid = (218, 214, 202, 255)
    body_sh = (168, 170, 174, 255)
    teal_hi = (102, 186, 188, 255)
    teal_dk = (52, 118, 134, 255)
    glass_bg = (224, 240, 246, 255)
    dark_slot = (46, 54, 68, 255)
    can_cols = [
        (224, 86, 72, 255),
        (82, 176, 198, 255),
        (146, 198, 104, 255),
        (244, 196, 92, 255),
    ]

    # Outer cabinet (x=3..24, y=3..41) + feet (y=42..43)
    for y in range(3, 42):
        for x in range(3, 25):
            if y in (3, 41) or x in (3, 24):
                px[x, y] = out
            elif y <= 7:
                px[x, y] = teal_hi if y <= 5 else teal_dk
            elif x <= 5:
                px[x, y] = body_hi
            elif x >= 22:
                px[x, y] = body_sh
            else:
                px[x, y] = body_mid
    # Feet
    for fx in (5, 6, 7, 20, 21, 22):
        px[fx, 42] = out
        px[fx, 43] = out

    # Top glowing marquee bar (x=6..21, y=5..6)
    for x in range(6, 22):
        px[x, 5] = body_hi
        px[x, 6] = (244, 198, 102, 255) if x % 3 != 0 else teal_hi
        epx[x, 5] = (255, 244, 196, 220)
        epx[x, 6] = (146, 232, 252, 200)

    # Illuminated drink display window (x=6..21, y=9..24)
    for y in range(9, 25):
        for x in range(6, 22):
            if y in (9, 24) or x in (6, 21):
                px[x, y] = out
            else:
                px[x, y] = glass_bg
                epx[x, y] = (232, 246, 255, 195)
    # 3 shelves of colorful pixel drink cans
    for row_idx, sy in enumerate((13, 18, 23)):
        for x in range(7, 21):
            px[x, sy] = body_sh
            epx[x, sy] = (140, 160, 180, 70)
        for ci, cx in enumerate((8, 11, 14, 17)):
            col = can_cols[(ci + row_idx) % len(can_cols)]
            px[cx, sy - 3] = col
            px[cx + 1, sy - 3] = col
            px[cx, sy - 2] = col
            px[cx + 1, sy - 2] = body_hi
            px[cx, sy - 1] = col
            px[cx + 1, sy - 1] = col
            epx[cx, sy - 2] = (col[0], col[1], col[2], 220)

    # Push buttons strip & coin slot (y=26..29)
    for bx in (8, 11, 14, 17):
        px[bx, 27] = teal_hi
        epx[bx, 27] = (128, 236, 255, 230)
    px[20, 26] = dark_slot
    px[20, 27] = dark_slot
    px[20, 28] = (244, 196, 92, 255)
    epx[20, 28] = (255, 212, 112, 220)

    # Recessed pickup dispenser chute (x=6..20, y=32..38)
    for y in range(32, 39):
        for x in range(6, 21):
            if y in (32, 38) or x in (6, 20):
                px[x, y] = out
            elif y == 33:
                px[x, y] = (28, 34, 46, 255)
            else:
                px[x, y] = dark_slot
    return im, em


def make_coastal_signpost() -> Image.Image:
    """28x50 seaside directional highway/promenade signpost with crisp enamel plaques."""
    w, h = 28, 50
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    out = (46, 52, 66, 255)
    pole_hi = (212, 220, 228, 255)
    pole_dk = (116, 128, 144, 255)
    blue_hi = (88, 166, 198, 255)
    blue_mid = (52, 118, 152, 255)
    cream = (246, 240, 226, 255)
    amber = (238, 174, 86, 255)

    # Vertical steel signpost pole + concrete footing
    for y in range(4, 49):
        px[13, y] = out
        px[14, y] = pole_hi
        px[15, y] = pole_dk
        px[16, y] = out
    for y in range(44, 50):
        for x in range(11, 19):
            px[x, y] = out if (y in (44, 49) or x in (11, 18)) else (pole_hi if x < 15 else pole_dk)

    # Upper right-pointing coastal route sign (x=6..25, y=8..16)
    for y in range(8, 17):
        tip = max(0, abs(y - 12) - 1)
        x1 = 26 - tip
        for x in range(6, x1 + 1):
            if y in (8, 16) or x == 6 or x == x1:
                px[x, y] = out
            elif y == 9:
                px[x, y] = blue_hi
            elif y in (11, 13) and 9 <= x <= 20 and x % 3 != 0:
                px[x, y] = cream
            else:
                px[x, y] = blue_mid

    # Lower left-pointing warm harbor plaque (x=2..21, y=20..27)
    for y in range(20, 28):
        tip = max(0, abs(y - 23) - 1)
        x0 = 2 + tip
        for x in range(x0, 22):
            if y in (20, 27) or x == x0 or x == 21:
                px[x, y] = out
            elif y == 21:
                px[x, y] = cream
            elif y in (23, 24) and 7 <= x <= 18 and x % 3 != 1:
                px[x, y] = out
            else:
                px[x, y] = amber
    return im


def make_coastal_kiosk() -> tuple[Image.Image, Image.Image]:
    """
    50x44 cozy seaside striped-awning tea & newsstand kiosk with warm hanging counter bulb.
    Fills mid-route coastal plazas with rich lived-in pixel detail.
    """
    w, h = 50, 44
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    out = (58, 42, 38, 255)
    wd_hi = (224, 172, 114, 255)
    wd_mid = (182, 124, 76, 255)
    wd_dk = (128, 82, 52, 255)
    cream = (246, 238, 218, 255)
    coral = (214, 92, 72, 255)
    coral_hi = (242, 134, 106, 255)
    inner_dk = (66, 56, 62, 255)
    teal = (86, 168, 174, 255)
    gold = (252, 214, 118, 255)

    # Sloped striped scalloped awning (y=5..16, x=2..47)
    for y in range(5, 17):
        x0 = max(2, 6 - (y - 5) // 2)
        x1 = min(47, 43 + (y - 5) // 2)
        for x in range(x0, x1 + 1):
            stripe = ((x - 2) // 5) % 2 == 0
            if y == 5 or x in (x0, x1):
                px[x, y] = out
            elif y == 16:
                px[x, y] = out if ((x % 5) in (0, 4)) else (coral if stripe else cream)
            elif y == 15:
                px[x, y] = coral if stripe else (218, 206, 184, 255)
            else:
                px[x, y] = (coral_hi if y < 9 else coral) if stripe else cream

    # Recessed counter opening interior + side wooden posts (y=17..28)
    for y in range(17, 29):
        for x in range(6, 44):
            if x in (6, 43):
                px[x, y] = out
            elif x in (7, 8, 41, 42):
                px[x, y] = wd_hi if x in (7, 41) else wd_dk
            else:
                px[x, y] = inner_dk
                if y >= 19 and x >= 11 and x <= 38:
                    epx[x, y] = (255, 202, 118, 125)

    # Cozy hanging Edison bulb under awning center (x=24..25, y=18..20)
    px[24, 17] = out
    px[25, 17] = out
    for y in (18, 19, 20):
        for x in (24, 25):
            px[x, y] = gold if y == 19 else cream
            epx[x, y] = (255, 240, 170, 255)

    # Tea jugs & stacked newspapers on counter ledge (y=23..27)
    for jx, col in ((13, teal), (18, gold), (29, cream), (34, coral)):
        for y in range(24, 28):
            for x in range(jx, jx + 3):
                px[x, y] = col if y > 24 else cream

    # Countertop shelf & wood-paneled lower stall base (y=28..43)
    for x in range(4, 46):
        px[x, 28] = out
        px[x, 29] = wd_hi
        px[x, 30] = wd_dk
        px[x, 31] = out
    for y in range(32, 44):
        for x in range(6, 44):
            if y == 43 or x in (6, 43):
                px[x, y] = out
            elif (x - 6) % 6 == 0:
                px[x, y] = wd_dk
            elif (x - 6) % 6 == 1:
                px[x, y] = wd_hi
            else:
                px[x, y] = wd_mid
    # Small menu chalkboard on lower front center (x=17..32, y=34..40)
    for y in range(34, 41):
        for x in range(17, 33):
            if y in (34, 40) or x in (17, 32):
                px[x, y] = out
            elif y in (36, 38) and 20 <= x <= 29 and x % 2 == 0:
                px[x, y] = cream
            else:
                px[x, y] = (46, 62, 66, 255)
    return im, em


def make_streetlamp() -> tuple[Image.Image, Image.Image]:
    """Slender 16x64 wrought-iron twin-globe streetlamp + exact glass globe emissive."""
    w, h = 16, 64
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    iron_dk = (42, 50, 66, 255)
    iron_mid = (72, 86, 104, 255)
    iron_hi = (126, 144, 162, 255)
    glass_core = (255, 246, 198, 255)
    glass_warm = (248, 202, 114, 255)

    for y in range(11, 63):
        hw = 3 if y >= 58 else (2 if y >= 52 else 1)
        for x in range(8 - hw, 8 + hw):
            px[x, y] = iron_hi if x == 8 - hw else (iron_mid if x == 8 else iron_dk)
    for x in range(3, 13):
        px[x, 13] = iron_mid if x % 2 == 0 else iron_dk
    for ax in (3, 12):
        px[ax, 12] = iron_dk
        px[ax, 11] = iron_mid
        for dx in (-2, -1, 0, 1, 2):
            px[ax + dx, 6] = iron_dk
        for dx in (-1, 0, 1):
            px[ax + dx, 5] = iron_mid
        for dy in (7, 8, 9, 10):
            for dx in (-1, 0, 1):
                core = (dx == 0 and dy in (8, 9))
                px[ax + dx, dy] = glass_core if core else glass_warm
                epx[ax + dx, dy] = (255, 238, 166, 255) if core else (255, 194, 96, 225)
    return im, em


def make_lantern_garland(phase: int) -> tuple[Image.Image, Image.Image]:
    """Clean 64x20 red-and-gold night-market festival lantern garland + lantern-only emissive."""
    w, h = 64, 20
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()
    wire = (52, 46, 54, 255)
    red_hi = (246, 124, 82, 255)
    red_mid = (206, 66, 54, 255)
    gold = (252, 214, 116, 255)

    for x in range(w):
        t = x / (w - 1)
        sag = int(round(math.sin(t * math.pi) * 6.0))
        px[x, 2 + sag] = wire

    for idx, lx in enumerate((10, 24, 39, 53)):
        t = lx / (w - 1)
        sag = int(round(math.sin(t * math.pi) * 6.0))
        sway = (1 if (idx % 2 == 0) else -1) if phase == 1 else 0
        cx = lx + sway
        cy = 7 + sag
        px[cx, cy - 3] = gold
        for dy in range(-2, 3):
            hw = 2 if abs(dy) <= 1 else 1
            for dx in range(-hw, hw + 1):
                xx, yy = cx + dx, cy + dy
                if 0 <= xx < w and 0 <= yy < h:
                    if dy == 0 and abs(dx) <= 1:
                        px[xx, yy] = gold if dx == 0 else red_hi
                        epx[xx, yy] = (255, 226, 138, 255)
                    else:
                        px[xx, yy] = red_hi if dx < 0 else red_mid
                        epx[xx, yy] = (255, 118, 72, 235)
        if cy + 3 < h:
            px[cx, cy + 3] = gold
    return im, em


def make_fishing_boat() -> tuple[Image.Image, Image.Image]:
    """Charming 44x22 coastal fishing boat for the mid-background bay water."""
    w, h = 44, 22
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    out = (48, 52, 66, 255)
    hull_hi = (234, 224, 206, 255)
    hull_red = (196, 86, 66, 255)
    hull_dk = (118, 78, 56, 255)
    cab_hi = (112, 174, 184, 255)
    cab_dk = (64, 112, 130, 255)
    win = (255, 220, 132, 255)

    for y in range(13, 21):
        shrink = max(0, y - 15) * 2
        x0 = 3 + shrink
        x1 = 40 - shrink
        for x in range(x0, x1 + 1):
            if y in (13, 20) or x in (x0, x1):
                px[x, y] = out
            elif y == 14:
                px[x, y] = hull_hi
            elif y <= 16:
                px[x, y] = hull_red
            else:
                px[x, y] = hull_dk
    for y in range(6, 14):
        for x in range(15, 29):
            if y == 6 or x in (15, 28):
                px[x, y] = out
            elif 8 <= y <= 10 and x in (17, 18, 19, 22, 23, 24):
                px[x, y] = win
                epx[x, y] = (255, 214, 120, 235)
            else:
                px[x, y] = cab_hi if y < 10 else cab_dk
    for y in range(2, 6):
        px[22, y] = out
    px[22, 1] = win
    epx[22, 1] = (255, 234, 154, 255)
    return im, em


def make_distant_hills() -> Image.Image:
    """Seamless 280x44 misty coastal mountain silhouette (zero repeating landmark clutter)."""
    w, h = 280, 44
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    hill_far = (154, 182, 202, 255)
    hill_mid = (124, 156, 180, 255)
    hill_rim = (196, 216, 226, 255)

    for x in range(w):
        t = (x / w) * math.tau
        h1 = int(16 + math.sin(t * 2.0) * 8 + math.cos(t * 3.0 + 0.7) * 4)
        h2 = int(24 + math.sin(t * 3.0 + 1.8) * 6 + math.sin(t * 5.0) * 2)
        for y in range(max(0, h1), h):
            px[x, y] = hill_rim if y == h1 else hill_far
        for y in range(max(0, h2), h):
            px[x, y] = hill_mid
    return im


def make_distant_towers() -> tuple[Image.Image, Image.Image]:
    """One-of-a-kind 104x54 distant Glass Bay Twin Towers landmark across the bay."""
    w, h = 104, 54
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    tw_hi = (168, 198, 216, 255)
    tw_mid = (130, 162, 188, 255)
    tw_dk = (96, 126, 154, 255)

    towers = [
        (4, 24, 10, 30),
        (17, 16, 12, 38),
        (33, 6, 14, 48),   # Twin Tower A
        (52, 10, 14, 44),  # Twin Tower B
        (69, 20, 12, 34),
        (84, 28, 10, 26),
    ]
    for tidx, (tx, ty, tw, th) in enumerate(towers):
        for y in range(ty, min(h, ty + th)):
            for x in range(tx, min(w, tx + tw)):
                if x == tx:
                    px[x, y] = tw_hi
                elif x >= tx + tw - 2:
                    px[x, y] = tw_dk
                else:
                    px[x, y] = tw_mid
                if y > ty + 3 and (y - ty) % 4 == 0 and (x - tx) % 3 == 1 and x < tx + tw - 2:
                    if ((x * 7 + y * 13 + tidx * 5) % 11) < 4:
                        warm = ((x + y) % 3) != 0
                        epx[x, y] = (255, 224, 152, 195) if warm else (146, 224, 250, 180)
    # Skybridge linking Twin Tower A & B
    for y in (22, 23, 24):
        for x in range(47, 52):
            px[x, y] = tw_hi if y == 22 else tw_dk
            if y == 23:
                epx[x, y] = (156, 232, 252, 185)
    return im, em


def make_distant_ferris_wheel() -> tuple[Image.Image, Image.Image]:
    """One-of-a-kind 42x46 delicate far-off coastal Ferris wheel silhouette across the bay."""
    w, h = 42, 46
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    rim_hi = (176, 204, 222, 255)
    spoke = (146, 174, 196, 255)
    leg = (96, 126, 154, 255)

    fcx, fcy, fr = 21, 20, 15
    for a_deg in range(0, 360, 4):
        ang = math.radians(a_deg)
        fx = int(round(fcx + math.cos(ang) * fr))
        fy = int(round(fcy + math.sin(ang) * fr))
        if 0 <= fx < w and 0 <= fy < h:
            px[fx, fy] = rim_hi
        if a_deg % 45 == 0:
            if 0 <= fx < w and 0 <= fy < h:
                epx[fx, fy] = (255, 214, 136, 195) if (a_deg % 90 == 0) else (138, 224, 248, 185)
            for r in range(3, fr, 3):
                sx = int(round(fcx + math.cos(ang) * r))
                sy = int(round(fcy + math.sin(ang) * r))
                if 0 <= sx < w and 0 <= sy < h:
                    px[sx, sy] = spoke
    for dy in range(0, h - fcy):
        lx = int(round(fcx - dy * 0.34))
        rx = int(round(fcx + dy * 0.34))
        yy = fcy + dy
        if 0 <= yy < h:
            if 0 <= lx < w:
                px[lx, yy] = leg
            if 0 <= rx < w:
                px[rx, yy] = leg
    return im, em


def make_cloud(w: int, h: int, variant: int) -> Image.Image:
    """Clean, fluffy 3-tone cumulus pixel cloud (ZERO random noise)."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    c_hi = (252, 248, 240, 255)
    c_mid = (232, 236, 242, 255)
    c_sh = (196, 208, 224, 255)

    if variant == 0:
        puffs = [
            (w * 0.22, h * 0.68, w * 0.19, h * 0.28),
            (w * 0.42, h * 0.46, w * 0.22, h * 0.42),
            (w * 0.64, h * 0.54, w * 0.20, h * 0.36),
            (w * 0.80, h * 0.70, w * 0.16, h * 0.24),
        ]
    else:
        puffs = [
            (w * 0.28, h * 0.66, w * 0.22, h * 0.30),
            (w * 0.54, h * 0.48, w * 0.24, h * 0.40),
            (w * 0.76, h * 0.68, w * 0.18, h * 0.26),
        ]

    for y in range(h - 1):
        for x in range(w):
            if any(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0 for cx, cy, rx, ry in puffs):
                yf = y / max(1, h - 1)
                if yf < 0.50:
                    px[x, y] = c_hi
                elif yf < 0.74:
                    px[x, y] = c_mid
                else:
                    px[x, y] = c_sh
    return im


def make_seagull(frame: int) -> Image.Image:
    im = Image.new("RGBA", (11, 7), (0, 0, 0, 0))
    px = im.load()
    hi = (252, 250, 244, 255)
    sh = (156, 174, 194, 255)
    pts = (
        [(1, 2), (2, 2), (3, 3), (4, 3), (5, 4), (6, 3), (7, 3), (8, 2), (9, 2)]
        if frame == 0
        else [(1, 4), (2, 3), (3, 3), (4, 2), (5, 3), (6, 2), (7, 3), (8, 3), (9, 4)]
    )
    for x, y in pts:
        px[x, y] = hi
        if y + 1 < 7:
            px[x, y + 1] = sh
    return im


def make_bridge_railing() -> Image.Image:
    """Clean 64x26 coastal steel-arch bridge railing with subtle cable uprights."""
    w, h = 64, 26
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()

    out = (50, 56, 70, 255)
    steel_hi = (224, 232, 238, 255)
    steel_mid = (164, 180, 196, 255)
    steel_dk = (106, 124, 144, 255)
    accent_red = (196, 86, 66, 255)
    accent_hi = (228, 126, 98, 255)

    # Bottom concrete bridge deck parapet (y 19..25)
    for y in range(19, h):
        for x in range(w):
            if y in (19, h - 1):
                px[x, y] = out
            elif y == 20:
                px[x, y] = steel_hi
            elif y <= 23:
                px[x, y] = steel_mid
            else:
                px[x, y] = steel_dk

    # Horizontal steel safety rails (y=8..9 and y=14)
    for x in range(w):
        px[x, 7] = out
        px[x, 8] = steel_hi
        px[x, 9] = steel_dk
        px[x, 14] = steel_mid
        px[x, 15] = out

    # Vertical steel posts & red-accented bridge hanger uprights
    for x0 in (0, 16, 32, 48):
        is_major = x0 in (0, 32)
        for y in range(3 if is_major else 8, 20):
            if is_major:
                px[x0, y] = out
                px[x0 + 1, y] = accent_hi if y < 12 else steel_hi
                px[x0 + 2, y] = accent_red if y < 12 else steel_mid
                px[x0 + 3, y] = out
            else:
                px[x0 + 1, y] = out
                px[x0 + 2, y] = steel_hi
                px[x0 + 3, y] = out
        if is_major:
            for dx in range(4):
                px[x0 + dx, 2] = out

    return im


def make_glass_plaza() -> tuple[Image.Image, Image.Image]:
    """
    Clean orthogonal 122x116 Glass Bay Electronics Pavilion (玻璃湾 · 新桥电子城).
    Sunlit limestone/cream pilasters + cool maritime glass curtain wall + rooftop solar array
    + surgical warm/cyan lived-in office windows (100% front-elevation, zero perspective tilt).
    """
    w, h = 122, 116
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    out = (50, 48, 56, 255)
    wall_hi = (244, 238, 224, 255)
    wall_mid = (218, 212, 198, 255)
    wall_sh = (176, 174, 168, 255)
    stone_dk = (118, 124, 134, 255)

    glass_hi = (162, 212, 224, 255)
    glass_mid = (106, 168, 188, 255)
    glass_dk = (64, 114, 140, 255)
    glass_deep = (44, 78, 106, 255)

    teal_hi = (88, 174, 180, 255)
    teal_dk = (48, 112, 126, 255)
    gold = (246, 202, 106, 255)
    leaf_hi = (144, 196, 102, 255)
    leaf_dk = (52, 108, 72, 255)

    def rect(x0: int, y0: int, x1: int, y1: int, col: tuple[int, int, int, int]) -> None:
        for yy in range(max(0, y0), min(h, y1 + 1)):
            for xx in range(max(0, x0), min(w, x1 + 1)):
                px[xx, yy] = col

    # 1) Rooftop communications mast + twin solar panels + green roof terrace (y=4..24)
    # Comms mast on left penthouse
    for y in range(4, 18):
        px[24, y] = out
        px[25, y] = wall_mid if y > 8 else out
    px[24, 3] = (232, 92, 72, 255)
    px[25, 3] = (232, 92, 72, 255)
    epx[24, 3] = (255, 108, 84, 255)
    epx[25, 3] = (255, 108, 84, 255)

    # Rooftop mechanical penthouse (x=14..46, y=14..25)
    rect(14, 14, 46, 25, wall_mid)
    rect(15, 15, 45, 17, wall_hi)
    rect(14, 14, 46, 14, out)
    rect(14, 14, 14, 25, out)
    rect(46, 14, 46, 25, out)
    # Penthouse louvers
    for lx in range(18, 42, 4):
        rect(lx, 19, lx + 2, 22, stone_dk)

    # Rooftop angled solar panels (x=54..104, y=15..24)
    for sx in (54, 72, 90):
        rect(sx, 16, sx + 14, 24, glass_deep)
        rect(sx + 1, 17, sx + 13, 18, glass_hi)
        rect(sx + 1, 19, sx + 13, 21, glass_mid)
        rect(sx, 16, sx + 14, 16, out)
        rect(sx, 24, sx + 14, 24, out)
        rect(sx, 16, sx, 24, out)
        rect(sx + 14, 16, sx + 14, 24, out)
        for gx in (sx + 5, sx + 10):
            rect(gx, 17, gx, 23, glass_hi)

    # 2) Main 3-story architectural body (x=6..115, y=24..115)
    rect(6, 24, 115, 115, wall_mid)
    # Top cornice roof lip
    rect(4, 23, 117, 27, wall_hi)
    rect(4, 23, 117, 23, out)
    rect(4, 27, 117, 27, wall_sh)
    rect(4, 23, 4, 27, out)
    rect(117, 23, 117, 27, out)
    # Main side outlines
    rect(6, 27, 6, 115, out)
    rect(115, 27, 115, 115, out)
    rect(6, 115, 115, 115, out)
    # Sunlit left pilaster highlight + right shadow edge
    rect(7, 28, 12, 114, wall_hi)
    rect(110, 28, 114, 114, wall_sh)

    # Upper curtain-wall floors: 3F (y=31..53) and 2F (y=58..80)
    # 5 crisp vertical glass bays separated by cream limestone columns
    bays = [(14, 31), (34, 51), (54, 71), (74, 91), (94, 108)]
    floors = [
        (31, 52, [1, 0, 2, 1, 0]),  # 0=unlit reflective, 1=warm amber office, 2=cyan tech lab
        (58, 79, [2, 1, 1, 0, 2]),
    ]
    for fy0, fy1, states in floors:
        # Horizontal limestone spandrel band above/below floor
        rect(7, fy0 - 3, 114, fy0 - 1, wall_hi)
        rect(7, fy1 + 1, 114, fy1 + 2, wall_sh)
        for (bx0, bx1), st in zip(bays, states):
            # Recessed dark frame
            rect(bx0, fy0, bx1, fy1, out)
            # Glass panes with clean diagonal sunlit sheen
            for y in range(fy0 + 1, fy1):
                for x in range(bx0 + 1, bx1):
                    # Vertical mullion divider in middle of bay
                    if x == (bx0 + bx1) // 2:
                        px[x, y] = stone_dk
                        continue
                    # Horizontal transom divider
                    if y == fy0 + (fy1 - fy0) // 2:
                        px[x, y] = stone_dk
                        continue
                    diag = (x - bx0) + (y - fy0)
                    if diag in (4, 5, 11):
                        px[x, y] = glass_hi
                    elif y < fy0 + 7:
                        px[x, y] = glass_mid
                    else:
                        px[x, y] = glass_dk
                    # Surgical interior lighting (leaving mullions dark and rooms varied!)
                    if st == 1 and y > fy0 + 2:
                        alpha = 205 if y < fy1 - 4 else 145
                        epx[x, y] = (255, 224, 146, alpha)
                    elif st == 2 and y > fy0 + 2:
                        alpha = 195 if y < fy1 - 4 else 140
                        epx[x, y] = (146, 228, 250, alpha)

    # 3) Sleek 2F signboard fascia strip (y=81..88, x=14..108)
    rect(12, 81, 109, 88, teal_dk)
    rect(13, 82, 108, 83, teal_hi)
    rect(12, 81, 109, 81, out)
    rect(12, 88, 109, 88, out)
    rect(12, 81, 12, 88, out)
    rect(109, 81, 109, 88, out)
    # Crisp pixel lettering bars on sign (glowing cool cyan + gold badge)
    rect(18, 84, 24, 86, gold)
    for y in range(84, 87):
        for x in range(18, 25):
            epx[x, y] = (255, 226, 134, 235)
    for lx in (30, 38, 46, 56, 64, 72, 82, 90, 98):
        rect(lx, 84, lx + 4, 86, wall_hi)
        for y in range(84, 87):
            for x in range(lx, lx + 5):
                epx[x, y] = (168, 238, 255, 215)

    # 4) Ground-floor electronics showroom + double glass entrance + stepped plinth (y=89..114)
    # Entrance overhang canopy
    rect(8, 89, 113, 91, stone_dk)
    rect(8, 90, 113, 90, out)

    # Left & right illuminated showroom display windows
    for wx0, wx1 in ((13, 43), (78, 108)):
        rect(wx0, 93, wx1, 111, out)
        rect(wx0 + 1, 94, wx1 - 1, 110, glass_mid)
        rect(wx0 + 1, 94, wx1 - 1, 96, glass_hi)
        # Interior display pedestals (dark silhouettes preserved at night!)
        for px0 in (wx0 + 5, wx0 + 14, wx0 + 22):
            rect(px0, 104, px0 + 4, 110, stone_dk)
            rect(px0 + 1, 100, px0 + 3, 103, gold if px0 % 2 == 0 else teal_hi)
        for y in range(95, 110):
            for x in range(wx0 + 1, wx1):
                if px[x, y] != stone_dk:
                    epx[x, y] = (255, 232, 168, 195 if y < 103 else 140)

    # Central double glass automatic lobby doors (x=48..73, y=93..113)
    rect(48, 93, 73, 113, out)
    rect(49, 94, 72, 112, glass_deep)
    rect(50, 95, 60, 112, glass_dk)
    rect(62, 95, 71, 112, glass_dk)
    rect(61, 94, 61, 112, out)  # center door split
    rect(58, 102, 59, 106, wall_hi)  # handles
    rect(63, 102, 64, 106, wall_hi)
    for y in range(95, 112):
        for x in range(50, 72):
            if x != 61 and px[x, y] != wall_hi:
                epx[x, y] = (255, 236, 178, 175)

    # Subtle potted entryway greenery flanking doors
    for gx in (45, 75):
        rect(gx, 109, gx + 2, 113, stone_dk)
        rect(gx, 105, gx + 2, 108, leaf_dk)
        px[gx + 1, 105] = leaf_hi

    # Clean stone sidewalk step base
    rect(7, 112, 114, 114, wall_sh)
    rect(48, 113, 73, 114, wall_hi)

    return im, em


def make_microvan() -> tuple[Image.Image, Image.Image]:
    """
    Clean orthogonal 92x46 coastal electric microvan (微面) facing right.
    Matches A-Tao trike palette, 1px dark espresso outline, wheel hubs at (22, 40) & (74, 40).
    """
    w, h = 92, 46
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    out = (50, 44, 46, 255)
    body_hi = (248, 242, 228, 255)
    body_mid = (228, 220, 204, 255)
    body_sh = (188, 180, 166, 255)
    teal_hi = (98, 178, 182, 255)
    teal_mid = (64, 134, 146, 255)
    teal_dk = (44, 92, 108, 255)
    glass_hi = (164, 214, 224, 255)
    glass_dk = (74, 122, 144, 255)
    bumper = (88, 94, 106, 255)
    crate_hi = (218, 168, 108, 255)
    crate_dk = (158, 112, 68, 255)
    scarf = (212, 82, 64, 255)
    cap = (62, 108, 142, 255)
    skin = (242, 204, 168, 255)

    def rect(x0: int, y0: int, x1: int, y1: int, col: tuple[int, int, int, int]) -> None:
        for yy in range(max(0, y0), min(h, y1 + 1)):
            for xx in range(max(0, x0), min(w, x1 + 1)):
                px[xx, yy] = col

    # Rooftop luggage rack & compact strapped cargo parcels (y=3..8)
    rect(14, 7, 58, 8, out)
    for post in (16, 36, 56):
        px[post, 6] = out
    rect(18, 3, 31, 6, crate_hi)
    rect(18, 3, 31, 3, out)
    rect(18, 3, 18, 6, out)
    rect(31, 3, 31, 6, out)
    rect(19, 5, 30, 6, crate_dk)
    rect(34, 4, 46, 6, teal_hi)
    rect(34, 4, 46, 4, out)
    rect(34, 4, 34, 6, out)
    rect(46, 4, 46, 6, out)

    # Main van silhouette (sloped nose at right x=76..89, flat rear at x=4)
    for y in range(9, 40):
        x0 = 5 if y == 9 else 4
        if y < 12:
            x1 = 71 + (y - 9) * 2
        elif y < 23:
            x1 = 76 + (y - 12)
        elif y < 37:
            x1 = 88
        else:
            x1 = 87
        for x in range(x0, x1 + 1):
            is_edge = (
                y in (9, 39)
                or x in (x0, x1)
                or (y < 23 and x >= x1 - 1)
            )
            if is_edge:
                px[x, y] = out
            elif y <= 11:
                px[x, y] = body_hi
            elif y <= 24:
                px[x, y] = body_mid if y > 21 else body_hi
            elif y == 25:
                px[x, y] = (244, 198, 102, 255)  # warm coastal stripe
            elif y <= 34:
                px[x, y] = teal_hi if y <= 28 else teal_mid
            else:
                px[x, y] = teal_dk

    # Front & rear dark bumpers
    rect(3, 34, 7, 38, bumper)
    rect(3, 34, 7, 34, out)
    rect(3, 38, 7, 38, out)
    rect(3, 34, 3, 38, out)
    rect(85, 34, 90, 38, bumper)
    rect(85, 34, 90, 34, out)
    rect(85, 38, 90, 38, out)
    rect(90, 34, 90, 38, out)

    # Rear cargo window (x=10..48, y=13..22) showing neatly stacked freight boxes inside
    rect(10, 12, 49, 23, out)
    rect(11, 13, 48, 22, glass_dk)
    rect(11, 13, 48, 14, glass_hi)
    # Cargo crates visible behind tinted glass
    rect(14, 17, 25, 22, crate_dk)
    rect(15, 17, 24, 18, crate_hi)
    rect(27, 15, 39, 22, crate_dk)
    rect(28, 15, 38, 16, crate_hi)
    # Diagonal window glint
    for d in range(6):
        px[16 + d, 13 + d] = glass_hi
        px[38 + d, 13 + d] = glass_hi

    # Sliding door vertical seam & handle
    rect(51, 12, 51, 36, out)
    rect(53, 25, 57, 26, out)

    # Front cab window (x=54..82 sloped, y=13..22) with A-Tao driving silhouette!
    for y in range(13, 23):
        wx1 = min(82, 74 + (y - 12))
        for x in range(54, wx1 + 1):
            if y in (13, 22) or x in (54, wx1):
                px[x, y] = out
            else:
                px[x, y] = glass_hi if (x + y) % 9 == 0 or y == 14 else glass_dk
                # Subtle warm interior cab glow at night
                epx[x, y] = (255, 228, 156, 130)
    # A-Tao silhouette in driver seat
    rect(62, 15, 67, 16, cap)
    rect(63, 17, 67, 19, skin)
    rect(61, 20, 67, 21, scarf)

    # Side mirror
    rect(78, 20, 81, 23, out)
    rect(79, 21, 80, 22, body_hi)

    # Headlight (right nose x=84..88, y=27..31) & Taillight (left rear x=4..6, y=28..32)
    rect(85, 27, 88, 31, (255, 244, 192, 255))
    rect(84, 27, 84, 31, out)
    for y in range(27, 32):
        for x in range(85, 89):
            epx[x, y] = (255, 242, 180, 255)
    rect(4, 28, 6, 32, (232, 78, 64, 255))
    for y in range(28, 33):
        for x in range(4, 7):
            epx[x, y] = (255, 86, 72, 245)

    # Recessed dark wheel arches centered on (22, 40) and (74, 40)
    for cx in (22, 74):
        for y in range(32, 40):
            for x in range(cx - 8, cx + 9):
                if (x - cx) ** 2 + (y - 40) ** 2 <= 66:
                    px[x, y] = out

    return im, em


def make_box_truck() -> tuple[Image.Image, Image.Image]:
    """
    Clean orthogonal 114x56 coastal commercial box freight truck (厢式货车) facing right.
    Matches sunlit bay palette, 1px espresso outline, wheel hubs at (24, 50) & (92, 50).
    """
    w, h = 114, 56
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    em = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = im.load()
    epx = em.load()

    out = (50, 44, 46, 255)
    box_hi = (248, 244, 232, 255)
    box_mid = (228, 222, 208, 255)
    box_sh = (188, 184, 174, 255)
    cab_hi = (88, 164, 178, 255)
    cab_mid = (58, 122, 142, 255)
    cab_dk = (38, 84, 104, 255)
    stripe_gold = (246, 200, 102, 255)
    glass_hi = (164, 214, 224, 255)
    glass_dk = (68, 114, 138, 255)
    chassis = (74, 80, 92, 255)
    chassis_dk = (48, 52, 62, 255)
    scarf = (212, 82, 64, 255)
    cap = (62, 108, 142, 255)
    skin = (242, 204, 168, 255)

    def rect(x0: int, y0: int, x1: int, y1: int, col: tuple[int, int, int, int]) -> None:
        for yy in range(max(0, y0), min(h, y1 + 1)):
            for xx in range(max(0, x0), min(w, x1 + 1)):
                px[xx, yy] = col

    # 1) Large corrugated ivory/cream cargo box (x=4..76, y=6..41)
    rect(4, 6, 76, 41, box_mid)
    rect(5, 7, 75, 11, box_hi)
    rect(5, 36, 75, 40, box_sh)
    # Subtle vertical aluminum panel ribs
    for rx in range(14, 72, 10):
        rect(rx, 8, rx, 39, box_sh)
        rect(rx + 1, 8, rx + 1, 39, box_hi)
    # Coastal logistics stripe + golden sun emblem on cargo box side
    rect(5, 22, 75, 28, cab_mid)
    rect(5, 22, 75, 23, cab_hi)
    rect(5, 29, 75, 30, stripe_gold)
    # Emblem badge
    rect(34, 13, 46, 19, cab_dk)
    rect(35, 14, 45, 18, stripe_gold)
    rect(37, 15, 43, 17, box_hi)
    # Crisp box outline
    rect(4, 6, 76, 6, out)
    rect(4, 41, 76, 41, out)
    rect(4, 6, 4, 41, out)
    rect(76, 6, 76, 41, out)

    # Top amber clearance lights on cargo box
    for mx in (7, 72):
        rect(mx, 7, mx + 2, 8, (255, 204, 96, 255))
        for xx in range(mx, mx + 3):
            epx[xx, 7] = (255, 198, 86, 235)
            epx[xx, 8] = (255, 198, 86, 210)

    # 2) Aerodynamic cab roof deflector (x=77..99, y=9..15)
    for y in range(9, 16):
        dx1 = 79 + (y - 9) * 3
        for x in range(77, min(100, dx1 + 1)):
            px[x, y] = out if (y == 9 or x == 77 or x >= dx1 - 1) else box_hi

    # 3) Forward cab-over driver cabin (x=78..110, y=15..47)
    for y in range(15, 48):
        x1 = 102 + (y - 15) if y < 23 else 110
        for x in range(78, x1 + 1):
            is_edge = y in (15, 47) or x in (78, x1) or (y < 23 and x >= x1 - 1)
            if is_edge:
                px[x, y] = out
            elif y <= 18:
                px[x, y] = box_hi
            elif y <= 33:
                px[x, y] = cab_hi if y <= 22 else cab_mid
            else:
                px[x, y] = cab_dk

    # Cab door stripe & front chrome grille
    rect(79, 34, 109, 35, stripe_gold)
    rect(105, 36, 109, 43, chassis_dk)
    for gy in (37, 39, 41):
        rect(106, gy, 109, gy, box_mid)

    # Cab side/front window (x=82..106 sloped, y=18..31) with A-Tao driving silhouette
    for y in range(18, 31):
        wx1 = min(106, 98 + (y - 17))
        for x in range(82, wx1 + 1):
            if y in (18, 30) or x in (82, wx1):
                px[x, y] = out
            else:
                px[x, y] = glass_hi if (x + y) % 10 == 0 or y == 19 else glass_dk
                epx[x, y] = (255, 228, 156, 130)
    # A-Tao silhouette
    rect(90, 21, 95, 22, cap)
    rect(91, 23, 95, 26, skin)
    rect(89, 27, 95, 29, scarf)

    # Cab mirror
    rect(106, 24, 111, 30, out)
    rect(108, 25, 110, 29, box_hi)

    # 4) Underbody steel chassis, fuel tank, side underrun bar & bumpers (y=41..49)
    rect(6, 42, 78, 48, chassis)
    rect(6, 42, 78, 42, out)
    rect(6, 48, 78, 48, out)
    # Fuel tank & storage box between axles
    rect(40, 42, 62, 48, chassis_dk)
    rect(42, 43, 60, 44, box_sh)
    # Front bumper
    rect(106, 44, 112, 48, chassis_dk)
    rect(106, 44, 112, 44, out)
    rect(106, 48, 112, 48, out)
    rect(112, 44, 112, 48, out)

    # 5) Surgical Headlamp (right nose x=106..110, y=38..42) & Taillight (rear x=4..6, y=42..46)
    rect(106, 38, 110, 42, (255, 244, 192, 255))
    rect(105, 38, 105, 42, out)
    for y in range(38, 43):
        for x in range(106, 111):
            epx[x, y] = (255, 242, 180, 255)
    rect(4, 42, 7, 46, (232, 78, 64, 255))
    for y in range(42, 47):
        for x in range(4, 8):
            epx[x, y] = (255, 86, 72, 245)

    # 6) Wheel arches centered cleanly on hubs (24, 50) & (92, 50)
    for cx in (24, 92):
        for y in range(42, 50):
            for x in range(cx - 9, cx + 10):
                if (x - cx) ** 2 + (y - 50) ** 2 <= 74:
                    px[x, y] = out

    return im, em


def pack_sheet_pair(
    items: list[tuple[str, Image.Image, Image.Image, tuple[int, int]]],
    out_dir: Path,
    prefix: str,
) -> dict[str, dict]:
    pad = 2
    total_w = sum(im.width + pad for _, im, _, _ in items) + pad
    max_h = max((im.height for _, im, _, _ in items), default=16) + pad * 2

    albedo = Image.new("RGBA", (total_w, max_h), (0, 0, 0, 0))
    emissive = Image.new("RGBA", (total_w, max_h), (0, 0, 0, 0))

    entries: dict[str, dict] = {}
    cx = pad
    for key, im, em, anchor in items:
        albedo.paste(im, (cx, pad))
        emissive.paste(em, (cx, pad))
        entries[key] = {
            "sheet": prefix,
            "x": cx,
            "y": pad,
            "w": im.width,
            "h": im.height,
            "anchorX": anchor[0],
            "anchorY": anchor[1],
        }
        cx += im.width + pad

    albedo.save(out_dir / f"{prefix}.png")
    emissive.save(out_dir / f"{prefix}_emissive.png")
    return entries


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build reproducible sunlit-bay pixel sprite & tile atlases into public/assets/lab-a/."
    )
    parser.add_argument(
        "--src-dir",
        type=Path,
        default=DEFAULT_SRC_DIR,
        help=f"Directory containing the 9 source sprites (default: {DEFAULT_SRC_DIR})",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=DEFAULT_OUT_DIR,
        help=f"Output atlas directory (default: {DEFAULT_OUT_DIR})",
    )
    parser.add_argument(
        "--preview-dir",
        type=Path,
        default=None,
        help="Optional directory to write 2x day/night verification contact sheets",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    src_dir: Path = args.src_dir.resolve()
    out_dir: Path = args.out_dir.resolve()
    preview_dir: Path | None = args.preview_dir.resolve() if args.preview_dir else None

    out_dir.mkdir(parents=True, exist_ok=True)
    if preview_dir is not None:
        preview_dir.mkdir(parents=True, exist_ok=True)

    # 1) Resample all 9 unique in-repo source sprites at TRUE architectural proportions!
    hero_specs = [
        ("vehicles.trike", src_dir / "vehicles_trike.jpg", 76, 46, (38, 46)),
        ("vehicles.microvan", src_dir / "vehicles_microvan.png", 86, 62, (43, 60)),
        ("vehicles.boxTruck", src_dir / "vehicles_box_truck.png", 112, 66, (56, 63)),
        ("road.alley1", src_dir / "road_alley1.jpg", 108, 112, None),
        ("road.alley2", src_dir / "road_alley2.jpg", 112, 112, None),
        ("road.night", src_dir / "road_night.jpg", 96, 115, None),
        ("road.factory", src_dir / "road_factory.jpg", 134, 96, None),
        ("road.tidal", src_dir / "road_tidal.jpg", 154, 121, None),
        ("road.glass", src_dir / "road_glass.png", 124, 118, None),
    ]
    missing = [str(p) for _, p, _, _, _ in hero_specs if not p.exists()]
    if missing:
        raise FileNotFoundError(
            "Missing required source sprites under --src-dir:\n  " + "\n  ".join(missing)
        )

    raw_heroes: list[tuple[str, Image.Image, tuple[int, int] | None]] = []
    for key, path, mw, mh, anc in hero_specs:
        raw = Image.open(path)
        cut = sps.crop_tight(sps.keep_main_components(sps.remove_chroma_background(raw)))
        im = crisp_downsample(cut, mw, mh)
        if key == "road.glass":
            # Clean slight chroma lavender spill inside semi-transparent rooftop glass balustrade (y=9..17)
            gpx = im.load()
            for y in range(9, min(18, im.height)):
                for x in range(im.width):
                    r, g, b, a = gpx[x, y]
                    if a >= 128 and r > g + 14 and b > g + 22:
                        gpx[x, y] = (140, 198, 214, 255)
        anchor = anc if anc is not None else (im.width // 2, im.height)
        raw_heroes.append((key, im, anchor))
        print(f"[hero] {key:17s} -> {im.width}x{im.height} anchor={anchor}")

    # Quantize all 9 heroes into ONE unified 82-color sunlit coastal palette
    q_heroes = sps.quantize_sheet_shared_palette(raw_heroes, max_colors=82)

    # Extend master palette with clean coastal foliage greens, calm slate road & misty horizon blues
    env_accents = [
        # Lush sunlit botanical ramp (6)
        (206, 232, 148),
        (144, 196, 102),
        (86, 152, 86),
        (52, 108, 72),
        (36, 76, 58),
        (30, 56, 48),
        # Calm coastal asphalt & misty sky-horizon ramp (6)
        (102, 112, 126),
        (90, 100, 114),
        (78, 88, 102),
        (62, 70, 84),
        (154, 182, 202),
        (124, 156, 180),
    ]
    master_palette = sorted(set(extract_palette([im for _, im, _ in q_heroes])) | set(env_accents))
    print(f"[palette] Unified sunlit bay palette = {len(master_palette)} colors")

    # Build sprite sheet items (all 9 AI-resampled heroes + wheels + scarf + crates)
    sprite_items: list[tuple[str, Image.Image, Image.Image, tuple[int, int]]] = []
    for key, im, anchor in q_heroes:
        em = build_sprite_emissive(key, im)
        sprite_items.append((key, im, em, anchor or (im.width // 2, im.height)))

    for idx, wf in enumerate(make_wheel_frames()):
        q = quantize_to_palette(wf, master_palette)
        sprite_items.append((f"trike.wheel.{idx}", q, Image.new("RGBA", q.size, (0, 0, 0, 0)), (6, 6)))

    for idx, sf in enumerate(make_scarf_frames()):
        q = quantize_to_palette(sf, master_palette)
        sprite_items.append((f"trike.scarf.{idx}", q, Image.new("RGBA", q.size, (0, 0, 0, 0)), (12, 3)))

    for kind in ("fruit", "tech", "coffee"):
        cr = quantize_to_palette(make_cargo_crate(kind), master_palette)
        sprite_items.append((f"cargo.{kind}", cr, Image.new("RGBA", cr.size, (0, 0, 0, 0)), (6, 9)))

    # Build clean environment tiles & props sheet (strictly locked to master_palette!)
    tile_items: list[tuple[str, Image.Image, Image.Image, tuple[int, int]]] = []

    road = quantize_to_palette(make_road_strip_tile(), master_palette)
    tile_items.append(("env.roadStrip", road, Image.new("RGBA", road.size, (0, 0, 0, 0)), (0, 0)))

    rail = quantize_to_palette(make_coastal_railing(), master_palette)
    tile_items.append(("env.railing", rail, Image.new("RGBA", rail.size, (0, 0, 0, 0)), (0, 22)))

    bridge_rail = quantize_to_palette(make_bridge_railing(), master_palette)
    tile_items.append(("env.bridgeRail", bridge_rail, Image.new("RGBA", bridge_rail.size, (0, 0, 0, 0)), (0, 26)))

    bench = quantize_to_palette(make_park_bench(), master_palette)
    tile_items.append(("env.bench", bench, Image.new("RGBA", bench.size, (0, 0, 0, 0)), (16, 16)))

    banyan = quantize_to_palette(make_banyan_tree(), master_palette)
    tile_items.append(("env.banyan", banyan, Image.new("RGBA", banyan.size, (0, 0, 0, 0)), (39, 87)))

    palm = quantize_to_palette(make_palm_tree(), master_palette)
    tile_items.append(("env.palm", palm, Image.new("RGBA", palm.size, (0, 0, 0, 0)), (31, 97)))

    planter = quantize_to_palette(make_planter_bush(), master_palette)
    tile_items.append(("env.planter", planter, Image.new("RGBA", planter.size, (0, 0, 0, 0)), (17, 21)))

    vend_im, vend_em = make_vending_machine()
    tile_items.append(("env.vending", quantize_to_palette(vend_im, master_palette), vend_em, (14, 44)))

    sign_im = quantize_to_palette(make_coastal_signpost(), master_palette)
    tile_items.append(("env.signpost", sign_im, Image.new("RGBA", sign_im.size, (0, 0, 0, 0)), (14, 50)))

    kiosk_im, kiosk_em = make_coastal_kiosk()
    tile_items.append(("env.kiosk", quantize_to_palette(kiosk_im, master_palette), kiosk_em, (25, 44)))

    lamp_im, lamp_em = make_streetlamp()
    tile_items.append(("env.streetlamp", quantize_to_palette(lamp_im, master_palette), lamp_em, (8, 63)))

    for phase in (0, 1):
        lg_im, lg_em = make_lantern_garland(phase)
        tile_items.append((f"env.lanterns.{phase}", quantize_to_palette(lg_im, master_palette), lg_em, (32, 2)))

    boat_im, boat_em = make_fishing_boat()
    tile_items.append(("env.boat", quantize_to_palette(boat_im, master_palette), boat_em, (22, 19)))

    hills_im = quantize_to_palette(make_distant_hills(), master_palette)
    tile_items.append(("env.hills", hills_im, Image.new("RGBA", hills_im.size, (0, 0, 0, 0)), (0, 44)))

    tw_im, tw_em = make_distant_towers()
    tile_items.append(("env.farTowers", quantize_to_palette(tw_im, master_palette), tw_em, (52, 54)))

    fw_im, fw_em = make_distant_ferris_wheel()
    tile_items.append(("env.farWheel", quantize_to_palette(fw_im, master_palette), fw_em, (21, 46)))

    for name, cw, ch, var in (("env.cloudLg", 78, 26, 0), ("env.cloudSm", 48, 18, 1)):
        cl = quantize_to_palette(make_cloud(cw, ch, var), master_palette)
        tile_items.append((name, cl, Image.new("RGBA", cl.size, (0, 0, 0, 0)), (cw // 2, ch // 2)))

    for f in (0, 1):
        sg = quantize_to_palette(make_seagull(f), master_palette)
        tile_items.append((f"env.seagull.{f}", sg, Image.new("RGBA", sg.size, (0, 0, 0, 0)), (5, 3)))

    # Remove stale v1 normal map PNGs so public/assets/lab-a stays clean
    for stale in ("sprites_normal.png", "tiles_normal.png"):
        p = out_dir / stale
        if p.exists():
            p.unlink()

    sprites_meta = pack_sheet_pair(sprite_items, out_dir, "sprites")
    tiles_meta = pack_sheet_pair(tile_items, out_dir, "tiles")

    manifest = {
        "name": "Option A v2 · Clean Sunlit Bay Pixel + Surgical Emissive Atlas",
        "paletteSize": len(master_palette),
        "sheets": {
            "sprites": {
                "albedo": "sprites.png",
                "emissive": "sprites_emissive.png",
            },
            "tiles": {
                "albedo": "tiles.png",
                "emissive": "tiles_emissive.png",
            },
        },
        "entries": {**sprites_meta, **tiles_meta},
    }
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    if preview_dir is not None:
        # Optional visual verification sheets when --preview-dir is supplied
        sa = Image.open(out_dir / "sprites.png").convert("RGBA")
        se = Image.open(out_dir / "sprites_emissive.png").convert("RGBA")
        night_check = Image.new("RGBA", (sa.width, sa.height * 2 + 8), (18, 24, 38, 255))
        night_check.alpha_composite(sa, (0, 0))
        dark_sa = sa.copy()
        dpx = dark_sa.load()
        for y in range(dark_sa.height):
            for x in range(dark_sa.width):
                r, g, b, a = dpx[x, y]
                if a >= 128:
                    dpx[x, y] = (int(r * 0.34), int(g * 0.40), int(b * 0.56), a)
        dark_sa.alpha_composite(se)
        night_check.alpha_composite(dark_sa, (0, sa.height + 8))
        night_check.resize((night_check.width * 2, night_check.height * 2), Image.Resampling.NEAREST).save(
            preview_dir / "lab_a_v2_sprites_night_check.png"
        )

        ta = Image.open(out_dir / "tiles.png").convert("RGBA")
        te = Image.open(out_dir / "tiles_emissive.png").convert("RGBA")
        tile_check = Image.new("RGBA", (ta.width, ta.height * 2 + 8), (22, 30, 44, 255))
        tile_check.alpha_composite(ta, (0, 0))
        dark_ta = ta.copy()
        dtpx = dark_ta.load()
        for y in range(dark_ta.height):
            for x in range(dark_ta.width):
                r, g, b, a = dtpx[x, y]
                if a >= 128:
                    dtpx[x, y] = (int(r * 0.36), int(g * 0.42), int(b * 0.58), a)
        dark_ta.alpha_composite(te)
        tile_check.alpha_composite(dark_ta, (0, ta.height + 8))
        tile_check.resize((tile_check.width * 2, tile_check.height * 2), Image.Resampling.NEAREST).save(
            preview_dir / "lab_a_v2_tiles_check.png"
        )
    print(f"[done] Built {len(sprites_meta)} sprites + {len(tiles_meta)} tiles -> {out_dir}")


if __name__ == "__main__":
    main()
