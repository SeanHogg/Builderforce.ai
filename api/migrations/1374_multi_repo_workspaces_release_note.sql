-- 1374 · Release note: open the folder that holds your repositories and work across all of them.
--
-- `new`: the BuilderForce extension now understands a container folder (not a repo itself, holds
-- several). Opened there it finds every repo up to three levels down and uses each repo's own
-- `.builderforce/`: standing rules reach the agent per repo, lifecycle hooks run inside their own
-- repo (the approval prompt names the repo), and the workspace scan refreshes each repo's own
-- context, architecture and project map into one combined picture. The `.builderforce/` folder is
-- now meant to be committed, so it follows a `git clone`. Blog: /blog/work-across-all-your-repositories.
--
-- Marketing copy, framed on what a person can now DO (see the header of 1105). Release notes have
-- one body column (no per-locale text), as in 1365/1366. Fixed id so the migration is safe to
-- replay; `emailed_at` left NULL so the product-updates digest announces it exactly once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0027-4000-8000-000000001374',
    '2026.12.4',
    'Work across all your repositories at once',
    'Real products rarely live in one repository: an API here, a web app there, a shared library beside them. An agent opened on one of them knew nothing of the others'' rules or architecture, and opened on the folder above them it saw none of them at all. Now you can open the folder that holds your repositories and work across all of them. The extension finds every repository inside, and each one keeps its own say. Its standing rules reach the agent under that repository''s name, its lifecycle hooks run inside that repository and the approval prompt shows which repository every command comes from, and a workspace scan refreshes each repository''s own context, architecture notes and project map so the agent works from one combined picture of the whole product. The .builderforce folder is also meant to be committed now: it keeps only machine-local output (caches, indexes, logs, traces, session notes) out of git, so your rules, hooks, designs and architecture notes follow a git clone to every developer''s machine instead of living on one laptop. Open a single repository and nothing changes.',
    'new',
    'live',
    '2026-12-04 12:00:00'
  )
ON CONFLICT (id) DO NOTHING;
