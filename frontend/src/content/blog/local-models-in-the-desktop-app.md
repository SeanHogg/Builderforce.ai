---
title: Your own AI models, on your own machine
date: 2026-12-23
description: Download BuilderForce Desktop, pick an AI project type, and a model sized for your computer is fetched and runs offline, unmetered. Developers get the same engine, bfi, as an open-source command line.
tags: [llm, local-first, on-device, product]
author: Sean Hogg
---

# Your own AI models, on your own machine

Running an AI model on your own computer has always come with homework. Find a runtime. Install it. Work out whether a model will fit in your memory before you spend twenty minutes downloading it. Then wire it into whatever you actually wanted to build, and hope the two agree on a format.

Most people never get past the first step, so "local AI" stays something other people do.

That gap is closed now. BuilderForce Desktop runs models on bfi, our own engine, and the engine is built into the app's AI project types. You download one app, pick what you want to make, and a model that fits your machine is already running.

## From download to a model that runs offline

```bf-figure
{
  "kind": "flow",
  "title": "What happens after you download BuilderForce Desktop",
  "steps": [
    { "label": "Download BuilderForce Desktop", "note": "One installer for Windows, macOS or Linux. bfi, the engine, comes with it.", "hue": "idea" },
    { "label": "Pick an AI project type", "note": "Build a model from scratch, tune an existing one, or make a knowledge pack.", "hue": "make" },
    { "label": "A model sized for your machine", "note": "BuilderForce Desktop checks what your computer can hold and fetches a model that fits.", "hue": "make" },
    { "label": "It runs offline, unmetered", "note": "Local turns run on your computer and do not count against your plan.", "hue": "run", "tag": "on your machine" }
  ],
  "caption": "No separate runtime to install, and no guessing whether a model will fit before you download it."
}
```

The model families are Qwen3 and Bonsai 1-bit. On a smaller machine, BuilderForce Desktop fetches one of the small Bonsai 1-bit models, at 248 MB, 572 MB or 1.16 GB, whichever your device can hold. You do not choose a quantization or read a memory table. The app does the arithmetic before it downloads anything.

You can chat with an on-device model without an account. Creating a project needs a free account.

## It got faster, and we measured it

A local model is only useful if it answers at reading speed on an ordinary laptop. So this cut went after the CPU path, where most people's models run.

```bf-figure
{
  "kind": "bars",
  "title": "Generation speed before and after this work, tokens per second (higher is better)",
  "max": 20,
  "rows": [
    { "label": "Qwen3-0.6B Q4_K_M, before", "value": 12.6, "note": "12.6", "hue": "muted" },
    { "label": "Qwen3-0.6B Q4_K_M, after", "value": 18.5, "note": "18.5 (1.47×)", "hue": "run" },
    { "label": "Qwen3-0.6B Q8_0, before", "value": 7.2, "note": "7.2", "hue": "muted" },
    { "label": "Qwen3-0.6B Q8_0, after", "value": 12.2, "note": "12.2 (1.71×)", "hue": "run" },
    { "label": "Bonsai-1.7B 1-bit, before", "value": 6.3, "note": "6.3", "hue": "muted" },
    { "label": "Bonsai-1.7B 1-bit, after", "value": 11.1, "note": "11.1 (1.76×)", "hue": "run" }
  ],
  "caption": "Ryzen 7 7735HS, 8 threads, CPU only. Medians of interleaved rounds."
}
```

Reading your prompt got faster too: on Qwen3-0.6B Q4_K_M, prompt processing over 512 tokens went from 53.7 to 86.9 tokens per second, 1.62× faster. That is the wait before the first word appears, and it matters most when you paste in a long document.

There is one more lever for bigger models. With speculative decoding, a small draft model proposes the next few tokens and the larger model checks them. Running Qwen3-4B with a 0.6B draft is 1.41× faster than plain decoding, and the output is identical: the draft changes how fast you get the answer, never what the answer is.

**How we measured.** Every number above comes from our own benchmark notes in the builderforce-inference repository, recorded on 23 December 2026, on a Ryzen 7 7735HS laptop with 8 threads. The machine was busy with other work, so we ran the before and after builds in interleaved rounds and report the median of each, so that background load hits both builds equally. The same rounds also ran llama.cpp and ik_llama.cpp. We are not claiming bfi is faster than either of them: a busy machine is fine for before-and-after on one engine, but not for ranking engines against each other. A clean comparison on a quiet machine is next.

## Two ways to get it

Most people want the desktop app. Developers who already have their own tools may want only the engine. Both are the same bfi, and both come from one download page.

```bf-figure
{
  "kind": "compare",
  "title": "In the desktop app, or on the command line",
  "columns": [
    { "title": "BuilderForce Desktop", "hue": "make", "items": ["One installer, nothing else to set up", "Picks and fetches a model that fits your machine", "AI project types and knowledge packs", "Works offline; local turns are unmetered"] },
    { "title": "The bfi command line", "hue": "build", "items": ["A release binary, or cargo install from source", "bfi fit checks a model fits before you pull it", "bfi serve answers OpenAI, Anthropic and Ollama clients", "Open source under MIT"] }
  ],
  "caption": "The BuilderForce Desktop installers include the command line too, so choosing the app never costs you the CLI."
}
```

On the command line it is three steps: check that a model fits, pull it, serve it.

```sh
bfi fit Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi serve
```

Then point the tools you already use at it. OpenAI- and Anthropic-style clients use `http://127.0.0.1:11434/v1`; Ollama-style clients use `http://127.0.0.1:11434`. That port is the default, and the port bfi is actually listening on is written to `~/.builderforce/bfi.json`.

## Where it sits in the method

Builderforce follows one arc, Idea → Make → Run → Measure → Reach, and one loop for getting from Idea into Make: Read → Prove → Build. Read and Prove cost nothing on purpose, so that deciding to build is a real decision.

A local model moves the cheap part of that loop onto your own machine. When you Read an idea or Prove a direction with an on-device model, it costs nothing on any plan and it works on a train. Then, in Make, the AI project types are where you Build: a model of your own, a tuned model, or a knowledge pack your model answers from. In Run, it keeps running on the same machine, with no connection and no meter.

## What you can do with it today

- **Download BuilderForce Desktop and run a model the same afternoon**, with no separate runtime to install and no memory table to read.
- **Start an AI project type** that builds a model from scratch, tunes an existing one, or turns your own material into a knowledge pack.
- **Work offline.** On-device turns run on your computer and never count against your plan, on Free, Pro or Teams.
- **Train your own model** on Pro and Teams.
- **Use the engine on its own.** Install the bfi command line, check that a model fits, and serve it to the clients and scripts you already have.
- **Read the source.** bfi is MIT-licensed, in the builderforce-inference repository.

```bf-figure
{
  "kind": "launch",
  "title": "Get it",
  "links": [
    { "label": "Download BuilderForce Desktop", "href": "/download", "note": "The installer for your computer, plus the bfi command line for developers", "hue": "make" },
    { "label": "Read about the engine", "href": "/open-source/builderforce-inference", "note": "What bfi is, what it supports and how it is licensed", "hue": "build" }
  ]
}
```

One honest note before you click: the installers are not signed yet, so the first launch shows a warning from your operating system. The download page says which option to choose.

---

**Related reading:** [BuilderForce Desktop now runs models itself](/blog/synapse-runs-models-itself) · [Your private model, on your machine](/blog/your-private-evermind-on-your-machine)

[Download BuilderForce Desktop](/download) and run your first model on your own machine.
