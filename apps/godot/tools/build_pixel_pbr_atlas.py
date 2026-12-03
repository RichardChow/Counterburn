"""
High-Density Gritty Pixel-Art PBR Texture & Alpha Foliage Foundry for 《逆火而行：一号员》v2.0
Eliminates ALL smooth untextured low-poly colored blocks! Generates crisp nearest-neighbor pixel PBR sets
(Albedo + Sobel Normal + Roughness) & alpha-cutout pixel foliage sprites in REPLACED dark industrial palette:
  1. truck_metal_*      — Weathered fire-engine crimson steel panels w/ rivets, seams, grime & hi-vis trim
  2. garage_conc_*      — Oil-stained industrial concrete w/ cracks, water streaks & bolted plates
  3. shutter_galv_*     — Corrugated galvanized rolling shutter slats w/ edge wear & grease
  4. charred_wall_*     — Blistered peeling wallpaper, exposed soot brick & scorch gradient
  5. wood_charred_*     — Cracked burnt timber & door planks w/ glowing ember fissures
  6. pixel_grass_tuft.png — Crisp alpha-cutout winter dry grass & weeds blade cluster (REPLACED 00:04 style!)
"""
from __future__ import annotations
import os
import math
import numpy as np
from PIL import Image, ImageDraw

OUT_DIR = "/Users/richardchow/workspace/Counterburn/apps/godot/assets/textures/v2"
os.makedirs(OUT_DIR, exist_ok=True)


def save_pbr_set(rgb: np.ndarray, name: str, normal_str: float = 2.6, base_rough: float = 0.72, metal_gleam: bool = False) -> None:
    rgb_u8 = np.clip((rgb // 6) * 6, 0, 255).astype(np.uint8)
    Image.fromarray(rgb_u8).save(os.path.join(OUT_DIR, f"{name}_albedo.png"))

    arr = rgb_u8.astype(np.float32) / 255.0
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    def sh(a, dy, dx):
        return np.roll(np.roll(a, dy, axis=0), dx, axis=1)

    gx = (sh(luma, -1, -1) + 2 * sh(luma, 0, -1) + sh(luma, 1, -1)
          - sh(luma, -1, 1) - 2 * sh(luma, 0, 1) - sh(luma, 1, 1)) * normal_str
    gy = (sh(luma, -1, -1) + 2 * sh(luma, -1, 0) + sh(luma, -1, 1)
          - sh(luma, 1, -1) - 2 * sh(luma, 1, 0) - sh(luma, 1, 1)) * normal_str
    nx, ny, nz = -gx, -gy, np.ones_like(luma)
    nm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    n_u8 = np.stack([
        np.clip((nx / nm * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((ny / nm * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((nz / nm * 0.5 + 0.5) * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)
    Image.fromarray(n_u8).save(os.path.join(OUT_DIR, f"{name}_normal.png"))

    rough = np.clip(base_rough - (luma - 0.3) * (0.45 if metal_gleam else 0.22), 0.14, 0.96)
    Image.fromarray((rough * 255.0).astype(np.uint8)).save(os.path.join(OUT_DIR, f"{name}_roughness.png"))
    print(f"[v2 PBR] Generated {name} ({rgb_u8.shape[1]}x{rgb_u8.shape[0]})")


def fbm_grid(h: int, w: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    for scale in (4, 8, 16, 32, 64):
        gh, gw = max(2, h // scale), max(2, w // scale)
        g = rng.random((gh, gw), dtype=np.float32)
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.Resampling.BILINEAR)
        acc += (np.asarray(im, dtype=np.float32) / 255.0) * amp
        amp *= 0.52
    return np.clip(acc, 0.0, 1.0)


def build_truck_metal() -> None:
    h, w = 128, 128
    n = fbm_grid(h, w, 101)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    # Deep crimson weathered fire-truck enamel
    rgb[:, :, 0] = 128 + (n - 0.5) * 44
    rgb[:, :, 1] = 20 + (n - 0.5) * 14
    rgb[:, :, 2] = 18 + (n - 0.5) * 14
    # Panel seams every 32px + bright steel rivets!
    for x in (0, 32, 64, 96):
        rgb[:, x:x+2, :] *= 0.38
        rgb[:, (x+2) % w, :] *= 1.25
        for ry in range(6, h, 14):
            rgb[ry:ry+2, (x+4) % w:(x+6) % w, :] = [185, 190, 198]
    for y in (0, 64):
        rgb[y:y+2, :, :] *= 0.42
    # Bottom road soot/mud splatter gradient
    for y in range(96, h):
        mud = (y - 96) / 32.0
        rgb[y, :, :] = rgb[y, :, :] * (1.0 - mud * 0.62) + np.array([28, 26, 24]) * mud * 0.62
    # Scratch streaks
    rng = np.random.default_rng(102)
    for _ in range(28):
        sx, sy = int(rng.integers(4, w - 12)), int(rng.integers(6, h - 6))
        ln = int(rng.integers(4, 11))
        rgb[sy, sx:sx+ln, :] = [165, 150, 145]
    save_pbr_set(rgb, "truck_metal", normal_str=2.8, base_rough=0.38, metal_gleam=True)


def build_garage_concrete() -> None:
    h, w = 128, 128
    n = fbm_grid(h, w, 202)
    n2 = fbm_grid(h, w, 209)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    # Cool industrial slate concrete
    base = 46 + (n - 0.5) * 32
    rgb[:, :, 0] = base * 0.92
    rgb[:, :, 1] = base * 1.00
    rgb[:, :, 2] = base * 1.12
    # Lower painted dark-teal wainscot + yellow warning trim band!
    rgb[78:, :, 0] *= 0.68
    rgb[78:, :, 1] *= 0.78
    rgb[78:, :, 2] *= 0.82
    for y in range(74, 79):
        for x in range(w):
            stripe = ((x + y * 2) // 8) % 2 == 0
            rgb[y, x, :] = [196, 148, 24] if stripe else [22, 24, 28]
    # Vertical damp water leak streaks & form-tie holes
    for x in range(0, w, 16):
        leak = n2[:, x] * 0.35
        rgb[:, x:min(w, x+3), :] *= (1.0 - leak[:, None, None])
    for gy in (24, 52):
        for gx in (16, 48, 80, 112):
            rgb[gy:gy+3, gx:gx+3, :] = [18, 20, 24]
    save_pbr_set(rgb, "garage_conc", normal_str=3.0, base_rough=0.82)


def build_shutter_galv() -> None:
    h, w = 128, 128
    n = fbm_grid(h, w, 303)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for y in range(h):
        slat_pos = (y % 8) / 8.0
        # Curved metallic slat shading + dark shadow groove at bottom of each slat
        shade = 0.42 if (y % 8 == 7) else (1.18 if (y % 8 == 1) else (0.76 + 0.25 * math.sin(slat_pos * math.pi)))
        for x in range(w):
            grime = 0.82 + 0.32 * n[y, x]
            # Edge rust/grease near left/right guides
            edge_dark = 0.68 if (x < 6 or x > w - 7) else 1.0
            v = 86.0 * shade * grime * edge_dark
            rgb[y, x, :] = [v * 0.90, v * 0.98, v * 1.08]
    save_pbr_set(rgb, "shutter_galv", normal_str=3.4, base_rough=0.44, metal_gleam=True)


def build_charred_wall_and_wood() -> None:
    h, w = 128, 128
    n = fbm_grid(h, w, 404)
    n_brick = fbm_grid(h, w, 405)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for y in range(h):
        # Upper ceiling heavy black soot gradient!
        soot = max(0.22, min(1.0, (y / 52.0)))
        for x in range(w):
            # Peeling plaster revealing underlying dark brick where n > 0.58
            if n[y, x] > 0.58:
                row = y // 6
                bx = (x + (row % 2) * 6) % 12
                mortar = (y % 6 == 0) or (bx == 0)
                base = np.array([34, 32, 30]) if mortar else np.array([86, 44, 34]) * (0.75 + 0.4 * n_brick[y, x])
            else:
                base = np.array([68, 64, 54]) * (0.72 + 0.45 * n[y, x])
            rgb[y, x, :] = base * soot
    save_pbr_set(rgb, "charred_wall", normal_str=3.2, base_rough=0.90)

    # Charred cracked wood planks w/ subtle ember cracks
    w_rgb = np.zeros((h, w, 3), dtype=np.float32)
    for y in range(h):
        plank_seam = (y % 16 == 0)
        for x in range(w):
            grain = n[(y * 2) % h, (x // 3) % w]
            if plank_seam:
                w_rgb[y, x, :] = [14, 12, 10]
            else:
                v = 44.0 * (0.6 + 0.7 * grain)
                w_rgb[y, x, :] = [v * 1.25, v * 0.85, v * 0.58]
                # Alligator char checkering + tiny glowing ember crack
                if (x % 9 == 0) and grain > 0.68:
                    w_rgb[y, x, :] = [165, 58, 14]
    save_pbr_set(w_rgb, "wood_charred", normal_str=3.0, base_rough=0.88)


def build_pixel_grass_sprite() -> None:
    # 64x48 crisp alpha-cutout winter dry tall grass & weeds cluster (REPLACED 00:04 backlit grass!)
    w, h = 64, 48
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    rng = np.random.default_rng(777)
    palettes = [
        (98, 82, 38, 255),
        (124, 98, 44, 255),
        (74, 64, 32, 255),
        (146, 114, 50, 255),
        (56, 52, 28, 255),
    ]
    for i in range(38):
        bx = int(rng.integers(6, w - 6))
        top_x = bx + int(rng.integers(-11, 12))
        top_y = int(rng.integers(3, 24))
        col = palettes[i % len(palettes)]
        mid_x = (bx + top_x) // 2 + int(rng.integers(-3, 4))
        mid_y = (h - 1 + top_y) // 2
        dr.line([(bx, h - 1), (mid_x, mid_y), (top_x, top_y)], fill=col, width=2 if i % 3 == 0 else 1)
        # Seed head tuft on tall stalks (exact silhouette detail from REPLACED 00:04!)
        if top_y < 14 and i % 4 == 0:
            dr.rectangle([top_x - 1, top_y - 2, top_x + 1, top_y + 2], fill=(162, 128, 58, 255))
    out_p = os.path.join(OUT_DIR, "pixel_grass_tuft.png")
    img.save(out_p)
    print(f"[v2 Foliage] Saved {out_p} ({w}x{h})")


def main() -> None:
    build_truck_metal()
    build_garage_concrete()
    build_shutter_galv()
    build_charred_wall_and_wood()
    build_pixel_grass_sprite()


if __name__ == "__main__":
    main()
