/**
 * BYO credential HEALTH — the one probe that answers "is this connected account actually
 * working right now?", plus the record/clear of the operator-facing verdict.
 *
 * Why this exists as a primitive rather than inline route code: three surfaces have to
 * agree, and when they didn't, the Integrations page showed five green "connected" cards
 * next to a Test-connection button that failed.
 *
 *   Settings ▸ Integrations "Test connection"  ─┐
 *   Daily sweep (byoCredentialHealthCron)      ─┼─► probeByoProvider() ─► providerAuthAlerts
 *   (dispatch-observed failures)               ─┘                          │
 *                                                                         ├─► the card's
 *                                                                         │   health chip
 *                                                                         └─► the "your
 *                                                                             integration
 *                                                                             stopped
 *                                                                             working" mail
 *
 * The probe is deliberately the SAME dispatch path a real completion takes — a strict pin
 * on the model that provider's own account actually LEADS with, so a green verdict means
 * "the credential the cascade will use works", not "some catalog id resolved". Two
 * consequences worth stating:
 *
 *   • it costs the tenant a real (tiny) upstream call on their own account, which is why
 *     the sweep runs daily and not on the 5-minute tick;
 *   • it needs no `TenantAccess`, so the cron can call it. A strict BYO pin never consults
 *     the plan (see `pickCloudModel`: an own-account pin is honoured on any plan) and
 *     `disablePaidOverflow` + BYO-strict close every operator-funded path, so passing a
 *     fixed `free` plan cannot route the probe onto our money.
 *
 * THIS MODULE IS NOW A BARREL:
 *   • `byoProbeDispatch`           — the shared classified probe dispatch
 *   • `byoProviderProbe`           — probe connected providers
 *   • `openRouterConnectionProbe`  — probe OpenRouter connections
 */
export type { ProbeDiagnostic } from './byoProbeDispatch';
export { probeModelFor, probeByoProvider, probeTenantByoProviders } from './byoProviderProbe';
export { probeOpenRouterConnection, probeTenantOpenRouterConnections } from './openRouterConnectionProbe';
