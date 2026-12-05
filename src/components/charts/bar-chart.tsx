import { G, Line, Path, Text as SvgText } from 'react-native-svg';

import { fontSize, useTheme } from '@/constants/theme';

import { axisGutter, ChartSurface } from './chart-surface';
import { TIME_AXIS_HEIGHT, TimeAxis } from './time-axis';
import {
  alignedStart,
  BAR_MAX,
  barWidthFor,
  dayNumber,
  linearScale,
  nearestIndex,
  niceTicks,
  timeTicks,
} from './scale';

export interface BarSegment {
  value: number;
  fill: string;
}

export interface Bar {
  /** 'YYYY-MM-DD' */
  date: string;
  /** De abajo hacia arriba. */
  segments: readonly BarSegment[];
}

export interface BarChartProps {
  bars: readonly Bar[];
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
  formatY: (value: number) => string;
  height?: number;
}

const PAD = { top: 12, right: 8, bottom: TIME_AXIS_HEIGHT };
const RADIUS = 4;
/** Separación mínima entre dos marcas del eje X. */
const TICK_GAP = 44;
/** Margen a cada lado del eje, para que una barra en el primer o el último día no se salga. */
const INSET = BAR_MAX / 2;

/** Rectángulo con las dos esquinas de arriba redondeadas (o sin redondeo si no es el segmento superior). */
export function barPath(x: number, y: number, w: number, h: number, round: boolean): string {
  const r = round ? Math.min(RADIUS, h, w / 2) : 0;
  if (r === 0) return `M${x},${y} H${x + w} V${y + h} H${x} Z`;
  return (
    `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} ` +
    `Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
  );
}

export function BarChart({
  bars,
  from,
  to,
  alignStart = false,
  selectedIndex,
  onSelect,
  formatY,
  height = 216,
}: BarChartProps) {
  const { colors } = useTheme();
  const totals = bars.map((bar) => bar.segments.reduce((sum, s) => sum + s.value, 0));
  const { ticks, max } = niceTicks(0, Math.max(...totals), 3, true);
  const gutter = axisGutter(ticks.map(formatY));
  const plotBottom = height - PAD.bottom;

  // El eje X es de tiempo real: cada barra va en su fecha, y los tramos sin entrenar quedan vacíos.
  const left = gutter + INSET;
  const right = (width: number) => width - PAD.right - INSET;
  const start = (width: number) =>
    alignStart ? alignedStart(from, to, right(width) - left, TICK_GAP) : from;
  const scaleX = (width: number) =>
    linearScale(dayNumber(start(width)), dayNumber(to), left, right(width));
  const centers = (width: number) => bars.map((bar) => dayNumber(bar.date)).map(scaleX(width));

  return (
    <ChartSurface
      height={height}
      onTouchX={(touchX, width) => {
        const index = nearestIndex(centers(width), touchX);
        if (index >= 0) onSelect(index);
      }}>
      {(width) => {
        const xs = centers(width);
        const barWidth = barWidthFor(xs);
        const y = linearScale(0, max, plotBottom, PAD.top);
        const labels = timeTicks(start(width), to, right(width) - left, TICK_GAP);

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
            {/* La barra elegida se marca con una línea punteada detrás, como en el gráfico de línea:
                atenuar las demás confundía su color con el tono claro de las reps con banda. */}
            {bars[selectedIndex] ? (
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
            {bars.map((bar, i) => {
              let acc = 0;
              const visible = bar.segments.filter((s) => s.value > 0);
              return (
                <G key={bar.date + i}>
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
                      />
                    );
                  })}
                </G>
              );
            })}
            <TimeAxis ticks={labels} x={scaleX(width)} width={width} height={height} />
          </G>
        );
      }}
    </ChartSurface>
  );
}
