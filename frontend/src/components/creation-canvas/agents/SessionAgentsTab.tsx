import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useErrorText } from '@/i18n/useErrorMessage';
import { takesNoAssignments } from '@/lib/canvas/awaitingServer';
import { assignSessionAgent } from '@/lib/sessionAgents/assignAgent';
import { optionKey } from '@/lib/sessionAgents/sessionAgentRoster';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { getModality, hasLivePreview } from '@/lib/modality';
import { cardAddress, sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import { serverSessionOf, type CanvasBoardBridge } from '../canvasBoardBridge';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { creationObjectName } from '../creationObjectRegistry';
import { useAwaitingServerText } from '../hooks/useAwaitingServer';
import { DraftSessionSave } from './DraftSessionSave';
import { SessionAgentList } from './SessionAgentList';
import { SessionAgentPanel } from './SessionAgentPanel';
import { SessionAgentPicker } from './SessionAgentPicker';
import { useSessionRoster } from './useSessionRoster';
import styles from './sessionAgents.module.css';

interface SessionAgentsTabProps {
  board: CanvasBoardBridge;
  /** The agent somebody asked for; a new `nonce` asks again. */
  focus?: { agentId?: string; nonce: number } | undefined;
  canRun: boolean;
  /** The launch, review and events of the app's own workforce, when it has one. */
  workforce?: ReactNode;
}

/** The World's Agents tab in a session: pick an agent, give it work, and follow it. */
export function SessionAgentsTab({ board, focus, canRun, workforce }: SessionAgentsTabProps) {
  const t = useTranslations('sessionAgents');
  const draft = board.persistence === 'local';
  const sessionId = serverSessionOf(board);
  const awaitingText = useAwaitingServerText(board.awaitingServer);
  return (
    <div className={styles.tab}>
      {sessionId !== null
        ? <SessionAgents board={board} sessionId={sessionId} focus={focus} canRun={canRun} />
        : <p className={styles.hint}>{draft ? t('draftSession') : awaitingText}</p>}
      {draft && canRun && board.edits !== null && <DraftSessionSave />}
      {workforce && board.agentNodes.length > 0 && (
        // Where no agent can be assigned the app's own agents are the only ones that work; asked for with no agent named, they are what was asked for.
        <AppTeam opened={draft || takesNoAssignments(board.awaitingServer) || (focus !== undefined && focus.agentId === undefined)} request={focus?.nonce}>{workforce}</AppTeam>
      )}
    </div>
  );
}

/** The app's own agents, folded under the session's. `opened` unfolds it, again on each new `request`; a person can still fold it. */
function AppTeam({ opened, request, children }: { opened: boolean; request: number | undefined; children: ReactNode }) {
  const t = useTranslations('sessionAgents');
  const fold = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (opened && fold.current) fold.current.open = true;
  }, [opened, request]);
  return (
    <details ref={fold} className={styles.more}>
      <summary>{t('appTeam')}</summary>
      {children}
    </details>
  );
}

function SessionAgents({ board, sessionId, focus, canRun }: Omit<SessionAgentsTabProps, 'workforce'> & { sessionId: string }) {
  const t = useTranslations('sessionAgents');
  const errorText = useErrorText();
  const { assigned: agents, failed, options, named } = useSessionRoster(board);
  const canEdit = board.edits !== null;
  const mayRun = canRun && canEdit;
  const { sessionApp, showApp } = useCanvasLensScope();
  const { startNewApp } = sessionApp;
  const projectKey = sessionApp.app ? String(sessionApp.app.store.id) : null;
  const siteId = sessionApp.app?.nodeId ?? null;
  const title = sessionApp.app?.title;
  const noPreview = sessionApp.app !== null && !hasLivePreview(getModality(sessionApp.app.modality));
  const app = useMemo<SessionAppRuntime>(() => ({
    projectKey, siteId, noPreview, ...(title && { title }),
    open: (nothingToRun) => {
      showApp();
      // An app opened for the first time starts itself. One already open that was stopped, or failed, starts only when told; one not
      // on screen yet is told as soon as it is.
      if (siteId !== null) sendWorkspaceCommand(cardAddress(siteId), { type: 'run', ...(nothingToRun && { nothingToRun }) }, { whenReady: true });
    },
    openNew: () => { startNewApp(); showApp(); },
  }), [projectKey, siteId, noPreview, title, showApp, startNewApp]);
  const objects = useMemo(() => board.objects.map((object) => ({ id: object.id, name: creationObjectName(object.data) })), [board.objects]);

  const [selected, setSelected] = useState<string | null>(focus?.agentId ?? null);
  /** The list of who can be assigned is open over the list of who is. */
  const [picking, setPicking] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asked, setAsked] = useState(focus?.nonce);
  const open = (agentRef: string | null) => { setSelected(agentRef); setPicking(false); setProblem(null); };
  if (focus && focus.nonce !== asked) {
    setAsked(focus.nonce);
    open(focus.agentId ?? null);
  }
  /** Give the agent a place here and open it. Somebody who may only look just opens it. */
  const assign = async (agentRef: string) => {
    const free = canEdit && !agents?.some((agent) => agent.agentRef === agentRef) ? named(agentRef) : undefined;
    if (free) {
      setAssigning(true);
      setProblem(null);
      try {
        await assignSessionAgent(sessionId, free);
      } catch (error) {
        // error-logging: the API client has reported the failed request; the list says why nobody was assigned.
        setProblem(t('assign.failed', { name: free.name, reason: errorText(error) }));
        return;
      } finally {
        setAssigning(false);
      }
    }
    open(agentRef);
  };

  if (!agents) return <p role={failed ? 'alert' : 'status'} className={styles.hint}>{t(failed ? 'loadFailed' : 'loading')}</p>;
  // Asked for by its figure, which names a manifest agent by its bare id.
  const option = selected === null ? undefined : named(selected);
  if (!option && agents.length > 0 && !picking) {
    return <SessionAgentList sessionId={sessionId} options={options} assigned={agents} objects={objects} canAssign={canEdit} onOpen={open} onAssign={() => setPicking(true)} />;
  }
  if (!option) {
    return (
      <SessionAgentPicker
        sessionId={sessionId} options={options} assigned={agents} canCreate={canEdit} busy={assigning} problem={problem}
        onPick={(agentRef) => void assign(agentRef)} {...(agents.length > 0 && { onBack: () => open(null) })}
      />
    );
  }
  return (
    <SessionAgentPanel
      key={optionKey(option)} sessionId={sessionId} option={option} assigned={agents.find((agent) => agent.agentRef === option.ref)}
      objects={objects} app={app} canEdit={canEdit} canRun={mayRun} onBack={() => open(null)}
      onShow={() => board.openWorldAgent?.(option.ref, { onlyFrom: 'app' })} onAnswer={() => board.openWorldAgent?.(option.ref, { tab: 'needsYou' })}
    />
  );
}
