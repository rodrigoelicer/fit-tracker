import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { notify } from '@/components/ui/dialog';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { fontSize, radius, spacing, useTheme } from '@/constants/theme';
import { useDb, useWrite } from '@/db/hooks';
import type { ExerciseKind } from '@/db/types';
import { formatDayShort, todayIso } from '@/domain/dates';
import { summarizeSets } from '@/domain/format';
import {
  applyImport,
  planImport,
  type ImportPlan,
  type ImportSummary,
  type PlannedDay,
} from '@/domain/notes-import';
import { parseNotes, type ParsedSet } from '@/domain/notes-parser';

const PREVIEW_DAYS = 10;

function inferKind(sets: ParsedSet[]): ExerciseKind {
  if (sets.some((set) => set.distanceKm !== undefined)) return 'cardio';
  const onlyDuration = sets.every(
    (set) => set.durationS !== undefined && set.reps === undefined && set.weightKg === undefined,
  );
  return sets.length > 0 && onlyDuration ? 'timed' : 'strength';
}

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
          {entry.rawName}
          <Txt variant="label" color="textSecondary">
            {`  ${summarizeSets(entry.sets, { kind: inferKind(entry.sets) })}`}
          </Txt>
        </Txt>
      ))}
    </Card>
  );
}

export default function ImportNotesScreen() {
  const router = useRouter();
  const db = useDb();
  const write = useWrite();
  const { colors } = useTheme();
  const [step, setStep] = useState<'edit' | 'review' | 'done'>('edit');
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const review = async () => {
    setBusy(true);
    try {
      const next = await planImport(db, parseNotes(text, todayIso()));
      setPlan(next);
      setStep('review');
    } catch (error) {
      notify('No se pudieron leer las notas', error instanceof Error ? error.message : undefined);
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

  if (step === 'edit') {
    return (
      <Screen
        footer={
          <Button
            title="Revisar"
            size="lg"
            loading={busy}
            disabled={text.trim().length === 0}
            onPress={review}
          />
        }>
        <Txt color="textSecondary">
          Copia tus notas tal como las llevabas y pégalas aquí: una fecha por día, y debajo cada
          ejercicio en su línea, por ejemplo «Biceps 10kg x10 x3» o «Pull ups 10 - 9 (+1) - 7
          (+2)». El (+n) son repeticiones con banda y el peso es por mancuerna. Antes de importar
          vas a poder revisar qué se entendió.
        </Txt>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          textAlignVertical="top"
          autoCorrect={false}
          placeholder="Pega aquí tus notas"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        />
      </Screen>
    );
  }

  if (step === 'review' && plan) {
    const newDays = plan.days.filter((item) => item.status === 'new');
    const existing = plan.days.length - newDays.length;
    const newNotes = plan.notes.filter((item) => item.status === 'new').length;
    const dates = plan.days.map((item) => item.day.date).sort();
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
              title="Volver a editar"
              variant="ghost"
              disabled={busy}
              onPress={() => setStep('edit')}
            />
          </View>
        }>
        <Card>
          <Txt variant="heading">Esto es lo que se entendió</Txt>
          <Txt>{`${plural(newDays.length, 'día nuevo', 'días nuevos')}`}</Txt>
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

        {plan.warnings.length > 0 ? (
          <Card>
            <Txt variant="bodyStrong" color="negative">
              {plural(plan.warnings.length, 'aviso', 'avisos')}
            </Txt>
            {plan.warnings.map((warning, index) => (
              <View key={`${warning.lineNumber}-${index}`} style={styles.warning}>
                <Txt variant="label">{`Línea ${warning.lineNumber}: ${warning.line}`}</Txt>
                <Txt variant="caption" color="textSecondary">
                  {warning.message}
                </Txt>
              </View>
            ))}
          </Card>
        ) : null}

        {preview.length > 0 ? (
          <>
            <Txt variant="heading">Vista previa</Txt>
            {preview.map((item) => (
              <PreviewDay key={`${item.day.date}-${item.day.entries[0]?.line ?? ''}`} item={item} />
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
  input: {
    minHeight: 260,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: fontSize.body,
  },
  footerButtons: { gap: spacing.xs },
  warning: { gap: 2 },
});
