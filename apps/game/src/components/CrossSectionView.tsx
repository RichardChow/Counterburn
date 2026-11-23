import React, { useEffect, useRef, useState } from 'react';
import type {
  LevelConfig,
  PerceivedState,
  TruthState,
} from '@counterburn/sim-core';
import {
  CinematicSectionRenderer,
  type CameraPreset,
  type CinematicViewMode,
  type RendererPerfStats,
} from '../renderer/CinematicSectionRenderer';

export type ViewMode = CinematicViewMode;

interface CrossSectionViewProps {
  level: LevelConfig;
  truth: TruthState;
  perceived: PerceivedState;
  viewMode: ViewMode;
  selectedRoomId: string;
  onSelectRoom: (roomId: string) => void;
}

export const CrossSectionView: React.FC<CrossSectionViewProps> = ({
  level,
  truth,
  perceived,
  viewMode,
  selectedRoomId,
  onSelectRoom,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<CinematicSectionRenderer | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startYaw: number; moved: boolean }>({
    active: false,
    startX: 0,
    startYaw: 0,
    moved: false,
  });

  const [yawDeg, setYawDeg] = useState<number>(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [bloomEnabled, setBloomEnabled] = useState<boolean>(true);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [perf, setPerf] = useState<RendererPerfStats>({
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    isWebGL2: true,
  });

  // Mount Fullscreen Three.js WebGL2 REPLACED-Style 2.5D Pixel Renderer once per level
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let instance: CinematicSectionRenderer | null = null;
    try {
      instance = new CinematicSectionRenderer(el, level, (stats) => setPerf(stats));
      rendererRef.current = instance;
      setWebglError(null);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL2 初始化受限');
      return;
    }

    const ro = new ResizeObserver(() => {
      instance?.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      instance?.dispose();
      rendererRef.current = null;
    };
  }, [level]);

  // Sync simulation state into Three.js scene
  useEffect(() => {
    rendererRef.current?.syncState(truth, perceived, viewMode, selectedRoomId);
  }, [truth, perceived, viewMode, selectedRoomId]);

  useEffect(() => {
    rendererRef.current?.setYawDeg(yawDeg);
  }, [yawDeg]);

  useEffect(() => {
    rendererRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  useEffect(() => {
    rendererRef.current?.setBloomEnabled(bloomEnabled);
  }, [bloomEnabled]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startYaw: yawDeg,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 5) dragRef.current.moved = true;
    const nextYaw = Math.max(-8, Math.min(8, Number((dragRef.current.startYaw + dx * 0.045).toFixed(1))));
    setYawDeg(nextYaw);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasMoved) {
      const hitRoom = rendererRef.current?.pickRoomAtClientCoords(e.clientX, e.clientY);
      if (hitRoom) onSelectRoom(hitRoom);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    rendererRef.current?.adjustZoom(e.deltaY);
  };

  const primaryDoor = Object.values(truth.openings).find(
    (op) => op.fromRoomId === 'exterior' && op.type === 'door'
  );
  const primaryVent =
    Object.values(truth.openings).find((op) => op.type === 'roof_vent') ??
    Object.values(truth.openings).find((op) => op.type === 'window');

  return (
    <div className="cinema-stage-wrapper">
      {/* Fullscreen Three.js 2.5D Pixel-Art WebGL2 Canvas */}
      <div
        ref={mountRef}
        className="cross-section-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        onPointerLeave={() => {
          dragRef.current.active = false;
        }}
        title="点击建筑房间设为目标 · 水平拖拽体验 ±8° 2.5D 视差 · 滚轮缩放特写"
      />

      {webglError && (
        <div className="webgl-fallback-note">
          2.5D WebGL2 渲染上下文不可用（{webglError}），已保留下方房间态势交互条。
        </div>
      )}

      {/* Floating Minimalist Camera & Perf Pill (Top-Left below main top bar) */}
      <div className="viewport-hud-top">
        <div className="viewport-hud-group">
          <button
            className={cameraPreset === 'overview' ? 'active' : ''}
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => setCameraPreset('overview')}
          >
            全景抽屉
          </button>
          <button
            className={cameraPreset === 'focus' ? 'active' : ''}
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => setCameraPreset('focus')}
          >
            聚焦当前房
          </button>
          <span className="yaw-control">
            横摆 ±8°
            <input
              type="range"
              min={-8}
              max={8}
              step={0.5}
              value={yawDeg}
              onChange={(e) => setYawDeg(Number(e.target.value))}
              aria-label="镜头水平横摆角度"
            />
            <span style={{ fontFamily: 'var(--font-mono)', minWidth: 34 }}>
              {yawDeg > 0 ? `+${yawDeg.toFixed(1)}°` : `${yawDeg.toFixed(1)}°`}
            </span>
          </span>
          {yawDeg !== 0 && (
            <button style={{ padding: '2px 6px', fontSize: 10 }} onClick={() => setYawDeg(0)}>
              回正
            </button>
          )}
          <button
            className={bloomEnabled ? 'active' : ''}
            style={{ padding: '3px 8px', fontSize: 11 }}
            onClick={() => setBloomEnabled((v) => !v)}
            title="选择性泛光开关（中低配显卡可按需关闭以进一步提升帧率）"
          >
            Bloom {bloomEnabled ? '开' : '关'}
          </button>
          <span className="perf-pill" title="GTX 1650 4GB 下限性能预算监控">
            {perf.isWebGL2 ? 'WebGL2' : 'WebGL'} · {perf.fps} fps · {perf.drawCalls} DC
          </span>
        </div>
      </div>

      {/* Bottom Floating Translucent Room & Opening Dock */}
      <div className="viewport-bottom-dock">
        <div className="room-strip">
          {level.rooms.map((rCfg) => {
            const tRoom = truth.rooms[rCfg.id];
            const pRoom = perceived.rooms[rCfg.id];
            const isSelected = selectedRoomId === rCfg.id;
            const showDetail =
              viewMode === 'truth' ||
              viewMode === 'thermal' ||
              (pRoom &&
                (pRoom.visibility === 'live' ||
                  pRoom.visibility === 'reported' ||
                  pRoom.visibility === 'thermal'));
            const temp =
              viewMode === 'commander' && pRoom?.smokeTempC !== null ? pRoom.smokeTempC : tRoom.smokeTempC;
            const zSmoke =
              viewMode === 'commander' && pRoom?.smokeHeightM !== null ? pRoom.smokeHeightM : tRoom.smokeHeightM;
            const hrr =
              viewMode === 'commander' && pRoom?.hrrKw !== null ? pRoom.hrrKw : tRoom.hrrKw;

            return (
              <button
                key={rCfg.id}
                className={`room-strip-item ${isSelected ? 'selected' : ''} ${tRoom.flashover && showDetail ? 'flashover' : ''}`}
                onClick={() => onSelectRoom(rCfg.id)}
              >
                <div className="room-strip-head">
                  <span>{rCfg.name}</span>
                  {tRoom.collapseWarningActive && (
                    <span style={{ color: '#fca5a5', fontSize: 9 }}>⚠结构</span>
                  )}
                  {tRoom.searched && !tRoom.collapseWarningActive && (
                    <span style={{ color: '#86efac', fontSize: 9 }}>已搜</span>
                  )}
                </div>
                {showDetail ? (
                  <div className="room-strip-meta">
                    <span style={{ color: temp >= 550 ? '#fca5a5' : '#e2e8f0' }}>{Math.round(temp)}℃</span>
                    <span style={{ color: zSmoke < 1.5 ? '#fbbf24' : '#7dd3fc' }}>{zSmoke.toFixed(2)}m</span>
                    <span>{Math.round(hrr)}kW</span>
                  </div>
                ) : (
                  <div className="room-strip-meta" style={{ color: pRoom?.suspectedFire ? '#fbbf24' : '#94a3b8' }}>
                    {pRoom?.suspectedFire ? '? 误报待核实' : pRoom?.visibility === 'exterior_cue' ? '外窗冒浓烟' : '外墙盲区'}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="opening-status-bar">
          {primaryDoor && (
            <span>
              {primaryDoor.name}：
              <strong style={{ color: primaryDoor.status === 'breached' || primaryDoor.status === 'open' ? '#86efac' : '#fde68a' }}>
                {primaryDoor.status === 'breached' || primaryDoor.status === 'open'
                  ? '已破开 [内攻开放]'
                  : `锁闭 (破拆${primaryDoor.breachDurationS}s)`}
              </strong>
            </span>
          )}
          {primaryVent && (
            <span>
              {primaryVent.name}：
              <strong style={{ color: primaryVent.status === 'breached' || primaryVent.status === 'open' ? '#7dd3fc' : '#94a3b8' }}>
                {primaryVent.status === 'breached' || primaryVent.status === 'open' ? '已开启排烟' : '关闭'}
              </strong>
            </span>
          )}
          <span style={{ color: '#94a3b8' }}>
            拖拽 ±8° 视差 · 滚轮缩放特写 · 1.5m 蓝色虚线 = 站立失能警戒高度
          </span>
        </div>
      </div>
    </div>
  );
};
