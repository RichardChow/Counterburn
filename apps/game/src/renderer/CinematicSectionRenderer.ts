import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  SMOKE_DANGER_HEIGHT_M,
  type LevelConfig,
  type PerceivedState,
  type TruthState,
} from '@counterburn/sim-core';
import {
  createExteriorFacadeTextures,
  createFireTruckTextures,
  createFirefighterSpriteSheet,
  createMasonryWallTextures,
  createRoomPropSprite,
  createTextBadgeTexture,
  createVictimSpriteSheet,
  type FirefighterAnimState,
} from './proceduralAssets';
import {
  CINEMATIC_POST_SHADER,
  EXTERIOR_FACADE_FRAG,
  EXTERIOR_FACADE_VERT,
  FLAME_SHADER_FRAG,
  FLAME_SHADER_VERT,
  FOREGROUND_SMOKE_FRAG,
  FOREGROUND_SMOKE_VERT,
  SMOKE_VOLUME_FRAG,
  SMOKE_VOLUME_VERT,
  VOLUMETRIC_BEAM_FRAG,
  VOLUMETRIC_BEAM_VERT,
  WET_ROAD_FRAG,
  WET_ROAD_VERT,
  WINDOW_PLUME_FRAG,
  WINDOW_PLUME_VERT,
} from './shaders';

export type CinematicViewMode = 'commander' | 'thermal' | 'truth';
export type CameraPreset = 'overview' | 'focus';

export interface RendererPerfStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  isWebGL2: boolean;
}

interface RoomVisualRig {
  roomId: string;
  floorIndex: number;
  isStairwell: boolean;
  exteriorVisible: boolean;
  centerX: number;
  centerY: number;
  floorY: number;
  width: number;
  height: number;
  hitMesh: THREE.Mesh;
  selectionFrame: THREE.LineSegments;
  backWallMat: THREE.MeshStandardMaterial;
  smokeMat: THREE.ShaderMaterial;
  smokeMesh: THREE.Mesh;
  flameMat: THREE.ShaderMaterial;
  flameMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  waterMat: THREE.MeshStandardMaterial;
  sprayMesh: THREE.Mesh;
  sprayMat: THREE.MeshBasicMaterial;
  facadeMat: THREE.ShaderMaterial;
  facadeMesh: THREE.Mesh;
  cutawayCurrent: number;
  windowPlumeMat: THREE.ShaderMaterial | null;
  windowPlumeMesh: THREE.Mesh | null;
  structWarnBar: THREE.Mesh;
  structWarnMat: THREE.MeshBasicMaterial;
  falseReportBadge: THREE.Sprite | null;
  exteriorCueBadge: THREE.Sprite | null;
  fireLight: THREE.PointLight | null;
}

interface CrewVisualEntry {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  mapClone: THREE.CanvasTexture;
  normalClone: THREE.CanvasTexture;
  flashlight: THREE.Mesh;
  flashlightMat: THREE.ShaderMaterial;
  label: THREE.Sprite;
  lastLabelKey: string;
  posX: number;
  posY: number;
  targetX: number;
  targetY: number;
  isExterior: boolean;
  facing: number; // +1 right, -1 left
  animState: FirefighterAnimState;
  animSeed: number;
}

interface VictimVisualEntry {
  mesh: THREE.Mesh;
  mapClone: THREE.CanvasTexture;
  label: THREE.Sprite;
  lastLabelKey: string;
  animSeed: number;
}

const MAX_EMBERS = 180;
const MAX_RAIN = 320;
const MAX_YAW_DEG = 8;

interface EmberParticle {
  roomIdx: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  vx: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
  len: number;
}

const ANIM_ROW_MAP: Record<FirefighterAnimState, number> = {
  idle: 0,
  run: 1,
  breach: 2,
  hose: 3,
  rescue: 4,
};

/**
 * REPLACED-Inspired 2.5D Cinematic Pixel-Art Cross-Section Renderer (Three.js WebGL2).
 *
 * Core Visual Pillars:
 * - Crisp NearestFilter Pixel Art + Sobel-generated Pixel Normal Maps lit by real-time 3D lights
 * - Parked Hero Fire Truck on rainy street with alternating Red/Blue Volumetric Siren Beams & Headlight Cone
 * - Wet Asphalt Street Shader reflecting orange firelight, red/blue sirens & amber streetlamps
 * - Cutaway Exterior Brick Facades (with glowing firelit windows & billowing exterior smoke plumes)
 * - Multi-state Animated Pixel Firefighters (idle/run/breach/hose/rescue) + dynamic pressurized fire hose
 * - Slanted Driving Rain + Rising Embers + 4-Layer Parallax + ACES Filmic / Selective Bloom / FLIR Thermal
 */
export class CinematicSectionRenderer {
  private container: HTMLElement;
  private level: LevelConfig;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private postPass: ShaderPass;

  // 4 Parallax Groups (0.3 far city / 0.7 shell & neighbors / 1.0 gameplay & truck / 1.4 foreground)
  private farLayer = new THREE.Group();
  private shellLayer = new THREE.Group();
  private gameplayLayer = new THREE.Group();
  private foregroundLayer = new THREE.Group();

  private roomRigs: RoomVisualRig[] = [];
  private roomBoundsById: Record<string, { centerX: number; centerY: number; floorY: number; width: number; height: number }> = {};
  private fgSmokeMat!: THREE.ShaderMaterial;
  private wetRoadMat!: THREE.ShaderMaterial;

  // Hero Fire Truck & Emergency Volumetric Lighting
  private truckX = -8.2;
  private sirenRedBeamMat!: THREE.ShaderMaterial;
  private sirenBlueBeamMat!: THREE.ShaderMaterial;
  private sirenRedBeamMesh!: THREE.Mesh;
  private sirenBlueBeamMesh!: THREE.Mesh;
  private sirenPointLight!: THREE.PointLight;
  private entryDoorMesh: THREE.Mesh | null = null;
  private entryDoorLockedTex!: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  private entryDoorOpenTex!: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  private entryDoorWasOpen = false;

  // Dynamic Fire Hose Line (Truck pump -> Building entrance -> Interior crew)
  private hoseLine!: THREE.Line;
  private hoseGeo!: THREE.BufferGeometry;

  // Instanced Particles (2 draw calls total: Embers + Slanted Rain!)
  private emberInstanced!: THREE.InstancedMesh;
  private embers: EmberParticle[] = [];
  private rainInstanced!: THREE.InstancedMesh;
  private rainDrops: RainDrop[] = [];
  private particleDummy = new THREE.Object3D();

  // Dynamic Character Pools (Normal-Mapped Animated Pixel Sprites!)
  private crewEntries: Map<string, CrewVisualEntry> = new Map();
  private victimEntries: Map<string, VictimVisualEntry> = new Map();

  // Shared Pixel Textures (NearestFilter + Sobel Normal Maps)
  private wallResidentialTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  private wallTileTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  private wallStairTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  private facadeAptTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; windowMask: THREE.CanvasTexture };
  private facadeStairTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; windowMask: THREE.CanvasTexture };
  private fireTruckTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture };
  private crewSheet: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; cols: number; rows: number };
  private victimSheet: { map: THREE.CanvasTexture; cols: number };
  private propTextures: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture }[] = [];

  // Camera & Multi-Story Layout state
  private totalSectionW: number;
  private floorCount: number;
  private floorVisualH: number;
  private totalBuildingH: number;
  private ceilingH: number;
  private overviewCamZ: number;
  private overviewLookX: number;
  private overviewLookY: number;
  private targetYawDeg = 0;
  private currentYawDeg = 0;
  private zoomScale = 1.0;
  private targetZoomScale = 1.0;
  private cameraPreset: CameraPreset = 'overview';
  private focusTargetX = 0;
  private focusTargetY = 1.4;
  private currentLookX = -0.8;
  private currentLookY = 1.4;
  private currentCamZ = 14.2;
  private bloomEnabled = true;

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  // Latest state snapshot for continuous 60fps animation
  private latestTruth: TruthState | null = null;
  private latestPerceived: PerceivedState | null = null;
  private latestViewMode: CinematicViewMode = 'commander';
  private latestSelectedRoomId = 'living_room';

  // Animation & Perf telemetry
  private rafId = 0;
  private startTs = performance.now();
  private lastFrameTs = performance.now();
  private lastFpsSampleTs = performance.now();
  private frameCounter = 0;
  private perfStats: RendererPerfStats = { fps: 60, drawCalls: 0, triangles: 0, isWebGL2: true };
  private onPerfUpdate?: (stats: RendererPerfStats) => void;
  private disposed = false;

  constructor(
    container: HTMLElement,
    level: LevelConfig,
    onPerfUpdate?: (stats: RendererPerfStats) => void
  ) {
    this.container = container;
    this.level = level;
    this.onPerfUpdate = onPerfUpdate;
    this.totalSectionW = Math.max(
      1,
      ...level.rooms.map((r) => r.sectionX + r.sectionWidth)
    );
    const maxFloorIdx = Math.max(0, ...level.rooms.map((r) => r.floorIndex ?? 0));
    this.floorCount = Math.max(level.building.floors ?? 1, maxFloorIdx + 1);
    this.ceilingH = level.building.ceilingHeightM;
    this.floorVisualH = this.floorCount > 1 ? 1.72 : this.ceilingH;
    this.totalBuildingH = this.floorCount * this.floorVisualH;

    // Position Hero Fire Truck right outside the left street entrance
    this.truckX = -this.totalSectionW * 0.5 - 2.65;

    // Frame BOTH the Hero Fire Truck + Firefighters on the left AND the entire building cleanly left of the right HUD drawer!
    this.overviewLookX = 0.65;
    this.overviewLookY = this.floorCount > 1 ? this.totalBuildingH * 0.47 : this.totalBuildingH * 0.46;
    this.currentLookX = this.overviewLookX;
    this.currentLookY = this.overviewLookY;
    this.focusTargetY = this.overviewLookY;
    this.overviewCamZ =
      this.floorCount > 1
        ? Math.max(26.5, this.totalBuildingH * 2.55)
        : Math.max(21.5, this.totalSectionW * 1.68);
    this.currentCamZ = this.overviewCamZ;

    const width = Math.max(320, container.clientWidth || window.innerWidth || 1280);
    const height = Math.max(260, container.clientHeight || window.innerHeight || 720);

    // WebGLRenderer with GTX 1650 4GB friendly pixelRatio cap (<=1.5)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.perfStats.isWebGL2 = this.renderer.capabilities.isWebGL2;

    container.innerHTML = '';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    container.appendChild(this.renderer.domElement);

    // Narrow cinematic telephoto perspective camera (FOV 29° — pure REPLACED depth compression!)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050d17');
    this.scene.fog = new THREE.FogExp2('#071320', 0.017);

    this.camera = new THREE.PerspectiveCamera(29, width / height, 0.5, 95);
    this.camera.position.set(this.overviewLookX, this.overviewLookY + 0.25, this.currentCamZ);

    // 4 Z-Axis Parallax Layers
    this.farLayer.position.z = -5.6;
    this.shellLayer.position.z = -1.2;
    this.gameplayLayer.position.z = 0.0;
    this.foregroundLayer.position.z = 1.9;
    this.scene.add(this.farLayer, this.shellLayer, this.gameplayLayer, this.foregroundLayer);

    // Generate Crisp Pixel-Art Textures + Sobel Pixel Normal Maps
    this.wallResidentialTex = createMasonryWallTextures('residential');
    this.wallTileTex = createMasonryWallTextures('tile');
    this.wallStairTex = createMasonryWallTextures('stairwell');
    this.facadeAptTex = createExteriorFacadeTextures(false);
    this.facadeStairTex = createExteriorFacadeTextures(true);
    this.fireTruckTex = createFireTruckTextures();
    this.crewSheet = createFirefighterSpriteSheet();
    this.victimSheet = createVictimSpriteSheet();
    this.entryDoorLockedTex = createRoomPropSprite('door_locked');
    this.entryDoorOpenTex = createRoomPropSprite('door_open');

    // Build Complete REPLACED-Style 2.5D Nocturnal Street & Fire Scene
    this.setupLighting();
    this.buildFarCityLayer();
    this.buildStreetContextAndLamps();
    this.buildBuildingAndRooms();
    this.buildHeroFireTruckAndHose();
    this.buildWetAsphaltStreet();
    this.buildEmberSystem();
    this.buildRainSystem();
    this.buildForegroundLayer();

    // Post-processing Composer: RenderPass -> Half-Res Selective Bloom -> REPLACED Split-Tone / FLIR Pass
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
      0.38,
      0.45,
      0.82
    );
    this.postPass = new ShaderPass(CINEMATIC_POST_SHADER);
    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.postPass);

    this.animate();
  }

  private setupLighting(): void {
    // Deep nocturnal cyan-indigo ambient hemisphere fill
    const hemi = new THREE.HemisphereLight('#5cb3e6', '#111d2c', 1.25);
    this.scene.add(hemi);

    // Cool moonlight rim directional light from upper-left sky
    const moon = new THREE.DirectionalLight('#7ccaf8', 1.45);
    moon.position.set(-10, 14, 10);
    this.scene.add(moon);

    // Subtle cool-slate front fill so pixel masonry & furniture normal maps stay readable
    const fill = new THREE.DirectionalLight('#3b739c', 0.52);
    fill.position.set(8, 5, 11);
    this.scene.add(fill);

    // Alternating Red/Blue Fire Truck Siren PointLight illuminating street, rain & left facade!
    this.sirenPointLight = new THREE.PointLight('#ff2a22', 5.2, 13.5, 1.5);
    this.sirenPointLight.position.set(this.truckX + 0.9, 2.35, 1.45);
    this.gameplayLayer.add(this.sirenPointLight);
  }

  /** Layer 1 (Z = -5.6, Parallax 0.3): Nocturnal pixel city skyline with distant neon & mist */
  private buildFarCityLayer(): void {
    // Deep teal-indigo urban night sky
    const skyGeo = new THREE.PlaneGeometry(72, 34);
    const skyMat = new THREE.MeshBasicMaterial({ color: '#071525' });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.position.set(0, 7.5, -4.5);
    this.farLayer.add(sky);

    // Low misty horizon city glow band
    const hazeMat = new THREE.MeshBasicMaterial({
      color: '#122c44',
      transparent: true,
      opacity: 0.48,
    });
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(72, 8.5), hazeMat);
    haze.position.set(0, 2.5, -3.9);
    this.farLayer.add(haze);

    const blockSpecs = [
      { x: -24.0, w: 4.4, h: 11.5, neon: '#1ca6d6' },
      { x: -18.5, w: 4.8, h: 14.2, neon: null },
      { x: -13.2, w: 3.9, h: 9.8, neon: '#e04f30' },
      { x: -8.6, w: 4.4, h: 15.8, neon: null },
      { x: -3.5, w: 4.2, h: 11.2, neon: '#d98a2b' },
      { x: 1.8, w: 5.0, h: 16.5, neon: '#22b8cf' },
      { x: 7.4, w: 4.1, h: 12.6, neon: null },
      { x: 12.6, w: 4.6, h: 14.8, neon: '#e04f30' },
      { x: 18.2, w: 4.2, h: 10.5, neon: null },
      { x: 23.5, w: 4.8, h: 13.0, neon: '#22b8cf' },
    ];
    const buildingMat = new THREE.MeshBasicMaterial({ color: '#0c1b2c' });
    const coolWinMat = new THREE.MeshBasicMaterial({ color: '#3988ad' });
    const warmWinMat = new THREE.MeshBasicMaterial({ color: '#cc8229' });
    const winGeo = new THREE.PlaneGeometry(0.22, 0.30);

    for (const b of blockSpecs) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), buildingMat);
      mesh.position.set(b.x, b.h * 0.5 - 1.4, -1.6);
      this.farLayer.add(mesh);

      // Rooftop antenna & glowing red aircraft warning dot
      const ant = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 1.4), buildingMat);
      ant.position.set(b.x + b.w * 0.25, b.h - 0.8, -1.5);
      this.farLayer.add(ant);

      if (b.neon) {
        // Glowing retro neon signage bar (HDR color triggers subtle UnrealBloom!)
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(b.w * 0.55, 0.36),
          new THREE.MeshBasicMaterial({ color: b.neon })
        );
        sign.position.set(b.x, b.h * 0.68, -1.45);
        this.farLayer.add(sign);
      }

      for (let wy = 1.2; wy < b.h - 1.2; wy += 1.25) {
        for (let wx = -b.w * 0.34; wx <= b.w * 0.34; wx += 0.85) {
          const hash = Math.sin(b.x * 13.7 + wx * 7.1 + wy * 5.3);
          if (hash > 0.46) {
            const win = new THREE.Mesh(winGeo, hash > 0.78 ? warmWinMat : coolWinMat);
            win.position.set(b.x + wx, wy - 1.2, -1.48);
            this.farLayer.add(win);
          }
        }
      }
    }
  }

  /** Midground neighboring dark residential buildings, streetlamps with Tyndall cones & power lines */
  private buildStreetContextAndLamps(): void {
    const halfTotalW = this.totalSectionW * 0.5;
    const neighborMat = new THREE.MeshStandardMaterial({
      map: this.facadeAptTex.map,
      normalMap: this.facadeAptTex.normalMap,
      color: '#4b6178',
      roughness: 0.88,
      metalness: 0.08,
    });

    // Left & Right neighboring dark apartment wings so the building stands in a real neighborhood block!
    const leftWingH = Math.max(this.totalBuildingH + 1.8, 5.2);
    const leftWing = new THREE.Mesh(new THREE.BoxGeometry(6.8, leftWingH, 2.2), neighborMat);
    leftWing.position.set(-halfTotalW - 8.6, leftWingH * 0.5, -0.9);
    const rightWingH = Math.max(this.totalBuildingH + 0.9, 4.6);
    const rightWing = new THREE.Mesh(new THREE.BoxGeometry(6.8, rightWingH, 2.2), neighborMat);
    rightWing.position.set(halfTotalW + 3.85, rightWingH * 0.5, -0.8);
    this.shellLayer.add(leftWing, rightWing);

    // Tall Sodium Streetlamps flanking the street with Volumetric God-Ray Cones!
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1b2633', roughness: 0.6, metalness: 0.5 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd080' });
    const lampPositions = [-halfTotalW - 5.2, halfTotalW + 1.55];

    for (const lx of lampPositions) {
      const lampH = Math.min(6.4, Math.max(4.4, this.totalBuildingH + 1.2));
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.10, lampH, 0.10), poleMat);
      pole.position.set(lx, lampH * 0.5, 0.35);
      const armDir = lx < 0 ? 1 : -1;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.08), poleMat);
      arm.position.set(lx + armDir * 0.45, lampH - 0.1, 0.35);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.14), bulbMat);
      bulb.position.set(lx + armDir * 0.85, lampH - 0.18, 0.35);

      const coneMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color('#ffaa44') },
          uIntensity: { value: 0.28 },
          uTime: { value: 0 },
        },
        vertexShader: VOLUMETRIC_BEAM_VERT,
        fragmentShader: VOLUMETRIC_BEAM_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(new THREE.PlaneGeometry(3.4, lampH - 0.2), coneMat);
      cone.position.set(lx + armDir * 0.85, (lampH - 0.2) * 0.5, 0.45);
      this.gameplayLayer.add(pole, arm, bulb, cone);
    }

    // Overhead sagging nocturnal power lines stretching across the street
    const wireMat = new THREE.LineBasicMaterial({ color: '#152230', transparent: true, opacity: 0.72 });
    const wireH = Math.min(6.0, this.totalBuildingH + 1.15);
    for (let w = 0; w < 2; w++) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-halfTotalW - 10, wireH - w * 0.35, 0.9),
        new THREE.Vector3(0, wireH - 0.85 - w * 0.35, 0.9),
        new THREE.Vector3(halfTotalW + 10, wireH - w * 0.35, 0.9)
      );
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(24)), wireMat);
      this.gameplayLayer.add(line);
    }
  }

  /** Layers 2 & 3: Pixel-Art Building Structure, Rooms, Furniture, Cutaway Facades, Plumes & Lights */
  private buildBuildingAndRooms(): void {
    const halfTotalW = this.totalSectionW * 0.5;
    const wallDepth = 1.95;

    // Concrete Sidewalk Apron beneath building
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: '#202d3b',
      roughness: 0.55,
      metalness: 0.22,
    });
    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(this.totalSectionW + 20, 0.24, 3.6), sidewalkMat);
    sidewalk.position.set(0, -0.12, -0.5);
    this.gameplayLayer.add(sidewalk);

    // Solid Dark Brick Building Shell Backdrop (ensures multi-story towers like Level 4 are solid, never Swiss-cheese!)
    const shellBackdropMat = new THREE.MeshStandardMaterial({
      map: this.facadeAptTex.map,
      normalMap: this.facadeAptTex.normalMap,
      color: '#34465a',
      roughness: 0.88,
      metalness: 0.08,
    });
    const shellBackdrop = new THREE.Mesh(
      new THREE.BoxGeometry(this.totalSectionW + 0.16, this.totalBuildingH + 0.05, 0.35),
      shellBackdropMat
    );
    shellBackdrop.position.set(0, this.totalBuildingH * 0.5, -0.22);
    this.shellLayer.add(shellBackdrop);

    // Roof Concrete Slab + Parapet Wall + Rooftop Water Tank / Pipes silhouette
    const roofMat = new THREE.MeshStandardMaterial({
      color: '#253445',
      roughness: 0.82,
      metalness: 0.12,
    });
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(this.totalSectionW + 0.55, 0.30, wallDepth + 0.35),
      roofMat
    );
    roof.position.set(0, this.totalBuildingH + 0.15, -0.25);
    this.gameplayLayer.add(roof);

    // Rooftop details (chimney vent, satellite dish / water tank silhouette)
    const parapetL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, wallDepth + 0.2), roofMat);
    parapetL.position.set(-halfTotalW - 0.16, this.totalBuildingH + 0.45, -0.25);
    const parapetR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, wallDepth + 0.2), roofMat);
    parapetR.position.set(halfTotalW + 0.16, this.totalBuildingH + 0.45, -0.25);
    const roofTank = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 0.9), roofMat);
    roofTank.position.set(halfTotalW - 1.4, this.totalBuildingH + 0.72, -0.4);
    this.gameplayLayer.add(parapetL, parapetR, roofTank);

    // Floor slabs & 1.5m standing danger height dashed reference lines per story
    const dangerMat = new THREE.LineDashedMaterial({
      color: '#38bdf8',
      dashSize: 0.24,
      gapSize: 0.18,
      transparent: true,
      opacity: 0.42,
    });
    for (let f = 0; f < this.floorCount; f++) {
      const fy = f * this.floorVisualH;
      if (f > 0) {
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(this.totalSectionW + 0.25, 0.12, wallDepth + 0.15),
          roofMat
        );
        slab.position.set(0, fy, -0.25);
        this.gameplayLayer.add(slab);
      }
      const dangerY = fy + (SMOKE_DANGER_HEIGHT_M / this.ceilingH) * this.floorVisualH;
      const dangerPts = [
        new THREE.Vector3(-halfTotalW - 0.12, dangerY, 0.48),
        new THREE.Vector3(halfTotalW + 0.12, dangerY, 0.48),
      ];
      const dangerGeo = new THREE.BufferGeometry().setFromPoints(dangerPts);
      const dangerLine = new THREE.Line(dangerGeo, dangerMat);
      dangerLine.computeLineDistances();
      this.gameplayLayer.add(dangerLine);
    }

    const dividerMat = new THREE.MeshStandardMaterial({
      color: '#2e3f52',
      roughness: 0.8,
      metalness: 0.12,
    });

    // Cap dynamic room fire PointLights <= 4 to preserve GTX 1650 >= 60fps
    const lightEligibleIds = new Set(
      this.level.rooms
        .filter(
          (r) =>
            Boolean(r.fireSource) ||
            r.id === 'living_room' ||
            r.id === 'stair_2' ||
            r.id === 'stair_6' ||
            r.id === 'apt_301' ||
            r.id === 'master_bedroom'
        )
        .slice(0, 4)
        .map((r) => r.id)
    );

    this.level.rooms.forEach((rCfg, idx) => {
      const fIdx = rCfg.floorIndex ?? 0;
      const rw = rCfg.sectionWidth;
      const rh = this.floorVisualH;
      const fy = fIdx * this.floorVisualH;
      const cx = -halfTotalW + rCfg.sectionX + rw * 0.5;
      const cy = fy + rh * 0.5;
      this.roomBoundsById[rCfg.id] = { centerX: cx, centerY: cy, floorY: fy, width: rw, height: rh };

      // Room-type-specific Pixel Back Wall with Sobel Normal Map!
      const wallTex = rCfg.isStairwell
        ? this.wallStairTex
        : rCfg.id === 'kitchen' || rCfg.id === 'bathroom'
          ? this.wallTileTex
          : this.wallResidentialTex;

      const backWallMat = new THREE.MeshStandardMaterial({
        map: wallTex.map,
        normalMap: wallTex.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        color: rCfg.isStairwell ? '#88a2b8' : '#b2c4d6',
        roughness: 0.84,
        metalness: 0.06,
      });
      const backWall = new THREE.Mesh(new THREE.PlaneGeometry(rw - 0.04, rh), backWallMat);
      backWall.position.set(cx, cy, 0.0);
      this.shellLayer.add(backWall);

      // Rich Pixel-Art Interior Props / Stairwell Flights
      this.addRoomPixelFurniture(rCfg.id, cx, fy, rw, rh, Boolean(rCfg.isStairwell));

      // Structural 3D divider walls between rooms (authentic 2.5D depth on ±8° yaw!)
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, rh, wallDepth), dividerMat);
      leftWall.position.set(cx - rw * 0.5, cy, -0.25);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, rh, wallDepth), dividerMat);
      rightWall.position.set(cx + rw * 0.5, cy, -0.25);
      this.gameplayLayer.add(leftWall, rightWall);

      // Click raycast hit plane
      const hitMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(rw - 0.04, rh),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.set(cx, cy, 0.62);
      hitMesh.userData = { roomId: rCfg.id };
      this.gameplayLayer.add(hitMesh);

      // Sleek Cyan Selection Wireframe
      const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(rw - 0.06, rh - 0.04, 0.08));
      const frameMat = new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.92 });
      const selectionFrame = new THREE.LineSegments(frameGeo, frameMat);
      selectionFrame.position.set(cx, cy, 0.64);
      selectionFrame.visible = false;
      this.gameplayLayer.add(selectionFrame);

      // Volumetric-feel Pixel-Blended GLSL Smoke Layer Plane
      const smokeMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSmokeHeightRatio: { value: 0.8 },
          uSmokeTempC: { value: 25 },
          uFireGlow: { value: 0 },
          uDangerHeightRatio: { value: SMOKE_DANGER_HEIGHT_M / this.ceilingH },
          uThermalMode: { value: 0 },
          uSeed: { value: idx * 3.71 + 1.1 },
        },
        vertexShader: SMOKE_VOLUME_VERT,
        fragmentShader: SMOKE_VOLUME_FRAG,
        transparent: true,
        depthWrite: false,
      });
      const smokeMesh = new THREE.Mesh(new THREE.PlaneGeometry(rw - 0.12, rh - 0.04), smokeMat);
      smokeMesh.position.set(cx, cy, 0.28);
      this.gameplayLayer.add(smokeMesh);

      // Pixel-Quantized HDR Flame Plane (mapped directly to HRR!)
      const flameMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0 },
          uSeed: { value: idx * 5.3 + 2.7 },
        },
        vertexShader: FLAME_SHADER_VERT,
        fragmentShader: FLAME_SHADER_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flameMesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(rw * 0.82, 2.5), rh * 0.88), flameMat);
      flameMesh.position.set(cx, fy + rh * 0.44, 0.14);
      flameMesh.visible = false;
      this.gameplayLayer.add(flameMesh);

      // Reflective Standing Water Floor Layer
      const waterMat = new THREE.MeshStandardMaterial({
        color: '#22b8cf',
        emissive: '#0c4a6e',
        emissiveIntensity: 0.5,
        roughness: 0.12,
        metalness: 0.5,
        transparent: true,
        opacity: 0.72,
      });
      const waterMesh = new THREE.Mesh(new THREE.BoxGeometry(rw - 0.14, 0.06, 1.5), waterMat);
      waterMesh.position.set(cx, fy + 0.03, -0.15);
      waterMesh.visible = false;
      this.gameplayLayer.add(waterMesh);

      // Active Water Nozzle Spray Cone / Direct Jet Visual
      const sprayMat = new THREE.MeshBasicMaterial({
        color: '#7dd3fc',
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprayMesh = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, Math.max(0.95, rw * 0.56), 10, 1, true),
        sprayMat
      );
      sprayMesh.position.set(cx, cy, 0.24);
      sprayMesh.rotation.z = -Math.PI * 0.36;
      sprayMesh.visible = false;
      this.gameplayLayer.add(sprayMesh);

      // Structural Collapse Warning Ceiling Hazard Bar (Level 4+ StructureField)
      const structWarnMat = new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.85,
      });
      const structWarnBar = new THREE.Mesh(new THREE.PlaneGeometry(rw - 0.16, 0.12), structWarnMat);
      structWarnBar.position.set(cx, fy + rh - 0.08, 0.49);
      structWarnBar.visible = false;
      this.gameplayLayer.add(structWarnBar);

      // REPLACED Cutaway Exterior Pixel Brick Facade (replaces ugly blueprint shutter!)
      const facadePack = rCfg.isStairwell ? this.facadeStairTex : this.facadeAptTex;
      const distFromTruck = Math.max(0, cx - this.truckX);
      const sirenWeight = Math.max(0.12, Math.min(1.0, 1.0 - distFromTruck / (this.totalSectionW + 4.5)));

      const facadeMat = new THREE.ShaderMaterial({
        uniforms: {
          uAlbedoMap: { value: facadePack.map },
          uWindowMask: { value: facadePack.windowMask },
          uTime: { value: 0 },
          uCutaway: { value: 0 },
          uWindowFire: { value: rCfg.exteriorVisible ? 0.85 : 0.0 },
          uSirenPhase: { value: 0 },
          uSirenWeight: { value: sirenWeight },
          uSelected: { value: 0 },
          uSeed: { value: idx * 4.13 + 0.7 },
        },
        vertexShader: EXTERIOR_FACADE_VERT,
        fragmentShader: EXTERIOR_FACADE_FRAG,
        transparent: true,
        depthWrite: false,
      });
      const facadeMesh = new THREE.Mesh(new THREE.PlaneGeometry(rw - 0.04, rh - 0.01), facadeMat);
      facadeMesh.position.set(cx, cy, 0.56);
      this.gameplayLayer.add(facadeMesh);

      // Exterior Billowing Window Smoke Plume (pours out of exterior-visible / fire rooms into the night sky!)
      let windowPlumeMat: THREE.ShaderMaterial | null = null;
      let windowPlumeMesh: THREE.Mesh | null = null;
      if (rCfg.exteriorVisible || Boolean(rCfg.fireSource)) {
        windowPlumeMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uStrength: { value: rCfg.exteriorVisible ? 0.85 : 0.0 },
            uFireTint: { value: Boolean(rCfg.fireSource) ? 0.8 : 0.2 },
            uSirenPhase: { value: 0 },
            uSeed: { value: idx * 7.3 + 1.4 },
          },
          vertexShader: WINDOW_PLUME_VERT,
          fragmentShader: WINDOW_PLUME_FRAG,
          transparent: true,
          depthWrite: false,
        });
        windowPlumeMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.max(2.2, rw * 0.95), Math.max(3.2, rh * 1.45)),
          windowPlumeMat
        );
        windowPlumeMesh.position.set(cx + 0.35, fy + rh * 0.55 + Math.max(1.3, rh * 0.65), 0.72);
        this.gameplayLayer.add(windowPlumeMesh);
      }

      // Subtle False Report Badge
      let falseReportBadge: THREE.Sprite | null = null;
      if (this.level.dispatch.falseReportRoomId === rCfg.id) {
        const badgeTex = createTextBadgeTexture(
          '? 报警称此处起火',
          '外墙无明火 · 待核实',
          'rgba(40, 22, 6, 0.82)',
          '#f59e0b',
          '#fde68a'
        );
        falseReportBadge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex, transparent: true }));
        falseReportBadge.scale.set(1.55, 0.44, 1);
        falseReportBadge.position.set(cx, fy + rh * 0.25, 0.68);
        falseReportBadge.visible = false;
        this.gameplayLayer.add(falseReportBadge);
      }

      // Subtle Exterior Smoke Cue Badge
      let exteriorCueBadge: THREE.Sprite | null = null;
      if (rCfg.exteriorVisible) {
        const cueTex = createTextBadgeTexture(
          '外窗浓烟翻涌',
          '点击目标 / 破门内攻',
          'rgba(10, 18, 28, 0.76)',
          '#38bdf8',
          '#e2e8f0'
        );
        exteriorCueBadge = new THREE.Sprite(new THREE.SpriteMaterial({ map: cueTex, transparent: true }));
        exteriorCueBadge.scale.set(1.55, 0.42, 1);
        exteriorCueBadge.position.set(cx, fy + rh * 0.22, 0.68);
        exteriorCueBadge.visible = false;
        this.gameplayLayer.add(exteriorCueBadge);
      }

      // 3-7 Hz Flickering Warm Fire PointLight (illuminates both interior & exterior brick!)
      let fireLight: THREE.PointLight | null = null;
      if (lightEligibleIds.has(rCfg.id)) {
        fireLight = new THREE.PointLight('#ff6a1f', 0, 8.8, 1.5);
        fireLight.position.set(cx, fy + rh * 0.45, 0.75);
        this.gameplayLayer.add(fireLight);
      }

      this.roomRigs.push({
        roomId: rCfg.id,
        floorIndex: fIdx,
        isStairwell: Boolean(rCfg.isStairwell),
        exteriorVisible: Boolean(rCfg.exteriorVisible),
        centerX: cx,
        centerY: cy,
        floorY: fy,
        width: rw,
        height: rh,
        hitMesh,
        selectionFrame,
        backWallMat,
        smokeMat,
        smokeMesh,
        flameMat,
        flameMesh,
        waterMesh,
        waterMat,
        sprayMesh,
        sprayMat,
        facadeMat,
        facadeMesh,
        cutawayCurrent: 0,
        windowPlumeMat,
        windowPlumeMesh,
        structWarnBar,
        structWarnMat,
        falseReportBadge,
        exteriorCueBadge,
        fireLight,
      });
    });
  }

  private addPixelPropPlane(
    kind: 'sofa' | 'bed' | 'wardrobe' | 'kitchen_unit' | 'door_locked' | 'door_open' | 'vanity' | 'hydrant_box',
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    targetGroup: THREE.Group = this.shellLayer
  ): THREE.Mesh {
    const tex = createRoomPropSprite(kind);
    this.propTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      normalMap: tex.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      transparent: true,
      alphaTest: 0.45,
      roughness: 0.78,
      metalness: 0.08,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    targetGroup.add(mesh);
    return mesh;
  }

  private addRoomPixelFurniture(
    roomId: string,
    cx: number,
    fy: number,
    rw: number,
    rh: number,
    isStairwell: boolean
  ): void {
    const sy = rh / 2.8;
    if (isStairwell) {
      const stairMat = new THREE.MeshStandardMaterial({ color: '#394b5e', roughness: 0.8, metalness: 0.12 });
      const railMat = new THREE.MeshStandardMaterial({ color: '#70879e', roughness: 0.5, metalness: 0.45 });
      const flight = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.84, 0.11, 0.5), stairMat);
      flight.position.set(cx, fy + rh * 0.5, 0.18);
      flight.rotation.z = 0.52;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.82, 0.04, 0.04), railMat);
      rail.position.set(cx, fy + rh * 0.72, 0.36);
      rail.rotation.z = 0.52;
      const landing = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.88, 0.08, 0.5), stairMat);
      landing.position.set(cx, fy + rh * 0.92, 0.18);
      this.shellLayer.add(flight, rail, landing);
      this.addPixelPropPlane('hydrant_box', cx - rw * 0.28, fy + rh * 0.48, 0.1, 0.42, 0.58 * sy);
      return;
    }

    if (roomId === 'living_room' || roomId === 'apt_201') {
      this.addPixelPropPlane('sofa', cx - 0.1, fy + 0.52 * sy, 0.28, Math.min(2.1, rw * 0.62), 1.05 * sy);
    } else if (roomId === 'master_bedroom' || roomId === 'apt_601' || roomId === 'apt_301') {
      this.addPixelPropPlane('bed', cx - 0.05, fy + 0.52 * sy, 0.28, Math.min(2.0, rw * 0.76), 1.02 * sy);
    } else if (roomId === 'second_bedroom' || roomId === 'apt_602' || roomId === 'apt_402') {
      this.addPixelPropPlane('wardrobe', cx + rw * 0.22, fy + 0.98 * sy, 0.26, 0.98, 1.92 * sy);
      this.addPixelPropPlane('bed', cx - rw * 0.22, fy + 0.46 * sy, 0.28, Math.min(1.45, rw * 0.55), 0.88 * sy);
    } else if (roomId === 'kitchen') {
      this.addPixelPropPlane('kitchen_unit', cx, fy + 0.92 * sy, 0.26, Math.min(1.65, rw * 0.88), 1.82 * sy);
    } else if (roomId === 'entry_hall' || roomId === 'entry_lobby') {
      const mat = new THREE.MeshStandardMaterial({
        map: this.entryDoorLockedTex.map,
        normalMap: this.entryDoorLockedTex.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        transparent: true,
        alphaTest: 0.45,
        roughness: 0.7,
        metalness: 0.25,
      });
      const doorW = 0.86;
      const doorH = 1.98 * sy;
      this.entryDoorMesh = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), mat);
      this.entryDoorMesh.position.set(cx - rw * 0.36, fy + doorH * 0.5, 0.58);
      this.gameplayLayer.add(this.entryDoorMesh);
    } else if (roomId === 'bathroom') {
      this.addPixelPropPlane('vanity', cx, fy + 0.68 * sy, 0.26, 0.95, 1.22 * sy);
    }
  }

  /** Hero Parked Pixel Fire Truck + Volumetric Red/Blue Siren Cones + Headlight Cone + Pressurized Fire Hose */
  private buildHeroFireTruckAndHose(): void {
    const truckW = 4.65;
    const truckH = 2.1;
    const truckMat = new THREE.MeshStandardMaterial({
      map: this.fireTruckTex.map,
      normalMap: this.fireTruckTex.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: this.fireTruckTex.emissiveMap,
      emissiveIntensity: 1.55,
      transparent: true,
      alphaTest: 0.45,
      roughness: 0.58,
      metalness: 0.24,
    });
    const truckMesh = new THREE.Mesh(new THREE.PlaneGeometry(truckW, truckH), truckMat);
    truckMesh.position.set(this.truckX, truckH * 0.5 - 0.04, 0.72);
    this.gameplayLayer.add(truckMesh);

    // Warm Headlight Volumetric Beam pointing toward building entrance!
    const headlightMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#ffd584') },
        uIntensity: { value: 0.36 },
        uTime: { value: 0 },
      },
      vertexShader: VOLUMETRIC_BEAM_VERT,
      fragmentShader: VOLUMETRIC_BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const headlightBeam = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 4.4), headlightMat);
    headlightBeam.rotation.z = Math.PI * 0.48;
    headlightBeam.position.set(this.truckX + 4.15, 0.68, 0.78);
    this.gameplayLayer.add(headlightBeam);

    // Upward Command Searchlight Beam angled onto the smoking building facade!
    const searchlightMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#bfe8ff') },
        uIntensity: { value: 0.20 },
        uTime: { value: 0 },
      },
      vertexShader: VOLUMETRIC_BEAM_VERT,
      fragmentShader: VOLUMETRIC_BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const searchlightBeam = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 8.2), searchlightMat);
    searchlightBeam.rotation.z = Math.PI * 0.72;
    searchlightBeam.position.set(this.truckX + 4.0, 3.65, 0.85);
    this.gameplayLayer.add(searchlightBeam);

    // Dual Rotating Alternating Red & Blue Roof Siren Volumetric Cones!
    this.sirenRedBeamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#ff2418') },
        uIntensity: { value: 0.45 },
        uTime: { value: 0 },
      },
      vertexShader: VOLUMETRIC_BEAM_VERT,
      fragmentShader: VOLUMETRIC_BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.sirenRedBeamMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.8), this.sirenRedBeamMat);
    this.sirenRedBeamMesh.position.set(this.truckX + 1.1, 1.85, 0.82);
    this.gameplayLayer.add(this.sirenRedBeamMesh);

    this.sirenBlueBeamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#1da4ff') },
        uIntensity: { value: 0.45 },
        uTime: { value: 0 },
      },
      vertexShader: VOLUMETRIC_BEAM_VERT,
      fragmentShader: VOLUMETRIC_BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.sirenBlueBeamMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.8), this.sirenBlueBeamMat);
    this.sirenBlueBeamMesh.position.set(this.truckX + 1.35, 1.85, 0.84);
    this.gameplayLayer.add(this.sirenBlueBeamMesh);

    // Dynamic Yellow-Canvas Pressurized Fire Hose connecting Truck Pump -> Building Entrance -> Interior!
    // Pre-allocate 25 points (matching CatmullRomCurve3.getPoints(24)) so Three.js never warns about buffer resize!
    this.hoseGeo = new THREE.BufferGeometry();
    const initCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(this.truckX + 0.55, 0.72, 0.8),
      new THREE.Vector3(this.truckX + 1.4, 0.08, 0.82),
      new THREE.Vector3(-this.totalSectionW * 0.5 + 0.1, 0.08, 0.82),
    ]);
    this.hoseGeo.setFromPoints(initCurve.getPoints(24));
    const hoseMat = new THREE.LineBasicMaterial({ color: '#eab308', linewidth: 2 });
    this.hoseLine = new THREE.Line(this.hoseGeo, hoseMat);
    this.gameplayLayer.add(this.hoseLine);
  }

  /** REPLACED Signature Wet Asphalt Road reflecting Fire Orange, Red/Blue Sirens & Streetlamps */
  private buildWetAsphaltStreet(): void {
    const roadW = this.totalSectionW + 32;
    this.wetRoadMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFireX: { value: 0.52 },
        uFireStrength: { value: 0.85 },
        uSirenX: { value: 0.25 },
        uSirenPhase: { value: 0 },
      },
      vertexShader: WET_ROAD_VERT,
      fragmentShader: WET_ROAD_FRAG,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(roadW, 5.6), this.wetRoadMat);
    road.rotation.x = -Math.PI * 0.44;
    road.position.set(-0.8, -0.58, 2.75);
    this.gameplayLayer.add(road);
  }

  /** Single InstancedMesh Ember System (1 draw call, <=180 instances) */
  private buildEmberSystem(): void {
    const geo = new THREE.PlaneGeometry(0.06, 0.06);
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffae38',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberInstanced = new THREE.InstancedMesh(geo, mat, MAX_EMBERS);
    this.emberInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < MAX_EMBERS; i++) {
      this.embers.push({
        roomIdx: 0,
        x: 0,
        y: -10,
        z: 0.2,
        vy: 0.8 + Math.random() * 1.4,
        vx: (Math.random() - 0.3) * 0.55,
        life: Math.random(),
        maxLife: 1.0 + Math.random() * 1.4,
        scale: 0.65 + Math.random() * 0.95,
      });
      this.particleDummy.position.set(0, -10, 0);
      this.particleDummy.scale.setScalar(0.001);
      this.particleDummy.updateMatrix();
      this.emberInstanced.setMatrixAt(i, this.particleDummy.matrix);
    }
    this.gameplayLayer.add(this.emberInstanced);
  }

  /** Single InstancedMesh Slanted Driving Rain System (1 draw call, 320 raindrops!) */
  private buildRainSystem(): void {
    const geo = new THREE.PlaneGeometry(0.016, 0.34);
    const mat = new THREE.MeshBasicMaterial({
      color: '#9ad3f5',
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rainInstanced = new THREE.InstancedMesh(geo, mat, MAX_RAIN);
    this.rainInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const spanX = this.totalSectionW + 18;
    const maxY = this.totalBuildingH + 6;
    for (let i = 0; i < MAX_RAIN; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * spanX,
        y: Math.random() * maxY,
        z: -0.4 + Math.random() * 2.8,
        speed: 9.5 + Math.random() * 5.5,
        len: 0.75 + Math.random() * 0.65,
      });
    }
    this.gameplayLayer.add(this.rainInstanced);
  }

  /** Layer 4 (Z = +1.9, Parallax 1.4): Dark Silhouette Foreground Framing + Traffic Cones + <=28% Drifting Smoke */
  private buildForegroundLayer(): void {
    const halfTotalW = this.totalSectionW * 0.5;
    const silMat = new THREE.MeshBasicMaterial({ color: '#04070c' });

    // Dark foreground utility pole & crossbar silhouette on extreme right edge (REPLACED cinematic framing!)
    const poleX = halfTotalW + 2.6;
    const pole = new THREE.Mesh(new THREE.PlaneGeometry(0.28, this.totalBuildingH + 5.5), silMat);
    pole.position.set(poleX, this.totalBuildingH * 0.5 + 0.8, 0.1);
    const crossBar = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.12), silMat);
    crossBar.position.set(poleX - 0.25, Math.min(5.2, this.totalBuildingH + 0.9), 0.1);
    this.foregroundLayer.add(pole, crossBar);

    // Subtle reflective roadside traffic cones on the wet street edge
    const coneMat = new THREE.MeshBasicMaterial({ color: '#ea580c' });
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    for (const cx of [-halfTotalW - 0.75, -halfTotalW + 1.4, halfTotalW - 0.9]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 4), coneMat);
      cone.position.set(cx, 0.15, -0.35);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.18), stripeMat);
      band.position.set(cx, 0.22, -0.35);
      this.foregroundLayer.add(cone, band);
    }

    // Drifting foreground smoke plane (GLSL strictly capped <= 0.28 alpha!)
    this.fgSmokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uStrength: { value: 0 },
        uHotTint: { value: 0 },
      },
      vertexShader: FOREGROUND_SMOKE_VERT,
      fragmentShader: FOREGROUND_SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
    });
    const fgSmoke = new THREE.Mesh(
      new THREE.PlaneGeometry(this.totalSectionW + 6.0, this.totalBuildingH * 0.75 + 2.0),
      this.fgSmokeMat
    );
    fgSmoke.position.set(0, this.totalBuildingH * 0.65, 0.2);
    this.foregroundLayer.add(fgSmoke);
  }

  /** Push new simulation state into renderer */
  syncState(
    truth: TruthState,
    perceived: PerceivedState,
    viewMode: CinematicViewMode,
    selectedRoomId: string
  ): void {
    this.latestTruth = truth;
    this.latestPerceived = perceived;
    this.latestViewMode = viewMode;
    this.latestSelectedRoomId = selectedRoomId;

    const bounds = this.roomBoundsById[selectedRoomId];
    if (bounds) {
      this.focusTargetX = bounds.centerX;
      this.focusTargetY = bounds.centerY;
    }

    // Update entry door sprite if breached open
    if (this.entryDoorMesh) {
      const primaryDoor = Object.values(truth.openings).find(
        (op) => op.fromRoomId === 'exterior' && op.type === 'door'
      );
      const isOpen = primaryDoor?.status === 'open' || primaryDoor?.status === 'breached';
      if (isOpen !== this.entryDoorWasOpen) {
        this.entryDoorWasOpen = isOpen;
        const mat = this.entryDoorMesh.material as THREE.MeshStandardMaterial;
        const texPack = isOpen ? this.entryDoorOpenTex : this.entryDoorLockedTex;
        mat.map = texPack.map;
        mat.normalMap = texPack.normalMap;
        mat.needsUpdate = true;
      }
    }

    this.syncCharacters(truth, viewMode);
    this.syncFireHose(truth);
  }

  private resolveCrewAnimState(truth: TruthState, crewId: string): FirefighterAnimState {
    const cmd = truth.commands.find((c) => c.status === 'active' && c.crewIds.includes(crewId));
    if (!cmd) return 'idle';
    if (cmd.type === 'breach_opening' || cmd.type === 'vent_window') return 'breach';
    if (cmd.type === 'attack_fog' || cmd.type === 'attack_direct' || cmd.type === 'overhaul') return 'hose';
    if (cmd.type === 'rescue_carry' || cmd.type === 'rescue_drag') return 'rescue';
    return 'run';
  }

  private syncCharacters(truth: TruthState, viewMode: CinematicViewMode): void {
    const halfTotalW = this.totalSectionW * 0.5;
    const crewByRoom: Record<string, typeof truth.crew[string][]> = {};
    for (const c of Object.values(truth.crew)) {
      if (c.status === 'down') continue;
      (crewByRoom[c.locationRoomId] ??= []).push(c);
    }

    const activeCrewIds = new Set<string>();
    const allCrew = Object.values(truth.crew);

    allCrew.forEach((c, globalIdx) => {
      if (c.status === 'down') return;
      activeCrewIds.add(c.id);

      let entry = this.crewEntries.get(c.id);
      const scbaPct = Math.round((c.scbaRemainingS / c.scbaCapacityS) * 100);
      const animState = this.resolveCrewAnimState(truth, c.id);
      const labelKey = `${c.name}_${scbaPct}`;

      // Compute target world position (exterior crew stand visibly near the fire truck or front door!)
      let targetX = this.truckX + 2.3 + (globalIdx % 4) * 0.52;
      let targetY = 0.0;
      let facing = 1;
      const scaleH = Math.max(0.72, this.floorVisualH / 2.8);

      const activeCmd = truth.commands.find((cmd) => cmd.status === 'active' && cmd.crewIds.includes(c.id));
      if (c.locationRoomId === 'exterior') {
        if (activeCmd && (activeCmd.type === 'breach_opening' || activeCmd.type === 'vent_window')) {
          // Rushing right up to the front security door / exterior window!
          const roomBounds = this.roomBoundsById[activeCmd.targetRoomId];
          targetX =
            activeCmd.type === 'breach_opening'
              ? -halfTotalW - 0.35 - (globalIdx % 2) * 0.35
              : (roomBounds?.centerX ?? -halfTotalW) - 0.25;
          targetY = 0.0;
        } else if (activeCmd && (activeCmd.type === 'recon_thermal' || activeCmd.type === 'recon_informant')) {
          targetX = -halfTotalW - 0.85 + (globalIdx % 2) * 0.45;
          targetY = 0.0;
        } else {
          // Staging beside fire truck pump panel!
          targetX = this.truckX + 1.55 + (globalIdx % 4) * 0.52;
          targetY = 0.0;
        }
      } else {
        const bounds = this.roomBoundsById[c.locationRoomId];
        if (bounds) {
          const roomMembers = crewByRoom[c.locationRoomId] ?? [c];
          const idxInRoom = Math.max(0, roomMembers.findIndex((m) => m.id === c.id));
          targetX = bounds.centerX - bounds.width * 0.22 + idxInRoom * 0.58;
          targetY = bounds.floorY;
          facing = targetX > bounds.centerX + 0.1 ? -1 : 1;
        }
      }

      if (!entry) {
        const mapClone = this.crewSheet.map.clone();
        mapClone.needsUpdate = true;
        mapClone.repeat.set(1 / this.crewSheet.cols, 1 / this.crewSheet.rows);
        const normalClone = this.crewSheet.normalMap.clone();
        normalClone.needsUpdate = true;
        normalClone.repeat.set(1 / this.crewSheet.cols, 1 / this.crewSheet.rows);

        const mat = new THREE.MeshStandardMaterial({
          map: mapClone,
          normalMap: normalClone,
          normalScale: new THREE.Vector2(1.25, 1.25),
          transparent: true,
          alphaTest: 0.42,
          roughness: 0.65,
          metalness: 0.18,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.98 * scaleH, 1.44 * scaleH), mat);
        mesh.position.set(targetX, targetY + 0.72 * scaleH, c.locationRoomId === 'exterior' ? 0.96 : 0.38);

        // Volumetric Helmet Flashlight Beam cutting into dark smoke!
        const flashlightMat = new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color('#d8f2ff') },
            uIntensity: { value: 0.28 },
            uTime: { value: 0 },
          },
          vertexShader: VOLUMETRIC_BEAM_VERT,
          fragmentShader: VOLUMETRIC_BEAM_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const flashlight = new THREE.Mesh(new THREE.PlaneGeometry(0.65 * scaleH, 1.85 * scaleH), flashlightMat);
        flashlight.rotation.z = Math.PI * 0.5;
        flashlight.position.set(0.92 * scaleH, 0.32 * scaleH, 0.04);
        mesh.add(flashlight);

        const labelTex = createTextBadgeTexture(
          c.name,
          `空呼 ${scbaPct}%`,
          'rgba(8, 16, 28, 0.84)',
          scbaPct <= 25 ? '#ef4444' : '#38bdf8'
        );
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true }));
        label.scale.set(0.88, 0.25, 1);
        this.gameplayLayer.add(mesh, label);

        entry = {
          mesh,
          mat,
          mapClone,
          normalClone,
          flashlight,
          flashlightMat,
          label,
          lastLabelKey: labelKey,
          posX: targetX,
          posY: targetY,
          targetX,
          targetY,
          isExterior: c.locationRoomId === 'exterior',
          facing,
          animState,
          animSeed: globalIdx * 1.7,
        };
        this.crewEntries.set(c.id, entry);
      } else if (entry.lastLabelKey !== labelKey) {
        const oldMap = entry.label.material.map;
        entry.label.material.map = createTextBadgeTexture(
          c.name,
          `空呼 ${scbaPct}%`,
          'rgba(8, 16, 28, 0.84)',
          scbaPct <= 25 ? '#ef4444' : '#38bdf8'
        );
        oldMap?.dispose();
        entry.lastLabelKey = labelKey;
      }

      entry.targetX = targetX;
      entry.targetY = targetY;
      entry.isExterior = c.locationRoomId === 'exterior';
      entry.facing = facing;
      entry.animState = animState;
      entry.mesh.visible = true;
      entry.label.visible = true;
      entry.flashlight.visible = c.locationRoomId !== 'exterior';
    });

    for (const [id, entry] of this.crewEntries.entries()) {
      if (!activeCrewIds.has(id)) {
        entry.mesh.visible = false;
        entry.label.visible = false;
      }
    }

    // Victims (Animated Pixel Sprites respecting Commander fog-of-war!)
    const activeVictimIds = new Set<string>();
    const victimsByRoom: Record<string, typeof truth.victims[string][]> = {};
    for (const v of Object.values(truth.victims)) {
      if (v.status === 'rescued') continue;
      const visible =
        viewMode === 'truth' ||
        (viewMode === 'thermal' && (!v.hidden || v.discovered)) ||
        (viewMode === 'commander' && v.discovered);
      if (visible) {
        (victimsByRoom[v.roomId] ??= []).push(v);
      }
    }

    for (const [roomId, list] of Object.entries(victimsByRoom)) {
      const bounds = this.roomBoundsById[roomId];
      if (!bounds) continue;
      const scaleH = Math.max(0.74, bounds.height / 2.8);
      list.forEach((v, idx) => {
        activeVictimIds.add(v.id);
        let entry = this.victimEntries.get(v.id);
        const fedPct = Math.round(v.fed * 100);
        const labelKey = `${v.id}_${fedPct}_${v.status}`;
        const borderCol = v.status === 'critical' || v.status === 'dead' ? '#ef4444' : '#fbbf24';

        if (!entry) {
          const mapClone = this.victimSheet.map.clone();
          mapClone.needsUpdate = true;
          mapClone.repeat.set(1 / this.victimSheet.cols, 1);

          const mat = new THREE.MeshBasicMaterial({
            map: mapClone,
            transparent: true,
            alphaTest: 0.35,
            side: THREE.DoubleSide,
          });
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76 * scaleH, 0.76 * scaleH), mat);
          const labelTex = createTextBadgeTexture(
            v.name.slice(0, 3),
            `FED ${fedPct}%`,
            'rgba(32, 16, 6, 0.88)',
            borderCol,
            '#fde68a'
          );
          const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true }));
          label.scale.set(0.88, 0.25, 1);
          this.gameplayLayer.add(mesh, label);

          entry = { mesh, mapClone, label, lastLabelKey: labelKey, animSeed: idx * 2.1 };
          this.victimEntries.set(v.id, entry);
        } else if (entry.lastLabelKey !== labelKey) {
          const oldMap = entry.label.material.map;
          entry.label.material.map = createTextBadgeTexture(
            v.name.slice(0, 3),
            `FED ${fedPct}%`,
            'rgba(32, 16, 6, 0.88)',
            borderCol,
            '#fde68a'
          );
          oldMap?.dispose();
          entry.lastLabelKey = labelKey;
        }
        const offsetX = bounds.width * 0.22 - idx * 0.48;
        entry.mesh.position.set(bounds.centerX + offsetX, bounds.floorY + 0.38 * scaleH, 0.32);
        entry.label.position.set(bounds.centerX + offsetX, bounds.floorY + 0.88 * scaleH, 0.36);
        entry.mesh.visible = true;
        entry.label.visible = true;
      });
    }
    for (const [id, entry] of this.victimEntries.entries()) {
      if (!activeVictimIds.has(id)) {
        entry.mesh.visible = false;
        entry.label.visible = false;
      }
    }
  }

  private syncFireHose(truth: TruthState): void {
    const halfTotalW = this.totalSectionW * 0.5;
    const pts: THREE.Vector3[] = [
      new THREE.Vector3(this.truckX + 0.55, 0.72, 0.8),
      new THREE.Vector3(this.truckX + 1.35, 0.06, 0.82),
      new THREE.Vector3(-halfTotalW - 0.15, 0.06, 0.82),
    ];

    // Extend pressurized hose into the deepest active interior firefighter's room!
    const interiorCrew = Object.values(truth.crew).filter(
      (c) => c.locationRoomId !== 'exterior' && c.status !== 'down'
    );
    if (interiorCrew.length > 0) {
      const lead = interiorCrew[0];
      const b = this.roomBoundsById[lead.locationRoomId];
      if (b) {
        pts.push(new THREE.Vector3(-halfTotalW + 0.3, 0.07, 0.34));
        pts.push(new THREE.Vector3(b.centerX - b.width * 0.25, b.floorY + 0.12, 0.34));
      }
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    this.hoseGeo.setFromPoints(curve.getPoints(24));
  }

  setYawDeg(deg: number): void {
    this.targetYawDeg = Math.max(-MAX_YAW_DEG, Math.min(MAX_YAW_DEG, deg));
  }

  getYawDeg(): number {
    return this.targetYawDeg;
  }

  adjustZoom(deltaY: number): void {
    const factor = deltaY > 0 ? 1.08 : 0.92;
    this.targetZoomScale = Math.max(0.56, Math.min(1.28, this.targetZoomScale * factor));
  }

  setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    if (preset === 'overview') {
      this.targetZoomScale = 1.0;
    }
  }

  setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.bloomPass.enabled = enabled;
  }

  resize(): void {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth || window.innerWidth || 1280);
    const height = Math.max(260, this.container.clientHeight || window.innerHeight || 720);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(Math.floor(width * 0.5), Math.floor(height * 0.5));
  }

  pickRoomAtClientCoords(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(
      this.roomRigs.map((r) => r.hitMesh),
      false
    );
    if (hits.length > 0) {
      return (hits[0].object.userData?.roomId as string) ?? null;
    }
    return null;
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
    this.lastFrameTs = now;
    const elapsedS = (now - this.startTs) / 1000;

    // 1. Smooth Cinematic Camera (Yaw + Zoom + Subtle Organic Breath + 4-Layer Parallax)
    this.currentYawDeg += (this.targetYawDeg - this.currentYawDeg) * 0.11;
    this.zoomScale += (this.targetZoomScale - this.zoomScale) * 0.1;

    const breathX = Math.sin(elapsedS * 0.42) * 0.08;
    const breathY = Math.cos(elapsedS * 0.31) * 0.05;

    const targetLookX = this.cameraPreset === 'focus' ? this.focusTargetX : this.overviewLookX;
    const targetLookY = this.cameraPreset === 'focus' ? this.focusTargetY : this.overviewLookY;
    const baseCamZ = this.cameraPreset === 'focus' ? 7.4 : this.overviewCamZ;
    const targetCamZ = baseCamZ * this.zoomScale;

    this.currentLookX += (targetLookX - this.currentLookX) * 0.09;
    this.currentLookY += (targetLookY - this.currentLookY) * 0.09;
    this.currentCamZ += (targetCamZ - this.currentCamZ) * 0.09;

    const yawRad = THREE.MathUtils.degToRad(this.currentYawDeg);
    const camX = this.currentLookX + breathX + Math.sin(yawRad) * this.currentCamZ;
    const camZ = Math.cos(yawRad) * this.currentCamZ;
    this.camera.position.set(camX, this.currentLookY + 0.25 + breathY, camZ);
    this.camera.lookAt(this.currentLookX + breathX * 0.35, this.currentLookY, 0);

    // 4-Layer Parallax Differential (0.3 / 0.7 / 1.0 / 1.4)
    const offsetRatio = this.currentYawDeg / MAX_YAW_DEG;
    this.farLayer.position.x = -offsetRatio * 0.9;
    this.shellLayer.position.x = -offsetRatio * 0.16;
    this.foregroundLayer.position.x = offsetRatio * 0.55;

    // 2. Hero Fire Truck Alternating Red/Blue Volumetric Sirens!
    const sirenPhase = elapsedS * 6.8;
    const redPulse = Math.max(0, Math.sin(sirenPhase));
    const bluePulse = Math.max(0, -Math.sin(sirenPhase));
    this.sirenRedBeamMat.uniforms.uTime.value = elapsedS;
    this.sirenRedBeamMat.uniforms.uIntensity.value = 0.08 + redPulse * 0.46;
    this.sirenRedBeamMesh.rotation.z = -0.35 + Math.sin(elapsedS * 4.2) * 0.52;

    this.sirenBlueBeamMat.uniforms.uTime.value = elapsedS;
    this.sirenBlueBeamMat.uniforms.uIntensity.value = 0.08 + bluePulse * 0.46;
    this.sirenBlueBeamMesh.rotation.z = 0.35 - Math.cos(elapsedS * 4.2) * 0.52;

    if (redPulse >= bluePulse) {
      this.sirenPointLight.color.set('#ff2618');
      this.sirenPointLight.intensity = 2.6 + redPulse * 6.8;
    } else {
      this.sirenPointLight.color.set('#1ea6ff');
      this.sirenPointLight.intensity = 2.6 + bluePulse * 6.8;
    }

    // 3. Update Rooms (Cutaway Facades, Window Fire Glow, Plumes, Shaders, Fire PointLights)
    const truth = this.latestTruth;
    const perceived = this.latestPerceived;
    const viewMode = this.latestViewMode;
    const isThermal = viewMode === 'thermal';

    let maxHotTemp = 25;
    let mainFireCenterX = 0;
    let mainFireNorm = 0.0;
    const activeFireRoomIndices: number[] = [];

    if (truth && perceived) {
      this.roomRigs.forEach((rig, idx) => {
        const tRoom = truth.rooms[rig.roomId];
        const pRoom = perceived.rooms[rig.roomId];
        if (!tRoom || !pRoom) return;

        const showDetail =
          viewMode === 'truth' ||
          isThermal ||
          pRoom.visibility === 'live' ||
          pRoom.visibility === 'reported' ||
          pRoom.visibility === 'thermal';

        // Smooth cutaway transition (0 = real exterior brick facade, 1 = cut open interior cross-section!)
        const targetCutaway = showDetail ? 1.0 : 0.0;
        rig.cutawayCurrent += (targetCutaway - rig.cutawayCurrent) * 0.14;

        const smokeTemp =
          viewMode === 'commander' && pRoom.smokeTempC !== null ? pRoom.smokeTempC : tRoom.smokeTempC;
        const smokeHeight =
          viewMode === 'commander' && pRoom.smokeHeightM !== null ? pRoom.smokeHeightM : tRoom.smokeHeightM;
        const hrrKw = viewMode === 'commander' && pRoom.hrrKw !== null ? pRoom.hrrKw : tRoom.hrrKw;
        const waterDepthMm =
          viewMode === 'commander' && pRoom.waterDepthMm !== null ? pRoom.waterDepthMm : tRoom.waterDepthMm;

        const trueFireNorm = Math.min(1.2, tRoom.hrrKw / Math.max(1200, tRoom.maxHrrKw));
        if (trueFireNorm > mainFireNorm) {
          mainFireNorm = trueFireNorm;
          mainFireCenterX = rig.centerX;
        }
        if ((showDetail || rig.exteriorVisible) && tRoom.smokeTempC > maxHotTemp) {
          maxHotTemp = tRoom.smokeTempC;
        }

        rig.selectionFrame.visible = rig.roomId === this.latestSelectedRoomId;

        // Exterior Facade Shader Update (even before recon, exterior-visible burning rooms glow ominously through windows!)
        rig.facadeMesh.visible = rig.cutawayCurrent < 0.98 && !isThermal;
        rig.facadeMat.uniforms.uTime.value = elapsedS;
        rig.facadeMat.uniforms.uCutaway.value = rig.cutawayCurrent;
        rig.facadeMat.uniforms.uSirenPhase.value = sirenPhase;
        rig.facadeMat.uniforms.uSelected.value = rig.roomId === this.latestSelectedRoomId ? 1.0 : 0.0;
        const windowGlow =
          rig.exteriorVisible && tRoom.hrrKw > 40
            ? Math.min(1.2, 0.45 + trueFireNorm * 0.85)
            : rig.exteriorVisible && tRoom.smokeTempC > 120
              ? 0.25
              : 0.0;
        rig.facadeMat.uniforms.uWindowFire.value = windowGlow;

        // Exterior Billowing Window Smoke Plume (visible even behind intact facade!)
        if (rig.windowPlumeMat && rig.windowPlumeMesh) {
          const plumeStrength =
            tRoom.smokeTempC > 95 || tRoom.hrrKw > 60
              ? Math.min(1.0, (tRoom.smokeTempC - 60) / 260)
              : 0.0;
          rig.windowPlumeMesh.visible = !isThermal && plumeStrength > 0.04;
          rig.windowPlumeMat.uniforms.uTime.value = elapsedS;
          rig.windowPlumeMat.uniforms.uStrength.value = plumeStrength;
          rig.windowPlumeMat.uniforms.uFireTint.value = Math.min(1.0, trueFireNorm * 1.15);
          rig.windowPlumeMat.uniforms.uSirenPhase.value = sirenPhase;
        }

        if (rig.falseReportBadge) {
          rig.falseReportBadge.visible = !showDetail && pRoom.suspectedFire;
        }
        if (rig.exteriorCueBadge) {
          rig.exteriorCueBadge.visible = !showDetail && pRoom.visibility === 'exterior_cue';
        }

        const revealInterior = rig.cutawayCurrent > 0.05 || showDetail;
        rig.smokeMesh.visible = revealInterior;
        if (revealInterior) {
          const fireNorm = Math.min(1.2, hrrKw / Math.max(1200, tRoom.maxHrrKw));
          rig.smokeMat.uniforms.uTime.value = elapsedS;
          rig.smokeMat.uniforms.uSmokeHeightRatio.value = Math.max(
            0.08,
            Math.min(0.99, smokeHeight / this.ceilingH)
          );
          rig.smokeMat.uniforms.uSmokeTempC.value = smokeTemp;
          rig.smokeMat.uniforms.uFireGlow.value = fireNorm;
          rig.smokeMat.uniforms.uThermalMode.value = isThermal ? 1.0 : 0.0;

          rig.structWarnBar.visible = tRoom.collapseWarningActive || tRoom.collapsed;
          if (rig.structWarnBar.visible) {
            rig.structWarnMat.opacity = tRoom.collapsed
              ? 0.98
              : 0.45 + 0.5 * Math.abs(Math.sin(elapsedS * 8.0));
          }

          const burning = hrrKw > 15;
          rig.flameMesh.visible = burning;
          if (burning) {
            activeFireRoomIndices.push(idx);
            rig.flameMat.uniforms.uTime.value = elapsedS;
            rig.flameMat.uniforms.uIntensity.value = Math.max(0.22, fireNorm);
          }

          if (waterDepthMm > 0.15) {
            rig.waterMesh.visible = true;
            const hWater = Math.min(0.28, Math.max(0.03, waterDepthMm * 0.025));
            rig.waterMesh.scale.y = hWater / 0.06;
            rig.waterMesh.position.y = rig.floorY + hWater * 0.5;
          } else {
            rig.waterMesh.visible = false;
          }

          if (tRoom.activeNozzleMode) {
            rig.sprayMesh.visible = true;
            const isFog = tRoom.activeNozzleMode === 'fog';
            rig.sprayMesh.scale.set(isFog ? 1.5 : 0.32, 1.0, isFog ? 1.5 : 0.32);
            rig.sprayMesh.rotation.z = isFog ? -Math.PI * 0.25 : -Math.PI * 0.44;
            rig.sprayMat.opacity = (isFog ? 0.38 : 0.78) * (0.85 + 0.15 * Math.sin(elapsedS * 28.0));
          } else {
            rig.sprayMesh.visible = false;
          }
        } else {
          rig.flameMesh.visible = false;
          rig.waterMesh.visible = false;
          rig.sprayMesh.visible = false;
          if (rig.exteriorVisible && tRoom.hrrKw > 40) {
            activeFireRoomIndices.push(idx); // sparks escape burning windows into night air!
          }
        }

        // 3–7 Hz Multi-Frequency Flickering Fire PointLight (works both interior AND pulsing out exterior windows!)
        if (rig.fireLight) {
          const lightStrength = revealInterior
            ? hrrKw > 15 || tRoom.flashover
              ? Math.min(1.2, hrrKw / Math.max(1200, tRoom.maxHrrKw))
              : 0
            : rig.exteriorVisible && tRoom.hrrKw > 40
              ? trueFireNorm * 0.72
              : 0;
          if (lightStrength > 0.02) {
            const flicker3to7Hz =
              0.78 +
              0.12 * Math.sin(elapsedS * 21.5 + idx * 1.9) +
              0.08 * Math.sin(elapsedS * 34.8 + idx * 4.1) +
              0.06 * Math.sin(elapsedS * 44.2 + idx * 2.7);
            rig.fireLight.intensity = (2.6 + lightStrength * 12.0) * flicker3to7Hz;
            rig.fireLight.position.x = rig.centerX + Math.sin(elapsedS * 14.0 + idx) * 0.14;
          } else {
            rig.fireLight.intensity = 0;
          }
        }
      });
    }

    // 4. Animate Pixel Firefighters (Smooth Running Interpolation + Sprite Sheet Frame Cycling!)
    const scaleH = Math.max(0.72, this.floorVisualH / 2.8);
    for (const entry of this.crewEntries.values()) {
      if (!entry.mesh.visible) continue;
      const dx = entry.targetX - entry.posX;
      const dy = entry.targetY - entry.posY;
      const dist = Math.hypot(dx, dy);
      const isMoving = dist > 0.08;
      if (isMoving) {
        const step = Math.min(1, dt * 4.8);
        entry.posX += dx * step;
        entry.posY += dy * step;
      }

      const activeAnim: FirefighterAnimState = isMoving ? 'run' : entry.animState;
      const fpsRate = activeAnim === 'idle' ? 3.2 : activeAnim === 'breach' ? 7.5 : 8.5;
      const frameCol = Math.floor(elapsedS * fpsRate + entry.animSeed) % this.crewSheet.cols;
      const rowFromTop = ANIM_ROW_MAP[activeAnim];
      const vRow = this.crewSheet.rows - 1 - rowFromTop;

      const uOff = frameCol / this.crewSheet.cols;
      const vOff = vRow / this.crewSheet.rows;
      entry.mapClone.offset.set(uOff, vOff);
      entry.normalClone.offset.set(uOff, vOff);

      const dir = isMoving ? (dx >= 0 ? 1 : -1) : entry.facing;
      const crewZ = entry.isExterior ? 0.96 : 0.38;
      entry.mesh.scale.x = dir;
      entry.mesh.position.set(entry.posX, entry.posY + 0.72 * scaleH, crewZ);
      entry.label.position.set(entry.posX, entry.posY + 1.54 * scaleH, crewZ + 0.06);
      entry.flashlightMat.uniforms.uTime.value = elapsedS;
    }

    // Animate Pixel Victims (waving / coughing)
    for (const vEntry of this.victimEntries.values()) {
      if (!vEntry.mesh.visible) continue;
      const col = Math.floor(elapsedS * 4.2 + vEntry.animSeed) % this.victimSheet.cols;
      vEntry.mapClone.offset.set(col / this.victimSheet.cols, 0);
    }

    // 5. Update Wet Asphalt Street Reflections (mirrors fire & fire truck sirens live!)
    const roadW = this.totalSectionW + 32;
    this.wetRoadMat.uniforms.uTime.value = elapsedS;
    this.wetRoadMat.uniforms.uFireX.value = (mainFireCenterX + 0.8) / roadW + 0.5;
    this.wetRoadMat.uniforms.uFireStrength.value = Math.max(0.28, mainFireNorm);
    this.wetRoadMat.uniforms.uSirenX.value = (this.truckX + 1.4 + 0.8) / roadW + 0.5;
    this.wetRoadMat.uniforms.uSirenPhase.value = sirenPhase;

    // 6. Update Embers & Slanted Driving Rain
    this.updateEmbers(activeFireRoomIndices, dt);
    this.updateRain(dt);

    // 7. Foreground Drifting Smoke (strictly <= 0.28 alpha in GLSL)
    this.fgSmokeMat.uniforms.uTime.value = elapsedS;
    const fgStrength = !isThermal && maxHotTemp > 160 ? Math.min(1.0, (maxHotTemp - 160) / 400) : 0.14;
    this.fgSmokeMat.uniforms.uStrength.value = isThermal ? 0.0 : fgStrength;
    this.fgSmokeMat.uniforms.uHotTint.value = Math.max(0, Math.min(1, (maxHotTemp - 280) / 300));

    // 8. Post-process Uniforms
    this.postPass.uniforms.uThermalMode.value = isThermal ? 1.0 : 0.0;
    this.postPass.uniforms.uTime.value = elapsedS;
    this.postPass.uniforms.uDangerPulse.value =
      maxHotTemp >= 550 ? 0.55 + 0.45 * Math.sin(elapsedS * 5.0) : 0.0;
    this.bloomPass.enabled = this.bloomEnabled && !isThermal;

    // Render Frame
    this.renderer.info.reset();
    this.composer.render();

    // FPS & Draw Call Telemetry (sampled every 500ms)
    this.frameCounter++;
    if (now - this.lastFpsSampleTs >= 500) {
      const fps = Math.round((this.frameCounter * 1000) / (now - this.lastFpsSampleTs));
      this.perfStats = {
        fps,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        isWebGL2: this.renderer.capabilities.isWebGL2,
      };
      this.frameCounter = 0;
      this.lastFpsSampleTs = now;
      this.onPerfUpdate?.(this.perfStats);
    }
  };

  private updateEmbers(activeFireRoomIndices: number[], dt: number): void {
    const hasFire = activeFireRoomIndices.length > 0;
    for (let i = 0; i < MAX_EMBERS; i++) {
      const p = this.embers[i];
      if (!hasFire) {
        this.particleDummy.position.set(0, -10, 0);
        this.particleDummy.scale.setScalar(0.001);
        this.particleDummy.rotation.set(0, 0, 0);
        this.particleDummy.updateMatrix();
        this.emberInstanced.setMatrixAt(i, this.particleDummy.matrix);
        continue;
      }

      p.life += dt;
      if (p.life >= p.maxLife || p.y < 0) {
        const roomIdx = activeFireRoomIndices[i % activeFireRoomIndices.length];
        const rig = this.roomRigs[roomIdx];
        p.roomIdx = roomIdx;
        p.x = rig.centerX + (Math.random() - 0.5) * rig.width * 0.65;
        p.y = rig.floorY + 0.2 + Math.random() * rig.height * 0.5;
        p.z = rig.cutawayCurrent > 0.4 ? 0.25 : 0.78;
        p.vy = 0.9 + Math.random() * 1.6;
        p.vx = 0.25 + (Math.random() - 0.35) * 0.7;
        p.life = 0;
        p.maxLife = 0.9 + Math.random() * 1.5;
      } else {
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(p.life * 6.5 + i) * 0.28) * dt;
      }

      const lifeRatio = 1.0 - p.life / p.maxLife;
      this.particleDummy.position.set(p.x, p.y, p.z);
      this.particleDummy.rotation.set(0, 0, 0);
      this.particleDummy.scale.setScalar(Math.max(0.01, p.scale * lifeRatio));
      this.particleDummy.updateMatrix();
      this.emberInstanced.setMatrixAt(i, this.particleDummy.matrix);
    }
    this.emberInstanced.instanceMatrix.needsUpdate = true;
  }

  private updateRain(dt: number): void {
    const spanX = this.totalSectionW + 18;
    const maxY = this.totalBuildingH + 6.0;
    const slantVx = -2.2;
    const slantAngle = -0.22;

    for (let i = 0; i < MAX_RAIN; i++) {
      const r = this.rainDrops[i];
      r.y -= r.speed * dt;
      r.x += slantVx * dt;
      if (r.y < -0.3) {
        r.y = maxY + Math.random() * 1.5;
        r.x = (Math.random() - 0.5) * spanX + 2.0;
      }
      this.particleDummy.position.set(r.x, r.y, r.z);
      this.particleDummy.rotation.set(0, 0, slantAngle);
      this.particleDummy.scale.set(1, r.len, 1);
      this.particleDummy.updateMatrix();
      this.rainInstanced.setMatrixAt(i, this.particleDummy.matrix);
    }
    this.rainInstanced.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.wallResidentialTex.map.dispose();
    this.wallResidentialTex.normalMap.dispose();
    this.wallTileTex.map.dispose();
    this.wallTileTex.normalMap.dispose();
    this.wallStairTex.map.dispose();
    this.wallStairTex.normalMap.dispose();
    this.facadeAptTex.map.dispose();
    this.facadeAptTex.normalMap.dispose();
    this.facadeAptTex.windowMask.dispose();
    this.facadeStairTex.map.dispose();
    this.facadeStairTex.normalMap.dispose();
    this.facadeStairTex.windowMask.dispose();
    this.fireTruckTex.map.dispose();
    this.fireTruckTex.normalMap.dispose();
    this.fireTruckTex.emissiveMap.dispose();
    this.crewSheet.map.dispose();
    this.crewSheet.normalMap.dispose();
    this.victimSheet.map.dispose();
    this.entryDoorLockedTex.map.dispose();
    this.entryDoorLockedTex.normalMap.dispose();
    this.entryDoorOpenTex.map.dispose();
    this.entryDoorOpenTex.normalMap.dispose();
    for (const pt of this.propTextures) {
      pt.map.dispose();
      pt.normalMap.dispose();
    }
    for (const e of this.crewEntries.values()) {
      e.mapClone.dispose();
      e.normalClone.dispose();
      e.label.material.map?.dispose();
    }
    for (const v of this.victimEntries.values()) {
      v.mapClone.dispose();
      v.label.material.map?.dispose();
    }
    this.composer.dispose();
    this.renderer.dispose();
  }
}
