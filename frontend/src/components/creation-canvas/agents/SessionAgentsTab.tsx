import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { takesNoAssignments } from '@/lib/canvas/awaitingServer';
import { useTeamRoster } from '@/lib/team/useTeamRoster';
import { figureIdOf, sessionAgentOptions } from '@/lib/sessionAgents/sessionAgentRoster';
import { useSessionAgents } from '@/lib/sessionAgents/sessionAssignments';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { serverSessionOf, type CanvasBoardBridge } from '../canvasBoardBridge';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { creationObjectName } from '../creationObjectRegistry';
import { useAwaitingServerText } from '../hooks/useAwaitingServer';
import { SessionAgentPanel } from './SessionAgentPanel';
import { SessionAgentPicker } from './SessionAgentPicker';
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
  const { agentNodes } = board;
  const { agents, failed } = useSessionAgents(sessionId);
  const { members } = useTeamRoster();
  const { sessionApp, showApp } = useCanvasLensScope();
  const projectKey = sessionApp.app ? String(sessionApp.app.store.id) : null;
  const siteId = sessionApp.app?.nodeId ?? null;
  const app = useMemo<SessionAppRuntime>(() => ({ projectKey, siteId, open: showApp }), [projectKey, siteId, showApp]);
  const options = useMemo(() => sessionAgentOptions(members, agentNodes.map((node) => node.data.manifestAgent), agents ?? []), [members, agentNodes, agents]);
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
  if (!option) return <SessionAgentPicker sessionId={sessionId} options={options} assigned={agents} onPick={setSelected} />;
  return (
    <SessionAgentPanel
      key={option.ref} sessionId={sessionId} option={option} assigned={agents.find((agent) => agent.agentRef === option.ref)}
      objects={objects} app={app} canEdit={canRun && board.edits !== null} onBack={() => setSelected(null)}
    />
  );
}
