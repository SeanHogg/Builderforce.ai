-- 1414 · Release note: Pause an agent run and resume it from where it stopped (2026-12-16, AE-G103).
--
-- `new`: Pause sits beside Stop in the chat and Canvas composer (VS Code chat too) and on each working agent's action bar
-- in the Agent World. It holds the run, and every sub-agent it started, at the next safe step (between model turns and
-- tool calls, never mid tool call), and Resume carries on from there. Stop still ends a paused run. The paused agent
-- stands still with a "Paused" tag and its timeline lane shows the span. VS Code extension 2026.11.303.
-- The body points at the blog post (/blog/pause-an-agent-and-pick-up-where-it-left-off).
--
-- Release notes have one body column (no per-locale text), as in 1365/1366/1378/1403/1409/1412. Fixed id so the
-- migration is safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001414',
    '2026.12.16',
    'Pause an agent, then pick up exactly where it left off',
    'Stop used to be the only way to step in while an agent worked, and Stop ends the run. Now there is Pause.

Press Pause beside Stop in the chat or Canvas composer, in VS Code chat, or on an agent''s action bar in the Agent World. The run holds at its next safe step: between one model turn or tool call and the next, never halfway through a command. Look at what it has done so far, then press Resume and it carries on from exactly that point, with nothing replayed and nothing lost.

A pause applies to the whole team. Pausing an agent also pauses every sub-agent it started, and Resume releases them together. In the Agent World a paused agent stands still with a "Paused" tag, and its timeline lane shows how long it was held. Stop still works while a run is paused and ends it cleanly.

Read more: /blog/pause-an-agent-and-pick-up-where-it-left-off.',
    'new',
    'live',
    '2026-12-16 12:00:00'
  )
ON CONFLICT (id) DO NOTHING;
