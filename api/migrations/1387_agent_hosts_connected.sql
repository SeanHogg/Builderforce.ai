-- 1387 · agent_hosts.connected — presence held by the relay Durable Object.
-- The relay DO owns the host's WebSocket; it writes `connected` (with `last_seen_at`) ONCE on
-- attach and ONCE on detach, and the 4-minute HTTP heartbeat no longer writes the row. A host
-- that stays connected for hours therefore keeps no recurring write stream against core.
-- Expand only: a column with a default is added, nothing existing is altered or dropped
-- (making it NOT NULL where intended is the Phase 6 contract push).

ALTER TABLE agent_hosts ADD COLUMN IF NOT EXISTS connected boolean DEFAULT false;

-- Hosts connected right now (stamped and heard from within the old 15-minute staleness window)
-- stay online across the deploy; the rest start disconnected and flip on their next attach.
UPDATE agent_hosts
   SET connected = true
 WHERE connected_at IS NOT NULL
   AND last_seen_at > now() - interval '15 minutes'
   AND connected IS DISTINCT FROM true;
