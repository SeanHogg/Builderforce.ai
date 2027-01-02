---
title: "Step inside your work: build it, run it and check it in one World"
date: 2026-12-31
description: Arrange your work on the ground of the Agent World, go inside a campaign to see what fails, give an agent a job and check the result against your own list, and model the office where it all happens.
tags: [creation-canvas, agents, 3d, idea-to-real, product]
author: Sean Hogg
---

# Step inside your work: build it, run it and check it in one World

You have a campaign on your canvas. It has a title, a status and a picture. Is it ready to send?

Until now, the card could not tell you. The audience was in one panel, the sender in another and the landing page in a third. An agent could work on it, but whether the work was any good was for you to find out. And the 3D World, where you could watch your agents, was a place to look at work, while you arranged it on a separate board.

Now the World is where you do the work. You put things on its ground, go inside them, hand them to agents and check what comes back.

## Arrange it where you can see it

Press **Add object**, choose what you want, and click the ground where it should stand. Drag it to move it. Drag from its connect handle to another object to link the two. Select several objects, draw on the ground, or look at it all from above. You do all of this in the World, without switching to a separate board.

```bf-figure
{
  "kind": "screen",
  "frame": "The World, with a campaign selected",
  "ratio": 1.62,
  "regions": [
    { "label": "The ground", "note": "Your objects stand where you put them, joined by the connections you drew", "x": 4, "y": 8, "w": 62, "h": 72, "hue": "make" },
    { "label": "Email campaign", "note": "Selected: move, resize, connect, or enter", "x": 22, "y": 42, "w": 28, "h": 24, "hue": "accent" },
    { "label": "Side panel", "note": "Agents, the office designer, or the inside of the object you entered", "x": 69, "y": 8, "w": 27, "h": 72, "hue": "idea" },
    { "label": "Build · Add object · Systems · Map · Connect · Tools", "x": 4, "y": 86, "w": 62, "h": 9, "hue": "make" }
  ],
  "caption": "A drawing of the idea, not a screenshot. The place where you look at the work is the place where you change it."
}
```

## Go inside a campaign

Select the campaign and press **Enter**. Its parts now stand around you as rooms: audience, email, sender, brand, offer, landing page and results. There are three ways to read it.

- **Parts** shows what each room holds. Change a field there, or open the object it belongs to.
- **Flow** shows what passes from one part to the next. Press Play to follow it step by step.
- **Checks** lists the rules the campaign is held to, such as "There is a sender". When one fails, **Fix** takes you to the part that needs the work.

```bf-figure
{
  "kind": "flow",
  "title": "The flow inside an email campaign",
  "steps": [
    { "label": "Audience to email", "note": "How many messages were sent.", "hue": "run", "tag": "counted" },
    { "label": "Email to click", "note": "How many people clicked.", "hue": "run", "tag": "counted" },
    { "label": "Click to landing page", "note": "Nothing links a click to a page visit today, so no number is shown.", "hue": "muted", "tag": "not measured" },
    { "label": "Landing page to lead to revenue", "note": "Also unmeasured, and drawn that way.", "hue": "muted", "tag": "not measured" }
  ],
  "caption": "A step that nobody counts is never shown as zero. You see where your numbers stop."
}
```

Ten kinds of object have parts, flow and checks of their own. Among them are campaigns, workflows, websites, datasets, sales pipelines, courses and test plans. You can enter the others too, and see their fields and connections.

## Give an agent a job, and check that it did it

Open **Agents** and choose who should do the work. The panel takes you through five steps, and the large button shows the next one.

```bf-figure
{
  "kind": "flow",
  "title": "From a sentence to a checked result",
  "steps": [
    { "label": "Describe", "note": "What the agent does here, which objects it may read or edit, when it must ask you first, and when the work is done.", "hue": "idea" },
    { "label": "Save", "note": "The job stays with the session, so you can run it again.", "hue": "make" },
    { "label": "Run", "note": "The agent works inside the session's app. If the app is not running, it starts first.", "hue": "run" },
    { "label": "Watch", "note": "See the object it is working on and the steps it takes. Steer it with a message, or stop it.", "hue": "run" },
    { "label": "Validate", "note": "Each of your \"Done when\" points is marked passed, failed or not checked.", "hue": "measure" }
  ],
  "caption": "A different model from the one that did the work does the checking, and it has to show evidence. Without evidence, the answer is \"not checked\"."
}
```

The limits you set are enforced. An agent that may only read an object cannot change it.

Two things to know first. The session has to be saved to your workspace, and it needs an app for the agents to work in. A run you start yourself needs its window to stay open. To have agents work while you are away, [run the session on a schedule](/blog/your-board-works-while-you-sleep), which needs a paid plan.

## Model the office it happens in

Your World has an office, and you can make it look like yours. Set the height of any piece above its floor. Add levels above and below the ground. Put pieces on layers that you can hide or lock together. Place one piece inside another, then enter it.

If you have a 3D model, bring it in. The designer reads GLB, glTF, OBJ, STL and STEP files of up to 50 MB, and shows you the real size before you place anything. You can also take your office out as a **GLB** file, a standard format that other 3D tools can open. Open that file here later, and it becomes the office again. Before you save it, you see what is left out because it is private.

Then give the desks to people. A piece can belong to a person, an agent, a meeting or a session, and that is where they stand when they have nowhere else to be.

Now you can look back. Choose today, yesterday, this week or a single day, and the World replays what was recorded: agents at work, tasks that moved, edits, meetings and commits. You see only what you already have access to. An agent's individual tool calls are kept for 30 days, and as daily totals after that.

## What changes for you

```bf-figure
{
  "kind": "compare",
  "title": "\"Is the campaign ready?\"",
  "columns": [
    { "title": "Before", "hue": "muted", "items": ["Open the card", "Look for the audience, the sender and the page in different places", "Ask an agent to finish it", "Read everything it did to see if it is right"] },
    { "title": "In the World", "hue": "make", "items": ["Enter the campaign", "Read its checks", "Press Fix, or give the job to an agent", "See which points passed, with the evidence"] }
  ],
  "caption": "The question is the same. The answer is now in one place."
}
```

## Where it sits in the method

Builderforce follows one arc, Idea → Make → Run → Measure → Reach. Inside it is a loop that takes you from Idea into Make: [Read → Prove → Build](/blog/read-prove-build-the-inner-loop). Read and Prove spend nothing, so that deciding to build is a real decision.

Going inside an object is the same habit, applied to work you already have. You read its parts and its flow, and its checks show what is missing before you pay for anything.

The agent's "Done when" list does for a job what Prove does for an idea. You write down what would count as success before the work starts, so the result can fail. **Run** is where the agent works, and **Measure** is where its result meets your list. An unmeasured step in a flow is useful there too: it shows you what to start counting.

## Try it today

- **Enter something you already made.** Start with a campaign or a website, and read its checks.
- **Write one "Done when" point** and give an agent the job.
- **Put your own desk in the office**, and make it yours.
- **Replay yesterday.**

You arrange, edit and export in the same World on the web, in BuilderForce Desktop and in our editor extension. A session saved to your workspace opens in all three, so what you change in one is there in the others. In BuilderForce Desktop and the extension, one icon opens the World and the chat together.

---

**Related reading:** [Design the room you meet in](/blog/design-the-room-you-meet-in) · [Pause an agent, then pick up where it left off](/blog/pause-an-agent-and-pick-up-where-it-left-off) · [Run the app your board just built](/blog/run-your-app-on-the-canvas)

[Open a canvas](/create), put something on the ground, and step inside.
