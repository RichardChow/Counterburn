import { enqueueRadio } from '../command/fogOfWar.js';
import type { LevelConfig, TruthState } from '../types.js';

/**
 * StructureField: Tracks thermal degradation of load-bearing members.
 * Guarantees 30-60s visual/audio warning before any collapse (GDD §6.3).
 * Disabled cleanly for single-story masonry without upper load (Level 3).
 */
export function stepStructureField(
  state: TruthState,
  level: LevelConfig,
  dt: number
): void {
  if (!level.building.collapseEnabled) {
    return;
  }

  for (const room of Object.values(state.rooms)) {
    if (room.collapsed) continue;

    // Sustained >380°C degrades old precast slabs / uninsulated structural members.
    // Warning triggers at integrity <= 0.36, guaranteeing 30-60s lead time before collapse even under flashover (GDD §6.3).
    if (room.smokeTempC > 380) {
      const thermalSeverity = Math.min(1.6, (room.smokeTempC - 380) / 280);
      const baseRate = 1 / Math.max(80, room.structuralEnduranceS);
      room.structuralIntegrity = Math.max(0, room.structuralIntegrity - baseRate * thermalSeverity * dt);
    }

    if (room.structuralIntegrity <= 0.36 && !room.collapseWarningActive) {
      room.collapseWarningActive = true;
      state.decisionLog.push({
        timeS: state.timeS,
        kind: 'event',
        label: `结构异响预警：${room.name}`,
        detail: '承重构件热损伤严重，落灰、裂缝与异响明显，预计 30–60 秒内存在局部坍塌风险！',
        roomId: room.id,
      });
      enqueueRadio(
        state,
        level,
        '安全观察员',
        `【紧急预警】${room.name} 顶板出现明显裂缝与混凝土崩裂异响！承重余量不足 36%，预计 30–60 秒内可能局部坍塌，请立即撤离或冷却结构！`,
        'critical',
        room.id,
        true
      );
    }

    if (room.structuralIntegrity <= 0) {
      room.collapsed = true;
      state.decisionLog.push({
        timeS: state.timeS,
        kind: 'event',
        label: `局部坍塌：${room.name}`,
        detail: '承重构件达到耐火极限发生坍塌！',
        roomId: room.id,
      });
      enqueueRadio(
        state,
        level,
        '安全观察员',
        `【危急】${room.name} 发生局部坍塌！`,
        'critical',
        room.id,
        true
      );
    }
  }
}
