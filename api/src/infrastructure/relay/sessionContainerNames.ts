/**
 * The instance-name prefix `containerMinutes` reads the session (and so the tenant) from.
 *
 * Its own module, not an export of `SessionContainerDO`: the hosts that build a stub name
 * (`sessionContainerRunHost`, `sessionContainerWorkforceHost`) only need the string, and
 * importing the DO pulled `@cloudflare/containers` (and so `cloudflare:workers`, which Node
 * cannot load) into every one of their tests.
 *
 * The string itself is spelled once, in `application/schedule/sessionScheduleInstance`.
 */
export { SESSION_SCHEDULE_PREFIX as SESSION_CONTAINER_PREFIX } from '../../application/schedule/sessionScheduleInstance';
