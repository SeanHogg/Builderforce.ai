-- 1378 · Release note: mobile starter kits.
--
-- `new`: the starter-kit picker offers phone apps (Expo or Capacitor) paired with a Node, PHP,
-- .NET or Python API, previewed in a phone frame in the browser.
--
-- Marketing copy, framed on what a person can now DO (see the header of 1105). Release notes have
-- one body column (no per-locale text), as in 1365/1366. Fixed id so the migration is safe to
-- replay; `emailed_at` left NULL so the product-updates digest announces it exactly once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001378',
    '2026.12.4',
    'Start a phone app with its API in one click',
    'You can now start a phone app from a starter kit. Pick Expo (React Native) or Capacitor and pair it with an API in Node, PHP, .NET or Python: one click creates both, wired together. The web version of your app runs in your browser inside a phone frame, so you can try it as you build. When you are ready for a real device, the project README shows how to run it with Expo Go or Capacitor; native Android and iOS builds run on your own machine or in a cloud build service.',
    'new',
    'live',
    '2026-12-04 19:00:00'
  )
ON CONFLICT (id) DO NOTHING;
