import { Fragment, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRunSnapshot, type BrainRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import { manifestAgentDeclarationRows, manifestAgentRef, type ManifestAgent } from '@/lib/canvas/manifestAgents';
import { ATTENTION_STATES, agentRunKey, agentStateFromSnapshot, type AgentRunState } from '@/lib/canvas/agentRunState';
import { runAgentControl, type AgentRunControl } from '@/lib/canvas/agentRunControl';
import type { RoomStationInstance } from '@/lib/canvas/roomStations';
import { latestRun } from '@/lib/sessionAgents/runSteps';
import { useSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import { publishedWorkforceFor } from '@/lib/workforce/publishWorkforceRuns';
import { runWorkforceAgentControl } from '@builderforce/agent-workforce';
import { useCanvasBoardBridge, type CanvasBoardBridge } from '../canvasBoardBridge';
import { useCanvasPhase } from '../phase/CanvasPhaseContext';
import { AcademicFace } from './academic/AcademicFace';
import type { RoomStationModel, RoomStationView } from './types';
import styles from './roomStations.module.css';
import agentStyles from './agentStation.module.css';

/**
 * AN AGENT IN THE ROOM (W12 phase 5) — one desk per agent the session app's manifest
 * declares (its projected agent node, `manifest:<id>`), showing what its run is doing NOW.
 *
 * The state is read off the agent's run cell (`useRunSnapshot`) through the one pure
 * mapping (`agentStateFromSnapshot`), never off an animation: a stand that looks busy is
 * a run that is busy. Steer and cancel go to the agent's run in the session
 * (`runAgentControl`), and say what came of it; talking ABOUT the agent goes through the canvas's ONE turn
 * door (`askBrain`), so there is never a second composer in the room. When the agent is one
 * of the app's own (a workforce in this tab), the desk opens its launch, grant review and approvals in the World Agents tab.
 */

/** The panel's run controls, as data — one button each. */
const CONTROLS: ReadonlyArray<{ id: AgentRunControl; className: string; needsMessage: boolean }> = [
  { id: 'steer', className: styles.primary, needsMessage: true },
  { id: 'cancel', className: styles.quiet, needsMessage: false },
];

/** A run in one of these has nothing left to cancel. */
const SETTLED_STATES: ReadonlySet<AgentRunState> = new Set<AgentRunState>(['idle', 'failed']);

/** How many settled steps the history lists, newest first. */
const HISTORY_ROWS = 6;

interface AgentReading {
  board: CanvasBoardBridge;
  agent: ManifestAgent;
  snapshot: BrainRunSnapshot;
  state: AgentRunState;
}

function useAgent(instance: RoomStationInstance): AgentReading | null {
  const board = useCanvasBoardBridge();
  // The desk reads THE projection the board published (`agentNodes`, `manifest:<id>`) — the same node the board card,
  // the room figure and the chat read — never a second parse of the manifest.
  const ref = instance.objectId ?? manifestAgentRef(instance.resourceId ?? '');
  const agentNodes = board?.agentNodes ?? null;
  const agent = useMemo(() => agentNodes?.find((node) => node.id === ref)?.data.manifestAgent ?? null, [agentNodes, ref]);
  const snapshot = useRunSnapshot(board && agent ? agentRunKey(board.sessionId, agent.id) : null);
  const cellState = useMemo(() => agentStateFromSnapshot(snapshot), [snapshot]);
  // Its run in the session, wherever it is hosted: no run cell of this tab shows that one.
  const { runs } = useSessionRuns(board?.persistence === 'server' ? board.sessionId : null);
  const run = agent && latestRun(runs ?? [], manifestAgentRef(agent.id));
  const state: AgentRunState = cellState === 'idle' && run?.status === 'running' ? 'executing' : cellState;
  return board && agent ? { board, agent, snapshot, state } : null;
}

function useAgentModel(instance: RoomStationInstance): RoomStationModel | null {
  const t = useTranslations('roomAgents');
  const reading = useAgent(instance);
  if (!reading) return null;
  const { agent, state } = reading;
  const role = agent.role ?? agent.workload ?? t('noRole');
  const stateLabel = t(`state.${state}` as 'state.idle');
  return {
    title: agent.id,
    summary: t('summary', { role, state: stateLabel }),
    face: <AcademicFace figure={stateLabel} headline={role} lines={agent.tools.slice(0, 3)} tone={ATTENTION_STATES.has(state) ? 'attention' : 'calm'} />,
  };
}

function AgentPanel({ instance }: { instance: RoomStationInstance }) {
  const t = useTranslations('roomAgents');
  const reading = useAgent(instance);
  const world = useTranslations('agentWorldShell');
  const askBrain = useCanvasPhase()?.askBrain;
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<{ tone: 'done' | 'refused'; text: string } | null>(null);
  if (!reading) return null;
  const { board, agent, snapshot, state } = reading;
  const role = agent.role ?? agent.workload ?? t('noRole');
  const history = snapshot.trace.slice(-HISTORY_ROWS).reverse();

  const run = async (control: AgentRunControl) => {
    // A workforce agent runs in this tab, not in the server's run store: its controls go to the workforce itself.
    const published = publishedWorkforceFor(board.sessionId);
    if (published?.org.agents.some((candidate) => candidate.id === agent.id)) {
      const result = runWorkforceAgentControl(control, { agentId: agent.id, message }, published.workforce);
      setStatus(result.ok ? { tone: 'done', text: t(`done.${control}` as 'done.steer') } : { tone: 'refused', text: t('workforceRefused') });
      if (result.ok && control === 'steer') setMessage('');
      return;
    }
    const outcome = await runAgentControl(control, { sessionId: board.persistence === 'server' ? board.sessionId : null, agentId: agent.id, message });
    if (outcome.ok) {
      setStatus({ tone: 'done', text: t(`done.${control}` as 'done.steer') });
      if (control === 'steer') setMessage('');
    } else setStatus({ tone: 'refused', text: outcome.code === 'no_run' ? t('noRun') : outcome.reason || t('unreachable') });
  };
  const disabled = (control: (typeof CONTROLS)[number]) => (control.needsMessage ? !message.trim() : SETTLED_STATES.has(state));

  return (
    <div className={`${styles.panel} ${styles.canvasTokens}`} data-testid="agent-station-panel" data-state={state}>
      <p className={styles.insight} data-attention={ATTENTION_STATES.has(state)} data-testid="agent-station-status">
        {t('status', { state: t(`state.${state}` as 'state.idle') })}
      </p>

      {board.openWorldAgent && <button type="button" className={styles.primary}
        onClick={() => board.openWorldAgent?.(agent.id)}>{world('tabAgents')}</button>}

      <h3 className={agentStyles.heading}>{t('declaration')}</h3>
      <dl className={agentStyles.declaration}>
        {manifestAgentDeclarationRows(agent, t('noRole')).map(([field, value]) => (
          <Fragment key={field}>
            <dt>{t(`field.${field}` as 'field.role')}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>

      <h3 className={agentStyles.heading}>{t('tools')}</h3>
      {agent.tools.length ? (
        <ul className={styles.rows}>
          {agent.tools.map((tool) => <li key={tool} className={styles.row}><span className={styles.rowName}><strong>{tool}</strong></span></li>)}
        </ul>
      ) : <p className={styles.empty}>{t('noTools')}</p>}

      <h3 className={agentStyles.heading}>{t('history')}</h3>
      {history.length ? (
        <ul className={styles.rows} data-testid="agent-station-history">
          {history.map((row, index) => (
            <li key={`${row.ts}-${index}`} className={styles.row}>
              <span className={styles.rowName}>
                <strong>{row.label}</strong>
                <small>{row.isError ? t('stepFailed') : t(`category.${row.category}` as 'category.tool')}</small>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className={styles.empty}>{t('noHistory')}</p>}

      <label className={agentStyles.field}>
        {t('steerLabel')}
        <textarea value={message} placeholder={t('steerPlaceholder')} onChange={(event) => setMessage(event.target.value)} />
      </label>
      <div className={styles.actions}>
        {CONTROLS.map((control) => (
          <button key={control.id} type="button" className={control.className} disabled={disabled(control)} onClick={() => void run(control.id)}>
            {t(`control.${control.id}` as 'control.steer')}
          </button>
        ))}
        {askBrain && (
          <button type="button" className={styles.secondary} onClick={() => askBrain(t('chatPrompt', { name: agent.id, role }))}>
            {t('chat')}
          </button>
        )}
      </div>
      <p className={styles.live} role="status" aria-live="polite" data-tone={status?.tone}>{status?.text ?? ''}</p>
    </div>
  );
}

export const agentStationView: RoomStationView = { useModel: (instance) => useAgentModel(instance), Panel: AgentPanel };
