import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';

import { useTheme } from '@/constants/theme';
import { fromExpo } from '@/db/expo-db';
import { DATABASE_NAME, migrate } from '@/db/schema';

export default function RootLayout() {
  const { colors, scheme } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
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
          <Stack.Screen name="session" options={{ title: 'Sesión' }} />
          <Stack.Screen
            name="exercise-picker"
            options={{ title: 'Agregar ejercicio', presentation: 'modal' }}
          />
          <Stack.Screen name="workout/[id]" options={{ title: 'Sesión' }} />
          <Stack.Screen name="exercise/[id]" options={{ title: 'Ejercicio' }} />
          <Stack.Screen name="settings/index" options={{ title: 'Ajustes' }} />
          <Stack.Screen name="settings/import-file" options={{ title: 'Importar archivo' }} />
        </Stack>
      </SQLiteProvider>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}
