import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CodeAnalysisComparison, ViewSpec } from '@builderforce/agent-tools';
import { useWorldPlaces, type WorldPlacePorts } from './useWorldPlaces';
import { makeT } from '../chat/chatLabels';
import { scopeChangesToChat } from '../changes/chatChangeScope';
import type { InitData } from '../bridge/vscodeBridge';
import type { PendingChange, PendingChangeSet } from '../../../src/git/gitChangeModel';
import { parseUnifiedDiff, type FileDiff } from './diffModel';
import { buildChangeGraph, type ChangeGraph } from './changeGraph';
import { liveFiles, runningKeys, scopedActivity, useAgentWorld, useHubLog, writtenCalls } from './useAgentWorld';
import { post, request } from '../bridge/bridgeTransport';
import { AGENT_WORLD_OPEN_COMMIT } from '../../../src/panels/agentWorldFrames';
import { authedFetch } from '../bridge/authedFetch';
import { getToken, refreshToken } from '../bridge/vscodeBridge';
import { useChatChangedFiles } from '../changes/useChatChangedFiles';
import { canPause, chatFileReader, onConnect, onGo, onLibrary, onPause, onProject, useHostPendingChanges, useWorldProjects } from './worldHostFrames';

import { replayWorldHistory, rewindReplay, worldBudgetMeter, type AskDecision, type WorldState } from '@builderforce/agent-world';
import { AgentWorldSurface, focusFromViewSpec, hostedWorldContract, worldHostProps, type AgentWorldTab, type AgentWorldCopy, type ReplaySelection, type WorldBudget } from '@builderforce/knowledge-graph-view';
import { BrainMark } from '@seanhogg/builderforce-brain-ui';
import { hostWorldCopy } from './hostWorldCopy';
import './visualization.css';
import { shouldFocusChanges } from './worldChangeFocus';
import { ChangeTree } from './ChangeTree';
import { chatKeyOf, chatKeys, chatRow, nameChatAgents, useChatTitles } from './worldChats';
import { WorldSectionList, WorldSections, useWorldSections } from './WorldSections';
import { NoFolderNotice } from '../chat/NoFolderNotice';
import { SignedOutNotice } from '../chat/SignedOutBanner';
import { scopedRewind, useHostedBoard, useWorldOfBoth } from './useHostedBoard';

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
  const pendingChanges = init.pendingChanges;
  const [focusTab, setFocusTab] = useState<{ tab: AgentWorldTab; nonce: number; quiet?: boolean }>();
  const nonce = useRef(0);
  // Quiet: what this host opens beside the tab (a place, an object) stays in front. What a person asks for by name comes before it.
  const focus = useCallback((tab: AgentWorldTab) => setFocusTab({ tab, nonce: ++nonce.current, quiet: true }), []);
  const bring = useCallback((tab: AgentWorldTab) => setFocusTab({ tab, nonce: ++nonce.current }), []);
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
  const answer = useCallback(async (decision: AskDecision) => {
    const pending = activity.asks.find(ask => ask.id === decision.askId);
    if (pending) await request('run.confirm', { worldAsk: decision.askId, openedSeq: pending.openedSeq, ok: decision.approved, answer: decision.answer });
    return pending !== undefined;
  }, [activity]);

  // The session's live board under this World (`HostedWorldBoard`): the web canvas, which gives the World all it gives its own,
  // its office (the session's room object) with it.
  const { board, box, state: boardState, onState, ports: boardPorts } = useHostedBoard(destinations.session);
  // This host's chat stands beside the World, in a view of its own: the header's button shows it.
  const chat = useMemo(() => ({ toggle: () => boardPorts.askBrain() }), [boardPorts]);
  const { restPlaces } = destinations;
  const boardUp = board !== null;
  useEffect(() => restPlaces(boardUp), [restPlaces, boardUp]);
  const boardHostWorld = useMemo<WorldState>(() => ({ ...world, ...activity }), [world, activity]);
  const both = useWorldOfBoth(board, { pages: destinations.pages, places: destinations.places, onPlace: destinations.onPlace, closeObject: destinations.closeObject,
    objectView: destinations.objectView, worldState: activity, rewind: rewindActivity, answer });
  const { rewind: rewindBoth } = both;
  const rewindWorld = useCallback((at: number) => (board ? nameChatAgents(scopedRewind(rewindBoth(at), chatId), titleOf) : rewindBoth(at)), [board, rewindBoth, chatId, titleOf]);
  const { nonce: agentsAsked, tab: askedTab = 'agents' } = board?.agentsRequest ?? {};
  useEffect(() => { if (agentsAsked !== undefined) bring(askedTab); }, [agentsAsked, askedTab, bring]);
  const contract = useMemo(() => hostedWorldContract(board, boardState, copy), [board, boardState, copy]);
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
    {destinations.placesFailed && !board && <div className="bf-notice" role="status">
      <span>{t('world.placesFailed', "This session's objects could not be read again. What you see may be out of date.")}</span>
      <button type="button" className="ds-btn sm" onClick={destinations.retryPlaces}>{t('world.retry', 'Try again')}</button>
    </div>}
    <div className="bf-agent-world__stage" {...(box ?? {})}>
    <ports.Board init={init} session={destinations.session} ports={boardPorts} world={boardHostWorld} log={log} onState={onState} />
    <AgentWorldSurface {...(stageLabels && { stageLabels })} copy={copy} worldState={both.worldState} onAnswer={both.onAnswer} stage={stage(destinations.audit)}
      logo={<BrainMark size={22} />} brain={chat} {...(board?.session && { session: board.session })}
      replayHistory={replayWorldHistory} replay={requested.replay} agents={requested.agents}
      chats={chats} focusTab={focusTab} onTab={pinTab} hostNeedsCount={needs?.count ?? 0}
      selected={destinations.work?.kind === 'local' ? { id: destinations.work.node.key, title: destinations.work.node.label } :
        destinations.work?.kind === 'task' ? { id: String(destinations.work.task.id), title: destinations.work.task.title } : undefined}
      places={both.places} onPlace={both.onPlace}
      {...(init.project && { siteName: init.project.name })}
      workspacePicker={{ label: t('world.workspacePicker', 'Switch or create a workspace'),
        projectLabel: t('world.projectPicker', 'Select or create a project…'), open: () => onLibrary('workspace') }}
      {...(projects && { projects })} onProject={onProject} onLibrary={onLibrary} onConnect={onConnect} onPause={onPause} canPause={canPause} onGo={onGo} rewind={rewindWorld}
      {...(destinations.board && { board: destinations.board })} {...(both.objectView && { objectView: both.objectView })}
      events={events} onOpenOnGithub={openOnGithub} {...(budget && { budget })} {...(changes?.repos[0]?.branch && { branch: changes.repos[0].branch })}
      {...worldHostProps(contract, { copy, tabPanels: {
        needsYou: <>{!init.signedIn && <SignedOutNotice labels={labels} />}<NoFolderNotice init={init} />
          <WorldSectionList group="needsYou" frame={needs} labels={labels} empty={init.signedIn && both.worldState.asks.length === 0 ? copy.emptyNeedsYou : undefined} /></>,
        chats: <>{chatRecord && destinations.details}<WorldSections group="chats" labels={labels} empty={chats.length === 0 ? copy.emptyChats : undefined} /></>,
        ...(destinations.work?.kind === 'task' || destinations.work?.kind === 'local' ? { selected: destinations.details } : {}),
        reviews: destinations.audit && <article><h3>{destinations.audit.current.source.scope}</h3><p>{destinations.audit.current.source.commit}</p>{destinations.audit.current.tools.map(tool => <p key={tool.name}>{tool.name} {tool.version} · {tool.status}{tool.error && <span> · {tool.error}</span>}</p>)}</article>,
        changes: <><WorldSections group="changes" labels={labels} /><ChangeTree focus={destinations.change} graph={visible} labels={labels} hasEverWritten={hasWritten} /></> } })} />
    </div>
  </section>;
}
