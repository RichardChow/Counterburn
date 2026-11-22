import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  SIM_DT,
  SimulationEngine,
  applyMissionResultToCampaign,
  getRankSpec,
  prepareMissionLevel,
  toggleCrewRest,
  type CampaignSettlementSummary,
  type CampaignState,
  type CommandRequest,
  type LevelConfig,
  type VehicleTypeId,
} from '@counterburn/sim-core';
import level03Raw from '@data/levels/level03_house.json';
import level04Raw from '@data/levels/level04_apartment.json';
import { CounterburnAudioEngine } from './audio/AudioEngine';
import {
  loadCampaignState,
  resetCampaignStorage,
  saveCampaignState,
} from './campaign/storage';
import { CommandPanel } from './components/CommandPanel';
import { CrossSectionView, type ViewMode } from './components/CrossSectionView';
import { DispatchBriefingModal } from './components/DispatchBriefingModal';
import { FloorPlanMiniMap } from './components/FloorPlanMiniMap';
import { RadioFeed } from './components/RadioFeed';
import { ReplayTimeline, type RouteScoreSnapshot } from './components/ReplayTimeline';
import { StationDutyModal } from './components/StationDutyModal';
import { TakeoverModal } from './components/TakeoverModal';

const LEVELS: LevelConfig[] = [
  level03Raw as unknown as LevelConfig,
  level04Raw as unknown as LevelConfig,
];

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `T+${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const [campaign, setCampaign] = useState<CampaignState>(() => loadCampaignState());
  const [activeLevelIdx, setActiveLevelIdx] = useState<number>(0);
  const [dispatchedVehicles, setDispatchedVehicles] = useState<VehicleTypeId[]>(['water_tender']);
  const [activeMissionLevel, setActiveMissionLevel] = useState<LevelConfig>(LEVELS[0]);
  const [showStationModal, setShowStationModal] = useState<boolean>(false);
  const [settlementSummary, setSettlementSummary] = useState<CampaignSettlementSummary | null>(null);
  const missionSettledRef = useRef<boolean>(false);

  const baseLevel = LEVELS[activeLevelIdx];

  const engineRef = useRef<SimulationEngine>(new SimulationEngine(LEVELS[0], 20261122));
  const audioRef = useRef<CounterburnAudioEngine>(new CounterburnAudioEngine());
  const [, setVersion] = useState(0);
  const [showBriefing, setShowBriefing] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(0);
  const [audioMuted, setAudioMuted] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ViewMode>('commander');
  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    LEVELS[0].rooms.find((r) => r.fireSource)?.id ?? LEVELS[0].rooms[0].id
  );
  const [selectedCrewIds, setSelectedCrewIds] = useState<string[]>(['ff_1', 'ff_2']);
  const [lastError, setLastError] = useState<string | null>(null);
  const [showScoreModal, setShowScoreModal] = useState<boolean>(false);
  const [previousRoute, setPreviousRoute] = useState<RouteScoreSnapshot | null>(null);

  const forceRefresh = useCallback(() => setVersion((v) => v + 1), []);

  const settleMissionOnce = useCallback(
    (eng: SimulationEngine) => {
      if (missionSettledRef.current) return;
      const t = eng.getTruthState();
      if (t.outcome !== 'victory' && t.outcome !== 'failed') return;
      missionSettledRef.current = true;
      const rep = eng.getScoreReport();
      setCampaign((prev) => {
        const { nextState, summary } = applyMissionResultToCampaign(
          prev,
          eng.level,
          t,
          rep,
          dispatchedVehicles
        );
        saveCampaignState(nextState);
        setSettlementSummary(summary);
        return nextState;
      });
    },
    [dispatchedVehicles]
  );

  // Fixed-timestep 10 Hz simulation loop driven by requestAnimationFrame
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let acc = 0;

    const loop = (now: number) => {
      const dtReal = Math.min(0.25, (now - lastTs) / 1000);
      lastTs = now;

      const engine = engineRef.current;
      const truth = engine.getTruthState();

      if (truth.outcome === 'running') {
        // Active Takeover Window slows simulation to 0.3x automatically (or pauses if user paused)
        const effectiveSpeed = truth.activeTakeover ? Math.min(speed, 0.3) : speed;
        acc += dtReal * effectiveSpeed;

        let stepped = false;
        while (acc >= SIM_DT) {
          engine.step();
          acc -= SIM_DT;
          stepped = true;
          if (engine.getTruthState().outcome !== 'running') {
            settleMissionOnce(engine);
            setShowScoreModal(true);
            break;
          }
        }
        if (stepped) {
          audioRef.current.updateFromState(
            engine.getTruthState(),
            engine.getPerceivedState(),
            effectiveSpeed
          );
          forceRefresh();
        }
      } else {
        audioRef.current.updateFromState(truth, engine.getPerceivedState(), 0);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [speed, forceRefresh, settleMissionOnce]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => audio.dispose();
  }, []);

  const engine = engineRef.current;
  const truth = engine.getTruthState();
  const perceived = engine.getPerceivedState();
  const scoreReport = engine.getScoreReport();

  const totalBurnedM2 = Object.values(truth.rooms).reduce((s, r) => s + r.burnedAreaM2, 0);
  const burnedPct = (totalBurnedM2 / activeMissionLevel.building.totalAreaM2) * 100;
  const totalWaterL = Object.values(truth.rooms).reduce((s, r) => s + r.standingWaterL, 0);
  const pendingRadioCount = truth.radioQueue.filter((m) => !m.delivered).length;
  const rescuedCount = Object.values(truth.victims).filter((v) => v.status === 'rescued').length;
  const totalVictims = Object.values(truth.victims).length;
  const rankSpec = getRankSpec(campaign.commanderRankLevel);

  const handleToggleCrew = (crewId: string) => {
    setSelectedCrewIds((prev) =>
      prev.includes(crewId) ? prev.filter((id) => id !== crewId) : [...prev, crewId]
    );
  };

  const handleIssueCommand = (req: CommandRequest) => {
    audioRef.current.unlock();
    const res = engine.issueCommand(req);
    if (!res.ok) {
      setLastError(res.error ?? '指令执行被拒绝');
      audioRef.current.playRuleReject();
    } else {
      setLastError(null);
      audioRef.current.playCommandConfirm();
      // Clear selected busy crew so commander can assign remaining idle crew easily
      setSelectedCrewIds((prev) => prev.filter((id) => !req.crewIds.includes(id)));
    }
    forceRefresh();
  };

  const handleToggleAudio = () => {
    audioRef.current.unlock();
    const nextMuted = !audioMuted;
    audioRef.current.setMuted(nextMuted);
    setAudioMuted(nextMuted);
  };

  const handleAbortCommand = (cmdId: string) => {
    engine.abortCommand(cmdId);
    forceRefresh();
  };

  const handleResolveTakeover = (optionId: string) => {
    engine.resolveTakeover(optionId);
    forceRefresh();
  };

  const handleBranchFrom = (timeS: number) => {
    // Save current route's 4D score snapshot before branching so player can compare Old vs New route!
    const preReport = engine.getScoreReport();
    const preTime = Math.round(engine.getTruthState().timeS);
    const ok = engine.branchFromTime(timeS);
    if (ok) {
      setPreviousRoute({
        branchFromS: Math.round(engine.getTruthState().timeS),
        finishedAtS: preTime,
        report: preReport,
      });
      missionSettledRef.current = false;
      setSettlementSummary(null);
      setLastError(null);
      setShowScoreModal(false);
      setShowBriefing(false);
      setSpeed(1);
      forceRefresh();
    }
  };

  const handleConfirmDispatch = (selectedVehicles: VehicleTypeId[]) => {
    audioRef.current.unlock();
    audioRef.current.playRadioSquelch('warning');
    const prepared = prepareMissionLevel(baseLevel, campaign, selectedVehicles);
    setDispatchedVehicles(selectedVehicles);
    setActiveMissionLevel(prepared.level);
    engineRef.current = new SimulationEngine(prepared.level, 20261122);
    missionSettledRef.current = false;
    setSettlementSummary(null);
    setSelectedRoomId(prepared.level.rooms.find((r) => r.fireSource)?.id ?? prepared.level.rooms[0].id);
    setSelectedCrewIds(prepared.level.dispatch.availableCrew.slice(0, 2).map((c) => c.id));
    setShowBriefing(false);
    setShowStationModal(false);
    setSpeed(1);
    forceRefresh();
  };

  const handleSelectLevel = (idx: number) => {
    const lvl = LEVELS[idx];
    if (!lvl) return;
    setActiveLevelIdx(idx);
    setActiveMissionLevel(lvl);
    engineRef.current = new SimulationEngine(lvl, 20261122);
    missionSettledRef.current = false;
    setSettlementSummary(null);
    setSpeed(0);
    setShowStationModal(false);
    setShowBriefing(true);
    setPreviousRoute(null);
    setLastError(null);
    setShowScoreModal(false);
    setSelectedRoomId(lvl.rooms.find((r) => r.fireSource)?.id ?? lvl.rooms[0].id);
    setSelectedCrewIds(lvl.dispatch.availableCrew.slice(0, 2).map((c) => c.id));
    forceRefresh();
  };

  const handleRestart = () => {
    setActiveMissionLevel(baseLevel);
    engineRef.current = new SimulationEngine(baseLevel, 20261122);
    missionSettledRef.current = false;
    setSettlementSummary(null);
    setSpeed(0);
    setShowBriefing(true);
    setPreviousRoute(null);
    setLastError(null);
    setShowScoreModal(false);
    setSelectedRoomId(baseLevel.rooms.find((r) => r.fireSource)?.id ?? baseLevel.rooms[0].id);
    setSelectedCrewIds(baseLevel.dispatch.availableCrew.slice(0, 2).map((c) => c.id));
    forceRefresh();
  };

  const handleEarlyWithdraw = () => {
    engine.withdrawAndFinish();
    settleMissionOnce(engine);
    setShowScoreModal(true);
    forceRefresh();
  };

  const handleToggleStationRest = (crewId: string) => {
    setCampaign((prev) => {
      const next = toggleCrewRest(prev, crewId);
      saveCampaignState(next);
      return next;
    });
  };

  const handleResetCampaign = () => {
    const fresh = resetCampaignStorage();
    setCampaign(fresh);
    setDispatchedVehicles(['water_tender']);
    setSettlementSummary(null);
  };

  return (
    <div className="app-shell">
      {/* Top Telemetry & Control Bar */}
      <header className="top-bar">
        <div className="brand-block">
          <span className="brand-title">逆火而行 / COUNTERBURN</span>
          <span className="brand-sub">
            第 {activeMissionLevel.index} 关「{activeMissionLevel.name}」
          </span>
          <div style={{ display: 'inline-flex', gap: 4, marginLeft: 4 }}>
            {LEVELS.map((lvl, idx) => (
              <button
                key={lvl.id}
                className={idx === activeLevelIdx ? 'active' : ''}
                style={{ padding: '2px 7px', fontSize: 11 }}
                onClick={() => handleSelectLevel(idx)}
              >
                第{lvl.index}关 {lvl.name}
              </button>
            ))}
            <button
              className="amber-btn"
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => {
                setSpeed(0);
                setShowStationModal(true);
              }}
              title="查看消防站值班备勤、衔级权限与纪念墙"
            >
              🚒 消防站 · {rankSpec.title}
              {campaign.memorialWall.length > 0 ? ` (✝${campaign.memorialWall.length})` : ''}
            </button>
          </div>
        </div>

        <div className="telemetry-strip">
          <div className="metric-pill">
            <span className="metric-label">任务时钟</span>
            <span className="metric-value">{formatClock(truth.timeS)}</span>
          </div>
          <div className={`metric-pill ${burnedPct >= 30 ? 'danger' : burnedPct >= 22 ? 'warn' : ''}`}>
            <span className="metric-label">过火占比 (40%失控)</span>
            <span className="metric-value">
              {burnedPct.toFixed(1)}% ({totalBurnedM2.toFixed(1)}m²)
            </span>
          </div>
          <div className={`metric-pill ${totalWaterL > activeMissionLevel.benchmarks.waterRunoffLimitL ? 'warn' : ''}`}>
            <span className="metric-label">
              积水体积 (S≤{activeMissionLevel.benchmarks.waterRunoffLimitL}L)
            </span>
            <span className="metric-value">{totalWaterL.toFixed(0)} L</span>
          </div>
          <div className="metric-pill">
            <span className="metric-label">已救出人员</span>
            <span className="metric-value">
              {rescuedCount} / {viewMode === 'commander' ? `${Math.max(perceived.knownVictims.length, rescuedCount)}?` : totalVictims}
            </span>
          </div>
        </div>

        <div className="controls-group">
          <button className={speed === 0 ? 'active' : ''} onClick={() => setSpeed(0)}>
            暂停
          </button>
          <button className={speed === 1 ? 'active' : ''} onClick={() => setSpeed(1)}>
            1x
          </button>
          <button className={speed === 2 ? 'active' : ''} onClick={() => setSpeed(2)}>
            2x
          </button>
          <button className={speed === 4 ? 'active' : ''} onClick={() => setSpeed(4)}>
            4x
          </button>
          <span style={{ color: '#334155' }}>|</span>
          <button className={viewMode === 'commander' ? 'active' : ''} onClick={() => setViewMode('commander')}>
            指挥员视野
          </button>
          <button className={viewMode === 'thermal' ? 'active' : ''} onClick={() => setViewMode('thermal')}>
            热成像
          </button>
          <button className={viewMode === 'truth' ? 'active' : ''} onClick={() => setViewMode('truth')}>
            上帝调参
          </button>
          <span style={{ color: '#334155' }}>|</span>
          <button
            className={!audioMuted ? 'active' : ''}
            onClick={handleToggleAudio}
            title="Web Audio 三层音频：信息层(无线电/空呼) > 环境层(火/水) > 情绪层(自动闪避)"
          >
            {audioMuted ? '🔇 静音' : '🔊 三层音频'}
          </button>
          <span style={{ color: '#334155' }}>|</span>
          <button className="amber-btn" onClick={() => setShowScoreModal(true)}>
            战评
          </button>
          <button className="danger-btn" onClick={handleEarlyWithdraw} disabled={truth.outcome !== 'running'}>
            收队撤离
          </button>
          <button onClick={handleRestart}>重置</button>
        </div>
      </header>

      {/* Main Split: Left Cross-Section + Dual Timeline | Right Command Cards + Delayed Radio */}
      <main className="main-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="panel">
            <div className="panel-header">
              <span className="panel-title">
                2.5D 电影感建筑剖面（Three.js WebGL2 · 四层视差 · 点击选房 / 拖拽 ±8° 横摆）
              </span>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>
                {viewMode === 'commander'
                  ? '当前：汇报链视野（未侦察房间为暗色草图，情报经无线电 2–5s 延迟）'
                  : viewMode === 'thermal'
                    ? '当前：FLIR 热成像 Pass（高温烟层与火源铁红映射）'
                    : '当前：物理真相层（TruthState 调试模式）'}
              </span>
            </div>

            <div className="viewport-split">
              <CrossSectionView
                level={activeMissionLevel}
                truth={truth}
                perceived={perceived}
                viewMode={viewMode}
                selectedRoomId={selectedRoomId}
                onSelectRoom={setSelectedRoomId}
              />
              <FloorPlanMiniMap
                level={activeMissionLevel}
                truth={truth}
                perceived={perceived}
                viewMode={viewMode}
                selectedRoomId={selectedRoomId}
                onSelectRoom={setSelectedRoomId}
              />
            </div>

            <div className="legend-row">
              <span className="legend-item">
                <span className="dot" style={{ background: '#fbbf24' }} /> 烟层界面线（低于 1.5m 站立失能）
              </span>
              <span className="legend-item">
                <span className="dot" style={{ background: '#ea580c' }} /> 火焰高度 = 热释放速率 HRR
              </span>
              <span className="legend-item">
                <span className="dot" style={{ background: '#38bdf8' }} /> 地面青色 = 积水深度（影响水渍评分）
              </span>
              <span className="legend-item">
                {activeMissionLevel.building.hasUpperFloor
                  ? '提示：先开启 6F 楼顶排烟天窗压制烟囱效应，并警惕 2F 预制楼板结构坍塌预警！'
                  : '提示：先「外围热成像」破除厨房误报，再决定是否先破南窗喷雾控烟或双人强破防盗门！'}
              </span>
            </div>
          </div>

          <ReplayTimeline
            level={activeMissionLevel}
            frames={truth.replayFrames}
            decisions={truth.decisionLog}
            checkpoints={engine.getAvailableCheckpointTimes()}
            scoreReport={scoreReport}
            previousRoute={previousRoute}
            settlementSummary={settlementSummary}
            showScoreOverlay={showScoreModal}
            onBranchFrom={handleBranchFrom}
            onOpenStation={() => {
              setShowScoreModal(false);
              setShowStationModal(true);
            }}
            onCloseScore={() => setShowScoreModal(false)}
            onRestart={handleRestart}
          />
        </div>

        <aside className="side-column">
          <CommandPanel
            truth={truth}
            selectedRoomId={selectedRoomId}
            selectedCrewIds={selectedCrewIds}
            onToggleCrew={handleToggleCrew}
            onIssueCommand={handleIssueCommand}
            onAbortCommand={handleAbortCommand}
            lastError={lastError}
          />
          <RadioFeed messages={perceived.deliveredRadio} pendingCount={pendingRadioCount} />
        </aside>
      </main>

      {/* Stage 1: Fire Station Duty, Rank & Memorial Wall */}
      {showStationModal && (
        <StationDutyModal
          campaign={campaign}
          levels={LEVELS}
          activeLevelIdx={activeLevelIdx}
          onToggleRest={handleToggleStationRest}
          onSelectLevelAndDispatch={handleSelectLevel}
          onResetCampaign={handleResetCampaign}
          onClose={() => setShowStationModal(false)}
        />
      )}

      {/* Stage 2: 90s Simplified Dispatch Briefing & Multi-Vehicle Composition */}
      {!showStationModal && showBriefing && (
        <DispatchBriefingModal
          level={baseLevel}
          campaign={campaign}
          initialVehicles={
            baseLevel.building.hasUpperFloor && campaign.commanderRankLevel >= 2
              ? ['water_tender', 'smoke_vent_truck']
              : ['water_tender']
          }
          onOpenStation={() => setShowStationModal(true)}
          onConfirmDispatch={handleConfirmDispatch}
        />
      )}

      {/* 0.3x Slow-Motion Critical Takeover Window */}
      {!showStationModal && !showBriefing && truth.activeTakeover && (
        <TakeoverModal event={truth.activeTakeover} onResolve={handleResolveTakeover} />
      )}
    </div>
  );
};

export default App;
