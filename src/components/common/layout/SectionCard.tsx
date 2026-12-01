import React, { useId } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface SectionCardProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  icon: LucideIcon;
  title: React.ReactNode;
  /** A count beside the title (laps, drivers). */
  count?: React.ReactNode;
  /** A line under the title: a hint, or the chips that describe what the card shows. */
  subtitle?: React.ReactNode;
  /** The right side of the heading row: switches, buttons. */
  actions?: React.ReactNode;
  headingId?: string;
  headingLevel?: 'h2' | 'h3';
  /** -1 lets a table of contents move focus to the heading; it then shows a focus outline. */
  headingTabIndex?: number;
  /** A compact card: 16px padding instead of the section panel's 24px, and a tighter heading (6px, hairline, 8px). */
  compact?: boolean;
}

/**
 * A top-level section card of an analysis page with the Panel Heading: a muted icon (red stays for selection),
 * the uppercase title over a hairline, an optional count, subtitle and actions. The card is a region named by
 * its heading unless an `aria-label` names it. A card with nothing under the heading draws no hairline.
 */
export const SectionCard: React.FC<SectionCardProps> = ({
  icon: Icon,
  title,
  count,
  subtitle,
  actions,
  headingId,
  headingLevel: Heading = 'h3',
  headingTabIndex,
  compact = false,
  className = '',
  children,
  ...rest
}) => {
  const generatedId = useId();
  const id = headingId ?? generatedId;
  const focusable = headingTabIndex !== undefined;
  const hasBody = children !== undefined && children !== null && children !== false;
  return (
    <section
      aria-labelledby={rest['aria-label'] ? undefined : id}
      {...rest}
      className={`bg-lmu-card border border-lmu-border rounded-2xl ${compact ? 'p-4 space-y-2' : 'p-6 space-y-4'} ${className}`}
    >
      <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${hasBody ? `border-b border-lmu-border/60 ${compact ? 'pb-1.5' : 'pb-3'}` : ''}`}>
        <div className="min-w-0">
          <Heading
            id={id}
            tabIndex={headingTabIndex}
            className={`flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-lmu-text${focusable ? ' focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lmu-accent-text' : ''}`}
          >
            <Icon className="w-4 h-4 text-lmu-muted shrink-0" aria-hidden="true" />
            {title}
            {count !== undefined && count !== null && <span className="font-mono font-semibold text-lmu-muted">{count}</span>}
          </Heading>
          {subtitle && <div className="text-xs text-lmu-muted mt-0.5">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
};
