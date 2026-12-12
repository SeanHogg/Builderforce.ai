import { useEffect, useReducer, useState } from 'react';
import { useTranslations } from 'next-intl';
import { subscribeWorkforces } from '@/lib/workforce/browserWorkforces';
import { roomLaunchRun, roomProjectOf, roomWorkforceFor } from '@/lib/workforce/roomWorkforce';
import { subscribeActiveRuns } from '@/lib/runTarget/activeRun';
import { playSession } from '@/lib/workspace/workspacePlay';
import styles from './roomStations.module.css';
import agentStyles from './agentStation.module.css';

/**
 * THE WORKFORCE, FROM AN AGENT'S STATION: what a person does with the app's own agents without leaving the room —
 * launch them in the app's browser run, review and accept what they ask for (AVR-16), start the team on its objectives,
 * and answer this agent's approvals. Every action goes to the one workforce the preview's Agent World shows
 * (`browserWorkforces`, `roomWorkforce`); nothing here decides anything the workforce does not already decide.
 * The copy is the Agent World's own (`agentWorld`, `agentWorkforce`), so the two surfaces say the same thing.
 */

/** Re-render on every launch, run, workforce event and grant decision. */
function useRoomWorkforce(sessionId: string) {
  const [, bump] = useReducer((count: number) => count + 1, 0);
  const projectId = roomProjectOf(sessionId);
  const launched = roomWorkforceFor(projectId);
  const run = launched ? undefined : roomLaunchRun(projectId);
  useEffect(() => {
    const offWorkforces = subscribeWorkforces(bump);
    const offRuns = subscribeActiveRuns(bump);
    return () => { offWorkforces(); offRuns(); };
  }, []);
  useEffect(() => {
    if (!launched) return undefined;
    let live = true;
    const offEvents = launched.workforce.events.subscribe(() => bump());
    const offGrants = launched.grants?.subscribe(() => bump());
    // Activation finishes after the Accept: the start button appears when it has.
    void launched.grants?.activated().then(() => { if (live) bump(); });
    return () => { live = false; offEvents(); offGrants?.(); };
  }, [launched]);
  return { launched, run };
}

type Notice = { tone: 'done' | 'refused'; text: string } | null;

export function AgentWorkforceSection({ sessionId, agentId }: { sessionId: string; agentId: string }) {
  const t = useTranslations('roomAgents');
  const tWorld = useTranslations('agentWorld');
  const tLaunch = useTranslations('agentWorkforce');
  const { launched, run } = useRoomWorkforce(sessionId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  // A workforce that does not run this agent has nothing for its station.
  if (launched && !launched.org.agents.some((agent) => agent.id === agentId)) return null;

  const launch = async () => {
    if (!run) return;
    setBusy(true);
    setNotice(null);
    try {
      // PLAY, from the desk: the run that declares the agents is up, so it is played as it is (launched, reviewed here, kicked off once accepted).
      const result = await playSession(run.projectId, () => undefined, { acceptHeld: true }).played;
      if (result?.status === 'no-model' || result?.status === 'no-agents') setNotice({ tone: 'refused', text: tLaunch('noModel') });
    } catch (error) {
      setNotice({ tone: 'refused', text: tLaunch('failed', { message: error instanceof Error ? error.message : String(error) }) });
    } finally {
      setBusy(false);
    }
  };

  const body = (() => {
    if (!launched) {
      return run ? (
        <>
          <p className={styles.empty}>{tLaunch('hint')}</p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} disabled={busy} onClick={() => void launch()}>{tLaunch('launch')}</button>
          </div>
        </>
      ) : <p className={styles.empty}>{t('workforceNoRun')}</p>;
    }
    const gate = launched.grants;
    const decision = gate?.state();
    if (gate && decision === 'pending') {
      const grant = gate.grants.agents.find((agent) => agent.id === agentId);
      return (
        <>
          <p className={styles.insight} data-attention="true">{tWorld('grants.pending')}</p>
          <p className={styles.empty}>{tWorld('grants.intro')}</p>
          <dl className={agentStyles.declaration}>
            <dt>{tWorld('grants.autonomyHeading')}</dt>
            <dd>{tWorld(`autonomy.${gate.grants.autonomy}` as 'autonomy.advisory')}</dd>
            <dt>{tWorld('grants.tools')}</dt>
            <dd>{grant?.tools.length ? grant.tools.join(', ') : tWorld('grants.noTools')}</dd>
            {grant?.externalTools.length ? (
              <>
                <dt>{tWorld('grants.externalHeading')}</dt>
                <dd>{grant.externalTools.join(', ')}</dd>
              </>
            ) : null}
          </dl>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => gate.accept()}>{tWorld('grants.accept')}</button>
            <button type="button" className={styles.quiet} onClick={() => gate.decline()}>{tWorld('grants.decline')}</button>
          </div>
        </>
      );
    }
    if (decision === 'declined') return <p className={styles.empty}>{tWorld('grants.declined')}</p>;
    if (decision === 'failed') return <p className={styles.empty} role="alert">{tWorld('grants.failed')}</p>;
    if (gate && !gate.active()) return <p className={styles.empty}>{t('workforceStarting')}</p>;

    const approvals = launched.workforce.approvals().filter((pending) => pending.agentId === agentId);
    const kickoff = () => {
      const result = launched.workforce.kickoff();
      setNotice(result.ok ? { tone: 'done', text: t('workforceStarted') } : { tone: 'refused', text: t('workforceRefused') });
    };
    return (
      <>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={kickoff}>{tWorld('start')}</button>
        </div>
        <h3 className={agentStyles.heading}>{tWorld('approvalsHeading')}</h3>
        {approvals.length ? (
          <ul className={styles.rows} data-testid="agent-station-approvals">
            {approvals.map((pending) => (
              <li key={pending.id} className={styles.row}>
                <span className={styles.rowName}>
                  <strong>{tWorld('approvalAsk', { agent: agentId, tool: pending.tool })}</strong>
                  <small>{pending.reason}</small>
                </span>
                <span className={styles.actions}>
                  <button type="button" className={styles.primary} onClick={() => launched.workforce.resolveApproval(pending.id, true)}>{tWorld('approve')}</button>
                  <button type="button" className={styles.quiet} onClick={() => launched.workforce.resolveApproval(pending.id, false)}>{tWorld('decline')}</button>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>{tWorld('approvalsEmpty')}</p>}
      </>
    );
  })();

  return (
    <section data-testid="agent-station-workforce">
      <h3 className={agentStyles.heading}>{t('workforceHeading')}</h3>
      {body}
      {notice && <p className={styles.live} role="status" data-tone={notice.tone}>{notice.text}</p>}
    </section>
  );
}
