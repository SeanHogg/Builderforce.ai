import { useMemo, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useTeamRoster } from '@/lib/team/useTeamRoster';
import { figureIdOf, sessionAgentOptions } from '@/lib/sessionAgents/sessionAgentRoster';
import { useSessionAgents } from '@/lib/sessionAgents/sessionAssignments';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { useCanvasBoardBridge, type CanvasBoardBridge } from '../canvasBoardBridge';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { creationObjectName } from '../creationObjectRegistry';
import { SessionAgentPanel } from './SessionAgentPanel';
import { SessionAgentPicker } from './SessionAgentPicker';
import styles from './sessionAgents.module.css';

interface SessionAgentsTabProps {
  /** The agent somebody asked for; a new `nonce` asks again. */
  focus?: { agentId?: string; nonce: number } | undefined;
  canRun: boolean;
  /** The launch, review and events of the app's own workforce, when it has one. */
  workforce?: ReactNode;
}

/** The World's Agents tab in a session: pick an agent, give it work, and follow it. Outside a session, the app's workforce alone. */
export function SessionAgentsTab({ focus, canRun, workforce }: SessionAgentsTabProps) {
  const t = useTranslations('sessionAgents');
  const board = useCanvasBoardBridge();
  if (!board) return <>{workforce}</>;
  return (
    <div className={styles.tab}>
      {board.persistence === 'server'
        ? <SessionAgents board={board} focus={focus} canRun={canRun} />
        : <p className={styles.hint}>{t('draftSession')}</p>}
      {workforce && board.agentNodes.length > 0 && (
        <details className={styles.more}>
          <summary>{t('appTeam')}</summary>
          {workforce}
        </details>
      )}
    </div>
  );
}

function SessionAgents({ board, focus, canRun }: Pick<SessionAgentsTabProps, 'focus' | 'canRun'> & { board: CanvasBoardBridge }) {
  const t = useTranslations('sessionAgents');
  const { sessionId, agentNodes } = board;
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
