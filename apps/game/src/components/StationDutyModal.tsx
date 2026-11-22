import React from 'react';
import {
  COMMANDER_RANKS,
  getRankSpec,
  type CampaignState,
  type LevelConfig,
} from '@counterburn/sim-core';

interface StationDutyModalProps {
  campaign: CampaignState;
  levels: LevelConfig[];
  activeLevelIdx: number;
  onToggleRest: (crewId: string) => void;
  onSelectLevelAndDispatch: (levelIdx: number) => void;
  onResetCampaign: () => void;
  onClose: () => void;
}

export const StationDutyModal: React.FC<StationDutyModalProps> = ({
  campaign,
  levels,
  activeLevelIdx,
  onToggleRest,
  onSelectLevelAndDispatch,
  onResetCampaign,
  onClose,
}) => {
  const rank = getRankSpec(campaign.commanderRankLevel);
  const nextRank = COMMANDER_RANKS.find((r) => r.level === rank.level + 1) ?? null;

  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 820, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700, letterSpacing: 1 }}>
              阶段一 · 消防站值班备勤 · 衔级与班组档案
            </div>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#fff', marginTop: 2 }}>
              特勤一中队执勤站 · {rank.insignia} {rank.title}
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: 11, color: '#94a3b8' }}>
            <div>指挥规模上限：<strong style={{ color: '#fde68a' }}>{rank.maxVehicles} 车 / {rank.maxCrew} 人</strong></div>
            <div>晋升仅扩编指挥权限，零数值膨胀</div>
          </div>
        </div>

        {/* Rank Progression Bar */}
        <div className="briefing-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontWeight: 700, color: '#fde68a' }}>
              当前衔级：{rank.title}（已出警 {campaign.history.length} 次 · 胜利 {campaign.history.filter((h) => h.outcome === 'victory').length} 次）
            </span>
            <span style={{ fontSize: 11, color: '#86efac' }}>
              {campaign.equipmentCheckPassed ? '✓ 今日装备点检正常（空呼/水带/热成像）' : '待点检'}
            </span>
          </div>
          <div style={{ fontSize: 11, color: '#cbd5e1' }}>
            {nextRank
              ? `下一衔级「${nextRank.title}」（解锁 ${nextRank.maxVehicles} 车 / ${nextRank.maxCrew} 人）：${nextRank.unlockRequirement}`
              : '已达当前版本最高特勤指挥权限，可自由调配 3 车编成！'}
          </div>
        </div>

        {/* Duty Roster with emotional notes, fatigue, light injury & rest toggle */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0', marginBottom: 6 }}>
            在编执勤班组（点击「轮休」可让疲劳或轻伤队员留守恢复，至少保留 2 人待命）：
          </div>
          <div className="station-roster-grid">
            {campaign.roster.map((m) => (
              <div
                key={m.id}
                className={`station-member-card ${m.status === 'light_injury' ? 'injured' : m.status === 'resting' ? 'resting' : ''}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>
                    {m.name}
                    {m.isRookieReplacement && (
                      <span className="tag balanced" style={{ marginLeft: 5 }}>补缺新兵</span>
                    )}
                  </span>
                  <button
                    style={{ padding: '2px 7px', fontSize: 10 }}
                    onClick={() => onToggleRest(m.id)}
                  >
                    {m.status === 'resting' ? '恢复执勤' : '安排轮休'}
                  </button>
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>
                  {m.role} · 经验 {Math.round(m.experience * 100)}% · 空呼 {m.scbaCapacityS}s
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                  <span style={{ color: '#94a3b8' }}>疲劳 {m.fatigue}%</span>
                  <div className="bar-bg" style={{ flex: 1 }}>
                    <div
                      className="bar-fill"
                      style={{
                        width: `${m.fatigue}%`,
                        background: m.fatigue >= 60 ? '#ef4444' : m.fatigue >= 35 ? '#f59e0b' : '#22c55e',
                      }}
                    />
                  </div>
                  <span
                    style={{
                      color:
                        m.status === 'light_injury'
                          ? '#fca5a5'
                          : m.status === 'resting'
                            ? '#94a3b8'
                            : '#86efac',
                    }}
                  >
                    {m.status === 'light_injury' ? '轻伤' : m.status === 'resting' ? '轮休' : '待命'}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#cbd5e1', fontStyle: 'italic' }}>
                  「{m.dutyNote}」
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Memorial Wall (Permanent Loss per GDD §7.1) */}
        <div className={`memorial-wall ${campaign.memorialWall.length > 0 ? 'has-fallen' : ''}`}>
          <div style={{ fontWeight: 700, color: campaign.memorialWall.length > 0 ? '#fecaca' : '#94a3b8', marginBottom: 4 }}>
            消防站纪念墙（永久减员记录）
          </div>
          {campaign.memorialWall.length === 0 ? (
            <div style={{ fontSize: 12, color: '#64748b' }}>
              全员平安归建，纪念墙暂无刻名。愿每一次逆火而行都能全员生还。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {campaign.memorialWall.map((entry) => (
                <div key={entry.id} style={{ fontSize: 12, color: '#fee2e2', borderLeft: '2px solid #ef4444', paddingLeft: 8 }}>
                  <strong>{entry.name}</strong>（{entry.role}）— 牺牲于「{entry.levelName}」T+{entry.timeOfLossS}s：{entry.cause}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Mission History */}
        {campaign.history.length > 0 && (
          <div className="briefing-card">
            <div style={{ fontWeight: 700, fontSize: 12, color: '#7dd3fc', marginBottom: 5 }}>
              近期出警战评归档（最近 5 场）
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, fontFamily: 'var(--font-mono)' }}>
              {[...campaign.history].reverse().slice(0, 5).map((h, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: h.outcome === 'victory' ? '#cbd5e1' : '#fca5a5' }}>
                  <span>
                    {h.levelName} · {h.outcome === 'victory' ? `胜利 [${h.rank}]` : '失败 [FAIL]'} · {h.totalScore}分
                  </span>
                  <span>
                    出动 {h.vehiclesDispatched.length} 车{h.casualties.length > 0 ? ` · 牺牲:${h.casualties.join('、')}` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <button className="danger-btn" onClick={onResetCampaign}>
            重置战役存档
          </button>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {levels.map((lvl, idx) => (
              <button
                key={lvl.id}
                className={idx === activeLevelIdx ? 'amber-btn' : ''}
                onClick={() => onSelectLevelAndDispatch(idx)}
              >
                接警出动：第{lvl.index}关「{lvl.name}」
              </button>
            ))}
            <button onClick={onClose}>关闭</button>
          </div>
        </div>
      </div>
    </div>
  );
};
