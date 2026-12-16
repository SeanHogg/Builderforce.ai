---
title: Pause an agent, then pick up exactly where it left off
date: 2026-12-16
description: Until today the only control on a running agent was Stop, which ends the run. Pause now holds a run and the sub-agents it started at their next safe step, and Resume carries on from there. It works in the chat composer, the Canvas and the Agent World, on the web and in VS Code.
tags: [agents, agent-world, canvas, vscode, product]
author: Sean Hogg
---

# Pause an agent, then pick up exactly where it left off

An agent is halfway through a change. It has read the files it needs and planned the edit, and now it is about to run your test suite. You want a minute to look at what it has done so far. Until today there was one button for that, **Stop**, and Stop ends the run. The plan, the context it had built and its place in the work were all gone, and getting them back meant starting again.

The Agent World mockup had always drawn a Pause chip beside Follow on every agent. We had left it out of the product on purpose, because no host could actually hold a run, and we don't show a button that does nothing. That gap is now closed.

## What Pause does

Pause holds a run at its **next safe step boundary**: the gap between one model turn and the next, or between one tool call and the next. It never cuts a tool call or a streaming answer in half. If a command is running when you press Pause, the command finishes, and the run waits before it starts the next one. **Resume** carries on from exactly that point, with nothing replayed and nothing lost.

```bf-figure
{
  "kind": "flow",
  "title": "Where a run can be held",
  "steps": [
    { "label": "Model turn", "note": "The model answers or asks for tools. A Pause pressed now takes effect once the answer has finished.", "hue": "idea" },
    { "label": "Step boundary", "note": "Nothing is in flight, so the run waits here until you press Resume.", "hue": "accent", "tag": "held here" },
    { "label": "Tool call", "note": "One tool runs to completion. The run checks again before the next tool starts.", "hue": "make" },
    { "label": "Step boundary", "note": "The same check, before each tool and before each model turn.", "hue": "accent", "tag": "or here" }
  ],
  "caption": "The run checks for a Pause in one place: the agent loop that every surface uses. The web chat, the Canvas and the VS Code extension all get the same behaviour, because they all run through that loop."
}
```

Two rules make it safe to use:

- **Stop still wins.** A paused run that you stop ends cleanly. It does not wait for a Resume that will never come, and every tool call it had planned gets a "stopped" answer, so the conversation history stays complete.
- **A pause applies to the whole team.** An agent that has delegated work to sub-agents is paused together with them, and Resume releases them together. A sub-agent that starts while its owner is paused starts paused too.

## Where you will find it

```bf-figure
{
  "kind": "compare",
  "title": "One control, on every surface that shows a running agent",
  "columns": [
    { "title": "Chat and Canvas composer", "hue": "make", "items": ["Pause sits beside Stop while a run is going", "It changes to Resume while the run is held", "The same button in VS Code chat"] },
    { "title": "Agent World", "hue": "idea", "items": ["A Pause / Resume chip on each working agent's action bar", "A paused agent stands still, head bowed, with a Paused tag", "Its timeline lane shows when it was paused"] }
  ],
  "caption": "Every surface calls the same pause verb on the run store. In VS Code the panel sends it to the extension host, which is where the run actually executes, just as it does for Stop."
}
```

You won't see Pause on a run it can't hold. A turn answered by an external local agent (an ACP agent such as Claude Code running on your machine) does not run through our loop, so its composer offers Stop only. Workforce agents in the launcher don't get the chip either.

## Where it sits in the method

Pause belongs to the third act, **Build**. [Read and Prove](/blog/read-prove-build-the-inner-loop) cost nothing and decide what is worth building. Build is where the agents spend your budget. Watching agents build is only useful if you can step in without throwing away what they have done. Before this change, the only choices were to let a run finish or end it. Now there is a third: hold it, look at what it has done, and decide.

## What you can do with it today

- **Check the work part-way through.** Pause before the agent runs your tests or pushes, read the diff, then Resume.
- **Pause a whole review team at once.** Pausing the owner holds every reviewer it started, and Resume releases them together.
- **Pause from the 3D world.** Select an agent in the Agent World, press Pause on its action bar, and its lane on the timeline shows how long it was held.

---

**Related reading:** [The Canvas is the Agent World](/blog/the-canvas-is-the-agent-world) · [Run the app your board just built](/blog/run-your-app-on-the-canvas)

[Open a canvas](/create), start an agent, and press Pause while it works.
