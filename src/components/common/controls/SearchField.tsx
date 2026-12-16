import { Search, X } from 'lucide-react';
import { FOCUS_RING } from '../buttonStyles.js';

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** The field's name for screen readers. */
  label: string;
  /** The field's width in its row. */
  className?: string;
}

/**
 * Every free-text filter (DESIGN.md, Segmented controls): a 36px `lmu-bg` field with a hairline and 12px radius, the
 * search glass inside on the left and a clear control once something is typed.
 */
export const SearchField: React.FC<SearchFieldProps> = ({ value, onChange, placeholder, label, className = '' }) => (
  <div className={`relative ${className}`}>
    <Search className="w-3.5 h-3.5 text-lmu-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
    <input type="text" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} aria-label={label}
      className={`w-full h-9 bg-lmu-bg border border-lmu-border rounded-xl pl-9 pr-8 text-xs text-lmu-text placeholder-lmu-muted ${FOCUS_RING}`} />
    {value && (
      <button type="button" onClick={() => onChange('')} title="Clear search" aria-label="Clear search"
        className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-lmu-muted hover:text-lmu-text cursor-pointer ${FOCUS_RING}`}>
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    )}
  </div>
);
