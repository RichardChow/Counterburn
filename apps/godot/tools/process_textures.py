"""
Processes AI-generated pixel-art JPEGs into crisp Godot 4 PBR PNG textures:
- Albedo PNG (clean nearest-neighbor friendly pixel grid)
- Sobel Tangent-Space Normal Map PNG
- Roughness Map PNG (with mirror-smooth dark puddles on wet asphalt!)
- Magenta (#FF00FF) Chroma-Keyed + Despilled + Gap-Sliced Firefighter & Victim Sprite PNGs!
"""
from __future__ import annotations
import os
import glob
import numpy as np
from PIL import Image

ARTIFACT_DIR = "/Users/richardchow/.gemini/antigravity-cli/brain/72977e0d-4af8-40cc-9ad2-88f6041429ff"
OUT_DIR = "/Users/richardchow/workspace/Counterburn/apps/godot/assets/textures"
os.makedirs(OUT_DIR, exist_ok=True)


def find_latest(prefix: str) -> str | None:
    matches = glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}*.jpg")) + glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}*.png"))
    matches.sort(key=os.path.getmtime)
    return matches[-1] if matches else None


def generate_normal_and_roughness(img: Image.Image, base_name: str, normal_strength=2.4, is_wet_road=False):
    # Downsample to crisp pixel-art texel density (256x256) with Nearest/Box for authentic pixel feel
    albedo = img.convert("RGB").resize((256, 256), Image.Resampling.NEAREST)
    albedo.save(os.path.join(OUT_DIR, f"{base_name}_albedo.png"))

    arr = np.asarray(albedo, dtype=np.float32) / 255.0
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    # Sobel height-to-normal (wrapped edges for clean tiling)
    def shift(a, dy, dx):
        return np.roll(np.roll(a, dy, axis=0), dx, axis=1)

    gx = (shift(luma, -1, -1) + 2 * shift(luma, 0, -1) + shift(luma, 1, -1)
          - shift(luma, -1, 1) - 2 * shift(luma, 0, 1) - shift(luma, 1, 1)) * normal_strength
    gy = (shift(luma, -1, -1) + 2 * shift(luma, -1, 0) + shift(luma, -1, 1)
          - shift(luma, 1, -1) - 2 * shift(luma, 1, 0) - shift(luma, 1, 1)) * normal_strength

    nx = -gx
    ny = -gy
    nz = np.ones_like(luma)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    normal_rgb = np.stack([
        np.clip((nx / norm * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((ny / norm * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((nz / norm * 0.5 + 0.5) * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)
    Image.fromarray(normal_rgb, mode="RGB").save(os.path.join(OUT_DIR, f"{base_name}_normal.png"))

    # Roughness map: for wet asphalt, darker smooth puddle patches get ultra-low roughness (0.06) for SSR!
    if is_wet_road:
        # Compute local variance to identify smooth puddles vs gritty asphalt
        mean_l = (luma + shift(luma, 0, 1) + shift(luma, 1, 0) + shift(luma, 0, -1) + shift(luma, -1, 0)) / 5.0
        var_l = np.abs(luma - mean_l)
        puddle_mask = (luma < 0.21) & (var_l < 0.028)
        rough = np.where(puddle_mask, 0.06, np.clip(0.32 + var_l * 6.5, 0.22, 0.78))
    else:
        rough = np.clip(0.82 - luma * 0.28, 0.45, 0.92)
    rough_u8 = np.clip(rough * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(rough_u8, mode="L").save(os.path.join(OUT_DIR, f"{base_name}_roughness.png"))
    print(f"[Textures] Wrote {base_name} (albedo + normal + roughness)")


def chroma_key_and_slice(src_path: str, names: list[str], target_h=96):
    from collections import deque

    img = Image.open(src_path).convert("RGBA")
    arr = np.asarray(img, dtype=np.float32)
    h_img, w_img = arr.shape[:2]
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Magenta key distance: high R, high B, low G (removes even slight JPEG magenta fringe!)
    magenta_score = (r + b) * 0.5 - g
    is_bg = (magenta_score > 42.0) & (r > 95.0) & (b > 95.0) & (g < 155.0)
    alpha = np.where(is_bg, 0.0, 255.0)

    # Despill any remaining purple tint on border pixels
    fringe = (~is_bg) & (magenta_score > 20.0)
    arr[fringe, 0] = np.minimum(arr[fringe, 0], arr[fringe, 1] + 14.0)
    arr[fringe, 2] = np.minimum(arr[fringe, 2], arr[fringe, 1] + 14.0)
    arr[:, :, 3] = alpha

    # Connected-component extraction on downsampled mask (fast, exact per-character masks with zero axe/boot clipping!)
    ds = 2
    mask = alpha[::ds, ::ds] > 128
    mh, mw = mask.shape
    labels = np.zeros((mh, mw), dtype=np.int32)
    comps = []
    cur_label = 0

    for y in range(mh):
        for x in range(mw):
            if mask[y, x] and labels[y, x] == 0:
                cur_label += 1
                q = deque([(y, x)])
                labels[y, x] = cur_label
                min_x = max_x = x
                min_y = max_y = y
                count = 0
                sum_x = 0
                while q:
                    cy, cx = q.popleft()
                    count += 1
                    sum_x += cx
                    if cx < min_x: min_x = cx
                    if cx > max_x: max_x = cx
                    if cy < min_y: min_y = cy
                    if cy > max_y: max_y = cy
                    for dy in (-2, -1, 0, 1, 2):
                        for dx in (-2, -1, 0, 1, 2):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < mh and 0 <= nx < mw and mask[ny, nx] and labels[ny, nx] == 0:
                                labels[ny, nx] = cur_label
                                q.append((ny, nx))
                if count > 250:
                    comps.append({
                        "label": cur_label,
                        "count": count,
                        "cx": sum_x / count,
                        "bbox": (min_x * ds, min_y * ds, min(w_img, (max_x + 1) * ds), min(h_img, (max_y + 1) * ds)),
                    })

    # Keep top-N largest components sorted left-to-right!
    comps.sort(key=lambda c: c["count"], reverse=True)
    comps = comps[:len(names)]
    comps.sort(key=lambda c: c["cx"])
    print(f"[Sprites] Extracted {len(comps)} clean components from {os.path.basename(src_path)}")

    # Compute shared global height across all poses so standing/kneeling proportions stay authentic!
    global_top = min(c["bbox"][1] for c in comps) if comps else 0
    global_bot = max(c["bbox"][3] for c in comps) if comps else h_img
    crop_h = max(1, global_bot - global_top)

    for comp, name in zip(comps, names):
        x0, y0, x1, y1 = comp["bbox"]
        # Mask out ONLY this character component (zero neighboring boots or axe heads!)
        sub_arr = arr[global_top:global_bot, x0:x1, :].copy()
        lbl_y = np.clip(np.arange(global_top, global_bot) // ds, 0, mh - 1)
        lbl_x = np.clip(np.arange(x0, x1) // ds, 0, mw - 1)
        comp_mask = labels[np.ix_(lbl_y, lbl_x)] == comp["label"]
        sub_arr[~comp_mask, 3] = 0.0

        sub_img = Image.fromarray(sub_arr.astype(np.uint8), mode="RGBA")
        scale = (target_h - 4) / float(crop_h)
        new_w = max(1, int(round((x1 - x0) * scale)))
        new_h = max(1, int(round(crop_h * scale)))
        resized = sub_img.resize((new_w, new_h), Image.Resampling.NEAREST)

        canvas_w = max(int(round(target_h * 1.05)), new_w + 6)
        canvas = Image.new("RGBA", (canvas_w, target_h), (0, 0, 0, 0))
        paste_x = (canvas.width - new_w) // 2
        paste_y = target_h - new_h - 1
        canvas.paste(resized, (paste_x, paste_y), resized)
        out_path = os.path.join(OUT_DIR, f"{name}.png")
        canvas.save(out_path)
        print(f"[Sprites] Saved clean {out_path} ({canvas.size})")


def main():
    brick = find_latest("brick_facade_albedo")
    if brick:
        generate_normal_and_roughness(Image.open(brick), "brick_facade", normal_strength=2.8)
    interior = find_latest("interior_wall_albedo")
    if interior:
        generate_normal_and_roughness(Image.open(interior), "interior_wall", normal_strength=2.2)
    road = find_latest("wet_asphalt_albedo")
    if road:
        generate_normal_and_roughness(Image.open(road), "wet_asphalt", normal_strength=2.0, is_wet_road=True)
    ff = find_latest("firefighter_spritesheet_raw")
    if ff:
        chroma_key_and_slice(ff, ["ff_idle", "ff_run", "ff_breach", "ff_hose"], target_h=96)
    vic = find_latest("victim_spritesheet_raw")
    if vic:
        chroma_key_and_slice(vic, ["victim_elder", "victim_child"], target_h=72)


if __name__ == "__main__":
    main()
