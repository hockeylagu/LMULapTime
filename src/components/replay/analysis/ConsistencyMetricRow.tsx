import { AlertTriangle } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ConsistencyMetricStat } from '../../../utils/cornerConsistency.js';
import { CHART_COLORS, LMU_COLORS, PACE_CHART_COLORS } from '../../../utils/themeColors.js';

export function consistencyClass(pct: number): string {
  if (pct <= 0.3) return 'text-lmu-gain';
  if (pct <= 0.8) return 'text-lmu-warn';
  return 'text-lmu-loss';
}

export function MetricChart({
  stat,
  unit,
  decimals,
  currentLapNumber,
  bestLapNumber,
  onSelectBaselineLap,
}: {
  stat: ConsistencyMetricStat;
  unit: string;
  decimals: number;
  currentLapNumber?: number;
  bestLapNumber?: number;
  onSelectBaselineLap?: (lapNumber: number) => void;
}) {
  const data = stat.samples.map(s => ({ lap: `L${s.lapNumber}`, value: Number(s.value.toFixed(decimals)), lapNumber: s.lapNumber }));

  return (
    <div className="h-28 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={LMU_COLORS.border} vertical={false} />
          <XAxis dataKey="lap" tick={{ fontSize: 10, fill: LMU_COLORS.muted }} axisLine={{ stroke: LMU_COLORS.border }} tickLine={false} />
          <YAxis
            tick={{ fontSize: 10, fill: LMU_COLORS.muted }}
            width={36}
            axisLine={false}
            tickLine={false}
            domain={['auto', 'auto']}
            tickFormatter={v => `${v}`}
          />
          <ReferenceLine y={stat.avg} stroke={LMU_COLORS.avgReference} strokeDasharray="4 4" />
          <Tooltip
            cursor={{ fill: CHART_COLORS.hoverBand }}
            contentStyle={{ background: LMU_COLORS.strip, border: `1px solid ${LMU_COLORS.border}`, borderRadius: 6, fontSize: 11 }}
            labelStyle={{ color: LMU_COLORS.muted }}
            itemStyle={{ color: LMU_COLORS.text }}
            formatter={(value: unknown) => [`${Number(value).toFixed(decimals)}${unit}`]}
          />
          <Bar dataKey="value" radius={[2, 2, 0, 0]} minPointSize={10} cursor={onSelectBaselineLap ? 'pointer' : 'default'}>
            {data.map(d => (
              <Cell
                key={d.lapNumber}
                data-testid={onSelectBaselineLap ? `baseline-bar-${d.lapNumber}` : undefined}
                fill={d.lapNumber === currentLapNumber ? PACE_CHART_COLORS.Alien : d.lapNumber === bestLapNumber ? PACE_CHART_COLORS.Good : PACE_CHART_COLORS.Midpack}
                cursor={onSelectBaselineLap ? 'pointer' : 'default'}
                aria-label={onSelectBaselineLap ? `Double-click to compare against lap ${d.lapNumber}` : undefined}
                tabIndex={onSelectBaselineLap ? 0 : undefined}
                role={onSelectBaselineLap ? 'button' : undefined}
                onDoubleClick={() => onSelectBaselineLap?.(d.lapNumber)}
                onKeyDown={(e) => {
                  if (!onSelectBaselineLap) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectBaselineLap(d.lapNumber);
                  }
                }}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MetricRow({
  label,
  stat,
  unit,
  decimals,
  isExpanded,
  onToggle,
  currentLapNumber,
  bestLapNumber,
  onSelectBaselineLap,
}: {
  label: string;
  stat: ConsistencyMetricStat | null;
  unit: string;
  decimals: number;
  isExpanded: boolean;
  onToggle: () => void;
  currentLapNumber?: number;
  bestLapNumber?: number;
  onSelectBaselineLap?: (lapNumber: number) => void;
}) {
  return (
    <>
      <tr
        className={`border-t border-lmu-border/40 hover:bg-lmu-card/50 transition-colors ${stat ? 'cursor-pointer' : ''} ${isExpanded ? 'bg-lmu-accent/10' : ''}`}
        onClick={() => stat && onToggle()}
      >
        <td className="px-2 py-1.5 font-bold text-lmu-text">{label}</td>
        <td className="px-2 py-1.5 text-right text-lmu-gain">{stat && stat.min !== null ? `${stat.min.toFixed(decimals)}${unit}` : '–'}</td>
        <td className="px-2 py-1.5 text-right text-lmu-text">{stat ? `${stat.avg.toFixed(decimals)}${unit}` : '–'}</td>
        <td className="px-2 py-1.5 text-right text-lmu-loss">{stat && stat.max !== null ? `${stat.max.toFixed(decimals)}${unit}` : '–'}</td>
        <td className="px-2 py-1.5 text-right text-lmu-text">{stat ? `±${stat.stdDev.toFixed(decimals)}${unit}` : '–'}</td>
        <td className={`px-2 py-1.5 text-right font-bold ${stat ? consistencyClass(stat.consistencyPct) : 'text-lmu-muted'}`}>
          {stat ? `${stat.consistencyPct.toFixed(1)}%` : '–'}
        </td>
      </tr>
      {isExpanded && stat && (
        <tr className="bg-lmu-card/20">
          <td colSpan={6} className="px-2 py-2">
            <MetricChart stat={stat} unit={unit} decimals={decimals} currentLapNumber={currentLapNumber} bestLapNumber={bestLapNumber} onSelectBaselineLap={onSelectBaselineLap} />
          </td>
        </tr>
      )}
    </>
  );
}

export function LeastConsistentBadge({
  label,
  stdDevSec,
  consistencyPct,
}: {
  label: string;
  stdDevSec: number;
  consistencyPct: number;
}) {
  return (
    <div className="m-3 mb-0 p-2.5 rounded-lg bg-lmu-warn-strong/10 border border-lmu-warn-strong/30 text-[11px] text-lmu-warn-soft flex items-start gap-2 shrink-0">
      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
      <span>
        <span className="font-bold">{label}</span> is your least consistent section
        (±{stdDevSec.toFixed(3)}s, {consistencyPct.toFixed(1)}% variance)
      </span>
    </div>
  );
}
