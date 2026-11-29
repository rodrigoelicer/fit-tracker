import { G, Line, Path, Text as SvgText } from 'react-native-svg';

import { fontSize, useTheme } from '@/constants/theme';

import { axisGutter, ChartSurface } from './chart-surface';
import { formatMonthShort } from './month-label';
import { linearScale, monthTicks, nearestIndex, niceTicks } from './scale';

export interface BarSegment {
  value: number;
  fill: string;
  /** Contorno opcional, para que un tono claro se distinga del fondo. */
  stroke?: string;
}

export interface Bar {
  /** 'YYYY-MM-DD' */
  date: string;
  /** De abajo hacia arriba. */
  segments: readonly BarSegment[];
}

export interface BarChartProps {
  bars: readonly Bar[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  formatY: (value: number) => string;
  height?: number;
}

const PAD = { top: 12, right: 8, bottom: 24 };
const RADIUS = 4;

/** Rectángulo con las dos esquinas de arriba redondeadas (o sin redondeo si no es el segmento superior). */
export function barPath(x: number, y: number, w: number, h: number, round: boolean): string {
  const r = round ? Math.min(RADIUS, h, w / 2) : 0;
  if (r === 0) return `M${x},${y} H${x + w} V${y + h} H${x} Z`;
  return (
    `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} ` +
    `Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
  );
}

export function BarChart({ bars, selectedIndex, onSelect, formatY, height = 200 }: BarChartProps) {
  const { colors } = useTheme();
  const totals = bars.map((bar) => bar.segments.reduce((sum, s) => sum + s.value, 0));
  const { ticks, max } = niceTicks(0, Math.max(...totals), 3, true);
  const gutter = axisGutter(ticks.map(formatY));
  const plotBottom = height - PAD.bottom;

  const slotWidth = (width: number) => (width - PAD.right - gutter) / bars.length;
  const centers = (width: number) => {
    const slot = slotWidth(width);
    return bars.map((_, i) => gutter + slot * (i + 0.5));
  };

  return (
    <ChartSurface
      height={height}
      onTouchX={(touchX, width) => {
        const index = nearestIndex(centers(width), touchX);
        if (index >= 0) onSelect(index);
      }}>
      {(width) => {
        const xs = centers(width);
        const slot = slotWidth(width);
        const barWidth = Math.max(2, Math.min(slot * 0.7, 32));
        const y = linearScale(0, max, plotBottom, PAD.top);
        const labels = monthTicks(bars.map((b) => b.date), xs, 36);

        return (
          <G>
            {ticks.map((tick) => (
              <G key={tick}>
                <Line
                  x1={gutter}
                  x2={width - PAD.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke={colors.border}
                  strokeWidth={1}
                />
                <SvgText
                  x={gutter - 6}
                  y={y(tick) + 4}
                  fontSize={fontSize.caption}
                  fill={colors.textMuted}
                  textAnchor="end">
                  {formatY(tick)}
                </SvgText>
              </G>
            ))}
            {bars.map((bar, i) => {
              let acc = 0;
              const visible = bar.segments.filter((s) => s.value > 0);
              return (
                <G key={bar.date + i} opacity={i === selectedIndex ? 1 : 0.55}>
                  {visible.map((segment, k) => {
                    const top = y(acc + segment.value);
                    const bottom = y(acc);
                    acc += segment.value;
                    const isTop = k === visible.length - 1;
                    return (
                      <Path
                        key={k}
                        d={barPath(xs[i] - barWidth / 2, top, barWidth, Math.max(1, bottom - top), isTop)}
                        fill={segment.fill}
                        stroke={segment.stroke}
                        strokeWidth={segment.stroke ? 1.5 : 0}
                      />
                    );
                  })}
                </G>
              );
            })}
            {labels.map((tick) => (
              <SvgText
                key={tick.month}
                x={xs[tick.index]}
                y={height - 6}
                fontSize={fontSize.caption}
                fill={colors.textMuted}
                textAnchor="middle">
                {formatMonthShort(tick.month)}
              </SvgText>
            ))}
          </G>
        );
      }}
    </ChartSurface>
  );
}
