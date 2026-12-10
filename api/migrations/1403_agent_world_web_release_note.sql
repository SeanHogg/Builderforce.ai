-- 1403 · Release note: agent teams run on the web, and the code editor loads again.
--
-- `improvement`: the 2026-12-09 web fixes (commits 49ef1fab6, 1ba9cf0cc, caada01f2). /launch works in
-- Studio and the Creation Canvas, an agents-only app's preview opens on its Agent World, the code
-- editor loads (Monaco is bundled instead of fetched from a CDN the site's content policy blocks), the
-- active editor tab is readable in the light theme, /starter-kit offers /launch, and diagnostics record
-- the / commands a person ran. The body points at the vision post
-- (/blog/the-canvas-is-the-agent-world), which frames the roadmap as planned, not shipped.
--
-- Release notes have one body column (no per-locale text), as in 1365/1366/1378. Fixed id so the
-- migration is safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001403',
    '2026.12.9',
    'Run an agent team on the web, and the code editor is back',
    'Run /starter-kit growth-workforce, then /launch, in Studio or on a Creation Canvas: the team starts in your browser tab, just as it does in VS Code. An app made only of agents now opens its preview on the Agent World, where you accept what the team asks for, start it, and watch what it spends. After /starter-kit adds an agent team, it offers /launch as the next step.

The code editor loads again instead of stopping at "Loading…", and the active editor tab is readable in the light theme. Diagnostics now list the / commands you ran, with their result or the reason they were refused.

Where this is going, and what is not available yet: read "The Canvas is the Agent World" at /blog/the-canvas-is-the-agent-world.',
    'improvement',
    'live',
    '2026-12-09 23:00:00'
  )
ON CONFLICT (id) DO NOTHING;
