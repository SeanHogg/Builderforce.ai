/**
 * The hand-written server in this project, at publish (HOST-G015).
 *
 * Builderforce hosts the site, never server code (user decision 2026-12-18, the $0
 * directive). An Express or Hono server used to run in the in-browser preview and
 * then silently NOT run on the hosted site. This notice says so, before the build:
 * what was detected, how many routes convert automatically into handlers, how many
 * need the agent, and — persistently, each with its reason — which routes are not
 * running on the hosted site. Nothing here blocks publishing.
 *
 *   [Convert with agent]  one scoped cloud run; its proposals come back here (the notice
 *                         re-reads the plan while the run works), checked, for a person
 *                         to approve (source beside the handler JSON)
 *   [Apply & publish]     write the converted handlers, then run the panel's publish
 *
 * EVERY rule-converted route (round 7) is shown the same way and needs the same approval,
 * with the guards detection found in front of it — or, when none was found, the warning
 * that it is public once live. Both writes need DEVELOPER (disabled, never hidden).
 *
 * Decides its own visibility: renders nothing when no server is detected, unless
 * handlers conversion made earlier are left over — then it offers to remove them.
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { isServerConversionReason } from '@builderforce/creation-canvas-contract';
import { ApiRequestError, faultText } from '@/lib/apiClient';
import { recordedFailure } from '@/lib/reportError';
import { RoleGate } from '@/components/RoleGate';
import {
  serverConversionApi,
  serverReasonKey,
  type ConversionRoute,
  type ServerConversionApplyResult,
  type ServerConversionView,
} from '@/lib/serverConversionApi';
import { ConversionReview, reviewCodeStyle, reviewSmallStyle as smallStyle, type ReviewItem } from './ServerConversionReview';

interface ServerConversionNoticeProps {
  projectId: number;
  /** The panel's own publish — run after the handlers are written. */
  onPublish: () => void | Promise<void>;
  /** The panel is already building or uploading. */
  disabled?: boolean;
}

type Busy = 'none' | 'applying' | 'agent';

/** While an agent run works, the plan is re-read this often, for at most this long. */
export const AGENT_POLL_MS = 15_000;
const AGENT_POLL_FOR_MS = 10 * 60_000;

const boxStyle = {
  display: 'flex', flexDirection: 'column', gap: 8, padding: 12, minWidth: 0,
  border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface-card)',
} as const;
const listStyle = { margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 'var(--font-size-small)' } as const;
const headStyle = { fontWeight: 600, fontSize: 'var(--font-size-small)' } as const;
const buttonStyle = { minHeight: 44, flex: '1 1 160px' } as const;
const jsonStyle = { ...reviewCodeStyle, margin: '4px 0 0' } as const;
const routeLabel = (r: { method: string; path: string }) => `${r.method} ${r.path}`;

export function ServerConversionNotice({ projectId, onPublish, disabled = false }: ServerConversionNoticeProps) {
  const t = useTranslations('ide');
  const [view, setView] = useState<ServerConversionView | null>(null);
  const [busy, setBusy] = useState<Busy>('none');
  /** name → hash of the document the person approved. */
  const [approved, setApproved] = useState<Map<string, string>>(new Map());
  const [message, setMessage] = useState<{ kind: 'status' | 'alert'; text: string } | null>(null);
  const [pollUntil, setPollUntil] = useState(0);

  const load = useCallback(async () => {
    const next = await serverConversionApi.view(projectId).catch(recordedFailure('Loading the server conversion plan', null));
    setView(next);
    if (next && next.proposals.length > 0) setPollUntil(0); // the agent's proposals are in
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Re-read the plan while an agent run is working, so its proposals appear without a reload.
  useEffect(() => {
    if (pollUntil === 0) return undefined;
    const timer = setInterval(() => {
      if (Date.now() > pollUntil) setPollUntil(0);
      else void load();
    }, AGENT_POLL_MS);
    return () => clearInterval(timer);
  }, [pollUntil, load]);

  const appliedText = useCallback((applied: ServerConversionApplyResult) => {
    const changed = applied.written.length + applied.removed.length + applied.flaggedStale.length;
    return [
      t('publish.server.applied', { count: changed }),
      ...(applied.conflicts.length > 0
        ? [t('publish.server.appliedConflicts', { count: applied.conflicts.length, names: applied.conflicts.map((c) => c.name).join(', ') })]
        : []),
      ...(applied.awaitingApproval.length > 0 ? [t('publish.server.appliedAwaiting', { count: applied.awaitingApproval.length })] : []),
    ].join('\n');
  }, [t]);

  const apply = useCallback(async (publish: boolean) => {
    if (!view) return;
    setBusy('applying');
    setMessage(null);
    try {
      const accept = [...approved].map(([name, hash]) => ({ name, hash }));
      const applied = await serverConversionApi.apply(projectId, view.planHash, accept);
      setMessage({ kind: 'status', text: appliedText(applied) });
      setApproved(new Map());
      await load();
      if (publish) await onPublish();
    } catch (cause) {
      setMessage({ kind: 'alert', text: faultText(cause, t('publish.server.applyFailed')) });
      await load();
    } finally {
      setBusy('none');
    }
  }, [view, projectId, approved, load, onPublish, appliedText, t]);

  const convertWithAgent = useCallback(async () => {
    setBusy('agent');
    setMessage(null);
    try {
      const run = await serverConversionApi.convertWithAgent(projectId);
      // Round 7, L11: the refusal is a reason code — shown translated, never raw.
      setMessage(run.refusal
        ? { kind: 'alert', text: t('publish.server.agentRefused', { reason: t(serverReasonKey(run.refusal)) }) }
        : { kind: 'status', text: t('publish.server.agentStarted') });
      if (!run.refusal) setPollUntil(Date.now() + AGENT_POLL_FOR_MS);
    } catch (cause) {
      // A refusal from the shared vocabulary (`repo-backed`) is shown translated.
      const code = cause instanceof ApiRequestError && cause.code && isServerConversionReason(cause.code) ? cause.code : null;
      setMessage({ kind: 'alert', text: code ? t(serverReasonKey(code)) : faultText(cause, t('publish.server.agentFailed')) });
    } finally {
      setBusy('none');
    }
  }, [projectId, t]);

  const working = busy !== 'none' || disabled;
  const messageLine = message && (
    <div role={message.kind} style={{ ...smallStyle, color: message.kind === 'alert' ? 'var(--error)' : 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
      {message.text}
    </div>
  );
  const orphansBlock = view && view.orphans.length > 0 && (
    <div data-testid="server-orphans">
      <div style={headStyle}>{t('publish.server.orphansTitle')}</div>
      <div style={smallStyle}>{t('publish.server.orphansNote')}</div>
      <ul style={listStyle}>{view.orphans.map((name) => <li key={name}><code>{name}</code></li>)}</ul>
    </div>
  );

  if (!view) return null;
  if (!view.detected || !view.plan) {
    // No server any more: only handlers conversion made earlier are worth a word.
    if (view.orphans.length === 0) return null;
    return (
      <section aria-label={t('publish.server.orphansTitle')} data-testid="server-conversion-notice" style={boxStyle}>
        {orphansBlock}
        <RoleGate capability="backend.convertServer">
          <button type="button" className="btn-secondary" onClick={() => void apply(false)} disabled={working} aria-busy={busy === 'applying'} style={buttonStyle}>
            {busy === 'applying' ? t('publish.server.applying') : t('publish.server.removeOrphans')}
          </button>
        </RoleGate>
        {messageLine}
      </section>
    );
  }
  const { inventory, routes } = view.plan;

  const liveOf = (r: ConversionRoute) => (r.outcome.status === 'unsupported' ? undefined : view.live[r.outcome.handlerName]);
  const auto = routes.filter((r) => r.outcome.status === 'rule');
  const agent = routes.filter((r) => r.outcome.status === 'needsAgent');
  const blocked = routes.filter((r) => r.outcome.status === 'unsupported');
  // Persistent: everything that is not answering on the hosted site right now.
  const notRunning = [...agent.filter((r) => !liveOf(r) || liveOf(r)!.stale), ...blocked];
  const agentPending = agent.some((r) => !liveOf(r) || liveOf(r)!.stale);
  // The API lists exactly what apply would wait on — a live handler included when it is out of
  // date (its document or the conversion rules changed): that one is shown as an UPDATE, with why.
  const updateOf = (name: string): string | undefined => {
    // Optional on the wire: an older API sends none, and every entry then reads as new.
    const reason = view.ruleApprovalReasons?.[name];
    return reason && reason !== 'new' ? t(`publish.server.approvalUpdate.${reason}`) : undefined;
  };
  const approvals: ReviewItem[] = auto.flatMap((r) => (r.outcome.status === 'rule' && r.outcome.handlerName in view.ruleApprovals
    ? [{
      name: r.outcome.handlerName, method: r.method, path: r.path, snippet: r.snippet, document: r.outcome.document,
      update: updateOf(r.outcome.handlerName),
      // Optional on the wire: an older API sends no guards, and then none is claimed either way.
      guards: view.ruleApprovalGuards?.[r.outcome.handlerName],
    }]
    : []));
  const awaiting = new Set(approvals.map((r) => r.name));
  const hashOf = (name: string) => view.ruleApprovals[name] ?? view.proposals.find((p) => p.name === name)?.hash;

  const reasonOf = (r: ConversionRoute) => ('reason' in r.outcome ? t(serverReasonKey(r.outcome.reason)) : '');
  const toggle = (name: string) => setApproved((prev) => {
    const next = new Map(prev);
    const hash = hashOf(name);
    if (next.has(name)) next.delete(name); else if (hash) next.set(name, hash);
    return next;
  });

  return (
    <section aria-label={t('publish.server.title')} data-testid="server-conversion-notice" style={boxStyle}>
      <div style={{ fontWeight: 600 }}>{t('publish.server.title')}</div>
      <div style={smallStyle}>
        {t('publish.server.entry', { file: inventory.entry, framework: t(`publish.server.framework.${inventory.framework}`) })}
      </div>
      <div style={smallStyle}>{t('publish.server.explainer')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: 'var(--font-size-small)' }}>
        <span>{t('publish.server.countAuto', { count: auto.length })}</span>
        <span>{t('publish.server.countAgent', { count: agent.length })}</span>
        <span>{t('publish.server.countBlocked', { count: blocked.length })}</span>
      </div>

      {auto.length > 0 && (
        <div>
          <div style={headStyle}>{t('publish.server.autoTitle')}</div>
          <ul style={listStyle}>
            {auto.map((r) => (
              <li key={routeLabel(r)} style={{ overflowWrap: 'anywhere' }}>
                <code>{routeLabel(r)}</code>
                {liveOf(r) && !liveOf(r)!.stale ? <span style={smallStyle}> · {t('publish.server.live')}</span> : null}
                {r.outcome.status === 'rule' && awaiting.has(r.outcome.handlerName)
                  ? <span style={smallStyle}> · {t('publish.server.needsApproval')}</span>
                  : null}
                {r.outcome.status === 'rule' && !awaiting.has(r.outcome.handlerName) && (
                  <details style={{ minWidth: 0 }}>
                    <summary style={{ ...smallStyle, cursor: 'pointer', minHeight: 32 }}>{t('publish.server.showHandler')}</summary>
                    <pre style={jsonStyle}>{JSON.stringify(r.outcome.document, null, 2)}</pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(notRunning.length > 0 || inventory.framework === 'opaque') && (
        <div role="region" aria-label={t('publish.server.notRunningTitle')} data-testid="server-not-running">
          <div style={{ ...headStyle, color: 'var(--error)' }}>{t('publish.server.notRunningTitle')}</div>
          <div style={smallStyle}>{inventory.framework === 'opaque' ? t('publish.server.opaqueNote') : t('publish.server.notRunningNote')}</div>
          <ul style={listStyle}>
            {notRunning.map((r) => (
              <li key={routeLabel(r)} style={{ overflowWrap: 'anywhere' }}>
                <code>{routeLabel(r)}</code> — {liveOf(r)?.stale ? t('publish.server.stale') : reasonOf(r)}
                <span style={smallStyle}> · {t('publish.server.at', { file: r.file, line: r.line })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {inventory.blockers.length > 0 && (
        <div>
          <div style={headStyle}>{t('publish.server.blockersTitle')}</div>
          <ul style={listStyle}>
            {inventory.blockers.map((b) => (
              <li key={`${b.file}:${b.line}:${b.detail}`} style={{ overflowWrap: 'anywhere' }}>
                {t(serverReasonKey(b.kind))} — {t('publish.server.blocker', { detail: b.detail, file: b.file, line: b.line })}
              </li>
            ))}
          </ul>
        </div>
      )}

      {view.conflicts.map((c) => (
        <div key={routeLabel(c)} style={smallStyle}>
          {t('publish.server.conflict', { method: c.method, path: c.path, handler: c.handler })}
        </div>
      ))}
      {orphansBlock}

      <ConversionReview
        title={t('publish.server.readsTitle')}
        note={t('publish.server.readsNote')}
        items={approvals}
        approved={approved}
        onToggle={toggle}
        disabled={working}
      />
      <ConversionReview title={t('publish.server.proposalsTitle')} items={view.proposals} approved={approved} onToggle={toggle} disabled={working} />
      {view.rejectedProposals.length > 0 && (
        <div style={smallStyle}>{t('publish.server.rejected', { count: view.rejectedProposals.length })}</div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {agentPending && (
          <RoleGate capability="backend.convertServer" style={buttonStyle}>
            <button type="button" className="btn-secondary" onClick={() => void convertWithAgent()} disabled={working} aria-busy={busy === 'agent'} style={{ ...buttonStyle, width: '100%' }}>
              {busy === 'agent' ? t('publish.server.agentStarting') : t('publish.server.convertWithAgent')}
            </button>
          </RoleGate>
        )}
        <RoleGate capability="backend.convertServer" style={buttonStyle}>
          <button type="button" className="btn-primary" onClick={() => void apply(true)} disabled={working} aria-busy={busy === 'applying'} style={{ ...buttonStyle, width: '100%' }}>
            {busy === 'applying' ? t('publish.server.applying') : t('publish.server.applyAndPublish')}
          </button>
        </RoleGate>
      </div>
      {messageLine}
    </section>
  );
}
