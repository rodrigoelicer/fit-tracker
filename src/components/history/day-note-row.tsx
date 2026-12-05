import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import type { DayNote } from '@/db/types';
import { formatDayShort } from '@/domain/dates';

/** Nota suelta de un día (lesión, viaje...): mismo lenguaje de fila que una sesión, pero con ícono. */
export function DayNoteRow({ note, onDelete }: { note: DayNote; onDelete: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onLongPress={onDelete}
      style={[styles.row, { borderBottomColor: colors.border }]}>
      <View style={styles.icon}>
        <Icon name="sticky_note_2" size={20} color="textMuted" />
      </View>
      <View style={styles.text}>
        <Txt variant="label">{note.text}</Txt>
        <Txt variant="caption" color="textMuted">
          {formatDayShort(note.date)}
        </Txt>
      </View>
      <IconButton
        icon="delete"
        label="Delete note"
        color="textMuted"
        size={touchTarget}
        onPress={onDelete}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // Mismo ancho que la fecha de una sesión, para que el texto quede en su columna.
  icon: { width: 40, alignItems: 'center' },
  text: { flex: 1, paddingVertical: spacing.sm },
});
