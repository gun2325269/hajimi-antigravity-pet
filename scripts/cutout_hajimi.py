#!/usr/bin/env python3
"""
Extract the front-view character from the three-view sheet (哈吉米.jpg)
into a clean, defringed, anti-aliased square RGBA transparent PNG (idle.png)
compatible with Antigravity Pet v3 single-image mode.

Usage:
    python scripts/cutout_hajimi.py
    python scripts/cutout_hajimi.py --input hajimi-assets/哈吉米.jpg --output pets/hajimi/idle.png --size 768
"""

import argparse
import os
import numpy as np
from PIL import Image
from scipy import ndimage


def make_idle_png(src_path: str, dst_path: str, canvas_size: int = 768, margin_ratio: float = 0.065) -> None:
    im = Image.open(src_path).convert("RGB")
    # Crop left front-view character cleanly (excludes left edge artifact and middle/right views)
    crop = im.crop((4, 20, 568, 720))
    arr = np.array(crop, dtype=np.float32)
    H, W, _ = arr.shape

    B = np.array([254.0, 254.0, 254.0], dtype=np.float32)
    dist_w = np.max(np.maximum(0.0, B - arr), axis=2)
    chroma = arr.max(axis=2) - arr.min(axis=2)
    min_rgb = arr.min(axis=2)

    # Under-foot soft shadow zone (in crop coordinates)
    Y, X = np.ogrid[:H, :W]
    shadow_box = (Y >= 644) & (Y <= 676) & (X >= 130) & (X <= 440)
    is_shadow_color = (min_rgb >= 172) & (arr[:, :, 2] >= arr[:, :, 0] - 2) & (dist_w >= 4)
    shadow_region = shadow_box & is_shadow_color

    # 1. Edge-connected near-white background only (preserves interior white clothes, socks, eye highlights)
    bg_cand = (dist_w < 14) & (chroma < 12) & (~shadow_region)
    labeled, _ = ndimage.label(bg_cand)
    edge_labels = set(np.unique(np.concatenate([
        labeled[0, :], labeled[-1, :], labeled[:, 0], labeled[:, -1]
    ]))) - {0}
    bg_mask = np.isin(labeled, list(edge_labels))

    # 2. Remove verified interior background holes inside outer hair loops and between legs
    hole_seeds = [
        (283, 610),  # gap between legs/socks/shoes
        (90, 312),   # upper-left hair loop
        (474, 312),  # upper-right hair loop
        (496, 380),  # mid-right hair loop
        (64, 380),   # mid-left hair loop
        (40, 477),   # lower-left hair loop
        (524, 473),  # lower-right hair loop
        (503, 518),  # lower-right hair/tail gap
        (66, 520),   # lower-left star string loop top
        (73, 532),   # lower-left star string loop mid
        (78, 537),   # lower-left star string loop bottom
        (80, 212),   # left bun hair strand loop
        (283, 646),  # gap between shoes right above shadow
    ]
    hole_cand = (dist_w < 18) & (chroma < 14) & (~shadow_region)
    hole_labeled, _ = ndimage.label(hole_cand)
    hole_labels = set()
    for sx, sy in hole_seeds:
        lbl = int(hole_labeled[sy, sx])
        if lbl > 0:
            hole_labels.add(lbl)
        else:
            patch = hole_labeled[sy - 2:sy + 3, sx - 2:sx + 3]
            nz = patch[patch > 0]
            if len(nz) > 0:
                hole_labels.add(int(nz[0]))
    holes_mask = np.isin(hole_labeled, list(hole_labels))
    bg_all = bg_mask | holes_mask

    # 2b. Geodesic crevice clean-up into tight V-corners along outer hair/ribbons (4-connected)
    crevice_cand = (min_rgb > 205) & (chroma < 30) & (~shadow_region)
    struct4 = ndimage.generate_binary_structure(2, 1)
    bg_grown = bg_all.copy()
    for _ in range(5):
        bg_grown = bg_grown | (ndimage.binary_dilation(bg_grown, structure=struct4) & crevice_cand)
    bg_all = bg_grown

    # 2c. Exterior foot shadow only (preserve opaque specular highlights inside shoes)
    body_dark_or_colored = (~bg_all) & (~((Y >= 644) & is_shadow_color))
    shoe_interior = ndimage.binary_fill_holes(body_dark_or_colored)
    ext_shadow_cand = shadow_box & is_shadow_color & (~shoe_interior)
    sh_lbl, _ = ndimage.label(ext_shadow_cand)
    sh_keep_labels = set(np.unique(sh_lbl[656:672, 180:380])) - {0}
    shadow_clean = np.isin(sh_lbl, list(sh_keep_labels))
    shadow_zone = ndimage.binary_dilation(shadow_clean, iterations=3) & shadow_box & (min_rgb >= 165) & (~shoe_interior)
    extra_shadow_strip = (Y >= 644) & (Y <= 666) & (X >= 135) & (X <= 435) & (min_rgb >= 175) & (~shoe_interior) & (~bg_all)
    shadow_zone = shadow_zone | extra_shadow_strip

    # 3. Closed-form color-unmixing anti-aliasing & white-halo decontamination along edges
    fg_raw = (~bg_all) & (~shadow_zone)
    fg_lbl, fg_n = ndimage.label(fg_raw)
    fg_sizes = ndimage.sum(fg_raw, fg_lbl, range(1, fg_n + 1))
    keep_fg = np.where(np.array(fg_sizes) >= 30)[0] + 1
    fg_raw = np.isin(fg_lbl, keep_fg)

    struct8 = ndimage.generate_binary_structure(2, 2)
    fg_sure = ndimage.binary_erosion(fg_raw, structure=struct8, iterations=2)
    bg_sure = ndimage.binary_erosion(~(fg_raw | shadow_zone), structure=struct8, iterations=1)
    unknown = (~fg_sure) & (~bg_sure) & (~shadow_zone)

    _, (idx_y, idx_x) = ndimage.distance_transform_edt(~fg_sure, return_indices=True)
    F_nn = arr[idx_y, idx_x]
    F_est = np.stack([ndimage.gaussian_filter(F_nn[:, :, c], sigma=0.7) for c in range(3)], axis=2)

    alpha = np.zeros((H, W), dtype=np.float32)
    alpha[fg_sure] = 1.0
    out_rgb = arr.copy()

    diff_FB = F_est - B
    diff_CB = arr - B
    denom = np.sum(diff_FB * diff_FB, axis=2)
    numer = np.sum(diff_CB * diff_FB, axis=2)

    alpha_proj = np.clip(numer / (denom + 1e-4), 0.0, 1.0)
    low_contrast = denom < 900.0
    alpha_unk = np.where(low_contrast, fg_raw.astype(np.float32), alpha_proj)

    outside_raw = (~fg_raw) & unknown
    alpha_unk = np.where(outside_raw & (dist_w < 18), 0.0, alpha_unk)
    alpha_unk = np.where(alpha_unk < 0.05, 0.0, alpha_unk)
    alpha_unk = np.where(alpha_unk > 0.96, 1.0, alpha_unk)
    alpha[unknown] = alpha_unk[unknown]

    semi = unknown & (alpha > 0.0) & (alpha < 0.995)
    a_safe = np.maximum(alpha[:, :, None], 0.28)
    F_unmixed = np.clip((arr - (1.0 - alpha[:, :, None]) * B) / a_safe, 0.0, 255.0)
    w = np.clip((alpha ** 2.0), 0.0, 1.0)[:, :, None]
    decontam = np.where(low_contrast[:, :, None], arr, w * F_unmixed + (1.0 - w) * F_est)
    out_rgb[semi] = decontam[semi]
    out_rgb[alpha == 0.0] = F_est[alpha == 0.0]

    lum_out = out_rgb.mean(axis=2)
    lum_est = F_est.mean(axis=2)
    bright_fringe = semi & (alpha < 0.8) & (lum_out > lum_est + 35.0) & (~low_contrast)
    out_rgb[bright_fringe] = F_est[bright_fringe]

    # 4. Soft translucent under-foot shadow (looks clean on both dark and light wallpapers)
    sh_dark = np.clip(254.0 - arr[:, :, :2].min(axis=2), 0.0, 90.0)
    sh_alpha_raw = np.clip((sh_dark - 4.0) / 210.0, 0.0, 0.34)
    sh_alpha_smooth = ndimage.gaussian_filter(sh_alpha_raw * shadow_zone.astype(np.float32), sigma=1.2)
    sh_apply = shadow_zone & (alpha < sh_alpha_smooth) & (sh_alpha_smooth > 0.01)
    alpha[sh_apply] = sh_alpha_smooth[sh_apply]
    out_rgb[sh_apply] = np.array([30.0, 40.0, 92.0], dtype=np.float32)

    # 5. Tight crop & center on square transparent canvas with premultiplied LANCZOS resize
    ys, xs = np.where(alpha > 0.03)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    bw, bh = x1 - x0, y1 - y0

    patch_rgb = out_rgb[y0:y1, x0:x1]
    patch_a = alpha[y0:y1, x0:x1]

    max_span = int(round(canvas_size * (1.0 - 2.0 * margin_ratio)))
    scale = max_span / max(bw, bh)
    new_w = int(round(bw * scale))
    new_h = int(round(bh * scale))

    premult = np.zeros((bh, bw, 4), dtype=np.float32)
    premult[:, :, :3] = patch_rgb * patch_a[:, :, None]
    premult[:, :, 3] = patch_a * 255.0

    ch_resized = [
        np.array(Image.fromarray(premult[:, :, c], mode="F").resize((new_w, new_h), Image.Resampling.LANCZOS), dtype=np.float32)
        for c in range(4)
    ]

    res_a = np.clip(ch_resized[3] / 255.0, 0.0, 1.0)
    res_rgb = np.zeros((new_h, new_w, 3), dtype=np.float32)
    nz = res_a > 1e-4
    for c in range(3):
        res_rgb[:, :, c] = np.where(nz, np.clip(ch_resized[c] / np.maximum(res_a, 1e-4), 0.0, 255.0), 0.0)

    canvas = np.zeros((canvas_size, canvas_size, 4), dtype=np.uint8)
    ox = (canvas_size - new_w) // 2
    oy = (canvas_size - new_h) // 2
    canvas[oy:oy + new_h, ox:ox + new_w, :3] = np.round(res_rgb).astype(np.uint8)
    canvas[oy:oy + new_h, ox:ox + new_w, 3] = np.round(res_a * 255.0).astype(np.uint8)

    os.makedirs(os.path.dirname(os.path.abspath(dst_path)), exist_ok=True)
    Image.fromarray(canvas, mode="RGBA").save(dst_path, "PNG", optimize=True)
    print(f"Generated {dst_path} ({canvas_size}x{canvas_size} RGBA, {os.path.getsize(dst_path)} bytes)")


def main() -> None:
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    parser = argparse.ArgumentParser(description="Cut out Hajimi front view into Antigravity Pet idle.png")
    parser.add_argument("--input", default=os.path.join(repo_root, "hajimi-assets", "哈吉米.jpg"), help="Input three-view image path")
    parser.add_argument("--output", default=os.path.join(repo_root, "pets", "hajimi", "idle.png"), help="Output RGBA PNG path")
    parser.add_argument("--size", type=int, default=768, help="Output square canvas size (default: 768)")
    args = parser.parse_args()
    make_idle_png(args.input, args.output, canvas_size=args.size)


if __name__ == "__main__":
    main()
