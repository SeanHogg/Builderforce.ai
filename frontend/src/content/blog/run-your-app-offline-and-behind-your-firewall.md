---
title: Run your app offline, behind your firewall, and from your phone
date: 2026-11-30
description: BuilderForce WebContainers now reloads a preview with no network, serves its packages from your own infrastructure, lints and type-checks components before they run, and launches a local project from one manifest, including on your phone over the same network.
tags: [webcontainers, open-source, runtime, browser, preview, developer-tools, idea-to-real, product]
author: Sean Hogg
---

# Run your app offline, behind your firewall, and from your phone

An in-browser runtime has always had a quiet dependency: the public internet. Every preview pulls its packages from a CDN. Every reload asks again. For a team in a regulated network, or on a train, or demoing from a conference hall, "runs in your browser tab" came with a footnote that said "if esm.sh is reachable".

This release removes the footnote. It also moves more problems in front of the preview instead of behind it, and it lets you start a project from a folder on your own machine with one file of settings.

If you have not met the runtime, start with [BuilderForce WebContainers is open source](/blog/builderforce-webcontainers-open-source). What follows assumes you are building with Builderforce, or embedding the runtime in your own product.

## Reload with the network off

After a preview has loaded once, reloading it makes no network requests. The runtime resolves each dependency range to an exact version (`react@^18` becomes `react@18.3.1`) and keeps every package response that names an exact version in the browser's own cache. A range, `latest` or an unversioned address is never cached, so nothing can go stale. If the cache is unavailable, in a private window for example, it falls back to the network.

Offline demos stop being a rehearsal. Load the project while you have a connection, then close the laptop lid on the train and reopen it.

## Packages from your own infrastructure

For some teams the cache is not enough. The first load is still a request to a public CDN, and in an air-gapped or regulated network that request is the problem.

The runtime now ships a reference package proxy. It fetches from the npm registry (or your own mirror), turns each package into an ES module, and serves it from a server you run. Point the runtime at it and nothing reaches a public CDN.

```bf-figure
{
  "kind": "compare",
  "title": "Where a package comes from",
  "columns": [
    { "title": "Default", "hue": "muted", "items": ["The preview asks a public CDN", "Fast, and zero setup", "Needs outbound access to that CDN", "Not an option behind a strict firewall"] },
    { "title": "Your own proxy", "hue": "run", "items": ["The preview asks your server", "Packages are cached on your disk", "Only your server talks to the registry", "Nothing reaches a public CDN"] }
  ],
  "caption": "Same preview, same packages. The only change is the address the runtime asks. Run the reference server with bfwc-package-proxy, or call it from your own framework."
}
```

It is the same package-cache idea as before, moved inside your perimeter.

## Problems show up before the preview runs

Type-checking already ran in the browser. Two things changed.

**Lint.** Turn it on in the check worker and ESLint runs after the type-check, with your project's own flat config. Its messages arrive in the same list as the type errors, tagged with the rule, so one panel and one agent loop covers both.

**Components.** A `.vue` or `.svelte` file with a TypeScript script is now checked too. Errors are reported at the line and column inside the component, and an import of the component is typed by its real props instead of `any`. (Vue templates are not type-checked yet.)

```bf-figure
{
  "kind": "flow",
  "title": "What reaches you before you press Run",
  "steps": [
    { "label": "Types", "note": "TypeScript over your tsconfig, now including the scripts inside .vue and .svelte files.", "hue": "prove" },
    { "label": "Lint", "note": "ESLint with your flat config, in the same check worker. Off until you turn it on.", "hue": "prove" },
    { "label": "Preview", "note": "Only then does the app run, and a failure that remains is a runtime one.", "hue": "make" }
  ],
  "caption": "One report, one place to read it, and the same report goes back to the agent that wrote the code."
}
```

Two build gaps closed alongside. A project that lists several pages in its Vite config now builds every one of them in a single pass, including inline module scripts, with shared code in shared chunks. And Svelte 5 rune modules (`counter.svelte.ts`, `store.svelte.js`) compile.

## A fuller Node runtime

Some programs used to stop on a limitation, not a bug in the program. Several of those are gone.

- **Node programs can dial WebSockets.** The `ws` client and the global `WebSocket` both work, against servers running in the same runtime.
- **Import cycles behave like Node.** ES module imports are live bindings, so a cycle that reads a value before the other module finished no longer sees `undefined`.
- **`execSync` and `spawnSync` work** when your host page is cross-origin isolated. This is opt-in. The runtime still never requires isolation and never sets those headers for you. On a page that is not isolated, the calls throw a clear error that says what is missing.
- **Install scripts can run.** `npm install --no-ignore-scripts` runs `postinstall`, optionally limited to the packages you name. They stay off unless you ask.
- **A native-only package tells you what to do.** Installing `sharp` or `better-sqlite3` used to leave you with something broken. Now the message names the package and suggests a WebAssembly alternative.

The shell gained `fg` and `bg` job control and `$(( ))` arithmetic, so the scripts in a README run as written.

## Start a local project from one manifest

`bfwc-launch` runs a project from a folder on your machine, driven by `.builderforce/builderforce.json`:

```json
{
  "version": 1,
  "name": "shop",
  "services": { "web": { "runtime": "node", "command": "npm run dev" } },
  "setup": ["npm install"],
  "startPage": "/index.html",
  "ingress": { "proxies": [{ "path": "/api", "target": "http://127.0.0.1:4000" }] },
  "egress": ["https://api.example.com"],
  "cdnPins": ["react@^18.3.0"]
}
```

```bf-figure
{
  "kind": "screen",
  "frame": "What the manifest sets up",
  "ratio": 1.7,
  "regions": [
    { "label": "Setup steps", "note": "Run in order before anything starts; the first failure stops the launch", "x": 3, "y": 8, "w": 30, "h": 36, "hue": "build" },
    { "label": "Your app", "note": "Opens on the start page you chose", "x": 36, "y": 8, "w": 36, "h": 36, "hue": "make" },
    { "label": "/api proxy", "note": "Same-origin, to a service on your machine", "x": 75, "y": 8, "w": 22, "h": 36, "hue": "run" },
    { "label": "Egress checks and CDN pins", "note": "Only the origins you list; the versions you pin", "x": 3, "y": 50, "w": 94, "h": 18, "hue": "prove" },
    { "label": "Static fallback", "note": "No manifest? The folder is served as a site", "x": 3, "y": 74, "w": 94, "h": 18, "hue": "muted", "style": "ghost" }
  ],
  "caption": "Setup, a start page, an API proxy, an egress list and version pins are all one file. With no file at all, the folder still opens as a static site."
}
```

By default the launcher listens on your own machine only, and its control endpoints need a token generated for each launch. Add `--lan` and you can open the app on your phone, on the same network. That is the real test of a layout, and it is now one flag. Switching it on prints a warning, and from then on every request, on every origin, must carry the launch token. Anything else gets a 403.

## What it costs to start

A process in a big project used to cost more the more files the project had. Measured on a Ryzen 7 7735HS, with the warm spare Worker on:

```bf-figure
{
  "kind": "compare",
  "title": "A repeat process spawn, by project size",
  "columns": [
    { "title": "Without the warm spare", "hue": "muted", "items": ["100 files: 3 ms", "1,000 files: 19 ms", "10,000 files: 199 ms"] },
    { "title": "With the warm spare", "hue": "good", "items": ["100 files: 0.39-0.66 ms", "1,000 files: 0.39-0.66 ms", "10,000 files: 0.39-0.66 ms"] }
  ],
  "caption": "Flat in project size. A request from the page to a server in the runtime takes under 1 ms round trip, and a 16-byte WebSocket round trip takes 0.18 ms. Measured by the project's own benchmark scripts; your hardware will differ."
}
```

We have not measured a Next.js first-page time, so we are not quoting one.

## Where it sits in the method

Builderforce follows an arc, **Idea → Make → Run → Measure**, and each act runs through [Read, Prove, Build](/blog/read-prove-build-the-inner-loop).

```bf-figure
{
  "kind": "flow",
  "title": "Where each capability lands",
  "steps": [
    { "label": "Prove", "note": "Lint and component checks move failures ahead of the preview, so a proof fails fast and cheaply.", "hue": "prove" },
    { "label": "Build", "note": "Multi-page builds, rune modules and a fuller Node runtime mean the app you build is the app you meant.", "hue": "build" },
    { "label": "Run", "note": "Offline reloads, your own package proxy and the local launcher put the runtime where your constraints are.", "hue": "run" }
  ],
  "caption": "The runtime is a Make-and-Run capability. These changes widen where it is allowed to run, and what it catches on the way."
}
```

The work lands mostly in **Run**, the stage where an idea meets someone else's constraints: a firewall, a phone, a flaky connection, a security review. A runtime that needs the public internet fails that stage before the product does. The checks belong to **Prove**, because the cheapest proof is the one that fails before anything runs. The build and Node fixes are **Build**, and they remove the "works in Node, not in the tab" surprises that made people distrust the preview.

## What you can do with it today

- **Demo with no connection**, after one load.
- **Run the runtime inside your network** by pointing it at your own package proxy.
- **See lint and component errors** in the same report as your type errors, and in the agent's own loop.
- **Build a multi-page site** and use Svelte 5 rune modules.
- **Open a project on your phone** with `bfwc-launch --lan`.

Earlier posts cover the rest: [a full-stack app in one tab](/blog/your-full-stack-app-now-runs-in-your-browser-tab), [why a blank preview now explains itself](/blog/a-blank-preview-now-tells-you-why), [agents that run their own code](/blog/agents-that-run-their-own-code), [agents that run inside your app](/blog/agents-that-run-inside-your-app) and [the in-browser IDE](/blog/in-browser-ide-and-collaboration).

---

[See the runtime's page](/open-source/builderforce-webcontainers) or [open a canvas](/create) and run something.
