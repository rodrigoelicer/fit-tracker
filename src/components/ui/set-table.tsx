import { Pressable, StyleSheet, View } from 'react-native';

import type { SetColumn } from '@/components/session/set-columns';
import { spacing, touchTarget } from '@/constants/theme';
import type { SetValues } from '@/db/types';

import { Txt } from './txt';

const NUMBER_WIDTH = 36;
/** Cabe la marca PR junto al ✓ de una serie hecha. */
const TRAILING_WIDTH = 52;

/** Encabezado de la tabla de series: "Set", y el nombre de cada columna. */
export function SetTableHeader({ columns }: { columns: readonly SetColumn[] }) {
  return (
    <View style={[styles.row, styles.header]}>
      <Txt variant="caption" color="textMuted" style={styles.number}>
        Set
      </Txt>
      {columns.map((column) => (
        <Txt key={column.key} variant="caption" color="textMuted" style={styles.cell}>
          {column.label}
        </Txt>
      ))}
      <View style={styles.trailing} />
    </View>
  );
}

export interface SetTableRowProps {
  /** Número de la serie, desde 1. */
  number: number;
  set: SetValues;
  columns: readonly SetColumn[];
  /** Una serie hecha va en el color del texto; una planificada, en gris. */
  done: boolean;
  /** Lo que va al final de la fila: el ✓, la marca de récord. */
  trailing?: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
}

/** Una serie como fila de la tabla, con cada valor bajo su columna. */
export function SetTableRow({
  number,
  set,
  columns,
  done,
  trailing,
  onPress,
  onLongPress,
  accessibilityLabel,
}: SetTableRowProps) {
  const content = (
    <>
      <Txt variant="label" color="textMuted" tabular style={styles.number}>
        {number}
      </Txt>
      {columns.map((column) => (
        <Txt
          key={column.key}
          variant={done ? 'bodyStrong' : 'body'}
          color={done ? 'text' : 'textMuted'}
          tabular
          style={styles.cell}>
          {column.value(set)}
        </Txt>
      ))}
      <View style={styles.trailing}>{trailing}</View>
    </>
  );
  if (!onPress && !onLongPress) return <View style={[styles.row, styles.body]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, styles.body, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  header: { minHeight: 24 },
  body: { minHeight: touchTarget - 4 },
  number: { width: NUMBER_WIDTH },
  cell: { flex: 1 },
  trailing: {
    width: TRAILING_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  pressed: { opacity: 0.6 },
});
