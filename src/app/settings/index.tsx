import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SettingsRow } from '@/components/history/settings-row';
import { Button } from '@/components/ui/button';
import { notify } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { Txt } from '@/components/ui/txt';
import { spacing, touchTarget, useTheme } from '@/constants/theme';
import { useDb, useQuery } from '@/db/hooks';
import {
  getThemePreference,
  setThemePreference,
  THEME_OPTIONS,
  type ThemePreference,
} from '@/services/appearance';
import { shareBackup } from '@/services/backup-files';
import { enableNotifications, useNotificationAccess } from '@/services/rest-timer';

function message(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined;
}

export default function SettingsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const access = useNotificationAccess();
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
      <View style={[styles.theme, { borderBottomColor: colors.border }]}>
        <Txt variant="bodyStrong">Theme</Txt>
        <Segmented options={THEME_OPTIONS} value={theme} onChange={changeTheme} />
      </View>
      <View>
        <SettingsRow
          icon="ios_share"
          title="Export backup"
          description="Save a copy of your data"
          busy={exporting}
          opens={false}
          onPress={exportBackupFile}
        />
        <SettingsRow
          icon="upload_file"
          title="Import from a file"
          description="Add workouts or restore a backup"
          onPress={() => router.push('/settings/import-file')}
        />
        {access.granted === false ? (
          <View style={[styles.alerts, { borderBottomColor: colors.border }]}>
            <Icon name="notifications_off" size={24} color="textSecondary" />
            <View style={styles.alertsText}>
              <Txt variant="bodyStrong">Rest alerts are off</Txt>
              <Txt variant="caption" color="textMuted">
                Turn on notifications to know when rest is over
              </Txt>
            </View>
            <Button title="Turn on" variant="ghost" onPress={() => void enableNotifications()} />
          </View>
        ) : null}
      </View>
      <Txt variant="caption" color="textMuted" center style={styles.footer}>
        {totals ? `${totals.workouts} workouts · ${totals.exercises} exercises` : ' '}
        {version ? `\nVersion ${version}` : ''}
      </Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { marginTop: spacing.sm },
  theme: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  alerts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: touchTarget + 12,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  alertsText: { flex: 1, gap: 2 },
});
