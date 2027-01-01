/** What a run's services say about the run: the ONE reading, for the workspace's preview and for the agents who need the app up. Pure. */

/** A run with no services (an agents-only app) is live while it is held. */
export function servicesPhase(services: ReadonlyArray<{ state: string }>): 'starting' | 'live' | 'failed' {
  if (services.length === 0) return 'live';
  if (services.some(({ state }) => state === 'failed')) return 'failed';
  return services.some(({ state }) => state === 'live') ? 'live' : 'starting';
}
