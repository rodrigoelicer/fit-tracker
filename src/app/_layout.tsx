import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';

import { numberFont, useTheme } from '@/constants/theme';
import { fromExpo } from '@/db/expo-db';
import { DATABASE_NAME, migrate } from '@/db/schema';
import { applyThemePreference } from '@/services/appearance';

// Antes de dibujar nada, para que la app no parta en claro y cambie a oscuro a la vista.
applyThemePreference();
// La pantalla de arranque se queda hasta que cargue la fuente de los números: si no, el reloj y los
// contadores se verían un instante con otra fuente y saltarían de tamaño.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const { colors, scheme } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;

  // El fondo de la ventana de Android sigue el modo del sistema, no el tema elegido en Settings.
  // Al abrir otra pantalla, la nueva entra deslizándose y deja a la vista ese fondo: con el
  // teléfono en claro y la app en oscuro, se veía una franja blanca a la derecha.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  // Solo la cara que se usa (600), no toda la familia. Si falla, la app sigue con la fuente del
  // sistema en vez de quedarse en la pantalla de arranque.
  const [fontLoaded, fontError] = useFonts({ [numberFont]: BarlowCondensed_600SemiBold });
  const ready = fontLoaded || fontError !== null;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;

  const navigationTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
    },
  };

  return (
    <ThemeProvider value={navigationTheme}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={(db) => migrate(fromExpo(db))}>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.background },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="session" options={{ title: 'Workout' }} />
          <Stack.Screen
            name="exercise-picker"
            options={{ title: 'Add exercise', presentation: 'modal' }}
          />
          <Stack.Screen name="workout/[id]" options={{ title: 'Workout' }} />
          <Stack.Screen name="exercise/[id]" options={{ title: 'Exercise' }} />
          <Stack.Screen name="exercise/new" options={{ title: 'New exercise' }} />
          <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
          <Stack.Screen name="settings/import-file" options={{ title: 'Import file' }} />
        </Stack>
      </SQLiteProvider>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}
