---
title: Work across all your repositories at once
date: 2026-12-04
description: Open the folder that holds your repositories and the agent uses the rules, hooks and architecture of whichever repo it is working in. The .builderforce folder is now meant to be committed, so it follows a git clone to your whole team.
tags: [agents, developer-tools, architecture, teams, idea-to-real, product]
author: Sean Hogg
---

# Work across all your repositories at once

Real products rarely live in one repository. There is an API here, a web app there, a shared library beside them, and the interesting bugs are the ones that cross the gaps.

An agent did not see it that way. Opened on one repository, it knew nothing of the others: not their rules, not their architecture, not the way they were meant to fit together. Opened on the folder above them, it saw none of them, because that folder is not a repository and has nothing to read. And the notes you had written to fix this, the team's rules and the architecture write-up, lived in a hidden folder on one laptop.

```bf-figure
{
  "kind": "compare",
  "title": "What the agent knows when it starts",
  "columns": [
    { "title": "Before", "hue": "muted", "items": ["Opened on the API repo: knows the API's rules, nothing of the web app", "Opened on the parent folder: knows no repo's rules at all", "Hooks only run for the one repo you opened", "Team rules and architecture notes live on one laptop"] },
    { "title": "Now", "hue": "make", "items": ["Open the folder that holds your repos", "Every repo's rules reach the agent, labelled with the repo's name", "Each repo's hooks run inside that repo", "The notes travel with git clone"] }
  ],
  "caption": "The change is not a smarter agent. It is an agent that finally starts with the whole product in front of it."
}
```

## One folder, every repository

Open the folder that holds your repositories, the way you would for a `code/` folder with an API, a web app and a library in it. The BuilderForce extension finds every repository inside, up to three levels down, and treats each one as itself.

```bf-figure
{
  "kind": "flow",
  "title": "From a folder of repos to one agent",
  "steps": [
    { "label": "Your folder", "note": "Not a repository itself. It just holds several.", "hue": "idea" },
    { "label": "Every repo", "note": "Found up to three levels down, each with its own .builderforce folder.", "hue": "read" },
    { "label": "Their own rules, hooks and architecture", "note": "Standing rules, lifecycle hooks, and the repo's context, architecture notes and project map.", "hue": "make" },
    { "label": "One agent", "note": "Grounded on a combined picture of all of them, with every rule still tied to the repo it came from.", "hue": "run", "tag": "one picture" }
  ],
  "caption": "Nothing is merged into a single blob. Each repository keeps its own say, and the agent sees them side by side."
}
```

## What you can do now

- **Ask for a change that crosses repositories** and have the agent work from all of them in one conversation: add a field in the API, use it in the web app, update the library both depend on.
- **Keep each repo's rules in that repo.** Standing rules reach the agent under a heading with the repo's name, so the API's conventions are not applied to the web app by accident, and nobody has to copy them into a parent folder.
- **Trust hooks to run where they belong.** A repo's lifecycle hooks run inside that repo, and the approval prompt shows which repo each command comes from before you say yes.
- **Refresh everything with one scan.** The workspace scan updates each repo's own context, architecture notes and project map, and the agent grounds on the combined picture.
- **Hand your setup to the team.** The `.builderforce` folder is now meant to be committed. Only machine-local output stays out of git: caches, indexes, logs, traces and session notes. Your rules, hooks, designs and the architecture, context and project map follow a `git clone` to every developer's machine, so a new teammate starts with what the rest of the team already taught the agent.

Open a single repository and nothing changes. This only adds the case that used to have no answer.

## Where it sits in the method

The arc is Idea, Make, Run, Measure, and inside Make the loop is [Read, Prove, Build](/blog/read-prove-build-the-inner-loop). This unlocks **Read**, the first of them. Reading is only worth anything if the agent reads the real system, and a real system is several repositories. An agent that has only read one of them will confidently build the wrong thing in the gap between them.

Once Read covers the whole product, Prove and Build get better too: the plan names the repos it touches, and a change is checked against the rules of the repo it lands in. Because the notes are committed, that reading is shared: the next person to open the folder, on any machine, starts from the same ground.

---

**Related reading:** [See your code as a 3D picture, with the code beside it](/blog/see-your-code-as-a-3d-picture) · [Read, prove, build: the inner loop](/blog/read-prove-build-the-inner-loop)

[Open a canvas](/create) and start from the whole product.
