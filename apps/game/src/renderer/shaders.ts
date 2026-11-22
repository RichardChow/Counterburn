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
    // Micro-turbulent undulation along the smoke interface
    float wave = (noise(vec2(vUv.x * 5.0 + uSeed, uTime * 0.65)) - 0.5) * 0.022;
    float interfaceY = clamp(uSmokeHeightRatio + wave, 0.05, 0.99);
    float distAbove = vUv.y - interfaceY;

    // Below smoke layer: transparent except tiny interface glow skirt
    if (distAbove < -0.028) {
      discard;
    }

    // Animated billowing smoke texture
    vec2 flowUv = vec2(vUv.x * 3.8 + uTime * 0.14 + uSeed, vUv.y * 2.6 - uTime * 0.08);
    float n = fbm(flowUv);
    float n2 = fbm(flowUv * 1.9 - vec2(uTime * 0.22, 0.0));
    float density = smoothstep(-0.01, 0.14, distAbove) * (0.62 + 0.38 * n);

    // Thickness factor: deeper smoke layer feels denser
    float thickness = clamp(1.0 - uSmokeHeightRatio, 0.05, 0.95);
    float smokeAlpha = clamp(density * (0.38 + thickness * 0.52), 0.0, 0.86);

    // Hard Constraint 3: Temperature-mapped smoke color
    float hotMid = clamp((uSmokeTempC - 110.0) / 240.0, 0.0, 1.0);
    float hotFlash = clamp((uSmokeTempC - 360.0) / 260.0, 0.0, 1.0);

    vec3 coolSmoke = vec3(0.46, 0.52, 0.58);     // low temp ash grey
    vec3 midSmoke  = vec3(0.16, 0.18, 0.21);     // thick dark soot
    vec3 hotSmoke  = vec3(0.78, 0.24, 0.08);     // near-flashover ominous dark orange-red

    vec3 baseColor = mix(coolSmoke, midSmoke, hotMid);
    baseColor = mix(baseColor, hotSmoke, hotFlash * (0.55 + 0.45 * n2));

    // Underside warm bounce from active fire below
    float underside = exp(-max(0.0, distAbove) * 9.0) * uFireGlow;
    baseColor += vec3(1.0, 0.42, 0.10) * underside * 0.65;

    // Hard Constraint 1: Crisp luminous smoke interface line at z_smoke
    float lineDist = abs(distAbove);
    float lineCore = exp(-lineDist * 135.0);
    float lineHalo = exp(-lineDist * 42.0) * 0.35;
    float lineNoise = 0.82 + 0.18 * noise(vec2(vUv.x * 24.0 + uTime * 2.0, uSeed));

    vec3 lineColor = vec3(0.86, 0.92, 0.98); // safe height silver-cyan
    if (uSmokeTempC >= 550.0) {
      lineColor = vec3(1.35, 0.38, 0.16);    // flashover imminent blazing orange (blooms!)
    } else if (uSmokeHeightRatio < uDangerHeightRatio) {
      lineColor = vec3(1.25, 0.82, 0.22);    // <1.5m standing danger amber
    }

    vec3 finalColor = baseColor;
    float finalAlpha = smokeAlpha;

    // Thermal mode maps temperature directly to luminance for FLIR pass
    if (uThermalMode > 0.5) {
      float heatNorm = clamp((uSmokeTempC - 25.0) / 620.0, 0.05, 1.0);
      finalColor = vec3(heatNorm * (0.78 + 0.22 * n));
      finalAlpha = clamp(density * 0.88, 0.0, 0.9);
      lineColor = vec3(1.15);
    }

    float lineMask = clamp((lineCore + lineHalo) * lineNoise, 0.0, 1.0);
    finalColor = mix(finalColor, lineColor, clamp(lineCore * 0.95, 0.0, 1.0));
    finalColor += lineColor * lineHalo * 0.45;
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

    // Tapered flame silhouette with rapid upward turbulent licks
    vec2 p = vUv;
    float n1 = noise(vec2(p.x * 6.0 + uSeed, p.y * 4.5 - uTime * 7.2));
    float n2 = noise(vec2(p.x * 13.0 - uSeed, p.y * 9.0 - uTime * 11.5));
    float turb = (n1 * 0.65 + n2 * 0.35);

    float centerDist = abs(p.x - 0.5) * 2.0;
    float heightMask = 1.0 - smoothstep(0.0, clamp(0.32 + uIntensity * 0.68, 0.25, 1.0), p.y);
    float widthAtY = mix(0.92, 0.14, p.y);
    float shape = (1.0 - smoothstep(widthAtY * 0.35, widthAtY, centerDist + (turb - 0.5) * 0.36)) * heightMask;
    float core = smoothstep(0.28, 0.85, shape * (0.75 + 0.5 * turb));

    if (core < 0.03) discard;

    // Realistic fire blackbody gradient (HDR >1.0 core triggers selective UnrealBloom!)
    vec3 outerCol = vec3(0.95, 0.18, 0.02);
    vec3 midCol   = vec3(1.25, 0.52, 0.08);
    vec3 coreCol  = vec3(1.65, 1.32, 0.78);

    vec3 col = mix(outerCol, midCol, smoothstep(0.05, 0.48, core));
    col = mix(col, coreCol, smoothstep(0.52, 0.92, core) * (1.0 - p.y * 0.5));

    gl_FragColor = vec4(col, clamp(core * 1.15, 0.0, 0.96));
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
    vec3 col = mix(vec3(0.28, 0.38, 0.46), vec3(0.68, 0.34, 0.16), uHotTint);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Single lightweight post-processing pass:
 * - Normal/Truth mode: REPLACED warm-amber highlights vs cool-cyan shadows split-tone + cinematic vignette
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
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      if (uThermalMode > 0.5) {
        // Weight warm channels strongly so fire & hot smoke pop in FLIR
        vec3 mapped = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
        float lum = clamp(dot(mapped, vec3(0.45, 0.38, 0.17)) * 1.15, 0.0, 1.0);
        vec3 flir = ironbow(lum);
        // Subtle FLIR horizontal scanlines
        float scan = 0.95 + 0.05 * sin(vUv.y * 420.0 + uTime * 6.0);
        col = flir * scan;
      } else {
        // Apply ACES Filmic tone mapping & linear->sRGB gamma so EffectComposer preserves full 2.5D lighting!
        col = acesFilm(col * 1.15);
        col = pow(col, vec3(1.0 / 2.2));

        // REPLACED-inspired split-toning: cool cyan shadows vs warm amber highlights
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 shadowTint = vec3(0.86, 0.98, 1.12);
        vec3 highTint   = vec3(1.10, 0.98, 0.88);
        col *= mix(shadowTint, highTint, smoothstep(0.20, 0.72, luma));

        // Gentle filmic contrast
        col = clamp((col - 0.5) * 1.06 + 0.5, 0.0, 1.0);
      }

      // Subtle cinematic vignette (slightly warmer pulse during flashover/danger)
      vec2 centered = vUv * 2.0 - 1.0;
      float vig = 1.0 - dot(centered, centered) * 0.20;
      col *= clamp(vig, 0.68, 1.0);
      if (uDangerPulse > 0.01 && uThermalMode < 0.5) {
        float border = smoothstep(0.55, 1.15, length(centered));
        col += vec3(0.32, 0.06, 0.02) * border * uDangerPulse;
      }

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};
