import { useState } from 'react';
import { WidgetGrid } from '@/components/widgets/WidgetGrid';
import { DaysWindowSelect } from './LensShell';

export function WindowedDashboard({ ids, actions }: { ids: string[]; actions?: (days: number) => React.ReactNode }) {
  const [days, setDays] = useState(30);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {actions?.(days)}
        <DaysWindowSelect value={days} onChange={setDays} />
      </div>
      <WidgetGrid ids={ids} days={days} />
    </div>
  );
}
