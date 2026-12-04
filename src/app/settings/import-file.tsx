import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { confirmAsync, notify } from '@/components/ui/dialog';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { isBackupFile, parseBackup, restoreBackup, type BackupFile } from '@/db/backup';
import { useDb, useQuery, useWrite } from '@/db/hooks';
import { getActiveWorkout } from '@/db/session';
import { formatDayShort, formatDayWithYear, toIsoDate } from '@/domain/dates';
import { formatDifficulty, summarizeSets } from '@/domain/format';
import { isImportFileError, parseImportFile } from '@/domain/import-file';
import {
  applyImport,
  planImport,
  type ImportPlan,
  type ImportSummary,
  type PlannedDay,
} from '@/domain/notes-import';
import { pickTextFile } from '@/services/backup-files';
import { stopRestTimer } from '@/services/rest-timer';

const PREVIEW_DAYS = 10;
const MAX_PROBLEMS = 20;

const EXAMPLE = `{
  "app": "fit-tracker",
  "type": "import",
  "version": 1,
  "workouts": [
    {
      "date": "2026-11-27",
      "exercises": [
        { "name": "Dumbbell curl", "sets": [
          { "weightKg": 10, "reps": 10 },
          { "weightKg": 10, "reps": 8 }
        ] },
        { "name": "Pull ups", "sets": [
          { "reps": 9, "bandReps": 1 }
        ] },
        { "name": "Running", "sets": [
          { "distanceKm": 5, "durationS": 1500 }
        ] }
      ]
    }
  ]
}`;

function dayWithYear(iso: string): string {
  return `${formatDayShort(iso)} ${iso.slice(0, 4)}`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "Mon 30 Nov 2026", o un texto neutro si el respaldo no trae una fecha legible. */
function exportedOn(backup: BackupFile): string {
  const exported = new Date(backup.exportedAt);
  return Number.isNaN(exported.getTime()) ? 'an unknown date' : formatDayWithYear(toIsoDate(exported));
}

interface RestoreSummary {
  workouts: number;
  sets: number;
  exercises: number;
}

function PreviewDay({ item }: { item: PlannedDay }) {
  const { day } = item;
  return (
    <Card>
      <Txt variant="bodyStrong">
        {dayWithYear(day.date)}
        {day.title ? <Txt variant="label" color="textSecondary">{`  ${day.title}`}</Txt> : null}
      </Txt>
      {day.entries.map((entry, index) => (
        <Txt key={`${entry.line}-${index}`} variant="label">
          {entry.label ? `${entry.rawName} (${entry.label})` : entry.rawName}
          <Txt variant="label" color="textSecondary">
            {`  ${summarizeSets(entry.sets, item.exercises[index])}`}
          </Txt>
          {entry.difficulty !== undefined ? (
            <Txt variant="label" color="textMuted">
              {`  ${formatDifficulty(entry.difficulty)}`}
            </Txt>
          ) : null}
        </Txt>
      ))}
    </Card>
  );
}

export default function ImportFileScreen() {
  const router = useRouter();
  const db = useDb();
  const write = useWrite();
  // `review` es un archivo de entrenamientos por agregar; `backup`, un respaldo por restaurar.
  const [step, setStep] = useState<'pick' | 'review' | 'backup' | 'done'>('pick');
  const [fileName, setFileName] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[] | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [backup, setBackup] = useState<BackupFile | null>(null);
  const [restored, setRestored] = useState<RestoreSummary | null>(null);
  const { data: current } = useQuery(async (d) => {
    const row = await d.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM workouts');
    return row?.n ?? 0;
  });
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    setBusy(true);
    try {
      const picked = await pickTextFile();
      if (!picked) return;
      setFileName(picked.name);
      setProblems(null);
      // El archivo dice qué es: un respaldo se restaura, y uno de entrenamientos se agrega.
      if (isBackupFile(picked.text)) {
        setBackup(parseBackup(picked.text));
        setStep('backup');
        return;
      }
      setPlan(await planImport(db, parseImportFile(picked.text)));
      setStep('review');
    } catch (error) {
      if (isImportFileError(error)) {
        setProblems(error.problems);
        setStep('pick');
      } else {
        notify("Couldn't read the file", error instanceof Error ? error.message : undefined);
      }
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      setSummary(await write((d) => applyImport(d, plan)));
      setStep('done');
    } catch (error) {
      notify("Couldn't import", error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!backup) return;
    setBusy(true);
    try {
      const active = await getActiveWorkout(db);
      const ok = await confirmAsync({
        title: 'Replace everything?',
        message:
          'Everything in the app now will be deleted and replaced with this backup' +
          (active ? ', including the workout in progress.' : '.') +
          ' This cannot be undone.',
        confirmLabel: 'Replace everything',
        destructive: true,
      });
      if (!ok) return;
      setRestored(await write((d) => restoreBackup(d, backup)));
      // El descanso que estuviera corriendo era de la sesión que se acaba de reemplazar.
      await stopRestTimer(db);
      setStep('done');
    } catch (error) {
      notify("Couldn't restore the backup", error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  if (step === 'pick') {
    return (
      <Screen
        footer={
          <Button
            title={problems ? 'Choose another file' : 'Choose file'}
            icon="upload_file"
            size="lg"
            loading={busy}
            onPress={pick}
          />
        }>
        {problems ? (
          <Card>
            <Txt variant="bodyStrong" color="negative">
              {`${fileName ?? 'The file'} has ${plural(problems.length, 'problem', 'problems')}`}
            </Txt>
            <Txt color="textSecondary">Nothing was imported. Fix the file and choose it again.</Txt>
            {problems.slice(0, MAX_PROBLEMS).map((problem, index) => (
              <Txt key={`${index}-${problem}`} variant="label">
                {problem}
              </Txt>
            ))}
            {problems.length > MAX_PROBLEMS ? (
              <Txt variant="label" color="textMuted">
                {`and ${plural(problems.length - MAX_PROBLEMS, 'more problem', 'more problems')}`}
              </Txt>
            ) : null}
          </Card>
        ) : null}
        <Txt color="textSecondary">
          Choose a JSON file. You will see what it contains before anything changes.
        </Txt>
        <Card>
          <Txt variant="bodyStrong">A file with workouts</Txt>
          <Txt color="textSecondary">
            Its workouts are added to the app. Dates that already have a workout are skipped, so
            nothing you have logged is lost or duplicated.
          </Txt>
          <Txt variant="bodyStrong">A backup</Txt>
          <Txt color="textSecondary">
            A file made with Export backup replaces everything in the app. You will be asked
            before that happens.
          </Txt>
        </Card>
        <Card>
          <Txt variant="bodyStrong">Format of a file with workouts</Txt>
          <Txt variant="caption" style={styles.code}>
            {EXAMPLE}
          </Txt>
          <Txt variant="caption" color="textSecondary">
            The weight (weightKg) is per dumbbell; in bodyweight exercises (pull ups, plank) it is
            the added weight. bandReps are the reps done with a band, durationS is in seconds and
            distanceKm in kilometers. Reps can end in .5 and each exercise can have a difficulty
            (above 0 and up to 10). An exercise that is not in the app yet is created
            automatically: as its exerciseDefinitions entry says, if the file has one (category is
            strength, calisthenics or cardio), or else from its sets.
          </Txt>
        </Card>
      </Screen>
    );
  }

  if (step === 'backup' && backup) {
    return (
      <Screen
        footer={
          <View style={styles.footerButtons}>
            <Button
              title="Replace everything"
              variant="danger"
              icon="restore"
              size="lg"
              loading={busy}
              onPress={() => void restore()}
            />
            <Button
              title="Choose another file"
              variant="ghost"
              disabled={busy}
              onPress={() => setStep('pick')}
            />
          </View>
        }>
        <Card>
          <Txt variant="heading">This file is a backup</Txt>
          {fileName ? (
            <Txt variant="caption" color="textMuted">
              {fileName}
            </Txt>
          ) : null}
          <Txt>
            {`${plural(backup.workouts.length, 'workout', 'workouts')} and ` +
              `${plural(backup.exercises.length, 'exercise', 'exercises')}, exported on ${exportedOn(backup)}`}
          </Txt>
        </Card>
        <Card>
          <Txt variant="bodyStrong" color="negative">
            Restoring it replaces everything in the app
          </Txt>
          <Txt color="textSecondary">
            {(current === undefined
              ? 'What you have now'
              : `The ${plural(current, 'workout', 'workouts')} you have now`) +
              ', with your exercises and their settings, will be deleted and replaced with the ' +
              'contents of this file. A backup is never merged with what is already here.'}
          </Txt>
        </Card>
      </Screen>
    );
  }

  if (step === 'review' && plan) {
    const newDays = plan.days.filter((item) => item.status === 'new');
    const existing = plan.days.length - newDays.length;
    const newNotes = plan.notes.filter((item) => item.status === 'new').length;
    const dates = plan.days.map((item) => item.day.date).sort();
    const sets = newDays.reduce(
      (total, item) => total + item.day.entries.reduce((sum, entry) => sum + entry.sets.length, 0),
      0,
    );
    const preview = newDays.slice(0, PREVIEW_DAYS);

    return (
      <Screen
        footer={
          <View style={styles.footerButtons}>
            <Button
              title={`Import ${plural(newDays.length, 'day', 'days')}`}
              size="lg"
              loading={busy}
              disabled={newDays.length === 0 && newNotes === 0}
              onPress={runImport}
            />
            <Button
              title="Choose another file"
              variant="ghost"
              disabled={busy}
              onPress={() => setStep('pick')}
            />
          </View>
        }>
        <Card>
          <Txt variant="heading">What the file contains</Txt>
          {fileName ? (
            <Txt variant="caption" color="textMuted">
              {fileName}
            </Txt>
          ) : null}
          <Txt>{`${plural(newDays.length, 'new day', 'new days')}, ${plural(sets, 'set', 'sets')}`}</Txt>
          {existing > 0 ? (
            <Txt color="textSecondary">
              {`${plural(existing, 'day is', 'days are')} already in the app and will be skipped`}
            </Txt>
          ) : null}
          {dates.length > 0 ? (
            <Txt color="textSecondary">
              {`From ${dayWithYear(dates[0])} to ${dayWithYear(dates[dates.length - 1])}`}
            </Txt>
          ) : null}
          {plan.notes.length > 0 ? (
            <Txt color="textSecondary">
              {`${plural(plan.notes.length, 'day note', 'day notes')} (${newNotes} to import)`}
            </Txt>
          ) : null}
          {plan.newExercises.length > 0 ? (
            <Txt color="textSecondary">
              {`Exercises to be created: ${plan.newExercises.join(', ')}`}
            </Txt>
          ) : null}
        </Card>

        {preview.length > 0 ? (
          <>
            <Txt variant="heading">Preview</Txt>
            {preview.map((item, index) => (
              <PreviewDay key={`${item.day.date}-${index}`} item={item} />
            ))}
            {newDays.length > preview.length ? (
              <Txt variant="label" color="textMuted" center>
                {`and ${plural(newDays.length - preview.length, 'more day', 'more days')}`}
              </Txt>
            ) : null}
          </>
        ) : (
          <Txt color="textSecondary">No new days to import.</Txt>
        )}
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button
          title="View history"
          size="lg"
          opens
          onPress={() => router.dismissTo('/history')}
        />
      }>
      <Txt variant="title">{restored ? 'Backup restored' : 'Import complete'}</Txt>
      {restored ? (
        <Card>
          <Txt>{plural(restored.workouts, 'workout', 'workouts')}</Txt>
          <Txt>{plural(restored.sets, 'set', 'sets')}</Txt>
          <Txt>{plural(restored.exercises, 'exercise', 'exercises')}</Txt>
        </Card>
      ) : summary ? (
        <Card>
          <Txt>{plural(summary.workouts, 'workout imported', 'workouts imported')}</Txt>
          <Txt>{plural(summary.sets, 'set', 'sets')}</Txt>
          <Txt>{plural(summary.notes, 'day note', 'day notes')}</Txt>
          {summary.exercisesCreated.length > 0 ? (
            <Txt color="textSecondary">
              {`Exercises created: ${summary.exercisesCreated.join(', ')}`}
            </Txt>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  code: { fontFamily: 'monospace' },
  footerButtons: { gap: spacing.xs },
});
