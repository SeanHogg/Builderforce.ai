import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CodeAnalysisComparison, ViewSpec } from '@builderforce/agent-tools';
import { useWorldPlaces, type WorldPlacePorts } from './useWorldPlaces';
import { getPendingChanges, onPendingChanges } from '../bridge/bridgeState';
import { makeT } from '../chat/chatLabels';
import { scopeChangesToChat } from '../changes/chatChangeScope';
import type { InitData } from '../bridge/vscodeBridge';
import type { PendingChange, PendingChangeSet } from '../../../src/git/gitChangeModel';
import { parseUnifiedDiff, type FileDiff } from './diffModel';
import { buildChangeGraph, type ChangeGraph } from './changeGraph';
import { liveFiles, runningKeys, scopedActivity, useAgentWorld, useHubLog, writtenCalls } from './useAgentWorld';
import { post, request } from '../bridge/bridgeTransport';
import {
  AGENT_WORLD_CONNECT, AGENT_WORLD_GO, worldGoPlace, AGENT_WORLD_LIBRARY, AGENT_WORLD_OPEN_COMMIT, AGENT_WORLD_PROJECTS,
  AGENT_WORLD_SELECT_PROJECT, type AgentWorldLibraryAction, type AgentWorldProject, type AgentWorldProjectsReply,
} from '../../../src/panels/agentWorldFrames';
import { authedFetch } from '../bridge/authedFetch';
import { getToken, refreshToken } from '../bridge/vscodeBridge';
import { useChatChangedFiles } from '../changes/useChatChangedFiles';
import type { ChatRef, RailSnapshot } from '../../../src/chatRail/railProtocol';

import { replayWorldHistory, rewindReplay, worldBudgetMeter, type AskDecision } from '@builderforce/agent-world';
import { AgentWorldSurface, focusFromViewSpec, type AgentWorldTab, type AgentWorldCopy, type ReplaySelection, type WorldBudget } from '@builderforce/knowledge-graph-view';
import { hostWorldCopy } from './hostWorldCopy';
import './visualization.css';
import { shouldFocusChanges } from './worldChangeFocus';
import { ChangeTree } from './ChangeTree';
import { chatKeyOf, chatKeys, chatRow, nameChatAgents, useChatTitles } from './worldChats';
import { WorldSectionList, WorldSections, useWorldSections } from './WorldSections';
import { NoFolderNotice } from '../chat/NoFolderNotice';
import { SignedOutNotice } from '../chat/SignedOutBanner';
import { runKeyOfAgent } from '../../../src/agentWorld/agentRunKey';
import { canHoldRun } from '@seanhogg/builderforce-brain-embedded';
import { roomDesignerLabelsFrom } from '@builderforce/knowledge-graph-view/room-designer';
import type { RoomFurnitureKind } from '@builderforce/creation-canvas-contract';
import { roomModelReader } from './roomModelReader';
import { useRoomCrew } from './useRoomCrew';
import { useWorldRoom } from './useWorldRoom';
import { WorldRoomTab } from './WorldRoomTab';

const chatFileReader = {
  async chatChangedFiles(chatId: ChatRef) {
    return (await request<RailSnapshot>('local.chatRail', { action: 'read', chatId })).chatChangedFiles ?? null;
  },
};

/** The workspace's projects for the shell's switcher, refreshed on project change (`agentWorld.projects`). */
function useWorldProjects(projectId: number | undefined, tenantId: number | undefined): readonly AgentWorldProject[] | undefined {
  const [projects, setProjects] = useState<readonly AgentWorldProject[]>();
  useEffect(() => {
    let live = true;
    setProjects(undefined);
    request<AgentWorldProjectsReply>(AGENT_WORLD_PROJECTS)
      .then((reply) => { if (live) setProjects(reply.projects); })
      .catch((error) => {
        if (live) setProjects([]);
        console.warn('[agent world] the projects could not be listed', error);
      });
    return () => { live = false; };
  }, [projectId, tenantId]);
  return projects;
}


const onProject = (id: string) => post(AGENT_WORLD_SELECT_PROJECT, { id });
const onLibrary = (action: AgentWorldLibraryAction) => post(AGENT_WORLD_LIBRARY, { action });
const onConnect = (id: string) => post(AGENT_WORLD_CONNECT, { id });
/** The world's Pause / Resume chip: the same `run.pause` the composer posts, keyed by the run its agent names. */
const onPause = (agentId: string, paused: boolean) => {
  const chatId = runKeyOfAgent(agentId);
  if (chatId !== undefined) post('run.pause', { chatId, paused });
};
/**
 * Only an agent whose run the host can hold: one that names a run of this editor (a chat or one of its sub-agents) AND whose mirrored
 * snapshot says the kernel runs it (`canHoldRun`): a local ACP agent's turn, a named or a workforce agent cannot be held.
 */
const canPause = (agentId: string) => canHoldRun(runKeyOfAgent(agentId) ?? null);
const onGo = (target: string): boolean => {
  if (!worldGoPlace(target)) return false;
  post(AGENT_WORLD_GO, { target });
  return true;
};

function useHostPendingChanges(hostValue: PendingChangeSet | null | undefined): PendingChangeSet | null {
  const [host, setHost] = useState<PendingChangeSet | null>(hostValue ?? null);
  useEffect(() => { if (hostValue !== undefined) setHost(hostValue); }, [hostValue]);
  useEffect(() => {
    const current = getPendingChanges();
    if (current) setHost(current);
    return onPendingChanges((next) => { if (next) setHost(next); });
  }, []);
  return host;
}


interface Props {
  stageLabels?: import('@builderforce/knowledge-graph-view').KnowledgeGraphLabels;
  init: InitData;
  ports: WorldPlacePorts;
  copy: AgentWorldCopy;
  stage(analysis: CodeAnalysisComparison | null): ReactNode;
  diffText?: string;
  reviewing?: boolean;
  knowledgeRequests?: number;
  spec?: ViewSpec | null;
}
export function AgentWorldHost({init, ports, copy: sharedCopy, stageLabels, stage, spec, diffText, reviewing, knowledgeRequests}: Props) {
  const labels = init.labels;
  const t = makeT(labels);
  const copy = useMemo(() => hostWorldCopy(sharedCopy), [sharedCopy]);
  // The HQ room: the same Room designer as the web canvas, kept in `.builderforce/hq.room.json` (`useWorldRoom`).
  const roomLabels = useMemo(() => roomDesignerLabelsFrom(makeT(labels), 'worldRoom'), [labels]);
  const pieceName = useCallback((kind: string) => roomLabels.kind[kind as RoomFurnitureKind] ?? kind, [roomLabels]);
  const readModel = useMemo(() => roomModelReader(init.baseUrl), [init.baseUrl]);
  const worldRoom = useWorldRoom(pieceName, readModel);
  const pendingChanges = init.pendingChanges;
  const [focusTab, setFocusTab] = useState<{ tab: AgentWorldTab; nonce: number }>();
  const nonce = useRef(0);
  const focus = useCallback((tab: AgentWorldTab) => setFocusTab({ tab, nonce: ++nonce.current }), []);
  const destinations = useWorldPlaces(init, focus, ports);
  const requested = useMemo(() => focusFromViewSpec(spec), [spec]);
  useEffect(() => { if (spec?.chat || spec?.agents || spec?.replay) focus(requested.initialTab); }, [requested, spec, focus]);
  const view = useAgentWorld();
  const world = view.world;
  const { lines: events, log } = useHubLog();
  const projects = useWorldProjects(init.project?.id, init.tenantId);
  // The workforce meter: the day's running total against its cap (`budget.updated`); no cap ⇒ no meter.
  const budget: WorldBudget | undefined = useMemo(() => worldBudgetMeter({ spentMc: world.spentMc, capMc: world.capMc, budgetCap: world.budgetCap }), [world.spentMc, world.capMc, world.budgetCap]);
  // The host checks the sha and builds the GitHub URL from the workspace remote (`visualizationPanel.ts`).
  const openOnGithub = useCallback((selection: ReplaySelection) => {
    const sha = selection.mode === 'range' ? selection.to : selection.commit;
    if (sha) post(AGENT_WORLD_OPEN_COMMIT, { sha });
  }, []);
  const watched = requested.chats.find(chat => chat.watching)?.id;
  const key = watched?.replace(/^(?:chat|child):/, '');
  const chatRecord = destinations.work?.kind === 'chat' ? destinations.work : null;
  const chatId = chatRecord?.runKey ?? chatKeyOf(watched);
  const api = useMemo(() => authedFetch(init.baseUrl, getToken, refreshToken), [init.baseUrl]);
  const chatFiles = useChatChangedFiles(api, chatFileReader, chatRecord?.id ?? chatId ?? key ?? null, chatRecord ? false : chatId === null || chatId < 0,
    world.files.at(-1)?.seq ?? 0);
  const running = useMemo(() => runningKeys(world, chatId), [world, chatId]);
  const shown = useMemo(() => scopedActivity(world, chatId), [world, chatId]);
  const asked = requested.chats[0]?.id;
  const keys = useMemo(() => chatKeys(shown.agents, chatId, chatKeyOf(asked)), [shown, chatId, asked]);
  const untitled = t('world.untitledChat', 'Untitled chat');
  const titleOf = useChatTitles(keys, world.agents, running.join(','), untitled);
  const activity = useMemo(() => nameChatAgents(shown, titleOf), [shown, titleOf]);
  const rewindActivity = useCallback((at: number) => nameChatAgents(scopedActivity(rewindReplay(log, at), chatId), titleOf), [log, chatId, titleOf]);
  const { crew, rewind } = useRoomCrew(worldRoom.design, activity, rewindActivity);
  const onAnswer = async (decision: AskDecision) => {
    const pending = activity.asks.find(ask => ask.id === decision.askId);
    if (!pending) return;
    await request('run.confirm', { worldAsk: decision.askId, openedSeq: pending.openedSeq, ok: decision.approved, answer: decision.answer });
  };
  const toolCalls = useMemo(() => writtenCalls(world, chatId), [world, chatId]);

  const pinned = useRef(false);
  const pinTab = useCallback(() => { pinned.current = true; }, []);
  const seenFileSeq = useRef(0);
  const priorRun = useRef('');
  const [hasWritten, setHasWritten] = useState(false);
  useEffect(() => {
    const ids = running.join(',');
    if (priorRun.current !== ids) { priorRun.current = ids; pinned.current = false; }
    const fresh = liveFiles(view, seenFileSeq.current, chatId);
    seenFileSeq.current = Math.max(seenFileSeq.current, ...world.files.map(file => file.seq));
    if (!fresh.length) return;
    setHasWritten(true);
    if (shouldFocusChanges(fresh.length, !!reviewing, pinned.current)) { pinned.current = true; focus('changes'); }
  }, [view, world.files, chatId, running, reviewing, focus]);
  useEffect(() => { if (knowledgeRequests) pinned.current = true; }, [knowledgeRequests]);
  const changes = useHostPendingChanges(pendingChanges);

  // ── The tree (AC4) ───────────────────────────────────────────────────────────
  const flat: PendingChange[] = useMemo(() => changes?.repos.flatMap((repo) => repo.changes) ?? [], [changes]);

  /**
   * Scope to THIS chat before building the graph, not after: `buildChangeGraph` takes
   * the whole `PendingChangeSet`, and a post-filter on `ChangeGraph.nodes` would drop
   * edges whose endpoint went out of scope and leave a node pointing at a file that
   * is no longer listed. Narrowing the input keeps the graph internally consistent.
   *
   * No file list ⇒ everything in the working tree. Hiding unattributable work behind
   * an empty state would read as "nothing changed", which is the worse lie.
   */
  const scoped: PendingChangeSet = useMemo(() => {
    if (!changes) return { total: 0, repos: [] };
    const keep = !destinations.change && chatFiles ? scopeChangesToChat(flat, chatFiles) : flat;
    if (keep.length === flat.length) return changes;
    const kept = new Set(keep);
    return { ...changes, total: keep.length, repos: changes.repos.map((repo) => ({
      ...repo,
      changes: repo.changes.filter((c) => kept.has(c)),
    })) };
  }, [changes, flat, chatFiles, destinations.change]);

  // Untracked files have no diff in `git diff` output, so they are passed in by path
  // and rendered from their own content — see `parseUnifiedDiff`'s second parameter.
  const untracked = useMemo(() => flat.filter((c) => c.status === 'untracked').map((c) => c.relativePath), [flat]);
  const diffs: FileDiff[] = useMemo(() => (diffText ? parseUnifiedDiff(diffText, untracked) : []), [diffText, untracked]);

  const visible: ChangeGraph = useMemo(
    () => buildChangeGraph(scoped, diffs, toolCalls),
    [scoped, diffs, toolCalls],
  );

  const chats = useMemo(() => {
    if (chatRecord) return [{ id: String(chatRecord.runKey ?? chatRecord.id), title: chatRecord.chat.title.trim() || untitled, watching: true }];
    if (requested.chats.length === 0) return keys.map(key => chatRow(key, chatId, titleOf));
    return requested.chats.map(row => {
      const key = chatKeyOf(row.id);
      return { ...row, title: key === null ? untitled : titleOf(key) };
    });
  }, [chatRecord, requested, keys, chatId, titleOf, untitled]);
  // The requests list is read all along, for its count; the other lists only while their tab shows them.
  const needs = useWorldSections('needsYou');

  return <section className="bf-agent-world" aria-label={t('viz.ariaLabel', 'Agent World')} data-view="world">
    {destinations.placesFailed && <div className="bf-notice" role="status">
      <span>{t('world.placesFailed', "This session's objects could not be read again. What you see may be out of date.")}</span>
      <button type="button" className="ds-btn sm" onClick={destinations.retryPlaces}>{t('world.retry', 'Try again')}</button>
    </div>}
    {worldRoom.refused && <div className="bf-notice" role="status">
      <span>{t('world.roomEditRefused', 'The office was changed somewhere else, so your change was not saved. Apply it to the office you see now, or discard it.')}</span>
      <button type="button" className="ds-btn sm" onClick={worldRoom.refused.apply}>{t('world.roomEditApply', 'Apply my change')}</button>
      <button type="button" className="ds-btn sm" onClick={worldRoom.refused.discard}>{t('world.roomEditDiscard', 'Discard')}</button>
    </div>}
    <AgentWorldSurface {...(stageLabels && { stageLabels })} copy={copy} worldState={crew} onAnswer={onAnswer} stage={stage(destinations.audit)}
      replayHistory={replayWorldHistory} replay={requested.replay} agents={requested.agents}
      chats={chats} focusTab={focusTab} onTab={pinTab} hostNeedsCount={needs?.count ?? 0}
      selected={destinations.work?.kind === 'local' ? { id: destinations.work.node.key, title: destinations.work.node.label } :
        destinations.work?.kind === 'task' ? { id: String(destinations.work.task.id), title: destinations.work.task.title } : undefined}
      places={destinations.places} onPlace={destinations.onPlace} {...(destinations.interior && { interior: destinations.interior })}
      room={worldRoom.room} placePanels={{ room: <WorldRoomTab world={worldRoom} labels={roomLabels} agents={activity.agents} places={destinations.places} /> }}
      {...(init.project && { siteName: init.project.name })}
      workspacePicker={{ label: t('world.workspacePicker', 'Switch or create a workspace'),
        projectLabel: t('world.projectPicker', 'Select or create a project…'), open: () => onLibrary('workspace') }}
      {...(projects && { projects })} onProject={onProject} onLibrary={onLibrary} onConnect={onConnect} onPause={onPause} canPause={canPause} onGo={onGo} rewind={rewind}
      {...(destinations.board && { board: destinations.board })} {...(destinations.objectView && { objectView: destinations.objectView })}
      events={events} onOpenOnGithub={openOnGithub} {...(budget && { budget })} {...(changes?.repos[0]?.branch && { branch: changes.repos[0].branch })}
      tabPanels={{
        needsYou: <>{!init.signedIn && <SignedOutNotice labels={labels} />}<NoFolderNotice init={init} />
          <WorldSectionList group="needsYou" frame={needs} labels={labels} empty={init.signedIn && activity.asks.length === 0 ? copy.emptyNeedsYou : undefined} /></>,
        chats: <>{chatRecord && destinations.details}<WorldSections group="chats" labels={labels} empty={chats.length === 0 ? copy.emptyChats : undefined} /></>,
        ...(destinations.work?.kind === 'task' || destinations.work?.kind === 'local' ? { selected: destinations.details } : {}),
        reviews: destinations.audit && <article><h3>{destinations.audit.current.source.scope}</h3><p>{destinations.audit.current.source.commit}</p>{destinations.audit.current.tools.map(tool => <p key={tool.name}>{tool.name} {tool.version} · {tool.status}{tool.error && <span> · {tool.error}</span>}</p>)}</article>,
        changes: <><WorldSections group="changes" labels={labels} /><ChangeTree focus={destinations.change} graph={visible} labels={labels} hasEverWritten={hasWritten} /></> }} />
  </section>;
}
