/**
 * Per-tenant BYO credential AUTH ALERTS — the bridge that turns a buried cascade
 * failure into an operator-facing "reconnect this account" prompt.
 *
 * The problem this closes: when a tenant's connected account is authenticated but
 * REJECTED (a ChatGPT/Codex 403 because the plan lapsed or the account isn't
 * entitled to Codex; an expired Claude subscription token; a rotated BYO key), the
 * gateway does the right thing operationally — it classifies the attempt `auth`,
 * cools the vendor for 30 minutes, and fails over — and then throws the signal
 * away. The run still succeeds on another model, so nobody is told. The credential
 * health surface (`GET /provider-keys/:provider/status`) can't see it either: that
 * endpoint reports whether the credential RESOLVES, and an unentitled-but-live
 * token resolves perfectly. So the account stays "● connected", silently unused,
 * indefinitely.
 *
 * The fix is a small write-on-failure / read-on-status store:
 *
 *   dispatch fails ─► FailoverEvent{kind:'auth'} ─► recordProviderAuthAlerts()
 *                                                        │  (KV, per tenant+provider)
 *   Settings ▸ API Keys ─► GET /provider-keys/:p/status ─┘─► authAlert → "Reconnect"
 *
 * THIS MODULE IS NOW A BARREL; each responsibility lives in its own module:
 *   • `providerAuthAlertClassifier` — pure failure → alert classification
 *   • `providerAuthAlertStore`      — KV store: record / load / clear
 *   • `providerAuthAlertDemotion`   — known-broken reads for routing, clear-after-success
 */
export {
  providerForVendor,
  providerAlertFromFailure,
  authAlertReason,
  connectionAlertFromFailure,
  authAlertsFromFailovers,
  connectionAuthAlertsFromFailovers,
  type ProviderAuthAlertReason,
  type ConnectionAuthAlert,
  type ProviderAuthAlert,
  type AuthFailoverLike,
} from './providerAuthAlertClassifier';
export {
  _resetMemoryProviderAuthAlerts,
  recordProviderAuthAlerts,
  recordProviderAuthAlert,
  recordConnectionAuthAlert,
  loadProviderAuthAlert,
  loadConnectionAuthAlert,
  clearProviderAuthAlert,
  clearConnectionAuthAlert,
} from './providerAuthAlertStore';
export {
  clearProviderAuthAlertAfterByoSuccess,
  loadAlertedConnectionIds,
  loadAlertedByoVendors,
} from './providerAuthAlertDemotion';
