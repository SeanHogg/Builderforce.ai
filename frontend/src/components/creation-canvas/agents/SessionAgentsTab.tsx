import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { takesNoAssignments } from '@/lib/canvas/awaitingServer';
import { figureIdOf } from '@/lib/sessionAgents/sessionAgentRoster';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { getModality, hasLivePreview } from '@/lib/modality';
import { cardAddress, sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import { serverSessionOf, type CanvasBoardBridge } from '../canvasBoardBridge';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { creationObjectName } from '../creationObjectRegistry';
import { useAwaitingServerText } from '../hooks/useAwaitingServer';
import { DraftSessionSave } from './DraftSessionSave';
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
  const { assigned: agents, failed, options } = useSessionRoster(board);
  const canEdit = board.edits !== null;
  const mayRun = canRun && canEdit;
  const { sessionApp, showApp } = useCanvasLensScope();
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
  }), [projectKey, siteId, noPreview, title, showApp]);
  const objects = useMemo(() => board.objects.map((object) => ({ id: object.id, name: creationObjectName(object.data) })), [board.objects]);

  const [selected, setSelected] = useState<string | null>(focus?.agentId ?? null);
  const [asked, setAsked] = useState(focus?.nonce);
  if (focus && focus.nonce !== asked) {
    setAsked(focus.nonce);
    setSelected(focus.agentId ?? null);
  }

  if (!agents) return <p role={failed ? 'alert' : 'status'} className={styles.hint}>{t(failed ? 'loadFailed' : 'loading')}</p>;
  // Asked for by its figure, which names a manifest agent by its bare id.
  const option = selected === null ? undefined : options.find(({ ref }) => figureIdOf(ref) === figureIdOf(selected));
  if (!option) return <SessionAgentPicker sessionId={sessionId} options={options} assigned={agents} canCreate={canEdit} onPick={setSelected} />;
  return (
    <SessionAgentPanel
      key={option.ref} sessionId={sessionId} option={option} assigned={agents.find((agent) => agent.agentRef === option.ref)}
      objects={objects} app={app} canEdit={canEdit} canRun={mayRun} onBack={() => setSelected(null)}
      onShow={() => board.openWorldAgent?.(option.ref, { onlyFrom: 'app' })} onAnswer={() => board.openWorldAgent?.(option.ref, { tab: 'needsYou' })}
    />
  );
}
