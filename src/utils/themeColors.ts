/**
 * Central theme color definitions for Le Mans Ultimate (LMU) Lap Time Analyzer.
 * Synchronized with Tailwind CSS theme tokens (src/index.css @theme).
 */

export const LMU_COLORS = {
  bg: '#0B0E14',
  card: '#151A23',
  cardHover: '#1A202C',
  border: '#232A36',
  accent: '#DC3441',
  accentText: '#FF4D55',
  sector1: '#FFB703',
  sector2: '#219EBC',
  sector3: '#2A9D8F',
  /** The improvement chart's true-pace line (top 3 average). */
  truePace: '#219EBC',
  /** The improvement chart's moving-average line. */
  movingAvg: '#FFB703',
  /** The improvement chart's session-average line. */
  sessionAvg: '#8ECAE6',
  /** The improvement chart's pace consistency line. */
  consistency: '#2A9D8F',
  /** The reference line at a stat's average. */
  avgReference: '#FFB703',
  /** The track-surface bank profile. */
  bank: '#FFB703',
  /** The baseline lap in a sector comparison. */
  baseLap: '#FFB703',
  personalBest: '#FFB703',
  sessionBest: '#75B9F5',
  text: '#F8F9FA',
  muted: '#8D99AE',
  faint: '#7F8BA1',
  dark: '#080A0F',
  surface: '#080C14',
  strip: '#0A0E17',
  badge: '#070C18',
  deep: '#060910',
} as const;

export const SECTOR_COLORS = {
  s1: LMU_COLORS.sector1,
  s2: LMU_COLORS.sector2,
  s3: LMU_COLORS.sector3,
} as const;

export const PACE_CHART_COLORS = {
  Alien: '#A855F7',
  Competitive: '#F59E0B',
  Good: '#10B981',
  Midpack: '#38BDF8',
  'Tail-ender': '#F97316',
  Offline: '#A1A1AA',
} as const;

export const CHART_COLORS = {
  grid: LMU_COLORS.border,
  axis: LMU_COLORS.muted,
  white: '#FFFFFF',
  black: '#000000',
  /** The band behind a hovered bar group: one tonal step over the panel, never a light block. */
  hoverBand: 'rgba(255,255,255,0.05)',
} as const;

/** Shared Recharts vertical hover guide line for line and area charts. */
export const CHART_HOVER_CURSOR = { stroke: LMU_COLORS.muted, strokeDasharray: '3 3' } as const;

/** Shared Recharts tooltip wrapper style so tooltips always paint above legends and nearby overlays. */
export const CHART_TOOLTIP_WRAPPER_STYLE = { zIndex: 20 } as const;

/** Shared surface classes for custom chart tooltips across all pages. */
export const CHART_TOOLTIP_SURFACE = 'bg-lmu-card/95 backdrop-blur border border-lmu-border rounded-xl shadow-xl text-xs';

export const TELEMETRY_COLORS = {
  primary: '#38BDF8',
  baseline: '#F59E0B',
  throttle: '#10B981',
  brake: '#EF4444',
  steer: '#818CF8',
  rpm: '#C084FC',
  gear: '#F59E0B',
  gain: '#10B981',
  loss: '#EF4444',
  neutral: '#475569',
  understeer: '#38BDF8',
  oversteer: '#F59E0B',
  tireScrub: '#F43F5E',
  brakeTemp: '#FB923C',
  lateralOffset: '#2DD4BF',
  slipAngle: '#A78BFA',
  yawRate: '#22D3EE',
  fuel: '#10B981',
  /** The driver's steering force (blue-400, the lmu-azure family). */
  steerForce: '#60A5FA',
} as const;

export const WHEEL_CORNER_COLORS = {
  fl: '#06B6D4',
  fr: '#3B82F6',
  rl: '#F59E0B',
  rr: '#F43F5E',
} as const;

export const MAP_COLORS = {
  carBody: '#E2DED5',
  roadSurface: '#0C121E',
  roadBorder: '#1A2234',
  physicalRoadSurface: '#253448',
  kerbSurface: '#64748B',
  raisedKerbSurface: '#9C8664',
  runoffSurface: '#30343A',
  apronSurface: '#3B3456',
  gravelSurface: '#4B4336',
  grassSurface: '#1E3328',
  pitSurface: '#34404E',
  outerRoadSurface: '#1B2533',
  centerline: '#94A3B8',
  trackBoundary: '#475569',
  minimapBorder: '#1E293B',
  markerBg: '#090D16',
  markerDotBase: '#060912',
  markerUnselected: '#0F172A',
  markerDimmed: '#64748B',
  markerMuted: '#94A3B8',
  digitalMarkerTick: '#0284C7',
  referenceMarkerTick: '#D97706',
  apex: '#F43F5E',
  apexText: '#FB7185',
  minSpeed: '#38BDF8',
  baselineBrake: '#F87171',
  baselineThrottle: '#4ADE80',
  baselineMinSpeed: '#7DD3FC',
  gripLost: '#FB7185',
  gripLimit: '#34D399',
  gripBuilding: '#22D3EE',
  /** The car's g-load between 1.4 g and 2.2 g (amber-400). */
  gLoadHigh: '#FBBF24',
} as const;

/** Quantized racing-line speed gradient stops, expressed as RGB for interpolation. */
export const SPEED_GRADIENT_STOPS: Array<[number, [number, number, number]]> = [
  [0, [2, 132, 199]],     // apex/slow
  [0.35, [16, 185, 129]], // mid
  [0.65, [245, 158, 11]], // high
  [1, [192, 38, 211]],    // top speed
];

export const COMPARE_LAP_COLORS = [
  '#FFB703',
  '#219EBC',
  '#2A9D8F',
  LMU_COLORS.accent,
  '#8B5CF6',
] as const;
