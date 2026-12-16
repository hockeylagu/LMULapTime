import type { ReactNode } from 'react';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { FOCUS_RING } from '../../common/buttonStyles.js';

/** The debrief's shared pieces: its readouts, inline links, toggles and section headings. */
export const readout = 'font-mono text-xs font-bold tabular-nums whitespace-nowrap';
/** An inline link (DESIGN.md, Buttons): soft text with a 12px icon, white and underlined on hover. */
const actionClass = `inline-flex w-fit items-center gap-1 rounded text-xs font-semibold text-lmu-text-soft underline-offset-2 hover:text-lmu-text hover:underline cursor-pointer ${FOCUS_RING}`;
export const toggleClass = `inline-flex items-center gap-0.5 rounded text-xs text-lmu-muted hover:text-lmu-text cursor-pointer ${FOCUS_RING}`;

export function TelemetryLink({ to, children }: { to: string; children: string }) {
  return <Link to={to} className={actionClass}>{children}<ArrowUpRight aria-hidden="true" className="size-3" /></Link>;
}

/** A row's text that opens its corner in telemetry: one link per row, no repeated action line. */
export function RowLink({ to, title, label, children }: { to: string | null; title: string; label?: string; children: string }) {
  if (!to) return children;
  return (
    <Link to={to} title={title} aria-label={label} className={`group inline-flex items-baseline gap-1 rounded underline-offset-2 hover:underline ${FOCUS_RING}`}>
      {children}<ArrowUpRight aria-hidden="true" className="size-3.5 self-center text-lmu-muted group-hover:text-lmu-text" />
    </Link>
  );
}

/** A section's heading (Title, 14px): its icon is neutral unless it carries a signal, gain the graduated corners, loss a one-off. */
export function SectionHeading({ id, icon: Icon, tone, children }: { id: string; icon: LucideIcon; tone: string; children: ReactNode }) {
  return (
    <h3 id={id} className="flex items-center gap-1.5 text-sm font-semibold text-lmu-text">
      <Icon aria-hidden="true" className={`size-4 ${tone}`} />{children}
    </h3>
  );
}
