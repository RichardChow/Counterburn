import {
  AMBIENT_TEMP_C,
  EXTINGUISHED_HRR_THRESHOLD_KW,
  FLASHOVER_RADIATION_KW_M2,
  FLASHOVER_TEMP_C,
} from '../constants.js';
import type { OpeningState, RoomState, TruthState } from '../types.js';
import type { RoomWaterCooling } from './waterField.js';

function getRoomVentilationFactor(state: TruthState, roomId: string): {
  exteriorVentAreaM2: number;
  oxygenFactor: number;
} {
  let exteriorVentAreaM2 = 0;
  let interiorVentAreaM2 = 0;

  for (const op of Object.values(state.openings)) {
    const isOpen = op.status === 'open' || op.status === 'breached';
    const isAjar = op.status === 'ajar';
    if (!isOpen && !isAjar) continue;
    const effArea = isOpen ? op.areaM2 : op.areaM2 * 0.22;

    if (
      (op.fromRoomId === 'exterior' && op.toRoomId === roomId) ||
      (op.toRoomId === 'exterior' && op.fromRoomId === roomId)
    ) {
      exteriorVentAreaM2 += effArea;
    } else if (op.fromRoomId === roomId || op.toRoomId === roomId) {
      interiorVentAreaM2 += effArea;
    }
  }

  // Closed room still has leakage + interior air, but breaking an exterior window feeds fresh O2!
  const oxygenFactor = Math.min(1.42, 0.86 + exteriorVentAreaM2 * 0.22 + interiorVentAreaM2 * 0.04);
  return { exteriorVentAreaM2, oxygenFactor };
}

/**
 * FireField: t² growth model (Q = α·t²), oxygen/ventilation coupling,
 * water suppression, flashover dual criteria, spread across open doors, and reignition.
 */
export function stepFireField(
  state: TruthState,
  coolingByRoom: Record<string, RoomWaterCooling>,
  dt: number
): void {
  const spreadTargets: string[] = [];

  for (const room of Object.values(state.rooms)) {
    const cooling = coolingByRoom[room.id] ?? {
      fireCoolingKw: 0,
      smokeCoolingKw: 0,
      runoffAddedL: 0,
    };

    const { oxygenFactor } = getRoomVentilationFactor(state, room.id);

    // Radiative flux at floor scales with upper smoke layer temperature (Stefan-Boltzmann approximation)
    const tempK = room.smokeTempC + 273.15;
    const ambK = AMBIENT_TEMP_C + 273.15;
    // Emissivity increases as smoke layer thickens & drops closer to floor (blackbody-approaching soot layer)
    const layerFraction = Math.min(1, Math.max(0.1, (room.ceilingHeightM - room.smokeHeightM) / room.ceilingHeightM));
    const emissivity = 0.50 + 0.45 * layerFraction;
    const sigma = 5.67e-11; // kW / (m²·K⁴)
    const viewFactor = 0.65 + 0.32 * layerFraction;
    room.floorRadiationKwM2 = Math.max(
      0,
      emissivity * viewFactor * sigma * (Math.pow(tempK, 4) - Math.pow(ambK, 4))
    );

    if (room.hasFire) {
      if (room.fuelRemainingKg <= 0.1) {
        room.hrrKw = Math.max(0, room.hrrKw - 120 * dt);
        if (room.hrrKw < EXTINGUISHED_HRR_THRESHOLD_KW) {
          room.hasFire = false;
          room.hrrKw = 0;
        }
        continue;
      }

      // Natural t² growth rate: dQ/dt = 2·α·t (modulated by oxygen supply)
      room.fireTimeS += dt;
      const naturalGrowthRateKwPerS = 2 * room.alphaKwPerS2 * room.fireTimeS * oxygenFactor;

      // Water cooling removes heat from fire seat
      const waterSuppressionKwPerS = cooling.fireCoolingKw * 0.24;

      if (waterSuppressionKwPerS > naturalGrowthRateKwPerS) {
        room.hrrKw = Math.max(0, room.hrrKw - (waterSuppressionKwPerS - naturalGrowthRateKwPerS) * dt);
        // Push back effective fireTime slightly so suppression meaningfully buys time
        room.fireTimeS = Math.max(60, room.fireTimeS - dt * 1.4);
      } else {
        const capHrr = room.flashover ? room.maxHrrKw * 1.25 : room.maxHrrKw * Math.min(1.1, oxygenFactor);
        room.hrrKw = Math.min(capHrr, room.hrrKw + (naturalGrowthRateKwPerS - waterSuppressionKwPerS) * dt);
      }

      // Flashover dual check (GDD §6.1): BOTH smokeTemp >= 600°C AND floorRadiation >= 20 kW/m²
      if (
        !room.flashover &&
        room.smokeTempC >= FLASHOVER_TEMP_C &&
        room.floorRadiationKwM2 >= FLASHOVER_RADIATION_KW_M2
      ) {
        room.flashover = true;
        room.hrrKw = Math.max(room.hrrKw, room.maxHrrKw * 1.15);
        state.decisionLog.push({
          timeS: state.timeS,
          kind: 'event',
          label: `闪燃爆发：${room.name}`,
          detail: `上层烟温 ${Math.round(room.smokeTempC)}℃、地面热辐射 ${room.floorRadiationKwM2.toFixed(1)} kW/m²，室内可燃物全面引燃！`,
          roomId: room.id,
        });
      }

      // Fuel consumption: ~18 MJ/kg average mixed furniture -> 18,000 kJ/kg
      const fuelBurnedKg = (room.hrrKw * dt) / 18000;
      room.fuelRemainingKg = Math.max(0, room.fuelRemainingKg - fuelBurnedKg);

      // Burned area growth
      const areaGrowthRateM2PerS = room.flashover
        ? 0.24
        : (room.hrrKw / Math.max(1000, room.maxHrrKw)) * 0.045;
      room.burnedAreaM2 = Math.min(room.areaM2, room.burnedAreaM2 + areaGrowthRateM2PerS * dt);

      // Residual ember heat accumulates with burned area
      room.residualEmberHeat = Math.min(1, room.residualEmberHeat + dt * 0.004);
      room.overhauled = false;

      // Check extinguishment
      if (room.hrrKw <= EXTINGUISHED_HRR_THRESHOLD_KW) {
        room.hasFire = false;
        room.hrrKw = 0;
        room.flashover = false;
        // Cap ember heat on initial knockdown so there is a realistic smoldering incubation window for overhaul
        room.residualEmberHeat = Math.min(room.residualEmberHeat, 0.74);
        state.decisionLog.push({
          timeS: state.timeS,
          kind: 'event',
          label: `明火扑灭：${room.name}`,
          detail: room.overhauled
            ? '明火已扑灭且余火已清理。'
            : '明火暂熄，但阴燃余热仍存，建议执行「余火清理」防止复燃。',
          roomId: room.id,
        });
      }

      // Check spread to adjacent rooms through open/ajar doors when very hot or flashed over
      if (room.flashover || room.smokeTempC > 520) {
        for (const op of Object.values(state.openings) as OpeningState[]) {
          if (op.status !== 'open' && op.status !== 'breached' && op.status !== 'ajar') continue;
          const neighborId =
            op.fromRoomId === room.id ? op.toRoomId : op.toRoomId === room.id ? op.fromRoomId : null;
          if (!neighborId || neighborId === 'exterior') continue;
          const neighbor = state.rooms[neighborId];
          if (neighbor && !neighbor.hasFire && neighbor.fuelRemainingKg > 2 && neighbor.smokeTempC > 340) {
            spreadTargets.push(neighborId);
          }
        }
      }
    } else {
      // No active flame: check reignition risk if not overhauled
      const isBeingOverhauled = state.commands.some(
        (c) => c.status === 'active' && c.type === 'overhaul' && c.targetRoomId === room.id
      );
      if (!room.overhauled && room.residualEmberHeat > 0.35 && room.fuelRemainingKg > 5) {
        // Cooling with water or active overhaul suppresses smoldering embers
        if (cooling.fireCoolingKw > 0 || isBeingOverhauled) {
          room.residualEmberHeat = Math.max(0, room.residualEmberHeat - dt * 0.04);
        } else if (room.smokeTempC > 125) {
          // Smoldering polyurethane / timber reheats if room remains warm without overhaul
          room.residualEmberHeat = Math.min(1, room.residualEmberHeat + dt * 0.0085);
          if (room.residualEmberHeat >= 0.92) {
            room.hasFire = true;
            room.hrrKw = 260;
            room.fireTimeS = 140;
            room.reignitionCount += 1;
            room.residualEmberHeat = 0.5;
            state.decisionLog.push({
              timeS: state.timeS,
              kind: 'event',
              label: `发生复燃：${room.name}`,
              detail: '未及时清理余火，阴燃重新引燃（每次复燃扣 15 分）。',
              roomId: room.id,
            });
          }
        }
      } else {
        room.residualEmberHeat = Math.max(0, room.residualEmberHeat - dt * 0.005);
      }
    }
  }

  for (const targetId of spreadTargets) {
    const r = state.rooms[targetId];
    if (r && !r.hasFire) {
      r.hasFire = true;
      r.alphaKwPerS2 = 0.012;
      r.fireTimeS = 120;
      r.hrrKw = 180;
      r.burnedAreaM2 = Math.max(r.burnedAreaM2, 0.8);
      state.decisionLog.push({
        timeS: state.timeS,
        kind: 'event',
        label: `火势蔓延：${r.name}`,
        detail: '高温烟气通过敞开通道引燃相邻房间。',
        roomId: r.id,
      });
    }
  }
}
