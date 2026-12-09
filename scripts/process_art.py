#!/usr/bin/env python3
"""
Direction A — Warm Editorial Watercolor & Ink Asset Pipeline for Millennium Trade Road.
Processes generated sprite sheets and editorial plates into optimized WebP assets
under public/assets/, and verifies assetManifest.ts completeness.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_ASSETS = ROOT / "public" / "assets"
MANIFEST_PATH = ROOT / "src" / "content" / "cn" / "assetManifest.ts"


def detect_bg_color(arr: np.ndarray) -> np.ndarray:
    """Estimate flat cream paper background color from 4 corner patches."""
    h, w, _ = arr.shape
    patches = [
        arr[2:14, 2:14, :3].reshape(-1, 3),
        arr[2:14, w - 14 : w - 2, :3].reshape(-1, 3),
        arr[h - 14 : h - 2, 2:14, :3].reshape(-1, 3),
        arr[h - 14 : h - 2, w - 14 : w - 2, :3].reshape(-1, 3),
    ]
    return np.median(np.vstack(patches), axis=0)


def foreground_mask(arr: np.ndarray, bg_ref: np.ndarray, dist_thresh: float = 22.0) -> np.ndarray:
    """Return boolean mask of pixels significantly different from paper background."""
    dist = np.sqrt(np.sum((arr[:, :, :3].astype(np.float32) - bg_ref) ** 2, axis=2))
    return dist > dist_thresh


def find_bands(proj: np.ndarray, min_gap: int = 8, min_size: int = 24) -> list[tuple[int, int]]:
    """Split a 1D foreground projection into contiguous active intervals."""
    active = proj > 0
    bands: list[tuple[int, int]] = []
    start = None
    gap = 0
    for i, val in enumerate(active):
        if val:
            if start is None:
                start = i
            gap = 0
        else:
            if start is not None:
                gap += 1
                if gap >= min_gap:
                    end = i - gap + 1
                    if end - start >= min_size:
                        bands.append((start, end))
                    start = None
                    gap = 0
    if start is not None:
        end = len(active)
        if end - start >= min_size:
            bands.append((start, end))
    return bands


def flood_remove_cream_bg(
    img: Image.Image,
    bg_ref: np.ndarray | None = None,
    tol: float = 28.0,
) -> Image.Image:
    """
    Flood-fill remove outer warm-cream background starting from cell borders.
    Preserves all interior cream/white highlights enclosed by sepia ink outlines.
    """
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.float32)
    h, w, _ = arr.shape
    if bg_ref is None:
        bg_ref = detect_bg_color(arr)

    dist = np.sqrt(np.sum((arr[:, :, :3] - bg_ref) ** 2, axis=2))
    lum = arr[:, :, 0] * 0.299 + arr[:, :, 1] * 0.587 + arr[:, :, 2] * 0.114
    sat = arr[:, :, :3].max(axis=2) - arr[:, :, :3].min(axis=2)

    # Background pixels are close to paper color and bright/low-saturation
    is_bg = (dist <= tol) | ((lum >= 228) & (sat <= 34) & (dist <= tol * 1.4))

    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        for y in (0, 1, h - 2, h - 1):
            if 0 <= y < h and is_bg[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, 1, w - 2, w - 1):
            if 0 <= x < w and is_bg[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    fg = ~visited
    alpha = np.where(fg, 255, 0).astype(np.uint8)
    dil = (
        np.roll(visited, 1, 0)
        | np.roll(visited, -1, 0)
        | np.roll(visited, 1, 1)
        | np.roll(visited, -1, 1)
    )
    fringe = fg & dil & (dist < tol * 1.45)
    alpha = np.where(fringe, 108, alpha).astype(np.uint8)

    a_blur = np.array(Image.fromarray(alpha, mode="L").filter(ImageFilter.GaussianBlur(0.5)))
    alpha = np.where(visited, 0, np.where(alpha == 255, np.maximum(a_blur, 232), a_blur))

    out = arr.astype(np.uint8)
    out[:, :, 3] = alpha
    return Image.fromarray(out, mode="RGBA")


def trim_center_pad_sticker(
    img: Image.Image,
    target_size: tuple[int, int] = (256, 256),
    pad_ratio: float = 0.08,
    sticker_halo: bool = True,
) -> Image.Image:
    """Trim transparent margins, add optional #FBF6EA die-cut halo, and center-pad."""
    alpha = np.array(img.getchannel("A"))
    ys, xs = np.where(alpha > 28)
    if len(xs) > 4 and len(ys) > 4:
        img = img.crop(
            (
                max(0, int(xs.min()) - 2),
                max(0, int(ys.min()) - 2),
                min(img.width, int(xs.max()) + 3),
                min(img.height, int(ys.max()) + 3),
            )
        )

    tw, th = target_size
    iw, ih = int(tw * (1 - 2 * pad_ratio)), int(th * (1 - 2 * pad_ratio))
    scale = min(iw / max(1, img.width), ih / max(1, img.height))
    nw = max(1, int(round(img.width * scale)))
    nh = max(1, int(round(img.height * scale)))
    resized = img.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    ox, oy = (tw - nw) // 2, (th - nh) // 2

    if sticker_halo:
        mask = Image.new("L", (tw, th), 0)
        mask.paste(resized.getchannel("A"), (ox, oy))
        dilated = mask.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(0.85))
        halo_arr = np.clip((np.array(dilated, dtype=np.int16) - 24) * 3, 0, 255).astype(np.uint8)
        halo = Image.new("RGBA", (tw, th), (251, 246, 234, 0))
        halo.putalpha(Image.fromarray(halo_arr, mode="L"))
        canvas = Image.alpha_composite(canvas, halo)

    canvas.alpha_composite(resized, (ox, oy))
    return canvas


def warm_direction_a_grade(img: Image.Image, sat_scale: float = 0.90) -> Image.Image:
    """Subtle warm paper harmony without muting detail."""
    rgb = img.convert("RGB")
    rgb = ImageEnhance.Color(rgb).enhance(sat_scale)
    rgb = ImageEnhance.Contrast(rgb).enhance(0.97)
    arr = np.array(rgb, dtype=np.float32)
    arr[:, :, 0] = np.clip(arr[:, :, 0] * 0.96 + 10, 0, 252)
    arr[:, :, 1] = np.clip(arr[:, :, 1] * 0.94 + 9, 0, 246)
    arr[:, :, 2] = np.clip(arr[:, :, 2] * 0.90 + 8, 0, 234)
    return Image.fromarray(arr.astype(np.uint8), mode="RGB")


def fit_cover_rgb(img: Image.Image, target_size: tuple[int, int]) -> Image.Image:
    """Center-crop to target aspect ratio and resize with LANCZOS."""
    tw, th = target_size
    cw, ch = img.size
    scale = max(tw / max(1, cw), th / max(1, ch))
    nw, nh = int(round(cw * scale)), int(round(ch * scale))
    resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
    left = (nw - tw) // 2
    top = (nh - th) // 2
    return resized.crop((left, top, left + tw, top + th)).convert("RGB")


def process_commodities_sheet(src_path: Path) -> list[dict]:
    """
    Smart row-and-column valley segmentation for the 11-item commodity sheet.
    Avoids clipping items that shift slightly across uniform grid boundaries
    (such as smart_projector and compute_card in row 3).
    """
    expected_rows = [
        ["fresh_produce", "yiwu_sundries", "jingdezhen_porcelain", "hanfu_textile"],
        ["retro_ccd", "putian_sneakers", "folding_drone", "vintage_baijiu"],
        ["lfp_battery", "smart_projector", "compute_card"],
    ]
    img = Image.open(src_path).convert("RGB")
    arr = np.array(img)
    bg_ref = detect_bg_color(arr)
    fg = foreground_mask(arr, bg_ref, dist_thresh=20.0)

    row_bands = find_bands(fg.sum(axis=1), min_gap=16, min_size=80)
    if len(row_bands) != len(expected_rows):
        raise RuntimeError(f"Expected 3 row bands in {src_path}, found {len(row_bands)}: {row_bands}")

    out_dir = PUBLIC_ASSETS / "commodities"
    out_dir.mkdir(parents=True, exist_ok=True)
    report = []

    for row_idx, ((ry0, ry1), names) in enumerate(zip(row_bands, expected_rows)):
        row_fg = fg[ry0:ry1, :]
        col_bands = find_bands(row_fg.sum(axis=0), min_gap=18, min_size=60)
        if len(col_bands) != len(names):
            raise RuntimeError(
                f"Row {row_idx} expected {len(names)} items, found {len(col_bands)}: {col_bands}"
            )
        for col_idx, ((cx0, cx1), name) in enumerate(zip(col_bands, names)):
            # Tight box around foreground inside (ry0:ry1, cx0:cx1) + safe 10px margin
            sub_fg = fg[ry0:ry1, cx0:cx1]
            ys, xs = np.where(sub_fg)
            pad = 10
            bx0 = max(0, cx0 + int(xs.min()) - pad)
            bx1 = min(img.width, cx0 + int(xs.max()) + pad + 1)
            by0 = max(0, ry0 + int(ys.min()) - pad)
            by1 = min(img.height, ry0 + int(ys.max()) + pad + 1)
            # Clamp horizontally halfway into neighbor gap if needed
            if col_idx > 0:
                prev_end = col_bands[col_idx - 1][1]
                bx0 = max(bx0, (prev_end + cx0) // 2)
            if col_idx + 1 < len(col_bands):
                next_start = col_bands[col_idx + 1][0]
                bx1 = min(bx1, (cx1 + next_start) // 2)

            cell = img.crop((bx0, by0, bx1, by1))
            cleaned = flood_remove_cream_bg(cell, bg_ref=bg_ref, tol=27.0)
            final = trim_center_pad_sticker(
                cleaned, target_size=(256, 256), pad_ratio=0.08, sticker_halo=True
            )
            out_path = out_dir / f"{name}.webp"
            final.save(out_path, format="WEBP", quality=90, method=6)
            report.append(
                {
                    "name": name,
                    "crop": [bx0, by0, bx1, by1],
                    "path": str(out_path),
                    "size": out_path.stat().st_size,
                    "dims": list(final.size),
                }
            )
    return report


def process_2x2_grid_portraits(
    src_path: Path,
    layout: list[list[str]],
    out_dir: Path,
) -> list[dict]:
    """Slice a 2x2 portrait sheet into 256x256 square WebP files using actual empty gutters."""
    img = Image.open(src_path).convert("RGB")
    arr = np.array(img)
    bg_ref = detect_bg_color(arr)
    fg = foreground_mask(arr, bg_ref, dist_thresh=18.0)

    row_bands = find_bands(fg.sum(axis=1), min_gap=18, min_size=100)
    if len(row_bands) != 2:
        raise RuntimeError(f"Expected 2 portrait rows in {src_path}, found {row_bands}")

    out_dir.mkdir(parents=True, exist_ok=True)
    report = []

    for r_idx, ((ry0, ry1), names) in enumerate(zip(row_bands, layout)):
        row_fg = fg[ry0:ry1, :]
        col_bands = find_bands(row_fg.sum(axis=0), min_gap=18, min_size=100)
        if len(col_bands) != 2:
            raise RuntimeError(f"Portrait row {r_idx} in {src_path} expected 2 columns, found {col_bands}")

        for (cx0, cx1), name in zip(col_bands, names):
            sub_fg = fg[ry0:ry1, cx0:cx1]
            ys, xs = np.where(sub_fg)
            fx0 = cx0 + int(xs.min())
            fx1 = cx0 + int(xs.max()) + 1
            fy0 = ry0 + int(ys.min())
            fy1 = ry0 + int(ys.max()) + 1

            fw, fh = fx1 - fx0, fy1 - fy0
            side = int(round(max(fw, fh) * 1.14))
            cx = (fx0 + fx1) // 2
            top_pad = max(14, int(round(side * 0.08)))
            sq_y0 = fy0 - top_pad
            sq_y1 = sq_y0 + side
            if fy1 > sq_y1 - 8:
                sq_y1 = fy1 + 8
                sq_y0 = sq_y1 - side
            sq_x0 = cx - side // 2
            sq_x1 = sq_x0 + side

            bg_tuple = tuple(int(round(c)) for c in bg_ref)
            square = Image.new("RGB", (side, side), bg_tuple)
            src_x0 = max(0, sq_x0)
            src_y0 = max(0, sq_y0)
            src_x1 = min(img.width, sq_x1)
            src_y1 = min(img.height, sq_y1)
            patch = img.crop((src_x0, src_y0, src_x1, src_y1))
            square.paste(patch, (src_x0 - sq_x0, src_y0 - sq_y0))

            final = square.resize((256, 256), Image.Resampling.LANCZOS)
            out_path = out_dir / f"{name}.webp"
            final.save(out_path, format="WEBP", quality=90, method=6)
            report.append(
                {
                    "name": name,
                    "path": str(out_path),
                    "size": out_path.stat().st_size,
                    "dims": list(final.size),
                }
            )
    return report


def process_2x2_sticker_sheet(
    src_path: Path,
    layout: list[list[str]],
    out_dir: Path,
) -> list[dict]:
    """Slice a 2x2 commodity icon sheet into 256x256 transparent WebP stickers with halo."""
    img = Image.open(src_path).convert("RGB")
    arr = np.array(img)
    bg_ref = detect_bg_color(arr)
    fg = foreground_mask(arr, bg_ref, dist_thresh=20.0)

    row_bands = find_bands(fg.sum(axis=1), min_gap=18, min_size=80)
    if len(row_bands) != len(layout):
        raise RuntimeError(f"Expected {len(layout)} rows in {src_path}, found {row_bands}")

    out_dir.mkdir(parents=True, exist_ok=True)
    report = []

    for row_idx, ((ry0, ry1), names) in enumerate(zip(row_bands, layout)):
        row_fg = fg[ry0:ry1, :]
        col_bands = find_bands(row_fg.sum(axis=0), min_gap=18, min_size=80)
        if len(col_bands) != len(names):
            raise RuntimeError(f"Row {row_idx} in {src_path} expected {len(names)} items, found {col_bands}")
        for col_idx, ((cx0, cx1), name) in enumerate(zip(col_bands, names)):
            sub_fg = fg[ry0:ry1, cx0:cx1]
            ys, xs = np.where(sub_fg)
            pad = 10
            bx0 = max(0, cx0 + int(xs.min()) - pad)
            bx1 = min(img.width, cx0 + int(xs.max()) + pad + 1)
            by0 = max(0, ry0 + int(ys.min()) - pad)
            by1 = min(img.height, ry0 + int(ys.max()) + pad + 1)
            if col_idx > 0:
                bx0 = max(bx0, (col_bands[col_idx - 1][1] + cx0) // 2)
            if col_idx + 1 < len(col_bands):
                bx1 = min(bx1, (cx1 + col_bands[col_idx + 1][0]) // 2)

            cell = img.crop((bx0, by0, bx1, by1))
            cleaned = flood_remove_cream_bg(cell, bg_ref=bg_ref, tol=27.0)
            final = trim_center_pad_sticker(
                cleaned, target_size=(256, 256), pad_ratio=0.08, sticker_halo=True
            )
            out_path = out_dir / f"{name}.webp"
            final.save(out_path, format="WEBP", quality=90, method=6)
            report.append(
                {
                    "name": name,
                    "crop": [bx0, by0, bx1, by1],
                    "path": str(out_path),
                    "size": out_path.stat().st_size,
                    "dims": list(final.size),
                }
            )
    return report


def process_npcs_sheet(src_path: Path) -> list[dict]:
    """Slice 2x2 NPC sheet using actual empty gutter valleys and normalize to 256x256."""
    layout = [
        ["npc_lin", "npc_chen"],
        ["npc_zhou", "npc_su"],
    ]
    return process_2x2_grid_portraits(src_path, layout, PUBLIC_ASSETS / "npcs")


def process_story_scene(src_path: Path, name: str = "prologue_dawn") -> list[dict]:
    out_dir = PUBLIC_ASSETS / "story"
    out_dir.mkdir(parents=True, exist_ok=True)
    img = Image.open(src_path).convert("RGB")
    final = fit_cover_rgb(img, (640, 360))
    out_path = out_dir / f"{name}.webp"
    final.save(out_path, format="WEBP", quality=90, method=6)
    return [
        {
            "name": name,
            "path": str(out_path),
            "size": out_path.stat().st_size,
            "dims": list(final.size),
        }
    ]


def process_estates_sheet(src_path: Path) -> list[dict]:
    """Slice 2x1 isometric estate diorama sheet into 4:3 (480x360) plates."""
    names = ["estate_lv2", "estate_lv4"]
    img = Image.open(src_path).convert("RGB")
    arr = np.array(img)
    bg_ref = detect_bg_color(arr)
    fg = foreground_mask(arr, bg_ref, dist_thresh=18.0)

    col_bands = find_bands(fg.sum(axis=0), min_gap=24, min_size=180)
    if len(col_bands) != 2:
        raise RuntimeError(f"Expected 2 estate columns, found {col_bands}")

    out_dir = PUBLIC_ASSETS / "estates"
    out_dir.mkdir(parents=True, exist_ok=True)
    report = []

    bg_tuple = tuple(int(round(c)) for c in bg_ref)
    for (cx0, cx1), name in zip(col_bands, names):
        sub_fg = fg[:, cx0:cx1]
        ys, xs = np.where(sub_fg)
        fx0, fx1 = cx0 + int(xs.min()), cx0 + int(xs.max()) + 1
        fy0, fy1 = int(ys.min()), int(ys.max()) + 1
        fw, fh = fx1 - fx0, fy1 - fy0

        # Frame tightly in 4:3 with ~8% margin
        target_w = max(int(round(fw * 1.14)), int(round(fh * 1.14 * 4 / 3)))
        target_h = int(round(target_w * 3 / 4))
        cx, cy = (fx0 + fx1) // 2, (fy0 + fy1) // 2
        bx0, by0 = cx - target_w // 2, cy - target_h // 2
        bx1, by1 = bx0 + target_w, by0 + target_h

        canvas = Image.new("RGB", (target_w, target_h), bg_tuple)
        sx0, sy0 = max(cx0, bx0), max(0, by0)
        sx1, sy1 = min(cx1, bx1), min(img.height, by1)
        canvas.paste(img.crop((sx0, sy0, sx1, sy1)), (sx0 - bx0, sy0 - by0))

        graded = warm_direction_a_grade(canvas, sat_scale=0.92)
        final = graded.resize((480, 360), Image.Resampling.LANCZOS)
        out_path = out_dir / f"{name}.webp"
        final.save(out_path, format="WEBP", quality=91, method=6)
        report.append(
            {
                "name": name,
                "path": str(out_path),
                "size": out_path.stat().st_size,
                "dims": list(final.size),
            }
        )
    return report


def process_news_files(news_map: dict[str, Path]) -> list[dict]:
    out_dir = PUBLIC_ASSETS / "news"
    out_dir.mkdir(parents=True, exist_ok=True)
    report = []
    for name, src_path in news_map.items():
        img = Image.open(src_path).convert("RGB")
        final = fit_cover_rgb(img, (640, 360))
        out_path = out_dir / f"{name}.webp"
        final.save(out_path, format="WEBP", quality=90, method=6)
        report.append(
            {
                "name": name,
                "path": str(out_path),
                "size": out_path.stat().st_size,
                "dims": list(final.size),
            }
        )
    return report


def verify_manifest() -> tuple[bool, list[dict]]:
    if not MANIFEST_PATH.exists():
        return True, [{"info": "assetManifest.ts not created yet (pre-Phase 0)"}]
    text = MANIFEST_PATH.read_text(encoding="utf-8")
    assert "prototypes/" not in text, "Forbidden prototypes/ reference found in assetManifest.ts"
    paths = re.findall(r"'(/assets/[^']+\.webp)'", text)
    results = []
    ok = True
    for rel in paths:
        disk_path = ROOT / "public" / rel.lstrip("/")
        exists = disk_path.exists()
        size = disk_path.stat().st_size if exists else 0
        dims = None
        fmt = None
        valid = False
        if exists and size > 500:
            try:
                with Image.open(disk_path) as im:
                    im.verify()
                with Image.open(disk_path) as im2:
                    dims = list(im2.size)
                    fmt = im2.format
                    valid = fmt == "WEBP"
            except Exception:
                valid = False
        if not valid:
            ok = False
        results.append(
            {
                "asset": rel,
                "exists": exists,
                "size_bytes": size,
                "dims": dims,
                "format": fmt,
                "valid": valid,
            }
        )
    return ok, results


def main() -> None:
    parser = argparse.ArgumentParser(description="Process and verify Taojin CN art assets.")
    parser.add_argument("--commodities", type=Path, help="4x3 commodity icons sheet")
    parser.add_argument("--npcs", type=Path, help="2x2 NPC portraits sheet")
    parser.add_argument("--estates", type=Path, help="2x1 estate lv2/lv4 sheet")
    parser.add_argument("--news-price-war", type=Path, help="news_price_war image")
    parser.add_argument("--news-livestream", type=Path, help="news_livestream_boom image")
    parser.add_argument("--news-harvest", type=Path, help="news_harvest_festival image")
    parser.add_argument("--hero-male", type=Path, help="2x2 male protagonist portraits sheet")
    parser.add_argument("--hero-female", type=Path, help="2x2 female protagonist portraits sheet")
    parser.add_argument("--grassroots-goods", type=Path, help="2x2 grassroots commodity stickers sheet")
    parser.add_argument("--prologue-dawn", type=Path, help="16:9 prologue_dawn illustration")
    parser.add_argument("--verify", action="store_true", help="Verify all manifest assets on disk")
    args = parser.parse_args()

    out: dict[str, object] = {}
    if args.commodities:
        out["commodities"] = process_commodities_sheet(args.commodities)
    if args.npcs:
        out["npcs"] = process_npcs_sheet(args.npcs)
    if args.estates:
        out["estates"] = process_estates_sheet(args.estates)
    if args.hero_male:
        out["hero_male"] = process_2x2_grid_portraits(
            args.hero_male,
            [["hero_m_lv1", "hero_m_lv2"], ["hero_m_lv3", "hero_m_lv4"]],
            PUBLIC_ASSETS / "protagonist",
        )
    if args.hero_female:
        out["hero_female"] = process_2x2_grid_portraits(
            args.hero_female,
            [["hero_f_lv1", "hero_f_lv2"], ["hero_f_lv3", "hero_f_lv4"]],
            PUBLIC_ASSETS / "protagonist",
        )
    if args.grassroots_goods:
        out["grassroots_goods"] = process_2x2_sticker_sheet(
            args.grassroots_goods,
            [["street_snacks", "bamboo_craft"], ["seasonal_fruit", "phone_accessories"]],
            PUBLIC_ASSETS / "commodities",
        )
    if args.prologue_dawn:
        out["prologue_dawn"] = process_story_scene(args.prologue_dawn, "prologue_dawn")

    news_map: dict[str, Path] = {}
    if args.news_price_war:
        news_map["news_price_war"] = args.news_price_war
    if args.news_livestream:
        news_map["news_livestream_boom"] = args.news_livestream
    if args.news_harvest:
        news_map["news_harvest_festival"] = args.news_harvest
    if news_map:
        out["news"] = process_news_files(news_map)

    if args.verify or not out:
        ok, checks = verify_manifest()
        out["verified"] = ok
        out["total"] = len(checks)
        out["valid_count"] = sum(1 for c in checks if c["valid"])
        out["checks"] = checks
        print(json.dumps(out, indent=2, ensure_ascii=False))
        sys.exit(0 if ok else 1)

    print(json.dumps(out, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
