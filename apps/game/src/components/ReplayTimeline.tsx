import React, { useState } from 'react';
import type {
  CampaignSettlementSummary,
  DecisionLogEntry,
  LevelConfig,
  ReplayKeyframe,
  ScoreReport,
} from '@counterburn/sim-core';

export interface RouteScoreSnapshot {
  branchFromS: number;
  finishedAtS: number;
  report: ScoreReport;
}

interface ReplayTimelineProps {
  level: LevelConfig;
  frames: ReplayKeyframe[];
  decisions: DecisionLogEntry[];
  checkpoints: number[];
  scoreReport: ScoreReport;
  previousRoute: RouteScoreSnapshot | null;
  settlementSummary: CampaignSettlementSummary | null;
  showScoreOverlay: boolean;
  onBranchFrom: (timeS: number) => void;
  onOpenStation: () => void;
  onCloseScore: () => void;
  onRestart: () => void;
}

function fmtDelta(curr: number, prev: number, invertBetter = false): { text: string; color: string } {
  const diff = Number((curr - prev).toFixed(1));
  if (Math.abs(diff) < 0.05) return { text: '±0', color: '#94a3b8' };
  const improved = invertBetter ? diff < 0 : diff > 0;
  return {
    text: `${diff > 0 ? '+' : ''}${diff}`,
    color: improved ? '#86efac' : '#fca5a5',
  };
}

export const ReplayTimeline: React.FC<ReplayTimelineProps> = ({
  level,
  frames,
  decisions,
  checkpoints,
  scoreReport,
  previousRoute,
  settlementSummary,
  showScoreOverlay,
  onBranchFrom,
  onOpenStation,
  onCloseScore,
  onRestart,
}) => {
  const [inspectedTimeS, setInspectedTimeS] = useState<number | null>(null);

  const maxTime = Math.max(60, frames[frames.length - 1]?.timeS ?? 60);
  const w = 900;
  const h = 110;

  const toX = (t: number) => 24 + (t / maxTime) * (w - 48);
  const tempToY = (tempC: number) => h - 14 - (Math.min(750, tempC) / 750) * (h - 24);
  const hrrToY = (hrrKw: number) => h - 14 - (Math.min(4200, hrrKw) / 4200) * (h - 24);

  const tempPath = frames
    .map((f, i) => `${i === 0 ? 'M' : 'L'} ${toX(f.timeS).toFixed(1)} ${tempToY(f.maxSmokeTempC).toFixed(1)}`)
    .join(' ');
  const hrrPath = frames
    .map((f, i) => `${i === 0 ? 'M' : 'L'} ${toX(f.timeS).toFixed(1)} ${hrrToY(f.totalHrrKw).toFixed(1)}`)
    .join(' ');

  const inspectedFrame: ReplayKeyframe | null =
    inspectedTimeS !== null && frames.length > 0
      ? frames.reduce((best, f) =>
          Math.abs(f.timeS - inspectedTimeS) < Math.abs(best.timeS - inspectedTimeS) ? f : best
        )
      : null;

  const nearbyDecisions =
    inspectedFrame !== null
      ? decisions.filter((d) => Math.abs(d.timeS - inspectedFrame.timeS) <= 4)
      : [];

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * w;
    const clamped = Math.max(24, Math.min(w - 24, relX));
    const t = Math.round(((clamped - 24) / (w - 48)) * maxTime);
    setInspectedTimeS(t);
  };

  const renderRouteComparison = () => {
    if (!previousRoute) return null;
    const oldR = previousRoute.report;
    const newR = scoreReport;

    const rows: Array<{
      label: string;
      oldVal: string;
      newVal: string;
      delta: { text: string; color: string };
    }> = [
      {
        label: '搜救速度 (35%)',
        oldVal: `${oldR.rescueScore}`,
        newVal: `${newR.rescueScore}`,
        delta: fmtDelta(newR.rescueScore, oldR.rescueScore),
      },
      {
        label: '灭火速度 (25%)',
        oldVal: `${oldR.extinguishScore}`,
        newVal: `${newR.extinguishScore}`,
        delta: fmtDelta(newR.extinguishScore, oldR.extinguishScore),
      },
      {
        label: '水渍控制 (20%)',
        oldVal: `${oldR.waterDamageScore}`,
        newVal: `${newR.waterDamageScore}`,
        delta: fmtDelta(newR.waterDamageScore, oldR.waterDamageScore),
      },
      {
        label: '火灾损失 (20%)',
        oldVal: `${oldR.fireDamageScore}`,
        newVal: `${newR.fireDamageScore}`,
        delta: fmtDelta(newR.fireDamageScore, oldR.fireDamageScore),
      },
      {
        label: '综合加权总分',
        oldVal: `${oldR.totalScore} (${oldR.rank})`,
        newVal: `${newR.totalScore} (${newR.rank})`,
        delta: fmtDelta(newR.totalScore, oldR.totalScore),
      },
      {
        label: '总积水体积 (越低越优)',
        oldVal: `${oldR.metrics.totalWaterRunoffL} L`,
        newVal: `${newR.metrics.totalWaterRunoffL} L`,
        delta: fmtDelta(newR.metrics.totalWaterRunoffL, oldR.metrics.totalWaterRunoffL, true),
      },
      {
        label: '过火面积 (越低越优)',
        oldVal: `${oldR.metrics.totalBurnedAreaM2} m²`,
        newVal: `${newR.metrics.totalBurnedAreaM2} m²`,
        delta: fmtDelta(newR.metrics.totalBurnedAreaM2, oldR.metrics.totalBurnedAreaM2, true),
      },
    ];

    return (
      <div className="compare-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontWeight: 700, color: '#7dd3fc', fontSize: 12 }}>
            「如果当时」分叉路线对比（分叉点 T+{previousRoute.branchFromS}s）
          </span>
          <span style={{ fontSize: 11, color: '#94a3b8' }}>
            原路线结束于 T+{previousRoute.finishedAtS}s vs 当前分叉路线
          </span>
        </div>
        <table className="compare-table">
          <thead>
            <tr>
              <th>评分维度 / 指标</th>
              <th>原路线</th>
              <th>分叉新路线</th>
              <th>变化 Δ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td>{r.label}</td>
                <td style={{ fontFamily: 'var(--font-mono)' }}>{r.oldVal}</td>
                <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{r.newVal}</td>
                <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: r.delta.color }}>
                  {r.delta.text}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">
            双时间轴复盘（点击曲线或任意决策圆点预览当时全房快照 · 支持「如果当时」分叉）
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {checkpoints.slice(-7).map((cp) => (
              <button
                key={cp}
                style={{ padding: '2px 7px', fontSize: 11 }}
                onClick={() => {
                  setInspectedTimeS(null);
                  onBranchFrom(cp);
                }}
                title="回溯至该时刻重新指挥（如果当时推演）"
              >
                ↺ 回溯 T+{cp}s
              </button>
            ))}
          </div>
        </div>

        <svg
          viewBox={`0 0 ${w} ${h + 28}`}
          style={{ width: '100%', height: 140, background: '#090d13', borderRadius: 6, cursor: 'crosshair' }}
          onClick={handleSvgClick}
        >
          {/* 600°C flashover reference line */}
          <line
            x1={24}
            x2={w - 24}
            y1={tempToY(600)}
            y2={tempToY(600)}
            stroke="rgba(239, 68, 68, 0.45)"
            strokeDasharray="5 4"
          />
          <text x={28} y={tempToY(600) - 3} fill="#fca5a5" fontSize="9">
            600℃ 闪燃红线
          </text>

          {/* HRR & Smoke Temp curves */}
          {hrrPath && <path d={hrrPath} fill="none" stroke="#f59e0b" strokeWidth="2" />}
          {tempPath && <path d={tempPath} fill="none" stroke="#ef4444" strokeWidth="1.8" />}

          {/* Selected inspection cursor */}
          {inspectedFrame && (
            <g>
              <line
                x1={toX(inspectedFrame.timeS)}
                x2={toX(inspectedFrame.timeS)}
                y1={8}
                y2={h + 18}
                stroke="#38bdf8"
                strokeWidth="1.5"
                strokeDasharray="3 2"
              />
              <text
                x={Math.min(w - 70, toX(inspectedFrame.timeS) + 4)}
                y={18}
                fill="#7dd3fc"
                fontSize="10"
                fontWeight="700"
              >
                快照 T+{inspectedFrame.timeS}s
              </text>
            </g>
          )}

          {/* Decision markers track */}
          <line x1={24} x2={w - 24} y1={h + 12} y2={h + 12} stroke="#243345" strokeWidth="2" />
          {decisions.map((d, idx) => {
            const x = toX(d.timeS);
            const col =
              d.kind === 'takeover'
                ? '#f59e0b'
                : d.kind === 'abort'
                  ? '#ef4444'
                  : d.kind === 'command'
                    ? '#38bdf8'
                    : '#94a3b8';
            const isActive =
              inspectedFrame !== null && Math.abs(d.timeS - inspectedFrame.timeS) <= 1;
            return (
              <g
                key={`${d.timeS}_${idx}`}
                style={{ cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setInspectedTimeS(Math.round(d.timeS));
                }}
              >
                <circle
                  cx={x}
                  cy={h + 12}
                  r={isActive ? 6 : 4.5}
                  fill={col}
                  stroke={isActive ? '#fff' : 'none'}
                  strokeWidth={1.5}
                >
                  <title>{`T+${Math.round(d.timeS)}s ${d.label}: ${d.detail}`}</title>
                </circle>
              </g>
            );
          })}
        </svg>

        {/* Full-Room Snapshot Preview for clicked timeline node */}
        {inspectedFrame && (
          <div className="snapshot-drawer">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontWeight: 700, color: '#7dd3fc', fontSize: 12 }}>
                时间轴全房快照预览 · T+{inspectedFrame.timeS}s（总 HRR {inspectedFrame.totalHrrKw} kW · 过火 {inspectedFrame.totalBurnedAreaM2} m² · 积水 {inspectedFrame.totalWaterRunoffL} L）
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="amber-btn"
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => {
                    const target = inspectedFrame.timeS;
                    setInspectedTimeS(null);
                    onBranchFrom(target);
                  }}
                >
                  ↺ 从 T+{inspectedFrame.timeS}s 发起「如果当时」分叉
                </button>
                <button style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setInspectedTimeS(null)}>
                  收起快照
                </button>
              </div>
            </div>

            {nearbyDecisions.length > 0 && (
              <div style={{ fontSize: 11, color: '#fde68a', marginTop: 4 }}>
                该时刻决策/事件：{nearbyDecisions.map((d) => `[T+${Math.round(d.timeS)}s ${d.label}] ${d.detail}`).join(' ； ')}
              </div>
            )}

            <div className="snapshot-room-grid">
              {level.rooms.map((rCfg) => {
                const snap = inspectedFrame.rooms?.[rCfg.id];
                if (!snap) return null;
                return (
                  <div
                    key={rCfg.id}
                    className={`snapshot-room-card ${snap.flashover ? 'flashover' : snap.hasFire ? 'burning' : ''}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 11 }}>
                      <span>{rCfg.name}</span>
                      <span style={{ color: snap.flashover ? '#fca5a5' : snap.hasFire ? '#fb923c' : '#94a3b8' }}>
                        {snap.flashover ? '闪燃' : snap.hasFire ? `${snap.hrrKw}kW` : '无明火'}
                      </span>
                    </div>
                    <div style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: '#cbd5e1' }}>
                      烟温 {snap.smokeTempC}℃ · 烟高 {snap.smokeHeightM}m
                    </div>
                    <div style={{ fontSize: 10, fontFamily: 'var(--font-mono)', color: '#7dd3fc' }}>
                      积水 {snap.standingWaterL}L · 过火 {snap.burnedAreaM2}m²
                    </div>
                  </div>
                );
              })}
            </div>

            {inspectedFrame.victims && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 11, color: '#cbd5e1', marginTop: 4 }}>
                {Object.values(inspectedFrame.victims).map((v) => (
                  <span key={v.victimId} style={{ fontFamily: 'var(--font-mono)' }}>
                    被困者 {v.name}：FED {(v.fed * 100).toFixed(0)}% ({v.status})
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Inline What-If Route Comparison when branched */}
        {previousRoute && !showScoreOverlay && renderRouteComparison()}

        <div className="legend-row">
          <span className="legend-item">
            <span className="dot" style={{ background: '#f59e0b' }} /> 总热释放速率 HRR (kW)
          </span>
          <span className="legend-item">
            <span className="dot" style={{ background: '#ef4444' }} /> 最高上层烟温 (℃)
          </span>
          <span className="legend-item">
            <span className="dot" style={{ background: '#38bdf8' }} /> 决策节点（点击预览全房快照）
          </span>
          <span className="legend-item">
            当前四维实时预估分：<strong>{scoreReport.totalScore}</strong>（水渍 {scoreReport.metrics.totalWaterRunoffL}L / 过火 {scoreReport.metrics.totalBurnedAreaM2}m²）
          </span>
        </div>
      </div>

      {showScoreOverlay && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 740, maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 18, fontWeight: 800 }}>
                  {scoreReport.outcome === 'victory'
                    ? '任务完成 · 火场战评与因果复盘'
                    : scoreReport.outcome === 'failed'
                      ? '任务失败 · 强制复盘'
                      : '阶段战评预览'}
                </div>
                {scoreReport.failureReason && (
                  <div style={{ color: '#fca5a5', marginTop: 4 }}>{scoreReport.failureReason}</div>
                )}
              </div>
              <div className="rank-badge">{scoreReport.rank}</div>
            </div>

            <div className="score-grid">
              <div className="score-box">
                <div className="metric-label">搜救速度 (35%)</div>
                <div className="metric-value">{scoreReport.rescueScore}</div>
              </div>
              <div className="score-box">
                <div className="metric-label">灭火速度 (25%)</div>
                <div className="metric-value">{scoreReport.extinguishScore}</div>
              </div>
              <div className="score-box">
                <div className="metric-label">水渍控制 (20%)</div>
                <div className="metric-value">{scoreReport.waterDamageScore}</div>
              </div>
              <div className="score-box">
                <div className="metric-label">火灾损失 (20%)</div>
                <div className="metric-value">{scoreReport.fireDamageScore}</div>
              </div>
            </div>

            <div style={{ fontSize: 12, color: '#cbd5e1', fontFamily: 'monospace' }}>
              综合加权得分：<strong>{scoreReport.totalScore}</strong> · 积水：{scoreReport.metrics.totalWaterRunoffL} L（S级线 {level.benchmarks.waterRunoffLimitL} L）· 过火：{scoreReport.metrics.totalBurnedAreaM2} m²（S级线 {level.benchmarks.burnedAreaLimitM2} m²）· 复燃：{scoreReport.metrics.totalReignitions} 次
            </div>

            {/* Campaign Settlement Summary (Rank Promotion / Memorial Wall / Dispatch Audit) */}
            {settlementSummary && (
              <div className="briefing-card" style={{ borderColor: settlementSummary.fallenNames.length > 0 ? '#ef4444' : '#38bdf8' }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#7dd3fc', marginBottom: 4 }}>
                  战役归建归档结果（已持久化至消防站档案）
                </div>
                {settlementSummary.promotedToRank && (
                  <div style={{ color: '#fde68a', fontSize: 12, fontWeight: 700 }}>
                    ★ 衔级晋升：{settlementSummary.promotedToRank.insignia} {settlementSummary.promotedToRank.title}（已解锁 {settlementSummary.promotedToRank.maxVehicles} 车 / {settlementSummary.promotedToRank.maxCrew} 人编成权限！）
                  </div>
                )}
                {settlementSummary.fallenNames.length > 0 && (
                  <div style={{ color: '#fecaca', fontSize: 12, marginTop: 3 }}>
                    ✝ 永久减员：{settlementSummary.fallenNames.join('、')} 已刻入消防站纪念墙；补缺新兵 {settlementSummary.replacementsAdded.join('、')} 已报到入队。
                  </div>
                )}
                {settlementSummary.injuredNames.length > 0 && (
                  <div style={{ color: '#fde68a', fontSize: 11.5, marginTop: 2 }}>
                    轻伤归建：{settlementSummary.injuredNames.join('、')}，建议在消防站安排轮休恢复。
                  </div>
                )}
                {settlementSummary.dispatchAuditNote && (
                  <div style={{ color: '#cbd5e1', fontSize: 11, marginTop: 2 }}>
                    {settlementSummary.dispatchAuditNote}
                  </div>
                )}
              </div>
            )}

            {/* What-If Old vs New Route Four-Dimension Comparison */}
            {renderRouteComparison()}

            <div>
              <div style={{ fontWeight: 700, marginBottom: 6, color: '#fde68a' }}>
                因果复盘标注（只陈述因果，支持回溯重演）：
              </div>
              {scoreReport.annotations.length === 0 ? (
                <div style={{ color: '#86efac', fontSize: 12 }}>
                  未发现明显低效投入或错过的黄金冷却窗口，节奏控制出色！
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {scoreReport.annotations.map((a, idx) => (
                    <div key={idx} className="radio-msg warning">
                      <div>{a.message}</div>
                      <button
                        style={{ marginTop: 4, padding: '2px 8px', fontSize: 11 }}
                        onClick={() => {
                          onBranchFrom(a.timeS);
                          onCloseScore();
                        }}
                      >
                        ↺ 从 T+{Math.round(a.timeS)}s 发起「如果当时」重演
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={onOpenStation}>返回消防站 / 纪念墙</button>
              <button onClick={onCloseScore}>返回查看复盘图</button>
              <button className="amber-btn" onClick={onRestart}>
                重新编成出动
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
