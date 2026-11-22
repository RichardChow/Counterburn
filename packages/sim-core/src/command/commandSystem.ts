import {
  ABORT_WITHDRAW_PENALTY_S,
  AUTO_ABORT_SCBA_RATIO,
  MIN_INTERIOR_CREW,
} from '../constants.js';
import type {
  CommandCard,
  CommandRequest,
  CommandResult,
  LevelConfig,
  OpeningState,
  TruthState,
} from '../types.js';
import { enqueueRadio } from './fogOfWar.js';

export function isBuildingEntryOpen(state: TruthState): boolean {
  const frontDoor = state.openings['front_security_door'];
  const backDoor = state.openings['kitchen_back_door'];
  return (
    (frontDoor && (frontDoor.status === 'open' || frontDoor.status === 'breached')) ||
    (backDoor && (backDoor.status === 'open' || backDoor.status === 'breached'))
  );
}

function getCommandSpec(req: CommandRequest, state: TruthState): {
  label: string;
  durationS: number;
  isInterior: boolean;
  minCrew: number;
} {
  const room = state.rooms[req.targetRoomId];
  const roomName = room ? room.name : req.targetRoomId;
  const entryOpen = isBuildingEntryOpen(state);

  switch (req.type) {
    case 'recon_informant':
      return { label: '询问知情人', durationS: 30, isInterior: false, minCrew: 1 };
    case 'recon_thermal':
      return { label: '外围热成像侦察', durationS: 15, isInterior: false, minCrew: 1 };
    case 'breach_opening': {
      const op: OpeningState | undefined = req.targetOpeningId
        ? state.openings[req.targetOpeningId]
        : state.openings['front_security_door'];
      const base = op ? op.breachDurationS : 90;
      // Two crew breaching together speeds up breach by 25%
      const speedMul = req.crewIds.length >= 2 ? 0.75 : 1.0;
      return {
        label: `破拆：${op ? op.name : '入口'}`,
        durationS: Math.max(8, Math.round(base * speedMul)),
        isInterior: false,
        minCrew: 1,
      };
    }
    case 'vent_window':
      return { label: `破窗排烟：${roomName}`, durationS: 12, isInterior: false, minCrew: 1 };
    case 'attack_fog': {
      // Can fire fog from exterior window into living room even before door breach!
      const isExtWindow =
        req.targetRoomId === 'living_room' &&
        !entryOpen &&
        (state.openings['living_south_window']?.status === 'breached' ||
          state.openings['living_south_window']?.status === 'open');
      return {
        label: isExtWindow ? `窗口喷雾控烟：${roomName}` : `内攻喷雾冷却：${roomName}`,
        durationS: 45,
        isInterior: !isExtWindow,
        minCrew: isExtWindow ? 1 : MIN_INTERIOR_CREW,
      };
    }
    case 'attack_direct': {
      const isExtWindow =
        req.targetRoomId === 'living_room' &&
        !entryOpen &&
        (state.openings['living_south_window']?.status === 'breached' ||
          state.openings['living_south_window']?.status === 'open');
      return {
        label: isExtWindow ? `窗口直流压制：${roomName}` : `内攻直流灭火：${roomName}`,
        durationS: 45,
        isInterior: !isExtWindow,
        minCrew: isExtWindow ? 1 : MIN_INTERIOR_CREW,
      };
    }
    case 'overhaul':
      return {
        label: `余火清理：${roomName}`,
        durationS: 35,
        isInterior: true,
        minCrew: MIN_INTERIOR_CREW,
      };
    case 'search_room':
      return {
        label: `房间完整搜索：${roomName}`,
        durationS: 38,
        isInterior: true,
        minCrew: MIN_INTERIOR_CREW,
      };
    case 'rescue_carry':
      return {
        label: `稳妥搬运撤离：${roomName}`,
        durationS: 52,
        isInterior: true,
        minCrew: MIN_INTERIOR_CREW,
      };
    case 'rescue_drag':
      return {
        label: `快速拖拽撤离（有伤损风险）：${roomName}`,
        durationS: 26,
        isInterior: true,
        minCrew: MIN_INTERIOR_CREW,
      };
    case 'swap_scba':
      return {
        label: '撤出更换空呼气瓶',
        durationS: 28,
        isInterior: false,
        minCrew: 1,
      };
  }
}

/**
 * Issue a tactical Command Card (enforces GDD §4.2 hard rules:
 * interior >= 2 crew, crew availability, breach requirement, etc.)
 */
export function issueCommand(
  state: TruthState,
  level: LevelConfig,
  req: CommandRequest
): CommandResult {
  if (state.outcome !== 'running') {
    return { ok: false, error: '任务已结束，无法下达新指令。' };
  }
  if (req.crewIds.length === 0) {
    return { ok: false, error: '必须至少指派 1 名队员执行指令。' };
  }

  const spec = getCommandSpec(req, state);

  // Hard rule: Interior commands MUST have >= 2 firefighters!
  if (spec.isInterior && req.crewIds.length < MIN_INTERIOR_CREW) {
    return {
      ok: false,
      error: `安全规程拦截：内攻指令「${spec.label}」至少需要 ${MIN_INTERIOR_CREW} 名队员协同，严禁单人内攻！`,
    };
  }

  if (spec.isInterior && !isBuildingEntryOpen(state)) {
    return {
      ok: false,
      error: '建筑入口尚未破拆打开，内攻组无法进入！请先破拆防盗门（或破开客厅南窗实施外部控烟）。',
    };
  }

  if (req.type === 'vent_window') {
    const winId =
      req.targetOpeningId ??
      (req.targetRoomId === 'master_bedroom' ? 'master_east_window' : 'living_south_window');
    const win = state.openings[winId];
    if (!win || win.status === 'open' || win.status === 'breached') {
      return { ok: false, error: '该窗口已经打开，无需重复破窗。' };
    }
  }

  // Validate all assigned crew are idle and alive
  for (const cid of req.crewIds) {
    const member = state.crew[cid];
    if (!member) return { ok: false, error: `未知队员 ID：${cid}` };
    if (member.status === 'down') return { ok: false, error: `${member.name} 已失去行动能力。` };
    if (member.assignedCommandId !== null) {
      return { ok: false, error: `${member.name} 正在执行其他指令，指令锁定期间不可调离（需先中止）。` };
    }
    if (spec.isInterior && member.scbaRemainingS / member.scbaCapacityS < AUTO_ABORT_SCBA_RATIO) {
      return {
        ok: false,
        error: `${member.name} 空呼余量低于 25%，禁止继续内攻，请先安排更换气瓶！`,
      };
    }
  }

  const cmdId = `cmd_${state.tick}_${state.commands.length}`;
  const card: CommandCard = {
    id: cmdId,
    type: req.type,
    label: spec.label,
    targetRoomId: req.targetRoomId,
    targetOpeningId: req.targetOpeningId,
    targetVictimId: req.targetVictimId,
    crewIds: [...req.crewIds],
    isInterior: spec.isInterior,
    startedAtS: state.timeS,
    durationS: spec.durationS,
    elapsedS: 0,
    autoAbortScbaRatio: req.autoAbortScbaRatio ?? AUTO_ABORT_SCBA_RATIO,
    status: 'active',
  };

  state.commands.push(card);

  for (const cid of req.crewIds) {
    const member = state.crew[cid];
    member.assignedCommandId = cmdId;
    member.status = 'working';
    member.locationRoomId = spec.isInterior ? req.targetRoomId : 'exterior';
  }

  state.decisionLog.push({
    timeS: state.timeS,
    kind: 'command',
    label: card.label,
    detail: `指派 ${req.crewIds.map((id) => state.crew[id].name).join('、')}，预计耗时 ${card.durationS}s`,
    roomId: card.targetRoomId,
  });

  enqueueRadio(
    state,
    level,
    state.crew[req.crewIds[0]].name,
    `收到！开始执行「${card.label}」（预计 ${card.durationS} 秒）。`,
    'info',
    spec.isInterior ? req.targetRoomId : undefined
  );

  return { ok: true, commandId: cmdId };
}

/**
 * Abort an active command with withdrawal penalty (GDD §3.4 / §4.2: no silent undo).
 */
export function abortCommand(
  state: TruthState,
  level: LevelConfig,
  commandId: string,
  reason = '指挥员手动中止'
): boolean {
  const cmd = state.commands.find((c) => c.id === commandId && c.status === 'active');
  if (!cmd) return false;

  cmd.status = 'aborted';
  cmd.abortReason = reason;

  for (const cid of cmd.crewIds) {
    const member = state.crew[cid];
    if (!member) continue;
    member.assignedCommandId = null;
    if (member.status !== 'down') {
      member.status = 'idle';
      // Interior abort forces crew back outside and costs extra SCBA during withdrawal
      if (cmd.isInterior) {
        member.scbaRemainingS = Math.max(0, member.scbaRemainingS - ABORT_WITHDRAW_PENALTY_S);
        member.locationRoomId = 'exterior';
      }
    }
  }

  state.decisionLog.push({
    timeS: state.timeS,
    kind: 'abort',
    label: `中止：${cmd.label}`,
    detail: `${reason}（已消耗 ${Math.round(cmd.elapsedS)}s，撤离额外消耗空呼 ${cmd.isInterior ? ABORT_WITHDRAW_PENALTY_S : 0}s）`,
    roomId: cmd.targetRoomId,
  });

  enqueueRadio(
    state,
    level,
    state.crew[cmd.crewIds[0]]?.name ?? '内攻组',
    `指令「${cmd.label}」已中止（${reason}），班组正在安全撤出！`,
    'warning',
    cmd.isInterior ? cmd.targetRoomId : undefined
  );

  return true;
}

/** Advance all active commands by dt and apply completion effects */
export function stepCommands(state: TruthState, level: LevelConfig, dt: number): void {
  for (const cmd of state.commands) {
    if (cmd.status !== 'active') continue;

    // Auto-abort condition: interior SCBA < threshold
    if (cmd.isInterior) {
      const lowAirMember = cmd.crewIds
        .map((id) => state.crew[id])
        .find((m) => m && m.scbaRemainingS / m.scbaCapacityS <= cmd.autoAbortScbaRatio);
      if (lowAirMember) {
        abortCommand(
          state,
          level,
          cmd.id,
          `触发安全解除条件：${lowAirMember.name} 空呼余量 ≤ ${Math.round(cmd.autoAbortScbaRatio * 100)}%`
        );
        continue;
      }
    }

    // Crew experience slightly scales progress speed
    const avgExp =
      cmd.crewIds.reduce((sum, id) => sum + (state.crew[id]?.experience ?? 1), 0) /
      Math.max(1, cmd.crewIds.length);
    cmd.elapsedS += dt * (0.9 + 0.1 * avgExp);

    if (cmd.elapsedS >= cmd.durationS) {
      completeCommand(state, level, cmd);
    }
  }
}

function completeCommand(state: TruthState, level: LevelConfig, cmd: CommandCard): void {
  cmd.status = 'completed';

  for (const cid of cmd.crewIds) {
    const member = state.crew[cid];
    if (!member) continue;
    member.assignedCommandId = null;
    if (member.status !== 'down') {
      member.status = 'idle';
      // Non-interior or rescue/swap commands end outside; interior search/attack crews hold position until re-tasked or withdraw
      if (
        !cmd.isInterior ||
        cmd.type === 'rescue_carry' ||
        cmd.type === 'rescue_drag' ||
        cmd.type === 'swap_scba'
      ) {
        member.locationRoomId = 'exterior';
      }
    }
  }

  const leadName = state.crew[cmd.crewIds[0]]?.name ?? '班组';
  const room = state.rooms[cmd.targetRoomId];

  switch (cmd.type) {
    case 'recon_informant': {
      state.informantInterviewed = true;
      enqueueRadio(
        state,
        level,
        leadName,
        '知情人（邻居）确认：屋里住着 78 岁行动不便的王大爷，今天周末他 7 岁孙子乐乐也在家！报警人说的厨房起火存疑，浓烟最早从客厅南窗冒出。',
        'warning',
        undefined
      );
      break;
    }
    case 'recon_thermal': {
      state.thermalReconUsed = true;
      const lr = state.rooms['living_room'];
      enqueueRadio(
        state,
        level,
        leadName,
        `热成像侦察完成！厨房无高温火源（报警误报已排除），真正起火点在客厅（烟温约 ${Math.round(lr.smokeTempC)}℃），主卧侧墙内有微弱人体热源信号！`,
        'warning',
        'living_room'
      );
      break;
    }
    case 'breach_opening': {
      const opId = cmd.targetOpeningId ?? 'front_security_door';
      const op = state.openings[opId];
      if (op) {
        op.status = 'breached';
        enqueueRadio(
          state,
          level,
          leadName,
          `${op.name} 已破拆开启！内攻通道已打通，室内热烟正向外涌出。`,
          'warning',
          op.toRoomId !== 'exterior' ? op.toRoomId : undefined
        );
      }
      break;
    }
    case 'vent_window': {
      const winId =
        cmd.targetOpeningId ??
        (cmd.targetRoomId === 'master_bedroom' ? 'master_east_window' : 'living_south_window');
      const win = state.openings[winId];
      if (win) {
        win.status = 'breached';
        enqueueRadio(
          state,
          level,
          leadName,
          `${win.name} 已破开排烟！大量浓烟外排，但外部空气正在涌入，请密切留意火势变化。`,
          'warning',
          cmd.targetRoomId
        );
      }
      break;
    }
    case 'attack_fog':
    case 'attack_direct': {
      if (room) {
        const statusMsg = room.hasFire
          ? `压制一轮完成，当前客厅/目标室烟温约 ${Math.round(room.smokeTempC)}℃，烟层高度 ${room.smokeHeightM.toFixed(2)}m。`
          : `目标房间明火已基本熄灭！建议尽快清理余火防复燃。`;
        enqueueRadio(state, level, leadName, statusMsg, 'info', room.id);
      }
      break;
    }
    case 'overhaul': {
      if (room) {
        room.overhauled = true;
        room.residualEmberHeat = 0;
        enqueueRadio(
          state,
          level,
          leadName,
          `${room.name} 余火清理完毕，阴燃点已彻底熄灭，无复燃风险。`,
          'info',
          room.id
        );
      }
      break;
    }
    case 'search_room': {
      if (room) {
        room.searched = true;
        // Open interior door leading to this room if it was closed/ajar
        for (const op of Object.values(state.openings)) {
          if (
            (op.fromRoomId === room.id || op.toRoomId === room.id) &&
            op.type === 'interior_door' &&
            op.status !== 'open'
          ) {
            op.status = 'open';
          }
        }

        const foundVictims = Object.values(state.victims).filter(
          (v) => v.roomId === room.id && v.status !== 'rescued' && v.status !== 'dead'
        );
        if (foundVictims.length > 0) {
          for (const v of foundVictims) {
            v.discovered = true;
            v.hidden = false;
          }
          const names = foundVictims.map((v) => `${v.name}（FED ${(v.fed * 100).toFixed(0)}%）`).join('、');
          enqueueRadio(
            state,
            level,
            leadName,
            `【重要】${room.name} 完整搜索发现被困人员：${names}！请求立即下达转移指令！`,
            'critical',
            room.id
          );
        } else {
          enqueueRadio(
            state,
            level,
            leadName,
            `${room.name} 已按房间搜索法全面排查（含床底/衣柜），确认无被困人员。`,
            'info',
            room.id
          );
        }
      }
      break;
    }
    case 'rescue_carry':
    case 'rescue_drag': {
      const targetVictim =
        (cmd.targetVictimId && state.victims[cmd.targetVictimId]) ||
        Object.values(state.victims).find(
          (v) => v.roomId === cmd.targetRoomId && v.status !== 'rescued' && v.status !== 'dead'
        );

      if (targetVictim) {
        targetVictim.discovered = true;
        targetVictim.hidden = false;
        targetVictim.status = 'rescued';
        targetVictim.rescuedAtS = state.timeS;
        if (cmd.type === 'rescue_drag' && targetVictim.mobility === 'immobile') {
          targetVictim.secondaryInjury = true;
        }
        enqueueRadio(
          state,
          level,
          leadName,
          targetVictim.secondaryInjury
            ? `${targetVictim.name} 已拖出至安全区！因紧急拖拽造成轻微二次擦伤（评分小幅扣分）。`
            : `${targetVictim.name} 已稳妥转移至室外安全区，生命体征稳定！`,
          'info',
          cmd.targetRoomId
        );

        const allRescued = Object.values(state.victims).every((v) => v.status === 'rescued');
        if (allRescued && state.allRescuedAtS === null) {
          state.allRescuedAtS = state.timeS;
        }
      } else {
        enqueueRadio(state, level, leadName, `${room?.name ?? ''} 未找到待转移被困者。`, 'warning', cmd.targetRoomId);
      }
      break;
    }
    case 'swap_scba': {
      for (const cid of cmd.crewIds) {
        const m = state.crew[cid];
        if (m) {
          m.scbaRemainingS = m.scbaCapacityS;
          m.scbaAlarmTriggered = false;
          m.locationRoomId = 'exterior';
        }
      }
      enqueueRadio(state, level, leadName, '空呼气瓶更换完毕，气量已恢复 100%，可再次内攻！', 'info');
      break;
    }
  }
}
