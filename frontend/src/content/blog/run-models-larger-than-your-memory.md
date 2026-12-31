---
title: Run AI models larger than your computer's memory
date: 2026-12-31
description: BuilderForce now runs a 73 GB model on a PC with 62.8 GiB of memory, privately and offline. It is slow, about one token per second, so it suits a review, a plan or an overnight draft, not a live chat. Use it in the VS Code extension, in BuilderForce Desktop or with the bfi command line.
tags: [llm, local-first, on-device, product]
author: Sean Hogg
---

# Run AI models larger than your computer's memory

Until now, BuilderForce refused to run a model that did not fit in your computer's memory. You had to pick a smaller one, or a model in the cloud.

That is a poor choice when the work is a contract, unreleased code or a plan you have not told anyone about. Those are the jobs where you want a larger model, and also the ones you least want to upload.

Now BuilderForce runs models larger than your memory on your own computer: in the BuilderForce extension for VS Code, in BuilderForce Desktop (the desktop app) and with the `bfi` command line.

**It is slow, so use it for work that can wait.** GLM 4.5 Air, a 73 GB download, writes about one token per second on our test PC, and a token is a short word or part of one. A 1,000-token answer takes roughly 14 to 19 minutes. That is fine for a review, a plan or a draft you collect in the morning. It is too slow for a live chat.

## How a 73 GB model runs in less memory

This works for one kind of model, called mixture-of-experts. Such a model is divided into many "experts", and it uses only a few of them for each token it writes. The rest do not need to be in memory at that moment.

```bf-figure
{
  "kind": "flow",
  "title": "What happens for each token",
  "steps": [
    { "label": "The model stays in its file", "note": "bfi, our own engine, leaves the experts on your drive when they do not all fit in memory.", "hue": "make" },
    { "label": "A token needs a few experts", "note": "bfi reads those from the file, unless they are in memory already.", "hue": "run" },
    { "label": "The most used stay in memory", "note": "The next token that needs them does not wait for the drive.", "hue": "run" },
    { "label": "You get the same answer", "note": "How much is in memory changes the speed, not the text.", "hue": "good" }
  ],
  "caption": "The drive does part of the work that memory would do. That is why a larger model runs, and why it runs more slowly."
}
```

## What we measured

We have run two of these models at full size, on a PC with a Ryzen 7 7735HS, 62.8 GiB of memory and an NVMe drive.

```bf-figure
{
  "kind": "bars",
  "title": "Tokens per second on our test PC (higher is better)",
  "max": 6,
  "rows": [
    { "label": "GLM 4.5 Air, 73 GB, larger than memory", "value": 0.9, "note": "0.9 to 1.2", "hue": "accent" },
    { "label": "Qwen3 30B-A3B, 18.6 GB, all in memory", "value": 5.6, "note": "5.6 to 5.9", "hue": "run" },
    { "label": "Qwen3 30B-A3B, experts limited to 8 GiB, first answer", "value": 3.4, "note": "3.4 to 3.7", "hue": "make" },
    { "label": "Qwen3 30B-A3B, experts limited to 8 GiB, second answer", "value": 3.1, "note": "3.1 to 3.3", "hue": "make" }
  ],
  "caption": "Both models are Q4_K_M files and ran on the CPU. Each bar is drawn at the lower end of its range."
}
```

With GLM 4.5 Air, the first token of a short prompt came 25 to 28 seconds after loading. A long prompt takes much longer: one of about 1,100 tokens, roughly two pages of text, took three minutes before the first token.

The chart shows the `bfi` command line. In the engine that the VS Code extension uses, GLM 4.5 Air wrote 0.9 to 1.1 tokens per second, and Qwen3 30B-A3B 4.4 to 5.4 with everything in memory.

The Qwen3 rows show a second use. With its experts limited to 8 GiB, that 18.6 GB model took 9.3 GB of memory in total. So even if a model does fit, you can give it less and keep the rest for your other programs.

## Your other programs come first

You do not have to work out a memory size. The engine takes what is free, less 2 GiB. While the model is loaded, it gives memory back within a few seconds when other programs need it, and takes it again later. We tested this by starting a program that took 6 GB in the middle of an answer. The model kept its speed.

To choose a size yourself, use the setting `builderforce.localModels.expertMemory` in the extension, or the environment variable `BFI_EXPERT_MEMORY` with the command line, `bfi serve` included. A value looks like `24GiB`. On a Mac, the system reports more free memory than there really is, so set a size there if your Mac starts to swap.

## What to give it, and what not to

```bf-figure
{
  "kind": "compare",
  "title": "GLM 4.5 Air at about one token per second",
  "columns": [
    { "title": "Work that can wait", "hue": "good", "items": ["A review of a document you cannot upload", "A second opinion on a plan", "A first draft, started in the evening", "Work on a train or a closed network"] },
    { "title": "Use a smaller or a cloud model", "hue": "muted", "items": ["A live chat", "Quick edits while you watch", "An agent that takes many steps", "Anything you need in the next minute"] }
  ],
  "caption": "Start it, do something else, and come back to the answer."
}
```

**Private and offline.** Once the model is downloaded, it needs no connection. Your prompt and the answer are processed on your machine and go to no model provider. If you are signed in to the extension, finished chats can sync to your BuilderForce account. Choose the **Local only** mode to keep the transcript on your machine too.

**Not counted against your plan.** Turns on your device run on your computer, so they do not use your plan's allowance, on any plan.

## Where it sits in the method

Builderforce follows one arc, Idea → Make → Run → Measure → Reach. Inside it is a loop for getting from Idea into Make: Read → Prove → Build. Read and Prove spend nothing, so that deciding to build is a real decision.

This unlocks **Prove**. In that step you rank the ways to test an idea, cheapest first, and write down the number that would make you stop. It deserves a careful second opinion, and it happens when the idea is still private. Until now, BuilderForce could give you that opinion only from a model that fit in your memory, or from the cloud.

Now it can also run a larger model on your own machine. Prove can also bear the wait: twenty minutes is little next to weeks spent building the wrong thing. Then you Build with faster models, and in Measure you check the result against the number you wrote down.

## Try it

You need a mixture-of-experts model, a fast drive and enough free disk space for the download. Start with Qwen3 30B-A3B: at 18.6 GB it is the easier of the two.

```sh
bfi fit Qwen/Qwen3-30B-A3B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-30B-A3B-GGUF:Q4_K_M
bfi serve
```

`bfi fit` says whether the model can run on your machine before you download it. While `bfi serve` is running, the extension and BuilderForce Desktop find it and list its models under **On this device**. For GLM 4.5 Air, use `unsloth/GLM-4.5-Air-GGUF:Q4_K_M` in the first two commands. You need bfi 2026.12.33 or later.

It has two limits. It runs on the CPU, not the graphics card. And it does not run in the browser, where a page gets at most 4 GiB of memory.

```bf-figure
{
  "kind": "launch",
  "title": "Get it",
  "links": [
    { "label": "Download BuilderForce Desktop or bfi", "href": "/download", "note": "The desktop app for your computer, and the command line for developers", "hue": "make" },
    { "label": "Read about the engine", "href": "/open-source/builderforce-inference", "note": "What bfi is, what it supports and how it is licensed", "hue": "build" }
  ]
}
```

---

**Related reading:** [Your own AI models, on your own machine](/blog/local-models-in-the-desktop-app) · [Read, Prove, Build: why reading an idea should cost nothing](/blog/read-prove-build-the-inner-loop)

[Download it](/download), give it a question that can wait, and read the answer in the morning.
