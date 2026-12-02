import { useState } from 'react';

import { ConsistencyHeatmap } from '@/components/stats/consistency-heatmap';
import { MonthCard } from '@/components/stats/month-card';
import { RecentRecords } from '@/components/stats/recent-records';
import { Screen } from '@/components/ui/screen';
import { todayIso } from '@/domain/dates';

export default function ProgressScreen() {
  const [month, setMonth] = useState(todayIso());

  return (
    <Screen title="Progress">
      <MonthCard month={month} onChangeMonth={setMonth} />
      <ConsistencyHeatmap />
      <RecentRecords />
    </Screen>
  );
}
