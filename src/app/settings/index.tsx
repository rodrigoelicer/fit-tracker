import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SettingsRow } from '@/components/history/settings-row';
import { Card } from '@/components/ui/card';
import { notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { useDb, useQuery } from '@/db/hooks';
import {
  getThemePreference,
  setThemePreference,
  THEME_OPTIONS,
  type ThemePreference,
} from '@/services/appearance';
import { shareBackup } from '@/services/backup-files';

function message(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined;
}

export default function SettingsScreen() {
  const router = useRouter();
  const db = useDb();
  const [exporting, setExporting] = useState(false);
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
    setExporting(true);
    try {
      await shareBackup(db);
    } catch (error) {
      notify("Couldn't export the backup", message(error));
    } finally {
      setExporting(false);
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
          icon="ios_share"
          title="Export backup"
          description="Your data lives only on this phone: save a copy (to Drive, for example) every now and then."
          busy={exporting}
          onPress={exportBackupFile}
        />
        <SettingsRow
          icon="upload_file"
          title="Import from a file"
          description="Add workouts from a file, or restore a backup. You see what the file contains first."
          onPress={() => router.push('/settings/import-file')}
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
