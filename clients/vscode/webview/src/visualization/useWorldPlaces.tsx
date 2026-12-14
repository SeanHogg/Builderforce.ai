import { useCallback, useEffect, useState } from 'react';
import { onIntent, post, type InitData } from '../bridge/vscodeBridge';
import { onHostMessage } from '../bridge/bridgeTransport';
import { Project360Screen } from '../screens/Project360Screen';
import { ProjectPageScreen } from '../screens/ProjectPageScreen';
import type { AgentWorldTab } from '@builderforce/knowledge-graph-view';
import type { WorldPlaceFrame } from '../../../src/panels/worldPlaceProtocol';
import { ProjectBoardPlace } from './ProjectBoardPlace';

export interface ObjectPlace { id: string; title: string; kind: string; detail?: string }
export interface WorldPlacePorts {
  loadObjects(init: InitData, session: NonNullable<InitData['session']>): Promise<ObjectPlace[]>;
}

function useCanvasPlaces(init: InitData, loadObjects: WorldPlacePorts['loadObjects']) {
  const [objects, setObjects] = useState<ObjectPlace[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const session = init.session;
    if (!session) return;
    let generation = 0;
    const load = async () => {
      const mine = ++generation;
      try {
        const rows = await loadObjects(init, session);
        if (mine === generation) { setObjects(rows); setError(''); }
      } catch (reason) {
        if (mine === generation) { setObjects([]); setError(String(reason)); }
      }
    };
    void load();
    const refresh = () => void load();
    window.addEventListener('focus', refresh);
    const off = onIntent(intent => { if (intent.kind === 'revalidate') refresh(); });
    return () => { generation++; window.removeEventListener('focus', refresh); off(); };
  }, [init, loadObjects]);
  return { objects, error };
}

export function useWorldPlaces(init: InitData, focus: (tab: AgentWorldTab) => void, ports: WorldPlacePorts) {
  const [frame, setFrame] = useState<WorldPlaceFrame | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const { objects, error } = useCanvasPlaces(init, ports.loadObjects);
  useEffect(() => onHostMessage<WorldPlaceFrame>('agentWorld.place', next => {
    setFrame(next); setSelected(next.place?.kind ?? null); if (next.place) focus(next.place.kind === 'audit' ? 'reviews' : 'places');
  }), [focus]);
  const onPlace = useCallback((id: string) => {
    setSelected(id);
    if (id === 'board' || id === 'health') post('agentWorld.place', { kind: id });
  }, []);
  const place = frame?.place;
  const labels = { ...init.labels, ...frame?.labels };
  const object = objects.find(item => item.id === selected);
  let body = object ? <article><h3>{object.title}</h3><p>{object.kind}</p>{object.detail && <p>{object.detail}</p>}</article> : null;
  if (selected === place?.kind && place && 'project' in place) {
    const context = { ...init, project: place.project, labels };
    if (place.kind === 'board') body = <ProjectBoardPlace key={place.project.id} projectId={place.project.id} labels={labels} />;
    else if (place.kind === 'health') body = <Project360Screen init={context} />;
    else body = <ProjectPageScreen init={context} view={place.kind} />;
  }
  const audit = place?.kind === 'audit' ? place.codeAnalysis : null;
  return { places: [{ id: 'board', title: labels['world.board'] ?? 'Board' }, { id: 'health', title: labels['world.health'] ?? 'Project health' }, ...objects],
    onPlace, placesBody: <>{body}{error && <p role="status">{error}</p>}</>, audit };
}
