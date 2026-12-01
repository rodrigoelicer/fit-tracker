import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { plural } from '@/components/session/session-logic';
import { MonthCard } from '@/components/stats/month-card';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { notify } from '@/components/ui/dialog';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { spacing, useTheme } from '@/constants/theme';
import type { Db } from '@/db/database';
import { useQuery, useWrite } from '@/db/hooks';
import { getActiveWorkout, listRoutines, startWorkout, type Routine } from '@/db/session';
import type { WorkoutDetail } from '@/db/types';
import { formatDayShort, todayIso } from '@/domain/dates';

async function loadHome(db: Db) {
  const active = await getActiveWorkout(db);
  // Las rutinas leen todo el historial: con una sesión en curso no se muestran, así que no se leen.
  const routines = active ? [] : await listRoutines(db, 6);
  return { active, routines, today: todayIso() };
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function startedText(workout: WorkoutDetail, today: string): string {
  const day = workout.date === today ? 'hoy' : formatDayShort(workout.date);
  return workout.startedAt ? `Empezó ${day} a las ${formatTime(workout.startedAt)}` : `Empezó ${day}`;
}

export default function TrainScreen() {
  const router = useRouter();
  const write = useWrite();
  const { data } = useQuery(loadHome);
  // `router.push` siempre apila otra pantalla: un doble toque abriría dos sesiones (o intentaría
  // empezar dos). Se bloquea al navegar y se libera cuando la pestaña vuelve a tener foco.
  const navigating = useRef(false);

  useFocusEffect(
    useCallback(() => {
      navigating.current = false;
    }, []),
  );

  const go = (href: Parameters<typeof router.push>[0]) => {
    if (navigating.current) return;
    navigating.current = true;
    router.push(href);
  };

  const start = async (fromWorkoutId?: number) => {
    if (navigating.current) return;
    navigating.current = true;
    try {
      await write((db) =>
        startWorkout(db, fromWorkoutId === undefined ? {} : { fromWorkoutId }),
      );
    } catch (error) {
      navigating.current = false;
      notify('No se pudo empezar la sesión', error instanceof Error ? error.message : String(error));
      return;
    }
    router.push('/session');
  };

  const active = data?.active ?? null;
  const routines = data?.routines ?? [];

  return (
    <Screen
      title="Entrenar"
      titleRight={
        <IconButton icon="settings" label="Ajustes" onPress={() => go('/settings')} />
      }>
      {active && data ? (
        <ActiveSessionCard workout={active} today={data.today} onContinue={() => go('/session')} />
      ) : null}

      <MonthCard />

      {data && !active ? (
        <View style={styles.section}>
          <Txt variant="heading">Empezar</Txt>
          {routines.length > 0 ? (
            routines.map((routine) => (
              <RoutineCard
                key={routine.key}
                routine={routine}
                onPress={() => void start(routine.lastWorkoutId)}
              />
            ))
          ) : (
            <Card>
              <Txt variant="heading">Trae tu historial</Txt>
              <Txt color="textSecondary">
                Importa un archivo con tus entrenamientos anteriores y la app arma tu historial y
                tus rutinas, con los pesos y repeticiones de la última vez listos para repetir.
              </Txt>
              <Button
                title="Importar desde un archivo"
                icon="upload_file"
                onPress={() => go('/settings/import-file')}
              />
            </Card>
          )}
          <Button
            title="Sesión vacía"
            icon="add"
            variant="secondary"
            onPress={() => void start()}
          />
        </View>
      ) : null}
    </Screen>
  );
}

function ActiveSessionCard({
  workout,
  today,
  onContinue,
}: {
  workout: WorkoutDetail;
  today: string;
  onContinue: () => void;
}) {
  const { colors } = useTheme();
  const doneSets = workout.exercises.reduce(
    (total, entry) => total + entry.sets.filter((set) => set.done).length,
    0,
  );
  const names = workout.exercises.map((entry) => entry.exercise.name).join(' · ');

  return (
    <Card style={[styles.activeCard, { borderColor: colors.accent }]}>
      <Txt variant="heading">Sesión en curso</Txt>
      {workout.title ? (
        <Txt variant="label" color="accent" numberOfLines={1}>
          {workout.title}
        </Txt>
      ) : null}
      <Txt color="textSecondary">
        {startedText(workout, today)} · {plural(doneSets, 'serie hecha', 'series hechas')}
      </Txt>
      {names ? (
        <Txt variant="label" numberOfLines={2}>
          {names}
        </Txt>
      ) : null}
      <Button title="Continuar" icon="play_arrow" size="lg" onPress={onContinue} />
    </Card>
  );
}

function RoutineCard({ routine, onPress }: { routine: Routine; onPress: () => void }) {
  return (
    <Card onPress={onPress}>
      {routine.title ? (
        <Txt variant="label" color="accent" numberOfLines={1}>
          {routine.title}
        </Txt>
      ) : null}
      <Txt variant="bodyStrong" numberOfLines={2}>
        {routine.exerciseNames.join(' · ')}
      </Txt>
      <Txt variant="caption" color="textSecondary">
        Última vez {formatDayShort(routine.lastDate)} · {plural(routine.timesDone, 'vez', 'veces')}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  activeCard: { gap: spacing.sm, borderWidth: 2 },
});
