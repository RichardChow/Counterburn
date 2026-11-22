import React, { useEffect, useRef } from 'react';
import {
  FLASHOVER_TEMP_C,
  SMOKE_DANGER_HEIGHT_M,
  type LevelConfig,
  type PerceivedState,
  type TruthState,
} from '@counterburn/sim-core';

export type ViewMode = 'commander' | 'thermal' | 'truth';

interface CrossSectionViewProps {
  level: LevelConfig;
  truth: TruthState;
  perceived: PerceivedState;
  viewMode: ViewMode;
  selectedRoomId: string;
  onSelectRoom: (roomId: string) => void;
}

function tempToThermalColor(tempC: number): string {
  const t = Math.max(0, Math.min(1, (tempC - 20) / 620));
  if (t < 0.25) return `rgb(${Math.round(25 + t * 220)}, ${Math.round(20 + t * 80)}, ${Math.round(120 + t * 180)})`;
  if (t < 0.55) return `rgb(${Math.round(120 + (t - 0.25) * 420)}, ${Math.round(40 + (t - 0.25) * 180)}, ${Math.round(160 - (t - 0.25) * 400)})`;
  if (t < 0.85) return `rgb(255, ${Math.round(100 + (t - 0.55) * 480)}, ${Math.round(30 + (t - 0.55) * 120)})`;
  return `rgb(255, 252, ${Math.round(180 + (t - 0.85) * 480)})`;
}

export const CrossSectionView: React.FC<CrossSectionViewProps> = ({
  level,
  truth,
  perceived,
  viewMode,
  selectedRoomId,
  onSelectRoom,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitRectsRef = useRef<Array<{ roomId: string; x: number; y: number; w: number; h: number }>>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 960;
    const height = canvas.clientHeight || 390;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Far night background (cool slate-blue for REPLACED warm/cool contrast)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    if (viewMode === 'thermal') {
      bgGrad.addColorStop(0, '#07041a');
      bgGrad.addColorStop(1, '#12082e');
    } else {
      bgGrad.addColorStop(0, '#09111a');
      bgGrad.addColorStop(0.75, '#0f1c29');
      bgGrad.addColorStop(1, '#080c11');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const padX = 28;
    const roofY = 58;
    const floorY = height - 66;
    const roomPixelH = floorY - roofY;
    const ceilingH = level.building.ceilingHeightM;
    const totalSectionW = level.rooms.reduce((s, r) => s + r.sectionWidth, 0);
    const drawW = width - padX * 2;
    const pxPerSectionUnit = drawW / totalSectionW;

    // Exterior ground strip
    ctx.fillStyle = '#141c24';
    ctx.fillRect(0, floorY, width, height - floorY);
    ctx.strokeStyle = '#2d4054';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, floorY);
    ctx.lineTo(width, floorY);
    ctx.stroke();

    // Building shell roof
    ctx.fillStyle = '#1a2430';
    ctx.fillRect(padX - 6, roofY - 16, drawW + 12, 16);
    ctx.strokeStyle = '#3b4f66';
    ctx.strokeRect(padX - 6, roofY - 16, drawW + 12, 16);

    const rects: Array<{ roomId: string; x: number; y: number; w: number; h: number }> = [];
    const flicker = 0.85 + 0.15 * Math.sin(truth.timeS * 21.0);

    for (const rCfg of level.rooms) {
      const rx = padX + rCfg.sectionX * pxPerSectionUnit;
      const rw = rCfg.sectionWidth * pxPerSectionUnit;
      rects.push({ roomId: rCfg.id, x: rx, y: roofY, w: rw, h: roomPixelH });

      const tRoom = truth.rooms[rCfg.id];
      const pRoom = perceived.rooms[rCfg.id];
      const isSelected = selectedRoomId === rCfg.id;

      // Determine whether this room reveals interior telemetry under current viewMode
      const showDetail =
        viewMode === 'truth' ||
        viewMode === 'thermal' ||
        (pRoom && (pRoom.visibility === 'live' || pRoom.visibility === 'reported' || pRoom.visibility === 'thermal'));

      const smokeTemp =
        viewMode === 'commander' && pRoom?.smokeTempC !== null
          ? pRoom.smokeTempC
          : tRoom.smokeTempC;
      const smokeHeight =
        viewMode === 'commander' && pRoom?.smokeHeightM !== null
          ? pRoom.smokeHeightM
          : tRoom.smokeHeightM;
      const hrrKw =
        viewMode === 'commander' && pRoom?.hrrKw !== null
          ? pRoom.hrrKw
          : tRoom.hrrKw;
      const waterDepthMm =
        viewMode === 'commander' && pRoom?.waterDepthMm !== null
          ? pRoom.waterDepthMm
          : tRoom.waterDepthMm;

      // Room interior backdrop
      if (!showDetail) {
        // Unexplored blueprint sketch (GDD §4.1)
        ctx.fillStyle = '#0d141d';
        ctx.fillRect(rx, roofY, rw, roomPixelH);
        // Subtle blueprint grid
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = 1;
        for (let gx = rx + 16; gx < rx + rw; gx += 16) {
          ctx.beginPath();
          ctx.moveTo(gx, roofY);
          ctx.lineTo(gx, floorY);
          ctx.stroke();
        }
        for (let gy = roofY + 16; gy < floorY; gy += 16) {
          ctx.beginPath();
          ctx.moveTo(rx, gy);
          ctx.lineTo(rx + rw, gy);
          ctx.stroke();
        }
      } else if (viewMode === 'thermal') {
        ctx.fillStyle = '#130b33';
        ctx.fillRect(rx, roofY, rw, roomPixelH);
      } else {
        // Warm firelight glow illuminating walls if fire is active
        ctx.fillStyle = '#161e28';
        ctx.fillRect(rx, roofY, rw, roomPixelH);
        if (hrrKw > 30) {
          const glowStrength = Math.min(0.62, (hrrKw / 3500) * 0.6) * flicker;
          const fireGlow = ctx.createRadialGradient(
            rx + rw * 0.5,
            floorY - 30,
            10,
            rx + rw * 0.5,
            floorY - 60,
            Math.max(rw, roomPixelH) * 0.9
          );
          fireGlow.addColorStop(0, `rgba(255, 115, 29, ${glowStrength})`);
          fireGlow.addColorStop(1, 'rgba(255, 115, 29, 0)');
          ctx.fillStyle = fireGlow;
          ctx.fillRect(rx, roofY, rw, roomPixelH);
        }
      }

      // Draw Smoke Layer & Interface Line (3 Hard Readability Constraints!)
      if (showDetail) {
        const interfaceY = floorY - (smokeHeight / ceilingH) * roomPixelH;
        const smokeLayerH = Math.max(4, interfaceY - roofY);

        if (viewMode === 'thermal') {
          const tCol = tempToThermalColor(smokeTemp);
          ctx.fillStyle = tCol;
          ctx.globalAlpha = 0.72;
          ctx.fillRect(rx, roofY, rw, smokeLayerH);
          ctx.globalAlpha = 1.0;
        } else {
          // Constraint 3: smoke color shifts grey -> dark charcoal -> ominous dark orange at high temp
          const hotRatio = Math.max(0, Math.min(1, (smokeTemp - 160) / (FLASHOVER_TEMP_C - 160)));
          const rCol = Math.round(90 + hotRatio * 145);
          const gCol = Math.round(98 + hotRatio * 12 - hotRatio * 45);
          const bCol = Math.round(108 - hotRatio * 88);
          const alpha = Math.min(0.76, 0.25 + (1 - smokeHeight / ceilingH) * 0.55);

          const smokeGrad = ctx.createLinearGradient(0, roofY, 0, interfaceY);
          smokeGrad.addColorStop(0, `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha})`);
          smokeGrad.addColorStop(1, `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha * 0.65})`);
          ctx.fillStyle = smokeGrad;
          ctx.fillRect(rx, roofY, rw, smokeLayerH);
        }

        // Constraint 1: Crisp bright smoke interface line (core gameplay info!)
        ctx.strokeStyle =
          smokeTemp >= 550
            ? '#ff6b35'
            : smokeHeight < SMOKE_DANGER_HEIGHT_M
              ? '#fbbf24'
              : 'rgba(226, 232, 240, 0.72)';
        ctx.lineWidth = smokeHeight < SMOKE_DANGER_HEIGHT_M ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(rx + 2, interfaceY);
        ctx.lineTo(rx + rw - 2, interfaceY);
        ctx.stroke();

        // Flames directly mapped to HRR (GDD §8.3)
        if (hrrKw > 15) {
          const flameRatio = Math.min(1, hrrKw / Math.max(1200, tRoom.maxHrrKw));
          const flameH = Math.max(18, flameRatio * roomPixelH * 0.78) * flicker;
          const flameW = Math.min(rw * 0.65, 24 + flameRatio * rw * 0.45);
          const cx = rx + rw * 0.5;
          const fGrad = ctx.createLinearGradient(cx, floorY, cx, floorY - flameH);
          fGrad.addColorStop(0, '#fff7ed');
          fGrad.addColorStop(0.35, '#fb923c');
          fGrad.addColorStop(0.8, '#ea580c');
          fGrad.addColorStop(1, 'rgba(220, 38, 38, 0.08)');
          ctx.fillStyle = fGrad;
          ctx.beginPath();
          ctx.moveTo(cx - flameW * 0.5, floorY);
          ctx.quadraticCurveTo(cx - flameW * 0.35, floorY - flameH * 0.65, cx, floorY - flameH);
          ctx.quadraticCurveTo(cx + flameW * 0.35, floorY - flameH * 0.65, cx + flameW * 0.5, floorY);
          ctx.closePath();
          ctx.fill();
        }

        // Active Water Nozzle Spray visual
        if (tRoom.activeNozzleMode) {
          ctx.strokeStyle = tRoom.activeNozzleMode === 'fog' ? 'rgba(125, 211, 252, 0.7)' : 'rgba(56, 189, 248, 0.95)';
          ctx.lineWidth = tRoom.activeNozzleMode === 'fog' ? 10 : 3;
          ctx.setLineDash(tRoom.activeNozzleMode === 'fog' ? [4, 4] : []);
          ctx.beginPath();
          ctx.moveTo(rx + 8, floorY - 40);
          ctx.lineTo(rx + rw * 0.55, tRoom.activeNozzleMode === 'fog' ? roofY + 34 : floorY - 22);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Standing Water Depth on floor (cool cyan visual feedback)
        if (waterDepthMm > 0.2) {
          const waterPx = Math.min(26, Math.max(3, waterDepthMm * 2.2));
          ctx.fillStyle = 'rgba(56, 189, 248, 0.48)';
          ctx.fillRect(rx + 1, floorY - waterPx, rw - 2, waterPx);
        }
      } else {
        // Exterior cue for living room when unexplored in Commander mode
        if (pRoom?.visibility === 'exterior_cue') {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.fillRect(rx + rw * 0.2, roofY + 18, rw * 0.6, 52);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '11px sans-serif';
          ctx.fillText(
            pRoom.exteriorSmokeCue === 'flames'
              ? '外窗可见明火蹿出！'
              : '外窗冒浓烟（室内未知）',
            rx + 8,
            roofY + 46
          );
        } else {
          ctx.fillStyle = '#475569';
          ctx.font = '11px sans-serif';
          ctx.fillText('未侦察 · 建筑草图', rx + 8, roofY + roomPixelH * 0.5);
        }

        // False report indicator on kitchen until disproved!
        if (pRoom?.suspectedFire) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.5;
          ctx.fillRect(rx + 6, floorY - 58, rw - 12, 42);
          ctx.strokeRect(rx + 6, floorY - 58, rw - 12, 42);
          ctx.fillStyle = '#fde68a';
          ctx.font = 'bold 11px sans-serif';
          ctx.fillText('? 报警称此处起火', rx + 10, floorY - 40);
          ctx.font = '10px sans-serif';
          ctx.fillText('（待侦察核实）', rx + 10, floorY - 24);
        }
      }

      // Draw Victims (respecting Commander fog-of-war!)
      const victimsInRoom = Object.values(truth.victims).filter((v) => {
        if (v.roomId !== rCfg.id || v.status === 'rescued') return false;
        if (viewMode === 'commander') return v.discovered;
        if (viewMode === 'thermal') return !v.hidden || v.discovered;
        return true;
      });

      victimsInRoom.forEach((v, idx) => {
        const vx = rx + 24 + idx * 36;
        const vy = floorY - 18;
        ctx.fillStyle =
          v.status === 'dead'
            ? '#64748b'
            : v.status === 'critical'
              ? '#ef4444'
              : '#fbbf24';
        ctx.beginPath();
        ctx.arc(vx, vy - 12, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(vx - 5, vy - 5, 10, 14);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(
          `${v.name.slice(0, 3)} ${Math.round(v.fed * 100)}%`,
          vx - 14,
          vy - 22
        );
      });

      // Draw Interior Firefighters
      const crewInRoom = Object.values(truth.crew).filter(
        (c) => c.locationRoomId === rCfg.id && c.status !== 'down'
      );
      crewInRoom.forEach((c, idx) => {
        const cx = rx + rw - 24 - idx * 28;
        const cy = floorY - 20;
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(cx - 6, cy - 12, 12, 22);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(cx - 5, cy - 17, 10, 5); // helmet
        const scbaPct = Math.round((c.scbaRemainingS / c.scbaCapacityS) * 100);
        ctx.fillStyle = scbaPct <= 25 ? '#ef4444' : '#7dd3fc';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(`${c.name.slice(0, 1)}:${scbaPct}%`, cx - 14, cy - 22);
      });

      // Room walls & selection highlight
      ctx.strokeStyle = isSelected ? '#38bdf8' : '#334155';
      ctx.lineWidth = isSelected ? 2.8 : 1.5;
      ctx.strokeRect(rx, roofY, rw, roomPixelH);

      // Room header label + telemetry pill
      ctx.fillStyle = isSelected ? '#38bdf8' : '#f1f5f9';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(
        `${rCfg.name}${tRoom.searched ? ' [已搜]' : ''}`,
        rx + 6,
        roofY - 22
      );

      if (showDetail) {
        ctx.fillStyle = tRoom.flashover ? '#fca5a5' : '#cbd5e1';
        ctx.font = '10px monospace';
        ctx.fillText(
          `${Math.round(smokeTemp)}℃ | 烟${smokeHeight.toFixed(2)}m | ${Math.round(hrrKw)}kW`,
          rx + 6,
          floorY + 18
        );
        if (waterDepthMm > 0.1) {
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText(`积水 ${tRoom.standingWaterL.toFixed(0)}L (${waterDepthMm.toFixed(1)}mm)`, rx + 6, floorY + 32);
        }
      } else {
        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.fillText('情报待核实', rx + 6, floorY + 18);
      }
    }

    // Global 1.5m standing danger reference line across entire building
    const dangerY = floorY - (SMOKE_DANGER_HEIGHT_M / ceilingH) * roomPixelH;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(padX, dangerY);
    ctx.lineTo(width - padX, dangerY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '10px monospace';
    ctx.fillText('1.5m 站立失能线', width - padX - 88, dangerY - 4);

    // Constraint 2: Subtle foreground drifting smoke capped strictly at <= 30% opacity
    if (viewMode !== 'thermal') {
      const lr = truth.rooms['living_room'];
      if (lr && lr.smokeTempC > 220) {
        const fgAlpha = Math.min(0.24, ((lr.smokeTempC - 220) / 800) * 0.24);
        const fgGrad = ctx.createLinearGradient(0, roofY, 0, roofY + 70);
        fgGrad.addColorStop(0, `rgba(180, 120, 80, ${fgAlpha})`);
        fgGrad.addColorStop(1, 'rgba(180, 120, 80, 0)');
        ctx.fillStyle = fgGrad;
        ctx.fillRect(padX, roofY, drawW, 70);
      }
    }

    // Exterior door / window status badges along bottom
    const frontDoor = truth.openings['front_security_door'];
    const southWin = truth.openings['living_south_window'];
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.fillText(
      `入户防盗门: ${frontDoor?.status === 'breached' ? '已破开 [内攻开放]' : '锁闭 (破拆90s)'}   |   客厅南窗: ${southWin?.status === 'breached' ? '已破窗排烟' : '关闭'}`,
      padX,
      height - 12
    );

    ctx.restore();
    hitRectsRef.current = rects;
  }, [level, truth, perceived, viewMode, selectedRoomId]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = hitRectsRef.current.find(
      (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
    );
    if (hit) onSelectRoom(hit.roomId);
  };

  return (
    <div className="canvas-wrapper">
      <canvas
        ref={canvasRef}
        className="cross-section-canvas"
        onClick={handleClick}
        title="点击任意房间设为战术指令目标"
      />
    </div>
  );
};
