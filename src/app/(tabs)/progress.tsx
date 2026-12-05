import { useState } from 'react';

import { ExercisesSection } from '@/components/exercises/exercises-section';
import { ConsistencyHeatmap } from '@/components/stats/consistency-heatmap';
import { MonthCard } from '@/components/stats/month-card';
import { Screen } from '@/components/ui/screen';
import { spacing } from '@/constants/theme';
import { todayIso } from '@/domain/dates';

export default function ProgressScreen() {
  const [month, setMonth] = useState(todayIso());

  return (
    <Screen title="Progress" contentStyle={{ gap: spacing.xl }}>
      {/* El mapa primero: es lo más visual y sigue a la semana del inicio. El mes ya se resume
          en el inicio; aquí va su detalle. */}
      <ConsistencyHeatmap />
      <MonthCard month={month} onChangeMonth={setMonth} />
      <ExercisesSection />
    </Screen>
  );
}
