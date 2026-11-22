import { AMBIENT_TEMP_C } from '../constants.js';
import type { RoomState, TruthState } from '../types.js';
import type { RoomWaterCooling } from './waterField.js';

/**
 * SmokeField: Two-zone model per room (upper hot smoke layer + lower clear layer).
 * Outputs the critical visible quantities:
 * - smokeTempC (℃)
 * - smokeHeightM (m from floor to smoke interface; <1.5m = standing impairment)
 * - coPpm (carbon monoxide concentration)
 * - visibilityM (≈ 3 / K)
 */
export function stepSmokeField(
  state: TruthState,
  coolingByRoom: Record<string, RoomWaterCooling>,
  dt: number
): void {
  const tempDeltas: Record<string, number> = {};
  const heightDeltas: Record<string, number> = {};
  const coDeltas: Record<string, number> = {};

  for (const id of Object.keys(state.rooms)) {
    tempDeltas[id] = 0;
    heightDeltas[id] = 0;
    coDeltas[id] = 0;
  }

  for (const room of Object.values(state.rooms)) {
    const cooling = coolingByRoom[room.id] ?? {
      fireCoolingKw: 0,
      smokeCoolingKw: 0,
      runoffAddedL: 0,
    };

    const roomVolM3 = room.areaM2 * room.ceilingHeightM;
    // Effective thermal mass of upper smoke zone + surface lining (calibrated for 5:30-5:50 Level 3 flashover)
    const thermalMass = Math.max(35, roomVolM3 * 6.02);

    // Natural wall/ceiling convective & radiative heat loss (concrete stairwell shaft retains buoyant plume heat better)
    const lossFactor = room.isStairwell ? 0.042 : 0.098;
    const boundaryLossKw = Math.max(0, (room.smokeTempC - AMBIENT_TEMP_C) * room.areaM2 * lossFactor);

    // Check exterior openings for smoke venting (roof_vent on top floor provides strong buoyant exhaust!)
    let exteriorVentAreaM2 = 0;
    let roofVentBonus = 1.0;
    for (const op of Object.values(state.openings)) {
      const isOpen = op.status === 'open' || op.status === 'breached';
      if (!isOpen) continue;
      if (
        (op.fromRoomId === 'exterior' && op.toRoomId === room.id) ||
        (op.toRoomId === 'exterior' && op.fromRoomId === room.id)
      ) {
        exteriorVentAreaM2 += op.areaM2;
        if (op.type === 'roof_vent') {
          roofVentBonus = 2.6;
        }
      }
    }

    // Exterior ventilation vents hot smoke out (lifts smoke height, moderate heat venting;
    // uncoordinated venting feeds O2 in fireField and can accelerate flashover!
    // Roof skylight vents on top of stairwells draw hot buoyant smoke out aggressively.)
    const ventHeatLossKw =
      exteriorVentAreaM2 > 0
        ? exteriorVentAreaM2 * Math.max(0, room.smokeTempC - AMBIENT_TEMP_C) * 0.62 * roofVentBonus
        : 0;

    // Convective fraction of HRR entering upper smoke layer (~0.68)
    const convectiveHrrKw = room.hrrKw * 0.68;
    const netHeatKw = convectiveHrrKw - boundaryLossKw - ventHeatLossKw - cooling.smokeCoolingKw * 1.15;

    tempDeltas[room.id] += (netHeatKw / thermalMass) * dt;

    // Smoke layer descent from fire plume vs venting lift
    const smokeFillMPerS = room.hasFire
      ? (room.hrrKw / Math.max(800, room.areaM2 * 90)) * 0.0072
      : 0;
    const ventLiftMPerS =
      exteriorVentAreaM2 > 0
        ? (exteriorVentAreaM2 / Math.max(4, room.areaM2)) * 0.16 * roofVentBonus * (room.ceilingHeightM - room.smokeHeightM)
        : 0;
    const passiveClearMPerS = !room.hasFire && room.smokeTempC < 120 ? 0.004 : 0;

    heightDeltas[room.id] += (ventLiftMPerS + passiveClearMPerS - smokeFillMPerS) * dt;

    // CO production (higher when under-ventilated, i.e., exteriorVentAreaM2 == 0)
    const underVentMultiplier = exteriorVentAreaM2 === 0 ? 1.45 : 0.85;
    const coGenPpmPerS = room.hasFire ? (room.hrrKw / Math.max(10, roomVolM3)) * 0.65 * underVentMultiplier : 0;
    const coVentPpmPerS = exteriorVentAreaM2 > 0 ? room.coPpm * 0.025 * roofVentBonus * exteriorVentAreaM2 : 0;
    coDeltas[room.id] += (coGenPpmPerS - coVentPpmPerS) * dt;
  }

  // Inter-room smoke & heat propagation across interior & vertical stairwell openings
  for (const op of Object.values(state.openings)) {
    if (op.fromRoomId === 'exterior' || op.toRoomId === 'exterior') continue;
    const a: RoomState | undefined = state.rooms[op.fromRoomId];
    const b: RoomState | undefined = state.rooms[op.toRoomId];
    if (!a || !b) continue;

    // Base horizontal thermal & smoke exchange rate (1/s scaled by opening area)
    const baseConductance =
      op.status === 'open' || op.status === 'breached'
        ? 0.0042 * op.areaM2
        : op.status === 'ajar'
          ? 0.0018 * op.areaM2
          : 0.0002 * op.areaM2;

    const isVertical = op.type === 'stairwell' || a.floorIndex !== b.floorIndex;

    if (isVertical && (op.status === 'open' || op.status === 'breached' || op.status === 'ajar')) {
      // Stack Effect (GDD §6.2): Buoyancy drives hot smoke upward 5-8x faster than horizontal spread!
      const lower = a.floorIndex <= b.floorIndex ? a : b;
      const upper = lower === a ? b : a;
      const dTempUp = lower.smokeTempC - upper.smokeTempC;

      if (dTempUp > 2) {
        const floorSpan = Math.max(1, upper.floorIndex - lower.floorIndex);
        // 6.0x to 8.0x vertical stack multiplier driven by ΔT × height (GDD §6.2: 5-8x horizontal)
        const stackMul = 6.0 + Math.min(2.0, (dTempUp / 160) * floorSpan);
        const stackConductance = baseConductance * stackMul;
        const tempFlux = dTempUp * stackConductance * dt;

        // Rising chimney plume rapidly heats upper stairwell while drawing modest cooling from lower segment
        tempDeltas[lower.id] -= tempFlux * 0.12;
        tempDeltas[upper.id] += tempFlux * 1.08;

        // Smoke descends aggressively in upper stairwell receiving buoyant plume
        const dHeight = upper.smokeHeightM - lower.smokeHeightM;
        const plumeFill = Math.max(0.0025, dTempUp / 32000) * stackMul * dt;
        const heightFlux = Math.max(0, dHeight) * stackConductance * 0.85 * dt + plumeFill;
        heightDeltas[upper.id] -= heightFlux;
        heightDeltas[lower.id] += Math.min(0.015 * dt, heightFlux * 0.15);

        const dCo = Math.max(0, lower.coPpm - upper.coPpm);
        const coFlux = dCo * stackConductance * 1.2 * dt;
        coDeltas[lower.id] -= coFlux * 0.15;
        coDeltas[upper.id] += coFlux * 0.92;
      } else {
        // Gentle reverse equalization if upper is somehow warmer than lower
        const tempFlux = (a.smokeTempC - b.smokeTempC) * baseConductance * 0.5 * dt;
        tempDeltas[a.id] -= tempFlux * (b.areaM2 / (a.areaM2 + b.areaM2));
        tempDeltas[b.id] += tempFlux * (a.areaM2 / (a.areaM2 + b.areaM2));
      }
      continue;
    }

    // Buoyant chimney draft: an open door between a hot burning room and a stairwell draws hot smoke strongly into the shaft
    const stairwellDraftMul =
      (a.isStairwell !== b.isStairwell) && (a.hasFire || b.hasFire) && (op.status === 'open' || op.status === 'breached')
        ? 4.2
        : 1.0;

    const dTemp = a.smokeTempC - b.smokeTempC;
    const tempFlux = dTemp * baseConductance * stairwellDraftMul * dt;
    tempDeltas[a.id] -= tempFlux * (b.areaM2 / (a.areaM2 + b.areaM2)) * (stairwellDraftMul > 1 && a.hasFire ? 0.25 : 1.0);
    tempDeltas[b.id] += tempFlux * (a.areaM2 / (a.areaM2 + b.areaM2)) * (stairwellDraftMul > 1 && b.hasFire ? 0.25 : 1.0);

    // Smoke layer equalizes from thicker (lower height) to clearer (higher height) room
    const dHeight = b.smokeHeightM - a.smokeHeightM;
    const heightFlux = dHeight * baseConductance * 0.9 * dt;
    heightDeltas[a.id] += heightFlux * 0.3;
    heightDeltas[b.id] -= heightFlux * 0.85;

    const dCo = a.coPpm - b.coPpm;
    const coFlux = dCo * baseConductance * 1.4 * dt;
    coDeltas[a.id] -= coFlux * 0.35;
    coDeltas[b.id] += coFlux * 0.75;
  }

  // Apply deltas & clamp to physical bounds
  for (const room of Object.values(state.rooms)) {
    room.smokeTempC = Math.max(AMBIENT_TEMP_C, Math.min(1150, room.smokeTempC + tempDeltas[room.id]));
    room.smokeHeightM = Math.max(0.25, Math.min(room.ceilingHeightM, room.smokeHeightM + heightDeltas[room.id]));
    room.coPpm = Math.max(0, Math.min(12000, room.coPpm + coDeltas[room.id]));

    // Visibility V ≈ 3 / K, where extinction coefficient K scales with smoke thickness & CO proxy
    const smokeThickness = Math.max(0.01, (room.ceilingHeightM - room.smokeHeightM) / room.ceilingHeightM);
    const extinctionK = Math.max(0.15, (room.coPpm / 450) * (0.4 + smokeThickness * 1.8));
    room.visibilityM = Math.max(0.4, Math.min(20, 3.0 / extinctionK));
  }
}
