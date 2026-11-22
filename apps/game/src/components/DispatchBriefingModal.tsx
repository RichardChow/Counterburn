import React, { useEffect, useState } from 'react';
import type { LevelConfig } from '@counterburn/sim-core';

interface DispatchBriefingModalProps {
  level: LevelConfig;
  onConfirmDispatch: () => void;
}

const DISPATCH_LIMIT_S = 90;

export const DispatchBriefingModal: React.FC<DispatchBriefingModalProps> = ({
  level,
  onConfirmDispatch,
}) => {
  const [remainingS, setRemainingS] = useState<number>(DISPATCH_LIMIT_S);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemainingS((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const pct = Math.max(0, Math.min(100, (remainingS / DISPATCH_LIMIT_S) * 100));

  return (
    <div className="modal-backdrop">
      <div className="modal-box" style={{ maxWidth: 680 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, color: '#f59e0b', fontWeight: 700, letterSpacing: 1 }}>
              119 指挥中心 · 接警出动确认单（阶段二）
            </div>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#fff', marginTop: 2 }}>
              第 {level.index} 关「{level.name}」— {level.subtitle}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10, color: '#94a3b8' }}>出动窗口倒计时</div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 20,
                fontWeight: 800,
                color: remainingS <= 20 ? '#ef4444' : '#fbbf24',
              }}
            >
              {String(Math.floor(remainingS / 60)).padStart(2, '0')}:
              {String(remainingS % 60).padStart(2, '0')}
            </div>
          </div>
        </div>

        <div className="bar-bg" style={{ height: 6 }}>
          <div
            className="bar-fill"
            style={{
              width: `${pct}%`,
              background: remainingS <= 20 ? '#ef4444' : '#f59e0b',
            }}
          />
        </div>

        {/* Incomplete / Misleading Alarm Report */}
        <div className="briefing-card warn">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontWeight: 700, color: '#fde68a' }}>报警人语音摘录（信息不完整 · 待核实）</span>
            <span className="tag risky">可能存在误报</span>
          </div>
          <p style={{ fontSize: 13, color: '#f1f5f9' }}>
            「{level.dispatch.falseReportMessage ?? '报警人称室内起火、可能有人员被困。'}」
          </p>
          <p style={{ fontSize: 11, color: '#cbd5e1', marginTop: 5 }}>
            首车到场外围目视：
            {level.building.hasUpperFloor
              ? `${level.building.floors ?? 6} 层老式步梯住宅楼道与顶层冒出滚滚黑烟，建筑内部多数户室处于盲区，1F 单元防盗门锁闭，且老旧预制楼板存在高温结构风险。`
              : '仅见客厅南窗持续冒出灰黑浓烟，未见明显明火；建筑其余 5 个房间处于完全视野盲区（暗色建筑草图），入户防盗门锁闭。'}
          </p>
        </div>

        {/* Apparatus & Crew Roster */}
        <div className="briefing-card">
          <div style={{ fontWeight: 700, color: '#7dd3fc', marginBottom: 6 }}>
            已编成出动力量：
            {level.dispatch.availableCrew.length > 4
              ? `1 号水罐车 + 2 号抢险排烟车（2 车 ${level.dispatch.availableCrew.length} 人 · 双进攻面协同 · 热成像仪 ×1）`
              : `1 号水罐消防车（1 车 ${level.dispatch.availableCrew.length} 人 · 双干线供水 · 热成像仪 ×1）`}
          </div>
          <div className="crew-grid">
            {level.dispatch.availableCrew.map((c) => (
              <div
                key={c.id}
                style={{
                  background: '#0c131c',
                  border: '1px solid #243345',
                  borderRadius: 5,
                  padding: '6px 8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>{c.name}</span>
                  <span style={{ fontSize: 10, color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                    空呼 {c.scbaCapacityS}s
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{c.role}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Commander Rules Reminder */}
        <div style={{ fontSize: 12, color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div>• <strong>安全红线</strong>：内攻指令强制 ≥2 人协同；空呼余量 ≤25% 自动触发安全撤离。</div>
          <div>• <strong>无线电延迟</strong>：室内班组汇报存在 {level.dispatch.radioDelayMinS}–{level.dispatch.radioDelayMaxS} 秒真实延迟，需善用外围热成像与知情人交叉验证。</div>
          <div>• <strong>S 级基准</strong>：全员救出 ≤{level.benchmarks.rescueParTimeS}s · 积水 ≤{level.benchmarks.waterRunoffLimitL}L · 过火 ≤{level.benchmarks.burnedAreaLimitM2}m² · 零复燃。</div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button
            className="amber-btn"
            style={{ padding: '8px 18px', fontSize: 13, fontWeight: 700 }}
            onClick={onConfirmDispatch}
          >
            确认出动 · 接管现场指挥 (T+00:00)
          </button>
        </div>
      </div>
    </div>
  );
};
