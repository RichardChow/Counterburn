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

type DrawerTab = 'command' | 'radio' | 'minimap' | 'timeline';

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

  // Fullscreen Cinema HUD controls
  const [drawerOpen, setDrawerOpen] = useState<boolean>(true);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('command');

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
  const latestRadio = perceived.deliveredRadio[perceived.deliveredRadio.length - 1] ?? null;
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
    setDrawerOpen(true);
    setDrawerTab('command');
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
    <div className="cinema-root">
      {/* FULLSCREEN 100vw x 100vh 2.5D PIXEL-ART CINEMATIC STAGE */}
      <CrossSectionView
        level={activeMissionLevel}
        truth={truth}
        perceived={perceived}
        viewMode={viewMode}
        selectedRoomId={selectedRoomId}
        onSelectRoom={setSelectedRoomId}
      />

      {/* TOP FLOATING SLIM CINEMA TELEMETRY & CONTROL BAR */}
      <header className="cinema-top-bar">
        <div className="brand-block">
          <span className="brand-title">逆火而行</span>
          <span className="brand-sub">
            第{activeMissionLevel.index}关「{activeMissionLevel.name}」
          </span>
          <div style={{ display: 'inline-flex', gap: 4, marginLeft: 4 }}>
            {LEVELS.map((lvl, idx) => (
              <button
                key={lvl.id}
                className={idx === activeLevelIdx ? 'active' : ''}
                style={{ padding: '2px 7px', fontSize: 11 }}
                onClick={() => handleSelectLevel(idx)}
              >
                第{lvl.index}关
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
              🚒 {rankSpec.title}
              {campaign.memorialWall.length > 0 ? ` ✝${campaign.memorialWall.length}` : ''}
            </button>
          </div>
        </div>

        <div className="telemetry-strip">
          <div className="metric-pill">
            <span className="metric-label">时钟</span>
            <span className="metric-value">{formatClock(truth.timeS)}</span>
          </div>
          <div className={`metric-pill ${burnedPct >= 30 ? 'danger' : burnedPct >= 22 ? 'warn' : ''}`}>
            <span className="metric-label">过火 (40%失控)</span>
            <span className="metric-value">{burnedPct.toFixed(1)}%</span>
          </div>
          <div className={`metric-pill ${totalWaterL > activeMissionLevel.benchmarks.waterRunoffLimitL ? 'warn' : ''}`}>
            <span className="metric-label">积水 (S≤{activeMissionLevel.benchmarks.waterRunoffLimitL}L)</span>
            <span className="metric-value">{totalWaterL.toFixed(0)}L</span>
          </div>
          <div className="metric-pill">
            <span className="metric-label">救出</span>
            <span className="metric-value">
              {rescuedCount}/{viewMode === 'commander' ? `${Math.max(perceived.knownVictims.length, rescuedCount)}?` : totalVictims}
            </span>
          </div>
        </div>

        <div className="controls-group">
          <button className={speed === 0 ? 'active' : ''} onClick={() => setSpeed(0)}>暂停</button>
          <button className={speed === 1 ? 'active' : ''} onClick={() => setSpeed(1)}>1x</button>
          <button className={speed === 2 ? 'active' : ''} onClick={() => setSpeed(2)}>2x</button>
          <button className={speed === 4 ? 'active' : ''} onClick={() => setSpeed(4)}>4x</button>
          <span style={{ color: '#475569' }}>|</span>
          <button className={viewMode === 'commander' ? 'active' : ''} onClick={() => setViewMode('commander')}>
            指挥视野
          </button>
          <button className={viewMode === 'thermal' ? 'active' : ''} onClick={() => setViewMode('thermal')}>
            热成像
          </button>
          <button className={viewMode === 'truth' ? 'active' : ''} onClick={() => setViewMode('truth')}>
            剖面透视
          </button>
          <span style={{ color: '#475569' }}>|</span>
          <button className={!audioMuted ? 'active' : ''} onClick={handleToggleAudio} title="三层消防音频">
            {audioMuted ? '🔇' : '🔊'}
          </button>
          <button className="amber-btn" onClick={() => setShowScoreModal(true)}>战评</button>
          <button className="danger-btn" onClick={handleEarlyWithdraw} disabled={truth.outcome !== 'running'}>
            撤离
          </button>
          <button onClick={handleRestart}>重置</button>
          {!showBriefing && (
            <button
              className={drawerOpen ? 'active' : ''}
              onClick={() => setDrawerOpen((v) => !v)}
              title="折叠/展开右侧战术指挥面板（享受纯影院视野）"
            >
              {drawerOpen ? '隐藏指挥台 ▸' : '◂ 展开指挥台'}
            </button>
          )}
        </div>
      </header>

      {/* LIVE CINEMA SUBTITLE RADIO TICKER (FLOATS CLEANLY ABOVE BOTTOM DOCK) */}
      {!showBriefing && latestRadio && (
        <div className={`cinema-radio-subtitle ${latestRadio.severity}`}>
          <span className="subtitle-tag">📻 {latestRadio.sender}</span>
          <span className="subtitle-text">{latestRadio.text}</span>
          {pendingRadioCount > 0 && (
            <span className="subtitle-pending">传输中 {pendingRadioCount}…</span>
          )}
        </div>
      )}

      {/* COLLAPSIBLE RIGHT TRANSLUCENT GLASS TACTICAL DRAWER */}
      {!showBriefing && drawerOpen && (
        <aside className="cinema-right-drawer">
          <div className="drawer-tabs">
            <button
              className={drawerTab === 'command' ? 'active' : ''}
              onClick={() => setDrawerTab('command')}
            >
              战术指令
            </button>
            <button
              className={drawerTab === 'radio' ? 'active' : ''}
              onClick={() => setDrawerTab('radio')}
            >
              电台{pendingRadioCount > 0 ? ` (${pendingRadioCount})` : ''}
            </button>
            <button
              className={drawerTab === 'minimap' ? 'active' : ''}
              onClick={() => setDrawerTab('minimap')}
            >
              拓扑图
            </button>
            <button
              className={drawerTab === 'timeline' ? 'active' : ''}
              onClick={() => setDrawerTab('timeline')}
            >
              复盘轴
            </button>
          </div>

          <div className="drawer-body">
            {drawerTab === 'command' && (
              <CommandPanel
                truth={truth}
                selectedRoomId={selectedRoomId}
                selectedCrewIds={selectedCrewIds}
                onToggleCrew={handleToggleCrew}
                onIssueCommand={handleIssueCommand}
                onAbortCommand={handleAbortCommand}
                lastError={lastError}
              />
            )}
            {drawerTab === 'radio' && (
              <RadioFeed messages={perceived.deliveredRadio} pendingCount={pendingRadioCount} />
            )}
            {drawerTab === 'minimap' && (
              <FloorPlanMiniMap
                level={activeMissionLevel}
                truth={truth}
                perceived={perceived}
                viewMode={viewMode}
                selectedRoomId={selectedRoomId}
                onSelectRoom={setSelectedRoomId}
              />
            )}
            {drawerTab === 'timeline' && (
              <ReplayTimeline
                level={activeMissionLevel}
                frames={truth.replayFrames}
                decisions={truth.decisionLog}
                checkpoints={engine.getAvailableCheckpointTimes()}
                scoreReport={scoreReport}
                previousRoute={previousRoute}
                settlementSummary={settlementSummary}
                showScoreOverlay={false}
                onBranchFrom={handleBranchFrom}
                onOpenStation={() => {
                  setShowScoreModal(false);
                  setShowStationModal(true);
                }}
                onCloseScore={() => setShowScoreModal(false)}
                onRestart={handleRestart}
              />
            )}
          </div>
        </aside>
      )}

      {/* Score & What-If Comparison Overlay (works regardless of active drawer tab) */}
      {showScoreModal && (
        <ReplayTimeline
          level={activeMissionLevel}
          frames={truth.replayFrames}
          decisions={truth.decisionLog}
          checkpoints={engine.getAvailableCheckpointTimes()}
          scoreReport={scoreReport}
          previousRoute={previousRoute}
          settlementSummary={settlementSummary}
          showScoreOverlay={true}
          onBranchFrom={handleBranchFrom}
          onOpenStation={() => {
            setShowScoreModal(false);
            setShowStationModal(true);
          }}
          onCloseScore={() => setShowScoreModal(false)}
          onRestart={handleRestart}
        />
      )}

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

      {/* Stage 2: Non-Blocking Left-Docked Live Glass Dispatch Card (Scene shines live right beside it!) */}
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
