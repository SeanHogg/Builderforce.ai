-- Host and per-tenant admission limits. 0 is the shared host, -1 is the
-- default tenant ceiling. Operators can set a positive tenant_id override.
CREATE TABLE IF NOT EXISTS preview_resource_limits (
  tenant_id bigint PRIMARY KEY,
  cpu_millis integer NOT NULL CHECK (cpu_millis >= 0),
  memory_mib integer NOT NULL CHECK (memory_mib >= 0),
  wall_seconds integer NOT NULL CHECK (wall_seconds >= 0),
  storage_mib integer NOT NULL CHECK (storage_mib >= 0)
);
INSERT INTO preview_resource_limits VALUES
  (0, 16000, 32768, 86400, 65536),
  (-1, 4000, 8192, 21600, 16384)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS preview_resource_leases (
  lease_id uuid PRIMARY KEY,
  tenant_id bigint NOT NULL,
  project_id bigint NOT NULL,
  owner_id uuid NOT NULL,
  cpu_millis integer NOT NULL CHECK (cpu_millis > 0),
  memory_mib integer NOT NULL CHECK (memory_mib > 0),
  wall_seconds integer NOT NULL CHECK (wall_seconds > 0),
  storage_mib integer NOT NULL CHECK (storage_mib >= 0),
  deadline timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  released boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS preview_resource_live_idx ON preview_resource_leases (expires_at, tenant_id) WHERE NOT released;

-- One transaction serializes admission across tenants sharing this host. Loss
-- of the HTTP response can be retried with the same lease and owner. Recovery
-- rotates the owner so delayed renew/release requests from the dead tab lose.
CREATE OR REPLACE FUNCTION preview_reserve_resources(
  tenant bigint, project bigint, lease uuid, owner uuid, prior uuid,
  cpu integer, memory integer, seconds integer, storage integer
) RETURNS TABLE(outcome text, valid_until timestamptz) LANGUAGE plpgsql AS $$
DECLARE
  held preview_resource_leases%ROWTYPE;
  ceiling preview_resource_limits%ROWTYPE;
  moment timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(1048421, 18);
  moment := clock_timestamp();
  SELECT * INTO held FROM preview_resource_leases WHERE lease_id = lease FOR UPDATE;
  IF FOUND THEN
    IF held.tenant_id <> tenant OR held.project_id <> project OR held.released OR held.deadline <= moment
        OR (held.owner_id <> owner AND held.owner_id IS DISTINCT FROM prior)
        OR (held.cpu_millis,held.memory_mib,held.wall_seconds,held.storage_mib) <> (cpu,memory,seconds,storage) THEN
      RETURN QUERY SELECT 'unavailable'::text, NULL::timestamptz;
      RETURN;
    END IF;
  ELSIF prior IS NOT NULL THEN
    RETURN QUERY SELECT 'unavailable'::text, NULL::timestamptz;
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT FROM preview_resource_limits WHERE tenant_id = 0)
      OR NOT EXISTS (SELECT FROM preview_resource_limits WHERE tenant_id IN (tenant,-1)) THEN
    RAISE EXCEPTION 'Missing preview resource limits';
  END IF;
  FOR ceiling IN SELECT * FROM preview_resource_limits
    WHERE tenant_id = 0 OR tenant_id = COALESCE((SELECT tenant_id FROM preview_resource_limits WHERE tenant_id = tenant), -1)
  LOOP
    IF EXISTS (SELECT 1 FROM preview_resource_leases l
      WHERE NOT l.released AND l.expires_at > moment AND l.lease_id <> lease
        AND (ceiling.tenant_id = 0 OR l.tenant_id = tenant)
      HAVING COALESCE(SUM(l.cpu_millis),0) + cpu > ceiling.cpu_millis
          OR COALESCE(SUM(l.memory_mib),0) + memory > ceiling.memory_mib
          OR COALESCE(SUM(l.wall_seconds),0) + seconds > ceiling.wall_seconds
          OR COALESCE(SUM(l.storage_mib),0) + storage > ceiling.storage_mib) THEN
      RETURN QUERY SELECT 'quota'::text, NULL::timestamptz;
      RETURN;
    END IF;
  END LOOP;

  INSERT INTO preview_resource_leases AS l
    (lease_id,tenant_id,project_id,owner_id,cpu_millis,memory_mib,wall_seconds,storage_mib,deadline,expires_at)
    VALUES (lease,tenant,project,owner,cpu,memory,seconds,storage,
            moment + seconds * interval '1 second', moment + LEAST(seconds,90) * interval '1 second')
    ON CONFLICT (lease_id) DO UPDATE SET owner_id = owner, expires_at = LEAST(l.deadline, moment + interval '90 seconds')
    RETURNING * INTO held;
  RETURN QUERY SELECT 'admitted'::text, held.expires_at;
END;
$$;
