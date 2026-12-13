-- 1412 · Release note: a board's agents now run on a schedule in the cloud, by themselves (2026.12.13).
--
-- `new`: the owner of a canvas board sets a cadence in the board's Schedule settings, and at that time
-- Builderforce wakes the board in a cloud container and runs the board's agents with nobody's browser or
-- laptop open. Individual cards can carry their own schedule; each runs only after the owner approves it,
-- and a card whose job is edited by a collaborator waits for approval again. The owner pre-approves what
-- the scheduled agents may do, and a request for more waits for the owner. Agents keep their memory
-- between runs and can add and update cards on that board only. Requires a paid plan.
-- The body points at the blog post (/blog/your-board-works-while-you-sleep).
--
-- Release notes have one body column (no per-locale text), as in 1365/1366/1378/1403/1409. Fixed id so
-- the migration is safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001412',
    '2026.12.13',
    'Your board''s agents now work on a schedule, while you sleep',
    'A canvas board can now run its agents on its own. Open the board''s Schedule settings, pick a cadence, and at that time Builderforce wakes the board in the cloud and your app''s workforce gets to work. No browser tab, no laptop, nobody signed in.

Individual cards can carry their own schedule too, for example "every morning, the research agent refreshes this card". A card''s schedule starts only after you approve it in the Schedule settings, and if a collaborator changes what a scheduled card runs, it waits for you to approve it again. The settings also tell you why a card is not running yet: it needs a paid plan, it needs an owner, or it is waiting for approval.

You decide what scheduled agents may do. You approve their permissions ahead of time, and if an agent later asks for more, the run waits for you instead of widening its own reach. Agents keep their own memory between runs, so each one picks up where the last left off, and they can add and update cards on that board, and only that board.

Scheduled agents need a paid plan. On a Free or signed-out account the schedule stays inactive and the settings say so.

Read more: /blog/your-board-works-while-you-sleep.',
    'new',
    'live',
    '2026-12-13 12:00:00'
  )
ON CONFLICT (id) DO NOTHING;
