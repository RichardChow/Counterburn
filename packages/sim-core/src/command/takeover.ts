import {
  AUTO_ABORT_SCBA_RATIO,
  FED_CRITICAL,
  FLASHOVER_PRECURSOR_TEMP_C,
} from '../constants.js';
import type { LevelConfig, TakeoverEvent, TruthState } from '../types.js';
import { abortCommand } from './commandSystem.js';
import { enqueueRadio } from './fogOfWar.js';

/**
 * Checks whether a 0.3x slow-motion Takeover Window should trigger (GDD §4.3).
 * Only triggers once per distinct triggerKey so it feels like a dramatic reward, never spam.
 */
export function checkTakeoverTriggers(state: TruthState): void {
  if (state.activeTakeover || state.outcome !== 'running') return;

  // 1. Door breach moment (primary entry door just breached while interior is hot)
  const breachedEntryDoor = Object.values(state.openings).find(
    (op) =>
      op.fromRoomId === 'exterior' &&
      op.type === 'door' &&
      op.status === 'breached' &&
      !state.triggeredTakeoverKeys.includes(`door_breach_${op.id}`)
  );
  if (breachedEntryDoor) {
    const hottestFire = Object.values(state.rooms).reduce(
      (best, r) => (r.smokeTempC > best.smokeTempC ? r : best),
      Object.values(state.rooms)[0]
    );
    if (hottestFire && hottestFire.smokeTempC > 220) {
      state.triggeredTakeoverKeys.push(`door_breach_${breachedEntryDoor.id}`);
      state.activeTakeover = {
        id: `takeover_breach_${state.tick}`,
        type: 'door_breach',
        triggeredAtS: state.timeS,
        roomId: breachedEntryDoor.toRoomId,
        title: `【0.3x 接管窗口】${breachedEntryDoor.name} 破开瞬间 · 门后热浪扑面`,
        situation: `${breachedEntryDoor.name} 弹开，滚烫浓烟翻涌而出（火区烟温 ${Math.round(hottestFire.smokeTempC)}℃），回燃风险升高！请在慢镜窗口下达首名水枪手瞬间动作：`,
        windowDurationS: 7,
        options: [
          {
            id: 'pulse_fog',
            label: '低姿卧倒 + 上扬喷雾短点射 3 秒',
            description: '消耗约 10 L 水快速冷却门顶热烟，有效压制回燃前兆并安全开辟内攻通道。',
            riskTag: 'safe',
          },
          {
            id: 'rush_in',
            label: '直接压低重心强行突入',
            description: '零额外用水、抢回 10 秒时间，但首名队员承受较高热冲击负荷。',
            riskTag: 'risky',
          },
          {
            id: 'control_door',
            label: '暂半掩门扇控流，等待排烟稳定',
            description: '最保守，队员零损伤，但内攻推进略有迟滞。',
            riskTag: 'balanced',
          },
        ],
      };
      return;
    }
  }

  // 2. Flashover precursor (any active fire room crosses 580°C)
  const precursorRoom = Object.values(state.rooms).find(
    (r) =>
      r.hasFire &&
      !r.flashover &&
      r.smokeTempC >= FLASHOVER_PRECURSOR_TEMP_C &&
      !state.triggeredTakeoverKeys.includes(`flashover_precursor_${r.id}`)
  );
  if (precursorRoom) {
    state.triggeredTakeoverKeys.push(`flashover_precursor_${precursorRoom.id}`);
    state.activeTakeover = {
      id: `takeover_fo_${state.tick}`,
      type: 'flashover_precursor',
      triggeredAtS: state.timeS,
      roomId: precursorRoom.id,
      title: `【0.3x 接管窗口】${precursorRoom.name} 闪燃前兆！天花板出现滚燃火舌`,
      situation: `${precursorRoom.name} 上层烟温突破 ${Math.round(precursorRoom.smokeTempC)}℃（逼近 600℃ 闪燃红线），滚燃火焰掠过顶棚！必须立刻做出不可撤回的决断：`,
      windowDurationS: 8,
      options: [
        {
          id: 'ceiling_fog_burst',
          label: '紧急向顶棚烟层实施脉冲喷雾冷却',
          description: '立刻降低上层烟温约 95℃，消耗 ~22 L 水，推迟闪燃约 40–60 秒。',
          riskTag: 'balanced',
        },
        {
          id: 'emergency_retreat',
          label: '拉响紧急撤离哨，内攻组全员退至室外',
          description: '放弃当前内攻进度保住队员生命，避免闪燃造成永久减员。',
          riskTag: 'safe',
        },
        {
          id: 'hold_direct',
          label: '原地直流强压火源，赌一把熄火',
          description: '大幅削减 HRR，但产生 ~45 L 积水且在场内攻队员承受重度热负荷。',
          riskTag: 'risky',
        },
      ],
    };
    return;
  }

  // 2b. Structural collapse warning (GDD §4.3 / §6.3: mandatory 30-60s warning before collapse!)
  const warnStructRoom = Object.values(state.rooms).find(
    (r) =>
      r.collapseWarningActive &&
      !r.collapsed &&
      !state.triggeredTakeoverKeys.includes(`struct_warn_${r.id}`)
  );
  if (warnStructRoom) {
    state.triggeredTakeoverKeys.push(`struct_warn_${warnStructRoom.id}`);
    state.activeTakeover = {
      id: `takeover_struct_${state.tick}`,
      type: 'structural_warning',
      triggeredAtS: state.timeS,
      roomId: warnStructRoom.id,
      title: `【0.3x 接管窗口】${warnStructRoom.name} 结构异响！预制楼板落灰开裂`,
      situation: `${warnStructRoom.name} 承重构件耐火余量跌破 25%（烟温 ${Math.round(warnStructRoom.smokeTempC)}℃），30–60 秒内极可能发生局部坍塌！请立即下达保命指令：`,
      windowDurationS: 8,
      options: [
        {
          id: 'evacuate_structure',
          label: '拉响紧急撤离哨，撤出该区域全部内攻班组',
          description: '立刻安全中止受威胁房间的内攻指令，杜绝坍塌导致消防员永久减员。',
          riskTag: 'safe',
        },
        {
          id: 'cool_structure_fog',
          label: '退至门框外实施高仰角喷雾冷却楼板',
          description: '消耗 ~24 L 水将房间烟温急降 120℃，为结构争回约 +14% 耐火余量。',
          riskTag: 'balanced',
        },
        {
          id: 'finish_push',
          label: '咬牙坚守原位抢进度（极高坍塌风险）',
          description: '不撤离不耗水，但若 30–60 秒内未降温，室内队员将遭遇致命坍塌！',
          riskTag: 'risky',
        },
      ],
    };
    return;
  }

  // 3. Victim enters critical FED >= 0.70 (only if discovered)
  for (const v of Object.values(state.victims)) {
    const key = `victim_crit_${v.id}`;
    if (
      v.discovered &&
      v.status === 'critical' &&
      v.fed >= FED_CRITICAL &&
      !state.triggeredTakeoverKeys.includes(key)
    ) {
      state.triggeredTakeoverKeys.push(key);
      state.activeTakeover = {
        id: `takeover_vic_${state.tick}`,
        type: 'victim_critical',
        triggeredAtS: state.timeS,
        roomId: v.roomId,
        title: `【0.3x 接管窗口】${v.name} 生命体征骤降！`,
        situation: `${v.name} 吸入过量毒烟（FED 已达 ${(v.fed * 100).toFixed(0)}%），意识开始模糊！`,
        windowDurationS: 6,
        options: [
          {
            id: 'share_air',
            label: '为被困者佩戴备用他救面罩供气',
            description: '立刻显著减缓其 FED 恶化（回降 0.12），代价是当前内攻班组额外消耗 20s 空呼。',
            riskTag: 'safe',
          },
          {
            id: 'keep_pushing',
            label: '保持现有节拍加快搬运/灭火',
            description: '不消耗额外空呼，全力抢时间。',
            riskTag: 'risky',
          },
        ],
      };
      return;
    }
  }

  // 4. SCBA low air alarm (<30% warning before 25% hard auto-abort)
  for (const ff of Object.values(state.crew)) {
    const ratio = ff.scbaRemainingS / ff.scbaCapacityS;
    const key = `scba_warn_${ff.id}`;
    if (
      ff.locationRoomId !== 'exterior' &&
      ratio <= AUTO_ABORT_SCBA_RATIO + 0.06 &&
      ratio > 0.05 &&
      !state.triggeredTakeoverKeys.includes(key)
    ) {
      state.triggeredTakeoverKeys.push(key);
      ff.scbaAlarmTriggered = true;
      state.activeTakeover = {
        id: `takeover_scba_${state.tick}`,
        type: 'scba_alarm',
        triggeredAtS: state.timeS,
        roomId: ff.locationRoomId,
        title: `【0.3x 接管窗口】${ff.name} 空呼低压警报鸣响！`,
        situation: `${ff.name} 空呼余量仅剩 ${Math.round(ratio * 100)}%！是否立刻执行撤离换瓶？`,
        windowDurationS: 6,
        options: [
          {
            id: 'withdraw_now',
            label: '立即中止当前内攻，安全撤出换瓶',
            description: '严格遵守安全规程，零伤亡风险。',
            riskTag: 'safe',
          },
          {
            id: 'extend_20s',
            label: '放宽自动撤离红线至 15%，再抢 25 秒',
            description: '争取完成手头搜救或灭火，但极大压缩撤离余量。',
            riskTag: 'risky',
          },
        ],
      };
      return;
    }
  }
}

export function resolveTakeoverChoice(
  state: TruthState,
  level: LevelConfig,
  optionId: string
): boolean {
  const ev: TakeoverEvent | null = state.activeTakeover;
  if (!ev) return false;
  const valid = ev.options.find((o) => o.id === optionId);
  if (!valid) return false;

  ev.resolvedOptionId = optionId;
  const targetRoom =
    state.rooms[ev.roomId] ??
    Object.values(state.rooms).find((r) => r.hasFire) ??
    Object.values(state.rooms)[0];
  const hottestFireRoom =
    Object.values(state.rooms).find((r) => r.hasFire) ?? targetRoom;

  switch (ev.type) {
    case 'door_breach': {
      if (optionId === 'pulse_fog' && hottestFireRoom) {
        hottestFireRoom.smokeTempC = Math.max(120, hottestFireRoom.smokeTempC - 55);
        hottestFireRoom.standingWaterL += 10;
        hottestFireRoom.waterDepthMm = hottestFireRoom.standingWaterL / hottestFireRoom.areaM2;
      } else if (optionId === 'rush_in') {
        const firstCrew = Object.values(state.crew)[0];
        if (firstCrew) firstCrew.heatStress = Math.min(0.9, firstCrew.heatStress + 0.25);
      }
      break;
    }
    case 'flashover_precursor': {
      if (optionId === 'ceiling_fog_burst' && targetRoom) {
        targetRoom.smokeTempC = Math.max(200, targetRoom.smokeTempC - 95);
        targetRoom.hrrKw = Math.max(200, targetRoom.hrrKw - 350);
        targetRoom.standingWaterL += 22;
        targetRoom.waterDepthMm = targetRoom.standingWaterL / targetRoom.areaM2;
      } else if (optionId === 'emergency_retreat') {
        for (const cmd of state.commands) {
          if (cmd.status === 'active' && cmd.isInterior) {
            abortCommand(state, level, cmd.id, '闪燃前兆紧急撤离');
          }
        }
      } else if (optionId === 'hold_direct' && targetRoom) {
        targetRoom.hrrKw = Math.max(100, targetRoom.hrrKw - 750);
        targetRoom.standingWaterL += 45;
        targetRoom.waterDepthMm = targetRoom.standingWaterL / targetRoom.areaM2;
        for (const ff of Object.values(state.crew)) {
          if (ff.locationRoomId === targetRoom.id) {
            ff.heatStress = Math.min(0.95, ff.heatStress + 0.35);
          }
        }
      }
      break;
    }
    case 'structural_warning': {
      if (optionId === 'evacuate_structure') {
        for (const cmd of state.commands) {
          if (cmd.status === 'active' && cmd.isInterior) {
            abortCommand(state, level, cmd.id, '结构坍塌预警紧急撤离');
          }
        }
      } else if (optionId === 'cool_structure_fog' && targetRoom) {
        targetRoom.smokeTempC = Math.max(180, targetRoom.smokeTempC - 120);
        targetRoom.hrrKw = Math.max(120, targetRoom.hrrKw - 320);
        targetRoom.structuralIntegrity = Math.min(0.55, targetRoom.structuralIntegrity + 0.14);
        targetRoom.standingWaterL += 24;
        targetRoom.waterDepthMm = targetRoom.standingWaterL / targetRoom.areaM2;
      }
      break;
    }
    case 'victim_critical': {
      if (optionId === 'share_air') {
        const v = Object.values(state.victims).find((x) => x.roomId === ev.roomId && x.status === 'critical');
        if (v) v.fed = Math.max(0.45, v.fed - 0.12);
        for (const ff of Object.values(state.crew)) {
          if (ff.locationRoomId !== 'exterior') {
            ff.scbaRemainingS = Math.max(15, ff.scbaRemainingS - 20);
          }
        }
      }
      break;
    }
    case 'scba_alarm': {
      if (optionId === 'withdraw_now') {
        for (const cmd of state.commands) {
          if (cmd.status === 'active' && cmd.isInterior) {
            abortCommand(state, level, cmd.id, '空呼低压主动撤离');
          }
        }
      } else if (optionId === 'extend_20s') {
        for (const cmd of state.commands) {
          if (cmd.status === 'active' && cmd.isInterior) {
            cmd.autoAbortScbaRatio = 0.15;
          }
        }
      }
      break;
    }
  }

  state.decisionLog.push({
    timeS: state.timeS,
    kind: 'takeover',
    label: `接管抉择：${valid.label}`,
    detail: ev.title,
    roomId: ev.roomId,
  });

  enqueueRadio(
    state,
    level,
    '现场班长',
    `接管动作执行完毕：「${valid.label}」。`,
    'warning',
    ev.roomId,
    true
  );

  state.activeTakeover = null;
  return true;
}
