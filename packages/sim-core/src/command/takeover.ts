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

  // 1. Door breach moment (front security door just opened)
  const frontDoor = state.openings['front_security_door'];
  if (
    frontDoor &&
    frontDoor.status === 'breached' &&
    !state.triggeredTakeoverKeys.includes('door_breach_front')
  ) {
    const lr = state.rooms['living_room'];
    if (lr && lr.smokeTempC > 220) {
      state.triggeredTakeoverKeys.push('door_breach_front');
      state.activeTakeover = {
        id: `takeover_breach_${state.tick}`,
        type: 'door_breach',
        triggeredAtS: state.timeS,
        roomId: 'entry_hall',
        title: '【0.3x 接管窗口】防盗门破开瞬间 · 门后热浪扑面',
        situation: `防盗门弹开，滚烫浓烟从门缝翻涌而出（客厅烟温 ${Math.round(lr.smokeTempC)}℃），回燃风险升高！请在慢镜窗口下达首名水枪手瞬间动作：`,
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

  // 2. Flashover precursor (living room smoke temp crosses 580°C)
  const lr = state.rooms['living_room'];
  if (
    lr &&
    lr.hasFire &&
    !lr.flashover &&
    lr.smokeTempC >= FLASHOVER_PRECURSOR_TEMP_C &&
    !state.triggeredTakeoverKeys.includes('flashover_precursor_living')
  ) {
    state.triggeredTakeoverKeys.push('flashover_precursor_living');
    state.activeTakeover = {
      id: `takeover_fo_${state.tick}`,
      type: 'flashover_precursor',
      triggeredAtS: state.timeS,
      roomId: 'living_room',
      title: '【0.3x 接管窗口】闪燃前兆！天花板出现滚燃火舌',
      situation: `客厅上层烟温突破 ${Math.round(lr.smokeTempC)}℃（逼近 600℃ 闪燃红线），滚燃火焰掠过顶棚！必须立刻做出不可撤回的决断：`,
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
  const lr = state.rooms['living_room'];

  switch (ev.type) {
    case 'door_breach': {
      if (optionId === 'pulse_fog' && lr) {
        lr.smokeTempC = Math.max(120, lr.smokeTempC - 55);
        lr.standingWaterL += 10;
        lr.waterDepthMm = lr.standingWaterL / lr.areaM2;
      } else if (optionId === 'rush_in') {
        const firstCrew = Object.values(state.crew)[0];
        if (firstCrew) firstCrew.heatStress = Math.min(0.9, firstCrew.heatStress + 0.25);
      }
      break;
    }
    case 'flashover_precursor': {
      if (optionId === 'ceiling_fog_burst' && lr) {
        lr.smokeTempC = Math.max(200, lr.smokeTempC - 95);
        lr.hrrKw = Math.max(200, lr.hrrKw - 350);
        lr.standingWaterL += 22;
        lr.waterDepthMm = lr.standingWaterL / lr.areaM2;
      } else if (optionId === 'emergency_retreat') {
        for (const cmd of state.commands) {
          if (cmd.status === 'active' && cmd.isInterior) {
            abortCommand(state, level, cmd.id, '闪燃前兆紧急撤离');
          }
        }
      } else if (optionId === 'hold_direct' && lr) {
        lr.hrrKw = Math.max(100, lr.hrrKw - 750);
        lr.standingWaterL += 45;
        lr.waterDepthMm = lr.standingWaterL / lr.areaM2;
        for (const ff of Object.values(state.crew)) {
          if (ff.locationRoomId === 'living_room') {
            ff.heatStress = Math.min(0.95, ff.heatStress + 0.35);
          }
        }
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
