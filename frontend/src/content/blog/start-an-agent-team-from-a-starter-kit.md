---
title: Start an agent team from a starter kit, and work with it in the Room
date: 2026-12-08
description: The growth workforce starter kit gives you five agents with a budget, an autonomy level and fixture sources. Launch it from the chat, from /launch in VS Code or from the Studio preview, review what it asks for, start it, and approve its actions from each agent's desk in the 3D room.
tags: [agents, workforce, starter-kits, webcontainers, collaboration, idea-to-real, product]
author: Sean Hogg
---

# Start an agent team from a starter kit, and work with it in the Room

[Agents already run inside your app](/blog/agents-that-run-inside-your-app), and [they appear in the Room](/blog/your-agents-join-the-room). Until now you had to write the team yourself: the roles, the tools, the budget, who reports to whom. Most people want to see a team working before they design one.

**From this release, a team is a starter kit.** Ask for one, launch it, and five agents start work in your browser tab under rules you can read before anything runs.

## What the kit gives you

`growth-workforce` is a small go-to-market team:

| Agent | Role | What it does |
|---|---|---|
| executive | supervisor | Reads the sources, spots an opportunity and hands it to the team |
| research | researcher | Searches what was read and records findings with an honest confidence |
| content | writer | Drafts a post and publishes it, citing its sources |
| sales | sales | Records a lead and the reason for it. Contacting anyone is a separate step |
| knowledge | librarian | Keeps the team's knowledge records tidy |

It comes with two weekly objectives (qualified leads and published posts), a daily budget of $2.00 for the whole team, per-agent limits on tokens, dollars and steps, and **supervised** autonomy. Its three intelligence sources are fixtures, labelled as such, so you can watch the whole loop without connecting anything. One fixture item even carries an injected instruction that the agents are told to ignore.

There is also an `agents` kit with a coding team: a coordinator, a developer and a tester that work on your app from inside its environment. Both kits compose on their own, with no frontend, or join an app you already have.

## Ask for it in any chat

Say "build me an agent team and run it" wherever you talk to BuilderForce:

| Where you ask | What happens |
|---|---|
| Creation Canvas | The model creates the kit, or adds the team to the app you are building, restarts the app's run and launches the team |
| Studio | The same, in the project's preview |
| The chat in the web app | The model adds the team to your project and tells you to open its preview, where it launches |
| VS Code | The model adds the team to your workspace and, with your approval, runs `/launch` for you |

You can also do it by hand: `/starter-kit growth-workforce` and then `/launch` in VS Code, or Run in the Studio preview. An app made only of agents now runs in the browser preview, and the preview opens on its Agent World.

Whichever way you start, the model tells you the one step that is yours: accepting what the team asks for.

## Nothing runs until you accept

Launching a team does not start it. The Agent World first shows what the team asks for: each agent with its tools and budget, the autonomy level, the external actions it may take and the sources it reads. Nothing runs, and nothing is spent, until a person presses **Accept and activate**. Decline, and nothing was started.

```bf-figure
{
  "kind": "flow",
  "title": "From kit to working team",
  "steps": [
    { "label": "Launch", "note": "The team is loaded beside your app. Nothing runs yet.", "hue": "make" },
    { "label": "Review and accept", "note": "Agents, tools, budgets, autonomy and external actions, before anything is spent.", "hue": "make" },
    { "label": "Start", "note": "The team lead gets the objectives and hands work to the others.", "hue": "run" },
    { "label": "Approve", "note": "Under supervised autonomy, every external action waits for a person.", "hue": "measure" }
  ],
  "caption": "The same steps in the VS Code launcher, the Studio preview and the 3D room."
}
```

Every external action the kit's agents take, a post, a CRM lead, a message, is **simulated**: it is recorded with its sources, and nothing is sent outside. Under supervised autonomy each one also waits for your approval first.

## Work with them from the Room

Open an agent's desk in the Creation Canvas's 3D room and you can do everything there, without switching to the preview:

- **Launch** the team in the app's browser run.
- **Review and accept** what that agent asks for: its tools, the external ones among them, and the team's autonomy.
- **Start the workforce.**
- **Answer that agent's approvals.** Each desk lists only its own agent's pending actions, with the reason it gave.
- **Steer or cancel** the agent, and talk about it with the canvas's chat.

The desk and the Agent World are two views of one team. Approve an action at the desk and it disappears from the Agent World, and the other way round.

## If you close the tab

The team's history and knowledge are checkpointed in your browser. Reopen the project, accept the team again, and it [comes back from its checkpoint](/blog/close-the-tab-your-app-is-still-there) with the same records. Nothing is run twice and no action is recorded twice.

## What it does not do yet

- **It runs in your browser tab.** Close the project and the team stops. A durable cloud host for agents is on the roadmap.
- **On a cloud deployment target, the agents have no model yet.** Run the team locally in the browser for now.
- **The sources are fixtures.** A live connector exists for Hacker News, off by default. Other sources come with the Source SDK.

Start the kit, read what it asks for, and press Accept when you are happy with it.
