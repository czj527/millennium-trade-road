#!/usr/bin/env python3
"""Pixel-art discipline & anti-mixel asset linter for Godot 4 (`godot/assets/pixel/`)."""

from pathlib import Path
import sys
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PIXEL_ROOT = ROOT / "godot" / "assets" / "pixel"
MAX_BYTES = 512 * 1024

CATEGORY_LIMITS = {
    "items": {"max_w": 64, "max_h": 64, "max_colors": 32},
    "portraits": {"max_w": 256, "max_h": 320, "max_colors": 48},
    "towns": {"max_w": 640, "max_h": 360, "max_colors": 64},
    "ui": {"max_w": 320, "max_h": 320, "max_colors": 32},
    "map": {"max_w": 2560, "max_h": 1440, "max_colors": 96},
}


def count_opaque_colors(img: Image.Image) -> int:
    rgba = img.convert("RGBA")
    color_counts = rgba.getcolors(maxcolors=rgba.width * rgba.height)
    if not color_counts:
        return 9999
    return sum(1 for _count, (_r, _g, _b, a) in color_counts if a > 16)


def main() -> int:
    if not PIXEL_ROOT.exists():
        print("check_pixel_art: godot/assets/pixel/ not found (0 files checked)")
        return 0

    errors: list[str] = []
    warnings: list[str] = []
    checked = 0

    for file_path in sorted(PIXEL_ROOT.rglob("*")):
        if not file_path.is_file():
            continue
        suffix = file_path.suffix.lower()
        rel = file_path.relative_to(ROOT).as_posix()

        if suffix in {".jpg", ".jpeg", ".bmp"}:
            errors.append(f"[format] {rel}: lossy/disallowed format for pixel art; use lossless .png")
            continue
        if suffix != ".png":
            continue

        checked += 1
        size_bytes = file_path.stat().st_size
        if size_bytes > MAX_BYTES:
            errors.append(f"[size] {rel}: {size_bytes // 1024} KB exceeds 512 KB ceiling")

        rel_parts = file_path.relative_to(PIXEL_ROOT).parts
        category = rel_parts[0] if len(rel_parts) > 1 else "misc"
        limits = CATEGORY_LIMITS.get(category)

        with Image.open(file_path) as img:
            w, h = img.size
            n_colors = count_opaque_colors(img)
            if limits:
                if w > limits["max_w"] or h > limits["max_h"]:
                    errors.append(
                        f"[dims] {rel}: {w}x{h} exceeds {category} max {limits['max_w']}x{limits['max_h']}"
                    )
                if n_colors > limits["max_colors"]:
                    warnings.append(
                        f"[palette] {rel}: {n_colors} unique colors > recommended {limits['max_colors']} "
                        "(check for anti-aliased gradients or AI mixels)"
                    )

    if warnings:
        print("Pixel Art Warnings:")
        for w in warnings:
            print("  WARN:", w)

    if errors:
        print("Pixel Art Check FAILED:")
        for e in errors:
            print("  ERR:", e)
        return 1

    print(f"check_pixel_art passed: checked={checked} png files | warnings={len(warnings)} | errors=0")
    return 0


if __name__ == "__main__":
    sys.exit(main())
