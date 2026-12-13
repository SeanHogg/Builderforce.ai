---
title: Your board works while you sleep — agents that run on a schedule, in the cloud
date: 2026-12-13
description: Until now a board's agents only worked while someone had it open. Set a cadence in the board's Schedule settings and Builderforce wakes the board in the cloud and runs its agents, with no browser or laptop open. You approve what they may do, and they pick up where the last run stopped.
tags: [creation-canvas, agents, scheduling, automation, product]
author: Sean Hogg
---

# Your board works while you sleep — agents that run on a schedule, in the cloud

A board full of agents has a quiet flaw. They are only awake when you are. Close the tab, shut the laptop, go home, and the research agent stops researching, the reviewer stops reviewing, and the card that was supposed to be fresh by Monday morning is exactly as stale as you left it.

That is not a workforce. It is a very capable crew that only works while you stand over it.

## The board now wakes itself

In a board's settings there is a new **Schedule**. The owner picks a cadence, and at that time Builderforce wakes the board in a cloud container and the board's agents, the ones your app's workforce already defines, run on their own. Nobody's browser is open. Nobody's laptop is on.

```bf-figure
{
  "kind": "flow",
  "title": "What happens at the time you chose",
  "steps": [
    { "label": "Schedule", "note": "The owner sets a cadence for the board in its Schedule settings.", "hue": "idea" },
    { "label": "Cloud wakes the board", "note": "The board starts in a cloud container, with its cards and its workforce, exactly as you left it.", "hue": "run" },
    { "label": "Agents run", "note": "Each agent reads its own memory from the last run and carries on from there.", "hue": "run" },
    { "label": "Board updated", "note": "New and changed cards are waiting when you next open the board.", "hue": "make", "tag": "while you were away" }
  ],
  "caption": "The same board, the same agents, the same canvas tools you use yourself. The only thing missing from the run is you."
}
```

Scheduled agents work on the board itself. They add and update cards through the same canvas tools you use, and only on that board. They cannot wander off and edit someone else's.

They also remember. Every agent keeps its own memory between runs, so the Tuesday run knows what Monday found. Nothing starts from a blank page.

## A schedule on a single card

The board is not the only thing that can have a rhythm. An individual card or object can carry its own schedule: "every morning, the research agent refreshes this card".

That is the difference between a board that runs and a board that stays current. A competitor tracker, a weekly metrics summary, a reading list that grows overnight: each card keeps itself up to date and the rest of the board stays still.

## You stay in control

Letting agents act while you are asleep only works if you trust what they are allowed to do. So the owner is in the loop in two places.

**Each card's schedule needs your approval.** A schedule on a card does not start the moment someone adds it. It runs after the board owner approves it in the Schedule settings. And if a collaborator later edits what that card runs, the approval no longer applies: the card waits for you to look again. Nobody can quietly swap a harmless job for a different one and have it run unattended.

```bf-figure
{
  "kind": "compare",
  "title": "Two cards in the Schedule settings",
  "columns": [
    { "title": "Waiting for approval", "hue": "muted", "items": ["Research refresh, every morning", "Edited by a collaborator since you last looked", "Not running yet", "The settings say why, so you know what to look at"] },
    { "title": "Approved", "hue": "run", "items": ["Research refresh, every morning", "You approved exactly this job", "Runs at its time with nobody there", "Edit it and it returns to waiting"] }
  ],
  "caption": "The settings list each card's schedule with its status. If one is not running, the reason is stated: it needs a paid plan, it needs an owner, or it is waiting for approval."
}
```

**The agents' permissions are approved up front.** Before a scheduled run, the owner pre-approves exactly what the agents may do. If an agent later asks for more than that, the run waits for you. It does not widen its own reach and carry on. You come back to a clear question, not to a surprise.

## What you need

Scheduled agents are part of paid plans. On a Free or signed-out account the schedule stays inactive, and the settings say so plainly rather than silently doing nothing.

## Where it sits in the method

Builderforce's method is an arc: Idea, Make, Run, Measure. Before you build anything, you [Read, Prove and then Build](/blog/read-prove-build-the-inner-loop), and the board is where all three happen.

But a thing you made is only worth anything once it **runs**, and a thing that runs only while you watch is a demo. Run is the stage where work keeps going without you, and until now the agents on a board could not do that. A schedule is what turns a board you operate into a board that operates.

It matters for **Measure** too. A metric you have to remember to refresh is a metric that goes stale. When a card refreshes itself every morning, the numbers you decide with are the numbers from this morning, and the answer flows back to the Idea that started the loop instead of waiting for someone to have time.

## What you can do with it today

- **Set a cadence on a board** and let its workforce run overnight, in the cloud, with nobody signed in.
- **Give a single card its own schedule**, so the pieces that should stay fresh do.
- **Approve exactly what runs**, and see at a glance why anything is not running yet.
- **Let agents build on their last run**, because each keeps its own memory.

---

**Related reading:** [Run the app your board just built](/blog/run-your-app-on-the-canvas) · [Agents that review each other](/blog/agents-that-review-each-other) · [The Canvas is the Agent World](/blog/the-canvas-is-the-agent-world)

[Open a board](/create) and set its first schedule.
