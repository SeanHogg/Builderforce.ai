/**
 * A workspace team with nobody on it, for a test that renders something which reads the roster (the canvas composer, the World)
 * and is about something else. Without it the real hook asks the server, and its answer arrives after the test has moved on.
 *
 * Use inside a hoisted `vi.mock` factory, which may not close over imports:
 *
 * ```ts
 * vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
 * ```
 */
type TeamRosterModule = typeof import('@/lib/team/useTeamRoster');

export function emptyTeamRosterMock(): TeamRosterModule {
  // One answer for every render, as the real hook holds its members: a new list each time would rebuild what is memoised on it.
  const roster: ReturnType<TeamRosterModule['useTeamRoster']> = { members: [], loading: false, failed: false };
  return { useTeamRoster: () => roster, readTeamRoster: async () => roster.members, invalidateTeamRoster: () => undefined };
}
