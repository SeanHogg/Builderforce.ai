-- 1376 · Release note: the Daily AI Brief on the Blog.
--
-- `new`: a daily, prioritized brief of AI research, models, agent tooling and local-inference
-- advances at /blog/brief. Every discovery is tagged by category, evidence (verified result or
-- untested claim) and maturity, and each issue ends with recommended experiments. The research
-- library at /blog/brief/library is searchable, and the brief arrives by email each morning with an
-- opt-out in Settings -> Email or from the email itself. Blog: /blog/daily-ai-brief.
--
-- Marketing copy, framed on what a person can now DO (see the header of 1105). Release notes have
-- one body column (no per-locale text), as in 1365/1366. Fixed id so the migration is safe to
-- replay; `emailed_at` left NULL so the product-updates digest announces it exactly once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0028-4000-8000-000000001376',
    '2026.12.4',
    'Daily AI Brief on the Blog',
    'Keeping up with AI means dozens of sources, hype mixed in with real results, and almost nothing tied to what you are actually building. Now you can read one daily, prioritized brief of AI research, new models, agent tooling and local-inference advances at /blog/brief. Every discovery is tagged by category, by evidence (a verified result you can reproduce, or a claim nobody has tested yet) and by maturity from research to production, so you can tell at a glance what is worth your time. Each issue ends with recommended experiments: concrete things to try, each pointing back to the discoveries it came from. Every item ever assessed lives in a research library you can search and filter by category, and past issues stay in the archive. You can also get the brief by email each morning. If it is not for you, turn it off any time in Settings, under Email, or with the unsubscribe link in the email itself.',
    'new',
    'live',
    '2026-12-04 12:00:00'
  )
ON CONFLICT (id) DO NOTHING;
