import React, { useMemo, useRef, useState } from 'react';
import {
  runTacticalSimulation,
  TACTICAL_STRATEGIES,
  type LevelConfig,
  type OpeningStatus,
  type RoomConfig,
  type SimulationRunSummary,
  type TacticalStrategyId,
  type VictimMobility,
} from '@counterburn/sim-core';
import level03Raw from '@data/levels/level03_house.json';
import level04Raw from '@data/levels/level04_apartment.json';
import { CurveCharts } from './components/CurveCharts';
import { FloorPlanEditorPreview } from './components/FloorPlanEditorPreview';

const PRESET_LEVELS: LevelConfig[] = [
  level03Raw as unknown as LevelConfig,
  level04Raw as unknown as LevelConfig,
];
const DEFAULT_LEVEL = PRESET_LEVELS[0];

function cloneLevel(lvl: LevelConfig): LevelConfig {
  return JSON.parse(JSON.stringify(lvl)) as LevelConfig;
}

function fmtSec(s: number | null): string {
  if (s === null) return '未触发';
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return `${m}:${String(sec).padStart(2, '0')} (${Math.round(s)}s)`;
}

type EditorTab = 'rooms' | 'openings' | 'victims' | 'benchmarks';

export const App: React.FC = () => {
  const [level, setLevel] = useState<LevelConfig>(() => cloneLevel(DEFAULT_LEVEL));
  const [activeTab, setActiveTab] = useState<EditorTab>('rooms');
  const [selectedRoomId, setSelectedRoomId] = useState<string>(DEFAULT_LEVEL.rooms[2]?.id ?? 'living_room');
  const [strategy, setStrategy] = useState<TacticalStrategyId>('no_intervention');
  const [maxTimeS, setMaxTimeS] = useState<number>(600);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [matrixRuns, setMatrixRuns] = useState<SimulationRunSummary[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 100% directly powered by @counterburn/sim-core (zero duplicated physics!)
  const currentRun = useMemo(
    () => runTacticalSimulation(level, strategy, { maxTimeS, seed: 20261122 }),
    [level, strategy, maxTimeS]
  );

  // Geometry & schema integrity validation
  const sumRoomArea = Number(level.rooms.reduce((s, r) => s + r.areaM2, 0).toFixed(2));
  const areaMismatch = Math.abs(sumRoomArea - level.building.totalAreaM2) > 0.05;

  const selectedRoom: RoomConfig =
    level.rooms.find((r) => r.id === selectedRoomId) ?? level.rooms[0];

  const updateRoom = (roomId: string, updater: (r: RoomConfig) => RoomConfig) => {
    setMatrixRuns(null);
    setLevel((prev) => {
      const next = cloneLevel(prev);
      next.rooms = next.rooms.map((r) => (r.id === roomId ? updater(r) : r));
      next.building.totalAreaM2 = Number(next.rooms.reduce((s, r) => s + r.areaM2, 0).toFixed(2));
      return next;
    });
  };

  const handleRunMatrix = () => {
    const all = TACTICAL_STRATEGIES.map((s) =>
      runTacticalSimulation(level, s.id, { maxTimeS: 600, seed: 20261122 })
    );
    setMatrixRuns(all);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(level, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${level.id}_calibrated.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(level, null, 2));
      setCopyToast('已复制校准后的关卡 JSON 到剪贴板');
      setTimeout(() => setCopyToast(null), 2500);
    } catch {
      setCopyToast('剪贴板受限，请使用「导出 JSON 文件」');
      setTimeout(() => setCopyToast(null), 2500);
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as LevelConfig;
        if (parsed && Array.isArray(parsed.rooms) && Array.isArray(parsed.openings)) {
          setLevel(parsed);
          setSelectedRoomId(parsed.rooms[0]?.id ?? 'living_room');
          setMatrixRuns(null);
          setCopyToast(`已加载关卡：${parsed.name} (${parsed.id})`);
          setTimeout(() => setCopyToast(null), 2500);
        }
      } catch {
        setCopyToast('JSON 解析失败，请检查文件格式');
        setTimeout(() => setCopyToast(null), 2500);
      }
    };
    reader.readAsText(file);
  };

  const handleLoadPreset = (preset: LevelConfig) => {
    setLevel(cloneLevel(preset));
    setSelectedRoomId(preset.rooms.find((r) => r.fireSource)?.id ?? preset.rooms[0].id);
    setMatrixRuns(null);
    setCopyToast(`已切换预设关卡：第 ${preset.index} 关「${preset.name}」`);
    setTimeout(() => setCopyToast(null), 2200);
  };

  const handleReset = () => {
    const matched = PRESET_LEVELS.find((p) => p.id === level.id) ?? DEFAULT_LEVEL;
    handleLoadPreset(matched);
  };

  const rankBadgeClass =
    currentRun.scoreReport.rank === 'S'
      ? 'badge-s'
      : currentRun.scoreReport.rank === 'A'
        ? 'badge-a'
        : currentRun.scoreReport.rank === 'B' || currentRun.scoreReport.rank === 'C'
          ? 'badge-b'
          : 'badge-fail';

  return (
    <div className="editor-shell">
      <header className="topbar">
        <div>
          <span className="brand-title">逆火而行 / FIRE LAB 火场编辑器</span>
          <span className="brand-sub">@counterburn/sim-core 直连 · 10 Hz 零拷贝仿真</span>
        </div>

        <div className="btn-row">
          {PRESET_LEVELS.map((p) => (
            <button
              key={p.id}
              className={level.id === p.id ? 'tab-active' : ''}
              onClick={() => handleLoadPreset(p)}
            >
              第{p.index}关 {p.name}
            </button>
          ))}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleImportJson}
          />
          <button onClick={() => fileInputRef.current?.click()}>导入 JSON</button>
          <button onClick={handleReset}>恢复当前关默认</button>
          <button className="amber" onClick={handleRunMatrix}>
            ⚡ 一键跑全策略对比矩阵
          </button>
          <button className="primary" onClick={handleCopyJson}>
            复制 JSON
          </button>
          <button className="ok" onClick={handleExportJson}>
            导出校准 JSON
          </button>
        </div>
      </header>

      {copyToast && <div className="validation-banner ok">{copyToast}</div>}

      <div className="workspace-grid">
        {/* Left Column: Structured Level Parameter Editor */}
        <section className="panel">
          <div className="panel-header">
            <span className="panel-title">关卡参数编辑：{level.name} ({level.id})</span>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>修改即刻重跑 10Hz 仿真</span>
          </div>

          <div className={`validation-banner ${areaMismatch ? 'warn' : 'ok'}`}>
            {areaMismatch
              ? `⚠ 面积校验提示：房间面积和 ${sumRoomArea} m² ≠ 建筑总面积 ${level.building.totalAreaM2} m²`
              : `✓ 几何闭合：6 房面积和 = ${sumRoomArea} m² | 30%预警 = ${(sumRoomArea * level.benchmarks.outOfControlWarnRatio).toFixed(2)} m² | 40%失控 = ${(sumRoomArea * level.benchmarks.outOfControlRatio).toFixed(2)} m²`}
          </div>

          <div className="btn-row">
            <button className={activeTab === 'rooms' ? 'tab-active' : ''} onClick={() => setActiveTab('rooms')}>
              房间与火源
            </button>
            <button className={activeTab === 'openings' ? 'tab-active' : ''} onClick={() => setActiveTab('openings')}>
              门窗初态 ({level.openings.length})
            </button>
            <button className={activeTab === 'victims' ? 'tab-active' : ''} onClick={() => setActiveTab('victims')}>
              被困者 ({level.victims.length})
            </button>
            <button className={activeTab === 'benchmarks' ? 'tab-active' : ''} onClick={() => setActiveTab('benchmarks')}>
              S 级基准与空呼
            </button>
          </div>

          {/* TAB 1: ROOMS & FUEL / ALPHA */}
          {activeTab === 'rooms' && selectedRoom && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="room-tabs">
                {level.rooms.map((r) => (
                  <button
                    key={r.id}
                    className={r.id === selectedRoom.id ? 'tab-active' : ''}
                    onClick={() => setSelectedRoomId(r.id)}
                  >
                    {r.name}
                    {r.fireSource ? ' 🔥' : ''}
                  </button>
                ))}
              </div>

              <div className="form-grid">
                <div className="field">
                  <label>宽度 widthM (m)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={selectedRoom.widthM}
                    onChange={(e) => {
                      const w = Math.max(0.5, Number(e.target.value) || 0.5);
                      updateRoom(selectedRoom.id, (r) => ({
                        ...r,
                        widthM: w,
                        areaM2: Number((w * r.depthM).toFixed(2)),
                      }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>进深 depthM (m)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={selectedRoom.depthM}
                    onChange={(e) => {
                      const d = Math.max(0.5, Number(e.target.value) || 0.5);
                      updateRoom(selectedRoom.id, (r) => ({
                        ...r,
                        depthM: d,
                        areaM2: Number((r.widthM * d).toFixed(2)),
                      }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>房间面积 areaM2 (m²)</label>
                  <input type="number" step="0.1" value={selectedRoom.areaM2} readOnly />
                </div>
                <div className="field">
                  <label>价值系数 valueFactor</label>
                  <input
                    type="number"
                    step="0.1"
                    value={selectedRoom.valueFactor}
                    onChange={(e) =>
                      updateRoom(selectedRoom.id, (r) => ({ ...r, valueFactor: Math.max(0.1, Number(e.target.value) || 1) }))
                    }
                  />
                </div>
                <div className="field">
                  <label>可燃物质量 initialFuelKg (kg)</label>
                  <input
                    type="number"
                    step="2"
                    value={selectedRoom.initialFuelKg}
                    onChange={(e) =>
                      updateRoom(selectedRoom.id, (r) => ({ ...r, initialFuelKg: Math.max(1, Number(e.target.value) || 1) }))
                    }
                  />
                </div>
                <div className="field">
                  <label>峰值热释放上限 maxHrrKw (kW)</label>
                  <input
                    type="number"
                    step="100"
                    value={selectedRoom.maxHrrKw}
                    onChange={(e) =>
                      updateRoom(selectedRoom.id, (r) => ({ ...r, maxHrrKw: Math.max(200, Number(e.target.value) || 200) }))
                    }
                  />
                </div>
                <div className="field">
                  <label>到场初始烟温 (℃)</label>
                  <input
                    type="number"
                    step="5"
                    value={selectedRoom.initialSmokeTempC}
                    onChange={(e) =>
                      updateRoom(selectedRoom.id, (r) => ({ ...r, initialSmokeTempC: Math.max(22, Number(e.target.value) || 22) }))
                    }
                  />
                </div>
                <div className="field">
                  <label>到场初始烟层高度 (m)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.3"
                    max={level.building.ceilingHeightM}
                    value={selectedRoom.initialSmokeHeightM}
                    onChange={(e) =>
                      updateRoom(selectedRoom.id, (r) => ({
                        ...r,
                        initialSmokeHeightM: Math.min(level.building.ceilingHeightM, Math.max(0.3, Number(e.target.value) || 1.5)),
                      }))
                    }
                  />
                </div>
                <div className="field">
                  <label>到场初始 CO (ppm)</label>
                  <input
                    type="number"
                    step="50"
                    value={selectedRoom.initialCoPpm}
                    onChange={(e) =>
                      updateRoom(selectedRoom.id, (r) => ({ ...r, initialCoPpm: Math.max(0, Number(e.target.value) || 0) }))
                    }
                  />
                </div>
                <div className="field">
                  <label>外部目视可见</label>
                  <select
                    value={selectedRoom.exteriorVisible ? 'yes' : 'no'}
                    onChange={(e) =>
                      updateRoom(selectedRoom.id, (r) => ({ ...r, exteriorVisible: e.target.value === 'yes' }))
                    }
                  >
                    <option value="yes">可见（外窗可观烟）</option>
                    <option value="no">盲区（暗色草图）</option>
                  </select>
                </div>
              </div>

              <div className="section-divider">火源配置（t² 模型 Q = α·t²）</div>
              <div className="btn-row">
                <button
                  className={selectedRoom.fireSource ? 'amber' : ''}
                  onClick={() =>
                    updateRoom(selectedRoom.id, (r) => ({
                      ...r,
                      fireSource: r.fireSource
                        ? undefined
                        : {
                            name: `${r.name}起火源`,
                            alphaKwPerS2: 0.012,
                            initialFireTimeS: 200,
                            initialHrrKw: 480,
                            initialBurnedAreaM2: 1.5,
                          },
                    }))
                  }
                >
                  {selectedRoom.fireSource ? '✓ 当前为起火点（点击移除）' : '+ 设为初始起火点'}
                </button>
              </div>

              {selectedRoom.fireSource && (
                <div className="form-grid">
                  <div className="field">
                    <label>增长系数 α (kW/s²)</label>
                    <input
                      type="number"
                      step="0.0005"
                      value={selectedRoom.fireSource.alphaKwPerS2}
                      onChange={(e) => {
                        const alpha = Math.max(0.001, Number(e.target.value) || 0.012);
                        updateRoom(selectedRoom.id, (r) => ({
                          ...r,
                          fireSource: r.fireSource
                            ? {
                                ...r.fireSource,
                                alphaKwPerS2: alpha,
                                initialFireTimeS: Number(Math.sqrt(r.fireSource.initialHrrKw / alpha).toFixed(1)),
                              }
                            : undefined,
                        }));
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>到场明火时间 t_arrival (s)</label>
                    <input
                      type="number"
                      step="5"
                      value={selectedRoom.fireSource.initialFireTimeS}
                      onChange={(e) => {
                        const t = Math.max(10, Number(e.target.value) || 100);
                        updateRoom(selectedRoom.id, (r) => ({
                          ...r,
                          fireSource: r.fireSource
                            ? {
                                ...r.fireSource,
                                initialFireTimeS: t,
                                initialHrrKw: Math.round(r.fireSource.alphaKwPerS2 * t * t),
                              }
                            : undefined,
                        }));
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>到场初始 HRR (kW)</label>
                    <input
                      type="number"
                      step="50"
                      value={selectedRoom.fireSource.initialHrrKw}
                      onChange={(e) => {
                        const hrr = Math.max(50, Number(e.target.value) || 500);
                        updateRoom(selectedRoom.id, (r) => ({
                          ...r,
                          fireSource: r.fireSource
                            ? {
                                ...r.fireSource,
                                initialHrrKw: hrr,
                                initialFireTimeS: Number(Math.sqrt(hrr / r.fireSource.alphaKwPerS2).toFixed(1)),
                              }
                            : undefined,
                        }));
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>初始过火面积 (m²)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={selectedRoom.fireSource.initialBurnedAreaM2}
                      onChange={(e) =>
                        updateRoom(selectedRoom.id, (r) => ({
                          ...r,
                          fireSource: r.fireSource
                            ? { ...r.fireSource, initialBurnedAreaM2: Math.max(0.2, Number(e.target.value) || 1) }
                            : undefined,
                        }))
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: OPENINGS */}
          {activeTab === 'openings' && (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>开口</th>
                    <th>初态</th>
                    <th>面积(m²)</th>
                    <th>破拆(s)</th>
                  </tr>
                </thead>
                <tbody>
                  {level.openings.map((op) => (
                    <tr key={op.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{op.name}</div>
                        <div style={{ fontSize: 10, color: '#64748b' }}>
                          {op.fromRoomId} → {op.toRoomId}
                        </div>
                      </td>
                      <td>
                        <select
                          style={{
                            background: '#0b1118',
                            color: '#e6eef7',
                            border: '1px solid #243447',
                            borderRadius: 4,
                            padding: '3px 5px',
                            fontSize: 11,
                          }}
                          value={op.initialState}
                          onChange={(e) => {
                            const val = e.target.value as OpeningStatus;
                            setMatrixRuns(null);
                            setLevel((prev) => {
                              const next = cloneLevel(prev);
                              const target = next.openings.find((o) => o.id === op.id);
                              if (target) target.initialState = val;
                              return next;
                            });
                          }}
                        >
                          <option value="locked">locked 锁闭</option>
                          <option value="closed">closed 关闭</option>
                          <option value="ajar">ajar 虚掩</option>
                          <option value="open">open 开启</option>
                          <option value="breached">breached 已破开</option>
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.1"
                          style={{ width: 58, background: '#0b1118', color: '#e6eef7', border: '1px solid #243447', borderRadius: 4, padding: '3px 5px', fontSize: 11 }}
                          value={op.areaM2}
                          onChange={(e) => {
                            const val = Math.max(0.2, Number(e.target.value) || 0.2);
                            setMatrixRuns(null);
                            setLevel((prev) => {
                              const next = cloneLevel(prev);
                              const target = next.openings.find((o) => o.id === op.id);
                              if (target) target.areaM2 = val;
                              return next;
                            });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="5"
                          style={{ width: 54, background: '#0b1118', color: '#e6eef7', border: '1px solid #243447', borderRadius: 4, padding: '3px 5px', fontSize: 11 }}
                          value={op.breachDurationS}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setMatrixRuns(null);
                            setLevel((prev) => {
                              const next = cloneLevel(prev);
                              const target = next.openings.find((o) => o.id === op.id);
                              if (target) target.breachDurationS = val;
                              return next;
                            });
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: VICTIMS */}
          {activeTab === 'victims' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {level.victims.map((v) => (
                <div
                  key={v.id}
                  style={{
                    background: '#0d141d',
                    border: '1px solid #243447',
                    borderRadius: 6,
                    padding: 9,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#fde68a' }}>{v.name}</div>
                  <div className="form-grid">
                    <div className="field">
                      <label>所在房间</label>
                      <select
                        value={v.roomId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMatrixRuns(null);
                          setLevel((prev) => {
                            const next = cloneLevel(prev);
                            const tv = next.victims.find((x) => x.id === v.id);
                            if (tv) tv.roomId = val;
                            return next;
                          });
                        }}
                      >
                        {level.rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>行动能力</label>
                      <select
                        value={v.mobility}
                        onChange={(e) => {
                          const val = e.target.value as VictimMobility;
                          setMatrixRuns(null);
                          setLevel((prev) => {
                            const next = cloneLevel(prev);
                            const tv = next.victims.find((x) => x.id === v.id);
                            if (tv) tv.mobility = val;
                            return next;
                          });
                        }}
                      >
                        <option value="immobile">immobile 失能需搬运</option>
                        <option value="carried_single">carried_single 可抱出</option>
                        <option value="mobile">mobile 可行走</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>初始 FED (0~0.95)</label>
                      <input
                        type="number"
                        step="0.02"
                        min="0"
                        max="0.95"
                        value={v.initialFed}
                        onChange={(e) => {
                          const val = Math.min(0.95, Math.max(0, Number(e.target.value) || 0));
                          setMatrixRuns(null);
                          setLevel((prev) => {
                            const next = cloneLevel(prev);
                            const tv = next.victims.find((x) => x.id === v.id);
                            if (tv) tv.initialFed = val;
                            return next;
                          });
                        }}
                      />
                    </div>
                    <div className="field">
                      <label>FED 脆弱系数</label>
                      <input
                        type="number"
                        step="0.05"
                        min="0.4"
                        max="2.5"
                        value={v.fedVulnerability}
                        onChange={(e) => {
                          const val = Math.max(0.4, Number(e.target.value) || 1);
                          setMatrixRuns(null);
                          setLevel((prev) => {
                            const next = cloneLevel(prev);
                            const tv = next.victims.find((x) => x.id === v.id);
                            if (tv) tv.fedVulnerability = val;
                            return next;
                          });
                        }}
                      />
                    </div>
                    <div className="field">
                      <label>是否隐藏（需完整搜索）</label>
                      <select
                        value={v.hidden ? 'yes' : 'no'}
                        onChange={(e) => {
                          const val = e.target.value === 'yes';
                          setMatrixRuns(null);
                          setLevel((prev) => {
                            const next = cloneLevel(prev);
                            const tv = next.victims.find((x) => x.id === v.id);
                            if (tv) tv.hidden = val;
                            return next;
                          });
                        }}
                      >
                        <option value="yes">是（躲藏不主动现身）</option>
                        <option value="no">否（常规可见）</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>回应呼喊</label>
                      <select
                        value={v.respondsToCall ? 'yes' : 'no'}
                        onChange={(e) => {
                          const val = e.target.value === 'yes';
                          setMatrixRuns(null);
                          setLevel((prev) => {
                            const next = cloneLevel(prev);
                            const tv = next.victims.find((x) => x.id === v.id);
                            if (tv) tv.respondsToCall = val;
                            return next;
                          });
                        }}
                      >
                        <option value="yes">会回应呼喊</option>
                        <option value="no">沉默不回应</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: BENCHMARKS & SCBA */}
          {activeTab === 'benchmarks' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="form-grid">
                <div className="field">
                  <label>S 级搜救基准时间 (s)</label>
                  <input
                    type="number"
                    step="10"
                    value={level.benchmarks.rescueParTimeS}
                    onChange={(e) => {
                      const val = Math.max(60, Number(e.target.value) || 270);
                      setMatrixRuns(null);
                      setLevel((prev) => ({ ...prev, benchmarks: { ...prev.benchmarks, rescueParTimeS: val } }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>S 级灭火基准时间 (s)</label>
                  <input
                    type="number"
                    step="10"
                    value={level.benchmarks.extinguishParTimeS}
                    onChange={(e) => {
                      const val = Math.max(60, Number(e.target.value) || 420);
                      setMatrixRuns(null);
                      setLevel((prev) => ({ ...prev, benchmarks: { ...prev.benchmarks, extinguishParTimeS: val } }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>S 级积水红线 (L)</label>
                  <input
                    type="number"
                    step="5"
                    value={level.benchmarks.waterRunoffLimitL}
                    onChange={(e) => {
                      const val = Math.max(30, Number(e.target.value) || 120);
                      setMatrixRuns(null);
                      setLevel((prev) => ({ ...prev, benchmarks: { ...prev.benchmarks, waterRunoffLimitL: val } }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>S 级过火面积基准 (m²)</label>
                  <input
                    type="number"
                    step="1"
                    value={level.benchmarks.burnedAreaLimitM2}
                    onChange={(e) => {
                      const val = Math.max(4, Number(e.target.value) || 18);
                      setMatrixRuns(null);
                      setLevel((prev) => ({ ...prev, benchmarks: { ...prev.benchmarks, burnedAreaLimitM2: val } }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>失控预警占比 (30% = 0.30)</label>
                  <input
                    type="number"
                    step="0.02"
                    min="0.1"
                    max="0.9"
                    value={level.benchmarks.outOfControlWarnRatio}
                    onChange={(e) => {
                      const val = Math.max(0.1, Math.min(0.9, Number(e.target.value) || 0.3));
                      setMatrixRuns(null);
                      setLevel((prev) => ({ ...prev, benchmarks: { ...prev.benchmarks, outOfControlWarnRatio: val } }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>失控失败占比 (40% = 0.40)</label>
                  <input
                    type="number"
                    step="0.02"
                    min="0.15"
                    max="0.95"
                    value={level.benchmarks.outOfControlRatio}
                    onChange={(e) => {
                      const val = Math.max(0.15, Math.min(0.95, Number(e.target.value) || 0.4));
                      setMatrixRuns(null);
                      setLevel((prev) => ({ ...prev, benchmarks: { ...prev.benchmarks, outOfControlRatio: val } }));
                    }}
                  />
                </div>
                <div className="field">
                  <label>全体队员空呼续航 (s)</label>
                  <input
                    type="number"
                    step="15"
                    value={level.dispatch.availableCrew[0]?.scbaCapacityS ?? 300}
                    onChange={(e) => {
                      const val = Math.max(120, Number(e.target.value) || 300);
                      setMatrixRuns(null);
                      setLevel((prev) => {
                        const next = cloneLevel(prev);
                        next.dispatch.availableCrew.forEach((c) => (c.scbaCapacityS = val));
                        return next;
                      });
                    }}
                  />
                </div>
                <div className="field">
                  <label>建筑层高 ceilingHeightM (m)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={level.building.ceilingHeightM}
                    onChange={(e) => {
                      const val = Math.max(2.0, Number(e.target.value) || 2.8);
                      setMatrixRuns(null);
                      setLevel((prev) => ({ ...prev, building: { ...prev.building, ceilingHeightM: val } }));
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Live Simulation Controls + Floor Plan + Curves + Strategy Matrix */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <section className="panel">
            <div className="panel-header">
              <span className="panel-title">实时仿真控制台（10 Hz 确定性内核 · 一键切换战术脚本）</span>
              <div className="btn-row">
                <label style={{ fontSize: 11, color: '#94a3b8' }}>模拟上限:</label>
                <select
                  style={{ background: '#0b1118', color: '#e6eef7', border: '1px solid #243447', borderRadius: 4, padding: '3px 6px', fontSize: 12 }}
                  value={maxTimeS}
                  onChange={(e) => setMaxTimeS(Number(e.target.value))}
                >
                  <option value={360}>360s (6 min)</option>
                  <option value={600}>600s (10 min)</option>
                  <option value={900}>900s (15 min)</option>
                </select>
              </div>
            </div>

            <div className="btn-row">
              {TACTICAL_STRATEGIES.map((s) => (
                <button
                  key={s.id}
                  className={strategy === s.id ? 'primary' : ''}
                  onClick={() => setStrategy(s.id)}
                  title={s.description}
                >
                  {s.name}
                </button>
              ))}
            </div>

            <div className="kpi-strip">
              <div className={`kpi-card ${currentRun.outcome === 'victory' ? 'ok' : 'danger'}`}>
                <span className="kpi-label">结果 / 评级</span>
                <span className="kpi-value">
                  <span className={`status-badge ${rankBadgeClass}`}>{currentRun.scoreReport.rank}</span>{' '}
                  {currentRun.scoreReport.totalScore}分
                </span>
              </div>
              <div className={`kpi-card ${currentRun.flashoverTimeS !== null ? 'danger' : 'ok'}`}>
                <span className="kpi-label">闪燃时刻</span>
                <span className="kpi-value">{fmtSec(currentRun.flashoverTimeS)}</span>
              </div>
              <div className={`kpi-card ${currentRun.warn30TimeS !== null ? 'warn' : ''}`}>
                <span className="kpi-label">30% 预警 / 40% 失控</span>
                <span className="kpi-value" style={{ fontSize: 12 }}>
                  {currentRun.warn30TimeS ?? '—'}s / {currentRun.fail40TimeS ?? '—'}s
                </span>
              </div>
              <div className={`kpi-card ${currentRun.scoreReport.metrics.totalWaterRunoffL > level.benchmarks.waterRunoffLimitL ? 'warn' : ''}`}>
                <span className="kpi-label">总积水 (S≤{level.benchmarks.waterRunoffLimitL}L)</span>
                <span className="kpi-value">{currentRun.scoreReport.metrics.totalWaterRunoffL} L</span>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">过火面积 / 峰值烟温</span>
                <span className="kpi-value" style={{ fontSize: 12 }}>
                  {currentRun.scoreReport.metrics.totalBurnedAreaM2}m² / {currentRun.peakSmokeTempC}℃
                </span>
              </div>
              <div className={`kpi-card ${currentRun.maxVictimFed >= 0.7 ? 'danger' : ''}`}>
                <span className="kpi-label">最高 FED / 最低烟高</span>
                <span className="kpi-value" style={{ fontSize: 12 }}>
                  {(currentRun.maxVictimFed * 100).toFixed(0)}% / {currentRun.minSmokeHeightM}m
                </span>
              </div>
            </div>

            {currentRun.failureReason && (
              <div className="validation-banner warn">终止原因：{currentRun.failureReason}</div>
            )}

            <FloorPlanEditorPreview
              level={level}
              selectedRoomId={selectedRoomId}
              onSelectRoom={(id) => {
                setSelectedRoomId(id);
                setActiveTab('rooms');
              }}
              run={currentRun}
            />
          </section>

          <section className="panel">
            <div className="panel-header">
              <span className="panel-title">五场耦合实时演化曲线（HRR / 烟温 / 烟层高度 / 过火 / FED / 积水）</span>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>
                仿真结束时刻 T+{currentRun.finalTimeS}s · 共 {currentRun.frames.length} 帧 (1Hz)
              </span>
            </div>
            <CurveCharts level={level} run={currentRun} selectedRoomId={selectedRoomId} />
          </section>

          {matrixRuns && (
            <section className="panel">
              <div className="panel-header">
                <span className="panel-title">当前关卡参数 · 全策略对比矩阵</span>
                <span style={{ fontSize: 11, color: '#86efac' }}>
                  验收目标：盲目直流 ≠ S，科学喷雾+完整搜索 = A/S
                </span>
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>策略</th>
                    <th>结果 / 评级</th>
                    <th>总分</th>
                    <th>四维 (救/灭/水/火)</th>
                    <th>闪燃时刻</th>
                    <th>总积水 (L)</th>
                    <th>过火 (m²)</th>
                    <th>最高 FED</th>
                  </tr>
                </thead>
                <tbody>
                  {matrixRuns.map((r) => (
                    <tr key={r.strategy}>
                      <td>{r.strategyName}</td>
                      <td>
                        <span
                          className={`status-badge ${
                            r.scoreReport.rank === 'S'
                              ? 'badge-s'
                              : r.scoreReport.rank === 'A'
                                ? 'badge-a'
                                : r.scoreReport.rank === 'FAIL'
                                  ? 'badge-fail'
                                  : 'badge-b'
                          }`}
                        >
                          {r.scoreReport.rank}
                        </span>{' '}
                        {r.outcome === 'victory' ? '胜利' : r.outcome === 'failed' ? '失败' : '超时'}
                      </td>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{r.scoreReport.totalScore}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: 11 }}>
                        {r.scoreReport.rescueScore}/{r.scoreReport.extinguishScore}/{r.scoreReport.waterDamageScore}/
                        {r.scoreReport.fireDamageScore}
                      </td>
                      <td style={{ fontFamily: 'monospace' }}>{fmtSec(r.flashoverTimeS)}</td>
                      <td style={{ fontFamily: 'monospace' }}>{r.scoreReport.metrics.totalWaterRunoffL} L</td>
                      <td style={{ fontFamily: 'monospace' }}>{r.scoreReport.metrics.totalBurnedAreaM2} m²</td>
                      <td style={{ fontFamily: 'monospace' }}>{(r.maxVictimFed * 100).toFixed(0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;
