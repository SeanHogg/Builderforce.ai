-- 1386 · Spawn's wallet moves onto AI credits (zero-cost-platform §2.1, §7.4).
--
-- Spawn used to hold its own `spawn_tokens` denomination, one model token per token at a flat
-- wallet rate. It now spends from the one `ai_credits` wallet. This copies each workspace's
-- REMAINING `spawn_tokens` balance across as a single `ai_credits` grant, converted at the old
-- flat rate (1,000 tokens per credit, rounded up so nobody loses a fraction).
--
-- Expand only: the old `spawn_tokens` rows are left untouched (no delete, no zeroing); they
-- simply stop being read. Idempotent: the grant's reference is `spawn-migrate:<tenant>` and
-- the unique `(tenant_id, denomination, reference)` index makes a re-run insert nothing.
-- A balance of zero or less (hold rows are not counted) migrates nothing.
INSERT INTO ledger_entries
  (tenant_id, account_kind, account_ref, denomination, amount, entry_kind, reference, memo, metadata)
SELECT
  b.tenant_id,
  'tenant',
  b.tenant_id::text,
  'ai_credits',
  CEIL(b.remaining / 1000.0),
  'grant',
  'spawn-migrate:' || b.tenant_id,
  'Spawn balance moved to AI credits',
  jsonb_build_object('kind', 'spawn_migrate', 'spawnTokens', b.remaining)
FROM (
  SELECT tenant_id, SUM(amount) AS remaining
    FROM ledger_entries
   WHERE denomination = 'spawn_tokens'
     AND account_kind = 'tenant'
     AND entry_kind NOT IN ('wallet_hold', 'wallet_hold_release')
   GROUP BY tenant_id
) AS b
WHERE b.remaining > 0
ON CONFLICT (tenant_id, denomination, reference) DO NOTHING;
