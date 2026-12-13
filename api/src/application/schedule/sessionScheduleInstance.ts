/**
 * The Durable Object instance-name prefix of a scheduled Creation Session (`idFromName('session-schedule:<sessionId>')`).
 *
 * ONE spelling, in the application layer so both sides can import it: `armSessionSchedule` names the schedule DO with it,
 * the infrastructure hosts name the run container with it, and `runtime/containerMinutes` reads the session (and so the
 * tenant) back from it.
 */
export const SESSION_SCHEDULE_PREFIX = 'session-schedule:';
