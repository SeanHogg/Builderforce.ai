import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { post, type InitData } from '../bridge/vscodeBridge';
import { onHostMessage } from '../bridge/bridgeTransport';
import { ProjectPageScreen } from '../screens/ProjectPageScreen';
import type { AgentWorldTab, ObjectViewModel } from '@builderforce/knowledge-graph-view';
import { hostPlace, isProjectPlace, tabOfPlace, type WorldPlace, type WorldPlaceFrame, type WorldWorkRecord } from '../../../src/panels/worldPlaceProtocol';
import { ProjectBoardPlace } from './ProjectBoardPlace';
import { useCanvasPlaces } from './useCanvasPlaces';
import type { HostedBoardProps } from './useHostedBoard';
import { InsightsPlace } from './InsightsPlace';
import { objectIdOf, reviewSiteLandmark, worldPlaceRows, type ObjectPlace } from './worldPlaceRows';

export type { ObjectPlace } from './worldPlaceRows';
/** A page of the host's own that needs no project (Knowledge, Marketplace). */
export interface HostPageProps { init: InitData; place: WorldPlace }
export interface WorldPlacePorts {
  /** A session's objects as places, to be seen until its board is up. They are worked on through that board alone. */
  loadObjects(init: InitData, session: { id: string; durable?: boolean }): Promise<{ objects: ObjectPlace[] }>;
  /** A hook: what a kind of object is called in the reader's language. */
  useKindName?(): (kind: string) => string;
  /** The pages by place kind, each on the place of the same name. */
  hostPages?: Partial<Record<WorldPlace['kind'], ComponentType<HostPageProps>>>;
  /** The session's live board under the World. What stands until it is up, or where it cannot be drawn, comes from the ports above. */
  Board: ComponentType<HostedBoardProps>;
}

const kindId = (kind: string) => kind;
const noKindNames = () => kindId;

/** The places that are a drawer tab, not a page. */
const PLACE_TABS: Partial<Record<WorldPlace['kind'], AgentWorldTab>> = { audit: 'reviews', changes: 'changes', needsYou: 'needsYou', chats: 'chats' };

/** `focus`: shows a tab beside what the World opens; `asked`: in front of it, a person asked for the tab itself. */
export function useWorldPlaces(init: InitData, focus: (tab: AgentWorldTab, asked?: boolean) => void, ports: WorldPlacePorts) {
  const [frame, setFrame] = useState<WorldPlaceFrame | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const place = frame?.place;
  const work = place?.kind === 'work' ? place.record : null;
  // Signed out, a session of the workspace cannot be read: the World is on the panel's own draft, and that one stays once signed in again.
  const onDraft = !init.signedIn && init.session?.durable === false;
  const openedSession = work?.kind === 'session' && !onDraft ? work.id : undefined;
  useEffect(() => {
    if (!onDraft) return;
    setFrame(now => (now?.place?.kind === 'work' && now.place.record.kind === 'session' ? null : now));
    setSelected(now => (now === 'work' ? null : now));
  }, [onDraft]);
  const { objects: read, failed, retry, rest } = useCanvasPlaces(init, ports, openedSession);
  // The ports are one constant of the host, so which hook this is never changes.
  const useKindName = ports.useKindName ?? noKindNames;
  const kindName = useKindName();
  const objects = useMemo(() => read.map(object => object.title ? object : { ...object, title: kindName(object.kind) }), [read, kindName]);
  useEffect(() => onHostMessage<WorldPlaceFrame>('agentWorld.place', next => {
    const place = next.place;
    const asked = place && tabOfPlace(place);
    if (asked) { focus(asked, true); return; }
    setFrame(next);
    setSelected(place?.kind ?? null);
    if (!place) return;
    if (place.kind === 'work') {
      if (place.record.kind !== 'session') focus(place.record.kind === 'chat' ? 'chats' : 'selected');
      return;
    }
    const tab = PLACE_TABS[place.kind];
    if (tab) focus(tab);
  }), [focus]);
  const onPlace = useCallback((id: string) => {
    const suffix = objectIdOf(id);
    const kind = isProjectPlace(suffix) ? suffix : hostPlace(suffix)?.kind ?? null;
    setSelected(kind ?? id);
    if (kind) post('agentWorld.place', { kind });
  }, []);
  // Object mode's Close: the selected canvas object is put down.
  const closeObject = useCallback(() => setSelected(null), []);
  const pageLabels = frame?.labels;
  const labels = useMemo(() => ({ ...init.labels, ...pageLabels }), [init.labels, pageLabels]);
  const pages = useMemo(() => worldPlaceRows(labels, []), [labels]);
  const places = useMemo(() => [...pages, ...objects], [pages, objects]);
  const panelSession = init.session;
  /** The session the World shows: the one opened in it, else this panel's own. */
  const session = useMemo(() => (openedSession === undefined ? panelSession : { id: openedSession }), [openedSession, panelSession]);
  const review = selected && reviewSiteLandmark(selected) ? places.find(row => row.id === selected) : undefined;
  const object = objects.find(item => item.id === selected);
  // A board on this device alone has no session to open by its id.
  const canvasOf = openedSession ?? (init.session?.durable === false ? undefined : init.session?.id);
  const objectBody = object ? <article><h3>{object.title}</h3><p>{kindName(object.kind)}</p>{object.detail && <p>{object.detail}</p>}
    {canvasOf && <button type="button" className="ds-btn" onClick={() => post('agentWorld.openRecord', { canvasOf, focusId: objectIdOf(object.id) })}>{labels['world.openOnCanvas'] ?? 'Open on its canvas'}</button>}</article> : null;
  let body = objectBody;
  let title = object?.title ?? review?.title;
  // The project's board, for the places panel and the shell's Board view alike.
  const board = place?.kind === 'board' ? <ProjectBoardPlace key={place.project.id} projectId={place.project.id} labels={labels} /> : undefined;
  if (selected === 'health' && place?.kind === 'health') {
    title = places.find(row => row.id === 'canvas:health')?.title;
    body = <InsightsPlace init={{ ...init, labels }} {...('project' in place ? { project: place.project } : {})} />;
  } else if (selected === place?.kind && place && 'project' in place && place.kind !== 'health') {
    title = place.kind === 'board'
      ? places.find(row => row.id === 'canvas:board')?.title
      : labels[place.kind + '.title'] ?? place.project.name;
    body = place.kind === 'board' ? board ?? null : <ProjectPageScreen init={{ ...init, project: place.project, labels }} view={place.kind} />;
  }
  const HostPage = place && selected === place.kind ? ports.hostPages?.[place.kind] : undefined;
  if (place && HostPage) {
    title = places.find(row => row.id === 'canvas:' + place.kind)?.title;
    body = <HostPage init={{ ...init, labels }} place={place} />;
  }
  const record = work && recordDetails(work, labels['world.untitledChat'] ?? 'Untitled chat');
  const details = record && <article><h3>{record.title}</h3>{record.detail && <p>{record.detail}</p>}
    {record.action && <button type="button" className="ds-btn" onClick={() => post('agentWorld.openRecord')}>{labels[record.action]}</button>}
  </article>;
  const audit = place?.kind === 'audit' ? place.codeAnalysis : null;
  if (work?.kind === 'session' && selected === 'work') { title = work.title; body = details || null; }
  const objectView: ObjectViewModel | undefined = title && (body || review) ? {
    title, running: false, chromeless: !object, graphReview: !!review, onClose: closeObject, body,
  } : undefined;
  return { work, details, change: place?.kind === 'changes' ? place : null, places, pages, closeObject, session,
    onPlace, audit, board, objectView, placesFailed: failed, retryPlaces: retry, restPlaces: rest };
}

/** A record as the drawer shows it. A chat or a session is known by its name, never by its id. */
function recordDetails(record: WorldWorkRecord, untitledChat: string): { title: string; detail?: string; action: string | null } {
  switch (record.kind) {
    case 'task': return { title: record.task.title, detail: [record.task.key, record.task.status, record.task.description].filter(Boolean).join(' · '), action: 'world.startSession' };
    case 'session': return { title: record.title, action: 'world.openSession' };
    case 'chat': return { title: record.chat.title.trim() || untitledChat, action: 'world.openChat' };
    case 'local': return { title: record.node.label, detail: [record.node.id, record.node.workStatus, record.node.sync].filter(Boolean).join(' · '), action: record.node.kind === 'ticket' ? 'world.openChat' : null };
  }
}
