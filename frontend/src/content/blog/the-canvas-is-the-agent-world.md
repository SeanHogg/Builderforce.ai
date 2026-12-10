---
title: "The Canvas is the Agent World: what runs today, and where we're going"
date: 2026-12-09
description: A five-agent growth team now starts from /starter-kit and runs from /launch on the web and in VS Code, with the Agent World in the preview and desks in the 3D room. Here is how to try it today, the operating model behind it, and the next steps on our roadmap, which are not shipped yet.
tags: [agents, workforce, canvas, starter-kits, roadmap, product]
author: Sean Hogg
---

# The Canvas is the Agent World: what runs today, and where we're going

Yesterday we showed how to [start an agent team from a starter kit](/blog/start-an-agent-team-from-a-starter-kit). This post is for teams deciding whether BuilderForce fits how they want to work with agents: what you can do today, the model we are building toward, and what comes next. The last part is a roadmap, not shipped features, and we say so wherever it comes up.

## What you can do today

These steps work now, on builderforce.ai (Studio and the Creation Canvas) and in VS Code.

1. **Create the team.** Run `/starter-kit growth-workforce`. It writes a five-agent growth team: executive, research, content, sales and knowledge. The team has a daily budget, supervised autonomy and fixture sources, so you can watch the whole loop without connecting anything. On the web, the reply offers `/launch` as the next step.
2. **Launch it.** Run `/launch`. On the web it starts or restarts the app's run in your browser tab. In VS Code it opens the launcher. If the manifest declares agents, the team is loaded beside the app.
3. **Open the Agent World.** An app made only of agents has no page to preview, so the preview now opens on its Agent World. In an app that also has a page, an **Agents** toggle sits beside it.
4. **Accept, then start.** The Agent World lists what the team asks for: each agent's tools and budget, the autonomy level, the external actions it may take and the sources it reads. Nothing runs and nothing is spent until you press **Accept and activate**. Then start the workforce. Spending is shown as the team works.
5. **Work from the Room.** In the Canvas's 3D room, each agent has a desk. From it you can launch the team, review what that agent asks for, answer its approvals, and steer or cancel it.

Every external action the kit's agents take, such as a post or a CRM lead, is simulated and recorded with its sources. Under supervised autonomy, each one waits for a person first.

We also fixed a few things on the way. The code editor loads again (it had stalled on "Loading…"), the active editor tab is readable in the light theme, and diagnostics now record the `/` commands you ran, with their result or the reason they were refused.

## The operating model, in plain words

Today's pieces work, but some sit side by side rather than joined: the preview, the room and the chat each show the team their own way. This is the model we are building toward:

- **A manifest defines the app and its agents.** `/starter-kit` writes it. The manifest says which agents exist, what each may use, what they may spend and when they run.
- **One manifest runs anywhere.** The same file, with the same behaviour, in a browser tab, in VS Code or in a cloud container. The host provides a page, a model connection and storage. The runtime does the rest.
- **The Canvas is the Agent World.** The board, the chat, the app and the 3D room are views of one world. An agent is one record, drawn as a card on the board, a figure in the room, a participant in the chat and a row in the Agent World.
- **An agent is a "computer person".** It has a personality, rules, actions and memory, and it carries out orders. The personality and memory are the same ones your registered cloud agents already use, not a second system.
- **The Chat directs the team.** Agents post into the canvas chat. The Chat itself (the Brain) is a coordinating agent: `@` an agent to assign or steer it, and the Brain changes the board and the room for you.
- **Play runs the canvas.** One button starts the app's services, the workforce and its schedules, with the grant review inline. `/launch` and the other buttons become names for the same action.

## What's coming next

The work comes in phases, and we are not promising dates. The early phases come first because they remove duplication the later ones would otherwise multiply.

```bf-figure
{
  "kind": "flow",
  "title": "Roadmap: from today's pieces to one Agent World",
  "steps": [
    { "label": "One agent, every host", "note": "Manifest agents get the personality and memory registered agents already have. The workforce moves inside the runtime, so every host runs the same code.", "hue": "make" },
    { "label": "One world, one Play", "note": "Agents become canvas nodes, join the chat, and Play starts app, workforce and schedules together.", "hue": "run" },
    { "label": "Agents build the canvas", "note": "An agent can be granted canvas actions, so it can add the components its task needs.", "hue": "run" },
    { "label": "Scheduled runs in the cloud", "note": "Paid plans schedule a canvas to run in a cloud container, using their plan's compute.", "hue": "measure" }
  ],
  "caption": "Planned, not shipped. Each phase builds on the one before it."
}
```

- **One agent spec and memory.** A manifest agent, a board card and a registered cloud agent become the same person, with one personality and one memory that improves from what it does.
- **The workforce inside the runtime.** Today the browser and VS Code each assemble the team their own way. Next, the team, its scheduler and its tools move into the runtime itself, so every host gets the same behaviour. That includes schedules in VS Code, which it does not run today.
- **Agents on the canvas and in the chat.** The team becomes part of the canvas, and the room, the board and the chat all read it. Agent messages appear in the chat, and `@agent` assigns or steers.
- **Agents that add what they need.** A kit, or your own manifest, can let an agent add the board components its task calls for.
- **Scheduled canvases in the cloud.** Paid plans will be able to schedule a canvas to run in the cloud on a timer, using their plan's compute. Free plans run while the canvas is open, or on "Run now".

## What it does not do yet

- **The team runs in your browser tab or in the VS Code launcher.** Close it and the team stops. Its history is checkpointed, so it resumes when you reopen the project and accept again.
- **Nothing runs manifest agents in the cloud yet,** and nothing runs on a schedule there.
- **Agents do not post to the chat yet,** and they cannot add canvas components.

To try what works today, run `/starter-kit growth-workforce`, then `/launch`, read what the team asks for, and press Accept when you are ready.
