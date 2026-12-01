import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { notify } from '@/components/ui/dialog';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { spacing } from '@/constants/theme';
import { useDb, useWrite } from '@/db/hooks';
import { formatDayShort } from '@/domain/dates';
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
        { "name": "Biceps", "sets": [
          { "weightKg": 10, "reps": 10 },
          { "weightKg": 10, "reps": 8 }
        ] },
        { "name": "Pull ups", "sets": [
          { "reps": 9, "bandReps": 1 }
        ] },
        { "name": "Trote", "sets": [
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
  const [step, setStep] = useState<'pick' | 'review' | 'done'>('pick');
  const [fileName, setFileName] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[] | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    setBusy(true);
    try {
      const picked = await pickTextFile();
      if (!picked) return;
      setFileName(picked.name);
      setProblems(null);
      setPlan(await planImport(db, parseImportFile(picked.text)));
      setStep('review');
    } catch (error) {
      if (isImportFileError(error)) {
        setProblems(error.problems);
        setStep('pick');
      } else {
        notify('No se pudo leer el archivo', error instanceof Error ? error.message : undefined);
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
      notify('No se pudo importar', error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  if (step === 'pick') {
    return (
      <Screen
        footer={
          <Button
            title={problems ? 'Elegir otro archivo' : 'Elegir archivo'}
            icon="upload_file"
            size="lg"
            loading={busy}
            onPress={pick}
          />
        }>
        {problems ? (
          <Card>
            <Txt variant="bodyStrong" color="negative">
              {`${fileName ?? 'El archivo'} tiene ${plural(problems.length, 'problema', 'problemas')}`}
            </Txt>
            <Txt color="textSecondary">No se importó nada. Corrige el archivo y vuelve a elegirlo.</Txt>
            {problems.slice(0, MAX_PROBLEMS).map((problem, index) => (
              <Txt key={`${index}-${problem}`} variant="label">
                {problem}
              </Txt>
            ))}
            {problems.length > MAX_PROBLEMS ? (
              <Txt variant="label" color="textMuted">
                {`y ${plural(problems.length - MAX_PROBLEMS, 'problema más', 'problemas más')}`}
              </Txt>
            ) : null}
          </Card>
        ) : null}
        <Txt color="textSecondary">
          Elige un archivo JSON con tus entrenamientos. Antes de importar vas a ver qué trae. Las
          fechas que ya tienen una sesión en la app se omiten, así que nada de lo que ya registraste
          se pierde ni se duplica.
        </Txt>
        <Card>
          <Txt variant="bodyStrong">Formato del archivo</Txt>
          <Txt variant="caption" style={styles.code}>
            {EXAMPLE}
          </Txt>
          <Txt variant="caption" color="textSecondary">
            El peso (weightKg) es por mancuerna; en ejercicios con el peso del cuerpo (pull ups,
            plancha) es el peso agregado. bandReps son las repeticiones con banda, durationS va en
            segundos y distanceKm en kilómetros. Las repeticiones pueden terminar en .5 y cada
            ejercicio puede traer difficulty (más de 0 y hasta 10). Un ejercicio que no exista en
            la app se crea solo: como diga exerciseDefinitions si el archivo lo trae, o según sus
            series.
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
              title={`Importar ${plural(newDays.length, 'día', 'días')}`}
              size="lg"
              loading={busy}
              disabled={newDays.length === 0 && newNotes === 0}
              onPress={runImport}
            />
            <Button
              title="Elegir otro archivo"
              variant="ghost"
              disabled={busy}
              onPress={() => setStep('pick')}
            />
          </View>
        }>
        <Card>
          <Txt variant="heading">Esto trae el archivo</Txt>
          {fileName ? (
            <Txt variant="caption" color="textMuted">
              {fileName}
            </Txt>
          ) : null}
          <Txt>{`${plural(newDays.length, 'día nuevo', 'días nuevos')}, ${plural(sets, 'serie', 'series')}`}</Txt>
          {existing > 0 ? (
            <Txt color="textSecondary">
              {`${plural(existing, 'día ya existe', 'días ya existen')} en la app y se omiten`}
            </Txt>
          ) : null}
          {dates.length > 0 ? (
            <Txt color="textSecondary">
              {`Desde ${dayWithYear(dates[0])} hasta ${dayWithYear(dates[dates.length - 1])}`}
            </Txt>
          ) : null}
          {plan.notes.length > 0 ? (
            <Txt color="textSecondary">
              {`${plural(plan.notes.length, 'nota suelta', 'notas sueltas')} (${newNotes} por importar)`}
            </Txt>
          ) : null}
          {plan.newExercises.length > 0 ? (
            <Txt color="textSecondary">
              {`Ejercicios que se crearán: ${plan.newExercises.join(', ')}`}
            </Txt>
          ) : null}
        </Card>

        {preview.length > 0 ? (
          <>
            <Txt variant="heading">Vista previa</Txt>
            {preview.map((item, index) => (
              <PreviewDay key={`${item.day.date}-${index}`} item={item} />
            ))}
            {newDays.length > preview.length ? (
              <Txt variant="label" color="textMuted" center>
                {`y ${plural(newDays.length - preview.length, 'día más', 'días más')}`}
              </Txt>
            ) : null}
          </>
        ) : (
          <Txt color="textSecondary">No hay días nuevos para importar.</Txt>
        )}
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button title="Ver historial" size="lg" onPress={() => router.dismissTo('/history')} />
      }>
      <Txt variant="title">Listo</Txt>
      {summary ? (
        <Card>
          <Txt>{plural(summary.workouts, 'sesión importada', 'sesiones importadas')}</Txt>
          <Txt>{plural(summary.sets, 'serie', 'series')}</Txt>
          <Txt>{plural(summary.notes, 'nota', 'notas')}</Txt>
          {summary.exercisesCreated.length > 0 ? (
            <Txt color="textSecondary">
              {`Ejercicios creados: ${summary.exercisesCreated.join(', ')}`}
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
