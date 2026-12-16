import React from 'react';
import { CheckCircle2, Settings, X } from 'lucide-react';
import { Link } from 'react-router';
import { FOCUS_RING } from './buttonStyles.js';
import { IconButton } from './controls/IconButton.js';
import { plural } from '../../utils/format/countFormat.js';

export interface ReferenceLaptimeUpdateToastProps {
  updatedCount: number;
  onDismiss: () => void;
}

export const ReferenceLaptimeUpdateToast: React.FC<ReferenceLaptimeUpdateToastProps> = ({ updatedCount, onDismiss }) => (
  <div
    role="status"
    className="fixed bottom-5 right-5 z-[60] w-[min(26rem,calc(100vw-2.5rem))] rounded-xl border border-lmu-gain/40 bg-lmu-card p-4 text-lmu-text shadow-2xl shadow-lmu-shade/40"
  >
    <div className="flex items-start gap-3">
      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-lmu-gain" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">Reference lap times updated</p>
        <p className="mt-1 text-xs text-lmu-muted">
          {updatedCount} existing {plural(updatedCount, 'benchmark')} changed.
        </p>
        <Link
          to="/settings?section=reference-benchmarks"
          onClick={onDismiss}
          className={`mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-lmu-text-soft hover:text-lmu-text hover:underline ${FOCUS_RING}`}
        >
          <Settings className="h-3.5 w-3.5" />
          Review in Settings
        </Link>
      </div>
      <IconButton icon={X} label="Dismiss reference lap time update notification" onClick={onDismiss} size="sm" />
    </div>
  </div>
);