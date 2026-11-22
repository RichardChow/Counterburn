import { SIM_DT } from './constants.js';
import { abortCommand, issueCommand, stepCommands } from './command/commandSystem.js';
import {
  createInitialPerceivedState,
  enqueueRadio,
  updatePerceivedState,
} from './command/fogOfWar.js';
import { checkTakeoverTriggers, resolveTakeoverChoice } from './command/takeover.js';
import { stepFireField } from './physics/fireField.js';
import { stepHumanField } from './physics/humanField.js';
import { stepSmokeField } from './physics/smokeField.js';
import { stepStructureField } from './physics/structureField.js';
import { stepWaterField } from './physics/waterField.js';
import {
  buildScoreReport,
  evaluateMissionOutcome,
  finishAndWithdraw,
} from './scoring/scoring.js';
import type {
  CommandRequest,
  CommandResult,
  CrewMemberState,
  EngineSnapshot,
  LevelConfig,
  OpeningState,
  PerceivedState,
  ReplayKeyframe,
  RoomState,
  ScoreReport,
  TruthState,
  VictimState,
} from './types.js';

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

/**
 * Deterministic 10 Hz Simulation Engine for Counterburn.
 * - Zero rendering/DOM dependencies
 * - Strict TruthState vs PerceivedState boundary
 * - Built-in keyframe recording & "What-If" timeline branching
 */
export class SimulationEngine {
  readonly level: LevelConfig;
  private truth: TruthState;
  private perceived: PerceivedState;
  /** Periodic full snapshots (every 10s) enabling instant What-If branching from replay */
  private branchCheckpoints: Map<number, EngineSnapshot> = new Map();

  constructor(level: LevelConfig, seed = 20261122) {
    this.level = level;
    this.truth = this.createInitialTruthState(level, seed);
    this.perceived = createInitialPerceivedState(this.truth, level);
    this.recordKeyframe();
    this.saveCheckpoint();
  }

  private createInitialTruthState(level: LevelConfig, seed: number): TruthState {
    const rooms: Record<string, RoomState> = {};
    for (const r of level.rooms) {
      const fs = r.fireSource;
      rooms[r.id] = {
        id: r.id,
        name: r.name,
        floorIndex: r.floorIndex ?? 0,
        isStairwell: Boolean(r.isStairwell),
        structuralEnduranceS: r.structuralEnduranceS ?? 180,
        areaM2: r.areaM2,
        ceilingHeightM: level.building.ceilingHeightM,
        valueFactor: r.valueFactor,
        hasFire: Boolean(fs),
        fireTimeS: fs?.initialFireTimeS ?? 0,
        alphaKwPerS2: fs?.alphaKwPerS2 ?? 0.012,
        hrrKw: fs?.initialHrrKw ?? 0,
        maxHrrKw: r.maxHrrKw,
        fuelRemainingKg: r.initialFuelKg,
        burnedAreaM2: fs?.initialBurnedAreaM2 ?? 0,
        floorRadiationKwM2: 0,
        flashover: false,
        overhauled: false,
        residualEmberHeat: fs ? 0.35 : 0,
        reignitionCount: 0,
        smokeTempC: r.initialSmokeTempC,
        smokeHeightM: r.initialSmokeHeightM,
        coPpm: r.initialCoPpm,
        visibilityM: 6,
        structuralIntegrity: 1.0,
        collapseWarningActive: false,
        collapsed: false,
        activeNozzleMode: null,
        activeWaterFlowLPerS: 0,
        standingWaterL: 0,
        waterDepthMm: 0,
        waterDamageScore: 0,
        searched: false,
        exteriorVisible: r.exteriorVisible,
      };
    }

    const openings: Record<string, OpeningState> = {};
    for (const o of level.openings) {
      openings[o.id] = {
        id: o.id,
        name: o.name,
        type: o.type,
        fromRoomId: o.fromRoomId,
        toRoomId: o.toRoomId,
        areaM2: o.areaM2,
        status: o.initialState,
        breachDurationS: o.breachDurationS,
      };
    }

    const victims: Record<string, VictimState> = {};
    for (const v of level.victims) {
      victims[v.id] = {
        id: v.id,
        name: v.name,
        roomId: v.roomId,
        fed: v.initialFed,
        fedVulnerability: v.fedVulnerability,
        mobility: v.mobility,
        hidden: v.hidden,
        discovered: false,
        respondsToCall: v.respondsToCall,
        status: v.initialFed >= 0.3 || v.mobility === 'immobile' ? 'incapacitated' : 'normal',
        secondaryInjury: false,
        rescuedAtS: null,
        diedAtS: null,
        note: v.note,
      };
    }

    const crew: Record<string, CrewMemberState> = {};
    for (const c of level.dispatch.availableCrew) {
      crew[c.id] = {
        id: c.id,
        name: c.name,
        role: c.role,
        experience: c.experience,
        locationRoomId: 'exterior',
        scbaRemainingS: c.scbaCapacityS,
        scbaCapacityS: c.scbaCapacityS,
        heatStress: 0,
        status: 'idle',
        assignedCommandId: null,
        scbaAlarmTriggered: false,
      };
    }

    const state: TruthState = {
      levelId: level.id,
      tick: 0,
      timeS: 0,
      prngState: seed >>> 0,
      outcome: 'running',
      failureReason: null,
      outOfControlWarning: false,
      firstWaterAtS: null,
      allRescuedAtS: null,
      fireExtinguishedAtS: null,
      informantInterviewed: false,
      thermalReconUsed: false,
      rooms,
      openings,
      victims,
      crew,
      commands: [],
      radioQueue: [],
      activeTakeover: null,
      triggeredTakeoverKeys: [],
      decisionLog: [
        {
          timeS: 0,
          kind: 'event',
          label: '首车到场',
          detail: level.dispatch.falseReportMessage ?? '首车已抵达火场外围，等待指挥员侦察与部署。',
        },
      ],
      replayFrames: [],
    };

    enqueueRadio(
      state,
      level,
      '119 指挥中心',
      level.dispatch.falseReportMessage ?? '首车到场，请立即展开侦察。',
      'warning',
      undefined,
      true
    );

    return state;
  }

  /** Advance simulation by exactly 1 fixed tick (0.1s) */
  step(): void {
    if (this.truth.outcome !== 'running') return;

    this.truth.tick += 1;
    this.truth.timeS = Number((this.truth.tick * SIM_DT).toFixed(2));

    // 1. WaterField -> 2. FireField -> 3. SmokeField -> 4. StructureField -> 5. HumanField
    const coolingByRoom = stepWaterField(this.truth, SIM_DT);
    stepFireField(this.truth, coolingByRoom, SIM_DT);
    stepSmokeField(this.truth, coolingByRoom, SIM_DT);
    stepStructureField(this.truth, this.level, SIM_DT);
    stepHumanField(this.truth, SIM_DT);

    // 6. Command execution & 0.3x Takeover checks
    stepCommands(this.truth, this.level, SIM_DT);
    checkTakeoverTriggers(this.truth);

    // 7. Fog-of-war delayed projection (Truth -> Perceived)
    updatePerceivedState(this.truth, this.perceived, this.level);

    // 8. Mission failure / victory check
    evaluateMissionOutcome(this.truth, this.level);

    // 9. Record 1 Hz replay keyframe & 10s What-If checkpoint
    if (this.truth.tick % 10 === 0) {
      this.recordKeyframe();
    }
    if (this.truth.tick % 100 === 0) {
      this.saveCheckpoint();
    }
  }

  /** Advance simulation by N seconds (useful for headless tests & fast-forward) */
  advance(seconds: number): void {
    const steps = Math.max(0, Math.round(seconds / SIM_DT));
    for (let i = 0; i < steps; i++) {
      if (this.truth.outcome !== 'running') break;
      this.step();
    }
  }

  issueCommand(req: CommandRequest): CommandResult {
    const res = issueCommand(this.truth, this.level, req);
    if (res.ok) {
      updatePerceivedState(this.truth, this.perceived, this.level);
    }
    return res;
  }

  abortCommand(commandId: string): boolean {
    const ok = abortCommand(this.truth, this.level, commandId);
    if (ok) {
      updatePerceivedState(this.truth, this.perceived, this.level);
    }
    return ok;
  }

  resolveTakeover(optionId: string): boolean {
    const ok = resolveTakeoverChoice(this.truth, this.level, optionId);
    if (ok) {
      updatePerceivedState(this.truth, this.perceived, this.level);
    }
    return ok;
  }

  withdrawAndFinish(): ScoreReport {
    finishAndWithdraw(this.truth);
    return this.getScoreReport();
  }

  getTruthState(): TruthState {
    return this.truth;
  }

  getPerceivedState(): PerceivedState {
    return this.perceived;
  }

  getScoreReport(): ScoreReport {
    return buildScoreReport(this.truth, this.level);
  }

  exportSnapshot(): EngineSnapshot {
    return {
      version: 1,
      truth: deepClone(this.truth),
      perceived: deepClone(this.perceived),
    };
  }

  restoreSnapshot(snapshot: EngineSnapshot): void {
    this.truth = deepClone(snapshot.truth);
    this.perceived = deepClone(snapshot.perceived);
  }

  /**
   * "What-If" Replay Branching (GDD §3.5 / §9.1):
   * Rewinds the simulation to the nearest recorded checkpoint <= targetTimeS
   * so the player can replay from a missed golden window!
   */
  branchFromTime(targetTimeS: number): boolean {
    let bestTime = -1;
    for (const t of this.branchCheckpoints.keys()) {
      if (t <= targetTimeS && t > bestTime) {
        bestTime = t;
      }
    }
    if (bestTime < 0) return false;
    const snap = this.branchCheckpoints.get(bestTime);
    if (!snap) return false;
    this.restoreSnapshot(snap);
    // Drop checkpoints strictly after branch point
    for (const t of Array.from(this.branchCheckpoints.keys())) {
      if (t > bestTime) this.branchCheckpoints.delete(t);
    }
    this.truth.decisionLog.push({
      timeS: this.truth.timeS,
      kind: 'event',
      label: `「如果当时」分叉推演`,
      detail: `已回溯至 T+${Math.round(this.truth.timeS)}s，从该决策点重新指挥。`,
    });
    return true;
  }

  getAvailableCheckpointTimes(): number[] {
    return Array.from(this.branchCheckpoints.keys()).sort((a, b) => a - b);
  }

  private recordKeyframe(): void {
    const rooms = Object.values(this.truth.rooms);
    const roomSnapshots: ReplayKeyframe['rooms'] = {};
    for (const r of rooms) {
      roomSnapshots[r.id] = {
        roomId: r.id,
        hrrKw: Math.round(r.hrrKw),
        smokeTempC: Math.round(r.smokeTempC),
        smokeHeightM: Number(r.smokeHeightM.toFixed(2)),
        standingWaterL: Number(r.standingWaterL.toFixed(1)),
        waterDepthMm: Number(r.waterDepthMm.toFixed(1)),
        burnedAreaM2: Number(r.burnedAreaM2.toFixed(1)),
        flashover: r.flashover,
        hasFire: r.hasFire,
      };
    }

    const victimSnapshots: ReplayKeyframe['victims'] = {};
    for (const v of Object.values(this.truth.victims)) {
      victimSnapshots[v.id] = {
        victimId: v.id,
        name: v.name,
        roomId: v.roomId,
        fed: Number(v.fed.toFixed(3)),
        status: v.status,
      };
    }

    const frame: ReplayKeyframe = {
      timeS: Math.round(this.truth.timeS),
      totalHrrKw: Math.round(rooms.reduce((s, r) => s + r.hrrKw, 0)),
      maxSmokeTempC: Math.round(Math.max(...rooms.map((r) => r.smokeTempC))),
      minSmokeHeightM: Number(Math.min(...rooms.map((r) => r.smokeHeightM)).toFixed(2)),
      totalBurnedAreaM2: Number(rooms.reduce((s, r) => s + r.burnedAreaM2, 0).toFixed(1)),
      totalWaterRunoffL: Number(rooms.reduce((s, r) => s + r.standingWaterL, 0).toFixed(1)),
      flashoverRooms: rooms.filter((r) => r.flashover).map((r) => r.id),
      rescuedCount: Object.values(this.truth.victims).filter((v) => v.status === 'rescued').length,
      rooms: roomSnapshots,
      victims: victimSnapshots,
    };
    this.truth.replayFrames.push(frame);
  }

  private saveCheckpoint(): void {
    const t = Math.round(this.truth.timeS);
    this.branchCheckpoints.set(t, this.exportSnapshot());
  }
}
