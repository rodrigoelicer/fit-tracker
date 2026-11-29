import { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';

import { fontSize, useTheme } from '@/constants/theme';
import { formatMonthShort } from './month-label';

import { axisGutter, ChartSurface } from './chart-surface';
import { dayNumber, linearScale, monthTicks, nearestIndex, niceTicks } from './scale';

export interface LinePoint {
  /** 'YYYY-MM-DD'. El eje X es de tiempo real: los huecos sin entrenar se ven. */
  date: string;
  value: number;
}

export interface LineChartProps {
  points: readonly LinePoint[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  /** Texto de las marcas del eje Y, con su unidad. */
  formatY: (value: number) => string;
  /** Color de la serie. */
  color: string;
  height?: number;
}

const PAD = { top: 12, right: 14, bottom: 24 };

export function LineChart({ points, selectedIndex, onSelect, formatY, color, height = 200 }: LineChartProps) {
  const { colors } = useTheme();
  const values = points.map((p) => p.value);
  const { ticks, min, max } = niceTicks(Math.min(...values), Math.max(...values));
  const gutter = axisGutter(ticks.map(formatY));
  const plotBottom = height - PAD.bottom;
  const positions = (width: number) => {
    const days = points.map((p) => dayNumber(p.date));
    return days.map(linearScale(days[0], days[days.length - 1], gutter + 6, width - PAD.right));
  };

  return (
    <ChartSurface
      height={height}
      onTouchX={(touchX, width) => {
        const index = nearestIndex(positions(width), touchX);
        if (index >= 0) onSelect(index);
      }}>
      {(width) => {
        const xs = positions(width);
        const y = linearScale(min, max, plotBottom, PAD.top);
        const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xs[i]},${y(p.value)}`).join(' ');
        const labels = monthTicks(points.map((p) => p.date), xs, 36);
        const selected = points[selectedIndex];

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
            {selected ? (
              <Line
                x1={xs[selectedIndex]}
                x2={xs[selectedIndex]}
                y1={PAD.top}
                y2={plotBottom}
                stroke={colors.textMuted}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ) : null}
            <Path d={path} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {points.map((p, i) => (
              <Circle
                key={p.date + i}
                cx={xs[i]}
                cy={y(p.value)}
                r={i === selectedIndex ? 6 : 3.5}
                fill={color}
                stroke={colors.surface}
                strokeWidth={2}
              />
            ))}
          </G>
        );
      }}
    </ChartSurface>
  );
}
