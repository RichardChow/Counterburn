import * as THREE from 'three';

/** Hard readability constraint (GDD §8.1): foreground smoke alpha MUST NEVER exceed 30% */
export const MAX_FOREGROUND_SMOKE_ALPHA = 0.28;

export const SMOKE_VOLUME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Volumetric-feel 2D fBM Smoke Layer Shader (GDD §8.1 Three Hard Constraints):
 * 1. Crisp glowing interface line at uSmokeHeightRatio (z_smoke / ceilingH)
 * 2. Smoke color shifts cleanly by temperature: cool ash-grey -> dark charcoal -> ominous ember orange-red near 600C
 * 3. Smoothly adapts to FLIR thermal mode (uThermalMode)
 */
export const SMOKE_VOLUME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSmokeHeightRatio; // 0.0 (floor) .. 1.0 (ceiling)
  uniform float uSmokeTempC;
  uniform float uFireGlow;         // 0.0 .. 1.0
  uniform float uDangerHeightRatio;// 1.5 / ceilingH
  uniform float uThermalMode;      // 0.0 normal, 1.0 FLIR thermal
  uniform float uSeed;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    // Subtle pixel-art stepping blends smoke naturally with REPLACED pixel architecture!
    vec2 qUv = floor(vUv * vec2(84.0, 56.0)) / vec2(84.0, 56.0);
    vec2 sampleUv = mix(vUv, qUv, 0.45);

    float wave = (noise(vec2(sampleUv.x * 5.0 + uSeed, uTime * 0.65)) - 0.5) * 0.022;
    float interfaceY = clamp(uSmokeHeightRatio + wave, 0.05, 0.99);
    float distAbove = vUv.y - interfaceY;

    if (distAbove < -0.028) {
      discard;
    }

    vec2 flowUv = vec2(sampleUv.x * 3.8 + uTime * 0.16 + uSeed, sampleUv.y * 2.6 - uTime * 0.09);
    float n = fbm(flowUv);
    float n2 = fbm(flowUv * 1.9 - vec2(uTime * 0.24, 0.0));
    float density = smoothstep(-0.01, 0.13, distAbove) * (0.64 + 0.36 * n);

    float thickness = clamp(1.0 - uSmokeHeightRatio, 0.05, 0.95);
    float smokeAlpha = clamp(density * (0.42 + thickness * 0.50), 0.0, 0.88);

    float hotMid = clamp((uSmokeTempC - 110.0) / 240.0, 0.0, 1.0);
    float hotFlash = clamp((uSmokeTempC - 360.0) / 260.0, 0.0, 1.0);

    vec3 coolSmoke = vec3(0.42, 0.50, 0.58);
    vec3 midSmoke  = vec3(0.13, 0.16, 0.20);
    vec3 hotSmoke  = vec3(0.84, 0.24, 0.06);

    vec3 baseColor = mix(coolSmoke, midSmoke, hotMid);
    baseColor = mix(baseColor, hotSmoke, hotFlash * (0.55 + 0.45 * n2));

    float underside = exp(-max(0.0, distAbove) * 8.0) * uFireGlow;
    baseColor += vec3(1.15, 0.46, 0.10) * underside * 0.78;

    float lineDist = abs(distAbove);
    float lineCore = exp(-lineDist * 140.0);
    float lineHalo = exp(-lineDist * 40.0) * 0.38;
    float lineNoise = 0.82 + 0.18 * noise(vec2(vUv.x * 24.0 + uTime * 2.0, uSeed));

    vec3 lineColor = vec3(0.76, 0.92, 1.02);
    if (uSmokeTempC >= 550.0) {
      lineColor = vec3(1.45, 0.36, 0.14);
    } else if (uSmokeHeightRatio < uDangerHeightRatio) {
      lineColor = vec3(1.30, 0.84, 0.20);
    }

    vec3 finalColor = baseColor;
    float finalAlpha = smokeAlpha;

    if (uThermalMode > 0.5) {
      float heatNorm = clamp((uSmokeTempC - 25.0) / 620.0, 0.05, 1.0);
      finalColor = vec3(heatNorm * (0.78 + 0.22 * n));
      finalAlpha = clamp(density * 0.88, 0.0, 0.9);
      lineColor = vec3(1.15);
    }

    float lineMask = clamp((lineCore + lineHalo) * lineNoise, 0.0, 1.0);
    finalColor = mix(finalColor, lineColor, clamp(lineCore * 0.95, 0.0, 1.0));
    finalColor += lineColor * lineHalo * 0.48;
    finalAlpha = max(finalAlpha, lineMask * 0.95);

    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`;

export const FLAME_SHADER_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * REPLACED-style Stylized Pixel Flame Shader:
 * Quantizes flame silhouettes onto a crisp pixel grid while outputting HDR >1.0 blackbody cores
 * that trigger selective UnrealBloom!
 */
export const FLAME_SHADER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity; // 0.0 .. 1.2
  uniform float uSeed;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    if (uIntensity <= 0.01) discard;

    // Crisp HD-2D pixel quantization for distinct dancing flame tongues (never a blown-out blob!)
    vec2 p = floor(vUv * vec2(48.0, 56.0)) / vec2(48.0, 56.0);
    float n1 = noise(vec2(p.x * 7.5 + uSeed, p.y * 5.0 - uTime * 8.2));
    float n2 = noise(vec2(p.x * 16.0 - uSeed, p.y * 11.0 - uTime * 13.5));
    float turb = (n1 * 0.62 + n2 * 0.38);

    // Three distinct pixel flame peaks across the fuel bed
    float tongues = 0.72 + 0.28 * sin(p.x * 18.0 + uTime * 4.5 + uSeed);
    float centerDist = abs(p.x - 0.5) * 2.0;
    float heightLimit = clamp((0.30 + uIntensity * 0.64) * tongues, 0.22, 0.98);
    float heightMask = 1.0 - smoothstep(0.0, heightLimit, p.y);
    float widthAtY = mix(0.92, 0.14, pow(p.y, 0.8));
    float shape = (1.0 - smoothstep(widthAtY * 0.25, widthAtY, centerDist + (turb - 0.5) * 0.45)) * heightMask;
    float core = smoothstep(0.22, 0.85, shape * (0.72 + 0.58 * turb));

    if (core < 0.10) discard;

    // Rich pixel fire palette with controlled HDR bloom punch
    vec3 outerCol = vec3(0.95, 0.15, 0.02);
    vec3 midCol   = vec3(1.18, 0.44, 0.05);
    vec3 coreCol  = vec3(1.42, 0.96, 0.34);

    vec3 col = outerCol;
    if (core > 0.38) col = midCol;
    if (core > 0.72 && p.y < 0.55) col = coreCol;

    gl_FragColor = vec4(col, clamp(core * 1.15, 0.0, 0.95));
  }
`;

export const FOREGROUND_SMOKE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Hard Constraint 2 (GDD §8.1): Foreground parallax smoke MUST NEVER exceed 30% opacity!
 * Enforced in GLSL via min(0.28, ...).
 */
export const FOREGROUND_SMOKE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uStrength; // 0.0 .. 1.0
  uniform float uHotTint;  // 0.0 .. 1.0

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    if (uStrength <= 0.01) discard;
    float wisp1 = noise(vec2(vUv.x * 3.5 - uTime * 0.24, vUv.y * 2.2 + uTime * 0.08));
    float wisp2 = noise(vec2(vUv.x * 7.2 - uTime * 0.42, vUv.y * 4.0));
    float edgeFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
    float rawAlpha = (wisp1 * 0.6 + wisp2 * 0.4) * edgeFade * uStrength * 0.36;
    // HARD CAP <= 0.28 (< 30% readability mandate!)
    float alpha = min(0.28, rawAlpha);
    vec3 col = mix(vec3(0.24, 0.36, 0.48), vec3(0.72, 0.34, 0.14), uHotTint);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * REPLACED-style Exterior Building Facade Cutaway Shader:
 * Undiscovered rooms show a weathered pixel brick facade lit by street sirens & moonlight,
 * with warm flickering firelight pulsing behind the window panes!
 * Smoothly dissolves away when uCutaway approaches 1.0.
 */
export const EXTERIOR_FACADE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const EXTERIOR_FACADE_FRAG = /* glsl */ `
  uniform sampler2D uAlbedoMap;
  uniform sampler2D uWindowMask;
  uniform float uTime;
  uniform float uCutaway;      // 0.0 = solid exterior wall, 1.0 = fully cut away
  uniform float uWindowFire;   // 0.0 .. 1.2 warm firelight behind window panes
  uniform float uSirenPhase;   // red vs blue alternating emergency light wash
  uniform float uSirenWeight;  // closer rooms to street fire truck catch more siren bounce
  uniform float uSelected;     // 0.0 or 1.0 subtle cyan rim highlight
  uniform float uSeed;

  varying vec2 vUv;

  void main() {
    float opacity = 1.0 - smoothstep(0.05, 0.95, uCutaway);
    if (opacity <= 0.02) discard;

    vec3 base = texture2D(uAlbedoMap, vUv).rgb;
    float winMask = texture2D(uWindowMask, vUv).r;

    // Cool nocturnal moonlight + alternating red/blue fire truck siren reflection on wet brick!
    vec3 nightFill = vec3(0.65, 0.85, 1.08);
    float redPulse = max(0.0, sin(uSirenPhase)) * uSirenWeight;
    float bluePulse = max(0.0, -sin(uSirenPhase)) * uSirenWeight;
    vec3 sirenWash = vec3(0.55, 0.08, 0.06) * redPulse + vec3(0.08, 0.32, 0.72) * bluePulse;

    vec3 col = base * nightFill + sirenWash * (0.35 + 0.45 * (1.0 - vUv.x));

    // Flickering warm amber-orange fire glow pouring through window glass panes!
    if (winMask > 0.1) {
      float flick = 0.76 + 0.14 * sin(uTime * 19.0 + uSeed) + 0.10 * sin(uTime * 33.0 + vUv.y * 8.0);
      vec3 coolGlass = vec3(0.08, 0.17, 0.26) + sirenWash * 0.55;
      vec3 hotFireGlass = mix(vec3(1.15, 0.34, 0.06), vec3(1.85, 1.12, 0.36), clamp(uWindowFire * (1.0 - vUv.y * 0.45), 0.0, 1.0));
      vec3 winCol = mix(coolGlass, hotFireGlass * flick, clamp(uWindowFire, 0.0, 1.0));
      col = mix(col, winCol, winMask);
    }

    // Subtle rain-wet vertical streak sheen
    float rainGlint = smoothstep(0.92, 1.0, sin(vUv.x * 75.0 + uSeed) * sin(vUv.y * 18.0 - uTime * 3.5));
    col += vec3(0.18, 0.30, 0.42) * rainGlint * 0.25;

    if (uSelected > 0.5) {
      col += vec3(0.04, 0.12, 0.18);
    }

    gl_FragColor = vec4(col, opacity);
  }
`;

/**
 * Exterior Billowing Smoke Plume pouring OUT of burning windows into the rainy night sky!
 */
export const WINDOW_PLUME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const WINDOW_PLUME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform float uFireTint;
  uniform float uSirenPhase;
  uniform float uSeed;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    if (uStrength <= 0.02) discard;
    // Pixelated billowing plume rising diagonally with wind
    vec2 p = floor(vUv * vec2(40.0, 56.0)) / vec2(40.0, 56.0);
    float windOffset = p.y * 0.26;
    float cx = 0.5 + windOffset;
    float spread = mix(0.16, 0.48, p.y);
    float dx = abs(p.x - cx) / spread;
    float n1 = noise(vec2(p.x * 5.0 - uTime * 0.4 + uSeed, p.y * 4.5 - uTime * 1.15));
    float n2 = noise(vec2(p.x * 10.0 + uSeed, p.y * 9.0 - uTime * 1.9));
    float billow = n1 * 0.65 + n2 * 0.35;

    float mask = (1.0 - smoothstep(0.22, 0.95, dx + (billow - 0.5) * 0.52));
    float edgeSoft = smoothstep(0.0, 0.15, p.x) * smoothstep(1.0, 0.85, p.x);
    float vertFade = smoothstep(0.0, 0.16, p.y) * smoothstep(1.0, 0.18, p.y);
    float alpha = clamp(mask * edgeSoft * vertFade * uStrength * (0.58 + 0.42 * billow), 0.0, 0.72);
    if (alpha < 0.04) discard;

    // Dark soot lit orange at base by window fire & brushed cyan/red by siren beacons
    vec3 soot = vec3(0.08, 0.11, 0.15);
    vec3 fireUnder = vec3(1.15, 0.38, 0.08) * exp(-p.y * 3.8) * uFireTint;
    vec3 sirenRim = mix(vec3(0.12, 0.38, 0.75), vec3(0.75, 0.14, 0.10), 0.5 + 0.5 * sin(uSirenPhase)) * 0.22 * (1.0 - p.x);
    vec3 col = soot + fireUnder + sirenRim;

    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Volumetric Tyndall Light Beam Shader (Fire Truck Red/Blue Sirens, Headlights, Searchlights, Streetlamps!)
 */
export const VOLUMETRIC_BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const VOLUMETRIC_BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    if (uIntensity <= 0.01) discard;
    // vUv.y = 1 at light source apex, 0 at wide beam end
    float radial = 1.0 - abs(vUv.x - 0.5) * 2.0;
    float coneSoft = pow(clamp(radial, 0.0, 1.0), 1.85);
    float distFade = smoothstep(0.0, 0.88, vUv.y);
    // Subtle rain-mist dust shimmer inside light cone
    float mist = 0.84 + 0.16 * hash(floor(vec2(vUv.x * 48.0, vUv.y * 32.0 + uTime * 14.0)));
    float alpha = coneSoft * distFade * uIntensity * mist;
    gl_FragColor = vec4(uColor * (1.0 + vUv.y * 0.45), alpha);
  }
`;

/**
 * REPLACED Signature Wet Asphalt Road Reflection Shader:
 * Mirrors building fire orange, alternating red/blue fire truck strobes, and streetlamp amber
 * in rain-rippled dark asphalt puddles!
 */
export const WET_ROAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const WET_ROAD_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uFireX;        // normalized 0..1 position of main fire reflection
  uniform float uFireStrength; // 0..1.2
  uniform float uSirenX;       // normalized 0..1 position of fire truck sirens
  uniform float uSirenPhase;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    // Pixel-quantized wet asphalt grain & puddle mask
    vec2 qUv = floor(vUv * vec2(220.0, 48.0)) / vec2(220.0, 48.0);
    float puddle = smoothstep(0.32, 0.72, noise(qUv * vec2(11.0, 5.5)));
    float ripple = sin(qUv.x * 160.0 + uTime * 8.0) * sin(qUv.y * 64.0 - uTime * 12.0) * 0.012;

    // Base dark soaked asphalt + curb line + faded yellow road marking
    vec3 col = vec3(0.035, 0.055, 0.082) * (0.85 + 0.3 * hash(qUv * 90.0));
    if (vUv.y > 0.88) {
      col = vec3(0.09, 0.13, 0.18); // wet sidewalk curb edge
    }
    if (abs(vUv.y - 0.38) < 0.025 && fract(vUv.x * 14.0) < 0.45) {
      col = mix(col, vec3(0.38, 0.30, 0.10), 0.55); // dashed road line
    }

    float reflFade = smoothstep(0.0, 0.88, vUv.y);
    float xDistorted = qUv.x + ripple;

    // 1. Firelight orange vertical shimmer reflection across puddles
    float fireDist = abs(xDistorted - uFireX);
    float fireRefl = exp(-fireDist * 8.5) * uFireStrength * (0.45 + 0.55 * puddle) * reflFade;
    float fireFlick = 0.82 + 0.18 * sin(uTime * 21.0 + qUv.y * 18.0);
    col += vec3(1.15, 0.42, 0.08) * fireRefl * fireFlick * 0.85;

    // 2. Fire truck alternating Red & Blue siren reflections!
    float sirenDist = abs(xDistorted - uSirenX);
    float redOn = max(0.0, sin(uSirenPhase));
    float blueOn = max(0.0, -sin(uSirenPhase));
    float sirenRefl = exp(-sirenDist * 11.0) * (0.5 + 0.5 * puddle) * reflFade;
    col += vec3(1.25, 0.14, 0.10) * sirenRefl * redOn * 0.95;
    col += vec3(0.14, 0.62, 1.35) * sirenRefl * blueOn * 0.95;

    // 3. Fire truck warm headlight pool on wet road
    float headDist = abs(xDistorted - (uSirenX + 0.09));
    col += vec3(0.95, 0.78, 0.42) * exp(-headDist * 16.0) * (0.35 + 0.65 * puddle) * reflFade * 0.65;

    // 4. Distant cyan/amber streetlamp puddle reflections
    float lamp1 = exp(-abs(xDistorted - 0.14) * 20.0);
    float lamp2 = exp(-abs(xDistorted - 0.86) * 20.0);
    col += vec3(0.85, 0.56, 0.20) * (lamp1 + lamp2) * (0.4 + 0.6 * puddle) * reflFade * 0.55;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Single lightweight post-processing pass:
 * - Normal/Truth mode: REPLACED warm-amber highlights vs cool-cyan shadows split-tone + subtle film grain + vignette
 * - Thermal mode: Authentic FLIR Ironbow colormap + subtle telemetry scanlines
 */
export const CINEMATIC_POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uThermalMode: { value: 0.0 },
    uTime: { value: 0.0 },
    uDangerPulse: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uThermalMode;
    uniform float uTime;
    uniform float uDangerPulse;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    vec3 ironbow(float t) {
      t = clamp(t, 0.0, 1.0);
      vec3 c0 = vec3(0.04, 0.02, 0.16);
      vec3 c1 = vec3(0.32, 0.05, 0.48);
      vec3 c2 = vec3(0.82, 0.16, 0.28);
      vec3 c3 = vec3(0.98, 0.56, 0.08);
      vec3 c4 = vec3(1.00, 0.98, 0.76);
      if (t < 0.25) return mix(c0, c1, t / 0.25);
      if (t < 0.52) return mix(c1, c2, (t - 0.25) / 0.27);
      if (t < 0.80) return mix(c2, c3, (t - 0.52) / 0.28);
      return mix(c3, c4, (t - 0.80) / 0.20);
    }

    vec3 acesFilm(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    void main() {
      // Subtle anamorphic edge chromatic aberration (pure REPLACED lens vibe)
      vec2 centered = vUv * 2.0 - 1.0;
      float edgeDist = dot(centered, centered);
      vec2 caOff = centered * edgeDist * 0.0012;

      vec3 col;
      if (uThermalMode > 0.5) {
        col = texture2D(tDiffuse, vUv).rgb;
        vec3 mapped = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
        float lum = clamp(dot(mapped, vec3(0.45, 0.38, 0.17)) * 1.18, 0.0, 1.0);
        vec3 flir = ironbow(lum);
        float scan = 0.95 + 0.05 * sin(vUv.y * 420.0 + uTime * 6.0);
        col = flir * scan;
      } else {
        float r = texture2D(tDiffuse, vUv + caOff).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - caOff).b;
        col = vec3(r, g, b);

        col = acesFilm(col * 1.18);
        col = pow(col, vec3(1.0 / 2.2));

        // REPLACED-inspired teal-cyan nocturnal shadows vs warm incandescent amber highlights
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 shadowTint = vec3(0.80, 0.98, 1.16);
        vec3 highTint   = vec3(1.12, 0.97, 0.85);
        col *= mix(shadowTint, highTint, smoothstep(0.18, 0.70, luma));

        // Crisp cinematic contrast + subtle analog 35mm grain
        col = clamp((col - 0.5) * 1.09 + 0.5, 0.0, 1.0);
        float grain = (rand(vUv * vec2(800.0, 450.0) + fract(uTime)) - 0.5) * 0.022;
        col = clamp(col + grain, 0.0, 1.0);
      }

      // Cinematic vignette + danger pulse near flashover
      float vig = 1.0 - edgeDist * 0.24;
      col *= clamp(vig, 0.58, 1.0);
      if (uDangerPulse > 0.01 && uThermalMode < 0.5) {
        float border = smoothstep(0.52, 1.12, length(centered));
        col += vec3(0.36, 0.07, 0.02) * border * uDangerPulse;
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
