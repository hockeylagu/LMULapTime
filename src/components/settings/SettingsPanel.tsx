import React from 'react';
import { AlertCircle, CheckCircle2, Settings } from 'lucide-react';
import { getSettingsSection } from './settingsSections.js';
import { SectionCard } from '../common/layout/SectionCard.js';

export interface SettingsFeedback {
  tone: 'ok' | 'error';
  text: string;
}

/**
 * Result of an action: failures are loss with an alert icon (announced at once as an alert), successes gain
 * with a check (announced politely as status). Long server messages and names wrap instead of widening the card.
 */
export const FeedbackMessage: React.FC<{ feedback: SettingsFeedback | null }> = ({ feedback }) => {
  if (!feedback) return null;
  const isError = feedback.tone === 'error';
  const Icon = isError ? AlertCircle : CheckCircle2;
  return (
    <div
      role={isError ? 'alert' : 'status'}
      data-tone={feedback.tone}
      className={`min-w-0 text-xs font-semibold flex items-start gap-2 ${isError ? 'text-lmu-loss' : 'text-lmu-gain'}`}
    >
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">{feedback.text}</span>
    </div>
  );
};

export interface SettingsPanelProps {
  sectionId: string;
  /** Right side of the heading row: a count, a refresh button, a switch. */
  aside?: React.ReactNode;
  children: React.ReactNode;
}

/** A section panel with the Panel Heading (title and icon come from the section list, so the TOC always matches). */
export const SettingsPanel: React.FC<SettingsPanelProps> = ({ sectionId, aside, children }) => {
  const section = getSettingsSection(sectionId);
  return (
    <SectionCard
      icon={section?.icon ?? Settings}
      title={section?.title ?? sectionId}
      actions={aside}
      headingId={`${sectionId}-heading`}
      headingTabIndex={-1}
    >
      {children}
    </SectionCard>
  );
};
