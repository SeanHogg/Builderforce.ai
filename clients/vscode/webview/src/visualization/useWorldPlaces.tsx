import { useCallback, useEffect, useState } from 'react';
import { onIntent, post, type InitData } from '../bridge/vscodeBridge';
import { onHostMessage } from '../bridge/bridgeTransport';
import { Project360Screen } from '../screens/Project360Screen';
import { ProjectPageScreen } from '../screens/ProjectPageScreen';
import type { AgentWorldTab, ObjectViewModel } from '@builderforce/knowledge-graph-view';
import { isProjectPlace, type WorldPlaceFrame, type WorldWorkRecord } from '../../../src/panels/worldPlaceProtocol';
import { ProjectBoardPlace } from './ProjectBoardPlace';
import { reviewSiteLandmark, worldPlaceRows, type ObjectPlace } from './worldPlaceRows';

export type { ObjectPlace } from './worldPlaceRows';
export interface WorldPlacePorts {
  loadObjects(init: InitData, session: { id: string; durable?: boolean }): Promise<ObjectPlace[]>;
}

function useCanvasPlaces(init: InitData, loadObjects: WorldPlacePorts['loadObjects'], sessionId?: string) {
  const [objects, setObjects] = useState<ObjectPlace[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const session = sessionId ? { id: sessionId, durable: true } : init.session;
    if (!session) { setObjects([]); setError(''); return; }
    setObjects([]);
    let generation = 0;
    const load = async () => {
      const mine = ++generation;
      try {
        const rows = await loadObjects(init, session);
        if (mine === generation) { setObjects(rows); setError(''); }
      } catch (reason) {
        if (mine === generation) { setObjects([]); setError(String(reason)); console.warn('[agent world] Could not load places', reason); }
      }
    };
    void load();
    const refresh = () => void load();
    window.addEventListener('focus', refresh);
    const off = onIntent(intent => { if (intent.kind === 'revalidate') refresh(); });
    return () => { generation++; window.removeEventListener('focus', refresh); off(); };
  }, [init, loadObjects, sessionId]);
  return { objects, error };
}

export function useWorldPlaces(init: InitData, focus: (tab: AgentWorldTab) => void, ports: WorldPlacePorts) {
  const [frame, setFrame] = useState<WorldPlaceFrame | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const place = frame?.place;
  const work = place?.kind === 'work' ? place.record : null;
  const { objects, error } = useCanvasPlaces(init, ports.loadObjects, work?.kind === 'session' ? work.id : undefined);
  useEffect(() => onHostMessage<WorldPlaceFrame>('agentWorld.place', next => {
    setFrame(next);
    const place = next.place;
    setSelected(place?.kind ?? null);
    if (!place) return;
    if (place.kind === 'work') {
      if (place.record.kind !== 'session') focus(place.record.kind === 'chat' ? 'chats' : 'selected');
    } else if (place.kind === 'audit' || place.kind === 'changes') {
      focus(place.kind === 'audit' ? 'reviews' : 'changes');
    }
  }), [focus]);
  const onPlace = useCallback((id: string) => {
    const suffix = id.startsWith('canvas:') ? id.slice(7) : null;
    const kind = isProjectPlace(suffix) ? suffix : null;
    setSelected(kind ?? id);
    if (kind) post('agentWorld.place', { kind });
  }, []);
  // Object mode's Close: the selected canvas object is put down.
  const closeObject = useCallback(() => setSelected(null), []);
  const labels = { ...init.labels, ...frame?.labels };
  const places = worldPlaceRows(labels, objects);
  const review = selected && reviewSiteLandmark(selected) ? places.find(row => row.id === selected) : undefined;
  const object = objects.find(item => item.id === selected);
  const objectBody = object ? <article><h3>{object.title}</h3><p>{object.kind}</p>{object.detail && <p>{object.detail}</p>}</article> : null;
  let body = objectBody;
  let title = object?.title ?? review?.title;
  // The project's board, for the places panel and the shell's Board view alike.
  const board = place?.kind === 'board' ? <ProjectBoardPlace key={place.project.id} projectId={place.project.id} labels={labels} /> : undefined;
  if (selected === place?.kind && place && 'project' in place) {
    title = place.kind === 'board' || place.kind === 'health'
      ? places.find(row => row.id === 'canvas:' + place.kind)?.title
      : labels[place.kind + '.title'] ?? place.project.name;
    const context = { ...init, project: place.project, labels };
    if (place.kind === 'board') body = board ?? null;
    else if (place.kind === 'health') body = <Project360Screen init={context} />;
    else body = <ProjectPageScreen init={context} view={place.kind} />;
  }
  const record = work && recordDetails(work);
  const details = record && <article><h3>{record.title}</h3><p>{record.detail}</p>
    {record.action && <button type="button" className="ds-btn" onClick={() => post('agentWorld.openRecord')}>{labels[record.action]}</button>}
  </article>;
  const audit = place?.kind === 'audit' ? place.codeAnalysis : null;
  if (work?.kind === 'session' && selected === 'work') { title = work.title; body = details || null; }
  const objectView: ObjectViewModel | undefined = title && (body || review) ? {
    title, running: false, chromeless: !object, graphReview: !!review, onClose: closeObject, body: <>{body}{error && <p role="status">{error}</p>}</>,
  } : undefined;
  return { work, details, change: place?.kind === 'changes' ? place : null, places,
    onPlace, audit, board, objectView };
}

function recordDetails(record: WorldWorkRecord) {
  switch (record.kind) {
    case 'task': return { title: record.task.title, detail: [record.task.key, record.task.status, record.task.description].filter(Boolean).join(' · '), action: 'world.startSession' };
    case 'session': return { title: record.title, detail: record.id, action: 'world.openSession' };
    case 'chat': return { title: record.chat.title, detail: String(record.id), action: 'world.openChat' };
    case 'local': return { title: record.node.label, detail: [record.node.id, record.node.workStatus, record.node.sync].filter(Boolean).join(' · '), action: record.node.kind === 'ticket' ? 'world.openChat' : null };
  }
}
