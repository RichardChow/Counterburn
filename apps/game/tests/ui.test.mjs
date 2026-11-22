import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const gameRoot = path.resolve(__dirname, '..');
const level03Path = path.resolve(gameRoot, '../../data/levels/level03_house.json');
const level03 = JSON.parse(fs.readFileSync(level03Path, 'utf-8'));

let viteServer;

test.before(async () => {
  viteServer = await createServer({
    root: gameRoot,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'error',
  });
});

test.after(async () => {
  if (viteServer) {
    await viteServer.close();
  }
});

test('DispatchBriefingModal renders 90s dispatch slip, false report warning, multi-vehicle panel, and crew roster', async () => {
  const { createInitialCampaignState } = await viteServer.ssrLoadModule('@counterburn/sim-core');
  const { DispatchBriefingModal } = await viteServer.ssrLoadModule('/src/components/DispatchBriefingModal.tsx');
  const campaign = createInitialCampaignState();
  const html = renderToStaticMarkup(
    React.createElement(DispatchBriefingModal, {
      level: level03,
      campaign,
      initialVehicles: ['water_tender'],
      onOpenStation: () => {},
      onConfirmDispatch: () => {},
    })
  );

  assert.match(html, /接警出动与车辆编成/);
  assert.match(html, /01:30/);
  assert.match(html, /厨房着火/);
  assert.match(html, /可能存在误报/);
  assert.match(html, /1号 水罐消防车/);
  assert.match(html, /陈锋/);
  assert.match(html, /周明/);
  assert.match(html, /确认编成出动/);
});

test('FloorPlanMiniMap renders all 6 rooms with topology and commander fog-of-war', async () => {
  const { SimulationEngine } = await viteServer.ssrLoadModule('@counterburn/sim-core');
  const { FloorPlanMiniMap } = await viteServer.ssrLoadModule('/src/components/FloorPlanMiniMap.tsx');

  const engine = new SimulationEngine(level03, 20261122);
  const commanderHtml = renderToStaticMarkup(
    React.createElement(FloorPlanMiniMap, {
      level: level03,
      truth: engine.getTruthState(),
      perceived: engine.getPerceivedState(),
      viewMode: 'commander',
      selectedRoomId: 'living_room',
      onSelectRoom: () => {},
    })
  );

  for (const room of level03.rooms) {
    assert.match(commanderHtml, new RegExp(room.name), `MiniMap should show room ${room.name}`);
  }
  assert.match(commanderHtml, /误报待查/);
  assert.match(commanderHtml, /外窗冒烟/);
  assert.match(commanderHtml, /未侦察/);
  assert.match(commanderHtml, /走廊 → 客厅 → 主卧 \/ 次卧 \/ 厨房/);

  const truthHtml = renderToStaticMarkup(
    React.createElement(FloorPlanMiniMap, {
      level: level03,
      truth: engine.getTruthState(),
      perceived: engine.getPerceivedState(),
      viewMode: 'truth',
      selectedRoomId: 'living_room',
      onSelectRoom: () => {},
    })
  );
  assert.match(truthHtml, /1200kW/);
});

test('ReplayTimeline renders What-If old vs new route four-dimension comparison table', async () => {
  const { SimulationEngine } = await viteServer.ssrLoadModule('@counterburn/sim-core');
  const { ReplayTimeline } = await viteServer.ssrLoadModule('/src/components/ReplayTimeline.tsx');

  const engine = new SimulationEngine(level03, 20261122);
  engine.advance(25);
  const oldReport = engine.getScoreReport();
  engine.branchFromTime(10);
  engine.advance(10);
  const newReport = engine.getScoreReport();

  const html = renderToStaticMarkup(
    React.createElement(ReplayTimeline, {
      level: level03,
      frames: engine.getTruthState().replayFrames,
      decisions: engine.getTruthState().decisionLog,
      checkpoints: engine.getAvailableCheckpointTimes(),
      scoreReport: newReport,
      previousRoute: {
        branchFromS: 10,
        finishedAtS: 25,
        report: oldReport,
      },
      settlementSummary: null,
      showScoreOverlay: true,
      onBranchFrom: () => {},
      onOpenStation: () => {},
      onCloseScore: () => {},
      onRestart: () => {},
    })
  );

  assert.match(html, /「如果当时」分叉路线对比/);
  assert.match(html, /分叉点 T\+10s/);
  assert.match(html, /搜救速度 \(35%\)/);
  assert.match(html, /灭火速度 \(25%\)/);
  assert.match(html, /水渍控制 \(20%\)/);
  assert.match(html, /火灾损失 \(20%\)/);
});

test('CommandPanel displays single-firefighter interior error banner and active command state', async () => {
  const { SimulationEngine } = await viteServer.ssrLoadModule('@counterburn/sim-core');
  const { CommandPanel } = await viteServer.ssrLoadModule('/src/components/CommandPanel.tsx');

  const engine = new SimulationEngine(level03, 20261122);
  const bad = engine.issueCommand({
    type: 'search_room',
    targetRoomId: 'second_bedroom',
    crewIds: ['ff_1'],
  });
  assert.equal(bad.ok, false);

  const html = renderToStaticMarkup(
    React.createElement(CommandPanel, {
      truth: engine.getTruthState(),
      selectedRoomId: 'second_bedroom',
      selectedCrewIds: ['ff_1'],
      onToggleCrew: () => {},
      onIssueCommand: () => {},
      onAbortCommand: () => {},
      lastError: bad.error ?? null,
    })
  );

  assert.match(html, /严禁单人内攻/);
  assert.match(html, /房间完整搜索法/);
});

test('M2 AudioEngine enforces Info > Ambience > Emotion priority and ducks lower buses on Info cues', async () => {
  const {
    AUDIO_DUCK_FACTOR,
    AUDIO_LAYER_BASE_GAIN,
    CounterburnAudioEngine,
  } = await viteServer.ssrLoadModule('/src/audio/AudioEngine.ts');

  assert.ok(AUDIO_LAYER_BASE_GAIN.info > AUDIO_LAYER_BASE_GAIN.ambience);
  assert.ok(AUDIO_LAYER_BASE_GAIN.ambience > AUDIO_LAYER_BASE_GAIN.emotion);
  assert.ok(AUDIO_DUCK_FACTOR.emotion < AUDIO_DUCK_FACTOR.ambience);

  const audio = new CounterburnAudioEngine();
  assert.equal(audio.isMuted(), false);
  const idleSnap = audio.getSnapshot();
  assert.equal(idleSnap.duckingActive, false);
  assert.equal(idleSnap.layerGains.info, AUDIO_LAYER_BASE_GAIN.info);

  // Triggering a radio squelch activates ducking so music/ambience never mask radio/SCBA alarms
  audio.playRadioSquelch('critical');
  const duckedSnap = audio.getSnapshot();
  assert.equal(duckedSnap.duckingActive, true);
  assert.ok(duckedSnap.layerGains.ambience < idleSnap.layerGains.ambience);
  assert.ok(duckedSnap.layerGains.emotion < idleSnap.layerGains.emotion);
  assert.equal(duckedSnap.layerGains.info, AUDIO_LAYER_BASE_GAIN.info);

  audio.setMuted(true);
  assert.equal(audio.isMuted(), true);
  audio.dispose();
});

test('M2 GLSL shaders enforce foreground smoke <=30% alpha cap, interface line, and FLIR thermal pass', async () => {
  const {
    CINEMATIC_POST_SHADER,
    FOREGROUND_SMOKE_FRAG,
    MAX_FOREGROUND_SMOKE_ALPHA,
    SMOKE_VOLUME_FRAG,
  } = await viteServer.ssrLoadModule('/src/renderer/shaders.ts');

  assert.ok(MAX_FOREGROUND_SMOKE_ALPHA <= 0.3, 'Foreground smoke cap must be <= 30%');
  assert.match(FOREGROUND_SMOKE_FRAG, /min\(0\.28,/);
  assert.match(SMOKE_VOLUME_FRAG, /uSmokeHeightRatio/);
  assert.match(SMOKE_VOLUME_FRAG, /uThermalMode/);
  assert.match(CINEMATIC_POST_SHADER.fragmentShader, /ironbow/);
  assert.match(CINEMATIC_POST_SHADER.fragmentShader, /uThermalMode/);
});

test('M2 CrossSectionView renders 2.5D camera controls, Bloom toggle, and 6-room telemetry strip', async () => {
  const { SimulationEngine } = await viteServer.ssrLoadModule('@counterburn/sim-core');
  const { CrossSectionView } = await viteServer.ssrLoadModule('/src/components/CrossSectionView.tsx');

  const engine = new SimulationEngine(level03, 20261122);
  const html = renderToStaticMarkup(
    React.createElement(CrossSectionView, {
      level: level03,
      truth: engine.getTruthState(),
      perceived: engine.getPerceivedState(),
      viewMode: 'commander',
      selectedRoomId: 'living_room',
      onSelectRoom: () => {},
    })
  );

  assert.match(html, /全景抽屉/);
  assert.match(html, /聚焦当前房/);
  assert.match(html, /横摆 ±8°/);
  assert.match(html, /Bloom 开/);
  assert.match(html, /误报待核实/);
  assert.match(html, /1\.5m 蓝色虚线/);
});

test('M3-A Multi-story Level 4 renders 6-floor elevation minimap and contextual roof-vent / security-door cards without adding new HUD panels', async () => {
  const level04Path = path.resolve(gameRoot, '../../data/levels/level04_apartment.json');
  const level04 = JSON.parse(fs.readFileSync(level04Path, 'utf-8'));
  const { SimulationEngine } = await viteServer.ssrLoadModule('@counterburn/sim-core');
  const { FloorPlanMiniMap } = await viteServer.ssrLoadModule('/src/components/FloorPlanMiniMap.tsx');
  const { CommandPanel } = await viteServer.ssrLoadModule('/src/components/CommandPanel.tsx');

  const engine = new SimulationEngine(level04, 20261122);
  const miniHtml = renderToStaticMarkup(
    React.createElement(FloorPlanMiniMap, {
      level: level04,
      truth: engine.getTruthState(),
      perceived: engine.getPerceivedState(),
      viewMode: 'commander',
      selectedRoomId: 'stair_6',
      onSelectRoom: () => {},
    })
  );
  assert.match(miniHtml, /多层立面拓扑图（6F 烟囱动线）/);
  assert.match(miniHtml, /顶层排烟天窗/);
  assert.match(miniHtml, /6F/);
  assert.match(miniHtml, /1F/);

  const cmdHtml = renderToStaticMarkup(
    React.createElement(CommandPanel, {
      truth: engine.getTruthState(),
      selectedRoomId: 'stair_6',
      selectedCrewIds: ['ff_1', 'ff_2'],
      onToggleCrew: () => {},
      onIssueCommand: () => {},
      onAbortCommand: () => {},
      lastError: null,
    })
  );
  assert.match(cmdHtml, /开启：6F 楼顶排烟天窗/);
  assert.match(cmdHtml, /破拆：1F 单元防盗门/);
});

test('M3-B StationDutyModal renders fictional rank authority, duty roster, and permanent Memorial Wall', async () => {
  const { createInitialCampaignState } = await viteServer.ssrLoadModule('@counterburn/sim-core');
  const { StationDutyModal } = await viteServer.ssrLoadModule('/src/components/StationDutyModal.tsx');

  const campaign = createInitialCampaignState();
  campaign.memorialWall.push({
    id: 'mem_test',
    name: '陈锋',
    role: '班长 / 水枪手',
    levelId: 'level04_apartment',
    levelName: '六层老住宅',
    timeOfLossS: 240,
    cause: '201 户预制楼板坍塌',
    recordedAtIso: '2026-11-22T00:00:00.000Z',
  });

  const html = renderToStaticMarkup(
    React.createElement(StationDutyModal, {
      campaign,
      levels: [level03],
      activeLevelIdx: 0,
      onToggleRest: () => {},
      onSelectLevelAndDispatch: () => {},
      onResetCampaign: () => {},
      onClose: () => {},
    })
  );

  assert.match(html, /消防站值班备勤/);
  assert.match(html, /一级现场指挥员/);
  assert.match(html, /消防站纪念墙/);
  assert.match(html, /牺牲于「六层老住宅」/);
  assert.match(html, /晋升仅扩编指挥权限，零数值膨胀/);
});
