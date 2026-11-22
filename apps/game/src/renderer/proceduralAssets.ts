import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

/**
 * Lightweight 256x256 procedural masonry wall Diffuse + Normal map.
 * Allows real-time 3-7Hz flickering PointLights to cast tactile 2.5D brick highlights with minimal VRAM.
 */
export function createMasonryWallTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [diffCanvas, dCtx] = makeCanvas(size, size);
  const [normCanvas, nCtx] = makeCanvas(size, size);

  // Base weathered plaster-over-brick tone (neutral dark slate so cool/warm lighting drives color!)
  dCtx.fillStyle = '#3a424d';
  dCtx.fillRect(0, 0, size, size);

  // Flat tangent normal base (128, 128, 255)
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offsetX = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offsetX;
      const by = r * rowH;
      const shade = 52 + ((r * 17 + c * 31) & 15);
      dCtx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 9})`;
      dCtx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);

      // Subtle bevel normals along mortar grooves
      nCtx.fillStyle = 'rgb(128, 175, 235)'; // top edge faces +Y
      nCtx.fillRect(bx + 2, by + 2, colW - 4, 3);
      nCtx.fillStyle = 'rgb(128, 82, 235)'; // bottom edge faces -Y
      nCtx.fillRect(bx + 2, by + rowH - 5, colW - 4, 3);
      nCtx.fillStyle = 'rgb(88, 128, 235)'; // left edge
      nCtx.fillRect(bx + 2, by + 2, 3, rowH - 4);
      nCtx.fillStyle = 'rgb(168, 128, 235)'; // right edge
      nCtx.fillRect(bx + colW - 5, by + 2, 3, rowH - 4);
    }
  }

  // Subtle grime & soot streaks
  for (let i = 0; i < 180; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    dCtx.fillStyle = i % 2 === 0 ? 'rgba(15, 20, 28, 0.18)' : 'rgba(180, 195, 210, 0.06)';
    dCtx.fillRect(x, y, 6, 4);
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1.5);
  map.colorSpace = THREE.SRGBColorSpace;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(2, 1.5);

  return { map, normalMap };
}

/**
 * Unexplored room architectural blueprint grid texture (Commander Fog-of-War).
 */
export function createBlueprintTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#0b121c';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= size; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  for (let y = 0; y <= size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Subtle diagonal blueprint hatch
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
  for (let i = -size; i < size * 2; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Stylized 2.5D Firefighter Silhouette Texture (GDD §8.3):
 * Dark bunker gear + high-vis reflective bands + amber helmet + SCBA tank + warm rim edge highlight, no facial detail.
 */
export function createFirefighterTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 192);
  ctx.clearRect(0, 0, 128, 192);

  // SCBA air cylinder on back
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(28, 62, 18, 52);
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(30, 66, 4, 44);

  // Dark turnout bunker coat & trousers
  ctx.fillStyle = '#182330';
  ctx.fillRect(42, 60, 40, 74); // torso
  ctx.fillRect(44, 132, 16, 48); // left leg
  ctx.fillRect(64, 132, 16, 48); // right leg

  // High-visibility lime/yellow reflective trim bands
  ctx.fillStyle = '#eab308';
  ctx.fillRect(42, 92, 40, 8);
  ctx.fillRect(42, 120, 40, 6);
  ctx.fillRect(44, 162, 16, 5);
  ctx.fillRect(64, 162, 16, 5);

  // Forward outstretched arm holding hose/tool silhouette
  ctx.fillStyle = '#1f2d3d';
  ctx.fillRect(78, 72, 26, 12);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(100, 70, 14, 7); // nozzle tip

  // Helmet (classic fire helmet silhouette with brim & warm firelight rim)
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(62, 42, 17, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(42, 40, 42, 7); // brim
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(50, 46, 24, 14); // visor / SCBA mask

  // Warm orange right-edge rim light (REPLACED silhouette readability!)
  ctx.strokeStyle = 'rgba(255, 164, 72, 0.92)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(81, 38);
  ctx.lineTo(83, 132);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Stylized 2.5D Victim Silhouette Texture (crouched/immobile high-readability figure).
 */
export function createVictimTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);

  // Soft warm glow halo so discovered victims read immediately against dark smoke
  const glow = ctx.createRadialGradient(64, 68, 8, 64, 68, 52);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.45)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);

  // Crouched silhouette
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(64, 42, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.roundRect(42, 60, 44, 50, 12);
  ctx.fill();

  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(42, 60, 44, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crisp Canvas-backed floating label sprite for in-scene telemetry (room badge / false report / crew SCBA%).
 */
export function createTextBadgeTexture(
  line1: string,
  line2: string,
  bgColor: string,
  borderColor: string,
  textColor = '#f8fafc'
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 76);
  ctx.clearRect(0, 0, 256, 76);

  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(4, 4, 248, 68, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = 'bold 24px "PingFang SC", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(line1, 128, 34);

  if (line2) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(line2, 128, 60);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
