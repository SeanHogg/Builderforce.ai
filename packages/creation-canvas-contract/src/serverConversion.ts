/**
 * Server conversion (HOST-G015): the closed vocabulary of reasons. Shared by the API,
 * which produces them, and the publish panel, which translates each one.
 *
 * Builderforce never hosts arbitrary server code. At publish, a hand-written Express or
 * Hono server is detected and each of its routes is converted into a canvas handler.
 * A route the rules cannot convert either needs the agent or can never run on a hosted
 * site, and each such route carries one of these codes. They are declared once, here,
 * so the panel can never be missing copy for a code the API sends.
 */

/** Things a hosted site can never run, whatever the conversion. */
export const SERVER_BLOCKER_KINDS = [
  'websocket', 'background-timer', 'child-process', 'native-module', 'database-driver',
] as const;
export type ServerBlockerKind = (typeof SERVER_BLOCKER_KINDS)[number];

/** Why a route needs the agent. */
export const SERVER_NEEDS_AGENT_REASONS = [
  'computation', 'control-flow', 'outbound-fetch', 'unsupported-response', 'spread', 'multiple-stores',
  // The route runs middleware first (auth, validation, …); converting only the final
  // function would publish a protected route as a public one.
  'middleware',
  // The collection a converted store would use already exists and conversion did not create it.
  'collection-taken',
  // The route looks a record up by an email-named field; a converted handler never reads
  // back an email (`handlerRecordPayload` strips every email-named key), so no rule can match on one.
  'email-lookup',
] as const;
export type ServerNeedsAgentReason = (typeof SERVER_NEEDS_AGENT_REASONS)[number];

/** Why a route can never run on a hosted site. */
export const SERVER_UNSUPPORTED_REASONS = [
  ...SERVER_BLOCKER_KINDS, 'opaque-entry', 'dynamic-path', 'path-pattern', 'outside-api-path', 'route-conflict',
] as const;
export type ServerUnsupportedReason = (typeof SERVER_UNSUPPORTED_REASONS)[number];

/** Why "Convert with agent" is refused for the whole project (the 409's `code`). */
export const SERVER_AGENT_REFUSAL_REASONS = [
  // The project codes against a linked repository: an agent run writes to the ticket
  // branch, and conversion reads proposals only from the project's workspace.
  'repo-backed',
  // A conversion run is already working on the project (the 409 names its task).
  'already-running',
  // The ticket was created but the run dispatcher refused to start it (a plan limit, the
  // workspace's execution switch, …). The dispatcher's own prose travels beside it as detail.
  'run-refused',
] as const;
export type ServerAgentRefusalReason = (typeof SERVER_AGENT_REFUSAL_REASONS)[number];

/** Every reason code conversion can send: a plan's per-route reasons and the agent refusals. */
const SERVER_CONVERSION_REASONS =[...SERVER_NEEDS_AGENT_REASONS, ...SERVER_UNSUPPORTED_REASONS, ...SERVER_AGENT_REFUSAL_REASONS] as const;
export type ServerConversionReason = (typeof SERVER_CONVERSION_REASONS)[number];

/**
 * Why a rule route waits for a person's approval: it has no live handler yet (`new`), its
 * generated handler changed (`changed`), or the conversion rules that generate it did
 * (`classifier`). The last two are UPDATES to a handler that is live now.
 */
export const RULE_APPROVAL_REASONS = ['new', 'changed', 'classifier'] as const;
export type RuleApprovalReason = (typeof RULE_APPROVAL_REASONS)[number];

/** True for a code in the vocabulary; a newer API may send one an older client does not know. */
export function isServerConversionReason(value: string): value is ServerConversionReason {
  return (SERVER_CONVERSION_REASONS as readonly string[]).includes(value);
}
