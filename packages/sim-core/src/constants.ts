/**
 * Core physical & gameplay constants calibrated against GDD v0.3 (Level 3 benchmark).
 */

export const SIM_HZ = 10;
export const SIM_DT = 1 / SIM_HZ; // 0.1s deterministic tick

export const AMBIENT_TEMP_C = 22;

/** t² fire growth coefficients (kW/s²) */
export const FIRE_ALPHA = {
  slow: 0.0029,
  medium: 0.012,
  fast: 0.047,
  ultrafast: 0.188,
} as const;

/** Flashover dual criteria (GDD §6.1): BOTH must hold simultaneously */
export const FLASHOVER_TEMP_C = 600;
export const FLASHOVER_RADIATION_KW_M2 = 20;
export const FLASHOVER_PRECURSOR_TEMP_C = 580;

/** Smoke layer height below which standing firefighters suffer severe impairment */
export const SMOKE_DANGER_HEIGHT_M = 1.5;

/** FED thresholds (GDD §6.4) */
export const FED_INCAPACITATED = 0.3;
export const FED_CRITICAL = 0.7;
export const FED_FATAL = 1.0;

/** Command hard rules (GDD §4.2) */
export const MIN_INTERIOR_CREW = 2;
export const AUTO_ABORT_SCBA_RATIO = 0.25;
export const ABORT_WITHDRAW_PENALTY_S = 10;

/** Nozzle physical specs (GDD §6.5) */
export const NOZZLE_SPECS = {
  direct: {
    flowLPerS: 6.5,
    evapEfficiency: 0.34, // Heavy runoff in upper smoke -> strong water damage penalty
    fireSuppressKwPerL: 190, // Strong direct attack on fire seat
    smokeCoolKwPerL: 75, // Weak upper-layer smoke cooling
  },
  fog: {
    flowLPerS: 3.2,
    evapEfficiency: 0.82, // High evaporation in hot smoke layer -> low runoff
    fireSuppressKwPerL: 115, // Moderate fire seat suppression
    smokeCoolKwPerL: 270, // Very strong upper-layer cooling (prevents flashover!)
  },
  curtain: {
    flowLPerS: 4.0,
    evapEfficiency: 0.65,
    fireSuppressKwPerL: 70,
    smokeCoolKwPerL: 160,
  },
} as const;

/** Scoring weights (GDD §7.2) */
export const SCORE_WEIGHTS = {
  rescue: 0.35,
  extinguish: 0.25,
  waterDamage: 0.20,
  fireDamage: 0.20,
} as const;

export const SECONDARY_INJURY_PENALTY = 6;
export const EXTINGUISHED_HRR_THRESHOLD_KW = 15;
