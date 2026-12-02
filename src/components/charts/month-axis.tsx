import { G, Text as SvgText } from 'react-native-svg';

import { fontSize, useTheme } from '@/constants/theme';

import { formatMonthShort } from './month-label';
import type { MonthTick } from './scale';

/** Alto que ocupa el eje X: una fila con los meses y otra, debajo, con los años. */
export const MONTH_AXIS_HEIGHT = 40;

/** Las etiquetas no se centran más cerca que esto del borde, para que no se corten. */
const EDGE = 16;

export interface MonthAxisProps {
  ticks: readonly MonthTick[];
  /** Posición x de cada sesión, con los índices de `ticks`. */
  xs: readonly number[];
  width: number;
  /** Alto total del gráfico: el eje va pegado abajo. */
  height: number;
}

/** El eje X de los gráficos: el mes y, bajo la primera etiqueta de cada año, el año. */
export function MonthAxis({ ticks, xs, width, height }: MonthAxisProps) {
  const { colors } = useTheme();
  return (
    <G>
      {ticks.map((tick) => {
        const x = Math.min(Math.max(xs[tick.index], EDGE), width - EDGE);
        return (
          <G key={tick.month}>
            <SvgText
              x={x}
              y={height - 22}
              fontSize={fontSize.caption}
              fill={colors.textMuted}
              textAnchor="middle">
              {formatMonthShort(tick.month)}
            </SvgText>
            {tick.showYear ? (
              <SvgText
                x={x}
                y={height - 6}
                fontSize={fontSize.caption}
                fontWeight="600"
                fill={colors.textSecondary}
                textAnchor="middle">
                {tick.month.slice(0, 4)}
              </SvgText>
            ) : null}
          </G>
        );
      })}
    </G>
  );
}
