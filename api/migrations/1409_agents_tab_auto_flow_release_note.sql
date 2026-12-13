-- 1409 · Release note: the Agents tab with Auto Flow, and diagrams and charts in chat (VS Code 2026.11.263).
--
-- `new`: the VS Code composer's Mode, Model and installed agents become one Agents tab. Auto Flow lets
-- the coordinator choose which active agent builds and which reviews (never the same model), and
-- Manual pins them. The tab follows the account state: Paid pins Builderforce models, Free runs on the
-- Builderforce Free pool, signed out works with your own provider login, an on-device model or an
-- installed agent. Replies render Mermaid diagrams and 2D/3D charts. Up/Down recalls sent prompts.
-- The body points at the blog post (/blog/agents-that-review-each-other).
--
-- Release notes have one body column (no per-locale text), as in 1365/1366/1378/1403. Fixed id so the
-- migration is safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001409',
    '2026.11.263',
    'Your agents now review each other, and answers can draw diagrams',
    'In VS Code, the new Agents tab brings mode, model and your installed agents together. Leave it on Auto Flow and the coordinator decides which of your agents builds and which one reviews, so no change is checked by the model that wrote it. Switch to Manual to choose them yourself.

What you can pick follows your account: paid accounts can pin Builderforce models, free accounts run on the Builderforce Free pool, and signed out you can still work with your own provider login, a model on your machine, or an agent you have installed.

Auto Flow works on the web canvas and in Studio too, with the same tab: there it hands work to your app''s workforce agents, and a second run on a different model reviews.

Answers can now include diagrams and 2D or 3D charts, drawn right in the chat. And in an empty prompt box, Up and Down bring back what you sent before.

Read more: /blog/agents-that-review-each-other.',
    'new',
    'live',
    '2026-12-12 23:00:00'
  )
ON CONFLICT (id) DO NOTHING;
