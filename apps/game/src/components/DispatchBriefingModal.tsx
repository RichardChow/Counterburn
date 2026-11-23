import React, { useEffect, useMemo, useState } from 'react';
import {
  VEHICLE_CATALOG,
  getRankSpec,
  prepareMissionLevel,
  type CampaignState,
  type LevelConfig,
  type VehicleTypeId,
} from '@counterburn/sim-core';

interface DispatchBriefingModalProps {
  level: LevelConfig;
  campaign: CampaignState;
  initialVehicles: VehicleTypeId[];
  onOpenStation: () => void;
  onConfirmDispatch: (selectedVehicles: VehicleTypeId[]) => void;
}

const DISPATCH_LIMIT_S = 90;

export const DispatchBriefingModal: React.FC<DispatchBriefingModalProps> = ({
  level,
  campaign,
  initialVehicles,
  onOpenStation,
  onConfirmDispatch,
}) => {
  const [remainingS, setRemainingS] = useState<number>(DISPATCH_LIMIT_S);
  const rank = getRankSpec(campaign.commanderRankLevel);
  const [selectedVehicles, setSelectedVehicles] = useState<VehicleTypeId[]>(() => {
    const valid = initialVehicles
      .filter((vid) => {
        const spec = VEHICLE_CATALOG.find((v) => v.id === vid);
        return spec && spec.requiredRankLevel <= rank.level;
      })
      .slice(0, rank.maxVehicles);
    return valid.includes('water_tender')
      ? valid
      : (['water_tender', ...valid] as VehicleTypeId[]).slice(0, rank.maxVehicles);
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemainingS((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const preview = useMemo(
    () => prepareMissionLevel(level, campaign, selectedVehicles),
    [level, campaign, selectedVehicles]
  );

  const toggleVehicle = (vid: VehicleTypeId) => {
    if (vid === 'water_tender') return; // Primary water tender is always required
    setSelectedVehicles((prev) => {
      if (prev.includes(vid)) {
        return prev.filter((id) => id !== vid);
      }
      if (prev.length >= rank.maxVehicles) {
        // Swap the last optional vehicle cleanly if at maxVehicles
        return [...prev.slice(0, rank.maxVehicles - 1), vid];
      }
      return [...prev, vid];
    });
  };

  const pct = Math.max(0, Math.min(100, (remainingS / DISPATCH_LIMIT_S) * 100));

  return (
    <div className="modal-backdrop dispatch-live-dock">
      <div className="modal-box dispatch-glass-panel" style={{ maxWidth: 460, maxHeight: '86vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, color: '#f59e0b', fontWeight: 700, letterSpacing: 1 }}>
              119 指挥中心 · 接警出动与车辆编成（阶段二）
            </div>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#fff', marginTop: 2 }}>
              第 {level.index} 关「{level.name}」— {level.subtitle}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10, color: '#94a3b8' }}>90 秒编成出动倒计时</div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 20,
                fontWeight: 800,
                color: remainingS <= 20 ? '#ef4444' : '#fbbf24',
              }}
            >
              {String(Math.floor(remainingS / 60)).padStart(2, '0')}:
              {String(remainingS % 60).padStart(2, '0')}
            </div>
          </div>
        </div>

        <div className="bar-bg" style={{ height: 6 }}>
          <div
            className="bar-fill"
            style={{
              width: `${pct}%`,
              background: remainingS <= 20 ? '#ef4444' : '#f59e0b',
            }}
          />
        </div>

        {/* Incomplete / Misleading Alarm Report */}
        <div className="briefing-card warn">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontWeight: 700, color: '#fde68a' }}>报警人语音摘录（信息不完整 · 待核实）</span>
            <span className="tag risky">可能存在误报</span>
          </div>
          <p style={{ fontSize: 13, color: '#f1f5f9' }}>
            「{level.dispatch.falseReportMessage ?? '报警人称室内起火、可能有人员被困。'}」
          </p>
          <p style={{ fontSize: 11, color: '#cbd5e1', marginTop: 5 }}>
            首车到场外围目视：
            {level.building.hasUpperFloor
              ? `${level.building.floors ?? 6} 层老式步梯住宅楼道与顶层冒出滚滚黑烟，建筑内部多数户室处于盲区，1F 单元防盗门锁闭，且老旧预制楼板存在高温结构风险。`
              : '仅见客厅南窗持续冒出灰黑浓烟，未见明显明火；建筑其余 5 个房间处于完全视野盲区（暗色建筑草图），入户防盗门锁闭。'}
          </p>
        </div>

        {/* Multi-Vehicle Apparatus Selection (driven by Fictional Commander Rank authority) */}
        <div className="briefing-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontWeight: 700, color: '#7dd3fc' }}>
              车辆编成调派（当前衔级「{rank.title}」上限：{selectedVehicles.length} / {rank.maxVehicles} 车）
            </span>
            <button style={{ padding: '2px 8px', fontSize: 11 }} onClick={onOpenStation}>
              查看消防站备勤 / 纪念墙
            </button>
          </div>
          <div className="vehicle-grid">
            {VEHICLE_CATALOG.map((v) => {
              const unlocked = v.requiredRankLevel <= rank.level;
              const selected = selectedVehicles.includes(v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={!unlocked}
                  className={`vehicle-card ${selected ? 'selected' : ''}`}
                  onClick={() => toggleVehicle(v.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontWeight: 700 }}>
                    <span>
                      {selected ? '✓ ' : ''}
                      {v.name}
                    </span>
                    <span style={{ fontSize: 10, color: unlocked ? '#7dd3fc' : '#64748b' }}>
                      {unlocked ? `载员 ${v.crewSlots} 人` : `需 ${v.requiredRankLevel} 级衔级`}
                    </span>
                  </div>
                  <div style={{ fontSize: 10.5, color: '#cbd5e1', marginTop: 2 }}>{v.tacticalEffectSummary}</div>
                  <div style={{ fontSize: 10, color: '#8fa3b8' }}>局限：{v.limitation}</div>
                </button>
              );
            })}
          </div>
          {preview.auditNote && (
            <div className="error-banner" style={{ marginTop: 7, background: 'rgba(245, 158, 11, 0.14)', borderColor: '#f59e0b', color: '#fde68a' }}>
              {preview.auditNote}
            </div>
          )}
        </div>

        {/* Actual Dispatched Crew Roster from Station */}
        <div className="briefing-card">
          <div style={{ fontWeight: 700, color: '#e2e8f0', marginBottom: 6, fontSize: 12 }}>
            本次随车出动人员（共 {preview.level.dispatch.availableCrew.length} 人 · 继承消防站真实体能/经验档案）：
          </div>
          <div className="crew-grid">
            {preview.level.dispatch.availableCrew.map((c) => (
              <div
                key={c.id}
                style={{
                  background: '#0c131c',
                  border: '1px solid #243345',
                  borderRadius: 5,
                  padding: '5px 8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>{c.name}</span>
                  <span style={{ fontSize: 10, color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                    空呼 {c.scbaCapacityS}s · 经验{Math.round(c.experience * 100)}%
                  </span>
                </div>
                <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{c.role}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <span style={{ fontSize: 11, color: '#94a3b8' }}>
            S 级线：搜救 ≤{level.benchmarks.rescueParTimeS}s · 积水 ≤{level.benchmarks.waterRunoffLimitL}L · 过火 ≤{level.benchmarks.burnedAreaLimitM2}m²
          </span>
          <button
            className="amber-btn"
            style={{ padding: '8px 18px', fontSize: 13, fontWeight: 700 }}
            onClick={() => onConfirmDispatch(selectedVehicles)}
          >
            确认编成出动 · 接管现场指挥 (T+00:00)
          </button>
        </div>
      </div>
    </div>
  );
};
