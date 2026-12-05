import { Chips } from '@/components/ui/chips';

import { CHART_RANGES, type ChartRange } from './chart-range';

export interface RangePickerProps {
  value: ChartRange;
  onChange: (range: ChartRange) => void;
}

/** Los botones de periodo (3M, 1Y, All) del gráfico de un ejercicio y del mapa de constancia. */
export function RangePicker({ value, onChange }: RangePickerProps) {
  return <Chips options={CHART_RANGES} value={value} onChange={onChange} label="Period" wrap={false} />;
}
