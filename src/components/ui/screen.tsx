import { usePathname } from 'expo-router';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RestTimerMini } from '@/components/session/rest-timer-mini';
import { spacing, useTheme } from '@/constants/theme';
import { useHasRestTimer } from '@/services/rest-timer';

import { Txt } from './txt';

/** El scroll de una pantalla, tal como lo entrega `scrollRef` (tiene `scrollTo`). */
export type ScreenScrollView = React.ComponentRef<typeof ScrollView>;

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
  /**
   * Barra fija abajo, fuera del scroll (acción principal, temporizador). Sin ella, mientras corre un
   * descanso va ahí la versión chica del temporizador.
   */
  footer?: React.ReactNode;
  /**
   * Franja fija arriba, fuera del scroll (bajo la barra superior nativa en las pantallas apiladas):
   * por ejemplo el avance de la sesión.
   */
  top?: React.ReactNode;
  /** Referencia al scroll de la pantalla, para desplazarlo desde afuera (`scrollTo`). */
  scrollRef?: React.RefObject<ScreenScrollView | null>;
  contentStyle?: StyleProp<ViewStyle>;
}

/** Pantallas que muestran el descanso a su manera (la sesión) o están encima de ella. */
const SCREENS_WITHOUT_REST_MINI = new Set(['/session', '/exercise-picker']);

/** Contenedor de toda pantalla: fondo, márgenes, zona segura y scroll. */
export function Screen({
  children,
  title,
  titleRight,
  scroll = true,
  footer: ownFooter,
  top,
  scrollRef,
  contentStyle,
}: ScreenProps) {
  const { colors } = useTheme();
  const hasRestTimer = useHasRestTimer();
  const pathname = usePathname();
  const footer =
    ownFooter ??
    (hasRestTimer && !SCREENS_WITHOUT_REST_MINI.has(pathname) ? <RestTimerMini /> : undefined);
  const insets = useSafeAreaInsets();
  // Con el teclado abierto, Android informa su alto como margen inferior. De subir el contenido ya
  // se encarga KeyboardAvoidingView (más abajo); si además se sumara ese margen, subiría el doble.
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const bottomInset = keyboardVisible ? 0 : insets.bottom;
  // Solo las pestañas (las que pasan `title`) quedan bajo la barra de estado. En la versión web,
  // que se usa solo para revisar pantallas, las pestañas flotan arriba y hay que dejarles espacio.
  const webTabsOffset = Platform.OS === 'web' ? 64 : 0;
  const paddingTop = title ? insets.top + spacing.lg + webTabsOffset : spacing.lg;
  // Android dibuja de borde a borde: sin barra fija abajo, el final del contenido quedaría bajo la
  // barra de navegación del sistema. En las pestañas ese espacio ya lo deja la barra de pestañas.
  const paddingBottom = spacing.xxl + (title || footer ? 0 : bottomInset);
  // Alto de la barra superior nativa (0 en las pestañas, que no tienen).
  const headerHeight = useContext(HeaderHeightContext) ?? 0;

  const header = title ? (
    <View style={styles.header}>
      <Txt variant="title" style={styles.headerTitle}>
        {title}
      </Txt>
      {titleRight}
    </View>
  ) : null;

  return (
    // En Android la app se dibuja de borde a borde y la ventana ya no se achica cuando aparece el
    // teclado: sin esto, el teclado taparía los campos y la barra fija de abajo.
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={[styles.root, { backgroundColor: colors.background }]}>
      {top}
      {scroll ? (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, { paddingTop, paddingBottom }, contentStyle]}
          keyboardShouldPersistTaps="handled">
          {header}
          {children}
        </ScrollView>
      ) : (
        // Sin relleno abajo: la lista que va adentro llega hasta el borde y pone el suyo.
        <View style={[styles.content, styles.fill, { paddingTop }, contentStyle]}>
          {header}
          {children}
        </View>
      )}
      {/* Las pestañas no tienen barra superior: sin este fondo, lo que se desplaza pasa por detrás
          de la hora y los íconos de la barra de estado. */}
      {title ? (
        <View
          pointerEvents="none"
          style={[styles.statusBar, { height: insets.top, backgroundColor: colors.background }]}
        />
      ) : null}
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              // En las pestañas la barra de pestañas ya queda debajo, sobre la del sistema.
              paddingBottom: (title ? 0 : bottomInset) + spacing.md,
            },
          ]}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0 },
  fill: { flex: 1 },
  content: {
    paddingHorizontal: spacing.lg,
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
