import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SettingsRow } from '@/components/history/settings-row';
import { Card } from '@/components/ui/card';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { restoreBackup } from '@/db/backup';
import { useDb, useQuery, useWrite } from '@/db/hooks';
import { getActiveWorkout } from '@/db/session';
import { formatDayLong, toIsoDate } from '@/domain/dates';
import {
  getThemePreference,
  setThemePreference,
  THEME_OPTIONS,
  type ThemePreference,
} from '@/services/appearance';
import { pickBackup, shareBackup } from '@/services/backup-files';
import { stopRestTimer } from '@/services/rest-timer';

function message(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined;
}

export default function SettingsScreen() {
  const router = useRouter();
  const db = useDb();
  const write = useWrite();
  const [busy, setBusy] = useState<'export' | 'restore' | null>(null);
  const [theme, setTheme] = useState(getThemePreference);

  const changeTheme = (preference: ThemePreference) => {
    setTheme(preference);
    setThemePreference(preference);
  };
  const { data: totals } = useQuery(async (d) => {
    const workouts = await d.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM workouts');
    const exercises = await d.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM exercises');
    return { workouts: workouts?.n ?? 0, exercises: exercises?.n ?? 0 };
  });

  const exportBackupFile = async () => {
    setBusy('export');
    try {
      await shareBackup(db);
    } catch (error) {
      notify("Couldn't export the backup", message(error));
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy('restore');
    try {
      const backup = await pickBackup();
      if (!backup) return;
      const exported = new Date(backup.exportedAt);
      const exportedText = Number.isNaN(exported.getTime())
        ? 'an unknown date'
        : formatDayLong(toIsoDate(exported));
      const active = await getActiveWorkout(db);
      const ok = await confirmAsync({
        title: 'Restore this backup?',
        message:
          `EVERYTHING currently in the app will be replaced with the contents of the file: ` +
          `${backup.workouts.length} workouts, exported on ${exportedText}. ` +
          `What you have now will be lost` +
          (active ? ', including the workout in progress.' : '.'),
        confirmLabel: 'Replace everything',
        destructive: true,
      });
      if (!ok) return;
      const result = await write((d) => restoreBackup(d, backup));
      // El descanso que estuviera corriendo era de la sesión que se acaba de reemplazar.
      await stopRestTimer(db);
      notify(
        'Backup restored',
        `${result.workouts} workouts, ${result.sets} sets and ${result.exercises} exercises.`,
      );
    } catch (error) {
      notify("Couldn't restore the backup", message(error));
    } finally {
      setBusy(null);
    }
  };

  const version = Constants.expoConfig?.version;

  return (
    <Screen>
      <Card>
        <View style={styles.themeRow}>
          <Icon name="dark_mode" size={24} color="accent" />
          <View style={styles.themeText}>
            <Txt variant="bodyStrong">Theme</Txt>
            <Txt variant="label" color="textSecondary">
              System follows the light or dark mode of your phone.
            </Txt>
          </View>
        </View>
        <Segmented options={THEME_OPTIONS} value={theme} onChange={changeTheme} />
      </Card>
      <Card>
        <SettingsRow
          icon="upload_file"
          title="Import from a file"
          description="Bring in your history from a JSON file. Nothing already in the app is changed."
          onPress={() => router.push('/settings/import-file')}
        />
      </Card>
      <Card>
        <SettingsRow
          icon="ios_share"
          title="Export backup"
          description="Your data lives only on this phone: save a copy (to Drive, for example) every now and then."
          busy={busy === 'export'}
          onPress={exportBackupFile}
        />
        <SettingsRow
          icon="restore"
          title="Restore backup"
          description="Replaces everything in the app with a backup file."
          busy={busy === 'restore'}
          onPress={restore}
        />
      </Card>
      <Txt variant="caption" color="textMuted" center style={styles.footer}>
        {totals ? `${totals.workouts} workouts · ${totals.exercises} exercises` : ' '}
        {version ? `\nVersion ${version}` : ''}
      </Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { marginTop: spacing.sm },
  themeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  themeText: { flex: 1, gap: 2 },
});
