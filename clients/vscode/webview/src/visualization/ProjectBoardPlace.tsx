import { useCallback, useEffect, useRef, useState } from 'react';
import { readStored, writeStored } from '../chat/storage';
import { request } from '../bridge/bridgeTransport';
import type { BoardReply, BoardAction } from '../../../src/panels/worldPlaceProtocol';
import { makeT } from '../chat/chatLabels';
import type { LabelBundle } from '../bridge/vscodeBridge';

export function ProjectBoardPlace({ projectId, labels }: { projectId: number; labels: LabelBundle }) {
  const t = makeT(labels);
  const [data, setData] = useState<BoardReply | null>(null);
  const preference = 'builderforce.world.board.hideClosed';
  const [hidden, setHidden] = useState<boolean | undefined>(() => {
    const saved = readStored(preference);
    return saved === null ? undefined : saved === 'true';
  });
  const [error, setError] = useState('');
  const generation = useRef(0);
  const load = useCallback(async (input: BoardAction) => {
    const mine = ++generation.current;
    try {
      const next = await request<BoardReply>('agentWorld.board', { projectId, ...input });
      if (mine === generation.current) { setData(next); setError(''); }
    } catch (reason) { if (mine === generation.current) setError(String(reason)); }
  }, [projectId]);
  useEffect(() => { setData(null); void load({}); return () => { ++generation.current; }; }, [load]);
  const hideClosed = hidden ?? data?.hideDone ?? true;
  const columns = data?.columns.filter(column => !hideClosed || !column.closed) ?? [];
  const visible = data?.tasks.filter(task => columns.some(column => column.key === task.status)).length ?? 0;
  return <section aria-label={t('world.board', 'Board')}>
    <button type="button" className="ds-btn" onClick={() => void load({ refresh: true })}>{t('list.refresh','Refresh')}</button>
    <button type="button" className="ds-btn" aria-pressed={hideClosed} onClick={() => { writeStored(preference, String(!hideClosed)); setHidden(!hideClosed); }}>{hideClosed ? t('world.showClosed','Show closed') : t('world.hideClosed','Hide closed')}</button>
    {error && <p role="alert">{error}</p>}
    {data && <p>{visible} {t('list.items', 'items')} {visible < data.tasks.length && t('world.closedHidden', '({0} closed hidden)').replace('{0}', String(data.tasks.length - visible))}</p>}
    <div className="bf-world-board">{columns.map(column =>
      <section key={column.key} aria-label={column.label} onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        const taskId = Number(event.dataTransfer.getData('text/plain'));
        if (data?.tasks.some(task => task.id === taskId)) void load({ action: 'move', taskId, status: column.key });
      }}>
        <h3>{column.label}</h3>
        {data?.tasks.filter(task => task.status === column.key).map(task => <article key={task.id} draggable onDragStart={e => e.dataTransfer.setData('text/plain', String(task.id))}>
          <button type="button" className="ds-btn" onClick={() => void load({ action: 'open', taskId: task.id })}>{task.key} {task.title}</button>
          {task.priority && <span>{task.priority}</span>} {task.assignee && <span>{task.assignee}</span>}
          <button type="button" className="ds-btn" onClick={() => void load({ action: 'run', taskId: task.id })}>{t('world.runTask','Run task')}</button>
          <select aria-label={t('world.status','Status')} value={task.status} onChange={event => void load({ action: 'move', taskId: task.id, status: event.target.value })}>
            {data.columns.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
        </article>)}
      </section>)}</div>
  </section>;
}
