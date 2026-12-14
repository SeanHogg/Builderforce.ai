import { useCallback, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import type { LaunchedWorkforce } from '@/lib/workforce/tabWorkforces';

/** Publish one of the events the focused agent or team subscribes to. */
export function WorkforceEvents({ launched, agentId }: { launched: LaunchedWorkforce; agentId?: string }) {
  const t = useTranslations();
  const [message, setMessage] = useState('');
  const [refused, setRefused] = useState(false);
  const gate = launched.grants;
  const subscribe = useCallback((notify: () => void) => {
    if (!gate) return () => undefined;
    let listening = true;
    void gate.activated().then(() => { if (listening) notify(); });
    const stop = gate.subscribe(notify);
    return () => { listening = false; stop(); };
  }, [gate]);
  const active = useSyncExternalStore(subscribe, () => !gate || gate.active(), () => false);
  const agents = agentId ? launched.org.agents.filter(agent => agent.id === agentId) : launched.org.agents;
  const events = [...new Set(agents.flatMap(agent => agent.triggers?.flatMap(trigger =>
    'event' in trigger && !('service' in trigger) ? [trigger.event] : []) ?? []))];
  if (!active || !events.length) return null;
  return <fieldset>
    <legend>{t('quality.detail.events')}</legend>
    <label>{t('admin.broadcasts.messageLabel')}<input value={message} onChange={e => setMessage(e.target.value)} /></label>
    {events.map(event => <button key={event} type="button" disabled={!message.trim()} onClick={() => {
      const result = launched.workforce.publish(event, message.trim());
      setRefused(!result.ok);
      if (result.ok) setMessage('');
    }}>{t('form.publish')} {event}</button>)}
    {refused && <p role="alert">{t('roomAgents.workforceRefused')}</p>}
  </fieldset>;
}
