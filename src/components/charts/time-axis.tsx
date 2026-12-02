import { G, Line, Text as SvgText } from 'react-native-svg';

import { fontSize, useTheme } from '@/constants/theme';

import { formatMonthShort } from './month-label';
import { dayNumber, type TimeTick } from './scale';

/** Alto que ocupa el eje X: una fila con los meses (o los años) y otra, debajo, con el año. */
export const TIME_AXIS_HEIGHT = 40;

/** Las etiquetas no se centran más cerca que esto del borde, para que no se corten. */
const EDGE = 16;

export interface TimeAxisProps {
  ticks: readonly TimeTick[];
  /** Posición x de un día (días desde 1970, como `dayNumber`). */
  x: (day: number) => number;
  width: number;
  /** Alto total del gráfico: el eje va pegado abajo. */
  height: number;
}

/**
 * El eje X de los gráficos, que es de tiempo real: una marca por mes (con el año bajo la primera
 * de cada año) o, en periodos largos, una por año.
 */
export function TimeAxis({ ticks, x, width, height }: TimeAxisProps) {
  const { colors } = useTheme();
  const baseline = height - TIME_AXIS_HEIGHT;
  return (
    <G>
      {ticks.map((tick) => {
        const at = x(dayNumber(tick.date));
        const label = Math.min(Math.max(at, EDGE), width - EDGE);
        const year = tick.date.slice(0, 4);
        return (
          <G key={tick.date}>
            <Line x1={at} x2={at} y1={baseline} y2={baseline + 4} stroke={colors.border} strokeWidth={1} />
            <SvgText
              x={label}
              y={height - 22}
              fontSize={fontSize.caption}
              fontWeight={tick.yearly ? '600' : undefined}
              fill={tick.yearly ? colors.textSecondary : colors.textMuted}
              textAnchor="middle">
              {tick.yearly ? year : formatMonthShort(tick.date.slice(0, 7))}
            </SvgText>
            {tick.showYear ? (
              <SvgText
                x={label}
                y={height - 6}
                fontSize={fontSize.caption}
                fontWeight="600"
                fill={colors.textSecondary}
                textAnchor="middle">
                {year}
              </SvgText>
            ) : null}
          </G>
        );
      })}
    </G>
  );
}
