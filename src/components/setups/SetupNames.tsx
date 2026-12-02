import React from 'react';
import { Bookmark, FileText, type LucideIcon } from 'lucide-react';

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** One kind of name: its icon, the first name (the part that gives way) and " +N" for the others; screen readers get the list instead. */
const NameGroup: React.FC<{ icon: LucideIcon; names: readonly string[]; testId: string }> = ({ icon: Icon, names, testId }) => (
  <span className="inline-flex min-w-0 items-baseline gap-1" aria-hidden="true" data-testid={testId}>
    <Icon className="size-3 shrink-0 self-center" aria-hidden="true" />
    <span className="truncate">{names[0]}</span>
    {names.length > 1 && <span className="shrink-0">+{names.length - 1}</span>}
  </span>
);

/**
 * The names a driven setup goes by: the car's saved setups that read the same as it (a keeping icon), then the game's
 * setup files that do (a file icon), each kind as its first name and " +N". The hover and screen readers get every
 * name, saying which kind it is. Nothing without a name. Soft text, never mono.
 */
export const SetupNames: React.FC<{ saved: readonly string[]; files: readonly string[] }> = ({ saved, files }) => {
  if (saved.length === 0 && files.length === 0) return null;
  const lines = [
    saved.length > 0 ? `${plural(saved.length, 'Saved setup', 'Saved setups')}: ${saved.join(', ')}` : null,
    files.length > 0 ? `${plural(files.length, 'Setup file', 'Setup files')}: ${files.join(', ')}` : null,
  ].filter((line): line is string => line !== null);
  return (
    // The text sets the element's baseline (the icons centre themselves), so a line with a name is no taller than one without.
    <span className="inline-flex min-w-0 items-baseline gap-2 align-baseline text-lmu-text-soft" title={`Reads the same as this setup:\n${lines.join('\n')}`}
      data-testid="setup-names">
      <span className="sr-only">{lines.join('. ')}</span>
      {saved.length > 0 && <NameGroup icon={Bookmark} names={saved} testId="setup-saved-names" />}
      {files.length > 0 && <NameGroup icon={FileText} names={files} testId="setup-file-names" />}
    </span>
  );
};
