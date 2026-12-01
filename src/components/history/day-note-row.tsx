import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';
import type { DayNote } from '@/db/types';
import { formatDayShort } from '@/domain/dates';

/** Nota suelta de un día (lesión, viaje...): una fila más discreta que una sesión. */
export function DayNoteRow({ note, onDelete }: { note: DayNote; onDelete: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onLongPress={onDelete}
      style={[styles.row, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
      <Icon name="sticky_note_2" size={20} color="textMuted" />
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
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    minHeight: touchTarget,
  },
  text: { flex: 1, paddingVertical: spacing.sm },
});
