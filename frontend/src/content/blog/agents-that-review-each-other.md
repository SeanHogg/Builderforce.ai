---
title: Agents that review each other: the builder is not the reviewer
date: 2026-12-12
description: In the VS Code extension, one Agents tab puts your mode, your coordinator and the agents installed on your machine in one place. Auto Flow picks a builder and a different reviewer, and a change an agent pushes is reviewed before its task is closed.
tags: [vscode, agents, code-review, multi-agent, product]
author: Sean Hogg
---

# Agents that review each other: the builder is not the reviewer

You ask an agent to make a change. It writes the code, says the change looks good, and closes the task. Who checked?

If the answer is "the same model that wrote it", you have not had a review. You have had a second read by the author, with the same blind spots as the first. The usual fix is to copy the diff into another tool and ask for a second opinion. That works, and it is a chore you stop doing on the days you are busy, which are the days it matters.

There is a smaller gap next to it. When an agent explains something, you often get a wall of text. A request flow or a set of numbers is easier to read as a picture than as six paragraphs.

## One tab for your agents

In the VS Code chat, open the options and choose the **Agents** tab. Three things sit there together.

```bf-figure
{
  "kind": "screen",
  "frame": "The Agents tab in the VS Code chat options",
  "ratio": 1.62,
  "regions": [
    { "label": "Mode", "note": "Chat or Work", "x": 4, "y": 4, "w": 92, "h": 14, "hue": "idea" },
    { "label": "Auto Flow", "note": "On by default. Picks a builder and a different reviewer for each task", "x": 4, "y": 21, "w": 92, "h": 16, "hue": "make" },
    { "label": "One row per agent", "note": "BuilderForce, Claude Code, Codex, Kimi and the rest: who leads the chat and who helps", "x": 4, "y": 40, "w": 92, "h": 18, "hue": "accent" },
    { "label": "Model", "note": "Opens under BuilderForce, the agent whose model you choose", "x": 4, "y": 61, "w": 92, "h": 14, "hue": "idea" },
    { "label": "Executes", "note": "The builder, picked in Manual", "x": 4, "y": 78, "w": 44, "h": 18, "hue": "make" },
    { "label": "Reviews", "note": "The reviewer, picked in Manual", "x": 52, "y": 78, "w": 44, "h": 18, "hue": "prove" }
  ],
  "caption": "The mode, every installed agent and BuilderForce's model are on one tab, so you no longer hunt for them across settings."
}
```

- **Mode** is Chat or Work.
- **The agent list** has one row for BuilderForce and one for each agent installed on your machine (Claude Code, Codex, Kimi, Gemini CLI and the BuilderForce runtime). **Leads** is who answers the chat. **Helps** is who BuilderForce may hand work to.
- **The model** opens under BuilderForce. The other agents run on their own subscription.

## Auto Flow picks the reviewer

**Auto Flow** is the default. The coordinator decides which active agent builds and which one reviews. The rule is simple: the reviewer is never the model that wrote the change.

```bf-figure
{
  "kind": "flow",
  "title": "What happens to a request in Auto Flow",
  "steps": [
    { "label": "Request", "note": "You describe the change in the chat.", "hue": "idea" },
    { "label": "Builder", "note": "The coordinator picks an active agent to write it.", "hue": "make" },
    { "label": "Reviewer", "note": "A different model reads the change. It is never the one that wrote it.", "hue": "prove" },
    { "label": "Done", "note": "The task closes after the review, not before.", "hue": "make", "tag": "reviewed" }
  ],
  "caption": "The review sits between the change and the end of the task. A change an agent pushes is reviewed before its task is closed."
}
```

If you want control, switch to **Manual**. Then you pin the builder and the reviewer yourself. Use it when you already know which agent you trust for a part of the code.

```bf-figure
{
  "kind": "compare",
  "title": "One agent, or two that check each other",
  "columns": [
    { "title": "One agent", "hue": "muted", "items": ["Writes the change", "Reads its own change", "Says it looks good", "Closes the task", "You copy the diff elsewhere for a second opinion"] },
    { "title": "Auto Flow", "hue": "make", "items": ["The coordinator picks a builder", "A different model reviews the change", "The review comes before the task closes", "You pin both roles yourself if you choose Manual"] }
  ],
  "caption": "The second opinion is part of the flow, so it happens on busy days too."
}
```

## It works on your account, and without one

The Agents tab adapts to where you are signed in.

- **Paid:** you can pin Builderforce models.
- **Free:** you run on the Builderforce Free pool, and each task is routed for you.
- **Signed out:** it still works. Use your own provider login, a model on your own machine, or an agent you already installed.

Auto Flow works on the web canvas and in Studio too, with the same tab. There, the agents it can hand work to are your app's workforce agents, and the reviewer is a second run on a different model. The agents installed on your machine stay in VS Code.

## Answers you can read at a glance

Answers can now include **Mermaid diagrams** and **2D and 3D charts**, drawn in the chat. Each one has a **Copy** button, so you can paste it into a document or an issue.

One small thing for daily use: press **Up** or **Down** in an empty prompt box to recall earlier messages, the way a terminal does.

## Where it sits in the method

The arc runs from Idea to Make, Run and Measure. Inside it, the inner loop is Read, Prove, Build. Read the [inner loop](/blog/read-prove-build-the-inner-loop) first if you have not.

This release mainly strengthens two steps.

- **Make, the Build step.** Building is where agents spend effort. An independent reviewer in the flow means a change is checked by a model with no stake in having written it.
- **Prove.** An independent review is evidence. It is not one of the eight proof forms, such as a clickable prototype or a pilot, which test an idea with people. It is evidence that the thing you built does what the request said, gathered before the task closes.

The diagrams and charts help the other end. A Mermaid diagram of a flow, or a chart of a set of numbers, makes Read and Idea faster, because you see the shape before you read the details.

## What you can do with it today

- **Open one Agents tab** and see your mode, every installed agent and BuilderForce's model together.
- **Leave Auto Flow on** and get a reviewer that is never the model that wrote the change.
- **Switch to Manual** and pin the builder and the reviewer yourself.
- **Use it on any account:** pin Builderforce models on Paid, use the Free pool, or sign out and bring your own login, local model or installed agent.
- **Ask for a diagram or a chart** and copy it from the chat.
- **Press Up** in an empty prompt box to bring back what you asked before.

---

**Related reading:** [Bring your own coding agent](/blog/bring-your-own-coding-agent) · [See what your agents changed](/blog/see-what-your-agents-changed-on-the-canvas) · [Read, prove, build: the inner loop](/blog/read-prove-build-the-inner-loop)

Update the VS Code extension to 2026.11.263 or later, open the chat options and try the Agents tab.
