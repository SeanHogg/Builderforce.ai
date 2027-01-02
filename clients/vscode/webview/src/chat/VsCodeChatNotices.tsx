/**
 * The banners about the run, between the thread and the composer — all through THE
 * shared `ChatErrorBanner` (message, remedy, dismiss):
 *
 * - a connected BYO account the gateway couldn't use this run (revoked, or connected in
 *   a DIFFERENT workspace) — the reason picks the sentence;
 * - a BYO provider key that hit its usage cap, so the run fell back to the shared pool;
 * - the failed turn itself, with the server-decided remedy (`chatErrorAction`);
 * - a failed history action (summarize, rename, delete) — the shared `useBrainChats`
 *   reports those through its own `error`, which nothing else on this surface shows;
 * - the agent a draft from the World names, when it could not join the chat;
 * - Hybrid's pick failed and the turn was answered with Auto — brain-ui's one-line
 *   `ModelFallbackNotice`, fed by the host's `run.modelFallback` (`hostRunDriver`).
 *
 * The first two are passive (`role="status"`) and dismissible until a NEW occurrence —
 * the shared `useDismissibleNotice` rule the web's provider-cap banner uses too. They
 * used to be hand-built `.bf-notice` rows with a text "×".
 */

import { useMemo } from 'react';
import { parseByoUnresolved, type UseBrainConversation } from '@seanhogg/builderforce-brain-embedded';
import { ChatErrorBanner, ModelFallbackNotice, useDismissibleNotice, useModelFallback } from '@seanhogg/builderforce-brain-ui';
import { hostModelFallback } from '../run/hostRunDriver';
import { openUpgrade } from '../auth/accountPlan';
import { invalidatePlanSnapshot } from '../auth/planSnapshot';
import { post, refreshToken, type InitData, type LabelBundle } from '../bridge/vscodeBridge';
import { chatErrorLabels, makeT } from './chatLabels';
import { modelRemedies } from './inferenceModeOption';
import { NoFolderNotice } from './NoFolderNotice';
import { SignedOutBanner } from './SignedOutBanner';

export function VsCodeChatNotices({ conv, chatsError, onDismissChatsError, agentNotice, onDismissAgentNotice, bundle, init, composerId }: {
  conv: UseBrainConversation;
  chatsError: string;
  onDismissChatsError: () => void;
  /** Why the agent the draft names is not in this chat; empty when there is nothing to say. */
  agentNotice: string;
  onDismissAgentNotice: () => void;
  /** The host's label bundle. */
  bundle: LabelBundle;
  /** The host's `init` frame — the inference mode decides the `no_local_model` remedies. */
  init?: InitData;
  /** The composer beside this banner — "Pick a model" opens ITS `/` menu. */
  composerId: string;
}) {
  const t = makeT(bundle);
  const errorLabels = useMemo(() => chatErrorLabels(bundle), [bundle]);
  // A host request that hit the 300 s bridge timeout because the extension host was too
  // busy to answer (a heavy local-first bind, a knowledge load): say so in the editor's
  // language instead of the raw "Request \"<type>\" timed out" the transport rejected with.
  const hostBusy = (msg: string): string =>
    /Request "[^"]+" timed out/.test(msg) ? t('app.hostBusy', 'The extension was busy and could not answer in time — the request timed out.') : msg;
  const byo = useDismissibleNotice(conv.byoUnresolved);
  const byoKey = conv.byoUnresolved.join(',');
  const byoEntries = useMemo(() => parseByoUnresolved(conv.byoUnresolved), [byoKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const byoProviders = byoEntries.map((e) => e.provider).join(', ');
  const byoAll = (reason: string) => byoEntries.length > 0 && byoEntries.every((e) => e.reason === reason);
  const byoOtherWorkspace = byoAll('other-workspace');
  const cap = useDismissibleNotice(conv.providerCap);
  const fallbackEvent = useModelFallback(hostModelFallback);

  return (
    <>
      {init && <SignedOutBanner init={init} />}
      {init && <NoFolderNotice init={init} />}
      {byo.show && (
        <ChatErrorBanner
          className="bf-notice"
          role="status"
          action={null}
          onDismiss={byo.dismiss}
          labels={errorLabels}
          error={(byoOtherWorkspace
            ? t(
                'app.byoOtherWorkspace',
                'Your {provider} account is connected in a DIFFERENT workspace, so this run used the shared model pool instead of your own model. Switch to that workspace, or connect it in this one under Settings ▸ API Keys.',
              )
            : byoAll('host_not_trusted')
            ? t(
                'app.byoHostNotTrusted',
                'Your {provider} account can only be reached through an agent host, and no host online now was registered by a workspace manager or by you, so this run used the shared model pool instead of your own model. Ask a manager to register the host, or connect one of your own.',
              )
            : t(
                'app.byoUnused',
                'Your connected {provider} account couldn’t be used this run (its token looks expired or revoked), so it ran on the shared model pool instead of your own model. Reconnect it in the web app under Settings ▸ API Keys.',
              )
          ).replace('{provider}', byoProviders)}
        />
      )}
      {cap.show && (
        <ChatErrorBanner
          className="bf-notice"
          role="status"
          action={null}
          onDismiss={cap.dismiss}
          labels={errorLabels}
          error={t(
            'app.providerCapHit',
            'Your {providers} API key hit its usage limit this run, so it fell back to the shared model pool. Manage your API keys in the web app under Settings ▸ API Keys.',
          ).replace('{providers}', conv.providerCap.join(', '))}
        />
      )}
      <ModelFallbackNotice
        channel={hostModelFallback}
        labels={{
          // The line names the pick; WHY (the host's clamped detail) follows in brackets.
          fallback: t('app.modelFallback', 'Your pick {model} failed; answered with Auto.') + (fallbackEvent?.reason ? ` (${fallbackEvent.reason})` : ''),
          remapped: t('app.modelRemapped', 'Your pick {model} is not available here; used {to} instead.'),
          failedOver: t('app.modelFailedOver', 'Your pick {model} failed; answered with {to}.'),
          dismiss: errorLabels.dismiss,
        }}
      />
      <ChatErrorBanner className="bf-error" error={agentNotice} action={null} onDismiss={onDismissAgentNotice} labels={errorLabels} />
      {/* A chat the first send could not create fails the turn too — show that once.
          A host request that timed out because the extension was busy reads as such. */}
      <ChatErrorBanner className="bf-error" error={hostBusy(chatsError === conv.error ? '' : chatsError)} action={null} onDismiss={onDismissChatsError} labels={errorLabels} />
      <ChatErrorBanner
        className="bf-error"
        error={hostBusy(conv.error)}
        action={conv.errorAction}
        // Re-exchange the session, then clear the banner the expired token raised.
        onReconnect={() => { void refreshToken(); conv.clearError(); }}
        onUpgrade={() => { invalidatePlanSnapshot(); openUpgrade('pricing'); }}
        onValidateCard={() => { invalidatePlanSnapshot(); openUpgrade('billing'); }}
        onSignIn={() => post('signin')}
        // A provider on the person's own account (Kimi Code) refused the credential: the HOST runs that
        // provider's connect (browser + code); the banner clears so the person can resend.
        onProviderSignIn={(provider) => { post('providerSignIn', { provider }); conv.clearError(); }}
        // Nothing can take the turn for a reason sign-in won't fix: Hybrid (only while on
        // Local only), a local model, or — Specific with nothing picked — the Agents tab.
        {...modelRemedies(init, composerId, conv.clearError, () => { conv.retryLastTurn(); })}
        onDismiss={conv.clearError}
        labels={errorLabels}
      />
    </>
  );
}
