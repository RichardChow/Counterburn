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
  createBlueprintTexture,
  createFirefighterTexture,
  createMasonryWallTextures,
  createTextBadgeTexture,
  createVictimTexture,
} from './proceduralAssets';
import {
  CINEMATIC_POST_SHADER,
  FLAME_SHADER_FRAG,
  FLAME_SHADER_VERT,
  FOREGROUND_SMOKE_FRAG,
  FOREGROUND_SMOKE_VERT,
  SMOKE_VOLUME_FRAG,
  SMOKE_VOLUME_VERT,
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
  fogShutterMesh: THREE.Mesh;
  structWarnBar: THREE.Mesh;
  structWarnMat: THREE.MeshBasicMaterial;
  falseReportBadge: THREE.Sprite | null;
  exteriorCueBadge: THREE.Sprite | null;
  fireLight: THREE.PointLight | null;
}

const MAX_EMBERS = 180;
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

/**
 * Three.js (WebGL2) 2.5D Cinematic Cross-Section Renderer (GDD §8 / ARCHITECTURE §4).
 *
 * Strictly adheres to:
 * - REPLACED warm-amber firelight vs cool-cyan night contrast
 * - Narrow perspective camera (FOV 30°), ±8° horizontal yaw, Overview vs Room Focus zoom
 * - 4 Z-axis parallax layers (0.3 far city / 0.7 shell & props / 1.0 gameplay / 1.4 foreground beams & <=30% smoke)
 * - 3-7 Hz flickering PointLights (capped <=4 active lights for GTX 1650 4GB >= 45-60fps)
 * - GLSL volumetric smoke + crisp interface line + temp-mapped smoke color + foreground alpha <= 0.28
 * - ACESFilmicToneMapping + selective half-res UnrealBloom + unified Split-Tone / FLIR Thermal pass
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

  // 4 Parallax Groups (0.3 / 0.7 / 1.0 / 1.4)
  private farLayer = new THREE.Group();
  private shellLayer = new THREE.Group();
  private gameplayLayer = new THREE.Group();
  private foregroundLayer = new THREE.Group();

  private roomRigs: RoomVisualRig[] = [];
  private roomBoundsById: Record<string, { centerX: number; centerY: number; floorY: number; width: number; height: number }> = {};
  private fgSmokeMat!: THREE.ShaderMaterial;

  // Instanced Ember Particle System (1 draw call!)
  private emberInstanced!: THREE.InstancedMesh;
  private embers: EmberParticle[] = [];
  private emberDummy = new THREE.Object3D();

  // Dynamic Character Sprite Pool (Firefighters & Victims)
  private crewSprites: Map<string, { sprite: THREE.Sprite; label: THREE.Sprite; lastLabelKey: string }> = new Map();
  private victimSprites: Map<string, { sprite: THREE.Sprite; label: THREE.Sprite; lastLabelKey: string }> = new Map();

  // Shared Textures
  private masonryTex: { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  private blueprintTex: THREE.CanvasTexture;
  private firefighterTex: THREE.CanvasTexture;
  private victimTex: THREE.CanvasTexture;

  // Camera & Multi-Story Layout state
  private totalSectionW: number;
  private floorCount: number;
  private floorVisualH: number;
  private totalBuildingH: number;
  private ceilingH: number;
  private overviewCamZ: number;
  private overviewLookY: number;
  private targetYawDeg = 0;
  private currentYawDeg = 0;
  private cameraPreset: CameraPreset = 'overview';
  private focusTargetX = 0;
  private focusTargetY = 1.4;
  private currentLookX = 0;
  private currentLookY = 1.4;
  private currentCamZ = 12.6;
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
    this.floorVisualH = this.floorCount > 1 ? 1.65 : this.ceilingH;
    this.totalBuildingH = this.floorCount * this.floorVisualH;
    this.overviewLookY = this.totalBuildingH * 0.5;
    this.currentLookY = this.overviewLookY;
    this.focusTargetY = this.overviewLookY;
    this.overviewCamZ = this.floorCount > 1 ? Math.max(18.5, this.totalBuildingH * 2.25) : 12.6;
    this.currentCamZ = this.overviewCamZ;

    const width = Math.max(320, container.clientWidth || 860);
    const height = Math.max(260, container.clientHeight || 410);

    // WebGLRenderer with GTX 1650 4GB friendly pixelRatio cap (<=1.5) & ACESFilmicToneMapping
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.perfStats.isWebGL2 = this.renderer.capabilities.isWebGL2;

    container.innerHTML = '';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    container.appendChild(this.renderer.domElement);

    // Scene & Narrow Perspective Camera (FOV 30° per ARCHITECTURE §4)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#07101a');
    this.scene.fog = new THREE.FogExp2('#07101a', 0.015);

    this.camera = new THREE.PerspectiveCamera(30, width / height, 0.5, 80);
    this.camera.position.set(0, this.overviewLookY, this.currentCamZ);

    // 4 Z-Axis Parallax Layers
    this.farLayer.position.z = -4.6;
    this.shellLayer.position.z = -1.2;
    this.gameplayLayer.position.z = 0.0;
    this.foregroundLayer.position.z = 1.35;
    this.scene.add(this.farLayer, this.shellLayer, this.gameplayLayer, this.foregroundLayer);

    // Shared procedural textures
    this.masonryTex = createMasonryWallTextures();
    this.blueprintTex = createBlueprintTexture();
    this.firefighterTex = createFirefighterTexture();
    this.victimTex = createVictimTexture();

    // Build Scene Layers
    this.setupLighting();
    this.buildFarCityLayer();
    this.buildBuildingAndRooms();
    this.buildEmberSystem();
    this.buildForegroundLayer();

    // Post-processing Composer: RenderPass -> Half-Res Selective Bloom -> Split-Tone/FLIR Pass
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
      0.42,
      0.45,
      0.74
    );
    this.postPass = new ShaderPass(CINEMATIC_POST_SHADER);
    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.postPass);

    this.animate();
  }

  private setupLighting(): void {
    // Cool night-cyan hemisphere fill (REPLACED cool night backdrop vs warm firelight contrast)
    const hemi = new THREE.HemisphereLight('#78c9f5', '#1b2d42', 1.65);
    this.scene.add(hemi);

    // Cool moonlight rim directional light from upper-left exterior
    const moon = new THREE.DirectionalLight('#7ccaf8', 1.55);
    moon.position.set(-8, 11, 11);
    this.scene.add(moon);

    // Subtle cool-slate fill from front-right so masonry normals & 2.5D furniture stay crisp
    const fill = new THREE.DirectionalLight('#4a8db8', 0.65);
    fill.position.set(8, 5, 10);
    this.scene.add(fill);
  }

  /** Layer 1 (Z = -4.6, Parallax 0.3): Distant nocturnal urban silhouette */
  private buildFarCityLayer(): void {
    // Deep nocturnal cyan-navy sky backdrop plane
    const skyGeo = new THREE.PlaneGeometry(46, 22);
    const skyMat = new THREE.MeshBasicMaterial({ color: '#0d1f32' });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.position.set(0, 3.2, -3.5);
    this.farLayer.add(sky);

    // Distant apartment block silhouettes with sparse cool-cyan & warm-amber window lights
    const blockSpecs = [
      { x: -13.5, w: 3.4, h: 7.5 },
      { x: -9.4, w: 3.8, h: 9.8 },
      { x: -5.0, w: 3.2, h: 6.4 },
      { x: -0.6, w: 4.1, h: 10.6 },
      { x: 4.3, w: 3.6, h: 8.2 },
      { x: 8.8, w: 3.9, h: 9.4 },
      { x: 13.4, w: 3.5, h: 7.0 },
    ];
    const buildingMat = new THREE.MeshBasicMaterial({ color: '#14263a' });
    const coolWinMat = new THREE.MeshBasicMaterial({ color: '#3b8db5' });
    const warmWinMat = new THREE.MeshBasicMaterial({ color: '#c48332' });
    const winGeo = new THREE.PlaneGeometry(0.24, 0.34);

    for (const b of blockSpecs) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), buildingMat);
      mesh.position.set(b.x, b.h * 0.5 - 1.5, -1.2);
      this.farLayer.add(mesh);

      // Sparse distant lit windows
      for (let wy = 1.0; wy < b.h - 1.0; wy += 1.25) {
        for (let wx = -b.w * 0.32; wx <= b.w * 0.32; wx += 0.9) {
          const hash = Math.sin(b.x * 13.7 + wx * 7.1 + wy * 5.3);
          if (hash > 0.45) {
            const win = new THREE.Mesh(winGeo, hash > 0.78 ? warmWinMat : coolWinMat);
            win.position.set(b.x + wx, wy - 1.3, -1.1);
            this.farLayer.add(win);
          }
        }
      }
    }
  }

  /** Layers 2 & 3 (Shell Z=-1.2, Gameplay Z=0.0): Building structure, rooms, furniture, shaders, lights */
  private buildBuildingAndRooms(): void {
    const halfTotalW = this.totalSectionW * 0.5;
    const wallDepth = 1.75;

    // Exterior asphalt ground apron
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#1b2938',
      roughness: 0.65,
      metalness: 0.2,
    });
    const ground = new THREE.Mesh(new THREE.BoxGeometry(this.totalSectionW + 14, 0.4, 7.5), groundMat);
    ground.position.set(0, -0.2, 0.2);
    this.gameplayLayer.add(ground);

    // Concrete Roof Slab (top of building)
    const roofMat = new THREE.MeshStandardMaterial({
      color: '#2b3c4f',
      roughness: 0.8,
      metalness: 0.12,
    });
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(this.totalSectionW + 0.5, 0.28, wallDepth + 0.25),
      roofMat
    );
    roof.position.set(0, this.totalBuildingH + 0.14, -0.35);
    this.gameplayLayer.add(roof);

    // Floor slabs & 1.5m standing danger height dashed reference lines per story
    const dangerMat = new THREE.LineDashedMaterial({
      color: '#38bdf8',
      dashSize: 0.26,
      gapSize: 0.18,
      transparent: true,
      opacity: 0.52,
    });
    for (let f = 0; f < this.floorCount; f++) {
      const fy = f * this.floorVisualH;
      if (f > 0) {
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(this.totalSectionW + 0.2, 0.11, wallDepth + 0.1),
          roofMat
        );
        slab.position.set(0, fy, -0.35);
        this.gameplayLayer.add(slab);
      }
      const dangerY = fy + (SMOKE_DANGER_HEIGHT_M / this.ceilingH) * this.floorVisualH;
      const dangerPts = [
        new THREE.Vector3(-halfTotalW - 0.15, dangerY, 0.55),
        new THREE.Vector3(halfTotalW + 0.15, dangerY, 0.55),
      ];
      const dangerGeo = new THREE.BufferGeometry().setFromPoints(dangerPts);
      const dangerLine = new THREE.Line(dangerGeo, dangerMat);
      dangerLine.computeLineDistances();
      this.gameplayLayer.add(dangerLine);
    }

    // Divider wall shared material
    const dividerMat = new THREE.MeshStandardMaterial({
      color: '#384c63',
      roughness: 0.78,
      metalness: 0.1,
    });

    // Limit dynamic PointLights to <= 4 rooms (fire sources + key stairwell/adjacent) to keep GTX 1650 >= 60fps
    const lightEligibleIds = new Set(
      this.level.rooms
        .filter((r) => Boolean(r.fireSource) || r.id === 'living_room' || r.id === 'stair_2' || r.id === 'stair_6' || r.id === 'apt_301' || r.id === 'master_bedroom')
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

      // Back masonry wall (normal-mapped, in Shell Layer Z = -1.2)
      const backWallMat = new THREE.MeshStandardMaterial({
        map: this.masonryTex.map,
        normalMap: this.masonryTex.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        color: rCfg.isStairwell ? '#7f98b0' : '#a8bdd4',
        roughness: 0.82,
        metalness: 0.06,
      });
      const backWall = new THREE.Mesh(new THREE.PlaneGeometry(rw - 0.04, rh), backWallMat);
      backWall.position.set(cx, cy, 0.0);
      this.shellLayer.add(backWall);

      // Stylized 2.5D Room Props / Staircase Flights in Shell Layer
      this.addRoomFurnitureSilhouette(rCfg.id, cx, fy, rw, rh, Boolean(rCfg.isStairwell));

      // Structural 3D divider walls between rooms (gives authentic 2.5D depth on ±8° yaw!)
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.11, rh, wallDepth), dividerMat);
      leftWall.position.set(cx - rw * 0.5, cy, -0.35);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.11, rh, wallDepth), dividerMat);
      rightWall.position.set(cx + rw * 0.5, cy, -0.35);
      this.gameplayLayer.add(leftWall, rightWall);

      // Click hit plane (invisible raycast target)
      const hitMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(rw - 0.06, rh),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.set(cx, cy, 0.45);
      hitMesh.userData = { roomId: rCfg.id };
      this.gameplayLayer.add(hitMesh);

      // Selection highlight wireframe box
      const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(rw - 0.08, rh - 0.04, 0.06));
      const frameMat = new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.95 });
      const selectionFrame = new THREE.LineSegments(frameGeo, frameMat);
      selectionFrame.position.set(cx, cy, 0.54);
      selectionFrame.visible = false;
      this.gameplayLayer.add(selectionFrame);

      // Volumetric-feel GLSL Smoke Layer Plane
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

      // Procedural Animated Flame Plane (mapped directly to HRR)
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
      const flameMesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(rw * 0.78, 2.4), rh * 0.85), flameMat);
      flameMesh.position.set(cx, fy + rh * 0.43, 0.16);
      flameMesh.visible = false;
      this.gameplayLayer.add(flameMesh);

      // Reflective Standing Water Floor Layer (cool cyan wet sheen)
      const waterMat = new THREE.MeshStandardMaterial({
        color: '#22b8cf',
        emissive: '#0c4a6e',
        emissiveIntensity: 0.45,
        roughness: 0.14,
        metalness: 0.45,
        transparent: true,
        opacity: 0.68,
      });
      const waterMesh = new THREE.Mesh(new THREE.BoxGeometry(rw - 0.14, 0.06, 1.35), waterMat);
      waterMesh.position.set(cx, fy + 0.03, -0.2);
      waterMesh.visible = false;
      this.gameplayLayer.add(waterMesh);

      // Active Water Nozzle Spray Cone / Direct Jet Visual
      const sprayMat = new THREE.MeshBasicMaterial({
        color: '#7dd3fc',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const sprayMesh = new THREE.Mesh(new THREE.ConeGeometry(0.32, Math.max(0.9, rw * 0.52), 10, 1, true), sprayMat);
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

      // Commander Fog-of-War Dark Blueprint Shutter Plane
      const fogShutterMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(rw - 0.08, rh - 0.02),
        new THREE.MeshBasicMaterial({
          map: this.blueprintTex,
          transparent: true,
          opacity: 0.96,
        })
      );
      fogShutterMesh.position.set(cx, cy, 0.42);
      fogShutterMesh.visible = false;
      this.gameplayLayer.add(fogShutterMesh);

      // Optional False Report Warning Badge
      let falseReportBadge: THREE.Sprite | null = null;
      if (this.level.dispatch.falseReportRoomId === rCfg.id) {
        const badgeTex = createTextBadgeTexture(
          '? 报警称此处起火',
          '（待侦察核实）',
          'rgba(45, 28, 8, 0.92)',
          '#f59e0b',
          '#fde68a'
        );
        falseReportBadge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex, transparent: true }));
        falseReportBadge.scale.set(1.65, 0.52, 1);
        falseReportBadge.position.set(cx, fy + rh * 0.42, 0.48);
        falseReportBadge.visible = false;
        this.gameplayLayer.add(falseReportBadge);
      }

      // Optional Exterior Smoke Cue Badge
      let exteriorCueBadge: THREE.Sprite | null = null;
      if (rCfg.exteriorVisible) {
        const cueTex = createTextBadgeTexture(
          '外窗冒灰黑浓烟',
          '室内态势未知',
          'rgba(18, 28, 42, 0.9)',
          '#64748b',
          '#e2e8f0'
        );
        exteriorCueBadge = new THREE.Sprite(new THREE.SpriteMaterial({ map: cueTex, transparent: true }));
        exteriorCueBadge.scale.set(1.75, 0.5, 1);
        exteriorCueBadge.position.set(cx, fy + rh * 0.62, 0.48);
        exteriorCueBadge.visible = false;
        this.gameplayLayer.add(exteriorCueBadge);
      }

      // 3-7 Hz Flickering Warm Fire PointLight (capped to <=4 eligible rooms)
      let fireLight: THREE.PointLight | null = null;
      if (lightEligibleIds.has(rCfg.id)) {
        fireLight = new THREE.PointLight('#ff6e24', 0, 7.5, 1.6);
        fireLight.position.set(cx, fy + rh * 0.42, 0.65);
        this.gameplayLayer.add(fireLight);
      }

      this.roomRigs.push({
        roomId: rCfg.id,
        floorIndex: fIdx,
        isStairwell: Boolean(rCfg.isStairwell),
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
        fogShutterMesh,
        structWarnBar,
        structWarnMat,
        falseReportBadge,
        exteriorCueBadge,
        fireLight,
      });
    });
  }

  private addRoomFurnitureSilhouette(
    roomId: string,
    cx: number,
    fy: number,
    rw: number,
    rh: number,
    isStairwell: boolean
  ): void {
    const propMat = new THREE.MeshStandardMaterial({
      color: '#34475c',
      roughness: 0.85,
      metalness: 0.1,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: '#465e78',
      roughness: 0.72,
      metalness: 0.18,
    });

    if (isStairwell) {
      // Diagonal stair flight silhouette inside vertical chimney shaft!
      const flight = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.82, 0.12, 0.45), accentMat);
      flight.position.set(cx, fy + rh * 0.5, 0.18);
      flight.rotation.z = 0.52;
      const landing = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.85, 0.08, 0.45), propMat);
      landing.position.set(cx, fy + rh * 0.92, 0.18);
      this.shellLayer.add(flight, landing);
      return;
    }

    const sy = rh / 2.8;
    if (roomId === 'living_room' || roomId === 'apt_201') {
      const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42 * sy, 0.55), propMat);
      sofaBase.position.set(cx, fy + 0.21 * sy, 0.25);
      const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55 * sy, 0.16), accentMat);
      sofaBack.position.set(cx, fy + 0.55 * sy, 0.05);
      const winFrame = new THREE.Mesh(
        new THREE.PlaneGeometry(1.35, 1.15 * sy),
        new THREE.MeshBasicMaterial({ color: '#11253a' })
      );
      winFrame.position.set(cx + rw * 0.22, fy + 1.55 * sy, 0.03);
      this.shellLayer.add(sofaBase, sofaBack, winFrame);
    } else if (roomId === 'master_bedroom' || roomId === 'apt_601' || roomId === 'apt_301') {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.44 * sy, 0.5), propMat);
      bed.position.set(cx - 0.15, fy + 0.22 * sy, 0.22);
      const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85 * sy, 0.5), accentMat);
      headboard.position.set(cx - 0.78, fy + 0.42 * sy, 0.22);
      this.shellLayer.add(bed, headboard);
    } else if (roomId === 'second_bedroom' || roomId === 'apt_602' || roomId === 'apt_402') {
      const wardrobe = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.85 * sy, 0.46), accentMat);
      wardrobe.position.set(cx + 0.35, fy + 0.92 * sy, 0.2);
      const smallBed = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38 * sy, 0.45), propMat);
      smallBed.position.set(cx - 0.42, fy + 0.19 * sy, 0.2);
      this.shellLayer.add(wardrobe, smallBed);
    } else if (roomId === 'kitchen') {
      const counter = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.82 * sy, 0.48), propMat);
      counter.position.set(cx, fy + 0.41 * sy, 0.22);
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.55 * sy, 0.35), accentMat);
      cabinet.position.set(cx, fy + 2.05 * sy, 0.16);
      this.shellLayer.add(counter, cabinet);
    } else if (roomId === 'entry_hall' || roomId === 'entry_lobby') {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.05 * sy, 0.65), accentMat);
      door.position.set(cx - rw * 0.4, fy + 1.02 * sy, 0.25);
      this.shellLayer.add(door);
    } else if (roomId === 'bathroom') {
      const vanity = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75 * sy, 0.4), propMat);
      vanity.position.set(cx, fy + 0.38 * sy, 0.2);
      this.shellLayer.add(vanity);
    }
  }

  /** Single InstancedMesh Ember System (1 draw call, <=180 instances) */
  private buildEmberSystem(): void {
    const geo = new THREE.PlaneGeometry(0.055, 0.055);
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffae42',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberInstanced = new THREE.InstancedMesh(geo, mat, MAX_EMBERS);
    this.emberInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < MAX_EMBERS; i++) {
      this.embers.push({
        roomIdx: 2, // default living room
        x: 0,
        y: -10,
        z: 0.2,
        vy: 0.7 + Math.random() * 1.1,
        vx: (Math.random() - 0.5) * 0.45,
        life: Math.random(),
        maxLife: 1.0 + Math.random() * 1.2,
        scale: 0.6 + Math.random() * 0.9,
      });
      this.emberDummy.position.set(0, -10, 0);
      this.emberDummy.scale.setScalar(0.001);
      this.emberDummy.updateMatrix();
      this.emberInstanced.setMatrixAt(i, this.emberDummy.matrix);
    }
    this.gameplayLayer.add(this.emberInstanced);
  }

  /** Layer 4 (Z = +1.35, Parallax 1.4): Foreground framing silhouettes + hard-capped <=28% smoke wisps */
  private buildForegroundLayer(): void {
    const halfTotalW = this.totalSectionW * 0.5;
    const beamMat = new THREE.MeshBasicMaterial({ color: '#060a0f' });

    // Subtle dark foreground edge framing columns (cinematic depth without blocking rooms)
    const leftPillar = new THREE.Mesh(new THREE.PlaneGeometry(0.45, this.totalBuildingH + 3.0), beamMat);
    leftPillar.position.set(-halfTotalW - 0.55, this.totalBuildingH * 0.5, 0);
    const rightPillar = new THREE.Mesh(new THREE.PlaneGeometry(0.45, this.totalBuildingH + 3.0), beamMat);
    rightPillar.position.set(halfTotalW + 0.55, this.totalBuildingH * 0.5, 0);
    this.foregroundLayer.add(leftPillar, rightPillar);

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
      new THREE.PlaneGeometry(this.totalSectionW + 2.5, this.totalBuildingH * 0.72),
      this.fgSmokeMat
    );
    fgSmoke.position.set(0, this.totalBuildingH * 0.64, 0.1);
    this.foregroundLayer.add(fgSmoke);
  }

  /** Push new simulation state into renderer (zero allocations in hot path unless badges change) */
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

    this.syncCharacters(truth, viewMode);
  }

  private syncCharacters(truth: TruthState, viewMode: CinematicViewMode): void {
    // 1. Firefighters inside rooms
    const crewByRoom: Record<string, typeof truth.crew[string][]> = {};
    for (const c of Object.values(truth.crew)) {
      if (c.locationRoomId !== 'exterior' && c.status !== 'down') {
        (crewByRoom[c.locationRoomId] ??= []).push(c);
      }
    }

    const activeCrewIds = new Set<string>();
    for (const [roomId, members] of Object.entries(crewByRoom)) {
      const bounds = this.roomBoundsById[roomId];
      if (!bounds) continue;
      members.forEach((c, idx) => {
        activeCrewIds.add(c.id);
        let entry = this.crewSprites.get(c.id);
        const scbaPct = Math.round((c.scbaRemainingS / c.scbaCapacityS) * 100);
        const labelKey = `${c.name}_${scbaPct}`;
        if (!entry) {
          const sprite = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: this.firefighterTex, transparent: true })
          );
          sprite.scale.set(0.68, 1.02, 1);
          const labelTex = createTextBadgeTexture(
            c.name,
            `空呼 ${scbaPct}%`,
            'rgba(10, 22, 36, 0.88)',
            scbaPct <= 25 ? '#ef4444' : '#38bdf8'
          );
          const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true }));
          label.scale.set(0.95, 0.3, 1);
          this.gameplayLayer.add(sprite, label);
          entry = { sprite, label, lastLabelKey: labelKey };
          this.crewSprites.set(c.id, entry);
        } else if (entry.lastLabelKey !== labelKey) {
          const oldMap = entry.label.material.map;
          entry.label.material.map = createTextBadgeTexture(
            c.name,
            `空呼 ${scbaPct}%`,
            'rgba(10, 22, 36, 0.88)',
            scbaPct <= 25 ? '#ef4444' : '#38bdf8'
          );
          oldMap?.dispose();
          entry.lastLabelKey = labelKey;
        }
        const offsetX = bounds.width * 0.25 - idx * 0.52;
        const scaleH = bounds.height / 2.8;
        entry.sprite.scale.set(0.68 * Math.max(0.75, scaleH), 1.02 * Math.max(0.75, scaleH), 1);
        entry.sprite.position.set(bounds.centerX + offsetX, bounds.floorY + 0.48 * Math.max(0.72, scaleH), 0.32);
        entry.label.position.set(bounds.centerX + offsetX, bounds.floorY + 1.1 * Math.max(0.72, scaleH), 0.36);
        entry.sprite.visible = true;
        entry.label.visible = true;
      });
    }
    for (const [id, entry] of this.crewSprites.entries()) {
      if (!activeCrewIds.has(id)) {
        entry.sprite.visible = false;
        entry.label.visible = false;
      }
    }

    // 2. Victims (respecting Commander fog-of-war!)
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
      list.forEach((v, idx) => {
        activeVictimIds.add(v.id);
        let entry = this.victimSprites.get(v.id);
        const fedPct = Math.round(v.fed * 100);
        const labelKey = `${v.id}_${fedPct}_${v.status}`;
        const borderCol = v.status === 'critical' || v.status === 'dead' ? '#ef4444' : '#fbbf24';
        if (!entry) {
          const sprite = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: this.victimTex, transparent: true })
          );
          sprite.scale.set(0.62, 0.62, 1);
          const labelTex = createTextBadgeTexture(
            v.name.slice(0, 3),
            `FED ${fedPct}%`,
            'rgba(32, 18, 8, 0.9)',
            borderCol,
            '#fde68a'
          );
          const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true }));
          label.scale.set(0.95, 0.3, 1);
          this.gameplayLayer.add(sprite, label);
          entry = { sprite, label, lastLabelKey: labelKey };
          this.victimSprites.set(v.id, entry);
        } else if (entry.lastLabelKey !== labelKey) {
          const oldMap = entry.label.material.map;
          entry.label.material.map = createTextBadgeTexture(
            v.name.slice(0, 3),
            `FED ${fedPct}%`,
            'rgba(32, 18, 8, 0.9)',
            borderCol,
            '#fde68a'
          );
          oldMap?.dispose();
          entry.lastLabelKey = labelKey;
        }
        const offsetX = -bounds.width * 0.24 + idx * 0.48;
        const scaleH = Math.max(0.75, bounds.height / 2.8);
        entry.sprite.scale.set(0.62 * scaleH, 0.62 * scaleH, 1);
        entry.sprite.position.set(bounds.centerX + offsetX, bounds.floorY + 0.32 * scaleH, 0.3);
        entry.label.position.set(bounds.centerX + offsetX, bounds.floorY + 0.82 * scaleH, 0.35);
        entry.sprite.visible = true;
        entry.label.visible = true;
      });
    }
    for (const [id, entry] of this.victimSprites.entries()) {
      if (!activeVictimIds.has(id)) {
        entry.sprite.visible = false;
        entry.label.visible = false;
      }
    }
  }

  setYawDeg(deg: number): void {
    this.targetYawDeg = Math.max(-MAX_YAW_DEG, Math.min(MAX_YAW_DEG, deg));
  }

  getYawDeg(): number {
    return this.targetYawDeg;
  }

  setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
  }

  setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.bloomPass.enabled = enabled;
  }

  resize(): void {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth || 860);
    const height = Math.max(260, this.container.clientHeight || 410);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(Math.floor(width * 0.5), Math.floor(height * 0.5));
  }

  /** Raycast click to select room */
  pickRoomAtClientCoords(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.roomRigs.map((r) => r.hitMesh), false);
    if (hits.length > 0) {
      return (hits[0].object.userData?.roomId as string) ?? null;
    }
    return null;
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const elapsedS = (now - this.startTs) / 1000;

    // 1. Smooth ±8° camera yaw + Overview/Focus zoom + 4-layer subtle Z parallax
    this.currentYawDeg += (this.targetYawDeg - this.currentYawDeg) * 0.12;
    const targetLookX = this.cameraPreset === 'focus' ? this.focusTargetX : 0;
    const targetLookY = this.cameraPreset === 'focus' ? this.focusTargetY : this.overviewLookY;
    const targetCamZ = this.cameraPreset === 'focus' ? 6.8 : this.overviewCamZ;
    this.currentLookX += (targetLookX - this.currentLookX) * 0.1;
    this.currentLookY += (targetLookY - this.currentLookY) * 0.1;
    this.currentCamZ += (targetCamZ - this.currentCamZ) * 0.1;

    const yawRad = THREE.MathUtils.degToRad(this.currentYawDeg);
    const camX = this.currentLookX + Math.sin(yawRad) * this.currentCamZ;
    const camZ = Math.cos(yawRad) * this.currentCamZ;
    this.camera.position.set(camX, this.currentLookY + 0.15, camZ);
    this.camera.lookAt(this.currentLookX, this.currentLookY, 0);

    // Enhance 4-layer parallax differential (0.3 / 0.7 / 1.0 / 1.4) smoothly with camera offset
    const offsetRatio = this.currentYawDeg / MAX_YAW_DEG;
    this.farLayer.position.x = -offsetRatio * 0.55;
    this.shellLayer.position.x = -offsetRatio * 0.12;
    this.foregroundLayer.position.x = offsetRatio * 0.35;

    // 2. Update room shaders, 3-7 Hz flickering PointLights, flames, water, and fog-of-war
    const truth = this.latestTruth;
    const perceived = this.latestPerceived;
    const viewMode = this.latestViewMode;
    const isThermal = viewMode === 'thermal';

    let maxHotTemp = 25;
    let activeFireRoomIndices: number[] = [];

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

        const smokeTemp =
          viewMode === 'commander' && pRoom.smokeTempC !== null ? pRoom.smokeTempC : tRoom.smokeTempC;
        const smokeHeight =
          viewMode === 'commander' && pRoom.smokeHeightM !== null ? pRoom.smokeHeightM : tRoom.smokeHeightM;
        const hrrKw = viewMode === 'commander' && pRoom.hrrKw !== null ? pRoom.hrrKw : tRoom.hrrKw;
        const waterDepthMm =
          viewMode === 'commander' && pRoom.waterDepthMm !== null ? pRoom.waterDepthMm : tRoom.waterDepthMm;

        if (showDetail && smokeTemp > maxHotTemp) maxHotTemp = smokeTemp;

        rig.selectionFrame.visible = rig.roomId === this.latestSelectedRoomId;
        rig.fogShutterMesh.visible = !showDetail;
        if (rig.falseReportBadge) {
          rig.falseReportBadge.visible = !showDetail && pRoom.suspectedFire;
        }
        if (rig.exteriorCueBadge) {
          rig.exteriorCueBadge.visible = !showDetail && pRoom.visibility === 'exterior_cue';
        }

        rig.smokeMesh.visible = showDetail;
        if (showDetail) {
          const fireNorm = Math.min(1.2, hrrKw / Math.max(1200, tRoom.maxHrrKw));
          rig.smokeMat.uniforms.uTime.value = elapsedS;
          rig.smokeMat.uniforms.uSmokeHeightRatio.value = Math.max(0.08, Math.min(0.99, smokeHeight / this.ceilingH));
          rig.smokeMat.uniforms.uSmokeTempC.value = smokeTemp;
          rig.smokeMat.uniforms.uFireGlow.value = fireNorm;
          rig.smokeMat.uniforms.uThermalMode.value = isThermal ? 1.0 : 0.0;

          // Structural Collapse Warning Bar pulsing hazard
          rig.structWarnBar.visible = tRoom.collapseWarningActive || tRoom.collapsed;
          if (rig.structWarnBar.visible) {
            rig.structWarnMat.opacity = tRoom.collapsed ? 0.98 : 0.45 + 0.5 * Math.abs(Math.sin(elapsedS * 8.0));
          }

          // Flame Plane
          const burning = hrrKw > 15;
          rig.flameMesh.visible = burning;
          if (burning) {
            activeFireRoomIndices.push(idx);
            rig.flameMat.uniforms.uTime.value = elapsedS;
            rig.flameMat.uniforms.uIntensity.value = Math.max(0.18, fireNorm);
          }

          // 3–7 Hz Multi-Frequency Flickering Fire PointLight!
          if (rig.fireLight) {
            if (burning || tRoom.flashover) {
              const flicker3to7Hz =
                0.78 +
                0.12 * Math.sin(elapsedS * 21.5 + idx * 1.9) + // ~3.4 Hz
                0.08 * Math.sin(elapsedS * 34.8 + idx * 4.1) + // ~5.5 Hz
                0.06 * Math.sin(elapsedS * 44.2 + idx * 2.7);  // ~7.0 Hz
              rig.fireLight.intensity = (2.2 + fireNorm * 11.5) * flicker3to7Hz;
              rig.fireLight.position.x = rig.centerX + Math.sin(elapsedS * 14.0 + idx) * 0.12;
            } else {
              rig.fireLight.intensity = 0;
            }
          }

          // Standing Water Depth on Floor
          if (waterDepthMm > 0.15) {
            rig.waterMesh.visible = true;
            const hWater = Math.min(0.28, Math.max(0.03, waterDepthMm * 0.025));
            rig.waterMesh.scale.y = hWater / 0.06;
            rig.waterMesh.position.y = rig.floorY + hWater * 0.5;
          } else {
            rig.waterMesh.visible = false;
          }

          // Active Nozzle Stream Visual (Fog wide cone vs Direct tight jet)
          if (tRoom.activeNozzleMode) {
            rig.sprayMesh.visible = true;
            const isFog = tRoom.activeNozzleMode === 'fog';
            rig.sprayMesh.scale.set(isFog ? 1.45 : 0.32, 1.0, isFog ? 1.45 : 0.32);
            rig.sprayMesh.rotation.z = isFog ? -Math.PI * 0.25 : -Math.PI * 0.44;
            rig.sprayMat.opacity = (isFog ? 0.36 : 0.72) * (0.85 + 0.15 * Math.sin(elapsedS * 28.0));
          } else {
            rig.sprayMesh.visible = false;
          }
        } else {
          rig.flameMesh.visible = false;
          rig.waterMesh.visible = false;
          rig.sprayMesh.visible = false;
          if (rig.fireLight) rig.fireLight.intensity = 0;
        }
      });
    }

    // 3. Update single-draw-call InstancedMesh Embers
    this.updateEmbers(activeFireRoomIndices, 1 / 60);

    // 4. Foreground Drifting Smoke (strictly <= 0.28 alpha in GLSL)
    this.fgSmokeMat.uniforms.uTime.value = elapsedS;
    const fgStrength = !isThermal && maxHotTemp > 200 ? Math.min(1.0, (maxHotTemp - 200) / 420) : 0.0;
    this.fgSmokeMat.uniforms.uStrength.value = fgStrength;
    this.fgSmokeMat.uniforms.uHotTint.value = Math.max(0, Math.min(1, (maxHotTemp - 320) / 300));

    // 5. Post-process uniforms
    this.postPass.uniforms.uThermalMode.value = isThermal ? 1.0 : 0.0;
    this.postPass.uniforms.uTime.value = elapsedS;
    this.postPass.uniforms.uDangerPulse.value =
      maxHotTemp >= 550 ? 0.55 + 0.45 * Math.sin(elapsedS * 5.0) : 0.0;
    this.bloomPass.enabled = this.bloomEnabled && !isThermal;

    // Render frame (reset renderer.info once per frame so drawCalls reflects full scene + passes)
    this.renderer.info.reset();
    this.composer.render();

    // FPS & Draw Call telemetry (sampled every 500ms)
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
        this.emberDummy.position.set(0, -10, 0);
        this.emberDummy.scale.setScalar(0.001);
        this.emberDummy.updateMatrix();
        this.emberInstanced.setMatrixAt(i, this.emberDummy.matrix);
        continue;
      }

      p.life += dt;
      if (p.life >= p.maxLife || p.y < 0) {
        const roomIdx = activeFireRoomIndices[i % activeFireRoomIndices.length];
        const rig = this.roomRigs[roomIdx];
        p.roomIdx = roomIdx;
        p.x = rig.centerX + (Math.random() - 0.5) * rig.width * 0.55;
        p.y = rig.floorY + 0.12 + Math.random() * 0.35;
        p.z = 0.1 + Math.random() * 0.25;
        p.vy = 0.8 + Math.random() * 1.4;
        p.vx = (Math.random() - 0.5) * 0.5;
        p.life = 0;
        p.maxLife = 0.8 + Math.random() * 1.4;
      } else {
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(p.life * 7.0 + i) * 0.25) * dt;
      }

      const rig = this.roomRigs[p.roomIdx];
      const maxY = rig ? rig.floorY + rig.height - 0.08 : this.totalBuildingH;
      const lifeRatio = 1.0 - p.life / p.maxLife;
      this.emberDummy.position.set(p.x, Math.min(maxY, p.y), p.z);
      this.emberDummy.scale.setScalar(Math.max(0.01, p.scale * lifeRatio));
      this.emberDummy.updateMatrix();
      this.emberInstanced.setMatrixAt(i, this.emberDummy.matrix);
    }
    this.emberInstanced.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.masonryTex.map.dispose();
    this.masonryTex.normalMap.dispose();
    this.blueprintTex.dispose();
    this.firefighterTex.dispose();
    this.victimTex.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
