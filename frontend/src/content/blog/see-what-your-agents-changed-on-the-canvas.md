---
title: See what your agents changed — in the picture of your codebase, from any browser
date: 2026-12-12
description: The code visualizer now shows what your agents are writing as it lands. Open the Knowledge surface on the canvas and a Changes sheet lists every file an agent touched, which ticket and agent wrote it, and the diff when you expand it. No local checkout, no editor, no git.
tags: [creation-canvas, code-visualizer, agents, code-review, product]
author: Sean Hogg
---

# See what your agents changed — in the picture of your codebase, from any browser

You asked an agent to fix the sign-in bug. It said it was done. Now what did it actually do?

Until now the honest routes were a pull request you had to wait for, or a local checkout you did not have. If your team works entirely in the cloud — a board, a few agents, a browser — there was no screen where the answer to "what changed?" sat next to the thing you were trying to understand: the code itself.

## The Changes sheet

Open the **Knowledge** surface on your canvas. It is the same living picture of your codebase you already use to read a project: modules, the files inside them, how they connect. It now has one more control, a **Changes** chip in the header that counts the files your agents have touched, and a sheet behind it.

```bf-figure
{
  "kind": "screen",
  "frame": "The code picture, with the Changes sheet open",
  "ratio": 1.62,
  "regions": [
    { "label": "The picture of the codebase", "note": "Modules and files as you already know them", "x": 4, "y": 8, "w": 58, "h": 74, "hue": "idea" },
    { "label": "Changes", "note": "Every file an agent touched: status, ticket, agent, how long ago", "x": 65, "y": 8, "w": 31, "h": 74, "hue": "make" },
    { "label": "Header chip", "note": "The count, and whether an agent is running", "x": 4, "y": 88, "w": 30, "h": 8, "hue": "accent" },
    { "label": "Expand a file", "note": "Line counts and the diff, loaded only when you ask", "x": 38, "y": 88, "w": 58, "h": 8, "hue": "accent" }
  ],
  "caption": "Each row reads like a line of a changelog: the file, whether it was added, modified or deleted, 'Ticket #42 · coder', and when. The diff itself is fetched only for the file you open."
}
```

Each row tells you four things without opening anything: **which file**, **what happened to it**, **which ticket and which agent** wrote it, and **how long ago**. Expand a row and you get the line counts and the diff — the changed lines with three lines of context either side, the way a pull request reads.

## Where it comes from

This is the part worth saying plainly, because it is why it works with no checkout.

The agents that write your code in the cloud commit to a branch for the ticket they are working on, and every write is recorded against that ticket. The Changes sheet reads that record, for the whole project, and shows the latest change to each file. When you expand one, the platform reads that file from the ticket branch and from the point the branch forked, and the browser works out the difference.

```bf-figure
{
  "kind": "flow",
  "title": "From an agent's write to the sheet in your browser",
  "steps": [
    { "label": "Write", "note": "An agent commits a change to its ticket's branch and the platform records it against that ticket.", "hue": "make" },
    { "label": "Collect", "note": "One read gathers the latest change to every file across the project's tickets, newest first.", "hue": "make" },
    { "label": "Show", "note": "The sheet lists them. Faster refresh while an agent is running, slower when nothing is.", "hue": "run", "tag": "in your browser" }
  ],
  "caption": "Nothing here needs your machine. It is the cloud's own record of what its agents wrote, shown on the picture of the code they wrote it in."
}
```

A few honest edges. The sheet updates every few seconds while a run is in flight and every twenty or so when nothing is, and it pauses entirely when the tab is in the background, so leaving it open costs nothing. It shows what has landed on the ticket branch, not keystrokes that have not been committed yet. And it is a view: it does not merge anything or change anything for you.

## From a row to the ticket

Every row knows its ticket. Choose one and the ticket opens in a new tab, with its history, its runs and its own Changes tab, so the step from "that file looks wrong" to "tell the agent" is one click, not a search.

## Where it sits in the method

The arc runs from Idea to Make, Run and Measure, and the inner loop of Make is Read, Prove, Build. Reading and proving are free, which is the point: they decide whether building is worth it. Building is the expensive act, and until now the evidence of it arrived late, as a finished pull request.

```bf-figure
{
  "kind": "compare",
  "title": "The distance from a write to a verdict",
  "columns": [
    { "title": "Before", "hue": "muted", "items": ["Ask the agent for a change", "Wait for it to finish", "Open a pull request or a checkout", "Find the files in a diff tool", "Work out which ticket they belong to"] },
    { "title": "On the canvas", "hue": "make", "items": ["Ask the agent for a change", "Watch the files land in the picture", "Expand one to read the diff", "Open its ticket from the row"] }
  ],
  "caption": "The change is read in the same place the code is understood, at the moment it lands, which is when a correction is cheapest."
}
```

That is the Make step becoming visible while it is still happening, which is what makes the next two steps, Run and Measure, worth starting. You read what was built before it runs, instead of after it has already shipped something.

## What you can do with it today

- **Watch an agent's work land** in the picture of your codebase, from any browser, with nothing installed.
- **See who wrote what**: every changed file carries its ticket and agent, so a multi-agent project stays readable.
- **Review the diff in place** and open the ticket from the row when something needs a word with the agent.
- **Leave it open on a second screen** during a long run; it refreshes faster while an agent is working and goes quiet when you switch tabs.

---

**Related reading:** [Point it at a folder and see what it knows](/blog/point-it-at-a-folder-and-see-what-it-knows) · [Run the app your board just built](/blog/run-your-app-on-the-canvas) · [The Creation Canvas is not a chat window](/blog/creation-canvas-beyond-chat)

[Open a canvas](/create) and ask an agent to change something.
