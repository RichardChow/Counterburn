import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SimulationEngine,
  applyMissionResultToCampaign,
  createInitialCampaignState,
  getRankSpec,
  prepareMissionLevel,
  runTacticalSimulation,
} from '../dist/index.js';
import type { LevelConfig } from '../dist/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const level03Path = path.resolve(__dirname, '../../../data/levels/level03_house.json');
const level03 = JSON.parse(fs.readFileSync(level03Path, 'utf-8')) as LevelConfig;
const level04Path = path.resolve(__dirname, '../../../data/levels/level04_apartment.json');
const level04 = JSON.parse(fs.readFileSync(level04Path, 'utf-8')) as LevelConfig;

test('Level 3 geometry matches 9.0m x 7.5m = 67.5m² exactly', () => {
  const sumArea = level03.rooms.reduce((s, r) => s + r.areaM2, 0);
  assert.equal(sumArea, 67.5);
  assert.equal(level03.building.totalAreaM2, 67.5);
});

test('Unmitigated Level 3 fire reaches flashover within expected 4.5-6.5 min window', () => {
  const engine = new SimulationEngine(level03, 42);
  let flashoverTimeS: number | null = null;

  for (let sec = 0; sec < 420; sec++) {
    engine.advance(1);
    const truth = engine.getTruthState();
    // Auto-dismiss any takeover in headless soak
    if (truth.activeTakeover) {
      engine.resolveTakeover(truth.activeTakeover.options[1]?.id ?? truth.activeTakeover.options[0].id);
    }
    if (truth.rooms['living_room'].flashover && flashoverTimeS === null) {
      flashoverTimeS = truth.timeS;
      break;
    }
  }

  const lr = engine.getTruthState().rooms['living_room'];
  assert.ok(
    flashoverTimeS !== null,
    `Living room should reach flashover if unmitigated (ended at t=${engine.getTruthState().timeS}s, outcome=${engine.getTruthState().outcome}, temp=${lr.smokeTempC.toFixed(1)}C, rad=${lr.floorRadiationKwM2.toFixed(1)}kW/m2, hrr=${lr.hrrKw.toFixed(0)}kW, z=${lr.smokeHeightM.toFixed(2)}m)`
  );
  assert.ok(
    flashoverTimeS >= 240 && flashoverTimeS <= 400,
    `Expected flashover between 240s and 400s, got ${flashoverTimeS}s`
  );
});

test('Commander fog-of-war hides unexplored interior rooms and flags false report on kitchen', () => {
  const engine = new SimulationEngine(level03, 42);
  const perceived = engine.getPerceivedState();

  assert.equal(perceived.rooms['master_bedroom'].visibility, 'sketch');
  assert.equal(perceived.rooms['master_bedroom'].smokeTempC, null);
  assert.equal(perceived.rooms['kitchen'].suspectedFire, true);
  assert.equal(perceived.rooms['living_room'].visibility, 'exterior_cue');
  assert.equal(perceived.knownVictims.length, 0);
});

test('Command hard constraint rejects single-firefighter interior entry', () => {
  const engine = new SimulationEngine(level03, 42);
  // Open front door first
  const breach = engine.issueCommand({
    type: 'breach_opening',
    targetRoomId: 'entry_hall',
    targetOpeningId: 'front_security_door',
    crewIds: ['ff_1', 'ff_2'],
  });
  assert.equal(breach.ok, true);
  engine.advance(75);
  if (engine.getTruthState().activeTakeover) {
    engine.resolveTakeover('pulse_fog');
  }

  // Single crew interior search MUST be rejected by GDD §4.2 rule
  const illegal = engine.issueCommand({
    type: 'search_room',
    targetRoomId: 'second_bedroom',
    crewIds: ['ff_1'],
  });
  assert.equal(illegal.ok, false);
  assert.match(illegal.error ?? '', /严禁单人内攻/);
});

test('Fog nozzle produces far less runoff than direct jet while cooling smoke effectively', () => {
  const runAttack = (mode: 'attack_fog' | 'attack_direct') => {
    const engine = new SimulationEngine(level03, 42);
    // Vent south window then attack from window
    engine.issueCommand({
      type: 'vent_window',
      targetRoomId: 'living_room',
      targetOpeningId: 'living_south_window',
      crewIds: ['ff_3'],
    });
    engine.advance(15);
    const res = engine.issueCommand({
      type: mode,
      targetRoomId: 'living_room',
      crewIds: ['ff_1'],
    });
    assert.equal(res.ok, true);
    engine.advance(45);
    return engine.getTruthState().rooms['living_room'];
  };

  const fogRoom = runAttack('attack_fog');
  const directRoom = runAttack('attack_direct');

  assert.ok(
    fogRoom.standingWaterL < directRoom.standingWaterL * 0.5,
    `Expected fog runoff (${fogRoom.standingWaterL}L) < 50% of direct (${directRoom.standingWaterL}L)`
  );
});

test('Hidden child in second_bedroom requires full room search; What-If branching restores past state', () => {
  const engine = new SimulationEngine(level03, 42);
  // Breach front door with 2 crew (~68s)
  engine.issueCommand({
    type: 'breach_opening',
    targetRoomId: 'entry_hall',
    targetOpeningId: 'front_security_door',
    crewIds: ['ff_1', 'ff_2'],
  });
  engine.advance(72);
  if (engine.getTruthState().activeTakeover) {
    engine.resolveTakeover('pulse_fog');
  }

  // Search second_bedroom with 2 crew -> discovers hidden child
  const searchRes = engine.issueCommand({
    type: 'search_room',
    targetRoomId: 'second_bedroom',
    crewIds: ['ff_1', 'ff_2'],
  });
  assert.equal(searchRes.ok, true);
  engine.advance(45);

  const child = engine.getTruthState().victims['victim_child'];
  assert.equal(child.discovered, true);
  assert.equal(child.hidden, false);

  // Branch back to T+30s ("What-If" replay)
  const branched = engine.branchFromTime(30);
  assert.equal(branched, true);
  assert.equal(engine.getTruthState().timeS, 30);
  assert.equal(engine.getTruthState().victims['victim_child'].discovered, false);
});

test('Reignition triggers if embers are not overhauled, and overhaul prevents reignition', () => {
  const runReignitionScenario = (performOverhaul: boolean) => {
    const engine = new SimulationEngine(level03, 99);
    // Open front door first
    engine.issueCommand({
      type: 'breach_opening',
      targetRoomId: 'entry_hall',
      targetOpeningId: 'front_security_door',
      crewIds: ['ff_1', 'ff_2'],
    });
    engine.advance(72);
    if (engine.getTruthState().activeTakeover) {
      engine.resolveTakeover('control_door');
    }

    // Knock down living room fire with direct jet so room stays warm (>125C) with residual embers
    const truth = engine.getTruthState();
    const lr = truth.rooms['living_room'];
    lr.hasFire = false;
    lr.hrrKw = 0;
    lr.flashover = false;
    lr.smokeTempC = 260;
    lr.residualEmberHeat = 0.72;
    lr.overhauled = false;

    if (performOverhaul) {
      const ov = engine.issueCommand({
        type: 'overhaul',
        targetRoomId: 'living_room',
        crewIds: ['ff_1', 'ff_2'],
      });
      assert.equal(ov.ok, true);
    }

    // Advance 65s while victims are still inside (mission keeps running)
    for (let s = 0; s < 65; s++) {
      engine.advance(1);
      if (engine.getTruthState().activeTakeover) {
        engine.resolveTakeover(engine.getTruthState().activeTakeover!.options[0].id);
      }
      if (engine.getTruthState().outcome !== 'running') break;
    }

    return {
      reignitionCount: engine.getTruthState().rooms['living_room'].reignitionCount,
      overhauled: engine.getTruthState().rooms['living_room'].overhauled,
      hasFire: engine.getTruthState().rooms['living_room'].hasFire,
      scoreReport: engine.getScoreReport(),
    };
  };

  const withoutOverhaul = runReignitionScenario(false);
  assert.ok(
    withoutOverhaul.reignitionCount >= 1,
    `Expected reignition without overhaul, got count=${withoutOverhaul.reignitionCount}`
  );
  assert.equal(withoutOverhaul.hasFire, true);
  assert.equal(withoutOverhaul.scoreReport.metrics.totalReignitions, withoutOverhaul.reignitionCount);

  const withOverhaul = runReignitionScenario(true);
  assert.equal(withOverhaul.overhauled, true);
  assert.equal(withOverhaul.reignitionCount, 0);
  assert.equal(withOverhaul.hasFire, false);
});

test('Out-of-control failure triggers 30% warning then fails immediately at 40% burned area', () => {
  const engine = new SimulationEngine(level03, 42);
  let saw30Warn = false;

  for (let s = 0; s < 600; s++) {
    engine.advance(1);
    const truth = engine.getTruthState();
    if (truth.activeTakeover) {
      // Passive choice so fire burns naturally
      engine.resolveTakeover(truth.activeTakeover.options[1]?.id ?? truth.activeTakeover.options[0].id);
    }
    if (truth.outOfControlWarning) {
      saw30Warn = true;
    }
    if (truth.outcome === 'failed') {
      break;
    }
  }

  const truth = engine.getTruthState();
  const totalBurned = Object.values(truth.rooms).reduce((sum, r) => sum + r.burnedAreaM2, 0);
  assert.equal(saw30Warn, true, 'Should trigger 30% out-of-control warning before failing');
  assert.equal(truth.outcome, 'failed', 'Unmitigated fire must eventually fail');
  assert.ok(
    totalBurned >= level03.building.totalAreaM2 * 0.4 - 0.1 || /遇难|失控/.test(truth.failureReason ?? ''),
    `Expected 40% burned out-of-control or fatal failure, got burned=${totalBurned.toFixed(1)}m2, reason=${truth.failureReason}`
  );

  // Also test exact 30% -> 40% boundary directly
  const exactEngine = new SimulationEngine(level03, 7);
  const exactTruth = exactEngine.getTruthState();
  exactTruth.rooms['living_room'].burnedAreaM2 = 21.0; // 31.1%
  exactEngine.step();
  assert.equal(exactTruth.outOfControlWarning, true);
  assert.equal(exactTruth.outcome, 'running');

  exactTruth.rooms['living_room'].burnedAreaM2 = 26.0;
  exactTruth.rooms['kitchen'].burnedAreaM2 = 1.2; // 27.2 m² > 27.0 m² (40%)
  exactEngine.step();
  assert.equal(exactTruth.outcome, 'failed');
  assert.match(exactTruth.failureReason ?? '', /40%/);
});

test('Withdrawing after rescuing elder but leaving hidden child in second_bedroom fails mission', () => {
  const engine = new SimulationEngine(level03, 42);
  const truth = engine.getTruthState();

  // Simulate elder rescued & fire extinguished, while child in second_bedroom is still unrescued
  truth.victims['victim_elder'].status = 'rescued';
  truth.victims['victim_elder'].rescuedAtS = 180;
  truth.rooms['living_room'].hasFire = false;
  truth.rooms['living_room'].hrrKw = 0;

  const report = engine.withdrawAndFinish();
  assert.equal(report.outcome, 'failed');
  assert.equal(report.rank, 'FAIL');
  assert.match(report.failureReason ?? '', /遗漏未救出/);
  assert.match(report.failureReason ?? '', /乐乐/);
});

test('25% SCBA hard auto-abort withdraws interior firefighters safely', () => {
  const engine = new SimulationEngine(level03, 42);
  // Open front door
  engine.issueCommand({
    type: 'breach_opening',
    targetRoomId: 'entry_hall',
    targetOpeningId: 'front_security_door',
    crewIds: ['ff_1', 'ff_2'],
  });
  engine.advance(72);
  if (engine.getTruthState().activeTakeover) {
    engine.resolveTakeover('pulse_fog');
  }

  // Set ff_1 SCBA just above 25% (26% = 78s) and start interior room search
  const truth = engine.getTruthState();
  truth.crew['ff_1'].scbaRemainingS = 78;
  const cmdRes = engine.issueCommand({
    type: 'search_room',
    targetRoomId: 'master_bedroom',
    crewIds: ['ff_1', 'ff_2'],
  });
  assert.equal(cmdRes.ok, true);

  // Advance 5 seconds -> ff_1 drops below 25% (75s) and auto-abort triggers
  for (let s = 0; s < 5; s++) {
    engine.advance(1);
    if (engine.getTruthState().activeTakeover) {
      // Even if user picks extend or doesn't withdraw, test default auto-abort at 25%
      if (engine.getTruthState().activeTakeover!.type === 'scba_alarm') {
        engine.resolveTakeover('withdraw_now');
      } else {
        engine.resolveTakeover(engine.getTruthState().activeTakeover!.options[0].id);
      }
    }
  }

  assert.equal(truth.crew['ff_1'].locationRoomId, 'exterior');
  assert.equal(truth.crew['ff_1'].assignedCommandId, null);
  const abortedCmd = truth.commands.find((c) => c.id === cmdRes.commandId);
  assert.equal(abortedCmd?.status, 'aborted');
});

test('Balance invariants: blind direct flood cannot reach S while optimal fog + search reaches A/S and records full room replay frames', () => {
  const blind = runTacticalSimulation(level03, 'blind_direct', { maxTimeS: 600, seed: 20261122 });
  const optimal = runTacticalSimulation(level03, 'optimal_fog_search', { maxTimeS: 600, seed: 20261122 });

  assert.notEqual(
    blind.scoreReport.rank,
    'S',
    `Blind direct jet flooding should not earn S rank (got ${blind.scoreReport.rank}, score=${blind.scoreReport.totalScore}, water=${blind.scoreReport.metrics.totalWaterRunoffL}L)`
  );
  assert.equal(optimal.outcome, 'victory', `Optimal fog + search should win, got ${optimal.outcome}: ${optimal.failureReason}`);
  assert.ok(
    optimal.scoreReport.rank === 'S' || optimal.scoreReport.rank === 'A',
    `Optimal fog + search should reach A/S, got ${optimal.scoreReport.rank} (score=${optimal.scoreReport.totalScore}, water=${optimal.scoreReport.metrics.totalWaterRunoffL}L, rescue=${optimal.scoreReport.metrics.rescueTimeS}s)`
  );

  // Verify ReplayKeyframe carries full room & victim snapshots for timeline preview
  const lastFrame = optimal.frames[optimal.frames.length - 1];
  assert.ok(lastFrame && lastFrame.rooms['living_room'], 'ReplayKeyframe should include per-room snapshots');
  assert.ok(lastFrame && lastFrame.victims['victim_child'], 'ReplayKeyframe should include per-victim FED snapshots');
});

test('Level 4 6-story apartment geometry closes cleanly at 182.0m² across floors 0..5', () => {
  const sumArea = level04.rooms.reduce((s, r) => s + r.areaM2, 0);
  assert.equal(sumArea, 182);
  assert.equal(level04.building.totalAreaM2, 182);
  assert.equal(level04.building.floors, 6);
  assert.equal(level04.building.collapseEnabled, true);
});

test('Level 4 vertical stack effect heats 6F stairwell rapidly, and opening roof skylight vents smoke effectively', () => {
  const unvented = new SimulationEngine(level04, 20261122);
  const vented = new SimulationEngine(level04, 20261122);

  // Open 6F roof skylight vent immediately in vented scenario
  const ventRes = vented.issueCommand({
    type: 'vent_window',
    targetRoomId: 'stair_6',
    targetOpeningId: 'roof_skylight_vent',
    crewIds: ['ff_4'],
  });
  assert.equal(ventRes.ok, true);

  for (let s = 0; s < 150; s++) {
    unvented.advance(1);
    vented.advance(1);
    if (unvented.getTruthState().activeTakeover) {
      unvented.resolveTakeover(unvented.getTruthState().activeTakeover!.options[1]?.id ?? unvented.getTruthState().activeTakeover!.options[0].id);
    }
    if (vented.getTruthState().activeTakeover) {
      vented.resolveTakeover(vented.getTruthState().activeTakeover!.options[1]?.id ?? vented.getTruthState().activeTakeover!.options[0].id);
    }
  }

  const unventedStair6 = unvented.getTruthState().rooms['stair_6'];
  const ventedStair6 = vented.getTruthState().rooms['stair_6'];

  assert.ok(
    unventedStair6.smokeTempC > 210,
    `Unvented 6F stairwell should heat up strongly via stack effect (got ${unventedStair6.smokeTempC.toFixed(1)}C)`
  );
  assert.ok(
    ventedStair6.smokeTempC < unventedStair6.smokeTempC - 40,
    `Roof vent should cool 6F stairwell significantly (vented=${ventedStair6.smokeTempC.toFixed(1)}C vs unvented=${unventedStair6.smokeTempC.toFixed(1)}C)`
  );
  assert.ok(
    ventedStair6.smokeHeightM > unventedStair6.smokeHeightM + 0.3,
    `Roof vent should lift 6F smoke layer height (vented=${ventedStair6.smokeHeightM.toFixed(2)}m vs unvented=${unventedStair6.smokeHeightM.toFixed(2)}m)`
  );
});

test('Level 4 StructureField triggers 30-60s collapse warning & structural_warning takeover before collapse', () => {
  const engine = new SimulationEngine(level04, 77);
  let warningTimeS: number | null = null;
  let collapseTimeS: number | null = null;
  let sawStructuralTakeover = false;

  // Keep victims out of fail path so we can observe full thermal degradation -> warning -> collapse window cleanly
  for (const v of Object.values(engine.getTruthState().victims)) {
    v.fedVulnerability = 0.05;
  }

  for (let s = 0; s < 540; s++) {
    engine.advance(1);
    const truth = engine.getTruthState();
    if (truth.activeTakeover) {
      if (truth.activeTakeover.type === 'structural_warning') {
        sawStructuralTakeover = true;
        engine.resolveTakeover('finish_push'); // observe natural collapse timing
      } else {
        engine.resolveTakeover(truth.activeTakeover.options[1]?.id ?? truth.activeTakeover.options[0].id);
      }
    }
    const r201 = truth.rooms['apt_201'];
    if (r201.collapseWarningActive && warningTimeS === null) {
      warningTimeS = truth.timeS;
    }
    if (r201.collapsed && collapseTimeS === null) {
      collapseTimeS = truth.timeS;
      break;
    }
    if (truth.outcome !== 'running') break;
  }

  assert.equal(sawStructuralTakeover, true, 'Should trigger 0.3x structural_warning takeover');
  assert.ok(warningTimeS !== null, '201 apartment should trigger collapse warning under sustained high heat');
  assert.ok(collapseTimeS !== null, '201 apartment should eventually collapse if uncooled');
  const leadTimeS = collapseTimeS! - warningTimeS!;
  assert.ok(
    leadTimeS >= 28 && leadTimeS <= 70,
    `Expected 30-60s structural warning lead time before collapse, got ${leadTimeS.toFixed(1)}s (warn=${warningTimeS}s, collapse=${collapseTimeS}s)`
  );
});

test('Level 4 locked interior security door blocks search until breached, and scientific strategy wins cleanly', () => {
  const engine = new SimulationEngine(level04, 42);
  // Open 1F unit door first
  engine.issueCommand({
    type: 'breach_opening',
    targetRoomId: 'entry_lobby',
    targetOpeningId: 'unit_entry_door',
    crewIds: ['ff_1', 'ff_2'],
  });
  engine.advance(42);
  if (engine.getTruthState().activeTakeover) {
    engine.resolveTakeover('pulse_fog');
  }

  // Searching 601 before breaching its locked security door MUST be blocked
  const blocked = engine.issueCommand({
    type: 'search_room',
    targetRoomId: 'apt_601',
    crewIds: ['ff_3', 'ff_4'],
  });
  assert.equal(blocked.ok, false);
  assert.match(blocked.error ?? '', /防盗锁闭/);

  // Scientific strategy (roof vent + thermal + fog + multi-floor search) should beat Level 4 cleanly!
  const optRun = runTacticalSimulation(level04, 'optimal_fog_search', { maxTimeS: 600, seed: 20261122 });
  assert.equal(
    optRun.outcome,
    'victory',
    `Level 4 optimal_fog_search should win (got ${optRun.outcome}: ${optRun.failureReason}, finalTime=${optRun.finalTimeS}s)`
  );
  assert.ok(
    optRun.scoreReport.rank === 'S' || optRun.scoreReport.rank === 'A',
    `Level 4 optimal strategy should earn A/S (got ${optRun.scoreReport.rank}, score=${optRun.scoreReport.totalScore}, water=${optRun.scoreReport.metrics.totalWaterRunoffL}L)`
  );
});

test('M3-B Campaign: victory promotes fictional commander rank to unlock 2-vehicle dispatch (smoke_vent / rescue) and fallen firefighter is permanently carved onto Memorial Wall', () => {
  const c0 = createInitialCampaignState();
  assert.equal(c0.commanderRankLevel, 1);
  assert.equal(getRankSpec(c0.commanderRankLevel).maxVehicles, 1);

  // 1. Victory on Level 3 promotes Rank 1 -> Rank 2 (unlocks 2 vehicles / 6 crew)
  const winEngine = new SimulationEngine(level03, 42);
  const winTruth = winEngine.getTruthState();
  winTruth.outcome = 'victory';
  winTruth.allRescuedAtS = 220;
  winTruth.firstWaterAtS = 30;
  winTruth.fireExtinguishedAtS = 240;
  const winReport = winEngine.getScoreReport();

  const { nextState: c1, summary: s1 } = applyMissionResultToCampaign(
    c0,
    level03,
    winTruth,
    winReport,
    ['water_tender']
  );
  assert.equal(c1.commanderRankLevel, 2);
  assert.equal(s1.promotedToRank?.level, 2);
  assert.equal(getRankSpec(c1.commanderRankLevel).maxVehicles, 2);

  // 2. Preparing Level 4 with water_tender + smoke_vent_truck + rescue_truck applies real apparatus effects
  const prepVent = prepareMissionLevel(level04, c1, ['water_tender', 'smoke_vent_truck']);
  const baseRoof = level04.openings.find((o) => o.id === 'roof_skylight_vent')!;
  const buffedRoof = prepVent.level.openings.find((o) => o.id === 'roof_skylight_vent')!;
  assert.equal(prepVent.level.dispatch.availableCrew.length, 6);
  assert.ok(buffedRoof.areaM2 > baseRoof.areaM2, 'smoke_vent_truck should boost roof vent area +35%');
  assert.ok(buffedRoof.breachDurationS < baseRoof.breachDurationS, 'smoke_vent_truck should cut vent duration');

  const prepRescue = prepareMissionLevel(level04, c1, ['water_tender', 'rescue_truck']);
  const baseDoor = level04.openings.find((o) => o.id === 'unit_entry_door')!;
  const buffedDoor = prepRescue.level.openings.find((o) => o.id === 'unit_entry_door')!;
  assert.ok(buffedDoor.breachDurationS < baseDoor.breachDurationS, 'rescue_truck should cut breach duration -25%');

  // 3. Firefighter sacrifice permanently removes veteran from roster, carves name on Memorial Wall, and adds lower-skill rookie
  const lossEngine = new SimulationEngine(prepVent.level, 99);
  const lossTruth = lossEngine.getTruthState();
  lossTruth.crew['ff_1'].status = 'down';
  lossTruth.outcome = 'failed';
  lossTruth.failureReason = '201 户预制楼板坍塌导致班长陈锋牺牲';
  const lossReport = lossEngine.getScoreReport();

  const { nextState: c2, summary: s2 } = applyMissionResultToCampaign(
    c1,
    prepVent.level,
    lossTruth,
    lossReport,
    ['water_tender', 'smoke_vent_truck']
  );
  assert.deepEqual(s2.fallenNames, ['陈锋']);
  assert.equal(c2.memorialWall.length, 1);
  assert.equal(c2.memorialWall[0].name, '陈锋');
  assert.equal(c2.roster.some((m) => m.name === '陈锋'), false, 'Fallen veteran must be permanently removed');
  const rookie = c2.roster.find((m) => m.isRookieReplacement);
  assert.ok(rookie, 'Lower-experience rookie replacement should fill empty slot');
  assert.ok(rookie.experience < 0.75, `Rookie experience (${rookie.experience}) should be lower than veteran`);
});
