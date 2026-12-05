import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { latestRecord, weekDays } from '@/components/home/home-stats';
import { ProgressGlance, RecentRecordRow } from '@/components/home/progress-glance';
import { plural } from '@/components/session/session-logic';
import { Button, IconButton } from '@/components/ui/button';
import { notify } from '@/components/ui/dialog';
import { Icon, OpenArrow } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Txt } from '@/components/ui/txt';
import { radius, spacing, useTheme } from '@/constants/theme';
import { getConsistency } from '@/db/consistency';
import type { Db } from '@/db/database';
import { useQuery, useWrite } from '@/db/hooks';
import { listRecordEvents } from '@/db/records';
import { getActiveWorkout, listRoutines, startWorkout, type Routine } from '@/db/session';
import { getMonthComparison } from '@/db/stats';
import type { WorkoutDetail } from '@/db/types';
import { formatAgo, todayIso } from '@/domain/dates';

async function loadHome(db: Db) {
  const active = await getActiveWorkout(db);
  // Las rutinas leen todo el historial: con una sesión en curso no se muestran, así que no se leen.
  const routines = active ? [] : await listRoutines(db, 4);
  const today = todayIso();
  // Mismo día del mes anterior: la comparación justa de "cómo voy este mes".
  const comparison = await getMonthComparison(db, today, today);
  const days = comparison.lines.find((line) => line.key === 'days');
  // Una semana basta: la de hoy. La racha se cuenta igual en todo el historial.
  const consistency = await getConsistency(db, today, 1);
  return {
    active,
    routines,
    today,
    month: { current: days?.current ?? 0, previous: days?.previous ?? 0 },
    week: weekDays(consistency.weeks.at(-1)?.days ?? [], today),
    streakWeeks: consistency.streakWeeks,
    record: latestRecord(await listRecordEvents(db), today),
  };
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
      notify("Couldn't start the workout", error instanceof Error ? error.message : String(error));
      return;
    }
    router.push('/session');
  };

  const active = data?.active ?? null;
  const routines = data?.routines ?? [];

  return (
    <Screen
      title="Train"
      titleRight={
        <IconButton icon="settings" label="Settings" onPress={() => go('/settings')} />
      }>
      {active ? <ActiveBanner workout={active} onContinue={() => go('/session')} /> : null}

      {data ? (
        <ProgressGlance
          today={data.today}
          week={data.week}
          streakWeeks={data.streakWeeks}
          month={data.month}
          // Es una pestaña, no una pantalla apilada: `navigate` cambia de pestaña sin apilar nada.
          onOpenProgress={() => router.navigate('/progress')}
          onOpenWorkout={(id) => go({ pathname: '/workout/[id]', params: { id: String(id) } })}
        />
      ) : null}

      {data?.record ? (
        <RecentRecordRow
          record={data.record}
          today={data.today}
          onPress={() =>
            go({ pathname: '/exercise/[id]', params: { id: String(data.record?.exerciseId) } })
          }
        />
      ) : null}

      {data && !active ? (
        <View style={styles.section}>
          {routines.length > 0 ? (
            <View>
              <Txt variant="label" color="textSecondary" style={styles.sectionLabel}>
                Start again
              </Txt>
              {routines.map((routine) => (
                <RoutineRow
                  key={routine.key}
                  routine={routine}
                  today={data.today}
                  onPress={() => void start(routine.lastWorkoutId)}
                />
              ))}
            </View>
          ) : (
            <View style={styles.empty}>
              <Txt variant="heading">Bring in your history</Txt>
              <Txt color="textSecondary">
                Import a file with your past workouts and the app builds your history and your
                routines, with the weights and reps from last time ready to repeat.
              </Txt>
              <Button
                title="Import from a file"
                icon="upload_file"
                opens
                onPress={() => go('/settings/import-file')}
              />
            </View>
          )}
          <Button
            title="Empty workout"
            icon="add"
            variant="ghost"
            style={styles.ghost}
            onPress={() => void start()}
          />
        </View>
      ) : null}
    </Screen>
  );
}

function ActiveBanner({ workout, onContinue }: { workout: WorkoutDetail; onContinue: () => void }) {
  const { colors } = useTheme();
  const sets = workout.exercises.flatMap((entry) => entry.sets);
  const done = sets.filter((set) => set.done).length;
  const names = workout.exercises.map((entry) => entry.exercise.name).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onContinue}
      style={({ pressed }) => [
        styles.banner,
        { backgroundColor: colors.surface },
        pressed && styles.pressed,
      ]}>
      <View style={styles.bannerText}>
        <Txt variant="bodyStrong">Workout in progress</Txt>
        <Txt variant="caption" color="textSecondary" numberOfLines={1}>
          {`${done} of ${sets.length} sets${names ? ` · ${names}` : ''}`}
        </Txt>
      </View>
      <Txt variant="bodyStrong">Continue</Txt>
      <OpenArrow />
    </Pressable>
  );
}

function RoutineRow({
  routine,
  today,
  onPress,
}: {
  routine: Routine;
  today: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const ago = formatAgo(routine.lastDate, today);
  const count = routine.exerciseNames.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Start ${routine.title ?? routine.exerciseNames.join(', ')}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.routine,
        { borderBottomColor: colors.border },
        pressed && styles.pressed,
      ]}>
      <View style={styles.routineText}>
        <Txt variant="bodyStrong" numberOfLines={1}>
          {routine.title ?? routine.exerciseNames.join(', ')}
        </Txt>
        <Txt variant="caption" color="textMuted" numberOfLines={1}>
          {count === 1 ? ago : `${plural(count, 'exercise', 'exercises')} · ${ago}`}
        </Txt>
      </View>
      {/* Empieza una sesión, no abre otra vista: por eso play y no la flecha de abrir. */}
      <Icon name="play_arrow" size={24} color="textSecondary" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  sectionLabel: { marginBottom: spacing.xs },
  empty: { gap: spacing.md },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 64,
    paddingVertical: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    borderRadius: radius.md,
  },
  bannerText: { flex: 1, gap: 2 },
  routine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  routineText: { flex: 1, gap: 2 },
  // Texto alineado con el borde izquierdo de la pantalla, no con el del botón.
  ghost: { alignSelf: 'flex-start', paddingLeft: 0 },
  pressed: { opacity: 0.6 },
});
