import type {
  CrewConfig,
  LevelConfig,
  ScoreReport,
  TruthState,
} from '../types.js';

export type VehicleTypeId = 'water_tender' | 'rescue_truck' | 'smoke_vent_truck' | 'aerial_ladder';

export interface VehicleSpec {
  id: VehicleTypeId;
  name: string;
  crewSlots: number;
  requiredRankLevel: number;
  coreCapability: string;
  limitation: string;
  tacticalEffectSummary: string;
}

export interface CommanderRankSpec {
  level: number;
  title: string;
  insignia: string; // Fictional original insignia (GDD §7.3 compliance)
  maxVehicles: number;
  maxCrew: number;
  unlockRequirement: string;
}

export interface StationFirefighter {
  id: string;
  name: string;
  role: string;
  experience: number;
  scbaCapacityS: number;
  fatigue: number; // 0..100
  status: 'ready' | 'light_injury' | 'resting';
  missionsCompleted: number;
  isRookieReplacement: boolean;
  dutyNote: string;
}

export interface MemorialEntry {
  id: string;
  name: string;
  role: string;
  levelId: string;
  levelName: string;
  timeOfLossS: number;
  cause: string;
  recordedAtIso: string;
}

export interface MissionHistoryRecord {
  levelId: string;
  levelName: string;
  outcome: 'victory' | 'failed';
  rank: ScoreReport['rank'];
  totalScore: number;
  vehiclesDispatched: VehicleTypeId[];
  casualties: string[];
  completedAtIso: string;
}

export interface CampaignState {
  version: number;
  commanderRankLevel: number; // 1..3 (fictional rank, scales command authority only — zero stat bloat!)
  roster: StationFirefighter[];
  memorialWall: MemorialEntry[];
  history: MissionHistoryRecord[];
  rookieCounter: number;
  equipmentCheckPassed: boolean;
}

export interface CampaignSettlementSummary {
  promotedToRank: CommanderRankSpec | null;
  fallenNames: string[];
  replacementsAdded: string[];
  injuredNames: string[];
  dispatchAuditNote: string | null;
}

/** Fictional original command ranks (GDD §7.3: expands command scale only, NO stat bloat) */
export const COMMANDER_RANKS: CommanderRankSpec[] = [
  {
    level: 1,
    title: '一级现场指挥员',
    insignia: '◆ 铜盾单杠',
    maxVehicles: 1,
    maxCrew: 4,
    unlockRequirement: '初始衔级（具备单车 4 人指挥权）',
  },
  {
    level: 2,
    title: '二级战训指挥长',
    insignia: '◆◆ 银盾双杠',
    maxVehicles: 2,
    maxCrew: 6,
    unlockRequirement: '成功完成任意 1 场出警任务（评级 ≥ C）',
  },
  {
    level: 3,
    title: '三级特勤站指挥官',
    insignia: '◆◆◆ 金盾三杠',
    maxVehicles: 3,
    maxCrew: 8,
    unlockRequirement: '累计胜利 ≥ 2 场且至少获得 1 次 A/S 评级',
  },
];

/** Apparatus catalog aligned with GDD §3 Stage 2 */
export const VEHICLE_CATALOG: VehicleSpec[] = [
  {
    id: 'water_tender',
    name: '1号 水罐消防车',
    crewSlots: 4,
    requiredRankLevel: 1,
    coreCapability: '独立水源 6 吨、双干线喷雾/直流出水',
    limitation: '无举高与专用强排烟风机',
    tacticalEffectSummary: '主力必派：提供 4 名作战人员与标准主战供水',
  },
  {
    id: 'smoke_vent_truck',
    name: '2号 排烟消防车',
    crewSlots: 2,
    requiredRankLevel: 2,
    coreCapability: '大功率正/负压排烟，专克多层楼梯间烟囱效应',
    limitation: '载水量低，需依赖主战车供水',
    tacticalEffectSummary: '编入效果：增派 2 人 · 排烟口效能 +35% · 开窗/天窗耗时 -30%',
  },
  {
    id: 'rescue_truck',
    name: '3号 抢险救援车',
    crewSlots: 2,
    requiredRankLevel: 2,
    coreCapability: '液压破拆组、重型破门与侦检照明',
    limitation: '无主战供水能力',
    tacticalEffectSummary: '编入效果：增派 2 人 · 全场防盗门破拆耗时 -25%',
  },
  {
    id: 'aerial_ladder',
    name: '4号 举高消防车',
    crewSlots: 2,
    requiredRankLevel: 3,
    coreCapability: '32 米举高作业与高层外窗救援掩护',
    limitation: '需三级指挥官权限调派',
    tacticalEffectSummary: '编入效果：增派 2 人 · 高层破窗与外围掩护强化（外窗破拆 -35%）',
  },
];

const ROOKIE_POOL: Array<{ name: string; role: string; note: string }> = [
  { name: '陆川', role: '补缺新兵 / 辅助', note: '刚从新训队补入执勤，动作偏慢，需要老班长带教。' },
  { name: '高远', role: '补缺新兵 / 水带', note: '首次参与火场内攻轮班，反复核对空呼压力表。' },
  { name: '宋哲', role: '补缺新兵 / 侦察', note: '临危补缺顶岗，正默念「严禁单人内攻」安全守则。' },
  { name: '韩彬', role: '补缺新兵 / 破拆', note: '新补入战备班组，体能充沛但实战经验尚浅。' },
];

export function createInitialCampaignState(): CampaignState {
  return {
    version: 1,
    commanderRankLevel: 1,
    roster: [
      {
        id: 'ff_1',
        name: '陈锋',
        role: '班长 / 水枪手',
        experience: 1.0,
        scbaCapacityS: 300,
        fatigue: 8,
        status: 'ready',
        missionsCompleted: 0,
        isRookieReplacement: false,
        dutyNote: '正在复检 1 号水罐车双干线分水器与空呼气密（30 MPa 正常）。',
      },
      {
        id: 'ff_2',
        name: '周明',
        role: '副手 / 搜救',
        experience: 0.95,
        scbaCapacityS: 300,
        fatigue: 9,
        status: 'ready',
        missionsCompleted: 0,
        isRookieReplacement: false,
        dutyNote: '整理完担架与他救面罩，提醒全班内攻严守双人编组。',
      },
      {
        id: 'ff_3',
        name: '林凯',
        role: '破拆 / 供水',
        experience: 0.9,
        scbaCapacityS: 300,
        fatigue: 10,
        status: 'ready',
        missionsCompleted: 0,
        isRookieReplacement: false,
        dutyNote: '刚给无齿锯加满燃油，液压扩张器试压完毕。',
      },
      {
        id: 'ff_4',
        name: '赵阳',
        role: '新兵 / 侦察',
        experience: 0.8,
        scbaCapacityS: 300,
        fatigue: 10,
        status: 'ready',
        missionsCompleted: 0,
        isRookieReplacement: false,
        dutyNote: '首次担负热成像外围侦察岗，认真核对电池电量 100%。',
      },
      {
        id: 'ff_5',
        name: '沈涛',
        role: '二车水枪手',
        experience: 0.9,
        scbaCapacityS: 300,
        fatigue: 12,
        status: 'ready',
        missionsCompleted: 0,
        isRookieReplacement: false,
        dutyNote: '二号特勤车随时待命，双人排烟/破拆协同演练刚结束。',
      },
      {
        id: 'ff_6',
        name: '许宁',
        role: '二车安全员',
        experience: 0.88,
        scbaCapacityS: 300,
        fatigue: 12,
        status: 'ready',
        missionsCompleted: 0,
        isRookieReplacement: false,
        dutyNote: '检查完 6 具空呼低压报警哨，随时准备跨楼层安全监护。',
      },
    ],
    memorialWall: [],
    history: [],
    rookieCounter: 0,
    equipmentCheckPassed: true,
  };
}

export function getRankSpec(rankLevel: number): CommanderRankSpec {
  return (
    COMMANDER_RANKS.find((r) => r.level === rankLevel) ??
    COMMANDER_RANKS[COMMANDER_RANKS.length - 1]
  );
}

export function getUnlockedVehicles(rankLevel: number): VehicleSpec[] {
  return VEHICLE_CATALOG.filter((v) => v.requiredRankLevel <= rankLevel);
}

/**
 * Evaluates district concurrent-alarm dispatch balance (GDD §3 Stage 2):
 * Over-dispatching on a small alarm draws inquiry; under-dispatching on a 6-story alarm warns of manpower shortage.
 */
export function evaluateDispatchAudit(
  level: LevelConfig,
  selectedVehicles: VehicleTypeId[]
): string | null {
  const isMultiStory = Boolean(level.building.hasUpperFloor) || (level.building.floors ?? 1) > 1;
  if (!isMultiStory && selectedVehicles.length > 1) {
    return '辖区质询提示：单层民房警情调派多辆执勤车，导致辖区并发警情留守力量紧张（允许出动，战评将记录资源冗余）。';
  }
  if (isMultiStory && selectedVehicles.length < 2) {
    return '力量预警：六层老住宅存在双进攻面与烟囱效应，仅派 1 车 4 人将面临极高人力缺口！';
  }
  return null;
}

/**
 * Data-driven mission preparation (zero hacks in sim-core physics!):
 * Maps Station Roster + Selected Apparatus into a calibrated LevelConfig for SimulationEngine.
 */
export function prepareMissionLevel(
  baseLevel: LevelConfig,
  campaign: CampaignState,
  selectedVehicles: VehicleTypeId[]
): { level: LevelConfig; auditNote: string | null; dispatchedCrewIds: string[] } {
  const clone = JSON.parse(JSON.stringify(baseLevel)) as LevelConfig;
  const rank = getRankSpec(campaign.commanderRankLevel);

  // Enforce water_tender as baseline primary apparatus if empty
  const validVehicles: VehicleTypeId[] = selectedVehicles.length > 0 ? [...selectedVehicles] : ['water_tender'];
  const clampedVehicles = validVehicles.slice(0, Math.max(1, rank.maxVehicles));

  const totalCrewSlots = Math.min(
    rank.maxCrew,
    clampedVehicles.reduce((sum, vid) => {
      const spec = VEHICLE_CATALOG.find((v) => v.id === vid);
      return sum + (spec?.crewSlots ?? 2);
    }, 0)
  );

  // Select active firefighters prioritizing 'ready' crew with lowest fatigue
  const eligible = [...campaign.roster]
    .filter((f) => f.status !== 'resting')
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'ready' ? -1 : 1;
      return a.fatigue - b.fatigue;
    });

  const picked = eligible.slice(0, Math.max(2, totalCrewSlots));
  const crewConfigs: CrewConfig[] = picked.map((f) => {
    // Light injury or high fatigue slightly reduces effective SCBA stamina / speed cleanly
    const fatiguePenalty = f.fatigue >= 60 ? 0.92 : 1.0;
    const injuryPenalty = f.status === 'light_injury' ? 0.88 : 1.0;
    return {
      id: f.id,
      name: f.name,
      role: f.status === 'light_injury' ? `${f.role} [轻伤]` : f.role,
      experience: Number((f.experience * fatiguePenalty * injuryPenalty).toFixed(2)),
      scbaCapacityS: Math.round(f.scbaCapacityS * fatiguePenalty * injuryPenalty),
    };
  });

  if (crewConfigs.length > 0) {
    clone.dispatch.availableCrew = crewConfigs;
  }

  // Apply realistic apparatus tactical effects directly to LevelConfig openings
  const hasRescue = clampedVehicles.includes('rescue_truck');
  const hasSmokeVent = clampedVehicles.includes('smoke_vent_truck');
  const hasAerial = clampedVehicles.includes('aerial_ladder');

  for (const op of clone.openings) {
    if (hasRescue && (op.type === 'door' || op.type === 'interior_door') && op.breachDurationS > 0) {
      op.breachDurationS = Math.max(8, Math.round(op.breachDurationS * 0.75));
    }
    if (hasSmokeVent && (op.type === 'roof_vent' || op.type === 'window')) {
      op.areaM2 = Number((op.areaM2 * 1.35).toFixed(2));
      if (op.breachDurationS > 0) {
        op.breachDurationS = Math.max(6, Math.round(op.breachDurationS * 0.7));
      }
    }
    if (hasAerial && op.type === 'window' && op.breachDurationS > 0) {
      op.breachDurationS = Math.max(5, Math.round(op.breachDurationS * 0.65));
    }
  }

  const auditNote = evaluateDispatchAudit(baseLevel, clampedVehicles);
  return {
    level: clone,
    auditNote,
    dispatchedCrewIds: crewConfigs.map((c) => c.id),
  };
}

/**
 * Applies post-mission consequences to persistent CampaignState (GDD §7.1 & §7.3):
 * - Fallen firefighters (`status === 'down'`) are PERMANENTLY carved onto Memorial Wall & replaced by lower-skill rookies
 * - Injured firefighters return with `light_injury`; non-dispatched crew rest & clear fatigue
 * - Fictional commander rank promotes purely on proven command track record (unlocking 2/3 apparatus authority)
 */
export function applyMissionResultToCampaign(
  prev: CampaignState,
  level: LevelConfig,
  truth: TruthState,
  scoreReport: ScoreReport,
  vehiclesDispatched: VehicleTypeId[]
): { nextState: CampaignState; summary: CampaignSettlementSummary } {
  const next = JSON.parse(JSON.stringify(prev)) as CampaignState;
  const nowIso = new Date().toISOString();

  const fallenNames: string[] = [];
  const replacementsAdded: string[] = [];
  const injuredNames: string[] = [];

  const dispatchedSet = new Set(Object.keys(truth.crew));

  // Process crew outcomes
  const survivingRoster: StationFirefighter[] = [];
  for (const member of next.roster) {
    const missionCrew = truth.crew[member.id];
    if (!missionCrew) {
      // Stayed at station -> recovers fatigue & light injuries
      member.fatigue = Math.max(0, member.fatigue - 35);
      member.status = 'ready';
      survivingRoster.push(member);
      continue;
    }

    if (missionCrew.status === 'down') {
      // PERMANENT LOSS: carve onto Memorial Wall!
      fallenNames.push(member.name);
      next.memorialWall.push({
        id: `mem_${member.id}_${Date.now()}`,
        name: member.name,
        role: member.role,
        levelId: level.id,
        levelName: level.name,
        timeOfLossS: Math.round(truth.timeS),
        cause: truth.failureReason ?? '火场极端高温/坍塌导致牺牲',
        recordedAtIso: nowIso,
      });

      // Lower-experience rookie joins to fill the empty station slot
      const template = ROOKIE_POOL[next.rookieCounter % ROOKIE_POOL.length];
      next.rookieCounter += 1;
      const rookieName =
        next.rookieCounter > ROOKIE_POOL.length
          ? `${template.name}${next.rookieCounter}`
          : template.name;
      replacementsAdded.push(rookieName);
      survivingRoster.push({
        id: `ff_rookie_${next.rookieCounter}`,
        name: rookieName,
        role: template.role,
        experience: 0.68, // Noticeably lower experience than fallen veteran (GDD §7.1!)
        scbaCapacityS: 280,
        fatigue: 5,
        status: 'ready',
        missionsCompleted: 0,
        isRookieReplacement: true,
        dutyNote: template.note,
      });
      continue;
    }

    if (missionCrew.status === 'injured') {
      injuredNames.push(member.name);
      member.status = 'light_injury';
      member.fatigue = Math.min(100, member.fatigue + 40);
    } else {
      member.status = 'ready';
      member.fatigue = Math.min(100, member.fatigue + (dispatchedSet.has(member.id) ? 22 : 0));
    }

    if (scoreReport.outcome === 'victory') {
      member.missionsCompleted += 1;
    }
    survivingRoster.push(member);
  }

  next.roster = survivingRoster;

  // Record mission history
  if (scoreReport.outcome === 'victory' || scoreReport.outcome === 'failed') {
    next.history.push({
      levelId: level.id,
      levelName: level.name,
      outcome: scoreReport.outcome,
      rank: scoreReport.rank,
      totalScore: scoreReport.totalScore,
      vehiclesDispatched: [...vehiclesDispatched],
      casualties: [...fallenNames],
      completedAtIso: nowIso,
    });
  }

  // Evaluate fictional commander rank promotion (no stat bloat — command scale only!)
  const oldRank = next.commanderRankLevel;
  const victories = next.history.filter(
    (h) => h.outcome === 'victory' && h.rank !== 'D' && h.rank !== 'FAIL'
  );
  const hasHighRank = victories.some((h) => h.rank === 'S' || h.rank === 'A');

  if (victories.length >= 2 && hasHighRank) {
    next.commanderRankLevel = Math.max(next.commanderRankLevel, 3);
  } else if (victories.length >= 1) {
    next.commanderRankLevel = Math.max(next.commanderRankLevel, 2);
  }

  const promotedToRank =
    next.commanderRankLevel > oldRank ? getRankSpec(next.commanderRankLevel) : null;

  return {
    nextState: next,
    summary: {
      promotedToRank,
      fallenNames,
      replacementsAdded,
      injuredNames,
      dispatchAuditNote: evaluateDispatchAudit(level, vehiclesDispatched),
    },
  };
}

/** Allows resting a firefighter at the station to recover fatigue / light injury before next alarm */
export function toggleCrewRest(campaign: CampaignState, crewId: string): CampaignState {
  const next = JSON.parse(JSON.stringify(campaign)) as CampaignState;
  const target = next.roster.find((c) => c.id === crewId);
  if (!target) return next;

  const readyCount = next.roster.filter((c) => c.status !== 'resting').length;
  if (target.status === 'resting') {
    target.status = 'ready';
    target.fatigue = Math.max(0, target.fatigue - 30);
  } else if (readyCount > 2) {
    // Always keep at least 2 firefighters available for minimum interior pair
    target.status = 'resting';
  }
  return next;
}
