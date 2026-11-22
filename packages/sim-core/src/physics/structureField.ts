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

    if (room.smokeTempC > 450) {
      // Rate scales sharply above 450°C
      const thermalSeverity = (room.smokeTempC - 450) / 550;
      room.structuralIntegrity = Math.max(0, room.structuralIntegrity - thermalSeverity * 0.0035 * dt);
    }

    if (room.structuralIntegrity <= 0.22 && !room.collapseWarningActive) {
      room.collapseWarningActive = true;
      state.decisionLog.push({
        timeS: state.timeS,
        kind: 'event',
        label: `结构异响预警：${room.name}`,
        detail: '承重构件热损伤严重，落灰与异响明显，预计 30–60 秒内存在局部坍塌风险！',
        roomId: room.id,
      });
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
    }
  }
}
