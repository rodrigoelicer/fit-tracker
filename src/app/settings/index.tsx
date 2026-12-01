import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { SettingsRow } from '@/components/history/settings-row';
import { Card } from '@/components/ui/card';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { restoreBackup } from '@/db/backup';
import { useDb, useQuery, useWrite } from '@/db/hooks';
import { getActiveWorkout } from '@/db/session';
import { formatDayLong, toIsoDate } from '@/domain/dates';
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
      notify('No se pudo exportar el respaldo', message(error));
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
        ? 'fecha desconocida'
        : formatDayLong(toIsoDate(exported));
      const active = await getActiveWorkout(db);
      const ok = await confirmAsync({
        title: '¿Restaurar este respaldo?',
        message:
          `Se reemplazará TODO lo que hay ahora en la app por el contenido del archivo: ` +
          `${backup.workouts.length} sesiones, exportado el ${exportedText}. ` +
          `Lo que tienes ahora se perderá` +
          (active ? ', incluida la sesión que tienes en curso.' : '.'),
        confirmLabel: 'Reemplazar todo',
        destructive: true,
      });
      if (!ok) return;
      const result = await write((d) => restoreBackup(d, backup));
      // El descanso que estuviera corriendo era de la sesión que se acaba de reemplazar.
      await stopRestTimer(db);
      notify(
        'Respaldo restaurado',
        `${result.workouts} sesiones, ${result.sets} series y ${result.exercises} ejercicios.`,
      );
    } catch (error) {
      notify('No se pudo restaurar el respaldo', message(error));
    } finally {
      setBusy(null);
    }
  };

  const version = Constants.expoConfig?.version;

  return (
    <Screen>
      <Card>
        <SettingsRow
          icon="upload_file"
          title="Importar desde un archivo"
          description="Trae tu historial desde un archivo JSON. Lo que ya está en la app no se toca."
          onPress={() => router.push('/settings/import-file')}
        />
      </Card>
      <Card>
        <SettingsRow
          icon="ios_share"
          title="Exportar respaldo"
          description="Tus datos viven solo en este teléfono: guarda una copia (por ejemplo en Drive) de vez en cuando."
          busy={busy === 'export'}
          onPress={exportBackupFile}
        />
        <SettingsRow
          icon="restore"
          title="Restaurar respaldo"
          description="Reemplaza todo lo de la app por un archivo de respaldo."
          busy={busy === 'restore'}
          onPress={restore}
        />
      </Card>
      <Txt variant="caption" color="textMuted" center style={styles.footer}>
        {totals ? `${totals.workouts} sesiones · ${totals.exercises} ejercicios` : ' '}
        {version ? `\nVersión ${version}` : ''}
      </Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { marginTop: spacing.sm },
});
