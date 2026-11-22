import type { PerceivedState, RadioMessage, TruthState } from '@counterburn/sim-core';

/**
 * Strict 3-layer audio priority hierarchy (GDD §8.3):
 * Information Layer (Radio / SCBA Alarm / Takeover / Rule Reject)
 *   > Ambience Layer (Fire Roar / Crackle / Water Spray / Breach)
 *   > Emotion Layer (Subtle Tension Pad — NEVER masks Information cues!)
 */
export const AUDIO_LAYER_BASE_GAIN = {
  info: 1.0,
  ambience: 0.52,
  emotion: 0.24,
} as const;

export const AUDIO_DUCK_FACTOR = {
  ambience: 0.45, // -6.9 dB while info audio speaks
  emotion: 0.22, // -13.1 dB while info audio speaks
} as const;

export interface AudioBusSnapshot {
  initialized: boolean;
  muted: boolean;
  masterVolume: number;
  duckingActive: boolean;
  layerGains: {
    info: number;
    ambience: number;
    emotion: number;
  };
}

/**
 * Procedural Web Audio API 3-layer audio engine.
 * - Zero external binary audio assets needed
 * - Strict 3-bus hierarchy with automatic ducking when Info cues fire
 * - Safe no-op in SSR / Node test environments
 */
export class CounterburnAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private infoBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private emotionBus: GainNode | null = null;

  // Continuous ambience / emotion nodes
  private fireGain: GainNode | null = null;
  private fireFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private droneGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneTensionOsc: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private masterVolume = 0.72;
  private duckUntilMs = 0;
  private lastDeliveredRadioCount = 0;
  private lastTakeoverId: string | null = null;
  private lastScbaAlarmTick = 0;
  private lastCrackleTimeMs = 0;
  private lastBreachedOpeningsCount = 0;

  /** Must be called from a user gesture (e.g. Confirm Dispatch or Unmute click) */
  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.setupGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private setupGraph(ctx: AudioContext): void {
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
    this.masterGain.connect(ctx.destination);

    // 3 Priority Buses
    this.infoBus = ctx.createGain();
    this.infoBus.gain.value = AUDIO_LAYER_BASE_GAIN.info;
    this.infoBus.connect(this.masterGain);

    this.ambienceBus = ctx.createGain();
    this.ambienceBus.gain.value = AUDIO_LAYER_BASE_GAIN.ambience;
    this.ambienceBus.connect(this.masterGain);

    this.emotionBus = ctx.createGain();
    this.emotionBus.gain.value = AUDIO_LAYER_BASE_GAIN.emotion;
    this.emotionBus.connect(this.masterGain);

    // Build reusable 2-second procedural noise buffer (pink-ish spectrum)
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
      b6 = white * 0.115926;
    }
    this.noiseBuffer = buffer;

    // Ambience Layer: Continuous Fire Roar Loop
    const fireSrc = ctx.createBufferSource();
    fireSrc.buffer = buffer;
    fireSrc.loop = true;
    this.fireFilter = ctx.createBiquadFilter();
    this.fireFilter.type = 'lowpass';
    this.fireFilter.frequency.value = 220;
    this.fireFilter.Q.value = 1.1;
    this.fireGain = ctx.createGain();
    this.fireGain.gain.value = 0.0;
    fireSrc.connect(this.fireFilter);
    this.fireFilter.connect(this.fireGain);
    this.fireGain.connect(this.ambienceBus);
    fireSrc.start();

    // Ambience Layer: Continuous Water / Fog Nozzle Steam Loop
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = buffer;
    waterSrc.loop = true;
    this.waterFilter = ctx.createBiquadFilter();
    this.waterFilter.type = 'bandpass';
    this.waterFilter.frequency.value = 1800;
    this.waterFilter.Q.value = 0.9;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0.0;
    waterSrc.connect(this.waterFilter);
    this.waterFilter.connect(this.waterGain);
    this.waterGain.connect(this.ambienceBus);
    waterSrc.start();

    // Emotion Layer: Subtle Cinematic Dark Tension Pad (D1 + A1 + dynamic tension overtone)
    const rootOsc = ctx.createOscillator();
    rootOsc.type = 'triangle';
    rootOsc.frequency.value = 73.42; // D2

    const fifthOsc = ctx.createOscillator();
    fifthOsc.type = 'sine';
    fifthOsc.frequency.value = 110.0; // A2

    this.droneTensionOsc = ctx.createOscillator();
    this.droneTensionOsc.type = 'sawtooth';
    this.droneTensionOsc.frequency.value = 77.78; // Eb2 minor-2nd tension undertone
    const tensionMix = ctx.createGain();
    tensionMix.gain.value = 0.12;

    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 180;

    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.0;

    rootOsc.connect(this.droneFilter);
    fifthOsc.connect(this.droneFilter);
    this.droneTensionOsc.connect(tensionMix);
    tensionMix.connect(this.droneFilter);
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.emotionBus);

    rootOsc.start();
    fifthOsc.start();
    this.droneTensionOsc.start();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  /** Duck Ambience & Emotion buses whenever an Information Layer cue plays */
  private duckLowerBuses(durationS: number): void {
    const nowMs = Date.now();
    this.duckUntilMs = Math.max(this.duckUntilMs, nowMs + durationS * 1000);
    if (!this.ctx || !this.ambienceBus || !this.emotionBus) return;

    const now = this.ctx.currentTime;
    this.ambienceBus.gain.cancelScheduledValues(now);
    this.ambienceBus.gain.setTargetAtTime(
      AUDIO_LAYER_BASE_GAIN.ambience * AUDIO_DUCK_FACTOR.ambience,
      now,
      0.03
    );
    this.ambienceBus.gain.setTargetAtTime(AUDIO_LAYER_BASE_GAIN.ambience, now + durationS, 0.35);

    this.emotionBus.gain.cancelScheduledValues(now);
    this.emotionBus.gain.setTargetAtTime(
      AUDIO_LAYER_BASE_GAIN.emotion * AUDIO_DUCK_FACTOR.emotion,
      now,
      0.03
    );
    this.emotionBus.gain.setTargetAtTime(AUDIO_LAYER_BASE_GAIN.emotion, now + durationS, 0.55);
  }

  /** Layer 1 (INFO): Radio PTT squelch + tone chirp */
  playRadioSquelch(severity: RadioMessage['severity'] = 'info'): void {
    this.duckLowerBuses(severity === 'critical' ? 1.8 : 1.1);
    if (!this.ctx || !this.infoBus || this.muted) return;

    const now = this.ctx.currentTime;
    // Short VHF radio static burst
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2100;
      bp.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.infoBus);
      src.start(now, Math.random() * 1.2, 0.16);
    }

    // Crisp tactical chirp
    const freqs =
      severity === 'critical' ? [1480, 1980, 1480] : severity === 'warning' ? [1240, 1560] : [1120];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.infoBus) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      const t0 = now + 0.04 + idx * 0.09;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.075);
      osc.connect(g);
      g.connect(this.infoBus);
      osc.start(t0);
      osc.stop(t0 + 0.085);
    });
  }

  /** Layer 1 (INFO): High-priority SCBA low-air PASS alarm (<= 25%) */
  playScbaAlarm(): void {
    this.duckLowerBuses(1.6);
    if (!this.ctx || !this.infoBus || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2850, now + i * 0.14);
      osc.frequency.setValueAtTime(3150, now + i * 0.14 + 0.05);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.14);
      g.gain.linearRampToValueAtTime(0.11, now + i * 0.14 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.11);
      osc.connect(g);
      g.connect(this.infoBus);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.12);
    }
  }

  /** Layer 1 (INFO): 0.3x Slow-Motion Takeover dramatic sub-drop */
  playTakeoverSlowmo(): void {
    this.duckLowerBuses(2.2);
    if (!this.ctx || !this.infoBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.65);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(g);
    g.connect(this.infoBus);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  /** Layer 1 (INFO): Command card issued confirmation */
  playCommandConfirm(): void {
    if (!this.ctx || !this.infoBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174, now + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.infoBus);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Layer 1 (INFO): Hard safety rule violation buzz (e.g. single firefighter interior entry rejected) */
  playRuleReject(): void {
    this.duckLowerBuses(0.6);
    if (!this.ctx || !this.infoBus || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.11].forEach((offset) => {
      if (!this.ctx || !this.infoBus) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 185;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.16, now + offset + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.infoBus);
      osc.start(now + offset);
      osc.stop(now + offset + 0.095);
    });
  }

  /** Layer 2 (AMBIENCE): Breach / window vent metallic impact cue */
  playBreachCue(): void {
    if (!this.ctx || !this.ambienceBus || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ambienceBus);
    src.start(now, 0.2, 0.4);
  }

  /** Synchronize continuous ambience & emotion synthesis + discrete event triggers with simulation state */
  updateFromState(truth: TruthState, perceived: PerceivedState, speed: number): void {
    // Track discrete Info events
    const deliveredCount = perceived.deliveredRadio.length;
    if (deliveredCount > this.lastDeliveredRadioCount) {
      const latest = perceived.deliveredRadio[deliveredCount - 1];
      if (this.lastDeliveredRadioCount > 0 && latest) {
        this.playRadioSquelch(latest.severity);
      }
      this.lastDeliveredRadioCount = deliveredCount;
    } else if (deliveredCount < this.lastDeliveredRadioCount) {
      // Branch/restart reset
      this.lastDeliveredRadioCount = deliveredCount;
    }

    const activeTakeoverId = truth.activeTakeover?.id ?? null;
    if (activeTakeoverId && activeTakeoverId !== this.lastTakeoverId) {
      this.playTakeoverSlowmo();
    }
    this.lastTakeoverId = activeTakeoverId;

    const breachedCount = Object.values(truth.openings).filter((o) => o.status === 'breached').length;
    if (breachedCount > this.lastBreachedOpeningsCount && this.lastBreachedOpeningsCount >= 0) {
      if (truth.timeS > 1) this.playBreachCue();
    }
    this.lastBreachedOpeningsCount = breachedCount;

    // Periodic SCBA alarm beep when any interior crew is <= 25%
    const hasCriticalAir = Object.values(truth.crew).some(
      (c) =>
        c.locationRoomId !== 'exterior' &&
        c.status !== 'down' &&
        c.scbaRemainingS / c.scbaCapacityS <= 0.26
    );
    if (hasCriticalAir && truth.tick - this.lastScbaAlarmTick >= 35) {
      this.lastScbaAlarmTick = truth.tick;
      this.playScbaAlarm();
    }

    if (!this.ctx || !this.fireGain || !this.fireFilter || !this.waterGain || !this.waterFilter || !this.droneGain || !this.droneFilter) {
      return;
    }

    const now = this.ctx.currentTime;
    const isPaused = speed === 0 || truth.outcome !== 'running';

    const rooms = Object.values(truth.rooms);
    const totalHrr = rooms.reduce((s, r) => s + r.hrrKw, 0);
    const maxTemp = Math.max(...rooms.map((r) => r.smokeTempC));
    const anyFlashover = rooms.some((r) => r.flashover);
    const activeFog = rooms.some((r) => r.activeNozzleMode === 'fog');
    const activeDirect = rooms.some((r) => r.activeNozzleMode === 'direct');

    // Layer 2: Fire roar scaled by HRR
    const fireLevel = isPaused ? 0.0 : Math.min(0.65, (totalHrr / 3600) * 0.55 + (anyFlashover ? 0.18 : 0));
    const fireCutoff = 180 + Math.min(1, totalHrr / 3800) * 620 + (anyFlashover ? 260 : 0);
    this.fireGain.gain.setTargetAtTime(fireLevel, now, 0.15);
    this.fireFilter.frequency.setTargetAtTime(fireCutoff, now, 0.15);

    // Subtle procedural crackle pop
    const nowMs = Date.now();
    if (!isPaused && !this.muted && totalHrr > 250 && nowMs - this.lastCrackleTimeMs > 260 + Math.random() * 480) {
      this.lastCrackleTimeMs = nowMs;
      this.triggerCrackle(Math.min(0.18, (totalHrr / 4000) * 0.16));
    }

    // Layer 2: Water spray / steam evaporation hiss
    const waterLevel = isPaused ? 0.0 : activeFog ? 0.34 : activeDirect ? 0.42 : 0.0;
    const waterFreq = activeFog ? 2600 : 1100;
    this.waterGain.gain.setTargetAtTime(waterLevel, now, 0.08);
    this.waterFilter.frequency.setTargetAtTime(waterFreq, now, 0.1);

    // Layer 3: Subtle emotional tension pad (scaled gently with heat & warning)
    const heatTension = Math.max(0, Math.min(1, (maxTemp - 140) / 480));
    const droneLevel = isPaused ? 0.02 : 0.08 + heatTension * 0.22 + (truth.outOfControlWarning ? 0.1 : 0);
    const droneCutoff = 150 + heatTension * 280 + (truth.activeTakeover ? 90 : 0);
    this.droneGain.gain.setTargetAtTime(droneLevel, now, 0.4);
    this.droneFilter.frequency.setTargetAtTime(droneCutoff, now, 0.4);
  }

  private triggerCrackle(gainVal: number): void {
    if (!this.ctx || !this.ambienceBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.ambienceBus);
    src.start(now, Math.random() * 1.5, 0.032);
  }

  getSnapshot(): AudioBusSnapshot {
    const duckingActive = Date.now() < this.duckUntilMs;
    return {
      initialized: this.ctx !== null,
      muted: this.muted,
      masterVolume: this.masterVolume,
      duckingActive,
      layerGains: {
        info: AUDIO_LAYER_BASE_GAIN.info,
        ambience: duckingActive
          ? Number((AUDIO_LAYER_BASE_GAIN.ambience * AUDIO_DUCK_FACTOR.ambience).toFixed(2))
          : AUDIO_LAYER_BASE_GAIN.ambience,
        emotion: duckingActive
          ? Number((AUDIO_LAYER_BASE_GAIN.emotion * AUDIO_DUCK_FACTOR.emotion).toFixed(2))
          : AUDIO_LAYER_BASE_GAIN.emotion,
      },
    };
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
