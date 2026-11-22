import {
  FED_CRITICAL,
  FED_FATAL,
  FED_INCAPACITATED,
  SMOKE_DANGER_HEIGHT_M,
} from '../constants.js';
import type { TruthState } from '../types.js';

/**
 * HumanField:
 * - Victims accumulate FED (Fractional Effective Dose) from CO + radiant/convective heat.
 * - Firefighters are protected from CO by SCBA, but consume air (300s interior budget)
 *   and suffer thermal stress in extreme heat / flashover or when SCBA runs dry.
 */
export function stepHumanField(state: TruthState, dt: number): void {
  // 1. Victims
  for (const victim of Object.values(state.victims)) {
    if (victim.status === 'rescued' || victim.status === 'dead') continue;
    const room = state.rooms[victim.roomId];
    if (!room) continue;

    // CO dose rate (ISO 13571 inspired approximation scaled to mission pacing)
    const smokeExposure = room.smokeHeightM < SMOKE_DANGER_HEIGHT_M
      ? 1.0 + (SMOKE_DANGER_HEIGHT_M - room.smokeHeightM) * 0.75
      : 0.42;

    const coRatePerS = (room.coPpm / 450000) * smokeExposure;
    // Thermal dose kicks in above 70°C convective or high floor radiation
    const heatRatePerS =
      room.smokeTempC > 120 && room.smokeHeightM < 1.8
        ? ((room.smokeTempC - 120) / 140000) * smokeExposure
        : 0;
    const radRatePerS = room.floorRadiationKwM2 > 2.5 ? (room.floorRadiationKwM2 - 2.5) / 8000 : 0;

    // Closet offers partial shielding for hidden child until room flashes over
    const shelterFactor = victim.hidden && !room.flashover ? 0.65 : 1.0;

    victim.fed = Math.min(
      1.05,
      victim.fed + (coRatePerS + heatRatePerS + radRatePerS) * victim.fedVulnerability * shelterFactor * dt
    );

    if (victim.fed >= FED_FATAL) {
      victim.status = 'dead';
      victim.diedAtS = state.timeS;
    } else if (victim.fed >= FED_CRITICAL) {
      victim.status = 'critical';
    } else if (victim.fed >= FED_INCAPACITATED || victim.mobility === 'immobile') {
      victim.status = 'incapacitated';
    } else {
      victim.status = 'normal';
    }
  }

  // 2. Firefighters
  for (const ff of Object.values(state.crew)) {
    if (ff.status === 'down') continue;

    const isInside = ff.locationRoomId !== 'exterior';
    if (!isInside) {
      // Recover heat stress gradually outside
      ff.heatStress = Math.max(0, ff.heatStress - 0.025 * dt);
      continue;
    }

    const room = state.rooms[ff.locationRoomId];
    if (!room) continue;

    // Working exertion consumes SCBA at 1.0s/s (300s full capacity -> ~40% left after 180s inside!)
    const exertionRate = ff.status === 'working' ? 1.0 : 0.7;
    ff.scbaRemainingS = Math.max(0, ff.scbaRemainingS - exertionRate * dt);

    // Thermal load inside hot rooms / flashover
    if (room.collapsed) {
      ff.status = 'down';
      continue;
    }

    if (room.flashover) {
      ff.heatStress = Math.min(1, ff.heatStress + 0.085 * dt);
    } else if (room.smokeTempC > 480) {
      ff.heatStress = Math.min(1, ff.heatStress + ((room.smokeTempC - 480) / 4500) * dt);
    } else if (room.smokeHeightM < SMOKE_DANGER_HEIGHT_M && room.smokeTempC > 220) {
      ff.heatStress = Math.min(1, ff.heatStress + 0.004 * dt);
    }

    // Running completely out of air inside smoke is rapidly fatal
    if (ff.scbaRemainingS <= 0) {
      ff.heatStress = Math.min(1, ff.heatStress + 0.06 * dt);
    }

    if (ff.heatStress >= 1.0) {
      ff.status = 'down';
    } else if (ff.heatStress >= 0.65 && ff.status !== 'injured') {
      ff.status = 'injured';
    }
  }
}
