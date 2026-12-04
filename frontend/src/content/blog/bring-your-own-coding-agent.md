---
title: Bring the coding agent you already trust into the chat
date: 2026-12-04
description: Claude Code, Codex, Kimi and Gemini CLI each live in their own terminal with their own history. In the desktop app they now appear in the chat's Acting as picker, so the agent you trust does the build while BuilderForce keeps the plan, the board and the proof.
tags: [coding-agents, desktop-app, build, product]
author: Sean Hogg
---

# Bring the coding agent you already trust into the chat

Your team already has a coding agent. Probably more than one. Someone swears by Claude Code, someone else lives in Codex, a third person switched to Kimi last month, and the Gemini CLI is installed "just in case".

Each one sits in its own terminal, with its own history, its own idea of what the project is, and no memory of the plan the rest of the team agreed to. Ask "what did we decide about the login flow?" and the answer depends on which window you happen to be looking at.

The agents are good. The trouble is that none of them is *in the same room* as everything else.

## A new group in the picker

In the desktop app, the chat composer has an **Acting as** picker. Until now it listed the agents BuilderForce assigned to your work. It now has a second group beneath them: **Local agents**.

```bf-figure
{
  "kind": "screen",
  "frame": "The Acting as picker",
  "ratio": 1.62,
  "regions": [
    { "label": "BuilderForce agents", "note": "The agents assigned to this project, as before", "x": 4, "y": 8, "w": 44, "h": 34, "hue": "idea" },
    { "label": "Local agents", "note": "Claude Code, Codex, Kimi, Gemini CLI: found on your machine, no setup", "x": 4, "y": 46, "w": 44, "h": 28, "hue": "make" },
    { "label": "Add your own", "note": "Any Agent Client Protocol agent: a command and its arguments", "x": 4, "y": 78, "w": 44, "h": 14, "hue": "accent" },
    { "label": "The chat", "note": "Replies, tool calls and approvals from whichever agent is acting", "x": 52, "y": 8, "w": 44, "h": 84, "hue": "run" }
  ],
  "caption": "Installed agents are detected automatically. If yours is not on the list, register it once with a command and it appears alongside the rest."
}
```

Nothing to install and nothing to connect for the common ones: if Claude Code, Codex, Kimi or the Gemini CLI is on your machine, it is listed. If you use something else, any agent that speaks the Agent Client Protocol can be added with a command and arguments in the settings.

Pick one and the chat's turns go to that agent.

## What a turn looks like

```bf-figure
{
  "kind": "flow",
  "title": "One turn, with a local agent acting",
  "steps": [
    { "label": "Chat", "note": "You write the request where the plan and the board already are.", "hue": "idea" },
    { "label": "Local agent", "note": "Your chosen agent answers on your machine. Its reply streams into the chat and its tool calls show in the trace.", "hue": "make", "tag": "on your machine" },
    { "label": "Approval card", "note": "When it wants to run something or change a file, you get the usual approve or skip card. In Auto mode it proceeds.", "hue": "run" },
    { "label": "Result", "note": "The outcome lands in the same conversation, and the chat remembers the agent's session for the next turn.", "hue": "measure" }
  ],
  "caption": "Stop cancels the agent mid-turn. Switching back to a BuilderForce agent is one click, and the history stays in one place."
}
```

Three details make it feel like one tool rather than a bolted-on terminal:

**It is the same chat.** Replies stream into the conversation you are already in. Tool calls appear in the trace like any other agent's. There is no second window to keep in sync.

**You stay in control.** Permission requests arrive as the approve or skip card you already know. Prefer to let it run? Auto mode approves for you. Either way, Stop cancels the agent.

**It remembers.** Each chat keeps its own agent session across turns, so "now do the same for the signup page" works, because the agent still knows what "the same" was.

The agent runs on your machine with your own sign-in, and the conversation stays in your BuilderForce chat history.

```bf-figure
{
  "kind": "compare",
  "title": "Separate terminals, or one chat",
  "columns": [
    { "title": "Each agent in its own terminal", "hue": "muted", "items": ["One history per tool", "Copy the plan in by hand", "Approvals buried in terminal prompts", "Switching agents means switching windows", "Nothing connects back to the board"] },
    { "title": "One chat, any agent", "hue": "make", "items": ["One conversation, whoever is acting", "The plan and the board are already there", "Approve or skip on a card", "Change agent in the picker", "Work stays tied to the project"] }
  ],
  "caption": "The agents are unchanged. What changes is that they now work inside the place where the plan, the board and the proof already live."
}
```

## Where it sits in the method

BuilderForce's method is a loop: [Read, Prove, Build](/blog/read-prove-build-the-inner-loop) to cross from an idea into making something, then run it and measure it. Reading and proving are cheap on purpose, so that the decision to build is a real decision.

This unlocks the **Make** stage, specifically the **Build** step. Building is where the expensive work happens, and it is also where people have the strongest preference: the agent they trust, tuned to their habits, signed in with their own account. You no longer have to choose between that agent and a shared workspace.

Use the agent you trust for the build. BuilderForce keeps everything around it: the plan that says what to build, the board that tracks it, and the proof that tells you whether it worked.

## What you can do with it today

- **Build with the agent you trust** and keep the plan, the board and the proof in the same place.
- **Switch agents mid-project** without losing the conversation: try the same task with a second agent and compare.
- **Approve changes on a card** instead of answering terminal prompts, or turn on Auto mode when you would rather not.
- **Bring an agent we have never heard of**: if it speaks the Agent Client Protocol, a command and arguments are all it takes.
- **Keep your sign-in yours**: the agent runs on your machine with your own sign-in, and the conversation stays in your BuilderForce chat history.

---

**Related reading:** [Read, Prove, Build: the inner loop](/blog/read-prove-build-the-inner-loop) · [Run the app your board just built](/blog/run-your-app-on-the-canvas)

Open the desktop app, pick **Local agents** in the Acting as picker, and hand it your next task.
