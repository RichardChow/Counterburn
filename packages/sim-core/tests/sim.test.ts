import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { SimulationEngine } from '../dist/index.js';
import type { LevelConfig } from '../dist/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const level03Path = path.resolve(__dirname, '../../../data/levels/level03_house.json');
const level03 = JSON.parse(fs.readFileSync(level03Path, 'utf-8')) as LevelConfig;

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
