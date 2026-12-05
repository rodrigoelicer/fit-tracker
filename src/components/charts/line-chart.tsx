import { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';

import { fontSize, useTheme } from '@/constants/theme';
import { axisGutter, ChartSurface } from './chart-surface';
import { TIME_AXIS_HEIGHT, TimeAxis } from './time-axis';
import {
  alignedStart,
  dayNumber,
  linearScale,
  linePath,
  nearestIndex,
  niceTicks,
  timeTicks,
} from './scale';

export interface LinePoint {
  /** 'YYYY-MM-DD'. El eje X es de tiempo real: los huecos sin entrenar se ven. */
  date: string;
  value: number;
}

export interface LineChartProps {
  points: readonly LinePoint[];
  /** Primer y último día del eje X ('YYYY-MM-DD'): el periodo completo, haya o no sesiones. */
  from: string;
  to: string;
  /**
   * Corre el inicio del eje a la marca anterior, para que se vea el año (o el mes) de la primera
   * sesión. Para el historial completo; en un periodo fijo el eje abarca exactamente el periodo.
   */
  alignStart?: boolean;
  selectedIndex: number;
  onSelect: (index: number) => void;
  /** Texto de las marcas del eje Y, con su unidad. */
  formatY: (value: number) => string;
  /** Color de la serie. */
  color: string;
  height?: number;
}

const PAD = { top: 12, right: 14, bottom: TIME_AXIS_HEIGHT };
/** Separación mínima entre dos marcas del eje X. */
const TICK_GAP = 44;

export function LineChart({
  points,
  from,
  to,
  alignStart = false,
  selectedIndex,
  onSelect,
  formatY,
  color,
  height = 216,
}: LineChartProps) {
  const { colors } = useTheme();
  const values = points.map((p) => p.value);
  const { ticks, min, max } = niceTicks(Math.min(...values), Math.max(...values));
  const gutter = axisGutter(ticks.map(formatY));
  const plotBottom = height - PAD.bottom;
  const left = gutter + 6;
  const plotWidth = (width: number) => width - PAD.right - left;
  const start = (width: number) =>
    alignStart ? alignedStart(from, to, plotWidth(width), TICK_GAP) : from;
  const scaleX = (width: number) =>
    linearScale(dayNumber(start(width)), dayNumber(to), left, width - PAD.right);
  const positions = (width: number) => points.map((p) => dayNumber(p.date)).map(scaleX(width));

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
        const path = linePath(points.map((p, i) => ({ date: p.date, x: xs[i], y: y(p.value) })));
        const labels = timeTicks(start(width), to, plotWidth(width), TICK_GAP);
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
            <TimeAxis ticks={labels} x={scaleX(width)} width={width} height={height} />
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
