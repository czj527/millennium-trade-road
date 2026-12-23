#!/usr/bin/env python3
"""
Unifies the map/road Glass Bay landmark perspective in `public/assets/pack-ai/` so all five
map landmarks (`map.alley`, `map.night`, `map.tidal`, `map.glass`, `map.factory`) share one
consistent front-elevation 2D pixel perspective rather than mixing 30-degree isometric towers.

Reads ONLY in-repo sources (`art-src/lab-a/road_glass.png` and existing `public/assets/pack-ai/`),
and re-packs `public/assets/pack-ai/sprites.png` + `manifest.json` deterministically.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import sanitize_pixel_sprites as sps  # noqa: E402

PACK_DIR = ROOT / "public" / "assets" / "pack-ai"
GLASS_SRC = ROOT / "art-src" / "lab-a" / "road_glass.png"


def crisp_resample(cut: Image.Image, max_w: int, max_h: int) -> Image.Image:
    down = sps.premult_downsample(cut, max_w, max_h)
    down = sps.drop_orphan_pixels(down)
    r, g, b, a = down.split()
    rgb = Image.merge("RGB", (r, g, b)).filter(
        ImageFilter.UnsharpMask(radius=0.8, percent=60, threshold=8)
    )
    sr, sg, sb = rgb.split()
    im = Image.merge("RGBA", (sr, sg, sb, a))
    px = im.load()
    for y in range(min(12, im.height)):
        for x in range(im.width):
            rr, gg, bb, aa = px[x, y]
            if aa >= 128 and rr > gg + 14 and bb > gg + 22:
                px[x, y] = (140, 198, 214, 255)
    return im


def main() -> None:
    manifest_path = PACK_DIR / "manifest.json"
    sheet_path = PACK_DIR / "sprites.png"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    old_sheet = Image.open(sheet_path).convert("RGBA")

    # Extract existing sprites except `road.glass` & `map.glass`
    order = list(manifest["sprites"].keys())
    extracted: dict[str, tuple[Image.Image, tuple[int, int]]] = {}
    for key in order:
        if key in ("road.glass", "map.glass"):
            continue
        meta = manifest["sprites"][key]
        crop = old_sheet.crop((meta["x"], meta["y"], meta["x"] + meta["w"], meta["y"] + meta["h"]))
        extracted[key] = (crop, (meta["anchorX"], meta["anchorY"]))

    # Build front-elevation Glass Bay sprites from in-repo `art-src/lab-a/road_glass.png`
    raw_glass = Image.open(GLASS_SRC)
    cut_glass = sps.crop_tight(sps.keep_main_components(sps.remove_chroma_background(raw_glass)))
    road_glass = crisp_resample(cut_glass, 66, 70)
    map_glass = crisp_resample(cut_glass, 62, 64)

    # Quantize new front-elevation glass sprites cleanly to match the pack-ai coastal palette
    palette_colors: set[tuple[int, int, int]] = set()
    for im, _ in extracted.values():
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if a >= 128:
                    palette_colors.add((r, g, b))
    pal_list = sorted(palette_colors)

    def snap_to_pack_palette(im: Image.Image) -> Image.Image:
        out = im.copy()
        px = out.load()
        cache: dict[tuple[int, int, int], tuple[int, int, int]] = {}
        for y in range(out.height):
            for x in range(out.width):
                r, g, b, a = px[x, y]
                if a < 128:
                    px[x, y] = (0, 0, 0, 0)
                    continue
                rgb = (r, g, b)
                if rgb not in cache:
                    best = min(
                        pal_list,
                        key=lambda c: (c[0] - r) ** 2 * 2 + (c[1] - g) ** 2 * 4 + (c[2] - b) ** 2 * 3,
                    )
                    cache[rgb] = best
                nr, ng, nb = cache[rgb]
                px[x, y] = (nr, ng, nb, 255)
        return out

    road_glass_q = snap_to_pack_palette(road_glass)
    map_glass_q = snap_to_pack_palette(map_glass)
    extracted["road.glass"] = (road_glass_q, (road_glass_q.width // 2, road_glass_q.height))
    extracted["map.glass"] = (map_glass_q, (map_glass_q.width // 2, map_glass_q.height))

    # Re-pack horizontally with 2px padding
    pad = 2
    total_w = pad + sum(extracted[k][0].width + pad for k in order)
    max_h = max(extracted[k][0].height for k in order) + pad * 2
    new_sheet = Image.new("RGBA", (total_w, max_h), (0, 0, 0, 0))
    new_sprites: dict[str, dict[str, int | str]] = {}
    cx = pad
    for k in order:
        im, anc = extracted[k]
        new_sheet.paste(im, (cx, pad), im)
        new_sprites[k] = {
            "sheet": "main",
            "x": cx,
            "y": pad,
            "w": im.width,
            "h": im.height,
            "anchorX": anc[0],
            "anchorY": anc[1],
        }
        cx += im.width + pad

    new_sheet.save(sheet_path)
    manifest["sprites"] = new_sprites
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        f"[done] Repacked pack-ai ({new_sheet.width}x{new_sheet.height}): "
        f"road.glass={road_glass_q.width}x{road_glass_q.height}, "
        f"map.glass={map_glass_q.width}x{map_glass_q.height}"
    )


if __name__ == "__main__":
    main()
