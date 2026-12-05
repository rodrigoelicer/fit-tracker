import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, spacing, touchTarget, useTheme } from '@/constants/theme';

import { Icon, type IconName } from './icon';
import { Txt } from './txt';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  /** Título chico arriba de la hoja (el nombre del ejercicio, por ejemplo). */
  title?: string;
  children: React.ReactNode;
}

/**
 * Hoja que sube desde abajo, encima de la pantalla, para lo que se usa de vez en cuando (ajustes de
 * un ejercicio, descartar la sesión). Se cierra tocando fuera o con "atrás".
 */
export function Sheet({ visible, onClose, title, children }: SheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable accessibilityLabel="Close" style={styles.backdrop} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg },
          ]}>
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          {title ? (
            <Txt variant="label" color="textSecondary" style={styles.title}>
              {title}
            </Txt>
          ) : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

export interface SheetActionProps {
  title: string;
  onPress: () => void;
  icon?: IconName;
  /** Borrar, descartar: en rojo. */
  destructive?: boolean;
  disabled?: boolean;
}

/** Una acción dentro de una hoja: fila a todo el ancho con ícono y texto. */
export function SheetAction({ title, onPress, icon, destructive, disabled }: SheetActionProps) {
  const color = destructive ? 'danger' : 'text';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed, disabled && styles.disabled]}>
      {icon ? <Icon name={icon} size={22} color={color} /> : null}
      <Txt variant="bodyStrong" color={color}>
        {title}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: spacing.md },
  title: { marginBottom: spacing.xs },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: touchTarget + 4,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.4 },
});
