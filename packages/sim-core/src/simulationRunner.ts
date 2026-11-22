import { AUTO_ABORT_SCBA_RATIO } from './constants.js';
import { isBuildingEntryOpen } from './command/commandSystem.js';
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
    description: '不下达任何灭火/排烟/搜救指令，用于观察自然火势增长、闪燃时刻与 30%/40% 失控红线。',
  },
  {
    id: 'blind_direct',
    name: '盲目直流灌水策略',
    description: '跳过侦察与喷雾控烟，直接破门破窗并以直流射流反复猛灌火场，再推进搜救。',
  },
  {
    id: 'false_report_kitchen',
    name: '轻信厨房误报策略',
    description: '未做热成像核实即轻信报警人「厨房起火」，先对厨房展开进攻与排查，延误客厅控温黄金窗口。',
  },
  {
    id: 'optimal_fog_search',
    name: '科学战术：热成像 + 喷雾控烟 + 完整搜索',
    description: '先外围热成像排除误报，双人破门配合窗口喷雾压温，入室后完整搜索主卧/次卧并稳妥搬运，精准灭火与余火清理。',
  },
  {
    id: 'reckless_vent_only',
    name: '过早破窗引氧（不控烟对照）',
    description: '开局即破开客厅南窗与主卧外窗但不出水压制，观察引氧助燃对闪燃提前与失控的影响。',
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
    // Choose non-cooling / non-watering option so passive fire dynamics remain unperturbed
    if (ev.type === 'flashover_precursor') {
      engine.resolveTakeover('emergency_retreat');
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
    else if (ev.type === 'victim_critical') engine.resolveTakeover('keep_pushing');
    else if (ev.type === 'scba_alarm') engine.resolveTakeover('extend_20s');
    else engine.resolveTakeover(ev.options[0].id);
    return;
  }

  if (strategy === 'false_report_kitchen') {
    if (ev.type === 'door_breach') engine.resolveTakeover('control_door');
    else if (ev.type === 'flashover_precursor') engine.resolveTakeover('ceiling_fog_burst');
    else if (ev.type === 'victim_critical') engine.resolveTakeover('share_air');
    else if (ev.type === 'scba_alarm') engine.resolveTakeover('withdraw_now');
    else engine.resolveTakeover(ev.options[0].id);
    return;
  }

  // optimal_fog_search
  if (ev.type === 'door_breach') engine.resolveTakeover('pulse_fog');
  else if (ev.type === 'flashover_precursor') engine.resolveTakeover('ceiling_fog_burst');
  else if (ev.type === 'victim_critical') engine.resolveTakeover('share_air');
  else if (ev.type === 'scba_alarm') engine.resolveTakeover('withdraw_now');
  else engine.resolveTakeover(ev.options[0].id);
}

function stepStrategyPolicy(engine: SimulationEngine, strategy: TacticalStrategyId): void {
  const state = engine.getTruthState();
  if (state.outcome !== 'running') return;

  if (strategy === 'no_intervention') return;

  // Swap SCBA for any low-air idle firefighter before assigning interior work
  const lowAir = getLowScbaIdleCrew(state);
  if (lowAir.length > 0 && strategy !== 'reckless_vent_only') {
    engine.issueCommand({
      type: 'swap_scba',
      targetRoomId: 'entry_hall',
      crewIds: lowAir,
    });
  }

  const frontDoor = state.openings['front_security_door'];
  const southWin = state.openings['living_south_window'];
  const masterWin = state.openings['master_east_window'];
  const entryOpen = isBuildingEntryOpen(state);
  const living = state.rooms['living_room'];
  const master = state.rooms['master_bedroom'];
  const second = state.rooms['second_bedroom'];
  const kitchen = state.rooms['kitchen'];
  const elder = state.victims['victim_elder'];
  const child = state.victims['victim_child'];

  if (strategy === 'reckless_vent_only') {
    const idle = getIdleCrew(state);
    if (southWin && southWin.status !== 'breached' && !hasActiveCmd(state, 'vent_window', 'living_room') && idle.length >= 1) {
      engine.issueCommand({
        type: 'vent_window',
        targetRoomId: 'living_room',
        targetOpeningId: 'living_south_window',
        crewIds: [idle[0]],
      });
    }
    const idle2 = getIdleCrew(state);
    if (masterWin && masterWin.status !== 'breached' && !hasActiveCmd(state, 'vent_window', 'master_bedroom') && idle2.length >= 1) {
      engine.issueCommand({
        type: 'vent_window',
        targetRoomId: 'master_bedroom',
        targetOpeningId: 'master_east_window',
        crewIds: [idle2[0]],
      });
    }
    return;
  }

  if (strategy === 'blind_direct') {
    // 1. Immediately breach front door (2 crew) & break south window (1 crew)
    if (frontDoor && frontDoor.status !== 'breached' && !hasActiveCmd(state, 'breach_opening')) {
      const idle = getIdleCrew(state);
      if (idle.length >= 2) {
        engine.issueCommand({
          type: 'breach_opening',
          targetRoomId: 'entry_hall',
          targetOpeningId: 'front_security_door',
          crewIds: idle.slice(0, 2),
        });
      }
    }
    if (southWin && southWin.status !== 'breached' && !hasActiveCmd(state, 'vent_window', 'living_room')) {
      const idle = getIdleCrew(state);
      if (idle.length >= 1) {
        engine.issueCommand({
          type: 'vent_window',
          targetRoomId: 'living_room',
          targetOpeningId: 'living_south_window',
          crewIds: [idle[0]],
        });
      }
    }

    // 2. Blast direct jet through window before entry is open
    if (!entryOpen && southWin?.status === 'breached' && living?.hasFire && !hasActiveCmd(state, 'attack_direct', 'living_room')) {
      const idle = getIdleCrew(state);
      if (idle.length >= 1) {
        engine.issueCommand({
          type: 'attack_direct',
          targetRoomId: 'living_room',
          crewIds: [idle[0]],
        });
      }
    }

    if (!entryOpen) return;

    // 3. Keep blasting direct jet on living room whenever fire is active (creates heavy runoff!)
    if (living?.hasFire && !hasActiveCmd(state, 'attack_direct', 'living_room')) {
      const interiorIdle = getIdleCrew(state, true);
      if (interiorIdle.length >= 2) {
        engine.issueCommand({
          type: 'attack_direct',
          targetRoomId: 'living_room',
          crewIds: interiorIdle.slice(0, 2),
        });
      }
    }

    // 4. Search & rescue victims using remaining interior pair
    const interiorIdle = getIdleCrew(state, true);
    if (interiorIdle.length >= 2) {
      if (master && !master.searched && !hasActiveCmd(state, 'search_room', 'master_bedroom')) {
        engine.issueCommand({ type: 'search_room', targetRoomId: 'master_bedroom', crewIds: interiorIdle.slice(0, 2) });
      } else if (elder && elder.discovered && elder.status !== 'rescued' && !hasActiveCmd(state, 'rescue_drag', 'master_bedroom')) {
        engine.issueCommand({ type: 'rescue_drag', targetRoomId: 'master_bedroom', targetVictimId: elder.id, crewIds: interiorIdle.slice(0, 2) });
      } else if (second && !second.searched && !hasActiveCmd(state, 'search_room', 'second_bedroom')) {
        engine.issueCommand({ type: 'search_room', targetRoomId: 'second_bedroom', crewIds: interiorIdle.slice(0, 2) });
      } else if (child && child.discovered && child.status !== 'rescued' && !hasActiveCmd(state, 'rescue_carry', 'second_bedroom')) {
        engine.issueCommand({ type: 'rescue_carry', targetRoomId: 'second_bedroom', targetVictimId: child.id, crewIds: interiorIdle.slice(0, 2) });
      }
    }
    return;
  }

  if (strategy === 'false_report_kitchen') {
    // Trusts false report: breaches front door without thermal recon, attacks & searches kitchen first!
    if (frontDoor && frontDoor.status !== 'breached' && !hasActiveCmd(state, 'breach_opening')) {
      const idle = getIdleCrew(state);
      if (idle.length >= 2) {
        engine.issueCommand({
          type: 'breach_opening',
          targetRoomId: 'entry_hall',
          targetOpeningId: 'front_security_door',
          crewIds: idle.slice(0, 2),
        });
      }
    }
    if (!entryOpen) return;

    // First wastes a full direct attack + search on kitchen because of false report!
    if (kitchen && !hasCompletedOrActiveCmd(state, 'attack_direct', 'kitchen')) {
      const interiorIdle = getIdleCrew(state, true);
      if (interiorIdle.length >= 2) {
        engine.issueCommand({ type: 'attack_direct', targetRoomId: 'kitchen', crewIds: interiorIdle.slice(0, 2) });
      }
    }
    if (kitchen && !kitchen.searched && !hasActiveCmd(state, 'search_room', 'kitchen')) {
      const interiorIdle = getIdleCrew(state, true);
      if (interiorIdle.length >= 2) {
        engine.issueCommand({ type: 'search_room', targetRoomId: 'kitchen', crewIds: interiorIdle.slice(0, 2) });
      }
    }

    // Only after kitchen search finishes does commander realize fire is in living_room
    if (!kitchen?.searched) return;

    if (living?.hasFire && !hasActiveCmd(state, 'attack_fog', 'living_room') && !hasActiveCmd(state, 'attack_direct', 'living_room')) {
      const interiorIdle = getIdleCrew(state, true);
      if (interiorIdle.length >= 2) {
        engine.issueCommand({
          type: living.smokeTempC > 420 ? 'attack_fog' : 'attack_direct',
          targetRoomId: 'living_room',
          crewIds: interiorIdle.slice(0, 2),
        });
      }
    }

    const interiorIdle = getIdleCrew(state, true);
    if (interiorIdle.length >= 2) {
      if (master && !master.searched && !hasActiveCmd(state, 'search_room', 'master_bedroom')) {
        engine.issueCommand({ type: 'search_room', targetRoomId: 'master_bedroom', crewIds: interiorIdle.slice(0, 2) });
      } else if (elder && elder.discovered && elder.status !== 'rescued' && !hasActiveCmd(state, 'rescue_carry', 'master_bedroom')) {
        engine.issueCommand({ type: 'rescue_carry', targetRoomId: 'master_bedroom', targetVictimId: elder.id, crewIds: interiorIdle.slice(0, 2) });
      } else if (second && !second.searched && !hasActiveCmd(state, 'search_room', 'second_bedroom')) {
        engine.issueCommand({ type: 'search_room', targetRoomId: 'second_bedroom', crewIds: interiorIdle.slice(0, 2) });
      } else if (child && child.discovered && child.status !== 'rescued' && !hasActiveCmd(state, 'rescue_carry', 'second_bedroom')) {
        engine.issueCommand({ type: 'rescue_carry', targetRoomId: 'second_bedroom', targetVictimId: child.id, crewIds: interiorIdle.slice(0, 2) });
      }
    }
    return;
  }

  // optimal_fog_search: disciplined scientific command
  // Step 1 (T+0): 2 crew breach front door (68s), 1 crew runs 15s thermal recon, 1 crew vents south window (12s) for exterior fog cooling!
  if (frontDoor && frontDoor.status !== 'breached' && !hasActiveCmd(state, 'breach_opening')) {
    const idle = getIdleCrew(state);
    if (idle.length >= 2) {
      engine.issueCommand({
        type: 'breach_opening',
        targetRoomId: 'entry_hall',
        targetOpeningId: 'front_security_door',
        crewIds: idle.slice(0, 2),
      });
    }
  }
  if (!state.thermalReconUsed && !hasActiveCmd(state, 'recon_thermal')) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'recon_thermal',
        targetRoomId: 'living_room',
        crewIds: [idle[0]],
      });
    }
  }
  if (southWin && southWin.status !== 'breached' && !hasActiveCmd(state, 'vent_window', 'living_room')) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'vent_window',
        targetRoomId: 'living_room',
        targetOpeningId: 'living_south_window',
        crewIds: [idle[0]],
      });
    }
  }

  // Step 2: Once south window is breached and before entry opens, exterior fog nozzle cools living room smoke layer!
  if (!entryOpen && southWin?.status === 'breached' && living?.hasFire && !hasActiveCmd(state, 'attack_fog', 'living_room')) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'attack_fog',
        targetRoomId: 'living_room',
        crewIds: [idle[0]],
      });
    }
  }

  // After thermal recon finishes, interview informant if an exterior crew is spare before entry opens
  if (!entryOpen && state.thermalReconUsed && !state.informantInterviewed && !hasActiveCmd(state, 'recon_informant')) {
    const idle = getIdleCrew(state);
    if (idle.length >= 1) {
      engine.issueCommand({
        type: 'recon_informant',
        targetRoomId: 'entry_hall',
        crewIds: [idle[0]],
      });
    }
  }

  if (!entryOpen) return;

  // Step 3 (Interior): Pair A handles search & rescue (master -> elder carry -> second -> child carry)
  // Pair B handles fog attack to suppress & cool living room (never wastes water on direct flood!) -> overhaul!
  const anyFireActive = Object.values(state.rooms).some((r) => r.hasFire);
  const fireRoom = Object.values(state.rooms).find((r) => r.hasFire);

  // Assign search/rescue team first so rescue par time (270s) is beaten comfortably
  const isRescuingOrSearching =
    hasActiveCmd(state, 'search_room') || hasActiveCmd(state, 'rescue_carry');
  if (!isRescuingOrSearching) {
    const idleForRescue = getIdleCrew(state, true);
    if (idleForRescue.length >= 2) {
      if (master && !master.searched) {
        engine.issueCommand({ type: 'search_room', targetRoomId: 'master_bedroom', crewIds: idleForRescue.slice(0, 2) });
      } else if (elder && elder.discovered && elder.status !== 'rescued') {
        engine.issueCommand({ type: 'rescue_carry', targetRoomId: 'master_bedroom', targetVictimId: elder.id, crewIds: idleForRescue.slice(0, 2) });
      } else if (second && !second.searched) {
        engine.issueCommand({ type: 'search_room', targetRoomId: 'second_bedroom', crewIds: idleForRescue.slice(0, 2) });
      } else if (child && child.discovered && child.status !== 'rescued') {
        engine.issueCommand({ type: 'rescue_carry', targetRoomId: 'second_bedroom', targetVictimId: child.id, crewIds: idleForRescue.slice(0, 2) });
      }
    }
  }

  // Assign suppression / overhaul team
  const isAttacking =
    hasActiveCmd(state, 'attack_fog') ||
    hasActiveCmd(state, 'attack_direct') ||
    hasActiveCmd(state, 'overhaul');
  if (!isAttacking) {
    const idleForFire = getIdleCrew(state, true);
    if (idleForFire.length >= 2) {
      if (anyFireActive && fireRoom) {
        // Prefer fog cooling (3.2 L/s, high evaporation, keeps runoff well under 120L)
        engine.issueCommand({
          type: 'attack_fog',
          targetRoomId: fireRoom.id,
          crewIds: idleForFire.slice(0, 2),
        });
      } else if (living && !living.hasFire && !living.overhauled && living.residualEmberHeat > 0.35) {
        engine.issueCommand({
          type: 'overhaul',
          targetRoomId: 'living_room',
          crewIds: idleForFire.slice(0, 2),
        });
      }
    }
  }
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
