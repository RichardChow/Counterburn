import React from 'react';
import {
  isBuildingEntryOpen,
  type CommandRequest,
  type CommandType,
  type TruthState,
} from '@counterburn/sim-core';

interface CommandPanelProps {
  truth: TruthState;
  selectedRoomId: string;
  selectedCrewIds: string[];
  onToggleCrew: (crewId: string) => void;
  onIssueCommand: (req: CommandRequest) => void;
  onAbortCommand: (cmdId: string) => void;
  lastError: string | null;
}

export const CommandPanel: React.FC<CommandPanelProps> = ({
  truth,
  selectedRoomId,
  selectedCrewIds,
  onToggleCrew,
  onIssueCommand,
  onAbortCommand,
  lastError,
}) => {
  const targetRoom = truth.rooms[selectedRoomId];
  const entryOpen = isBuildingEntryOpen(truth);
  const activeCommands = truth.commands.filter((c) => c.status === 'active');

  const trigger = (type: CommandType, extra?: Partial<CommandRequest>) => {
    onIssueCommand({
      type,
      targetRoomId: selectedRoomId,
      crewIds: selectedCrewIds,
      ...extra,
    });
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <span className="panel-title">战术指令台 · 目标：{targetRoom?.name ?? selectedRoomId}</span>
        <span style={{ fontSize: 11, color: entryOpen ? '#86efac' : '#fde68a' }}>
          {entryOpen ? '入口已打通' : '防盗门未破拆'}
        </span>
      </div>

      {/* Crew Selection */}
      <div>
        <div style={{ fontSize: 11, color: '#8fa3b8', marginBottom: 4 }}>
          选择执行队员（内攻强制 ≥2 人，已选 {selectedCrewIds.length} 人）：
        </div>
        <div className="crew-grid">
          {Object.values(truth.crew).map((c) => {
            const selected = selectedCrewIds.includes(c.id);
            const busy = c.assignedCommandId !== null;
            const scbaPct = Math.round((c.scbaRemainingS / c.scbaCapacityS) * 100);
            return (
              <div
                key={c.id}
                className={`crew-chip ${selected ? 'selected' : ''} ${busy ? 'busy' : ''} ${scbaPct <= 25 ? 'low-air' : ''}`}
                onClick={() => !busy && onToggleCrew(c.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>{c.name}</span>
                  <span style={{ fontSize: 10, color: busy ? '#fbbf24' : '#7dd3fc' }}>
                    {busy ? '任务中' : c.locationRoomId === 'exterior' ? '室外待命' : '室内'}
                  </span>
                </div>
                <div style={{ fontSize: 10, color: '#8fa3b8' }}>{c.role}</div>
                <div className="bar-bg">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${scbaPct}%`,
                      background: scbaPct <= 25 ? '#ef4444' : scbaPct <= 45 ? '#f59e0b' : '#38bdf8',
                    }}
                  />
                </div>
                <div style={{ fontSize: 10, fontFamily: 'monospace', color: '#cbd5e1' }}>
                  空呼 {scbaPct}% | 热负荷 {Math.round(c.heatStress * 100)}%
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {lastError && <div className="error-banner">{lastError}</div>}

      {/* Tactical Command Cards */}
      <div className="cmd-grid">
        <button className="cmd-card" onClick={() => trigger('recon_informant')}>
          <span className="cmd-card-title">询问知情人</span>
          <span className="cmd-card-meta">30s · 1人室外 · 核实人数/疑点</span>
        </button>
        <button className="cmd-card" onClick={() => trigger('recon_thermal')}>
          <span className="cmd-card-title">外围热成像侦察</span>
          <span className="cmd-card-meta">15s · 1人室外 · 破除误报</span>
        </button>

        <button
          className="cmd-card amber-btn"
          onClick={() =>
            trigger('breach_opening', {
              targetRoomId: 'entry_hall',
              targetOpeningId: 'front_security_door',
            })
          }
          disabled={truth.openings['front_security_door']?.status === 'breached'}
        >
          <span className="cmd-card-title">破拆入户防盗门</span>
          <span className="cmd-card-meta">90s(双人68s) · 开启内攻通道</span>
        </button>
        <button
          className="cmd-card amber-btn"
          onClick={() =>
            trigger('vent_window', {
              targetRoomId: 'living_room',
              targetOpeningId: 'living_south_window',
            })
          }
          disabled={truth.openings['living_south_window']?.status === 'breached'}
        >
          <span className="cmd-card-title">破开客厅南窗排烟</span>
          <span className="cmd-card-meta">12s · 排烟降层，但引氧助燃</span>
        </button>

        <button className="cmd-card" onClick={() => trigger('attack_fog')}>
          <span className="cmd-card-title">喷雾冷却控烟</span>
          <span className="cmd-card-meta">45s · 3.2L/s · 高效降烟温/低积水</span>
        </button>
        <button className="cmd-card amber-btn" onClick={() => trigger('attack_direct')}>
          <span className="cmd-card-title">直流强攻灭火</span>
          <span className="cmd-card-meta">45s · 6.5L/s · 速灭明火/高水渍</span>
        </button>

        <button className="cmd-card" onClick={() => trigger('search_room')}>
          <span className="cmd-card-title">房间完整搜索法</span>
          <span className="cmd-card-meta">38s · ≥2人内攻 · 查衣柜/床底</span>
        </button>
        <button className="cmd-card" onClick={() => trigger('overhaul')}>
          <span className="cmd-card-title">清理余火防复燃</span>
          <span className="cmd-card-meta">35s · ≥2人内攻 · 消除复燃扣分</span>
        </button>

        <button className="cmd-card" onClick={() => trigger('rescue_carry')}>
          <span className="cmd-card-title">双人稳妥搬运撤离</span>
          <span className="cmd-card-meta">52s · ≥2人内攻 · 零二次伤害</span>
        </button>
        <button className="cmd-card danger-btn" onClick={() => trigger('rescue_drag')}>
          <span className="cmd-card-title">快速拖拽撤离</span>
          <span className="cmd-card-meta">26s · ≥2人 · 快但致老人轻伤</span>
        </button>

        <button className="cmd-card" style={{ gridColumn: 'span 2' }} onClick={() => trigger('swap_scba')}>
          <span className="cmd-card-title">室外更换空呼气瓶（补满至 100%）</span>
          <span className="cmd-card-meta">28s · 1~4人室外 · 空呼 ≤25% 将触发强制自动撤离</span>
        </button>
      </div>

      {/* Active Command Queue */}
      <div>
        <div style={{ fontSize: 11, color: '#8fa3b8', marginBottom: 4 }}>
          执行中指令队列（不可静默撤销，中止消耗撤离空呼）：
        </div>
        {activeCommands.length === 0 ? (
          <div style={{ fontSize: 11, color: '#64748b', padding: '4px 0' }}>暂无执行中指令</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {activeCommands.map((cmd) => {
              const pct = Math.min(100, Math.round((cmd.elapsedS / cmd.durationS) * 100));
              return (
                <div key={cmd.id} className="active-cmd-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, fontSize: 12 }}>{cmd.label}</span>
                    <button
                      className="danger-btn"
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      onClick={() => onAbortCommand(cmd.id)}
                    >
                      中止
                    </button>
                  </div>
                  <div className="bar-bg">
                    <div className="bar-fill" style={{ width: `${pct}%`, background: '#f59e0b' }} />
                  </div>
                  <div style={{ fontSize: 10, color: '#94a3b8', fontFamily: 'monospace' }}>
                    {Math.round(cmd.elapsedS)}s / {cmd.durationS}s · 队员:{' '}
                    {cmd.crewIds.map((id) => truth.crew[id]?.name).join('、')}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
