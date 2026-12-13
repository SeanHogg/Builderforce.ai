import { useEffect, useReducer, useState } from 'react';
import { useTranslations } from 'next-intl';
import { subscribeWorkforces } from '@/lib/workforce/tabWorkforces';
import { roomLaunchRun, roomProjectOf, roomWorkforceFor } from '@/lib/workforce/roomWorkforce';
import { subscribeActiveRuns } from '@/lib/runTarget/activeRun';
import { usePlayWorkforce } from '@/components/workforce/usePlayWorkforce';
import styles from './roomStations.module.css';
import agentStyles from './agentStation.module.css';

/**
 * THE WORKFORCE, FROM AN AGENT'S STATION: what a person does with the app's own agents without leaving the room —
 * launch them in the app's browser run, review and accept what they ask for (AVR-16), start the team on its objectives,
 * and answer this agent's approvals. Every action goes to the one workforce the preview's Agent World shows
 * (`tabWorkforces`, `roomWorkforce`); nothing here decides anything the workforce does not already decide.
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
  const label = useTranslations();
  const [summary, setSummary] = useState('');
  const t = useTranslations('roomAgents');
  const tWorld = useTranslations('agentWorld');
  const tLaunch = useTranslations('agentWorkforce');
  const { launched, run } = useRoomWorkforce(sessionId);
  const [kickoffNotice, setNotice] = useState<Notice>(null);
  // PLAY, from the desk: the same one Play the preview's Agents view presses (the run that declares the agents is up).
  const { play, playing: busy, problem } = usePlayWorkforce(run?.projectId);
  const notice: Notice = problem ? { tone: 'refused', text: problem } : kickoffNotice;

  // A workforce that does not run this agent has nothing for its station.
  if (launched && !launched.org.agents.some((agent) => agent.id === agentId)) return null;

  const body = (() => {
    if (!launched) {
      return run ? (
        <>
          <p className={styles.empty}>{tLaunch('hint')}</p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} disabled={busy} onClick={() => void play()}>{tLaunch('launch')}</button>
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

    const agent = launched.org.agents.find((entry) => entry.id === agentId);
    const events = [...new Set(agent?.triggers?.flatMap((trigger) =>
      'event' in trigger && !('service' in trigger) ? [trigger.event] : []) ?? [])];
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
        {events.length > 0 && (
          <fieldset>
            <legend>{label('quality.detail.events')}</legend>
            <label>{label('admin.broadcasts.messageLabel')}<input value={summary} onChange={(e) => setSummary(e.target.value)} /></label>
            {events.map((event) => (
              <button key={event} type="button" disabled={!summary.trim()} onClick={() => {
                const result = launched.workforce.publish(event, summary.trim());
                if (result.ok) { setSummary(''); setNotice(null); }
                else setNotice({ tone: 'refused', text: t('workforceRefused') });
              }}>{label('form.publish')} {event}</button>
            ))}
          </fieldset>
        )}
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
