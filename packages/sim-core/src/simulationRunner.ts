import { AUTO_ABORT_SCBA_RATIO } from './constants.js';
import {
  findBreachableDoorForRoom,
  findVentableOpeningForRoom,
  isBuildingEntryOpen,
} from './command/commandSystem.js';
import { SimulationEngine } from './engine.js';
import type {
  LevelConfig,
  SimulationRunSummary,
  TacticalStrategyId,
  TacticalStrategyMeta,
  TruthState,
} from './types.js';

export const TACTICAL_STRATEGIES: TacticalStrategyMeta[] = [
  {
    id: 'no_intervention',
    name: '600s 无干预自然演化',
    description: '不下达任何灭火/排烟/搜救指令，用于观察自然火势增长、烟囱效应、闪燃时刻与结构预警/失控红线。',
  },
  {
    id: 'blind_direct',
    name: '盲目直流灌水策略',
    description: '跳过侦察与喷雾控烟，直接破门破窗并以直流射流反复猛灌火场，再推进搜救。',
  },
  {
    id: 'false_report_kitchen',
    name: '轻信误报房间策略',
    description: '未做热成像核实即轻信报警人误报（第 3 关厨房 / 第 4 关 402 户），浪费首轮控温与排烟黄金窗口。',
  },
  {
    id: 'optimal_fog_search',
    name: '科学战术：热成像 + 排烟/喷雾控温 + 完整搜索',
    description: '先外围热成像排除误报，多层优先顶层排烟抑制烟囱效应，双人破门配喷雾控温，逐房完整搜索并稳妥搬运与余火清理。',
  },
  {
    id: 'reckless_vent_only',
    name: '过早破窗引氧（不控烟对照）',
    description: '开局即破开外窗但不出水压制，观察引氧助燃对火势增长与失控的影响。',
  },
];

function getIdleCrew(state: TruthState, requireScbaForInterior = false): string[] {
  return Object.values(state.crew)
    .filter((c) => {
      if (c.status === 'down' || c.assignedCommandId !== null) return false;
      if (requireScbaForInterior && c.scbaRemainingS / c.scbaCapacityS <= AUTO_ABORT_SCBA_RATIO + 0.05) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.scbaRemainingS - a.scbaRemainingS)
    .map((c) => c.id);
}

function getLowScbaIdleCrew(state: TruthState): string[] {
  return Object.values(state.crew)
    .filter(
      (c) =>
        c.status !== 'down' &&
        c.assignedCommandId === null &&
        c.scbaRemainingS / c.scbaCapacityS <= 0.34
    )
    .map((c) => c.id);
}

function hasActiveCmd(state: TruthState, type: string, roomId?: string): boolean {
  return state.commands.some(
    (c) => c.status === 'active' && c.type === type && (roomId ? c.targetRoomId === roomId : true)
  );
}

function hasCompletedOrActiveCmd(state: TruthState, type: string, roomId?: string): boolean {
  return state.commands.some(
    (c) =>
      (c.status === 'active' || c.status === 'completed') &&
      c.type === type &&
      (roomId ? c.targetRoomId === roomId : true)
  );
}

function resolveStrategyTakeover(engine: SimulationEngine, strategy: TacticalStrategyId): void {
  const ev = engine.getTruthState().activeTakeover;
  if (!ev) return;

  if (strategy === 'no_intervention' || strategy === 'reckless_vent_only') {
    if (ev.type === 'flashover_precursor') {
      engine.resolveTakeover('emergency_retreat');
    } else if (ev.type === 'structural_warning') {
      engine.resolveTakeover('finish_push'); // non-cooling passive observation
    } else if (ev.type === 'door_breach') {
      engine.resolveTakeover('control_door');
    } else if (ev.type === 'scba_alarm') {
      engine.resolveTakeover('withdraw_now');
    } else {
      engine.resolveTakeover(ev.options[ev.options.length - 1].id);
    }
    return;
  }

  if (strategy === 'blind_direct') {
    if (ev.type === 'door_breach') engine.resolveTakeover('rush_in');
    else if (ev.type === 'flashover_precursor') engine.resolveTakeover('hold_direct');
    else if (ev.type === 'structural_warning') engine.resolveTakeover('evacuate_structure');
    else if (ev.type === 'victim_critical') engine.resolveTakeover('keep_pushing');
    else if (ev.type === 'scba_alarm') engine.resolveTakeover('extend_20s');
    else engine.resolveTakeover(ev.options[0].id);
    return;
  }

  if (strategy === 'false_report_kitchen') {
    if (ev.type === 'door_breach') engine.resolveTakeover('control_door');
    else if (ev.type === 'flashover_precursor') engine.resolveTakeover('ceiling_fog_burst');
    else if (ev.type === 'structural_warning') engine.resolveTakeover('cool_structure_fog');
    else if (ev.type === 'victim_critical') engine.resolveTakeover('share_air');
    else if (ev.type === 'scba_alarm') engine.resolveTakeover('withdraw_now');
    else engine.resolveTakeover(ev.options[0].id);
    return;
  }

  // optimal_fog_search
  if (ev.type === 'door_breach') engine.resolveTakeover('pulse_fog');
  else if (ev.type === 'flashover_precursor') engine.resolveTakeover('ceiling_fog_burst');
  else if (ev.type === 'structural_warning') engine.resolveTakeover('cool_structure_fog');
  else if (ev.type === 'victim_critical') engine.resolveTakeover('share_air');
  else if (ev.type === 'scba_alarm') engine.resolveTakeover('withdraw_now');
  else engine.resolveTakeover(ev.options[0].id);
}

function stepStrategyPolicy(engine: SimulationEngine, strategy: TacticalStrategyId): void {
  const state = engine.getTruthState();
  const level = engine.level;
  if (state.outcome !== 'running') return;

  if (strategy === 'no_intervention') return;

  const primaryEntryDoor = Object.values(state.openings).find(
    (op) => op.fromRoomId === 'exterior' && op.type === 'door'
  );
  const roofVent = Object.values(state.openings).find((op) => op.type === 'roof_vent');
  const fireRoom =
    Object.values(state.rooms).find((r) => r.hasFire) ??
    Object.values(state.rooms).find((r) => r.burnedAreaM2 > 0) ??
    Object.values(state.rooms)[0];
  const fireWindow = fireRoom
    ? Object.values(state.openings).find(
        (op) =>
          op.type === 'window' &&
          (op.toRoomId === fireRoom.id || op.fromRoomId === fireRoom.id)
      )
    : undefined;
  const falseRoomId = level.dispatch.falseReportRoomId;
  const falseRoom = falseRoomId ? state.rooms[falseRoomId] : undefined;
  const entryOpen = isBuildingEntryOpen(state);

  // Swap SCBA for any low-air idle firefighter before assigning interior work
  const lowAir = getLowScbaIdleCrew(state);
  if (lowAir.length > 0 && strategy !== 'reckless_vent_only') {
    engine.issueCommand({
      type: 'swap_scba',
      targetRoomId: primaryEntryDoor?.toRoomId ?? Object.keys(state.rooms)[0],
      crewIds: lowAir,
    });
  }

  if (strategy === 'reckless_vent_only') {
    const extWindows = Object.values(state.openings).filter(
      (op) => op.type === 'window' && op.status !== 'breached' && op.status !== 'open'
    );
    for (const win of extWindows) {
      const idle = getIdleCrew(state);
      if (idle.length >= 1 && !hasActiveCmd(state, 'vent_window', win.toRoomId)) {
        engine.issueCommand({
          type: 'vent_window',
          targetRoomId: win.toRoomId,
          targetOpeningId: win.id,
          crewIds: [idle[0]],
        });
      }
    }
    return;
  }

  // Helper: assign rescue/search pair across any level's victim rooms (handles locked interior security doors!)
  const assignVictimSearchAndRescue = (useDragForImmobile: boolean) => {
    const victims = Object.values(state.victims)
      .filter((v) => v.status !== 'rescued' && v.status !== 'dead')
      .sort((a, b) => b.fed - a.fed);

    for (const v of victims) {
      const vRoom = state.rooms[v.roomId];
      if (!vRoom) continue;
      const lockedDoor = findBreachableDoorForRoom(state, vRoom.id);
      const isRoomSecurityLocked =
        lockedDoor &&
        lockedDoor.type === 'interior_door' &&
        lockedDoor.status === 'locked' &&
        (lockedDoor.toRoomId === vRoom.id || lockedDoor.fromRoomId === vRoom.id);

      const idle = getIdleCrew(state, true);
      if (idle.length < 2) return;

      if (isRoomSecurityLocked) {
        if (!hasActiveCmd(state, 'breach_opening', vRoom.id)) {
          engine.issueCommand({
            type: 'breach_opening',
            targetRoomId: vRoom.id,
            targetOpeningId: lockedDoor.id,
            crewIds: idle.slice(0, 2),
          });
        }
        continue;
      }

      if (!vRoom.searched && !v.discovered) {
        if (!hasActiveCmd(state, 'search_room', vRoom.id)) {
          engine.issueCommand({
            type: 'search_room',
            targetRoomId: vRoom.id,
            crewIds: idle.slice(0, 2),
          });
        }
        continue;
      }

      if (v.discovered) {
        const rescueType =
          useDragForImmobile && v.mobility === 'immobile' ? 'rescue_drag' : 'rescue_carry';
        if (
          !hasActiveCmd(state, 'rescue_carry', vRoom.id) &&
          !hasActiveCmd(state, 'rescue_drag', vRoom.id)
        ) {
          engine.issueCommand({
            type: rescueType,
            targetRoomId: vRoom.id,
            targetVictimId: v.id,
            crewIds: idle.slice(0, 2),
          });
        }
      }
    }
  };

  if (strategy === 'blind_direct') {
    if (
      primaryEntryDoor &&
      primaryEntryDoor.status !== 'breached' &&
      primaryEntryDoor.status !== 'open' &&
      !hasActiveCmd(state, 'breach_opening', primaryEntryDoor.toRoomId)
    ) {
      const idle = getIdleCrew(state);
      if (idle.length >= 2) {
        engine.issueCommand({
          type: 'breach_opening',
          targetRoomId: primaryEntryDoor.toRoomId,
          targetOpeningId: primaryEntryDoor.id,
          crewIds: idle.slice(0, 2),
        });
      }
    }
    if (
      fireWindow &&
      fireWindow.status !== 'breached' &&
      !hasActiveCmd(state, 'vent_window', fireRoom.id)
    ) {
      const idle = getIdleCrew(state);
      if (idle.length >= 1) {
        engine.issueCommand({
          type: 'vent_window',
          targetRoomId: fireRoom.id,
          targetOpeningId: fireWindow.id,
          crewIds: [idle[0]],
        });
      }
    }

    if (
      !entryOpen &&
      fireWindow?.status === 'breached' &&
      fireRoom?.hasFire &&
      !hasActiveCmd(state, 'attack_direct', fireRoom.id)
    ) {
      const idle = getIdleCrew(state);
      if (idle.length >= 1) {
        engine.issueCommand({
          type: 'attack_direct',
          targetRoomId: fireRoom.id,
          crewIds: [idle[0]],
        });
      }
    }

    if (!entryOpen) return;

    if (fireRoom?.hasFire && !hasActiveCmd(state, 'attack_direct', fireRoom.id)) {
      const interiorIdle = getIdleCrew(state, true);
      if (interiorIdle.length >= 2) {
        engine.issueCommand({
          type: 'attack_direct',
          targetRoomId: fireRoom.id,
          crewIds: interiorIdle.slice(0, 2),
        });
      }
    }
    assignVictimSearchAndRescue(true);
    return;
  }

  if (strategy === 'false_report_kitchen') {
    if (
      primaryEntryDoor &&
      primaryEntryDoor.status !== 'breached' &&
      primaryEntryDoor.status !== 'open' &&
      !hasActiveCmd(state, 'breach_opening', primaryEntryDoor.toRoomId)
    ) {
      const idle = getIdleCrew(state);
      if (idle.length >= 2) {
        engine.issueCommand({
          type: 'breach_opening',
          targetRoomId: primaryEntryDoor.toRoomId,
          targetOpeningId: primaryEntryDoor.id,
          crewIds: idle.slice(0, 2),
        });
      }
    }
    if (!entryOpen) return;

    if (falseRoom && !hasCompletedOrActiveCmd(state, 'attack_direct', falseRoom.id)) {
      const interiorIdle = getIdleCrew(state, true);
      if (interiorIdle.length >= 2) {
        engine.issueCommand({
          type: 'attack_direct',
          targetRoomId: falseRoom.id,
          crewIds: interiorIdle.slice(0, 2),
        });
      }
    }
    if (falseRoom && !falseRoom.searched && !hasActiveCmd(state, 'search_room', falseRoom.id)) {
      const interiorIdle = getIdleCrew(state, true);
      if (interiorIdle.length >= 2) {
        engine.issueCommand({
          type: 'search_room',
          targetRoomId: falseRoom.id,
          crewIds: interiorIdle.slice(0, 2),
        });
      }
    }

    if (falseRoom && !falseRoom.searched) return;

    if (
      fireRoom?.hasFire &&
      !hasActiveCmd(state, 'attack_fog', fireRoom.id) &&
      !hasActiveCmd(state, 'attack_direct', fireRoom.id)
    ) {
      const interiorIdle = getIdleCrew(state, true);
      if (interiorIdle.length >= 2) {
        engine.issueCommand({
          type: fireRoom.smokeTempC > 420 ? 'attack_fog' : 'attack_direct',
          targetRoomId: fireRoom.id,
          crewIds: interiorIdle.slice(0, 2),
        });
      }
    }
    assignVictimSearchAndRescue(false);
    return;
  }

  // optimal_fog_search: disciplined scientific command (works on both Level 3 & Level 4!)
  if (
    primaryEntryDoor &&
    primaryEntryDoor.status !== 'breached' &&
    primaryEntryDoor.status !== 'open' &&
    !hasActiveCmd(state, 'breach_opening', primaryEntryDoor.toRoomId)
  ) {
    const idle = getIdleCrew(state);
    if (idle.length >= 2) {
      engine.issueCommand({
        type: 'breach_opening',
        targetRoomId: primaryEntryDoor.toRoomId,
        targetOpeningId: primaryEntryDoor.id,
        crewIds: idle.slice(0, 2),
      });
    }
  }

  // Multi-story priority: open roof skylight vent immediately to break stairwell stack effect!
  if (
    roofVent &&
    roofVent.status !== 'breached' &&
    roofVent.status !== 'open' &&
    !hasActiveCmd(state, 'vent_window', roofVent.toRoomId)
  ) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'vent_window',
        targetRoomId: roofVent.toRoomId,
        targetOpeningId: roofVent.id,
        crewIds: [idle[0]],
      });
    }
  }

  if (!state.thermalReconUsed && !hasActiveCmd(state, 'recon_thermal')) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'recon_thermal',
        targetRoomId: fireRoom.id,
        crewIds: [idle[0]],
      });
    }
  }

  // Single-story or fire window cooling before entry opens
  if (
    fireWindow &&
    fireWindow.status !== 'breached' &&
    !hasActiveCmd(state, 'vent_window', fireRoom.id)
  ) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'vent_window',
        targetRoomId: fireRoom.id,
        targetOpeningId: fireWindow.id,
        crewIds: [idle[0]],
      });
    }
  }

  if (
    !entryOpen &&
    fireWindow?.status === 'breached' &&
    fireRoom?.hasFire &&
    !hasActiveCmd(state, 'attack_fog', fireRoom.id)
  ) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'attack_fog',
        targetRoomId: fireRoom.id,
        crewIds: [idle[0]],
      });
    }
  }

  if (
    !entryOpen &&
    state.thermalReconUsed &&
    !state.informantInterviewed &&
    !hasActiveCmd(state, 'recon_informant')
  ) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'recon_informant',
        targetRoomId: primaryEntryDoor?.toRoomId ?? fireRoom.id,
        crewIds: [idle[0]],
      });
    }
  }

  if (!entryOpen) return;

  // Interior Phase:
  // If level has >= 6 crew, assign fire cooling first on burning room AND rescue teams in parallel!
  const anyFireActive = Object.values(state.rooms).some((r) => r.hasFire);
  const activeFireRoom = Object.values(state.rooms).find((r) => r.hasFire);

  // Prioritize victim search & rescue pair
  assignVictimSearchAndRescue(false);

  // Assign fire suppression / overhaul pair
  const isAttacking =
    hasActiveCmd(state, 'attack_fog') ||
    hasActiveCmd(state, 'attack_direct') ||
    hasActiveCmd(state, 'overhaul');
  if (!isAttacking) {
    const idleForFire = getIdleCrew(state, true);
    if (idleForFire.length >= 2) {
      if (anyFireActive && activeFireRoom) {
        engine.issueCommand({
          type: 'attack_fog',
          targetRoomId: activeFireRoom.id,
          crewIds: idleForFire.slice(0, 2),
        });
      } else if (fireRoom && !fireRoom.hasFire && !fireRoom.overhauled && fireRoom.residualEmberHeat > 0.35) {
        engine.issueCommand({
          type: 'overhaul',
          targetRoomId: fireRoom.id,
          crewIds: idleForFire.slice(0, 2),
        });
      }
    }
  }

  // Fallback vent check if needed
  void findVentableOpeningForRoom;
}

/**
 * Headless simulation runner reused by both apps/editor and balance scripts.
 * Zero duplicated physics: runs SimulationEngine directly at 10 Hz.
 */
export function runTacticalSimulation(
  level: LevelConfig,
  strategy: TacticalStrategyId,
  options?: { maxTimeS?: number; seed?: number }
): SimulationRunSummary {
  const maxTimeS = options?.maxTimeS ?? 600;
  const seed = options?.seed ?? 20261122;
  const engine = new SimulationEngine(level, seed);

  let flashoverTimeS: number | null = null;
  let warn30TimeS: number | null = null;
  let fail40TimeS: number | null = null;

  const warnThresholdM2 = level.building.totalAreaM2 * level.benchmarks.outOfControlWarnRatio;
  const failThresholdM2 = level.building.totalAreaM2 * level.benchmarks.outOfControlRatio;

  for (let sec = 0; sec < maxTimeS; sec++) {
    const truth = engine.getTruthState();
    if (truth.outcome !== 'running') break;

    if (truth.activeTakeover) {
      resolveStrategyTakeover(engine, strategy);
    }
    stepStrategyPolicy(engine, strategy);

    engine.advance(1);

    const after = engine.getTruthState();
    if (after.activeTakeover) {
      resolveStrategyTakeover(engine, strategy);
    }

    if (flashoverTimeS === null && Object.values(after.rooms).some((r) => r.flashover)) {
      flashoverTimeS = Math.round(after.timeS);
    }
    const burnedM2 = Object.values(after.rooms).reduce((s, r) => s + r.burnedAreaM2, 0);
    if (warn30TimeS === null && burnedM2 >= warnThresholdM2) {
      warn30TimeS = Math.round(after.timeS);
    }
    if (fail40TimeS === null && burnedM2 >= failThresholdM2) {
      fail40TimeS = Math.round(after.timeS);
    }
  }

  const finalTruth = engine.getTruthState();
  const frames = finalTruth.replayFrames;
  const peakHrrKw = frames.length > 0 ? Math.max(...frames.map((f) => f.totalHrrKw)) : 0;
  const peakSmokeTempC = frames.length > 0 ? Math.max(...frames.map((f) => f.maxSmokeTempC)) : 0;
  const minSmokeHeightM =
    frames.length > 0 ? Math.min(...frames.map((f) => f.minSmokeHeightM)) : level.building.ceilingHeightM;
  const maxVictimFed = Math.max(
    0,
    ...Object.values(finalTruth.victims).map((v) => Number(v.fed.toFixed(3)))
  );

  const meta = TACTICAL_STRATEGIES.find((s) => s.id === strategy);

  return {
    strategy,
    strategyName: meta?.name ?? strategy,
    seed,
    finalTimeS: Math.round(finalTruth.timeS),
    outcome: finalTruth.outcome,
    failureReason: finalTruth.failureReason,
    flashoverTimeS,
    warn30TimeS,
    fail40TimeS,
    peakHrrKw,
    peakSmokeTempC,
    minSmokeHeightM,
    maxVictimFed,
    scoreReport: engine.getScoreReport(),
    frames: JSON.parse(JSON.stringify(frames)),
    decisions: JSON.parse(JSON.stringify(finalTruth.decisionLog)),
    finalRooms: JSON.parse(JSON.stringify(finalTruth.rooms)),
    finalVictims: JSON.parse(JSON.stringify(finalTruth.victims)),
  };
}
