import React from 'react';
import type {
  LevelConfig,
  OpeningState,
  PerceivedState,
  RoomConfig,
  TruthState,
} from '@counterburn/sim-core';
import type { ViewMode } from './CrossSectionView';

interface FloorPlanMiniMapProps {
  level: LevelConfig;
  truth: TruthState;
  perceived: PerceivedState;
  viewMode: ViewMode;
  selectedRoomId: string;
  onSelectRoom: (roomId: string) => void;
}

function getOpeningSegment(
  op: OpeningState,
  roomsById: Record<string, RoomConfig>
): { x1: number; y1: number; x2: number; y2: number; labelX: number; labelY: number } | null {
  const rA = roomsById[op.fromRoomId];
  const rB = roomsById[op.toRoomId];
  const half = 0.45;

  if (op.fromRoomId === 'exterior' && rB) {
    if (op.id === 'front_security_door') {
      const cy = rB.y + rB.depthM * 0.55;
      return { x1: rB.x, y1: cy - half, x2: rB.x, y2: cy + half, labelX: rB.x - 0.15, labelY: cy };
    }
    if (op.id === 'living_south_window') {
      const cx = rB.x + rB.widthM * 0.5;
      const by = rB.y + rB.depthM;
      return { x1: cx - 0.8, y1: by, x2: cx + 0.8, y2: by, labelX: cx, labelY: by + 0.5 };
    }
    if (op.id === 'master_east_window') {
      const cx = rB.x + rB.widthM * 0.48;
      return { x1: cx - 0.65, y1: rB.y, x2: cx + 0.65, y2: rB.y, labelX: cx, labelY: rB.y - 0.25 };
    }
    if (op.id === 'kitchen_back_door') {
      const cy = rB.y + rB.depthM * 0.45;
      return { x1: rB.x + rB.widthM, y1: cy - half, x2: rB.x + rB.widthM, y2: cy + half, labelX: rB.x + rB.widthM + 0.15, labelY: cy };
    }
  }

  if (rA && rB) {
    // Shared vertical wall
    const sharedX =
      Math.abs(rA.x + rA.widthM - rB.x) < 0.1
        ? rB.x
        : Math.abs(rB.x + rB.widthM - rA.x) < 0.1
          ? rA.x
          : null;
    if (sharedX !== null) {
      const yMin = Math.max(rA.y, rB.y);
      const yMax = Math.min(rA.y + rA.depthM, rB.y + rB.depthM);
      if (yMax > yMin + 0.2) {
        const midY = (yMin + yMax) / 2;
        return { x1: sharedX, y1: midY - half, x2: sharedX, y2: midY + half, labelX: sharedX, labelY: midY };
      }
    }
    // Shared horizontal wall
    const sharedY =
      Math.abs(rA.y + rA.depthM - rB.y) < 0.1
        ? rB.y
        : Math.abs(rB.y + rB.depthM - rA.y) < 0.1
          ? rA.y
          : null;
    if (sharedY !== null) {
      const xMin = Math.max(rA.x, rB.x);
      const xMax = Math.min(rA.x + rA.widthM, rB.x + rB.widthM);
      if (xMax > xMin + 0.2) {
        const midX = (xMin + xMax) / 2;
        return { x1: midX - half, y1: sharedY, x2: midX + half, y2: sharedY, labelX: midX, labelY: sharedY };
      }
    }
  }

  return null;
}

const STATUS_COLORS: Record<OpeningState['status'], string> = {
  locked: '#ef4444',
  closed: '#64748b',
  ajar: '#fbbf24',
  open: '#22c55e',
  breached: '#38bdf8',
};

const STATUS_LABELS: Record<OpeningState['status'], string> = {
  locked: '锁闭',
  closed: '关闭',
  ajar: '虚掩',
  open: '开启',
  breached: '已破拆',
};

export const FloorPlanMiniMap: React.FC<FloorPlanMiniMapProps> = ({
  level,
  truth,
  perceived,
  viewMode,
  selectedRoomId,
  onSelectRoom,
}) => {
  const isMultiStory = Boolean(level.building.hasUpperFloor) || (level.building.floors ?? 1) > 1;

  // Multi-story vertical elevation topology map (e.g. Level 4 6-story apartment with central stairwell chimney)
  if (isMultiStory) {
    const floorCount = Math.max(2, level.building.floors ?? 6);
    const totalSectionW = Math.max(...level.rooms.map((r) => r.sectionX + r.sectionWidth));
    const padX = 24;
    const padTop = 26;
    const padBot = 24;
    const floorH = 38;
    const scaleX = 19.5;
    const svgW = totalSectionW * scaleX + padX * 2;
    const svgH = floorCount * floorH + padTop + padBot;
    const roofVent = Object.values(truth.openings).find((o) => o.type === 'roof_vent');

    return (
      <div className="minimap-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#f1f5f9' }}>
            多层立面拓扑图（{floorCount}F 烟囱动线）
          </span>
          <span style={{ fontSize: 10, color: '#94a3b8', fontFamily: 'var(--font-mono)' }}>
            {level.building.totalAreaM2}m²
          </span>
        </div>

        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          style={{
            width: '100%',
            height: 'auto',
            background: '#070b10',
            border: '1px solid #243345',
            borderRadius: 6,
            display: 'block',
          }}
        >
          <text x={padX} y={14} fill="#7dd3fc" fontSize="9.5">
            顶层排烟天窗：{roofVent?.status === 'breached' ? '已开启排烟 ▲' : '关闭（蓄热）'}
          </text>

          {/* Floor index labels */}
          {Array.from({ length: floorCount }).map((_, idx) => {
            const fy = padTop + (floorCount - 1 - idx) * floorH;
            return (
              <text key={idx} x={4} y={fy + floorH * 0.62} fill="#64748b" fontSize="9.5" fontFamily="monospace">
                {idx + 1}F
              </text>
            );
          })}

          {level.rooms.map((rCfg) => {
            const fIdx = rCfg.floorIndex ?? 0;
            const rx = padX + rCfg.sectionX * scaleX;
            const ry = padTop + (floorCount - 1 - fIdx) * floorH;
            const rw = rCfg.sectionWidth * scaleX;
            const rh = floorH - 2;

            const tRoom = truth.rooms[rCfg.id];
            const pRoom = perceived.rooms[rCfg.id];
            const isSelected = selectedRoomId === rCfg.id;
            const showDetail =
              viewMode === 'truth' ||
              viewMode === 'thermal' ||
              (pRoom && (pRoom.visibility === 'live' || pRoom.visibility === 'reported' || pRoom.visibility === 'thermal'));
            const tempC = viewMode === 'commander' && pRoom?.smokeTempC !== null ? pRoom.smokeTempC : tRoom.smokeTempC;
            const hrrKw = viewMode === 'commander' && pRoom?.hrrKw !== null ? pRoom.hrrKw : tRoom.hrrKw;

            let fill = rCfg.isStairwell ? '#111b28' : '#0d141d';
            if (showDetail) {
              if (tRoom.collapseWarningActive || tRoom.collapsed) {
                fill = 'rgba(239, 68, 68, 0.42)';
              } else if (hrrKw > 30) {
                fill = 'rgba(234, 88, 12, 0.38)';
              } else if (tempC > 140) {
                fill = 'rgba(180, 83, 9, 0.28)';
              } else {
                fill = '#15202d';
              }
            }

            const hasLockedDoor = Object.values(truth.openings).some(
              (op) =>
                (op.toRoomId === rCfg.id || op.fromRoomId === rCfg.id) &&
                op.status === 'locked'
            );
            const crewCount = Object.values(truth.crew).filter(
              (c) => c.locationRoomId === rCfg.id && c.status !== 'down'
            ).length;
            const visibleVictims = Object.values(truth.victims).filter((v) => {
              if (v.roomId !== rCfg.id || v.status === 'rescued') return false;
              if (viewMode === 'commander') return v.discovered;
              if (viewMode === 'thermal') return !v.hidden || v.discovered;
              return true;
            });

            return (
              <g key={rCfg.id} onClick={() => onSelectRoom(rCfg.id)} style={{ cursor: 'pointer' }}>
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={fill}
                  stroke={isSelected ? '#38bdf8' : tRoom.collapseWarningActive ? '#ef4444' : '#334155'}
                  strokeWidth={isSelected ? 2.4 : 1}
                />
                <text x={rx + 4} y={ry + 12} fill={isSelected ? '#38bdf8' : '#f1f5f9'} fontSize="8.8" fontWeight="700">
                  {rCfg.isStairwell ? `${fIdx + 1}F梯` : rCfg.name.replace(/^\dF\s*/, '').slice(0, 6)}
                </text>
                {showDetail ? (
                  <text x={rx + 4} y={ry + 24} fill="#cbd5e1" fontSize="8.2" fontFamily="monospace">
                    {Math.round(tempC)}℃{tRoom.collapseWarningActive ? ' ⚠' : ''}
                  </text>
                ) : pRoom?.suspectedFire ? (
                  <text x={rx + 4} y={ry + 24} fill="#fbbf24" fontSize="8" fontWeight="700">
                    ? 误报
                  </text>
                ) : (
                  <text x={rx + 4} y={ry + 24} fill="#64748b" fontSize="8">
                    {hasLockedDoor ? '🔒锁闭' : '待查'}
                  </text>
                )}
                {crewCount > 0 && (
                  <circle cx={rx + rw - 9} cy={ry + rh - 9} r={6} fill="#0284c7" stroke="#7dd3fc" strokeWidth="1" />
                )}
                {visibleVictims.length > 0 && (
                  <circle
                    cx={rx + rw - 9}
                    cy={ry + 9}
                    r={5}
                    fill={visibleVictims.some((v) => v.status === 'critical') ? '#ef4444' : '#fbbf24'}
                  />
                )}
              </g>
            );
          })}
        </svg>

        <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 6, lineHeight: 1.45 }}>
          <div>动线：1F 单元门 → 中心楼梯井（5–8x 烟囱效应）→ 2F–6F 各户</div>
          <div>提示：点击「6F 楼梯顶层」可开启楼顶排烟天窗；锁闭防盗门需双人内攻破拆。</div>
        </div>
      </div>
    );
  }

  const padX = 24;
  const padTop = 24;
  const padBot = 28;
  const scale = 32;
  const svgW = level.building.widthM * scale + padX * 2;
  const svgH = level.building.depthM * scale + padTop + padBot;
  const roomsById = Object.fromEntries(level.rooms.map((r) => [r.id, r]));

  return (
    <div className="minimap-box">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#f1f5f9' }}>
          建筑拓扑平面图（6 房连通）
        </span>
        <span style={{ fontSize: 10, color: '#94a3b8', fontFamily: 'var(--font-mono)' }}>
          9.0m × 7.5m
        </span>
      </div>

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        style={{
          width: '100%',
          height: 'auto',
          background: '#070b10',
          border: '1px solid #243345',
          borderRadius: 6,
          display: 'block',
        }}
      >
        <text x={padX} y={14} fill="#64748b" fontSize="9.5">
          北排：主卧 / 次卧 / 厨房
        </text>

        {/* Rooms */}
        {level.rooms.map((rCfg) => {
          const rx = padX + rCfg.x * scale;
          const ry = padTop + rCfg.y * scale;
          const rw = rCfg.widthM * scale;
          const rh = rCfg.depthM * scale;

          const tRoom = truth.rooms[rCfg.id];
          const pRoom = perceived.rooms[rCfg.id];
          const isSelected = selectedRoomId === rCfg.id;
          const showDetail =
            viewMode === 'truth' ||
            viewMode === 'thermal' ||
            (pRoom && (pRoom.visibility === 'live' || pRoom.visibility === 'reported' || pRoom.visibility === 'thermal'));

          const tempC = viewMode === 'commander' && pRoom?.smokeTempC !== null ? pRoom.smokeTempC : tRoom.smokeTempC;
          const hrrKw = viewMode === 'commander' && pRoom?.hrrKw !== null ? pRoom.hrrKw : tRoom.hrrKw;

          let fill = '#0d141d';
          if (showDetail) {
            if (viewMode === 'thermal') {
              const hot = Math.min(1, Math.max(0, (tempC - 30) / 550));
              fill = `rgba(${Math.round(50 + hot * 205)}, ${Math.round(20 + hot * 120)}, ${Math.round(140 - hot * 110)}, 0.65)`;
            } else if (tRoom.flashover) {
              fill = 'rgba(220, 38, 38, 0.45)';
            } else if (hrrKw > 30) {
              fill = 'rgba(234, 88, 12, 0.34)';
            } else if (tempC > 140) {
              fill = 'rgba(180, 83, 9, 0.26)';
            } else {
              fill = '#15202d';
            }
          }

          const crewCount = Object.values(truth.crew).filter(
            (c) => c.locationRoomId === rCfg.id && c.status !== 'down'
          ).length;

          const visibleVictims = Object.values(truth.victims).filter((v) => {
            if (v.roomId !== rCfg.id || v.status === 'rescued') return false;
            if (viewMode === 'commander') return v.discovered;
            if (viewMode === 'thermal') return !v.hidden || v.discovered;
            return true;
          });

          return (
            <g
              key={rCfg.id}
              onClick={() => onSelectRoom(rCfg.id)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={rh}
                fill={fill}
                stroke={isSelected ? '#38bdf8' : '#334155'}
                strokeWidth={isSelected ? 2.6 : 1.2}
              />
              {/* Room Name */}
              <text
                x={rx + 5}
                y={ry + 14}
                fill={isSelected ? '#38bdf8' : '#f1f5f9'}
                fontSize="10.5"
                fontWeight="700"
              >
                {rCfg.name}
              </text>
              {/* Status / Temp line */}
              {showDetail ? (
                <text x={rx + 5} y={ry + 27} fill="#cbd5e1" fontSize="9" fontFamily="monospace">
                  {Math.round(tempC)}℃{tRoom.searched ? ' ✓' : ''}
                </text>
              ) : pRoom?.suspectedFire ? (
                <text x={rx + 5} y={ry + 27} fill="#fbbf24" fontSize="9" fontWeight="700">
                  ? 误报待查
                </text>
              ) : pRoom?.visibility === 'exterior_cue' ? (
                <text x={rx + 5} y={ry + 27} fill="#94a3b8" fontSize="9">
                  外窗冒烟
                </text>
              ) : (
                <text x={rx + 5} y={ry + 27} fill="#475569" fontSize="9">
                  未侦察
                </text>
              )}

              {/* Active Fire Indicator */}
              {showDetail && hrrKw > 30 && (
                <text x={rx + 5} y={ry + rh - 7} fill="#fb923c" fontSize="9.5" fontWeight="700">
                  🔥 {Math.round(hrrKw)}kW
                </text>
              )}

              {/* Crew indicator */}
              {crewCount > 0 && (
                <g>
                  <circle cx={rx + rw - 13} cy={ry + rh - 12} r={8} fill="#0284c7" stroke="#7dd3fc" strokeWidth="1" />
                  <text x={rx + rw - 16} y={ry + rh - 9} fill="#fff" fontSize="9" fontWeight="700">
                    {crewCount}
                  </text>
                </g>
              )}

              {/* Victim indicator */}
              {visibleVictims.length > 0 && (
                <g>
                  <circle
                    cx={rx + rw - 13}
                    cy={ry + 13}
                    r={6}
                    fill={visibleVictims.some((v) => v.status === 'critical') ? '#ef4444' : '#fbbf24'}
                  />
                  <text x={rx + rw - 16} y={ry + 16} fill="#0b0f14" fontSize="8.5" fontWeight="800">
                    人
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Openings (Doors & Windows topology) */}
        {Object.values(truth.openings).map((op) => {
          const seg = getOpeningSegment(op, roomsById);
          if (!seg) return null;
          const col = STATUS_COLORS[op.status];
          return (
            <g key={op.id}>
              <line
                x1={padX + seg.x1 * scale}
                y1={padTop + seg.y1 * scale}
                x2={padX + seg.x2 * scale}
                y2={padTop + seg.y2 * scale}
                stroke={col}
                strokeWidth={op.type === 'window' ? 4 : 5}
                strokeLinecap="round"
              >
                <title>{`${op.name}（${STATUS_LABELS[op.status]} · ${op.areaM2}m²）`}</title>
              </line>
            </g>
          );
        })}

        {/* Exterior entrance & south window callouts */}
        <text x={2} y={padTop + 6.4 * scale} fill="#f59e0b" fontSize="8.5" fontWeight="700">
          入户
        </text>
        <text x={padX + 4.3 * scale} y={svgH - 8} fill="#94a3b8" fontSize="9">
          南侧：客厅南窗（外围观察面）
        </text>
      </svg>

      {/* Topology & Opening Legend */}
      <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 6, lineHeight: 1.5 }}>
        <div>动线拓扑：入户门 → 走廊 → 客厅 → 主卧 / 次卧 / 厨房</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 3 }}>
          <span><span className="dot" style={{ background: '#ef4444', width: 8, height: 8 }} /> 锁闭</span>
          <span><span className="dot" style={{ background: '#64748b', width: 8, height: 8 }} /> 关闭</span>
          <span><span className="dot" style={{ background: '#fbbf24', width: 8, height: 8 }} /> 虚掩</span>
          <span><span className="dot" style={{ background: '#22c55e', width: 8, height: 8 }} /> 开启</span>
          <span><span className="dot" style={{ background: '#38bdf8', width: 8, height: 8 }} /> 已破拆</span>
        </div>
      </div>
    </div>
  );
};
