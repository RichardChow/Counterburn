"""
Processes V1.1 multi-frame pixel-art sprite sheets & high-density 2.5D PBR backdrops into Godot 4 assets:
- Connected-component magenta (#FF00FF) chroma-key + despill + baseline-aligned animation frames
- 512x288 crisp pixel-art PBR sets (albedo + Sobel normal + roughness) for dynamic 3D lighting
"""
from __future__ import annotations
import os
import sys
from collections import deque
import numpy as np
from PIL import Image

RAW_DIR = "/Users/richardchow/workspace/Counterburn/apps/godot/assets/raw"
OUT_DIR = "/Users/richardchow/workspace/Counterburn/apps/godot/assets/textures/v11"
os.makedirs(OUT_DIR, exist_ok=True)


def make_pixel_pbr_backdrop(src_path: str, base_name: str, w: int = 512, h: int = 288, normal_strength: float = 2.6) -> None:
    if not os.path.exists(src_path):
        print(f"[SKIP] Missing {src_path}")
        return
    img = Image.open(src_path).convert("RGB")
    # Crisp pixel-art quantization via BOX/NEAREST downscale -> sharp pixel clusters
    albedo = img.resize((w, h), Image.Resampling.BOX)
    albedo.save(os.path.join(OUT_DIR, f"{base_name}_albedo.png"))

    arr = np.asarray(albedo, dtype=np.float32) / 255.0
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    def shift(a, dy, dx):
        return np.roll(np.roll(a, dy, axis=0), dx, axis=1)

    gx = (shift(luma, -1, -1) + 2 * shift(luma, 0, -1) + shift(luma, 1, -1)
          - shift(luma, -1, 1) - 2 * shift(luma, 0, 1) - shift(luma, 1, 1)) * normal_strength
    gy = (shift(luma, -1, -1) + 2 * shift(luma, -1, 0) + shift(luma, -1, 1)
          - shift(luma, 1, -1) - 2 * shift(luma, 1, 0) - shift(luma, 1, 1)) * normal_strength
    nx, ny, nz = -gx, -gy, np.ones_like(luma)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nrgb = np.stack([
        np.clip((nx / norm * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((ny / norm * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((nz / norm * 0.5 + 0.5) * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)
    Image.fromarray(nrgb, mode="RGB").save(os.path.join(OUT_DIR, f"{base_name}_normal.png"))

    rough = np.clip(0.84 - luma * 0.34, 0.35, 0.94)
    Image.fromarray((rough * 255.0).astype(np.uint8), mode="L").save(os.path.join(OUT_DIR, f"{base_name}_roughness.png"))
    print(f"[PBR] Wrote {base_name} ({w}x{h} albedo+normal+roughness)")


def make_cg_pixel_art(src_path: str, out_name: str, w: int = 512, h: int = 288) -> None:
    if not os.path.exists(src_path):
        print(f"[SKIP] Missing {src_path}")
        return
    img = Image.open(src_path).convert("RGB").resize((w, h), Image.Resampling.BOX)
    img.save(os.path.join(OUT_DIR, f"{out_name}.png"))
    print(f"[CG] Wrote {out_name}.png ({w}x{h})")


def slice_anim_sheet(src_path: str, prefix: str, expected_frames: int, target_h: int = 112) -> int:
    if not os.path.exists(src_path):
        print(f"[SKIP] Missing {src_path}")
        return 0
    img = Image.open(src_path).convert("RGBA")
    arr = np.asarray(img, dtype=np.float32)
    h_img, w_img = arr.shape[:2]
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Sample corner color to handle pure magenta (#FF00FF) or slight tint drift
    corner = arr[4, 4, :3]
    magenta_score = (r + b) * 0.5 - g
    dist_corner = np.sqrt((r - corner[0]) ** 2 + (g - corner[1]) ** 2 + (b - corner[2]) ** 2)
    is_bg = ((magenta_score > 38.0) & (r > 90.0) & (b > 90.0) & (g < 165.0)) | (dist_corner < 48.0)
    alpha = np.where(is_bg, 0.0, 255.0)

    # Despill magenta fringe
    fringe = (~is_bg) & (magenta_score > 18.0)
    arr[fringe, 0] = np.minimum(arr[fringe, 0], arr[fringe, 1] + 12.0)
    arr[fringe, 2] = np.minimum(arr[fringe, 2], arr[fringe, 1] + 12.0)
    arr[:, :, 3] = alpha

    # Horizontal column projection to cleanly split into frames (resilient even if hose/arms detach slightly!)
    col_fg = (alpha > 128).sum(axis=0)
    # Smooth 3px to bridge tiny gaps inside one character
    fg_cols = col_fg > max(3, int(h_img * 0.01))

    # Find contiguous X spans
    spans = []
    in_span = False
    sx = 0
    for x in range(w_img):
        if fg_cols[x] and not in_span:
            in_span = True
            sx = x
        elif not fg_cols[x] and in_span:
            in_span = False
            if x - sx >= max(12, int(w_img * 0.03)):
                spans.append([sx, x])
    if in_span and w_img - sx >= max(12, int(w_img * 0.03)):
        spans.append([sx, w_img])

    # Merge tiny adjacent fragments if we have more spans than expected_frames
    while len(spans) > expected_frames:
        best_gap = 10**9
        best_i = 0
        for i in range(len(spans) - 1):
            gap = spans[i + 1][0] - spans[i][1]
            if gap < best_gap:
                best_gap = gap
                best_i = i
        spans[best_i][1] = spans[best_i + 1][1]
        spans.pop(best_i + 1)

    # If AI drew sprites touching slightly so fewer spans found, subdivide evenly!
    if len(spans) != expected_frames:
        print(f"[WARN] {prefix}: found {len(spans)} spans vs expected {expected_frames}, falling back to even grid slice")
        # Find overall bounding X of all foreground
        nz_x = np.where(fg_cols)[0]
        x_min = int(nz_x[0]) if len(nz_x) else 0
        x_max = int(nz_x[-1]) + 1 if len(nz_x) else w_img
        step = (x_max - x_min) / float(expected_frames)
        spans = [[int(round(x_min + i * step)), int(round(x_min + (i + 1) * step))] for i in range(expected_frames)]

    # Compute shared global Y top/bottom across all frames for rock-steady ground baseline!
    row_fg = (alpha > 128).sum(axis=1)
    nz_y = np.where(row_fg > 4)[0]
    y_top = int(nz_y[0]) if len(nz_y) else 0
    y_bot = int(nz_y[-1]) + 1 if len(nz_y) else h_img
    crop_h = max(1, y_bot - y_top)
    scale = (target_h - 6) / float(crop_h)

    # Determine unified canvas width across all frames in this animation
    max_new_w = 0
    cropped_frames = []
    for x0, x1 in spans:
        sub = arr[y_top:y_bot, x0:x1, :].copy()
        # Trim empty left/right columns inside each span
        sub_cols = np.where((sub[:, :, 3] > 128).sum(axis=0) > 0)[0]
        if len(sub_cols) > 0:
            sub = sub[:, int(sub_cols[0]):int(sub_cols[-1]) + 1, :]
        sub_rows = np.where((sub[:, :, 3] > 128).sum(axis=1) > 0)[0]
        local_bot_offset = (sub.shape[0] - 1 - int(sub_rows[-1])) if len(sub_rows) > 0 else 0
        nw = max(1, int(round(sub.shape[1] * scale)))
        nh = max(1, int(round(sub.shape[0] * scale)))
        max_new_w = max(max_new_w, nw)
        cropped_frames.append((Image.fromarray(sub.astype(np.uint8), mode="RGBA").resize((nw, nh), Image.Resampling.NEAREST), int(round(local_bot_offset * scale))))

    canvas_w = max(target_h, max_new_w + 8)
    for idx, (frame_img, bot_off) in enumerate(cropped_frames):
        canvas = Image.new("RGBA", (canvas_w, target_h), (0, 0, 0, 0))
        px = (canvas_w - frame_img.width) // 2
        py = target_h - frame_img.height - 2 + bot_off
        canvas.paste(frame_img, (px, py), frame_img)
        out_p = os.path.join(OUT_DIR, f"{prefix}_{idx}.png")
        canvas.save(out_p)
    print(f"[ANIM] Sliced {len(cropped_frames)} aligned frames for {prefix}_0..{len(cropped_frames)-1}.png ({canvas_w}x{target_h})")
    return len(cropped_frames)


def main() -> None:
    make_pixel_pbr_backdrop(os.path.join(RAW_DIR, "xiaobei_garage_wall_raw.png"), "xiaobei_garage_wall", 512, 288, 2.8)
    make_pixel_pbr_backdrop(os.path.join(RAW_DIR, "burning_room_bg_raw.png"), "burning_room_bg", 512, 288, 2.6)
    make_pixel_pbr_backdrop(os.path.join(RAW_DIR, "brushfire_roadside_bg_raw.png"), "brushfire_roadside_bg", 512, 288, 2.4)
    make_cg_pixel_art(os.path.join(RAW_DIR, "visor_fire_closeup_raw.png"), "visor_fire_closeup", 512, 288)
    slice_anim_sheet(os.path.join(RAW_DIR, "ff_run_sheet_raw.png"), "ff_run", 6, target_h=112)
    slice_anim_sheet(os.path.join(RAW_DIR, "ff_nozzle_sheet_raw.png"), "ff_nozzle", 4, target_h=112)
    slice_anim_sheet(os.path.join(RAW_DIR, "ff_hose_throw_sheet_raw.png"), "ff_hose_throw", 4, target_h=112)


if __name__ == "__main__":
    main()
