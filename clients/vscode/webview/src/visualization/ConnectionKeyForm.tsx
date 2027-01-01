import { useId, useState } from 'react';
import { request } from '../bridge/vscodeBridge';
import type { ConnectionCard, KeyTarget, SaveKeyReply, WorkspaceConnections } from '../../../src/panels/connectionsProtocol';
import { fill, reasonOf, type Translate } from './connectionText';

/** An API key, typed once. What was typed stays until it is saved: a refused key is corrected, not entered again. */
export function ConnectionKeyForm({ card, t, workspace, onSaved, onCancel }: {
  card: ConnectionCard; t: Translate; workspace: WorkspaceConnections | null; onSaved(): void; onCancel(): void;
}) {
  const id = useId();
  const name = card.label;
  const [chosen, setChosen] = useState<KeyTarget>(card.keyTargets[0] ?? 'device');
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<{ reason: string; canSaveAnyway: boolean } | null>(null);
  // Why the chosen place cannot take a key now: only the workspace can be closed to someone.
  const blocked = chosen === 'device' ? null
    : !workspace ? t('cx.workspaceSignIn', 'Sign in to BuilderForce to keep a key in the workspace.')
    : workspace.canManage ? null : t('conn.errManagerRequired', 'Requires Manager role');

  const save = async (anyway: boolean) => {
    setSaving(true);
    setRefused(null);
    try {
      const reply = await request<SaveKeyReply>('connections.saveKey', { provider: card.id, target: chosen, key, anyway });
      if (reply.saved) onSaved();
      else setRefused(reply);
    } catch (error) {
      setRefused({ reason: reasonOf(error), canSaveAnyway: false });
    } finally {
      setSaving(false);
    }
  };
  const places: Record<KeyTarget, { title: string; detail: string }> = {
    device: { title: t('cx.onDevice', 'On this computer'), detail: fill(t('cx.onDeviceDetail', 'Sent only to {name}, never to BuilderForce. Needs no account.'), { name }) },
    workspace: { title: t('cx.inWorkspace', 'In the workspace'), detail: t('cx.inWorkspaceDetail', 'BuilderForce keeps it, and everyone in the workspace can use it.') },
  };
  return (
    <form className="bf-cx__flow" onSubmit={event => { event.preventDefault(); if (key.trim() && !blocked && !saving) void save(false); }}>
      <label htmlFor={id + 'key'}>{fill(t('cx.keyLabel', '{name} API key'), { name })}</label>
      <input id={id + 'key'} type="password" autoFocus autoComplete="off" spellCheck={false} value={key} readOnly={saving} placeholder={card.keyPlaceholder}
        aria-invalid={refused !== null} aria-describedby={refused ? id + 'why' : undefined} onChange={event => { setKey(event.target.value); setRefused(null); }} />
      {card.keyTargets.length > 1 ? (
        <fieldset disabled={saving}>
          <legend>{t('cx.keepIt', 'Where to keep it')}</legend>
          {card.keyTargets.map(target => (
            <label key={target}><input type="radio" name={id + 'target'} checked={chosen === target} onChange={() => { setChosen(target); setRefused(null); }} />
              <span>{places[target].title}<small>{places[target].detail}</small></span></label>
          ))}
        </fieldset>
      ) : <small>{places[chosen].detail}</small>}
      {blocked && <p className="bf-cx__note" data-ok={false} role="status">{blocked}</p>}
      {refused && <p id={id + 'why'} className="bf-cx__note" data-ok={false} role="alert">{refused.reason} {t('cx.notSaved', 'The key was not saved.')}</p>}
      <div className="bf-cx__ways">
        <button type="submit" className="ds-btn sm primary" disabled={saving || !key.trim() || blocked !== null}>{saving ? t('cx.checking', 'Checking…') : t('cx.save', 'Save')}</button>
        {refused?.canSaveAnyway && <button type="button" className="ds-btn sm" disabled={saving} onClick={() => void save(true)}>{t('cx.saveAnyway', 'Save anyway')}</button>}
        <button type="button" className="ds-btn sm" disabled={saving} onClick={onCancel}>{t('conn.cancel', 'Cancel')}</button>
        {card.hasKeyPage && <button type="button" className="bf-cx__link" onClick={() => { void request('connections.openKeyPage', { provider: card.id }).catch(() => undefined); }}>{t('cx.getKey', 'Get a key')}</button>}
      </div>
    </form>
  );
}
