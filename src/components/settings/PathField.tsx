import React from 'react';
import { AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react';
import { FOCUS_RING } from '../common/buttonStyles.js';
import { FIELD_LABEL } from '../common/labelStyles.js';

export interface PathFieldProps {
  id: string;
  /** Short caption; the longer explanation goes in `help`. */
  label: string;
  help: string;
  value: string;
  onChange: (value: string) => void;
  icon: React.ReactNode;
  /** The path the server is using now, and whether it found it. */
  savedValue?: string;
  exists?: boolean;
  /** The app works without this folder: not finding it is no warning. */
  optional?: boolean;
  placeholder?: string;
  /** Free text (a driver name) rather than a folder path. */
  plain?: boolean;
  /** Why the typed value cannot be used. Shown under the field; the typed value is left as it is. */
  error?: string;
  maxLength?: number;
}

/** One labelled input. A folder shows a single status: Detected, Not found, or edited and waiting to be saved. */
export const PathField: React.FC<PathFieldProps> = ({
  id,
  label,
  help,
  value,
  onChange,
  icon,
  savedValue,
  exists,
  optional = false,
  placeholder,
  plain = false,
  error,
  maxLength,
}) => {
  const errorId = `${id}-error`;
  const isEdited = !plain && !!savedValue && value.trim() !== savedValue.trim();
  const showStatus = !plain && !isEdited;
  const found = exists === true;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-1.5 min-h-5">
        <label htmlFor={id} className={FIELD_LABEL}>
          {label}
        </label>
        {showStatus && (
          <span className={`inline-flex items-center gap-1 text-xs font-semibold ${found ? 'text-lmu-gain' : optional ? 'text-lmu-muted' : 'text-lmu-warn'}`}>
            {found ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : !optional && <AlertCircle className="w-4 h-4" aria-hidden="true" />}
            {found ? 'Detected' : optional ? 'Not found (optional)' : 'Not found'}
          </span>
        )}
        {isEdited && (
          <span className="inline-flex items-center gap-2 text-xs text-lmu-muted">
            Changed, save to check
            <button
              type="button"
              onClick={() => onChange(savedValue ?? '')}
              className={`inline-flex items-center gap-1 font-semibold text-lmu-text-soft hover:text-lmu-text cursor-pointer ${FOCUS_RING}`}
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset
              <span className="sr-only"> {label} to the saved path</span>
            </button>
          </span>
        )}
      </div>
      <div className="relative">
        <span className="absolute left-3.5 top-3 text-lmu-muted pointer-events-none">{icon}</span>
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          maxLength={maxLength}
          title={value || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`w-full min-w-0 bg-lmu-bg border rounded-xl pl-10 pr-4 py-2.5 text-sm text-lmu-text ${error ? 'border-lmu-loss' : 'border-lmu-border'} ${FOCUS_RING} ${plain ? 'font-sans' : 'font-mono'}`}
        />
      </div>
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-xs font-semibold text-lmu-loss mt-1.5 break-words min-w-0">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{error}</span>
        </p>
      )}
      <p className="text-[11px] text-lmu-muted mt-1 break-words">{help}</p>
    </div>
  );
};
