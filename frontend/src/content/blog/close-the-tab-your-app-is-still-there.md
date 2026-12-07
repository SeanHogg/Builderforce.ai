---
title: Close the tab. Your app is still there.
date: 2026-12-07
description: Apps you run in the BuilderForce browser runtime now keep their state by default. Database rows, Redis data, uploaded files, installed packages and the changes your app made to its own source come back when you reopen the project. One setting turns it off.
tags: [webcontainers, open-source, runtime, browser, persistence, developer-tools, idea-to-real, product]
author: Sean Hogg
---

# Close the tab. Your app is still there.

You run your app in the browser. You sign up a test user, create a few records, upload an image. Then you close the laptop.

When you came back, an in-browser runtime used to hand you a blank slate: an empty database, no uploads, a full `npm install` before anything started. A dev environment that forgets everything when the tab closes is fine for a demo. For real work it gets in the way.

**From this release, an app you run in BuilderForce keeps its state by default.** Reopen the project and the database still has your rows, the bucket still has your files, and the packages are already installed. You don't have to configure anything.

## What comes back

| Your app's | When you reopen the project |
|---|---|
| Postgres database | Every committed row |
| Redis data and queues | Every write |
| Object storage (S3 API) | Every uploaded and deleted object |
| Installed packages | Restored, so there is no reinstall while `package.json` and the lockfile are unchanged |
| Changes it made to its own source files | Restored on top of your workspace |
| Running processes | Started again from your manifest |
| Secrets | Never stored. They are issued again each time |

All of it stays in **your browser**, on this device. Nothing is uploaded to keep it.

## Saved as it changes, not when you leave

Many tools try to save your work when you close the page. That is the one moment a browser won't wait for a save to finish, so the last few seconds of work are the part that gets lost.

The BuilderForce runtime saves while your app runs:

```bf-figure
{
  "kind": "flow",
  "title": "When each kind of state is saved",
  "steps": [
    { "label": "A database commit", "note": "Written to browser storage before your app hears it committed.", "hue": "make" },
    { "label": "A file your app changes", "note": "Saved a tenth of a second later.", "hue": "make" },
    { "label": "You switch tabs or close", "note": "Anything still pending is saved at once, while the browser still allows it.", "hue": "run" },
    { "label": "You come back", "note": "Files first, then data, then your services start on top.", "hue": "measure" }
  ],
  "caption": "Nothing waits for the page to close. By the time you leave, there is little or nothing left to save."
}
```

## It tells you when it can't

Persistence you can't see is persistence you can't trust, so the preview tells you when your state is not being kept:

- **The disk is full, or storage is blocked.** The preview shows an alert and keeps retrying until a save succeeds. You don't lose work silently.
- **The project is open in another tab.** One tab owns the saved state. The other runs normally and says its changes won't be kept. It never overwrites the first tab's work.
- **A private window.** Your app runs as usual, and the preview tells you nothing will survive closing it.

Your browser may clear stored data when the disk runs low, so BuilderForce asks it to keep this project's data.

## Opting out is one line

Some apps should start clean every time: a test harness, a kiosk demo, a throwaway prototype. Add this to the project's `builderforce.json`:

```json
{ "capabilities": { "state": { "durability": "ephemeral" } } }
```

Nothing outlives the tab after that, and anything an earlier run saved for the project's files is removed. To keep the default for the environment but reset one database on every run, set it on that resource alone:

```json
{ "resources": { "db": { "type": "postgres", "persistent": false } } }
```

The same `durability` setting applies in the browser, in the VS Code extension and in the open-source runtime, and means the same thing in each.

## Open source underneath

This is built on [BuilderForce WebContainers](https://github.com/SeanHogg/builderforce-webcontainers), our MIT-licensed in-browser runtime. If you embed the runtime in your own product, the README's *State and persistence* section shows what it keeps for you and what your host page needs to wire up.

Open a project, run it, close the tab, and open it again.
