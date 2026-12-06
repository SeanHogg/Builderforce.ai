-- 1391 · Terms of Use 2.2.0 — "Data retention and storage limits".
--
-- A material policy release: retention per plan, the storage allowance, what happens at the cap.
-- The figures are NOT typed here. The section uses render tokens, `{{plan.<tier>.<limitKey>}}`,
-- which the public legal endpoints substitute from the plan contract at read time
-- (`application/legal/planTokens.ts`), so changing a plan limit never needs a new Terms version.
--
-- RE-ACCEPTANCE. Publishing makes 2.2.0 the active version and deactivates the previous one, and
-- the acceptance gate compares each user's accepted version with the active one, so every user is
-- asked to accept again (the same mechanism as 0403, which moved 1.0.0 -> 2.1.0). The cached
-- active version is namespaced (`terms:active-version:v3`) so a deploy cannot serve the old one.
--
-- The new text is derived from the CURRENT active Terms row, so any wording an operator amended is
-- kept: the version line and effective date are rewritten, a "Last updated" line is added, and the
-- new section goes in before "11. Suspension and Termination" (appended if that heading is gone).
-- Idempotent: nothing happens when 2.2.0 exists or when there is no active Terms row (a fresh
-- environment publishes the built-in default instead).
-- Expand only: one row is inserted and the previous active row is deactivated, never deleted.

DO $migration$
DECLARE
  cur RECORD;
  new_content text;
  stamp text := to_char((now() AT TIME ZONE 'UTC'), 'FMMonth FMDD, YYYY');
  section text := $section$## 10A. Data retention and storage limits

Each workspace's plan sets how much data it may store and how long its history is kept. These are the current plan allowances.

| Plan | Stored data allowance (per seat) | History retention |
|---|---|---|
| Free | {{plan.free.dataStorageBytesPerSeat}} | {{plan.free.historyRetentionDays}} |
| Pro | {{plan.pro.dataStorageBytesPerSeat}} | {{plan.pro.historyRetentionDays}} |
| Teams | {{plan.teams.dataStorageBytesPerSeat}} | {{plan.teams.historyRetentionDays}} |

**Retention.** Chat messages, canvas session events and session recordings are kept for the plan's retention period and are deleted after it passes. Nothing is deleted before then because of the storage allowance.

**The storage allowance.** A workspace's cap is the per-seat allowance for its plan multiplied by its seats. Platform-generated telemetry is not counted against it.

**At the cap.** When a workspace reaches its cap, actions that add data, such as new chat messages, canvas edits and uploads, are blocked until space is freed or the plan changes. You can still read your data, export it from each surface that offers export, and delete it. Deleting old chats or canvases frees space immediately.

**Plan changes.** If you upgrade, the new allowance and retention period apply immediately. If your plan changes at renewal, the new figures apply from the renewal date.$section$;
BEGIN
  IF EXISTS (SELECT 1 FROM legal_documents WHERE document_type = 'terms' AND version = '2.2.0') THEN
    RETURN;
  END IF;

  SELECT * INTO cur FROM legal_documents
  WHERE document_type = 'terms' AND is_active = true
  ORDER BY published_at DESC LIMIT 1;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  new_content := replace(cur.content, '**Version:** ' || cur.version, '**Version:** 2.2.0');
  new_content := regexp_replace(
    new_content,
    '\*\*Effective Date:\*\*[^\n]*',
    '**Effective Date:** ' || stamp || E'  \n**Last updated:** ' || stamp || '  '
  );
  IF position('## 11. Suspension and Termination' IN new_content) > 0 THEN
    new_content := replace(new_content, '## 11. Suspension and Termination', section || E'\n\n## 11. Suspension and Termination');
  ELSE
    new_content := new_content || E'\n\n' || section;
  END IF;

  UPDATE legal_documents SET is_active = false, updated_at = NOW()
  WHERE document_type = 'terms' AND is_active = true;

  INSERT INTO legal_documents (document_type, version, title, content, is_active, published_at)
  VALUES ('terms', '2.2.0', cur.title, new_content, true, NOW());

  INSERT INTO legal_document_versions (document_type, version, title, content, change_kind, created_at)
  VALUES ('terms', '2.2.0', cur.title, new_content, 'publish', NOW());
END
$migration$;
