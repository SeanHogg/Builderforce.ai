import { useEffect, useState } from 'react';
import { useProviderReconnect, type ComposerConnections, type ReconnectFailure } from '@seanhogg/builderforce-brain-ui';
import { request } from '../bridge/vscodeBridge';
import type {
  ConnectionCard, ConnectionTestReply, KeyTarget, WorkspaceConnection, WorkspaceConnections,
} from '../../../src/panels/connectionsProtocol';
import { ConnectionKeyForm } from './ConnectionKeyForm';
import { fill, reasonOf, type Translate } from './connectionText';


export interface ConnectionCardViewProps {
  card: ConnectionCard;
  t: Translate;
  connections: ComposerConnections;
  /** Null signed out, and until the workspace has answered. */
  workspace: WorkspaceConnections | null;
  /** What the workspace holds for this provider. */
  held?: WorkspaceConnection;
  signedIn: boolean;
  onSignIn(): void;
  onChanged(): void;
}

function planFailure({ reason, detail }: ReconnectFailure, t: Translate): string {
  switch (reason) {
    case 'denied': return t('conn.errDenied', 'The connection was declined.');
    case 'expired': return t('cx.planExpired', 'The sign-in expired before it was approved. Start again.');
    case 'manager_required': return t('conn.errManagerRequired', 'Requires Manager role');
    default: return [t('cx.planFailed', 'Your plan could not be connected.'), detail].filter(Boolean).join(' ');
  }
}

/** One provider: what is connected, then the ways to connect it. */
export function ConnectionCardView({ card, t, connections, workspace, held, signedIn, onSignIn, onChanged }: ConnectionCardViewProps) {
  const name = card.label;
  const [form, setForm] = useState(false);
  /** The plan was asked for signed out (or before the workspace answered): it starts by itself once it can. */
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const plan = useProviderReconnect(connections.client, card.id, {
    openUrl: connections.openUrl,
    onConnected: () => {
      setNote({ ok: true, text: t('cx.planConnected', 'Your plan is connected.') });
      request('connections.planConnected', { provider: card.id }).catch(error => setNote({ ok: false, text: reasonOf(error) })).finally(onChanged);
    },
  });
  const { start } = plan;
  const mayManage = workspace?.canManage;
  useEffect(() => {
    if (!waiting || mayManage === undefined) return;
    setWaiting(false);
    if (mayManage) void start();
    else setNote({ ok: false, text: t('conn.errManagerRequired', 'Requires Manager role') });
    // `t` is rebuilt with every frame and says the same thing.
  }, [waiting, mayManage, start]);

  const usePlan = () => {
    setNote(null);
    setForm(false);
    setWaiting(true);
    if (!signedIn) onSignIn();
  };
  const act = (id: string, run: () => Promise<unknown>) => {
    setBusy(id);
    setNote(null);
    run().catch(error => setNote({ ok: false, text: reasonOf(error) })).finally(() => setBusy(null));
  };
  const test = (target: KeyTarget) => act('test:' + target, async () => {
    const { ok, message } = await request<ConnectionTestReply>('connections.test', { provider: card.id, target });
    setNote({ ok, text: message });
  });
  const remove = (target: KeyTarget) => act('remove:' + target, async () => {
    const { removed } = await request<{ removed: boolean }>('connections.remove', { provider: card.id, target });
    if (removed) onChanged();
  });

  const connecting = plan.phase !== 'idle' || waiting;
  const planHeld = held?.via === 'plan';
  const planRefused = mayManage === false;
  const rows = [
    ...(held ? [{ target: 'workspace' as const, working: held.working, mayTest: workspace?.canTest !== false, mayRemove: !planRefused,
      text: planHeld ? t('cx.planHeld', 'Your plan') : t('cx.keyInWorkspace', 'API key in the workspace') }] : []),
    ...(card.deviceKey ? [{ target: 'device' as const, working: true, mayTest: true, mayRemove: true, text: t('cx.keyHere', 'API key on this computer') }] : []),
  ];
  return (
    <article className="bf-cx__card" aria-label={name}>
      <div className="bf-cx__head">
        <h4>{name}</h4>
        {rows.length > 0 && <span className="bf-cx__state" data-ok={rows.some(row => row.working)}>
          {rows.some(row => row.working) ? t('cx.connected', 'Connected') : t('cx.broken', 'Needs attention')}</span>}
      </div>
      {rows.map(row => (
        <div key={row.target} className="bf-cx__row">
          <span>{row.text}{!row.working && <small>{t('cx.rejected', 'The provider no longer accepts it. Connect it again.')}</small>}</span>
          <button type="button" className="ds-btn sm" disabled={busy !== null || !row.mayTest} title={row.mayTest ? undefined : t('conn.errDeveloperRequired', 'Requires Developer role')}
            aria-label={`${t('conn.test', 'Test')}: ${name}, ${row.text}`} onClick={() => test(row.target)}>
            {busy === 'test:' + row.target ? t('conn.testing', 'Testing…') : t('conn.test', 'Test')}</button>
          <button type="button" className="ds-btn sm" disabled={busy !== null || !row.mayRemove} title={row.mayRemove ? undefined : t('conn.errManagerRequired', 'Requires Manager role')}
            aria-label={`${t('cx.remove', 'Remove')}: ${name}, ${row.text}`} onClick={() => remove(row.target)}>{t('cx.remove', 'Remove')}</button>
        </div>
      ))}

      {!connecting && !form && (
        <div className="bf-cx__ways">
          {card.plan && <button type="button" className={`ds-btn sm${planHeld && held?.working ? '' : ' primary'}`} disabled={planRefused}
            aria-label={`${planHeld ? t('conn.reconnect', 'Reconnect') : t('cx.usePlan', 'Use my plan')}: ${name}`} onClick={usePlan}>
            {planHeld ? t('conn.reconnect', 'Reconnect') : t('cx.usePlan', 'Use my plan')}</button>}
          <button type="button" className={`ds-btn sm${card.plan ? '' : ' primary'}`} aria-label={`${t('cx.useKey', 'Use an API key')}: ${name}`}
            onClick={() => { setNote(null); setForm(true); }}>{t('cx.useKey', 'Use an API key')}</button>
          {card.plan && planRefused && <small>{t('cx.planNeedsManager', "Connecting a plan requires the workspace's Manager role.")}</small>}
        </div>
      )}

      {waiting && (
        <div className="bf-cx__flow">
          <p role="status">{signedIn ? t('app.connecting', 'Connecting…')
            : fill(t('cx.signInFirst', 'Your plan connects through your BuilderForce account. Sign in, and the {name} sign-in opens next.'), { name })}</p>
          <button type="button" className="ds-btn sm" onClick={() => setWaiting(false)}>{t('conn.cancel', 'Cancel')}</button>
        </div>
      )}
      {plan.phase === 'starting' && <p role="status">{fill(t('cx.opening', 'Opening {name} in your browser…'), { name })}</p>}
      {plan.phase === 'device' && (
        <div className="bf-cx__flow">
          <p role="status">{fill(t('conn.deviceHint', 'Approve in your browser — the page shows code {code}.'), { code: plan.userCode ?? '…' })}</p>
          <button type="button" className="ds-btn sm" onClick={plan.cancel}>{t('conn.cancel', 'Cancel')}</button>
        </div>
      )}
      {(plan.phase === 'paste' || plan.phase === 'finishing') && (
        <form className="bf-cx__flow" onSubmit={event => { event.preventDefault(); if (plan.code.trim()) void plan.finish(); }}>
          <label>{t('conn.pasteHint', 'Sign in on the page that opened, then paste the code it shows.')}
            <input type="text" autoFocus autoComplete="off" spellCheck={false} value={plan.code} disabled={plan.phase === 'finishing'}
              placeholder={t('conn.pastePlaceholder', 'Paste code')} onChange={event => plan.setCode(event.target.value)} />
          </label>
          <div className="bf-cx__ways">
            <button type="submit" className="ds-btn sm primary" disabled={plan.phase === 'finishing' || !plan.code.trim()}>
              {plan.phase === 'finishing' ? t('conn.finishing', 'Finishing…') : t('conn.finish', 'Finish')}</button>
            <button type="button" className="ds-btn sm" disabled={plan.phase === 'finishing'} onClick={plan.cancel}>{t('conn.cancel', 'Cancel')}</button>
          </div>
        </form>
      )}
      {form && <ConnectionKeyForm card={card} t={t} workspace={workspace} onCancel={() => setForm(false)}
        onSaved={() => { setForm(false); setNote({ ok: true, text: t('cx.saved', 'The key is saved. Its models are now in the chat\'s model list.') }); onChanged(); }} />}

      {plan.failure ? <p className="bf-cx__note" data-ok={false} role="alert">{planFailure(plan.failure, t)}</p>
        : note && <p className="bf-cx__note" data-ok={note.ok} role={note.ok ? 'status' : 'alert'}>{note.text}</p>}
      {card.agent && <AgentLine agent={card.agent} t={t} onSignIn={() => act('agent', () => request('connections.signInAgent', { agent: card.agent!.id }))}
        onInstall={() => act('agent', () => request('connections.openAgentPage', { agent: card.agent!.id }))} />}
    </article>
  );
}

/** The maker's own agent: a plan's other way in, and the one that needs no BuilderForce account. */
function AgentLine({ agent, t, onSignIn, onInstall }: { agent: NonNullable<ConnectionCard['agent']>; t: Translate; onSignIn(): void; onInstall(): void }) {
  const values = { agent: agent.label };
  return (
    <div className="bf-cx__agent">
      <small>{fill(agent.available
        ? t('cx.agentReady', '{agent} is installed on this computer and runs on the plan it is signed in to. Choose it in the chat\'s / menu, under Agents.')
        : t('cx.agentMissing', 'Without a BuilderForce account: install {agent}, sign in to your plan there, and the chat can use it.'), values)}</small>
      <button type="button" className="ds-btn sm" onClick={agent.available ? onSignIn : onInstall}>
        {fill(agent.available ? t('cx.agentSignIn', 'Sign in to {agent}') : t('cx.agentInstall', 'Get {agent}'), values)}</button>
    </div>
  );
}
