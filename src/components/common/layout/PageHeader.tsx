import React from 'react';
import type { LucideIcon } from 'lucide-react';

export interface PageHeaderProps {
  icon: LucideIcon;
  title: string;
  subtitle: React.ReactNode;
  actions?: React.ReactNode;
}

/** Shared top-of-page header for top-level analysis views outside the dashboard. */
export const PageHeader: React.FC<PageHeaderProps> = ({
  icon: Icon,
  title,
  subtitle,
  actions,
}) => (
  <div className="flex items-center justify-between gap-4">
    <div>
      <h2 className="text-lg font-bold text-lmu-text flex items-center gap-2">
        <Icon className="w-4 h-4 text-lmu-muted shrink-0" aria-hidden="true" />
        {title}
      </h2>
      <p className="text-xs text-lmu-muted mt-1 tabular-nums">
        {subtitle}
      </p>
    </div>
    {actions && (
      <div className="flex items-center gap-3 flex-wrap shrink-0">
        {actions}
      </div>
    )}
  </div>
);
