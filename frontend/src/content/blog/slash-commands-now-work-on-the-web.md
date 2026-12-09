---
title: Type / on the web. Start an app from a kit in one line.
date: 2026-12-08
description: The slash commands that used to exist only in the desktop app now work in the web composer, in the Brain panel, in Studio and on the creation canvas. Type /starter-kit react-node and a new app is created and opened on your board, instantly, with no model round-trip.
tags: [creation-canvas, slash-commands, starter-kits, idea-to-real, product]
author: Sean Hogg
---

# Type / on the web. Start an app from a kit in one line.

If you wanted to start from a starter kit, or run a command, you had to switch to the desktop app. On the web, typing `/` in the composer did nothing. The idea was on your canvas, the kit you wanted existed, and the shortest path between them went through a different window.

That gap is closed. The `/` commands now work in the web composer: in the Brain panel, in Studio and on the creation canvas.

## Type `/` and see what you can do

Type `/` and a typeahead opens with the commands available to you. The prompt options also have an **Actions** tab, so you can find a command without remembering its name. `/help` lists everything.

```bf-figure
{
  "kind": "screen",
  "frame": "The creation canvas, with / typed in the prompt",
  "ratio": 1.62,
  "regions": [
    { "label": "Your board", "note": "The idea you are working on, unchanged", "x": 4, "y": 8, "w": 92, "h": 52, "hue": "idea" },
    { "label": "Command typeahead", "note": "/starter-kit, /help and the rest, filtered as you type", "x": 22, "y": 50, "w": 56, "h": 26, "hue": "make" },
    { "label": "Prompt", "note": "/ starter-kit react-node", "x": 22, "y": 82, "w": 56, "h": 12, "hue": "accent" }
  ],
  "caption": "The prompt sits bottom-centre on the canvas. The command list opens just above it, so the board stays in view while you choose."
}
```

## One line from idea to a running start

The first command live on the web is `/starter-kit <kit>`. On an empty board, `/starter-kit react-node` creates a new app from that kit and opens it. It does not ask a model to write anything: it is deterministic, so it is instant and it gives you the same app every time.

```bf-figure
{
  "kind": "flow",
  "title": "From one line to an open app",
  "steps": [
    { "label": "Type", "note": "/starter-kit react-node in the prompt, on an empty board", "hue": "idea" },
    { "label": "Create", "note": "A new app is made from the kit. No model round-trip, so no waiting and no variation.", "hue": "make" },
    { "label": "Open", "note": "The app opens on the board, ready for your first change.", "hue": "make", "tag": "on the board" }
  ],
  "caption": "The command and its result both appear in the chat history, so you can see what happened. Neither is ever sent to the model."
}
```

Because the command never reaches the model, you are not spending a turn, or waiting on one, to do something that has one right answer. Save the model for the parts that need judgment: what the app should do next.

## Not everything is on the web yet

Some commands are not available on the web yet. They still appear in the list, greyed out, with the reason beside them, for example "Available in the desktop app for now". You are never left guessing whether a command exists.

`/launch`, `/manifest`, `/loc` and `/scan` are coming to the web. Until they arrive, they stay in the desktop app.

```bf-figure
{
  "kind": "compare",
  "title": "Desktop and web, same commands",
  "columns": [
    { "title": "Desktop app", "hue": "muted", "items": ["Type / and pick a command", "/starter-kit creates and opens an app", "/help lists everything", "Command and result shown in the chat"] },
    { "title": "On the web", "hue": "make", "items": ["Type / and pick a command", "/starter-kit creates and opens an app", "/help lists everything", "Command and result shown in the chat", "Works in the Brain panel, Studio and the canvas"] }
  ],
  "caption": "Same commands, same behaviour, wherever you chat with the Brain. Commands that are not on the web yet say so, rather than disappearing."
}
```

## Where it sits in the method

This sits at **Make**, the step from Idea to Make. It is the starting move of building. Read and Prove tell you whether an idea deserves to be built; the first minutes of Build are where most momentum is lost, because between an idea on the canvas and a running app there is a stretch of setup: choosing a stack, scaffolding it, finding the place where you can start changing things.

`/starter-kit` removes that stretch. You have an idea on the board, you type one line, and a running app opens on the same board. From there you are not setting up, you are making: ask for the first change, see it, and carry on. That is the setup gap, and on the web it is now one line wide.

## What you can do with it today

- **Start from a kit without leaving the browser.** `/starter-kit react-node` on an empty board gives you a new app, open and ready.
- **Find commands without memorising them.** Type `/`, or use the Actions tab in the prompt options.
- **Get the same behaviour everywhere.** Brain panel, Studio, canvas: the same commands, with the same results.
- **Keep a clear record.** The command and its result stay in the chat history.

---

**Related reading:** [Start an agent team from a starter kit](/blog/start-an-agent-team-from-a-starter-kit) · [Run the app your board just built](/blog/run-your-app-on-the-canvas) · [Read, Prove, Build: the inner loop](/blog/read-prove-build-the-inner-loop)

[Open a canvas](/create) and type `/`.
