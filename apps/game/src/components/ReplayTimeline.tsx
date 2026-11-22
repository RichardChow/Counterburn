import React from 'react';
import type { DecisionLogEntry, ReplayKeyframe, ScoreReport } from '@counterburn/sim-core';

interface ReplayTimelineProps {
  frames: ReplayKeyframe[];
  decisions: DecisionLogEntry[];
  checkpoints: number[];
  scoreReport: ScoreReport;
  showScoreOverlay: boolean;
  onBranchFrom: (timeS: number) => void;
  onCloseScore: () => void;
  onRestart: () => void;
}

export const ReplayTimeline: React.FC<ReplayTimelineProps> = ({
  frames,
  decisions,
  checkpoints,
  scoreReport,
  showScoreOverlay,
  onBranchFrom,
  onCloseScore,
  onRestart,
}) => {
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

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">
            双时间轴复盘（上方：火势/烟温演化曲线 · 下方：指挥决策节点与「如果当时」分叉点）
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {checkpoints.slice(-8).map((cp) => (
              <button
                key={cp}
                style={{ padding: '2px 7px', fontSize: 11 }}
                onClick={() => onBranchFrom(cp)}
                title="回溯至该时刻重新指挥（如果当时推演）"
              >
                ↺ 回溯 T+{cp}s
              </button>
            ))}
          </div>
        </div>

        <svg viewBox={`0 0 ${w} ${h + 26}`} style={{ width: '100%', height: 136, background: '#090d13', borderRadius: 6 }}>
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

          {/* Decision markers track */}
          <line x1={24} x2={w - 24} y1={h + 10} y2={h + 10} stroke="#243345" strokeWidth="2" />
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
            return (
              <g key={`${d.timeS}_${idx}`}>
                <circle cx={x} cy={h + 10} r={4} fill={col}>
                  <title>{`T+${Math.round(d.timeS)}s ${d.label}: ${d.detail}`}</title>
                </circle>
              </g>
            );
          })}
        </svg>

        <div className="legend-row">
          <span className="legend-item">
            <span className="dot" style={{ background: '#f59e0b' }} /> 总热释放速率 HRR (kW)
          </span>
          <span className="legend-item">
            <span className="dot" style={{ background: '#ef4444' }} /> 最高上层烟温 (℃)
          </span>
          <span className="legend-item">
            <span className="dot" style={{ background: '#38bdf8' }} /> 指挥指令节点（悬停查看详情）
          </span>
          <span className="legend-item">
            当前四维实时预估分：<strong>{scoreReport.totalScore}</strong>（水渍 {scoreReport.metrics.totalWaterRunoffL}L / 过火 {scoreReport.metrics.totalBurnedAreaM2}m²）
          </span>
        </div>
      </div>

      {showScoreOverlay && (
        <div className="modal-backdrop">
          <div className="modal-box" style={{ maxWidth: 700 }}>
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
              综合加权得分：<strong>{scoreReport.totalScore}</strong> · 积水：{scoreReport.metrics.totalWaterRunoffL} L（S级线 120 L）· 过火：{scoreReport.metrics.totalBurnedAreaM2} m²（S级线 18 m²）· 复燃：{scoreReport.metrics.totalReignitions} 次
            </div>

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
              <button onClick={onCloseScore}>返回查看复盘图</button>
              <button className="amber-btn" onClick={onRestart}>
                重新开始本关
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
