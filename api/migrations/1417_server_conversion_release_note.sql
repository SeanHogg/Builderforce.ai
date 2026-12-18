-- 1417 · Release note: publish an app with a hand-written server, and its API runs as hosted handlers (2026-12-18, HOST-G015).
--
-- `new`: at publish, Builderforce reads a hand-written Express or Hono server and turns each route it can convert into
-- a hosted canvas handler. Routes with :params work, and reads and writes go through the site's own collections with
-- the same caps as the site's forms. A fetch converts by rule only onto an action of a connected connector. Every
-- converted route, a static respond-only one included, is shown as its generated handler with the guards found in front
-- of it (a route with none is flagged as public once live) and goes live only once a person approves it. Any other
-- outbound call is left for the agent. Routes it cannot convert safely (middleware, websockets, background timers, database
-- drivers, child processes, native modules and so on) are listed in the Publish panel with the reason and do not block
-- the publish. "Convert with agent" starts an agent run that proposes handlers for the remaining routes, each approved
-- by a person. Converted handlers also export to self-hosted targets. No separate server is needed to host the API.
-- The body points at the blog post (/blog/publish-your-server-as-handlers).
--
-- Release notes have one body column (no per-locale text), as in 1365/1366/1378/1403/1409/1412/1414. Fixed id so the
-- migration is safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001417',
    '2026.12.18',
    'Publish your app with its server, and its API runs as hosted handlers',
    'If your app had its own Express or Hono server, it ran in the preview, but publishing put only the static site online. The pages loaded and the API calls behind them had nowhere to go. Now the server comes with it.

Builderforce reads your server and turns each route it can convert into a hosted handler. The conversion is applied when you click Apply (& publish) in the Publish panel, not automatically. Routes with parameters such as /todos/:id work. Reading and saving data goes through the site''s own separate srv- collections that the conversion creates, with the same limits as your site''s forms. Every converted route waits for your approval: the Publish panel shows you the handler it became, and it goes live once you approve it. The panel also tells you which routes will be public, because no sign-in check was found in front of them.

Some routes can''t run on a hosted site at all, such as ones that use websockets, background timers, child processes, native modules or a database driver. Those are listed in the Publish panel with the reason, they never go to the agent, and they don''t stop the rest of your app from publishing. Routes that a rule can''t convert, such as ones that use middleware, do real computation, follow control flow a rule can''t follow, or call a service other than one of your connected accounts, can be sent to the agent: press "Convert with agent" and it proposes handlers for them. You review each proposal and approve the ones you want, and nothing the agent writes goes live without that approval. "Convert with agent" isn''t available for projects backed by a repository.

Your API runs on the platform, so there is no separate server to rent or keep running, and hosting it costs you nothing. Converted handlers also export with your app when you self-host it.

Read more: /blog/publish-your-server-as-handlers.',
    'new',
    'live',
    '2026-12-18 12:00:00'
  )
ON CONFLICT (id) DO NOTHING;
