/** The training panel's log, kept scrolled to the newest line. */
import { useEffect, useRef } from 'react';
import { useStudioT } from '../../host/ModelStudioHost';

export function TrainingLogView({ logs }: { logs: string[] }) {
  const t = useStudioT('aiTraining');
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [logs]);
  if (logs.length === 0) return null;
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>{t('trainingLogs')}</div>
      <div role="log" className="rounded p-2 h-32 overflow-y-auto font-mono text-xs break-words" style={{ background: 'var(--surface-sunken)', color: 'var(--text-primary)' }}>
        {logs.map((log, i) => <div key={i}>{log}</div>)}
        <div ref={endRef} />
      </div>
    </div>
  );
}
