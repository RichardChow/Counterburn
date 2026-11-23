import * as THREE from 'three';

function makePixelCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function makeNearestTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isSrgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale pixel heightmap canvas into a crisp tangent-space Normal Map.
 * This is the core HD-2D / REPLACED technique: every crisp pixel brick, window sill,
 * fire-truck panel, and helmet edge catches real-time 3D firelight & red/blue sirens!
 */
export function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength = 2.6,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;
  const [nCanvas, nCtx] = makePixelCanvas(w, h);
  const dst = nCtx.createImageData(w, h);

  const sample = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      let nx = -dx;
      let ny = dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(dst, 0, 0);
  return makeNearestTexture(nCanvas, repeatX, repeatY, false);
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function seedRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 10000) / 10000;
  };
}

/**
 * Crisp 64x64 pixel-art weathered brick & aged plaster interior wall + Sobel pixel Normal Map.
 */
export function createMasonryWallTextures(variant: 'residential' | 'tile' | 'stairwell' = 'residential'): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 64;
  const [diff, dCtx] = makePixelCanvas(size, size);
  const [height, hCtx] = makePixelCanvas(size, size);
  const rng = seedRand(variant === 'tile' ? 307 : variant === 'stairwell' ? 911 : 103);

  if (variant === 'tile') {
    // Aged residential kitchen/bath ceramic pixel tiles
    px(dCtx, 0, 0, size, size, '#2b3944');
    px(hCtx, 0, 0, size, size, '#242424');
    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        const shade = 64 + Math.floor(rng() * 18);
        px(dCtx, x + 1, y + 1, 7, 7, `rgb(${shade}, ${shade + 12}, ${shade + 18})`);
        px(dCtx, x + 1, y + 1, 7, 1, `rgb(${shade + 18}, ${shade + 26}, ${shade + 32})`);
        px(hCtx, x + 1, y + 1, 7, 7, '#c8c8c8');
        px(hCtx, x + 2, y + 2, 5, 5, '#e6e6e6');
      }
    }
    // Lower dark dado grime
    px(dCtx, 0, 48, size, 16, 'rgba(18, 26, 34, 0.35)');
  } else if (variant === 'stairwell') {
    // Old Chinese 6-story walk-up stairwell: weathered upper white/grey plaster + muted dark-green lower dado!
    px(dCtx, 0, 0, size, 36, '#46515c');
    px(dCtx, 0, 36, size, 2, '#1f3636');
    px(dCtx, 0, 38, size, 26, '#274340');
    px(hCtx, 0, 0, size, size, '#909090');
    px(hCtx, 0, 36, size, 2, '#e0e0e0');
    // Plaster flaking & water streaks
    for (let i = 0; i < 65; i++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      const w = 1 + Math.floor(rng() * 4);
      const h = 1 + Math.floor(rng() * 3);
      px(dCtx, x, y, w, h, rng() > 0.5 ? 'rgba(16, 22, 28, 0.25)' : 'rgba(180, 195, 205, 0.14)');
      px(hCtx, x, y, w, h, rng() > 0.5 ? '#555555' : '#b8b8b8');
    }
    // Conduit pipe running vertically
    px(dCtx, 54, 0, 2, size, '#29333d');
    px(dCtx, 55, 0, 1, size, '#5a6b7c');
    px(hCtx, 54, 0, 2, size, '#ffffff');
  } else {
    // Weathered residential plaster-over-brick with wainscot baseboard & exposed brick patches
    px(dCtx, 0, 0, size, size, '#323a44');
    px(hCtx, 0, 0, size, size, '#303030');

    const rowH = 8;
    const colW = 16;
    for (let r = 0; r < size / rowH; r++) {
      const offsetX = r % 2 === 0 ? 0 : colW / 2;
      for (let c = -1; c <= size / colW; c++) {
        const bx = c * colW + offsetX;
        const by = r * rowH;
        const base = 58 + Math.floor(rng() * 20);
        const warmShift = rng() > 0.7 ? 8 : 0;
        px(dCtx, bx + 1, by + 1, colW - 2, rowH - 2, `rgb(${base + warmShift}, ${base + 3}, ${base + 6})`);
        px(dCtx, bx + 1, by + 1, colW - 2, 1, `rgb(${base + 14}, ${base + 16}, ${base + 20})`);
        px(hCtx, bx + 1, by + 1, colW - 2, rowH - 2, '#b8b8b8');
        px(hCtx, bx + 2, by + 2, colW - 4, rowH - 4, '#dcdcdc');
      }
    }
    // Subtle aged wallpaper vertical strips + baseboard at bottom
    for (let x = 0; x < size; x += 16) {
      px(dCtx, x, 0, 1, 56, 'rgba(12, 18, 25, 0.22)');
    }
    px(dCtx, 0, 56, size, 8, '#262e38');
    px(dCtx, 0, 56, size, 1, '#58687a');
    px(hCtx, 0, 56, size, 8, '#ececec');
  }

  return {
    map: makeNearestTexture(diff, 2, 1, true),
    normalMap: heightCanvasToNormalTexture(height, 2.8, 2, 1),
  };
}

/**
 * REPLACED-style Exterior Building Facade Pixel Texture + Window Emissive Mask + Normal Map!
 * Replaces the old ugly blueprint grid: undiscovered rooms now look like a real weathered
 * nocturnal brick building in the rain, with warm firelight glowing through window panes!
 */
export function createExteriorFacadeTextures(isStairwell = false): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  windowMask: THREE.CanvasTexture;
} {
  const w = 96;
  const h = 64;
  const [diff, dCtx] = makePixelCanvas(w, h);
  const [height, hCtx] = makePixelCanvas(w, h);
  const [mask, mCtx] = makePixelCanvas(w, h);
  const rng = seedRand(isStairwell ? 777 : 404);

  // Dark nocturnal weathered concrete/brick facade
  px(diff.getContext('2d')!, 0, 0, w, h, '#202b36');
  px(hCtx, 0, 0, w, h, '#787878');
  px(mCtx, 0, 0, w, h, '#000000');

  // Pixel brick courses across facade
  for (let y = 0; y < h; y += 6) {
    const off = (y / 6) % 2 === 0 ? 0 : 6;
    for (let x = -6; x < w; x += 12) {
      const v = 32 + Math.floor(rng() * 14);
      px(dCtx, x + off + 1, y + 1, 10, 4, `rgb(${v}, ${v + 8}, ${v + 16})`);
      px(hCtx, x + off + 1, y + 1, 10, 4, '#a6a6a6');
    }
  }

  // Concrete floor slab ledge top & bottom + rain stain streaks
  px(dCtx, 0, 0, w, 4, '#364657');
  px(dCtx, 0, 4, w, 2, '#131b24');
  px(hCtx, 0, 0, w, 4, '#f0f0f0');
  px(dCtx, 0, h - 4, w, 4, '#2b3948');
  px(hCtx, 0, h - 4, w, 4, '#dcdcdc');

  for (let i = 0; i < 24; i++) {
    const sx = Math.floor(rng() * w);
    const sh = 6 + Math.floor(rng() * 20);
    px(dCtx, sx, 5, 1, sh, 'rgba(8, 12, 18, 0.35)');
  }

  if (isStairwell) {
    // Narrow vertical stairwell frosted glass block window
    const wx = 30;
    const wy = 10;
    const ww = 36;
    const wh = 44;
    px(dCtx, wx - 2, wy - 2, ww + 4, wh + 4, '#141d27');
    px(hCtx, wx - 2, wy - 2, ww + 4, wh + 4, '#e8e8e8');
    px(dCtx, wx, wy, ww, wh, '#182b3b');
    px(hCtx, wx, wy, ww, wh, '#303030');
    // Glass grid panes (glows in windowMask!)
    for (let gy = wy + 2; gy < wy + wh - 2; gy += 10) {
      for (let gx = wx + 2; gx < wx + ww - 2; gx += 11) {
        px(dCtx, gx, gy, 9, 8, '#234057');
        px(mCtx, gx, gy, 9, 8, '#ffffff');
      }
    }
  } else {
    // Classic residential double-pane window with sill, burglar bars & AC outdoor unit
    const wx = 20;
    const wy = 14;
    const ww = 42;
    const wh = 30;

    // Window recess shadow & outer frame
    px(dCtx, wx - 2, wy - 2, ww + 4, wh + 4, '#111821');
    px(dCtx, wx - 3, wy + wh + 2, ww + 6, 3, '#44576b'); // concrete sill
    px(hCtx, wx - 3, wy + wh + 2, ww + 6, 3, '#ffffff');
    px(dCtx, wx, wy, ww, wh, '#172736');
    px(hCtx, wx, wy, ww, wh, '#202020');

    // Window glass panes (masked for live fire glow!)
    px(mCtx, wx + 2, wy + 2, 17, 26, '#ffffff');
    px(mCtx, wx + 23, wy + 2, 17, 26, '#ffffff');
    // Diagonal window glass reflection glints
    px(dCtx, wx + 4, wy + 5, 3, 1, '#5fa3c7');
    px(dCtx, wx + 5, wy + 4, 2, 1, '#5fa3c7');
    px(dCtx, wx + 26, wy + 6, 3, 1, '#5fa3c7');

    // Mullion & vertical iron security bars (silhouette over firelight!)
    px(dCtx, wx + 19, wy, 4, wh, '#151e28');
    px(dCtx, wx, wy + 10, ww, 2, '#151e28');
    px(mCtx, wx + 19, wy, 4, wh, '#000000');
    px(mCtx, wx, wy + 10, ww, 2, '#000000');
    for (let bx = wx + 6; bx < wx + ww - 3; bx += 6) {
      px(dCtx, bx, wy, 1, wh, '#10161d');
      px(mCtx, bx, wy, 1, wh, '#222222');
    }

    // Exterior AC compressor unit bolted to right side of window
    const ax = 68;
    const ay = 28;
    px(dCtx, ax, ay, 18, 13, '#4c5b69');
    px(dCtx, ax + 1, ay + 1, 16, 11, '#394652');
    px(dCtx, ax + 3, ay + 3, 8, 8, '#1a232c'); // fan grille
    px(dCtx, ax + 4, ay + 5, 6, 1, '#2f3d4a');
    px(dCtx, ax + 4, ay + 8, 6, 1, '#2f3d4a');
    px(dCtx, ax + 13, ay + 3, 3, 7, '#27323d');
    // Rust drip under AC bracket
    px(dCtx, ax + 2, ay + 13, 2, 5, '#2b2421');
    px(dCtx, ax + 14, ay + 13, 2, 4, '#2b2421');
    px(hCtx, ax, ay, 18, 13, '#f5f5f5');
    px(hCtx, ax + 3, ay + 3, 8, 8, '#404040');

    // Vertical drainpipe along left edge
    px(dCtx, 5, 0, 4, h, '#283440');
    px(dCtx, 6, 0, 1, h, '#52677a');
    px(hCtx, 5, 0, 4, h, '#e4e4e4');
  }

  return {
    map: makeNearestTexture(diff, 1, 1, true),
    normalMap: heightCanvasToNormalTexture(height, 3.0, 1, 1),
    windowMask: makeNearestTexture(mask, 1, 1, false),
  };
}

/**
 * Legacy blueprint texture kept exported for backward compatibility if needed.
 */
export function createBlueprintTexture(): THREE.CanvasTexture {
  const [c, ctx] = makePixelCanvas(64, 64);
  px(ctx, 0, 0, 64, 64, '#0b121c');
  return makeNearestTexture(c, 1, 1, true);
}

/**
 * Pixel-art side-profile Hero Fire Truck (160x72 pixels) + Normal Map + Emissive Light Map!
 * Parked on the rainy night street right outside the burning building!
 */
export function createFireTruckTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 160;
  const h = 72;
  const [diff, dCtx] = makePixelCanvas(w, h);
  const [height, hCtx] = makePixelCanvas(w, h);
  const [emiss, eCtx] = makePixelCanvas(w, h);

  dCtx.clearRect(0, 0, w, h);
  px(hCtx, 0, 0, w, h, '#000000');
  px(eCtx, 0, 0, w, h, '#000000');

  // Shadow undercarriage & chassis rail
  px(dCtx, 10, 50, 138, 7, '#161c24');
  px(hCtx, 10, 50, 138, 7, '#606060');

  // Rear apparatus body (classic crimson fire engine + silver roller shutters)
  px(dCtx, 12, 20, 88, 32, '#991b1b');
  px(dCtx, 12, 20, 88, 3, '#dc2626'); // top highlight
  px(dCtx, 12, 46, 88, 6, '#7f1d1d'); // lower skirt
  px(hCtx, 12, 20, 88, 32, '#c8c8c8');

  // Equipment compartment aluminum roller shutters (3 bays)
  for (let b = 0; b < 3; b++) {
    const bx = 18 + b * 26;
    px(dCtx, bx, 25, 22, 21, '#64748b');
    px(hCtx, bx, 25, 22, 21, '#989898');
    for (let sy = 27; sy < 45; sy += 3) {
      px(dCtx, bx + 1, sy, 20, 1, '#94a3b8');
      px(dCtx, bx + 1, sy + 1, 20, 1, '#334155');
      px(hCtx, bx + 1, sy, 20, 1, '#e8e8e8');
    }
  }

  // Pump panel & gauges on middle-front side
  px(dCtx, 96, 26, 8, 22, '#334155');
  px(dCtx, 98, 29, 2, 2, '#38bdf8');
  px(dCtx, 101, 29, 2, 2, '#f59e0b');
  px(dCtx, 98, 35, 5, 5, '#eab308'); // brass hose coupling outlet!
  px(eCtx, 98, 29, 2, 2, '#38bdf8');
  px(eCtx, 101, 29, 2, 2, '#f59e0b');

  // Crew Cab (right-facing toward the burning building!)
  px(dCtx, 102, 18, 44, 34, '#b91c1c');
  px(dCtx, 102, 18, 40, 3, '#ef4444');
  px(hCtx, 102, 18, 44, 34, '#dcdcdc');
  // Cab dark tinted windows + windshield
  px(dCtx, 107, 23, 14, 12, '#0f2233');
  px(dCtx, 124, 23, 19, 13, '#132d42');
  px(dCtx, 126, 24, 5, 2, '#38bdf8'); // blue reflection glint
  px(hCtx, 107, 23, 14, 12, '#555555');
  px(hCtx, 124, 23, 19, 13, '#555555');
  // High-vis reflective lime/white stripe running full length of truck
  px(dCtx, 12, 41, 134, 3, '#facc15');
  px(dCtx, 12, 42, 134, 1, '#fef9c3');
  px(eCtx, 12, 42, 134, 1, '#665511');

  // Chrome front grille & bumper
  px(dCtx, 144, 36, 6, 15, '#94a3b8');
  px(dCtx, 145, 38, 4, 8, '#cbd5e1');
  px(hCtx, 144, 36, 6, 15, '#ffffff');

  // Glowing Headlights (bright warm emissive!) & Rear red brake lights
  px(dCtx, 144, 42, 4, 4, '#fffbeb');
  px(eCtx, 144, 42, 4, 4, '#ffdd88');
  px(dCtx, 10, 42, 3, 5, '#ef4444');
  px(eCtx, 10, 42, 3, 5, '#ff2222');

  // Roof extension ladder rack & beacon lightbar
  px(dCtx, 14, 14, 86, 5, '#94a3b8');
  px(hCtx, 14, 14, 86, 5, '#f0f0f0');
  for (let lx = 18; lx < 96; lx += 7) {
    px(dCtx, lx, 15, 2, 3, '#1e293b');
  }
  // Roof Red/Blue LED Lightbar on Cab & Rear
  px(dCtx, 122, 13, 14, 5, '#334155');
  px(dCtx, 123, 14, 6, 3, '#ef4444');
  px(dCtx, 129, 14, 6, 3, '#38bdf8');
  px(eCtx, 123, 14, 6, 3, '#ff3322');
  px(eCtx, 129, 14, 6, 3, '#22aaff');

  px(dCtx, 14, 10, 8, 4, '#ef4444');
  px(eCtx, 14, 10, 8, 4, '#ff3322');

  // Heavy tires + steel rims (rear dual & front wheel)
  const drawWheel = (cx: number, cy: number) => {
    for (let dy = -11; dy <= 11; dy++) {
      for (let dx = -11; dx <= 11; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= 121) {
          const isRim = d2 <= 36;
          const isHub = d2 <= 9;
          px(
            dCtx,
            cx + dx,
            cy + dy,
            1,
            1,
            isHub ? '#cbd5e1' : isRim ? '#64748b' : '#11161d'
          );
          px(hCtx, cx + dx, cy + dy, 1, 1, isRim ? '#e5e5e5' : '#909090');
        }
      }
    }
  };
  drawWheel(38, 56);
  drawWheel(122, 56);

  return {
    map: makeNearestTexture(diff, 1, 1, true),
    normalMap: heightCanvasToNormalTexture(height, 2.5, 1, 1),
    emissiveMap: makeNearestTexture(emiss, 1, 1, true),
  };
}

/**
 * Pixel-art Interior Room Furniture & Props Sprites (with NearestFilter + Normal Map!)
 * Gives rooms genuine architectural character instead of solid flat boxes.
 */
export function createRoomPropSprite(
  kind: 'sofa' | 'bed' | 'wardrobe' | 'kitchen_unit' | 'door_locked' | 'door_open' | 'vanity' | 'hydrant_box'
): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const sizes: Record<typeof kind, [number, number]> = {
    sofa: [64, 32],
    bed: [64, 32],
    wardrobe: [36, 64],
    kitchen_unit: [64, 56],
    door_locked: [24, 56],
    door_open: [24, 56],
    vanity: [36, 36],
    hydrant_box: [20, 28],
  };
  const [w, h] = sizes[kind];
  const [diff, dCtx] = makePixelCanvas(w, h);
  const [height, hCtx] = makePixelCanvas(w, h);
  dCtx.clearRect(0, 0, w, h);
  px(hCtx, 0, 0, w, h, '#000000');

  if (kind === 'sofa') {
    // Classic fabric sofa (fire source!) + wooden coffee table
    px(dCtx, 6, 10, 42, 16, '#6b3e2e');
    px(dCtx, 8, 12, 18, 9, '#824c38'); // left backrest cushion
    px(dCtx, 28, 12, 18, 9, '#7a4734'); // right backrest cushion
    px(dCtx, 6, 19, 42, 7, '#593325'); // seat base
    px(dCtx, 4, 15, 5, 13, '#4c2b1f'); // left armrest
    px(dCtx, 45, 15, 5, 13, '#4c2b1f'); // right armrest
    px(dCtx, 7, 28, 3, 4, '#241812');
    px(dCtx, 44, 28, 3, 4, '#241812');
    // Small side lamp & table
    px(dCtx, 52, 20, 10, 12, '#3d2f24');
    px(dCtx, 55, 12, 4, 8, '#64748b');
    px(dCtx, 53, 7, 8, 6, '#d97706');
    px(hCtx, 4, 10, 46, 20, '#d0d0d0');
    px(hCtx, 8, 12, 38, 10, '#f0f0f0');
    px(hCtx, 52, 7, 10, 25, '#c0c0c0');
  } else if (kind === 'bed') {
    // Wooden headboard, mattress, folded quilt & nightstand
    px(dCtx, 4, 8, 5, 24, '#5c3d2e');
    px(dCtx, 9, 17, 42, 9, '#3e5469'); // quilt
    px(dCtx, 9, 15, 12, 5, '#cbd5e1'); // pillow
    px(dCtx, 9, 25, 42, 4, '#473024'); // wooden frame
    px(dCtx, 48, 25, 3, 7, '#332018');
    px(dCtx, 53, 18, 9, 14, '#4a3529'); // nightstand
    px(dCtx, 55, 21, 5, 3, '#634838');
    px(hCtx, 4, 8, 58, 24, '#d8d8d8');
    px(hCtx, 9, 15, 42, 10, '#f4f4f4');
  } else if (kind === 'wardrobe') {
    // Tall wooden wardrobe (where 7yo child hides in Level 3!)
    px(dCtx, 4, 6, 28, 56, '#4f3629');
    px(dCtx, 6, 8, 11, 46, '#634535');
    px(dCtx, 19, 8, 11, 46, '#5c3f30');
    px(dCtx, 15, 28, 2, 6, '#cbd5e1'); // handles
    px(dCtx, 19, 28, 2, 6, '#cbd5e1');
    px(dCtx, 6, 55, 24, 5, '#3b271d'); // bottom drawer
    px(hCtx, 4, 6, 28, 56, '#d8d8d8');
    px(hCtx, 6, 8, 24, 46, '#f2f2f2');
  } else if (kind === 'kitchen_unit') {
    // Range hood + wall cabinets + tiled counter + gas stove + refrigerator
    px(dCtx, 4, 6, 36, 14, '#475569'); // upper cabinets
    px(dCtx, 14, 14, 16, 8, '#64748b'); // range hood
    px(dCtx, 4, 34, 38, 22, '#334155'); // lower counter
    px(dCtx, 4, 32, 38, 3, '#94a3b8'); // stone countertop
    px(dCtx, 16, 31, 12, 2, '#1e293b'); // stove burner
    px(dCtx, 45, 10, 16, 46, '#64748b'); // fridge
    px(dCtx, 46, 12, 14, 16, '#7c8ea3');
    px(dCtx, 46, 30, 14, 24, '#708296');
    px(dCtx, 48, 20, 2, 6, '#cbd5e1');
    px(dCtx, 48, 34, 2, 8, '#cbd5e1');
    px(hCtx, 4, 6, 57, 50, '#d0d0d0');
    px(hCtx, 45, 10, 16, 46, '#f2f2f2');
  } else if (kind === 'door_locked' || kind === 'door_open') {
    const locked = kind === 'door_locked';
    px(dCtx, 2, 2, 20, 54, '#24303e'); // steel doorframe
    if (locked) {
      px(dCtx, 4, 4, 16, 52, '#5c2424'); // heavy dark red anti-theft steel door
      px(dCtx, 6, 8, 12, 18, '#6e2c2c');
      px(dCtx, 6, 30, 12, 20, '#6e2c2c');
      px(dCtx, 16, 28, 3, 5, '#f59e0b'); // glowing lock deadbolt
      px(hCtx, 2, 2, 20, 54, '#e5e5e5');
    } else {
      // Breached open doorway showing dark threshold & bent steel edge
      px(dCtx, 4, 4, 16, 52, '#090e14');
      px(dCtx, 4, 4, 4, 52, '#475569');
      px(hCtx, 2, 2, 4, 54, '#e5e5e5');
    }
  } else if (kind === 'vanity') {
    px(dCtx, 8, 4, 20, 14, '#7dd3fc'); // mirror
    px(dCtx, 9, 5, 18, 12, '#29485e');
    px(dCtx, 6, 20, 24, 16, '#475569'); // sink cabinet
    px(dCtx, 5, 19, 26, 3, '#cbd5e1'); // porcelain basin
    px(hCtx, 6, 4, 24, 32, '#dcdcdc');
  } else {
    // Red stairwell fire hydrant cabinet
    px(dCtx, 2, 2, 16, 24, '#991b1b');
    px(dCtx, 4, 4, 12, 11, '#1e293b');
    px(dCtx, 6, 6, 8, 7, '#ef4444');
    px(dCtx, 4, 17, 12, 7, '#b91c1c');
    px(hCtx, 2, 2, 16, 24, '#f0f0f0');
  }

  return {
    map: makeNearestTexture(diff, 1, 1, true),
    normalMap: heightCanvasToNormalTexture(height, 2.4, 1, 1),
  };
}

export type FirefighterAnimState = 'idle' | 'run' | 'breach' | 'hose' | 'rescue';

/**
 * Multi-state Pixel-Art Firefighter Sprite Sheet (4 columns x 5 rows, 32x48 px per frame)
 * with NearestFilter + Sobel Pixel Normal Map so firelight & red/blue sirens sculpt the silhouette!
 *
 * Row 0 (top in canvas, v=4): idle (breathing, helmet glint)
 * Row 1: run (active stride with bunker boots & bobbing helmet)
 * Row 2: breach (overhead Halligan bar / axe swing!)
 * Row 3: hose (crouched tactical stance aiming brass nozzle)
 * Row 4: rescue (carrying / supporting victim!)
 */
export function createFirefighterSpriteSheet(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  cols: number;
  rows: number;
} {
  const fw = 32;
  const fh = 48;
  const cols = 4;
  const rows = 5;
  const [diff, dCtx] = makePixelCanvas(fw * cols, fh * rows);
  const [height, hCtx] = makePixelCanvas(fw * cols, fh * rows);

  dCtx.clearRect(0, 0, fw * cols, fh * rows);
  px(hCtx, 0, 0, fw * cols, fh * rows, '#000000');

  const drawFrame = (col: number, row: number) => {
    const ox = col * fw;
    const oy = row * fh;

    const bob = row === 0 ? (col % 2 === 0 ? 0 : 1) : row === 1 ? (col % 2 === 0 ? 0 : -2) : 0;
    const crouch = row === 3 ? 6 : 0;
    const leanX = row === 1 ? 2 : row === 3 ? 3 : 0;

    // Ground shadow
    px(dCtx, ox + 7, oy + 44, 18, 3, 'rgba(0,0,0,0.45)');

    // Legs (animated stride in run, crouched in hose)
    const stride = row === 1 ? [-4, 0, 4, 0][col] : 0;
    const legY = oy + 31 + crouch + Math.min(0, bob);
    const legH = 13 - crouch;
    // Back leg
    px(dCtx, ox + 11 - stride, legY, 5, legH, '#111a24');
    px(dCtx, ox + 11 - stride, legY + legH - 4, 5, 2, '#eab308'); // reflective ankle trim
    px(dCtx, ox + 11 - stride, oy + 42, 6, 3, '#0b0f14'); // boot
    // Front leg
    px(dCtx, ox + 16 + stride, legY, 5, legH, '#1b2838');
    px(dCtx, ox + 16 + stride, legY + legH - 4, 5, 2, '#facc15');
    px(dCtx, ox + 16 + stride, oy + 42, 6, 3, '#10161d');

    // SCBA yellow air cylinder on back
    const torsoY = oy + 16 + bob + crouch;
    px(dCtx, ox + 7 + leanX, torsoY + 1, 5, 13, '#d97706');
    px(dCtx, ox + 8 + leanX, torsoY + 2, 2, 11, '#fde68a');
    px(hCtx, ox + 7 + leanX, torsoY + 1, 5, 13, '#e0e0e0');

    // Dark bunker turnout coat + high-vis lime/yellow reflective stripes
    px(dCtx, ox + 11 + leanX, torsoY, 11, 16, '#1a2736');
    px(dCtx, ox + 12 + leanX, torsoY + 1, 9, 14, '#213145');
    px(dCtx, ox + 11 + leanX, torsoY + 7, 11, 2, '#eab308');
    px(dCtx, ox + 11 + leanX, torsoY + 12, 11, 2, '#facc15');
    // Warm right-edge rim highlight (REPLACED readability!)
    px(dCtx, ox + 21 + leanX, torsoY + 1, 1, 14, '#fb923c');
    px(hCtx, ox + 11 + leanX, torsoY, 11, 16, '#e8e8e8');

    // Helmet + visor + headlamp
    const headY = oy + 7 + bob + crouch;
    px(dCtx, ox + 11 + leanX, headY + 1, 10, 5, '#f59e0b');
    px(dCtx, ox + 13 + leanX, headY, 6, 2, '#fde68a'); // helmet ridge highlight
    px(dCtx, ox + 9 + leanX, headY + 5, 14, 2, '#d97706'); // brim
    px(dCtx, ox + 14 + leanX, headY + 7, 7, 4, '#0f172a'); // SCBA mask visor
    px(dCtx, ox + 19 + leanX, headY + 7, 2, 2, '#7dd3fc'); // visor reflection
    px(dCtx, ox + 21 + leanX, headY + 3, 2, 2, '#ffffff'); // helmet headlamp!
    px(hCtx, ox + 10 + leanX, headY, 12, 11, '#ffffff');

    // Row-specific Arms & Tools!
    if (row === 2) {
      // BREACH: swinging Halligan axe!
      const swingY = [torsoY - 7, torsoY - 3, torsoY + 4, torsoY + 2][col];
      const swingX = [ox + 18, ox + 22, ox + 25, ox + 21][col];
      px(dCtx, ox + 18, torsoY + 3, 6, 4, '#24364a');
      px(dCtx, swingX, swingY, 2, 12, '#92400e'); // axe handle
      px(dCtx, swingX - 2, swingY - 1, 6, 4, '#e2e8f0'); // steel axe head
      if (col === 2) {
        // Impact sparks!
        px(dCtx, ox + 28, torsoY + 5, 2, 2, '#fffbeb');
        px(dCtx, ox + 26, torsoY + 2, 2, 1, '#fb923c');
        px(dCtx, ox + 29, torsoY + 9, 2, 1, '#fde047');
      }
      px(hCtx, swingX - 2, swingY - 1, 6, 13, '#ffffff');
    } else if (row === 3) {
      // HOSE: crouched holding heavy hose nozzle forward with recoil!
      const recoil = col % 2 === 0 ? 0 : -1;
      px(dCtx, ox + 18 + leanX, torsoY + 5, 8 + recoil, 4, '#24364a');
      px(dCtx, ox + 25 + leanX + recoil, torsoY + 4, 5, 3, '#cbd5e1'); // brass/steel nozzle
      px(dCtx, ox + 28 + leanX + recoil, torsoY + 3, 2, 5, '#38bdf8'); // water jet tip
      px(hCtx, ox + 18 + leanX, torsoY + 4, 11, 5, '#ffffff');
    } else if (row === 4) {
      // RESCUE: carrying/supporting victim across shoulder!
      px(dCtx, ox + 16, torsoY - 3, 10, 7, '#fbbf24'); // victim blanket/jacket
      px(dCtx, ox + 24, torsoY - 4, 4, 4, '#fde68a'); // victim head
      px(dCtx, ox + 17, torsoY + 4, 7, 4, '#24364a'); // supporting arm
      px(hCtx, ox + 16, torsoY - 4, 12, 11, '#f0f0f0');
    } else {
      // IDLE / RUN: arm holding flashlight/hose
      const armSwing = row === 1 ? [2, 0, -2, 0][col] : 0;
      px(dCtx, ox + 18 + leanX + armSwing, torsoY + 4, 7, 3, '#24364a');
      px(dCtx, ox + 24 + leanX + armSwing, torsoY + 4, 3, 2, '#94a3b8');
      px(hCtx, ox + 18 + leanX + armSwing, torsoY + 4, 9, 4, '#d8d8d8');
    }
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      drawFrame(c, r);
    }
  }

  return {
    map: makeNearestTexture(diff, 1, 1, true),
    normalMap: heightCanvasToNormalTexture(height, 2.2, 1, 1),
    cols,
    rows,
  };
}

/**
 * Legacy single-frame firefighter texture helper kept exported.
 */
export function createFirefighterTexture(): THREE.CanvasTexture {
  return createFirefighterSpriteSheet().map;
}

/**
 * Animated Pixel-Art Victim Sprite Sheet (4 frames, 32x32 px per frame, crouched/waving in smoke).
 */
export function createVictimSpriteSheet(): { map: THREE.CanvasTexture; cols: number } {
  const fw = 32;
  const fh = 32;
  const cols = 4;
  const [diff, dCtx] = makePixelCanvas(fw * cols, fh);
  dCtx.clearRect(0, 0, fw * cols, fh);

  for (let c = 0; c < cols; c++) {
    const ox = c * fw;
    const waveY = [0, -2, -4, -2][c];
    // Warm golden visibility halo beneath crouched figure
    px(dCtx, ox + 7, 26, 18, 4, 'rgba(251, 191, 36, 0.35)');
    // Crouched torso & legs
    px(dCtx, ox + 10, 16, 12, 11, '#d97706');
    px(dCtx, ox + 11, 17, 10, 9, '#f59e0b');
    px(dCtx, ox + 8, 23, 16, 5, '#475569');
    // Head
    px(dCtx, ox + 13, 9, 6, 6, '#fde68a');
    px(dCtx, ox + 13, 9, 6, 2, '#92400e');
    // Waving hand calling for help!
    px(dCtx, ox + 21, 12 + waveY, 3, 7 - waveY, '#fbbf24');
    px(dCtx, ox + 21, 10 + waveY, 3, 3, '#fffbeb');
  }

  return {
    map: makeNearestTexture(diff, 1, 1, true),
    cols,
  };
}

export function createVictimTexture(): THREE.CanvasTexture {
  return createVictimSpriteSheet().map;
}

/**
 * Crisp Floating In-Scene Tactical Pixel Badge (minimalist translucent tag).
 */
export function createTextBadgeTexture(
  line1: string,
  line2: string,
  bgColor: string,
  borderColor: string,
  textColor = '#f8fafc'
): THREE.CanvasTexture {
  const [canvas, ctx] = makePixelCanvas(256, 68);
  ctx.clearRect(0, 0, 256, 68);

  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(4, 4, 248, 60, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = 'bold 22px "PingFang SC", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(line1, 128, 30);

  if (line2) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(line2, 128, 53);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
