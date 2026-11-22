import React from 'react';
import type { RadioMessage } from '@counterburn/sim-core';

interface RadioFeedProps {
  messages: RadioMessage[];
  pendingCount: number;
}

function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `T+${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export const RadioFeed: React.FC<RadioFeedProps> = ({ messages, pendingCount }) => {
  const reversed = [...messages].reverse();
  return (
    <div className="panel">
      <div className="panel-header">
        <span className="panel-title">无线电汇报链（2–5 秒真实延迟）</span>
        <span style={{ fontSize: 11, color: pendingCount > 0 ? '#f59e0b' : '#64748b' }}>
          {pendingCount > 0 ? `传输中 ${pendingCount} 条...` : '信道畅通'}
        </span>
      </div>
      <div className="radio-list">
        {reversed.map((m) => (
          <div key={m.id} className={`radio-msg ${m.severity}`}>
            <div className="radio-meta">
              {fmtTime(m.deliverAtS)} · {m.sender}
              {m.deliverAtS - m.createdAtS > 0.5 && (
                <span>（延迟 {(m.deliverAtS - m.createdAtS).toFixed(1)}s）</span>
              )}
            </div>
            <div>{m.text}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
