import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing, useTheme } from '@/constants/theme';

import { Txt } from './txt';

export interface ScreenProps {
  children: React.ReactNode;
  /**
   * Título grande dentro de la pantalla. Úsalo en las pestañas, que no tienen barra superior nativa;
   * las pantallas apiladas ponen su título con `<Stack.Screen options={{ title }} />`.
   */
  title?: string;
  /** Elemento a la derecha del título (por ejemplo un botón de ajustes). */
  titleRight?: React.ReactNode;
  /** false para pantallas que traen su propia lista con scroll (FlatList, SectionList). */
  scroll?: boolean;
  /** Barra fija abajo, fuera del scroll (acción principal, temporizador). */
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}

/** Contenedor de toda pantalla: fondo, márgenes, zona segura y scroll. */
export function Screen({
  children,
  title,
  titleRight,
  scroll = true,
  footer,
  contentStyle,
}: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // Solo las pestañas (las que pasan `title`) quedan bajo la barra de estado. En la versión web,
  // que se usa solo para revisar pantallas, las pestañas flotan arriba y hay que dejarles espacio.
  const webTabsOffset = Platform.OS === 'web' ? 64 : 0;
  const paddingTop = title ? insets.top + spacing.lg + webTabsOffset : spacing.lg;

  const header = title ? (
    <View style={styles.header}>
      <Txt variant="title" style={styles.headerTitle}>
        {title}
      </Txt>
      {titleRight}
    </View>
  ) : null;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop }, contentStyle]}
          keyboardShouldPersistTaps="handled">
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill, { paddingTop }, contentStyle]}>
          {header}
          {children}
        </View>
      )}
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingBottom: insets.bottom + spacing.md,
            },
          ]}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTitle: { flexShrink: 1 },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
