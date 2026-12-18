/**
 * A tenant model's directives (its stored system prompt + persona block) ahead of a run's system prompt — THE one rule both
 * surfaces apply: the cloud run (`cloudRunHost`, which resolves the tenant model itself) and the on-prem run (`onPremAdapter`,
 * handed the directives the server stamped on the dispatch, DEFER-G033). The gateway applies the same order to a request's
 * system message when it expands a `tenant_model:` ref itself.
 */

/** `${directives}\n\n${systemPrompt}`; the prompt unchanged when there are no directives. */
export function withModelDirectives(systemPrompt: string, directives: string | null | undefined): string {
  return directives ? `${directives}\n\n${systemPrompt}` : systemPrompt;
}
