---
title: Publish your app with its server — the API runs as hosted handlers
date: 2026-12-18
description: An app with a hand-written Express or Hono server used to publish as a static site with nothing behind its API calls. Now Builderforce reads the server, turns the routes it can convert into hosted handlers when you apply them in the Publish panel, holds each converted route for your approval and tells you which ones will be public, lists the rest with the reason, and an agent can propose handlers for what is left.
tags: [creation-canvas, app-development, api, deployment, idea-to-real, product]
author: Sean Hogg
---

# Publish your app with its server — the API runs as hosted handlers

Your app has a server. Somewhere in the project there is a `server.js` that starts Express, or a small Hono app, with `GET /api/todos`, `POST /api/todos` and a `/api/todos/:id` for the one you are editing. In the preview it all worked: the page called the API, and the API answered.

Then you pressed Publish, and until now the only thing that went online was the static site. The pages loaded. The calls they made to `/api` had nothing behind them. The list came back empty, the form posted to nowhere, and nothing on the screen said why. The usual way out was to rent a server, keep it running and point the site at it, or to rewrite the backend by hand.

You no longer have to do either. Builderforce now reads your server, and when you apply the conversion in the Publish panel it brings the API online with the site.

## What happens when you apply the conversion

```bf-figure
{
  "kind": "flow",
  "title": "From a hand-written server to a hosted API",
  "steps": [
    { "label": "Read", "note": "Builderforce finds the Express or Hono server in your project and lists the routes it declares, with mounted routers and base paths folded in.", "hue": "read" },
    { "label": "Convert", "note": "Each route it can convert safely becomes a hosted handler. Paths with parameters such as /todos/:id work.", "hue": "make" },
    { "label": "Approve", "note": "Each converted route is shown to you as the handler it became, with the sign-in checks found in front of it. It goes live once you approve it.", "hue": "prove", "tag": "you decide" },
    { "label": "Live", "note": "Your published site answers its own API calls, with no server of yours behind it.", "hue": "run", "tag": "on the platform" }
  ],
  "caption": "Conversion runs when you apply it in the Publish panel, on the code you actually have. Nothing about your project has to change first."
}
```

**Your data gets collections of its own.** When a route reads or saves records, its handler uses the site's own separate `srv-` collections, which the conversion creates for it. They are not the collections your site's forms write to, but they have the same limits as forms: the same size caps on what is saved, and the same daily write allowance per collection. A handler cannot spend a collection's budget any faster than a form can, and it can only reach the collections of its own site.

**You approve every converted route before it runs.** No converted route goes live on trust, not even a static one that just responds. The Publish panel shows the handler that was generated for each route and the sign-in checks found in front of it. A route with none is flagged, because once it is live it is public. Handlers an agent writes wait for your approval too. You apply the conversion yourself by clicking Apply (and publish) in the Publish panel; nothing converts on its own.

## The routes that did not convert are listed, with the reason

Some server code cannot be turned into a hosted handler by a rule, and some cannot run on a hosted site at all. Builderforce does not guess about either. Each of those routes is listed in the Publish panel with the reason, and none of them stops the rest of your app from publishing.

```bf-figure
{
  "kind": "screen",
  "frame": "Publish panel — server",
  "ratio": 1.5,
  "regions": [
    { "label": "Converted by rule", "note": "GET /api/todos and POST /api/todos, each as its handler, and a static GET /api/health as well", "x": 4, "y": 8, "w": 58, "h": 36, "hue": "make" },
    { "label": "Waiting for your approval", "note": "Every converted route, like GET and POST /api/todos, with the generated handler beside it and a warning on each route that will be public", "x": 66, "y": 8, "w": 30, "h": 36, "hue": "prove" },
    { "label": "Not converted, with the reason", "note": "Websocket, background timer, database driver: these never go to the agent", "x": 4, "y": 50, "w": 58, "h": 34, "hue": "muted" },
    { "label": "Convert with agent", "note": "Proposes handlers for what a rule could not convert, such as GET /api/todos/:id, middleware or computation", "x": 66, "y": 50, "w": 30, "h": 34, "hue": "idea" },
    { "label": "Publish", "x": 4, "y": 88, "w": 92, "h": 8, "hue": "accent" }
  ],
  "caption": "Everything about your server sits in one place, beside the Publish button. A route that did not convert is a line with a reason, not a failed publish."
}
```

The reasons are plain. A route that runs **middleware** first, such as an auth check or request validation, is not converted by a rule, because converting only the final function would publish a protected route as a public one. A call to another service is converted by a rule only when it goes to an action of a connector your workspace has connected: it becomes a call through that connected account, and like every converted route it waits for your approval. A call to any other address or to a URL built while the route runs, real computation, or control flow a rule cannot follow is not converted by a rule; that route is left for the agent. Some code can never run on a hosted site whatever is done to it: **websockets**, **background timers**, **child processes**, **native modules** and **database drivers**. Those routes are never sent to the agent. They stay listed, so you always know what your published API does not do.

## Convert with agent

For the routes a rule could not convert, press **Convert with agent**. An agent run reads those routes and proposes a handler for each one. You review every proposal and approve the ones you want. Nothing the agent writes goes live without that approval, and anything you decline stays listed with its reason, exactly as before. Routes that can never run on a hosted site are not sent to the agent, and **Convert with agent** is not available for projects backed by a repository.

```bf-figure
{
  "kind": "compare",
  "title": "Publishing an app that has a server",
  "columns": [
    { "title": "Until now", "hue": "muted", "items": ["The preview runs your server", "Publish puts the static site online", "Every API call on the live site fails", "You rent a server or rewrite the backend", "Nothing tells you which part is missing"] },
    { "title": "Now", "hue": "run", "items": ["The Publish panel reads your Express or Hono server", "Routes it can convert become hosted handlers when you apply them", "Data lives in the site's own srv- collections, with the same limits as its forms", "You approve each converted route, and see which ones will be public", "The rest are listed with the reason, and an agent can propose them"] }
  ],
  "caption": "The difference a visitor sees is that the published app does what the preview did."
}
```

## What it costs you

Nothing extra. There is no separate server to rent, no container to keep awake and no per-app deployment to pay for. Your API runs as handlers on the platform that already hosts your site, so the app you built in the preview and the app on your address are one app, at the same price as a static site.

And it is not a one-way door. Converted handlers export with your app to self-hosted targets, so if you take the project to your own infrastructure, the API you approved goes with it.

## Where it sits in the method

Builderforce sells one arc: **Idea → Make → Run → Measure → Reach**. The loop that crosses from Idea into Make is [Read, Prove, Build](/blog/read-prove-build-the-inner-loop): read the idea, choose the cheapest proof that could kill it, and only then build. This change is about the next step. It unlocks **Run** for every app that has its own server.

```bf-figure
{
  "kind": "flow",
  "title": "The stage this unlocks",
  "steps": [
    { "label": "Idea", "note": "Read the idea and choose the proof", "hue": "idea" },
    { "label": "Make", "note": "Build the app, server included, and watch it work in the preview", "hue": "make" },
    { "label": "Run", "note": "Publish it, and the API runs with it", "hue": "run", "tag": "unlocked" },
    { "label": "Measure", "note": "Grade the proof against the number that would stop it", "hue": "measure" }
  ],
  "caption": "Before this, an app with a server stopped at Make the moment it left the preview."
}
```

Why Run matters here is in the proof catalog. Of the eight ways to prove an idea, six publish something at an address people can open: a smoke test, a Wizard of Oz, a proof of concept, a pilot, a phone line and a live system. Most of those are an app with a backend. A sign-up that saves nothing, or a pilot whose list is empty, does not prove anything, and a proof that never reaches real people never reaches [Measure](/blog/grade-the-proof-and-close-the-loop), where its kill condition is graded. Bringing the server online is what lets those six proofs actually run.

## What you can do today

- **Publish an Express or Hono app as it is** and have its API answer on your published site.
- **Use route parameters** such as `/api/todos/:id`; a find-by-id lookup like that one goes to the agent.
- **Save and read data** through the site's own `srv-` collections, with the limits you already know from its forms.
- **Approve each converted route** after seeing the handler it became and whether a sign-in check guards it.
- **See what did not convert and why**, without that blocking the publish.
- **Let an agent propose the rest**, and keep the final say on every proposal.
- **Take it with you**: converted handlers export to self-hosted targets.

---

**Related reading:** [Run the app your board just built](/blog/run-your-app-on-the-canvas) · [The App on your canvas is now a real project](/blog/your-canvas-app-is-a-real-project) · [Read, Prove, Build](/blog/read-prove-build-the-inner-loop)

[Open a canvas](/create), build something with a server in it, and publish it.
