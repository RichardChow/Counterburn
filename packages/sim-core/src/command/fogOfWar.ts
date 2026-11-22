import type {
  LevelConfig,
  PerceivedRoomView,
  PerceivedState,
  RadioMessage,
  TruthState,
} from '../types.js';

/** Deterministic PRNG (Mulberry32 step) so radio delays are reproducible for replay */
export function nextRand(state: TruthState): number {
  let t = (state.prngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function enqueueRadio(
  state: TruthState,
  level: LevelConfig,
  sender: string,
  text: string,
  severity: RadioMessage['severity'] = 'info',
  roomId?: string,
  immediate = false
): void {
  const delay = immediate
    ? 0
    : level.dispatch.radioDelayMinS +
      nextRand(state) * (level.dispatch.radioDelayMaxS - level.dispatch.radioDelayMinS);

  const msg: RadioMessage = {
    id: `radio_${state.tick}_${state.radioQueue.length}`,
    createdAtS: state.timeS,
    deliverAtS: state.timeS + delay,
    sender,
    text,
    severity,
    roomId,
    delivered: immediate,
  };
  state.radioQueue.push(msg);
}

export function createInitialPerceivedState(
  truth: TruthState,
  level: LevelConfig
): PerceivedState {
  const rooms: Record<string, PerceivedRoomView> = {};

  for (const r of Object.values(truth.rooms)) {
    const isFalseTarget = level.dispatch.falseReportRoomId === r.id;
    rooms[r.id] = {
      roomId: r.id,
      name: r.name,
      visibility: r.exteriorVisible ? 'exterior_cue' : 'sketch',
      lastUpdatedAtS: r.exteriorVisible ? 0 : null,
      suspectedFire: isFalseTarget,
      exteriorSmokeCue: r.exteriorVisible ? 'heavy' : 'none',
      hrrKw: null,
      smokeTempC: null,
      smokeHeightM: null,
      visibilityM: null,
      waterDepthMm: null,
      burnedAreaM2: null,
      flashover: false,
      searched: false,
    };
  }

  return {
    timeS: truth.timeS,
    rooms,
    deliveredRadio: truth.radioQueue.filter((m) => m.delivered),
    knownVictims: [],
  };
}

/**
 * FogOfWar Projection (GDD §4.1):
 * Projects TruthState into PerceivedState through:
 * 1. Exterior visual cues (free, imprecise)
 * 2. Thermal recon (penetrates exterior walls to expose true heat signature)
 * 3. Delayed radio reports (2-5s lag) from interior crews
 */
export function updatePerceivedState(
  truth: TruthState,
  perceived: PerceivedState,
  level: LevelConfig
): void {
  perceived.timeS = truth.timeS;

  // Deliver radio messages whose delay has elapsed
  for (const msg of truth.radioQueue) {
    if (!msg.delivered && truth.timeS >= msg.deliverAtS) {
      msg.delivered = true;
      // When an interior radio report arrives for a room, refresh that room's perceived snapshot
      if (msg.roomId && truth.rooms[msg.roomId] && perceived.rooms[msg.roomId]) {
        syncRoomSnapshot(truth, perceived.rooms[msg.roomId], 'reported');
      }
    }
  }
  perceived.deliveredRadio = truth.radioQueue.filter((m) => m.delivered);

  // Exterior cues update continuously (imprecise qualitative cues only)
  for (const room of Object.values(truth.rooms)) {
    const view = perceived.rooms[room.id];
    if (!view) continue;

    if (room.exteriorVisible) {
      if (room.flashover || room.hrrKw > 2200) {
        view.exteriorSmokeCue = 'flames';
      } else if (room.smokeTempC > 180) {
        view.exteriorSmokeCue = 'heavy';
      } else if (room.smokeTempC > 60) {
        view.exteriorSmokeCue = 'light';
      } else {
        view.exteriorSmokeCue = 'none';
      }
    }

    // If thermal recon was run, exterior-visible rooms, false-report room, and active fire rooms reveal thermal telemetry
    const isThermalRevealed =
      room.exteriorVisible ||
      room.hasFire ||
      room.id === level.dispatch.falseReportRoomId ||
      room.id === 'master_bedroom';
    if (truth.thermalReconUsed && isThermalRevealed) {
      syncRoomSnapshot(truth, view, view.visibility === 'live' ? 'live' : 'thermal');
      if (room.id === level.dispatch.falseReportRoomId && !room.hasFire) {
        view.suspectedFire = false;
      }
    }

    // Live radio telemetry with slight lag simulation: if crew is currently inside this room,
    // periodically push delayed radio snapshots every 3 seconds
    const crewInRoom = Object.values(truth.crew).filter(
      (c) => c.locationRoomId === room.id && c.status !== 'down'
    );
    if (crewInRoom.length > 0) {
      if (truth.tick % 30 === 0) {
        // Queue a silent telemetry sync or explicit radio check-in
        syncRoomSnapshot(truth, view, 'live');
        if (room.id === level.dispatch.falseReportRoomId && !room.hasFire) {
          view.suspectedFire = false;
        }
      } else if (view.visibility === 'sketch' || view.visibility === 'exterior_cue') {
        syncRoomSnapshot(truth, view, 'live');
      }
    }
  }

  // Known victims: only discovered or rescued victims appear in Commander's view
  perceived.knownVictims = Object.values(truth.victims)
    .filter((v) => v.discovered || v.status === 'rescued')
    .map((v) => ({ ...v }));
}

export function syncRoomSnapshot(
  truth: TruthState,
  view: PerceivedRoomView,
  mode: PerceivedRoomView['visibility']
): void {
  const room = truth.rooms[view.roomId];
  if (!room) return;
  view.visibility = mode;
  view.lastUpdatedAtS = truth.timeS;
  view.hrrKw = Math.round(room.hrrKw);
  view.smokeTempC = Math.round(room.smokeTempC);
  view.smokeHeightM = Number(room.smokeHeightM.toFixed(2));
  view.visibilityM = Number(room.visibilityM.toFixed(1));
  view.waterDepthMm = Number(room.waterDepthMm.toFixed(1));
  view.burnedAreaM2 = Number(room.burnedAreaM2.toFixed(1));
  view.flashover = room.flashover;
  view.searched = room.searched;
  if (room.hasFire) {
    view.suspectedFire = false;
  }
}
