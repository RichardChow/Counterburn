import {
  EXTINGUISHED_HRR_THRESHOLD_KW,
  SCORE_WEIGHTS,
  SECONDARY_INJURY_PENALTY,
} from '../constants.js';
import type {
  DecisionAnnotation,
  LevelConfig,
  ScoreReport,
  TruthState,
} from '../types.js';

function clampScore(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v * 10) / 10));
}

/**
 * Checks immediate failure conditions & mission completion (GDD §7.1).
 */
export function evaluateMissionOutcome(state: TruthState, level: LevelConfig): void {
  if (state.outcome !== 'running') return;

  // 1. Firefighter down -> immediate failure (permanent loss in campaign)
  const downCrew = Object.values(state.crew).find((c) => c.status === 'down');
  if (downCrew) {
    state.outcome = 'failed';
    state.failureReason = `消防员 ${downCrew.name} 重伤/牺牲，任务立即终止（将永久记入纪念墙）。`;
    return;
  }

  // 2. Victim dead -> immediate failure
  const deadVictim = Object.values(state.victims).find((v) => v.status === 'dead');
  if (deadVictim) {
    state.outcome = 'failed';
    state.failureReason = `被困人员 ${deadVictim.name} 不幸遇难（FED 达到 1.0），任务失败。`;
    return;
  }

  // 3. Fire out of control: burned area > 40% of total building area
  const totalBurnedAreaM2 = Object.values(state.rooms).reduce((s, r) => s + r.burnedAreaM2, 0);
  const burnedRatio = totalBurnedAreaM2 / Math.max(1, level.building.totalAreaM2);
  state.outOfControlWarning = burnedRatio >= level.benchmarks.outOfControlWarnRatio;

  if (burnedRatio >= level.benchmarks.outOfControlRatio) {
    state.outcome = 'failed';
    state.failureReason = `火势失控：过火面积 ${totalBurnedAreaM2.toFixed(1)} m² 超过建筑总面积 40%，强制全员撤离！`;
    return;
  }

  // 4. Victory check: all victims rescued AND all fires extinguished
  const allRescued = Object.values(state.victims).every((v) => v.status === 'rescued');
  const allExtinguished = Object.values(state.rooms).every(
    (r) => !r.hasFire && r.hrrKw < EXTINGUISHED_HRR_THRESHOLD_KW
  );

  if (allExtinguished && state.fireExtinguishedAtS === null) {
    state.fireExtinguishedAtS = state.timeS;
  } else if (!allExtinguished && state.fireExtinguishedAtS !== null) {
    // Reignition occurred before mission ended; clear timestamp until finally extinguished
    state.fireExtinguishedAtS = null;
  }

  if (allRescued && allExtinguished) {
    state.outcome = 'victory';
  }
}

/**
 * Manual early withdrawal check (GDD §7.1: withdrawing with unrescued victim = failure!).
 */
export function finishAndWithdraw(state: TruthState): void {
  if (state.outcome !== 'running') return;
  const missing = Object.values(state.victims).filter((v) => v.status !== 'rescued');
  if (missing.length > 0) {
    state.outcome = 'failed';
    state.failureReason = `收队撤离时遗漏未救出的被困人员：${missing.map((v) => v.name).join('、')}！`;
    return;
  }
  const activeFire = Object.values(state.rooms).some((r) => r.hasFire);
  if (activeFire) {
    state.outcome = 'failed';
    state.failureReason = '明火尚未扑灭即提前收队，火场失控。';
    return;
  }
  state.outcome = 'victory';
}

/**
 * Four-dimensional weighted score & causal replay annotations (GDD §7.2 - §7.4).
 * Replay never scolds: it only states cause-and-effect!
 */
export function buildScoreReport(state: TruthState, level: LevelConfig): ScoreReport {
  const b = level.benchmarks;
  const totalWaterRunoffL = Object.values(state.rooms).reduce((s, r) => s + r.standingWaterL, 0);
  const totalBurnedAreaM2 = Object.values(state.rooms).reduce((s, r) => s + r.burnedAreaM2, 0);
  const totalReignitions = Object.values(state.rooms).reduce((s, r) => s + r.reignitionCount, 0);
  const secondaryInjuries = Object.values(state.victims).filter((v) => v.secondaryInjury).length;
  const crewInjuredCount = Object.values(state.crew).filter(
    (c) => c.status === 'injured' || c.status === 'down'
  ).length;

  // 1. Rescue speed (35%)
  const rescueTimeS = state.allRescuedAtS;
  let rescueScore = 0;
  if (rescueTimeS !== null) {
    if (rescueTimeS <= b.rescueParTimeS) {
      rescueScore = 100;
    } else {
      const overtime = rescueTimeS - b.rescueParTimeS;
      rescueScore = Math.max(0, 100 - (overtime / b.rescueParTimeS) * 75);
    }
    rescueScore = Math.max(0, rescueScore - secondaryInjuries * SECONDARY_INJURY_PENALTY);
  }

  // 2. Extinguish speed (25%)
  const extinguishTimeS =
    state.fireExtinguishedAtS !== null && state.firstWaterAtS !== null
      ? Math.max(0, state.fireExtinguishedAtS - state.firstWaterAtS)
      : null;
  let extinguishScore = 0;
  if (extinguishTimeS !== null) {
    if (extinguishTimeS <= b.extinguishParTimeS) {
      extinguishScore = 100;
    } else {
      const overtime = extinguishTimeS - b.extinguishParTimeS;
      extinguishScore = Math.max(0, 100 - (overtime / b.extinguishParTimeS) * 80);
    }
    extinguishScore = Math.max(0, extinguishScore - totalReignitions * b.reignitionPenalty);
  }

  // 3. Water damage (20%) — penalizes runoff exceeding benchmark (120 L)
  let waterDamageScore = 100;
  if (totalWaterRunoffL > b.waterRunoffLimitL) {
    const excess = totalWaterRunoffL - b.waterRunoffLimitL;
    waterDamageScore = Math.max(0, 100 - (excess / b.waterRunoffLimitL) * 85);
  }

  // 4. Fire damage (20%) — penalizes burned area exceeding benchmark (18 m²)
  let fireDamageScore = 100;
  if (totalBurnedAreaM2 > b.burnedAreaLimitM2) {
    const excess = totalBurnedAreaM2 - b.burnedAreaLimitM2;
    fireDamageScore = Math.max(0, 100 - (excess / b.burnedAreaLimitM2) * 85);
  }

  const totalScore = clampScore(
    rescueScore * SCORE_WEIGHTS.rescue +
      extinguishScore * SCORE_WEIGHTS.extinguish +
      waterDamageScore * SCORE_WEIGHTS.waterDamage +
      fireDamageScore * SCORE_WEIGHTS.fireDamage
  );

  let rank: ScoreReport['rank'] = 'D';
  if (state.outcome === 'failed') {
    rank = 'FAIL';
  } else if (totalScore >= 92 && crewInjuredCount === 0 && totalReignitions === 0) {
    rank = 'S';
  } else if (totalScore >= 82 && crewInjuredCount <= 1) {
    rank = 'A';
  } else if (totalScore >= 70) {
    rank = 'B';
  } else if (totalScore >= 60) {
    rank = 'C';
  }

  const annotations = generateReplayAnnotations(state, level, totalWaterRunoffL);

  return {
    outcome: state.outcome,
    failureReason: state.failureReason,
    rescueScore: clampScore(rescueScore),
    extinguishScore: clampScore(extinguishScore),
    waterDamageScore: clampScore(waterDamageScore),
    fireDamageScore: clampScore(fireDamageScore),
    totalScore,
    rank,
    metrics: {
      rescueTimeS,
      extinguishTimeS,
      totalWaterRunoffL: Number(totalWaterRunoffL.toFixed(1)),
      totalBurnedAreaM2: Number(totalBurnedAreaM2.toFixed(1)),
      totalReignitions,
      secondaryInjuries,
      crewInjuredCount,
    },
    annotations,
  };
}

function generateReplayAnnotations(
  state: TruthState,
  level: LevelConfig,
  totalWaterRunoffL: number
): DecisionAnnotation[] {
  const notes: DecisionAnnotation[] = [];

  // Check if player fell for false report room
  const falseRoomId = level.dispatch.falseReportRoomId;
  const falseRoomAttack = falseRoomId
    ? state.commands.find(
        (c) => (c.type === 'attack_direct' || c.type === 'attack_fog') && c.targetRoomId === falseRoomId
      )
    : undefined;
  if (falseRoomAttack && falseRoomId) {
    const falseName = state.rooms[falseRoomId]?.name ?? falseRoomId;
    notes.push({
      timeS: falseRoomAttack.startedAtS,
      category: 'ineffective_input',
      message: `T+${Math.round(falseRoomAttack.startedAtS)}s 对${falseName}部署出水，但该处并非真实起火点；若先用热成像（15s）交叉验证，可节省整轮进攻窗口。`,
    });
  }

  // Check if flashover occurred & suggest golden cooling window
  const firstFlashover = state.replayFrames.find((f) => f.flashoverRooms.length > 0);
  if (firstFlashover) {
    const windowTime = Math.max(0, firstFlashover.timeS - 60);
    notes.push({
      timeS: windowTime,
      category: 'golden_window',
      message: `T+${Math.round(windowTime)}s 是喷雾冷却客厅顶棚烟层的黄金窗口：提前 60 秒降温可将 T+${Math.round(firstFlashover.timeS)}s 的闪燃推迟或彻底避免。`,
    });
  }

  // Check excessive water runoff from direct jet
  if (totalWaterRunoffL > level.benchmarks.waterRunoffLimitL) {
    const firstDirect = state.commands.find((c) => c.type === 'attack_direct');
    notes.push({
      timeS: firstDirect ? firstDirect.startedAtS : state.timeS,
      category: 'ineffective_input',
      message: `总积水 ${totalWaterRunoffL.toFixed(0)} L 超过 S 级基准（${level.benchmarks.waterRunoffLimitL} L）：直流射流在高温烟层蒸发率仅 ~42%，改用喷雾先控温再精准点射可减少一半以上水渍损失。`,
    });
  }

  // Check risky drag rescue
  const dragCmd = state.commands.find((c) => c.type === 'rescue_drag');
  if (dragCmd) {
    notes.push({
      timeS: dragCmd.startedAtS,
      category: 'risky_decision',
      message: `T+${Math.round(dragCmd.startedAtS)}s 对行动不便老人采取快速拖拽，节省约 26 秒但导致二次伤害扣分。`,
    });
  }

  return notes;
}
