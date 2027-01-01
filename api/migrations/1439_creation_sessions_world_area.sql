-- 1439 · creation_sessions world area — where a session stands on the World's ground.
-- `world_area` holds ONE value, read and written only through `readSessionArea` (@builderforce/creation-canvas-contract
-- `sessionArea.ts`): `{ x, y, w, h, hue }`, or `{ "off": true }` for a session a person took off the ground.
-- That two active sessions of a workspace segment never share ground is kept by the one writer, under a lock
-- (`infrastructure/repositories/WorldSessionRepository.ts`).
-- Expand only: additive and nullable, no backfill, no constraint, no drop. NULL = never placed; the World finds it a spot.
SET LOCAL lock_timeout = '5s';
ALTER TABLE creation_sessions ADD COLUMN IF NOT EXISTS world_area jsonb NULL;
