-- 1382 · ledger_entries.expires_at — a grant that lapses, and a hold that lapses
-- (zero-cost-platform §2.1 packs/expiry, §8.5 reserve-then-settle).
--
-- A prepaid grant (a pack, a plan allowance) may carry `expires_at`; once it has passed
-- the unspent remainder stops counting toward the balance (FIFO, oldest-expiring first —
-- `kernel/ledgerExpiry.ts`). A `wallet_hold` row carries the instant the hold lapses, so a
-- crashed worker cannot lock a balance: the next balance read simply stops counting it.
--
-- Expand only: nullable, no default. NULL = never expires, which is every row written
-- before this migration except the replay packs backfilled below.
--
-- No new index: the balance read already scans `idx_ledger_entries_account` and
-- aggregates `expires_at` in the same pass, and a hold is found by its unique
-- `reference` (`uq_ledger_entries_reference`).
ALTER TABLE ledger_entries ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP;

-- Replay's packs recorded their expiry in `metadata.expiresAt` (an ISO-8601 instant);
-- the column is now the one place expiry lives, so lift those into it. Idempotent: only
-- rows that do not have the column set yet.
UPDATE ledger_entries
   SET expires_at = ((metadata->>'expiresAt')::timestamptz AT TIME ZONE 'UTC')
 WHERE denomination = 'replay_recordings'
   AND entry_kind = 'grant'
   AND expires_at IS NULL
   AND metadata ? 'expiresAt'
   AND metadata->>'expiresAt' IS NOT NULL;
