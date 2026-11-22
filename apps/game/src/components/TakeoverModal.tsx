import React from 'react';
import type { TakeoverEvent } from '@counterburn/sim-core';

interface TakeoverModalProps {
  event: TakeoverEvent;
  onResolve: (optionId: string) => void;
}

export const TakeoverModal: React.FC<TakeoverModalProps> = ({ event, onResolve }) => {
  return (
    <div className="modal-backdrop">
      <div className="modal-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: '#f59e0b', fontWeight: 800, fontSize: 15 }}>{event.title}</span>
          <span className="tag risky">0.3x 慢镜接管</span>
        </div>
        <p style={{ color: '#e2e8f0', fontSize: 13 }}>{event.situation}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {event.options.map((opt) => (
            <button
              key={opt.id}
              className="option-btn"
              onClick={() => onResolve(opt.id)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: 13 }}>{opt.label}</span>
                <span className={`tag ${opt.riskTag}`}>
                  {opt.riskTag === 'safe' ? '稳妥' : opt.riskTag === 'balanced' ? '权衡' : '高风险'}
                </span>
              </div>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>{opt.description}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
