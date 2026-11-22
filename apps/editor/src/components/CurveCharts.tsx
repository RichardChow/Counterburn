import React, { useState } from 'react';
import {
  FED_CRITICAL,
  FED_FATAL,
  FED_INCAPACITATED,
  FLASHOVER_TEMP_C,
  SMOKE_DANGER_HEIGHT_M,
  type LevelConfig,
  type SimulationRunSummary,
} from '@counterburn/sim-core';

interface CurveChartsProps {
  level: LevelConfig;
  run: SimulationRunSummary;
  selectedRoomId: string;
}

function buildPolyline(
  points: Array<{ t: number; v: number }>,
  toX: (t: number) => number,
  toY: (v: number) => number
): string {
  return points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.t).toFixed(1)} ${toY(p.v).toFixed(1)}`)
    .join(' ');
}

export const CurveCharts: React.FC<CurveChartsProps> = ({ level, run, selectedRoomId }) => {
  const [scope, setScope] = useState<'global' | 'room'>('global');
  const [hoverTimeS, setHoverTimeS] = useState<number | null>(null);

  const frames = run.frames;
  const maxTime = Math.max(60, frames[frames.length - 1]?.timeS ?? 600);
  const w = 520;
  const h = 158;
  const padL = 40;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (t: number) => padL + (t / maxTime) * plotW;

  const hoverFrame =
    hoverTimeS !== null && frames.length > 0
      ? frames.reduce((best, f) =>
          Math.abs(f.timeS - hoverTimeS) < Math.abs(best.timeS - hoverTimeS) ? f : best
        )
      : null;

  const onSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * w;
    const clamped = Math.max(padL, Math.min(w - padR, relX));
    const t = ((clamped - padL) / plotW) * maxTime;
    setHoverTimeS(Math.round(t));
  };

  const roomCfg = level.rooms.find((r) => r.id === selectedRoomId);

  // Extract time series for selected scope
  const hrrSeries = frames.map((f) => ({
    t: f.timeS,
    v: scope === 'room' ? (f.rooms[selectedRoomId]?.hrrKw ?? 0) : f.totalHrrKw,
  }));
  const tempSeries = frames.map((f) => ({
    t: f.timeS,
    v: scope === 'room' ? (f.rooms[selectedRoomId]?.smokeTempC ?? 22) : f.maxSmokeTempC,
  }));
  const heightSeries = frames.map((f) => ({
    t: f.timeS,
    v: scope === 'room' ? (f.rooms[selectedRoomId]?.smokeHeightM ?? level.building.ceilingHeightM) : f.minSmokeHeightM,
  }));
  const burnedPctSeries = frames.map((f) => ({
    t: f.timeS,
    v: (f.totalBurnedAreaM2 / Math.max(1, level.building.totalAreaM2)) * 100,
  }));
  const waterSeries = frames.map((f) => ({
    t: f.timeS,
    v: scope === 'room' ? (f.rooms[selectedRoomId]?.standingWaterL ?? 0) : f.totalWaterRunoffL,
  }));

  const maxHrrScale = Math.max(4000, ...hrrSeries.map((p) => p.v * 1.1));
  const maxTempScale = Math.max(750, ...tempSeries.map((p) => p.v * 1.08));
  const ceilingH = level.building.ceilingHeightM;
  const maxWaterScale = Math.max(level.benchmarks.waterRunoffLimitL * 1.6, ...waterSeries.map((p) => p.v * 1.15), 150);

  const toYHrr = (v: number) => padT + plotH - (Math.min(maxHrrScale, v) / maxHrrScale) * plotH;
  const toYTemp = (v: number) => padT + plotH - (Math.min(maxTempScale, v) / maxTempScale) * plotH;
  const toYHeight = (v: number) => padT + plotH - (Math.min(ceilingH, Math.max(0, v)) / ceilingH) * plotH;
  const toYPct = (v: number) => padT + plotH - (Math.min(55, Math.max(0, v)) / 55) * plotH;
  const toYFed = (v: number) => padT + plotH - (Math.min(1.05, Math.max(0, v)) / 1.05) * plotH;
  const toYWater = (v: number) => padT + plotH - (Math.min(maxWaterScale, Math.max(0, v)) / maxWaterScale) * plotH;

  const victimColors = ['#fbbf24', '#38bdf8', '#a78bfa', '#34d399'];

  const renderEventMarkers = () => (
    <>
      {run.flashoverTimeS !== null && (
        <g>
          <line
            x1={toX(run.flashoverTimeS)}
            x2={toX(run.flashoverTimeS)}
            y1={padT}
            y2={padT + plotH}
            stroke="#ef4444"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />
          <text x={Math.min(w - 75, toX(run.flashoverTimeS) + 3)} y={padT + 10} fill="#fca5a5" fontSize="9">
            闪燃 {run.flashoverTimeS}s
          </text>
        </g>
      )}
      {run.warn30TimeS !== null && (
        <g>
          <line
            x1={toX(run.warn30TimeS)}
            x2={toX(run.warn30TimeS)}
            y1={padT}
            y2={padT + plotH}
            stroke="#f59e0b"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        </g>
      )}
      {run.fail40TimeS !== null && (
        <g>
          <line
            x1={toX(run.fail40TimeS)}
            x2={toX(run.fail40TimeS)}
            y1={padT}
            y2={padT + plotH}
            stroke="#dc2626"
            strokeWidth="1.5"
          />
        </g>
      )}
      {hoverFrame && (
        <line
          x1={toX(hoverFrame.timeS)}
          x2={toX(hoverFrame.timeS)}
          y1={padT}
          y2={padT + plotH}
          stroke="rgba(226, 232, 240, 0.55)"
          strokeWidth="1"
        />
      )}
    </>
  );

  const renderTimeAxis = () => {
    const step = maxTime <= 180 ? 30 : maxTime <= 360 ? 60 : 120;
    const ticks: number[] = [];
    for (let t = 0; t <= maxTime; t += step) ticks.push(t);
    return (
      <g>
        <line x1={padL} x2={w - padR} y1={padT + plotH} y2={padT + plotH} stroke="#334155" />
        <line x1={padL} x2={padL} y1={padT} y2={padT + plotH} stroke="#334155" />
        {ticks.map((t) => (
          <text key={t} x={toX(t) - 10} y={h - 6} fill="#64748b" fontSize="9">
            {t}s
          </text>
        ))}
      </g>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div className="btn-row">
          <button className={scope === 'global' ? 'tab-active' : ''} onClick={() => setScope('global')}>
            全局建筑曲线
          </button>
          <button className={scope === 'room' ? 'tab-active' : ''} onClick={() => setScope('room')}>
            单房聚焦：{roomCfg?.name ?? selectedRoomId}
          </button>
        </div>
        <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#cbd5e1' }}>
          {hoverFrame ? (
            <>
              指针 <strong>T+{hoverFrame.timeS}s</strong> · HRR{' '}
              {scope === 'room' ? hoverFrame.rooms[selectedRoomId]?.hrrKw : hoverFrame.totalHrrKw} kW · 烟温{' '}
              {scope === 'room' ? hoverFrame.rooms[selectedRoomId]?.smokeTempC : hoverFrame.maxSmokeTempC}℃ · 烟高{' '}
              {scope === 'room' ? hoverFrame.rooms[selectedRoomId]?.smokeHeightM : hoverFrame.minSmokeHeightM}m · 积水{' '}
              {hoverFrame.totalWaterRunoffL}L · 过火 {((hoverFrame.totalBurnedAreaM2 / level.building.totalAreaM2) * 100).toFixed(1)}%
            </>
          ) : (
            <span style={{ color: '#64748b' }}>在任意图表上滑动鼠标可联动读数</span>
          )}
        </div>
      </div>

      <div className="charts-grid">
        {/* Chart 1: HRR & Upper Smoke Temp */}
        <div className="chart-card">
          <div className="chart-title-row">
            <span>① 热释放速率 HRR (kW) & 上层烟温 (℃)</span>
            <span className="legend-inline">
              <span><span className="dot" style={{ background: '#f59e0b' }} />HRR</span>
              <span><span className="dot" style={{ background: '#ef4444' }} />烟温</span>
            </span>
          </div>
          <svg
            viewBox={`0 0 ${w} ${h}`}
            style={{ width: '100%', height: 158 }}
            onMouseMove={onSvgMouseMove}
            onMouseLeave={() => setHoverTimeS(null)}
          >
            {renderTimeAxis()}
            {/* 600°C Flashover horizontal line */}
            <line
              x1={padL}
              x2={w - padR}
              y1={toYTemp(FLASHOVER_TEMP_C)}
              y2={toYTemp(FLASHOVER_TEMP_C)}
              stroke="rgba(239, 68, 68, 0.55)"
              strokeDasharray="4 3"
            />
            <text x={padL + 4} y={toYTemp(FLASHOVER_TEMP_C) - 3} fill="#fca5a5" fontSize="9">
              600℃ 闪燃红线
            </text>
            <text x={4} y={padT + 8} fill="#ef4444" fontSize="9">{Math.round(maxTempScale)}℃</text>
            <text x={4} y={padT + plotH - 2} fill="#64748b" fontSize="9">0</text>
            <path d={buildPolyline(hrrSeries, toX, toYHrr)} fill="none" stroke="#f59e0b" strokeWidth="2" />
            <path d={buildPolyline(tempSeries, toX, toYTemp)} fill="none" stroke="#ef4444" strokeWidth="1.8" />
            {renderEventMarkers()}
          </svg>
        </div>

        {/* Chart 2: Smoke Height & Burned Area Ratio */}
        <div className="chart-card">
          <div className="chart-title-row">
            <span>② 烟层界面高度 (m) & 过火占比 (%)</span>
            <span className="legend-inline">
              <span><span className="dot" style={{ background: '#38bdf8' }} />烟层高度</span>
              <span><span className="dot" style={{ background: '#fb7185' }} />过火占比</span>
            </span>
          </div>
          <svg
            viewBox={`0 0 ${w} ${h}`}
            style={{ width: '100%', height: 158 }}
            onMouseMove={onSvgMouseMove}
            onMouseLeave={() => setHoverTimeS(null)}
          >
            {renderTimeAxis()}
            {/* 1.5m standing danger height */}
            <line
              x1={padL}
              x2={w - padR}
              y1={toYHeight(SMOKE_DANGER_HEIGHT_M)}
              y2={toYHeight(SMOKE_DANGER_HEIGHT_M)}
              stroke="rgba(56, 189, 248, 0.5)"
              strokeDasharray="4 3"
            />
            <text x={padL + 4} y={toYHeight(SMOKE_DANGER_HEIGHT_M) - 3} fill="#7dd3fc" fontSize="9">
              1.5m 站立失能线
            </text>
            {/* 30% & 40% out-of-control lines */}
            <line
              x1={padL}
              x2={w - padR}
              y1={toYPct(level.benchmarks.outOfControlWarnRatio * 100)}
              y2={toYPct(level.benchmarks.outOfControlWarnRatio * 100)}
              stroke="rgba(245, 158, 11, 0.55)"
              strokeDasharray="3 3"
            />
            <text x={w - 110} y={toYPct(level.benchmarks.outOfControlWarnRatio * 100) - 3} fill="#fde68a" fontSize="9">
              30% 预警线
            </text>
            <line
              x1={padL}
              x2={w - padR}
              y1={toYPct(level.benchmarks.outOfControlRatio * 100)}
              y2={toYPct(level.benchmarks.outOfControlRatio * 100)}
              stroke="rgba(239, 68, 68, 0.7)"
              strokeDasharray="4 2"
            />
            <text x={w - 110} y={toYPct(level.benchmarks.outOfControlRatio * 100) - 3} fill="#fca5a5" fontSize="9">
              40% 失控失败线
            </text>
            <text x={4} y={padT + 8} fill="#38bdf8" fontSize="9">{ceilingH}m</text>
            <text x={4} y={padT + plotH - 2} fill="#64748b" fontSize="9">0m</text>
            <path d={buildPolyline(heightSeries, toX, toYHeight)} fill="none" stroke="#38bdf8" strokeWidth="2" />
            <path d={buildPolyline(burnedPctSeries, toX, toYPct)} fill="none" stroke="#fb7185" strokeWidth="1.8" />
            {renderEventMarkers()}
          </svg>
        </div>

        {/* Chart 3: Victim FED Curves */}
        <div className="chart-card">
          <div className="chart-title-row">
            <span>③ 被困者 FED 有效剂量曲线（0.3失能 / 0.7濒危 / 1.0死亡）</span>
            <span className="legend-inline">
              {level.victims.map((v, i) => (
                <span key={v.id}>
                  <span className="dot" style={{ background: victimColors[i % victimColors.length] }} />
                  {v.name}
                </span>
              ))}
            </span>
          </div>
          <svg
            viewBox={`0 0 ${w} ${h}`}
            style={{ width: '100%', height: 158 }}
            onMouseMove={onSvgMouseMove}
            onMouseLeave={() => setHoverTimeS(null)}
          >
            {renderTimeAxis()}
            <line x1={padL} x2={w - padR} y1={toYFed(FED_INCAPACITATED)} y2={toYFed(FED_INCAPACITATED)} stroke="rgba(251,191,36,0.4)" strokeDasharray="3 3" />
            <line x1={padL} x2={w - padR} y1={toYFed(FED_CRITICAL)} y2={toYFed(FED_CRITICAL)} stroke="rgba(249,115,22,0.55)" strokeDasharray="4 3" />
            <line x1={padL} x2={w - padR} y1={toYFed(FED_FATAL)} y2={toYFed(FED_FATAL)} stroke="rgba(239,68,68,0.75)" strokeDasharray="4 2" />
            <text x={4} y={toYFed(FED_FATAL) + 3} fill="#fca5a5" fontSize="9">1.0</text>
            <text x={4} y={toYFed(FED_CRITICAL) + 3} fill="#fdba74" fontSize="9">0.7</text>
            <text x={4} y={toYFed(FED_INCAPACITATED) + 3} fill="#fde68a" fontSize="9">0.3</text>
            {level.victims.map((v, idx) => {
              const series = frames.map((f) => ({
                t: f.timeS,
                v: f.victims[v.id]?.fed ?? v.initialFed,
              }));
              return (
                <path
                  key={v.id}
                  d={buildPolyline(series, toX, toYFed)}
                  fill="none"
                  stroke={victimColors[idx % victimColors.length]}
                  strokeWidth="2"
                />
              );
            })}
            {renderEventMarkers()}
          </svg>
        </div>

        {/* Chart 4: Water Runoff Volume */}
        <div className="chart-card">
          <div className="chart-title-row">
            <span>④ 积水体积曲线 (L) 与 S 级水渍红线</span>
            <span className="legend-inline">
              <span><span className="dot" style={{ background: '#22d3ee' }} />积水体积 (L)</span>
              <span><span className="dot" style={{ background: '#f59e0b' }} />S 基准 {level.benchmarks.waterRunoffLimitL}L</span>
            </span>
          </div>
          <svg
            viewBox={`0 0 ${w} ${h}`}
            style={{ width: '100%', height: 158 }}
            onMouseMove={onSvgMouseMove}
            onMouseLeave={() => setHoverTimeS(null)}
          >
            {renderTimeAxis()}
            <line
              x1={padL}
              x2={w - padR}
              y1={toYWater(level.benchmarks.waterRunoffLimitL)}
              y2={toYWater(level.benchmarks.waterRunoffLimitL)}
              stroke="rgba(245, 158, 11, 0.7)"
              strokeDasharray="4 3"
            />
            <text x={padL + 4} y={toYWater(level.benchmarks.waterRunoffLimitL) - 3} fill="#fde68a" fontSize="9">
              S 级积水红线 ({level.benchmarks.waterRunoffLimitL} L)
            </text>
            <text x={4} y={padT + 8} fill="#22d3ee" fontSize="9">{Math.round(maxWaterScale)}L</text>
            <text x={4} y={padT + plotH - 2} fill="#64748b" fontSize="9">0L</text>
            <path d={buildPolyline(waterSeries, toX, toYWater)} fill="none" stroke="#22d3ee" strokeWidth="2" />
            {renderEventMarkers()}
          </svg>
        </div>
      </div>
    </div>
  );
};
