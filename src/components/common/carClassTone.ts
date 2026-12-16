/**
 * A car class's colour, the one source for every place that shows it: the class badge, the race map and tower, the Cars
 * page. Each class is one hue family; the strings are written out whole so Tailwind finds them.
 */
export interface CarClassTone {
  fill: string;
  stroke: string;
  text: string;
  bar: string;
  /** The text and bar of a car out of the race or in the pits: the family's low-chroma `faded` step, not an opacity fade. */
  textFaded: string;
  barFaded: string;
  /** The same hue as a colour value, for charts and the minimap's dots. */
  hex: string;
  /** The badge: its hairline, its fill, and its unselected filter look (low chroma, full colour back on hover). */
  border: string;
  bg: string;
  faded: string;
}

const LMP2: CarClassTone = {
  fill: 'fill-lmu-info', stroke: 'stroke-lmu-info', text: 'text-lmu-info', bar: 'bg-lmu-info', textFaded: 'text-lmu-info-faded', barFaded: 'bg-lmu-info-faded', hex: '#38BDF8',
  border: 'border-lmu-info-strong/90', bg: 'bg-lmu-info-deep/40',
  faded: 'border-lmu-info-strong/30 text-lmu-info-faded bg-transparent hover:border-lmu-info-strong/90 hover:text-lmu-info hover:bg-lmu-info-deep/40',
};

const TONES: Record<string, CarClassTone> = {
  Hyper: {
    fill: 'fill-lmu-loss', stroke: 'stroke-lmu-loss', text: 'text-lmu-loss', bar: 'bg-lmu-loss', textFaded: 'text-lmu-loss-faded', barFaded: 'bg-lmu-loss-faded', hex: '#FB7185',
    border: 'border-lmu-loss-strong/90', bg: 'bg-lmu-loss-deep/40',
    faded: 'border-lmu-loss-strong/30 text-lmu-loss-faded bg-transparent hover:border-lmu-loss-strong/90 hover:text-lmu-loss hover:bg-lmu-loss-deep/40',
  },
  LMP2,
  LMP2_ELMS: LMP2,
  LMP3: {
    fill: 'fill-lmu-purple', stroke: 'stroke-lmu-purple', text: 'text-lmu-purple', bar: 'bg-lmu-purple', textFaded: 'text-lmu-purple-faded', barFaded: 'bg-lmu-purple-faded', hex: '#C084FC',
    border: 'border-lmu-purple-strong/90', bg: 'bg-lmu-purple-deep/40',
    faded: 'border-lmu-purple-strong/30 text-lmu-purple-faded bg-transparent hover:border-lmu-purple-strong/90 hover:text-lmu-purple hover:bg-lmu-purple-deep/40',
  },
  GT3: {
    fill: 'fill-lmu-gain', stroke: 'stroke-lmu-gain', text: 'text-lmu-gain', bar: 'bg-lmu-gain', textFaded: 'text-lmu-gain-faded', barFaded: 'bg-lmu-gain-faded', hex: '#34D399',
    border: 'border-lmu-gain-strong/90', bg: 'bg-lmu-gain-deep/40',
    faded: 'border-lmu-gain-strong/30 text-lmu-gain-faded bg-transparent hover:border-lmu-gain-strong/90 hover:text-lmu-gain hover:bg-lmu-gain-deep/40',
  },
  GTE: {
    fill: 'fill-lmu-warn', stroke: 'stroke-lmu-warn', text: 'text-lmu-warn', bar: 'bg-lmu-warn', textFaded: 'text-lmu-warn-faded', barFaded: 'bg-lmu-warn-faded', hex: '#FCD34D',
    border: 'border-lmu-warn-strong/90', bg: 'bg-lmu-warn-deep/40',
    faded: 'border-lmu-warn-strong/30 text-lmu-warn-faded bg-transparent hover:border-lmu-warn-strong/90 hover:text-lmu-warn hover:bg-lmu-warn-deep/40',
  },
  Innovative: {
    fill: 'fill-lmu-gray-soft', stroke: 'stroke-lmu-gray-soft', text: 'text-lmu-gray-soft', bar: 'bg-lmu-gray-soft', textFaded: 'text-lmu-gray-faded', barFaded: 'bg-lmu-gray-faded', hex: '#D4D4D4',
    border: 'border-lmu-gray-strong/90', bg: 'bg-lmu-gray-deep/60',
    faded: 'border-lmu-gray-strong/30 text-lmu-gray-faded bg-transparent hover:border-lmu-gray-strong/90 hover:text-lmu-gray-soft hover:bg-lmu-gray-deep/60',
  },
};

/** A class the app does not know (a custom one): neutral. */
const UNKNOWN: CarClassTone = {
  fill: 'fill-lmu-muted', stroke: 'stroke-lmu-muted', text: 'text-lmu-muted', bar: 'bg-lmu-muted', textFaded: 'text-lmu-faint', barFaded: 'bg-lmu-faint', hex: '#8D99AE',
  border: 'border-lmu-rule', bg: 'bg-lmu-card/60', faded: 'border-lmu-border text-lmu-faint bg-transparent hover:border-lmu-rule hover:text-lmu-text-soft',
};

export const carClassTone = (carClass?: string | null): CarClassTone => (Object.hasOwn(TONES, carClass ?? '') ? TONES[carClass!] : UNKNOWN);
