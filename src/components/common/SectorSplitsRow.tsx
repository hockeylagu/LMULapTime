import React from 'react';
import { formatTime } from '../../../shared/domain/timing/timeFormat.js';

export interface SectorSplitsRowProps {
  s1?: number | null;
  s2?: number | null;
  s3?: number | null;
  className?: string;
}

export const SectorSplitsRow: React.FC<SectorSplitsRowProps> = ({
  s1,
  s2,
  s3,
  className = '',
}) => {
  const s1Val = formatTime(s1);
  const s2Val = formatTime(s2);
  const s3Val = formatTime(s3);

  return (
    <div className={`flex items-center justify-between text-xs font-mono text-lmu-muted ${className}`}>
      <span><span className="font-semibold">S1:</span> <strong className="text-lmu-text">{s1Val}</strong></span>
      <span><span className="font-semibold">S2:</span> <strong className="text-lmu-text">{s2Val}</strong></span>
      <span><span className="font-semibold">S3:</span> <strong className="text-lmu-text">{s3Val}</strong></span>
    </div>
  );
};
