import { NOZZLE_SPECS } from '../constants.js';
import type { RoomState, TruthState } from '../types.js';

export interface RoomWaterCooling {
  fireCoolingKw: number;
  smokeCoolingKw: number;
  runoffAddedL: number;
}

/**
 * WaterField: Computes active nozzle flow, evaporation heat absorption,
 * runoff accumulation, standing water depth, and water damage score.
 * (GDD §6.5: Direct jet suppresses seat fast but causes heavy runoff;
 * Fog nozzle evaporates efficiently in hot smoke to prevent flashover with low runoff.)
 */
export function stepWaterField(
  state: TruthState,
  dt: number
): Record<string, RoomWaterCooling> {
  const coolingByRoom: Record<string, RoomWaterCooling> = {};

  // Reset active flows; active attack commands will populate them
  for (const room of Object.values(state.rooms)) {
    room.activeNozzleMode = null;
    room.activeWaterFlowLPerS = 0;
    coolingByRoom[room.id] = {
      fireCoolingKw: 0,
      smokeCoolingKw: 0,
      runoffAddedL: 0,
    };
  }

  for (const cmd of state.commands) {
    if (cmd.status !== 'active') continue;
    if (cmd.type !== 'attack_fog' && cmd.type !== 'attack_direct') continue;

    const room: RoomState | undefined = state.rooms[cmd.targetRoomId];
    if (!room) continue;

    const mode = cmd.type === 'attack_fog' ? 'fog' : 'direct';
    const spec = NOZZLE_SPECS[mode];
    const isExteriorWindowAttack = !cmd.isInterior;
    // Exterior attack through window has slightly reduced reach efficiency vs interior
    const reachFactor = isExteriorWindowAttack ? 0.72 : 1.0;

    if (state.firstWaterAtS === null) {
      state.firstWaterAtS = state.timeS;
    }

    room.activeNozzleMode = mode;
    room.activeWaterFlowLPerS += spec.flowLPerS;

    const waterAppliedL = spec.flowLPerS * dt;
    // Evaporation scales with room heat (hotter rooms evaporate more water)
    const heatFactor = Math.min(1.0, Math.max(0.25, (room.smokeTempC - 60) / 380));
    const effectiveEvapRatio = Math.min(0.95, spec.evapEfficiency * (0.45 + 0.55 * heatFactor));
    const evaporatedL = waterAppliedL * effectiveEvapRatio;
    const runoffL = Math.max(0, waterAppliedL - evaporatedL);

    room.standingWaterL += runoffL;
    // 1 L over 1 m² = 1 mm depth
    room.waterDepthMm = room.standingWaterL / Math.max(1, room.areaM2);
    room.waterDamageScore = room.waterDepthMm * room.areaM2 * room.valueFactor;

    const fireCoolKw = spec.flowLPerS * spec.fireSuppressKwPerL * reachFactor;
    const smokeCoolKw = spec.flowLPerS * spec.smokeCoolKwPerL * reachFactor;

    coolingByRoom[room.id].fireCoolingKw += fireCoolKw;
    coolingByRoom[room.id].smokeCoolingKw += smokeCoolKw;
    coolingByRoom[room.id].runoffAddedL += runoffL;
  }

  return coolingByRoom;
}
