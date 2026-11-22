export type OpeningType = 'door' | 'window' | 'interior_door' | 'stairwell' | 'roof_vent';
export type OpeningStatus = 'locked' | 'closed' | 'ajar' | 'open' | 'breached';
export type NozzleMode = 'direct' | 'fog' | 'curtain';
export type VictimMobility = 'mobile' | 'carried_single' | 'immobile';
export type VictimStatus = 'normal' | 'incapacitated' | 'critical' | 'dead' | 'rescued';
export type CrewStatus = 'idle' | 'working' | 'withdrawing' | 'injured' | 'down';

export type CommandType =
  | 'recon_informant'
  | 'recon_thermal'
  | 'breach_opening'
  | 'vent_window'
  | 'attack_fog'
  | 'attack_direct'
  | 'overhaul'
  | 'search_room'
  | 'rescue_carry'
  | 'rescue_drag'
  | 'swap_scba';

export interface FireSourceConfig {
  name: string;
  alphaKwPerS2: number;
  initialFireTimeS: number;
  initialHrrKw: number;
  initialBurnedAreaM2: number;
}

export interface RoomConfig {
  id: string;
  name: string;
  floorIndex?: number; // 0-based floor (defaults to 0 for single-story)
  isStairwell?: boolean;
  structuralEnduranceS?: number; // thermal endurance under sustained >380C heat
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  areaM2: number;
  sectionX: number;
  sectionWidth: number;
  valueFactor: number;
  initialFuelKg: number;
  maxHrrKw: number;
  initialSmokeTempC: number;
  initialSmokeHeightM: number;
  initialCoPpm: number;
  exteriorVisible: boolean;
  fireSource?: FireSourceConfig;
}

export interface OpeningConfig {
  id: string;
  name: string;
  type: OpeningType;
  fromRoomId: string;
  toRoomId: string;
  areaM2: number;
  initialState: OpeningStatus;
  breachDurationS: number;
}

export interface VictimConfig {
  id: string;
  name: string;
  roomId: string;
  initialFed: number;
  fedVulnerability: number;
  mobility: VictimMobility;
  hidden: boolean;
  respondsToCall: boolean;
  note: string;
}

export interface CrewConfig {
  id: string;
  name: string;
  role: string;
  experience: number;
  scbaCapacityS: number;
}

export interface BenchmarkConfig {
  rescueParTimeS: number;
  extinguishParTimeS: number;
  waterRunoffLimitL: number;
  burnedAreaLimitM2: number;
  reignitionPenalty: number;
  outOfControlRatio: number;
  outOfControlWarnRatio: number;
}

export interface LevelConfig {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  description: string;
  building: {
    widthM: number;
    depthM: number;
    ceilingHeightM: number;
    totalAreaM2: number;
    floors?: number;
    hasUpperFloor: boolean;
    collapseEnabled: boolean;
  };
  dispatch: {
    radioDelayMinS: number;
    radioDelayMaxS: number;
    falseReportRoomId?: string;
    falseReportMessage?: string;
    informantMessage?: string;
    availableCrew: CrewConfig[];
  };
  rooms: RoomConfig[];
  openings: OpeningConfig[];
  victims: VictimConfig[];
  benchmarks: BenchmarkConfig;
}

export interface RoomState {
  id: string;
  name: string;
  floorIndex: number;
  isStairwell: boolean;
  structuralEnduranceS: number;
  areaM2: number;
  ceilingHeightM: number;
  valueFactor: number;
  // FireField
  hasFire: boolean;
  fireTimeS: number;
  alphaKwPerS2: number;
  hrrKw: number;
  maxHrrKw: number;
  fuelRemainingKg: number;
  burnedAreaM2: number;
  floorRadiationKwM2: number;
  flashover: boolean;
  overhauled: boolean;
  residualEmberHeat: number; // 0..1; causes reignition if > 0.35 after fire put out
  reignitionCount: number;
  // SmokeField
  smokeTempC: number;
  smokeHeightM: number;
  coPpm: number;
  visibilityM: number;
  // StructureField
  structuralIntegrity: number; // 1.0 -> 0.0
  collapseWarningActive: boolean;
  collapsed: boolean;
  // WaterField
  activeNozzleMode: NozzleMode | null;
  activeWaterFlowLPerS: number;
  standingWaterL: number;
  waterDepthMm: number;
  waterDamageScore: number;
  // Search state
  searched: boolean;
  exteriorVisible: boolean;
}

export interface OpeningState {
  id: string;
  name: string;
  type: OpeningType;
  fromRoomId: string;
  toRoomId: string;
  areaM2: number;
  status: OpeningStatus;
  breachDurationS: number;
}

export interface VictimState {
  id: string;
  name: string;
  roomId: string;
  fed: number;
  fedVulnerability: number;
  mobility: VictimMobility;
  hidden: boolean;
  discovered: boolean;
  respondsToCall: boolean;
  status: VictimStatus;
  secondaryInjury: boolean;
  rescuedAtS: number | null;
  diedAtS: number | null;
  note: string;
}

export interface CrewMemberState {
  id: string;
  name: string;
  role: string;
  experience: number;
  locationRoomId: string; // 'exterior' or roomId
  scbaRemainingS: number;
  scbaCapacityS: number;
  heatStress: number; // 0..1
  status: CrewStatus;
  assignedCommandId: string | null;
  scbaAlarmTriggered: boolean;
}

export interface CommandCard {
  id: string;
  type: CommandType;
  label: string;
  targetRoomId: string;
  targetOpeningId?: string;
  targetVictimId?: string;
  crewIds: string[];
  isInterior: boolean;
  startedAtS: number;
  durationS: number;
  elapsedS: number;
  autoAbortScbaRatio: number;
  status: 'active' | 'completed' | 'aborted';
  abortReason?: string;
}

export interface RadioMessage {
  id: string;
  createdAtS: number;
  deliverAtS: number;
  sender: string;
  text: string;
  severity: 'info' | 'warning' | 'critical';
  roomId?: string;
  delivered: boolean;
}

export type TakeoverTriggerType =
  | 'door_breach'
  | 'flashover_precursor'
  | 'scba_alarm'
  | 'victim_critical'
  | 'structural_warning';

export interface TakeoverOption {
  id: string;
  label: string;
  description: string;
  riskTag: 'safe' | 'balanced' | 'risky';
}

export interface TakeoverEvent {
  id: string;
  type: TakeoverTriggerType;
  triggeredAtS: number;
  roomId: string;
  title: string;
  situation: string;
  windowDurationS: number; // 5-8s real time at 0.3x speed
  options: TakeoverOption[];
  resolvedOptionId?: string;
}

export interface DecisionLogEntry {
  timeS: number;
  kind: 'command' | 'abort' | 'takeover' | 'event';
  label: string;
  detail: string;
  roomId?: string;
}

export interface ReplayRoomSnapshot {
  roomId: string;
  hrrKw: number;
  smokeTempC: number;
  smokeHeightM: number;
  standingWaterL: number;
  waterDepthMm: number;
  burnedAreaM2: number;
  flashover: boolean;
  hasFire: boolean;
}

export interface ReplayVictimSnapshot {
  victimId: string;
  name: string;
  roomId: string;
  fed: number;
  status: VictimStatus;
}

export interface ReplayKeyframe {
  timeS: number;
  totalHrrKw: number;
  maxSmokeTempC: number;
  minSmokeHeightM: number;
  totalBurnedAreaM2: number;
  totalWaterRunoffL: number;
  flashoverRooms: string[];
  rescuedCount: number;
  rooms: Record<string, ReplayRoomSnapshot>;
  victims: Record<string, ReplayVictimSnapshot>;
}

export type TacticalStrategyId =
  | 'no_intervention'
  | 'blind_direct'
  | 'false_report_kitchen'
  | 'optimal_fog_search'
  | 'reckless_vent_only';

export interface TacticalStrategyMeta {
  id: TacticalStrategyId;
  name: string;
  description: string;
}

export interface SimulationRunSummary {
  strategy: TacticalStrategyId;
  strategyName: string;
  seed: number;
  finalTimeS: number;
  outcome: MissionOutcome;
  failureReason: string | null;
  flashoverTimeS: number | null;
  warn30TimeS: number | null;
  fail40TimeS: number | null;
  peakHrrKw: number;
  peakSmokeTempC: number;
  minSmokeHeightM: number;
  maxVictimFed: number;
  scoreReport: ScoreReport;
  frames: ReplayKeyframe[];
  decisions: DecisionLogEntry[];
  finalRooms: Record<string, RoomState>;
  finalVictims: Record<string, VictimState>;
}

export type MissionOutcome = 'running' | 'victory' | 'failed';

export interface TruthState {
  levelId: string;
  tick: number;
  timeS: number;
  prngState: number;
  outcome: MissionOutcome;
  failureReason: string | null;
  outOfControlWarning: boolean;
  firstWaterAtS: number | null;
  allRescuedAtS: number | null;
  fireExtinguishedAtS: number | null;
  informantInterviewed: boolean;
  thermalReconUsed: boolean;
  rooms: Record<string, RoomState>;
  openings: Record<string, OpeningState>;
  victims: Record<string, VictimState>;
  crew: Record<string, CrewMemberState>;
  commands: CommandCard[];
  radioQueue: RadioMessage[];
  activeTakeover: TakeoverEvent | null;
  triggeredTakeoverKeys: string[];
  decisionLog: DecisionLogEntry[];
  replayFrames: ReplayKeyframe[];
}

export type RoomVisibilityMode = 'sketch' | 'exterior_cue' | 'thermal' | 'reported' | 'live';

export interface PerceivedRoomView {
  roomId: string;
  name: string;
  visibility: RoomVisibilityMode;
  lastUpdatedAtS: number | null;
  suspectedFire: boolean; // True on false-report room until cleared
  exteriorSmokeCue: 'none' | 'light' | 'heavy' | 'flames';
  // Only populated when visibility is thermal / reported / live
  hrrKw: number | null;
  smokeTempC: number | null;
  smokeHeightM: number | null;
  visibilityM: number | null;
  waterDepthMm: number | null;
  burnedAreaM2: number | null;
  flashover: boolean;
  searched: boolean;
}

export interface PerceivedState {
  timeS: number;
  rooms: Record<string, PerceivedRoomView>;
  deliveredRadio: RadioMessage[];
  knownVictims: VictimState[];
}

export interface DecisionAnnotation {
  timeS: number;
  category: 'golden_window' | 'risky_decision' | 'ineffective_input';
  message: string;
}

export interface ScoreReport {
  outcome: MissionOutcome;
  failureReason: string | null;
  rescueScore: number;
  extinguishScore: number;
  waterDamageScore: number;
  fireDamageScore: number;
  totalScore: number;
  rank: 'S' | 'A' | 'B' | 'C' | 'D' | 'FAIL';
  metrics: {
    rescueTimeS: number | null;
    extinguishTimeS: number | null;
    totalWaterRunoffL: number;
    totalBurnedAreaM2: number;
    totalReignitions: number;
    secondaryInjuries: number;
    crewInjuredCount: number;
  };
  annotations: DecisionAnnotation[];
}

export interface CommandRequest {
  type: CommandType;
  targetRoomId: string;
  targetOpeningId?: string;
  targetVictimId?: string;
  crewIds: string[];
  autoAbortScbaRatio?: number;
}

export interface CommandResult {
  ok: boolean;
  commandId?: string;
  error?: string;
}

export interface EngineSnapshot {
  version: number;
  truth: TruthState;
  perceived: PerceivedState;
}
