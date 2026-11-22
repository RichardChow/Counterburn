import React from 'react';
import type { LevelConfig, OpeningConfig, RoomConfig, SimulationRunSummary } from '@counterburn/sim-core';

interface FloorPlanEditorPreviewProps {
  level: LevelConfig;
  selectedRoomId: string;
  onSelectRoom: (roomId: string) => void;
  run: SimulationRunSummary;
}

function getOpeningLine(
  op: OpeningConfig,
  roomsById: Record<string, RoomConfig>,
  buildingW: number,
  buildingD: number
): { x1: number; y1: number; x2: number; y2: number } | null {
  const rA = roomsById[op.fromRoomId];
  const rB = roomsById[op.toRoomId];
  const halfLen = 0.45;

  if (op.fromRoomId === 'exterior' && rB) {
    // Place on exterior boundary based on room geometry
    if (op.id === 'front_security_door') {
      const cy = rB.y + rB.depthM * 0.55;
      return { x1: rB.x, y1: cy - halfLen, x2: rB.x, y2: cy + halfLen };
    }
    if (op.id === 'living_south_window') {
      const cx = rB.x + rB.widthM * 0.5;
      const by = rB.y + rB.depthM;
      return { x1: cx - 0.75, y1: by, x2: cx + 0.75, y2: by };
    }
    if (op.id === 'master_east_window') {
      const cx = rB.x + rB.widthM * 0.45;
      return { x1: cx - 0.65, y1: rB.y, x2: cx + 0.65, y2: rB.y };
    }
    if (op.id === 'kitchen_back_door') {
      const cy = rB.y + rB.depthM * 0.45;
      return { x1: rB.x + rB.widthM, y1: cy - halfLen, x2: rB.x + rB.widthM, y2: cy + halfLen };
    }
    // Generic fallback
    if (rB.y === 0) return { x1: rB.x + rB.widthM * 0.35, y1: 0, x2: rB.x + rB.widthM * 0.65, y2: 0 };
    if (rB.y + rB.depthM >= buildingD - 0.05) {
      return { x1: rB.x + rB.widthM * 0.35, y1: buildingD, x2: rB.x + rB.widthM * 0.65, y2: buildingD };
    }
    if (rB.x === 0) return { x1: 0, y1: rB.y + rB.depthM * 0.35, x2: 0, y2: rB.y + rB.depthM * 0.65 };
    return { x1: buildingW, y1: rB.y + rB.depthM * 0.35, x2: buildingW, y2: rB.y + rB.depthM * 0.65 };
  }

  if (rA && rB) {
    // Check shared vertical edge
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
        return { x1: sharedX, y1: midY - halfLen, x2: sharedX, y2: midY + halfLen };
      }
    }
    // Check shared horizontal edge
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
        return { x1: midX - halfLen, y1: sharedY, x2: midX + halfLen, y2: sharedY };
      }
    }
  }
  return null;
}

const OPENING_COLOR: Record<OpeningConfig['initialState'], string> = {
  locked: '#ef4444',
  closed: '#94a3b8',
  ajar: '#fbbf24',
  open: '#22c55e',
  breached: '#38bdf8',
};

export const FloorPlanEditorPreview: React.FC<FloorPlanEditorPreviewProps> = ({
  level,
  selectedRoomId,
  onSelectRoom,
  run,
}) => {
  const isMultiStory = Boolean(level.building.hasUpperFloor) || (level.building.floors ?? 1) > 1;
  if (isMultiStory) {
    const floorCount = Math.max(2, level.building.floors ?? 6);
    const totalSectionW = Math.max(...level.rooms.map((r) => r.sectionX + r.sectionWidth));
    const padX = 28;
    const padTop = 24;
    const padBot = 20;
    const floorH = 42;
    const scaleX = 32;
    const svgW = totalSectionW * scaleX + padX * 2;
    const svgH = floorCount * floorH + padTop + padBot;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          style={{
            width: '100%',
            maxHeight: 280,
            background: '#090e15',
            border: '1px solid #243447',
            borderRadius: 6,
          }}
        >
          <text x={padX} y={15} fill="#64748b" fontSize="10">
            多层立面视图 · {floorCount}F · 总面积 {level.building.totalAreaM2}m² · 结构坍塌：{level.building.collapseEnabled ? '启用' : '关闭'}
          </text>
          {Array.from({ length: floorCount }).map((_, idx) => {
            const fy = padTop + (floorCount - 1 - idx) * floorH;
            return (
              <text key={idx} x={6} y={fy + floorH * 0.62} fill="#64748b" fontSize="10" fontFamily="monospace">
                {idx + 1}F
              </text>
            );
          })}
          {level.rooms.map((r) => {
            const fIdx = r.floorIndex ?? 0;
            const rx = padX + r.sectionX * scaleX;
            const ry = padTop + (floorCount - 1 - fIdx) * floorH;
            const rw = r.sectionWidth * scaleX;
            const rh = floorH - 2;
            const selected = r.id === selectedRoomId;
            const simRoom = run.finalRooms[r.id];
            const hotAlpha = simRoom ? Math.min(0.45, Math.max(0, (simRoom.smokeTempC - 60) / 650)) : 0;
            return (
              <g key={r.id} onClick={() => onSelectRoom(r.id)} style={{ cursor: 'pointer' }}>
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={selected ? '#17283b' : r.isStairwell ? '#121d2b' : '#111a26'}
                  stroke={selected ? '#38bdf8' : simRoom?.collapseWarningActive ? '#ef4444' : '#334155'}
                  strokeWidth={selected ? 2.4 : 1.1}
                />
                {hotAlpha > 0.02 && (
                  <rect x={rx + 1} y={ry + 1} width={rw - 2} height={rh - 2} fill={`rgba(239, 68, 68, ${hotAlpha})`} />
                )}
                <text x={rx + 5} y={ry + 14} fill={selected ? '#7dd3fc' : '#f1f5f9'} fontSize="10" fontWeight="700">
                  {r.name}
                  {r.fireSource ? ' 🔥' : ''}
                </text>
                {simRoom && (
                  <text x={rx + 5} y={ry + 28} fill="#cbd5e1" fontSize="9" fontFamily="monospace">
                    {Math.round(simRoom.smokeTempC)}℃ / 烟{simRoom.smokeHeightM.toFixed(1)}m{simRoom.collapseWarningActive ? ' ⚠结构' : ''}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  const pad = 28;
  const scale = 42;
  const svgW = level.building.widthM * scale + pad * 2;
  const svgH = level.building.depthM * scale + pad * 2;
  const roomsById = Object.fromEntries(level.rooms.map((r) => [r.id, r]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        style={{
          width: '100%',
          maxHeight: 280,
          background: '#090e15',
          border: '1px solid #243447',
          borderRadius: 6,
        }}
      >
        <text x={pad} y={16} fill="#64748b" fontSize="10">
          北 (N) · 建筑尺寸 {level.building.widthM}m × {level.building.depthM}m = {level.building.totalAreaM2}m²
        </text>
        {level.rooms.map((r) => {
          const rx = pad + r.x * scale;
          const ry = pad + r.y * scale;
          const rw = r.widthM * scale;
          const rh = r.depthM * scale;
          const selected = r.id === selectedRoomId;
          const simRoom = run.finalRooms[r.id];
          const hotAlpha = simRoom ? Math.min(0.42, Math.max(0, (simRoom.smokeTempC - 60) / 700)) : 0;

          return (
            <g key={r.id} onClick={() => onSelectRoom(r.id)} style={{ cursor: 'pointer' }}>
              <rect
                x={rx}
                y={ry}
                width={rw}
                height={rh}
                fill={selected ? '#17283b' : '#111a26'}
                stroke={selected ? '#38bdf8' : '#334155'}
                strokeWidth={selected ? 2.5 : 1.2}
              />
              {hotAlpha > 0.02 && (
                <rect x={rx + 1} y={ry + 1} width={rw - 2} height={rh - 2} fill={`rgba(239, 68, 68, ${hotAlpha})`} />
              )}
              <text x={rx + 6} y={ry + 15} fill={selected ? '#7dd3fc' : '#f1f5f9'} fontSize="11" fontWeight="700">
                {r.name}
              </text>
              <text x={rx + 6} y={ry + 28} fill="#94a3b8" fontSize="9.5">
                {r.areaM2}m² · {r.initialFuelKg}kg
              </text>
              {r.fireSource && (
                <text x={rx + 6} y={ry + 42} fill="#fb923c" fontSize="10" fontWeight="700">
                  🔥 起火点 (α={r.fireSource.alphaKwPerS2})
                </text>
              )}
              {level.dispatch.falseReportRoomId === r.id && (
                <text x={rx + 6} y={ry + 42} fill="#fde68a" fontSize="9.5">
                  ? 误报目标
                </text>
              )}
              {simRoom && (
                <text x={rx + 6} y={ry + rh - 7} fill="#cbd5e1" fontSize="9" fontFamily="monospace">
                  终态 {Math.round(simRoom.smokeTempC)}℃ / 积水{simRoom.standingWaterL.toFixed(0)}L
                </text>
              )}
            </g>
          );
        })}

        {/* Openings */}
        {level.openings.map((op) => {
          const line = getOpeningLine(op, roomsById, level.building.widthM, level.building.depthM);
          if (!line) return null;
          return (
            <g key={op.id}>
              <line
                x1={pad + line.x1 * scale}
                y1={pad + line.y1 * scale}
                x2={pad + line.x2 * scale}
                y2={pad + line.y2 * scale}
                stroke={OPENING_COLOR[op.initialState]}
                strokeWidth={op.type === 'window' ? 4 : 5}
                strokeLinecap="round"
              >
                <title>{`${op.name} (${op.initialState}, ${op.areaM2}m², 破拆${op.breachDurationS}s)`}</title>
              </line>
            </g>
          );
        })}

        {/* Victims */}
        {level.victims.map((v, idx) => {
          const r = roomsById[v.roomId];
          if (!r) return null;
          const cx = pad + (r.x + r.widthM - 0.7) * scale;
          const cy = pad + (r.y + 0.75 + idx * 0.35) * scale;
          return (
            <g key={v.id}>
              <circle cx={cx} cy={cy} r={6} fill={v.hidden ? '#a78bfa' : '#fbbf24'} stroke="#0b0f14" strokeWidth="1.5" />
              <text x={cx - 26} y={cy + 16} fill="#fde68a" fontSize="9" fontWeight="700">
                {v.name.slice(0, 3)}{v.hidden ? '(隐)' : ''}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="legend-inline">
        <span><span className="dot" style={{ background: '#ef4444' }} />锁闭门(locked)</span>
        <span><span className="dot" style={{ background: '#94a3b8' }} />关闭(closed)</span>
        <span><span className="dot" style={{ background: '#fbbf24' }} />虚掩(ajar)</span>
        <span><span className="dot" style={{ background: '#22c55e' }} />开启(open)</span>
        <span><span className="dot" style={{ background: '#a78bfa' }} />隐藏被困者</span>
      </div>
    </div>
  );
};
