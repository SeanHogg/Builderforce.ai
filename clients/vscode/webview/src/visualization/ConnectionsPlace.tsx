import { useCallback, useEffect, useMemo, useState } from 'react';
import { post, request } from '../bridge/vscodeBridge';
import { onHostMessage } from '../bridge/bridgeTransport';
import { useTokenReady } from '../bridge/workspaceToken';
import { editorConnections } from '../auth/providerConnections';
import { makeT } from '../chat/chatLabels';
import { CONNECTIONS_CHANGED, type DeviceConnections, type WorkspaceConnections } from '../../../src/panels/connectionsProtocol';
import { ConnectionCardView } from './ConnectionCardView';
import { reasonOf } from './connectionText';
import type { HostPageProps } from './useWorldPlaces';
import './connectionsPlace.css';

/**
 * Connections: each provider once, with every way to use it that the person may already have - its plan, an API key kept on
 * this computer or in the workspace, or its maker's own agent. What this computer holds shows at once, without an account; the
 * workspace's part joins it when signed in, and a failure there never hides the rest.
 */
export function ConnectionsPlace({ init }: HostPageProps) {
  const t = makeT(init.labels);
  const tokenReady = useTokenReady();
  const online = init.signedIn && tokenReady;
  const { tenantId, baseUrl } = init;
  const [device, setDevice] = useState<DeviceConnections | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceConnections | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  // Counts the reads asked for: after every change here, and when the host says something changed elsewhere.
  const [reads, setReads] = useState(0);
  const reload = useCallback(() => setReads(n => n + 1), []);
  useEffect(() => onHostMessage(CONNECTIONS_CHANGED, reload), [reload]);

  useEffect(() => {
    let live = true;
    request<DeviceConnections>('connections.device')
      .then(next => { if (live) { setDevice(next); setDeviceError(null); } })
      .catch(error => { if (live) setDeviceError(reasonOf(error)); });
    return () => { live = false; };
  }, [reads]);

  // Another workspace has other connections: nothing of the last one may stay on show.
  useEffect(() => { setWorkspace(null); setWorkspaceError(null); }, [online, tenantId]);
  useEffect(() => {
    if (!online) return undefined;
    let live = true;
    request<WorkspaceConnections>('connections.workspace')
      .then(next => { if (live) { setWorkspace(next); setWorkspaceError(null); } })
      .catch(error => { if (live) setWorkspaceError(reasonOf(error)); });
    return () => { live = false; };
  }, [online, tenantId, reads]);

  const connections = useMemo(() => editorConnections(baseUrl), [baseUrl]);
  const retry = <button type="button" className="ds-btn sm" onClick={reload}>{t('cx.retry', 'Try again')}</button>;
  const groups = [
    { id: 'plans', title: t('cx.plans', 'Plans and API keys'), cards: device?.cards.filter(card => card.plan) ?? [] },
    { id: 'keys', title: t('cx.keys', 'API keys'), cards: device?.cards.filter(card => !card.plan) ?? [] },
  ];
  return (
    <div className="bf-world-page bf-cx">
      <p className="bf-cx__intro">{t('cx.intro', 'Use a plan or an API key you already have. Your chats then run on your own account with that provider.')}</p>
      {deviceError !== null && <div className="bf-notice bf-notice--actions" role="alert"><span>{t('cx.loadFailed', 'Your connections could not be read.')} {deviceError}</span>{retry}</div>}
      {workspaceError !== null && <div className="bf-notice bf-notice--actions" role="alert"><span>{t('cx.workspaceFailed', "The workspace's connections could not be read.")} {workspaceError}</span>{retry}</div>}
      {!device && deviceError === null && <p role="status">{t('cx.loading', 'Reading your connections…')}</p>}
      {groups.filter(group => group.cards.length > 0).map(group => (
        <section key={group.id} className="bf-cx__group" aria-label={group.title}>
          <h3>{group.title}</h3>
          {group.cards.map(card => (
            <ConnectionCardView key={card.id} card={card} t={t} connections={connections} workspace={workspace}
              held={workspace?.connections.find(row => row.provider === card.id)} signedIn={init.signedIn}
              onSignIn={() => post('signin')} onChanged={reload} />
          ))}
        </section>
      ))}
    </div>
  );
}
