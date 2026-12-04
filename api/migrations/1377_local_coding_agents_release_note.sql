-- 1377 · Release note: bring your own coding agent into the chat.
--
-- `new`: the chat composer's "Acting as" picker gains a "Local agents" group listing the coding
-- agents installed on the person's machine (Claude Code, Codex, Kimi, Gemini CLI), detected
-- automatically, plus any Agent Client Protocol agent they register themselves. Blog:
-- /blog/bring-your-own-coding-agent.
--
-- Marketing copy, framed on what a person can now DO (see the header of 1105). Release notes have
-- one body column (no per-locale text), as in 1365/1366. Fixed id so the migration is safe to
-- replay; `emailed_at` left NULL so the product-updates digest announces it exactly once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001377',
    '2026.12.4',
    'Bring your own coding agent into the chat',
    'The coding agent you already trust no longer has to live in its own terminal. In the desktop app, open the Acting as picker in the chat and you will find a new Local agents group next to your BuilderForce agents. It lists the coding agents installed on your machine, such as Claude Code, Codex, Kimi and Gemini CLI, found automatically, and you can add any other agent that speaks the Agent Client Protocol by giving it a command in Settings. Pick one and it takes over the chat: its replies stream into the same conversation, its tool calls show in the trace, and when it wants permission you get the usual approve or skip card (or it just proceeds in Auto mode). Stop cancels it, and each chat remembers its agent session, so the next message carries on where the last one ended. Switching back to a BuilderForce agent is one click. The agent runs on your machine with your own sign-in, and the conversation stays in your BuilderForce chat history.',
    'new',
    'live',
    '2026-12-04 13:00:00'
  )
ON CONFLICT (id) DO NOTHING;
