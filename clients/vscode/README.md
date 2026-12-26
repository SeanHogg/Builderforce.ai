# BuilderForce for VS Code

A codebase-aware BuilderForce AI coding agent in your editor sidebar.

## Where this fits
Part of BuilderForce's **Idea → Make → Run → Measure → Reach** method ([definitions](../../docs/specs/README.md)). This package serves **Make** and **Run**: the editor client where agents edit code with your approval and your team’s work runs. The agents are declared in the [Agent Environment](https://builderforce.ai/features/agent-environment) and their work finishes through [Autonomous Execution](https://builderforce.ai/features/autonomous-execution), so tickets close with verification evidence.

> **Status:** working agent. Sign in, point it at your repo, and ship — it edits code with
> your approval and runs your team's work without leaving the editor.

## Features

- **Ship code by chatting** — describe what you want and the agent finds the right code, edits
  it (sandboxed to the open folder), runs your tests/build/lint to verify it works, and can
  commit, push, and open a PR — going from idea to shipped without leaving the editor. Every
  change and command asks for your approval first.
- **Run your team's work from the editor** — open, update, and dispatch projects, tasks, and
  OKRs directly in chat, and kick off a run on a ticket and follow its status — no dashboard.
  A **Work Inbox** in the sidebar shows what needs you (pending approvals) with one-click
  starts to **review your pull requests** and their CI, **fix a production error** from the
  error straight to the code, or **open a pull request** for your changes.
- **It knows your codebase** — scans the open folder once (cached) and grounds every answer in
  your project's real structure, so suggestions fit your code. Refresh with **Rescan
  Codebase**.
- **Long chats keep going** — busy conversations that pull in big results (like a full task
  list) used to fill up and stall the assistant part-way through. Now the chat keeps only what
  matters as it works, so it stays responsive and finishes the job instead of dying after a
  few steps.
- **Spends less for the same work** — a small request runs as one quick stage on a cheaper
  model; a big one gets the full plan → code → review pipeline, each stage on its own model.
  Questions such as "where is X defined" are answered from the symbol index with no model call.
  The agent can hand code reading to a model on your machine (`local_research`), starts from
  the files your past runs mapped for that area, and keeps its prompt stable so provider
  caching applies. Set a per-run spend cap, and open **Pipeline route report** to see what
  each route cost over the last 30 days.
- **Attach files and context that the model actually reads** — attached text files, **Add
  context** and `#file` references are put into the message within a size budget. Long prose
  (Markdown, logs, text) is compressed first; code never is. Binaries upload to your account.
- **Show it a screenshot** — paste or attach an image of a bug, error, or design and the agent
  acts on what it sees.
- **See exactly what it did — and why it stopped** — every step (its reasoning, each tool call
  with input/output, file edits, and errors) is visible, so you can trust and verify the work.
  One click copies the whole transcript, now with a plain-English **Diagnostics** summary: if a
  chat ever stalls, the copy tells you the likely reason at a glance — perfect to drop into a
  bug report or hand to support. Another click runs connection diagnostics.
- **Pick up anywhere** — your conversations are the same ones in the BuilderForce web app, so
  you can start in the editor and continue in the browser (or the reverse).
- **Secure sign-in** — one-click browser login (or paste-key); your key lives in the OS
  keychain, never in settings or logs.
- **Your gateway, your models** — defaults to `https://api.builderforce.ai`; override
  `builderforce.baseUrl` for self-hosted, and pick any model from the live pool or let the
  gateway choose.
- **Or run the model on your own machine** — turn on `builderforce.localModels.enabled` and
  everything your **Ollama** install has pulled, plus whatever your **FreeToken** engine is
  serving, appears in the model picker under **On this device**. Pick one and the turn runs on
  your hardware with the same tools, edits, and approvals as any other chat: nothing is spent
  from your plan, and it keeps working with the network down. See
  [Running the model on your own machine](#running-the-model-on-your-own-machine) for what
  does and doesn't stay local.

## Getting started

1. Install the extension and open the folder you want to work in.
2. Click the **BuilderForce** icon in the Activity Bar.
3. Click **Sign In** (a browser opens to approve, or paste an API key from
   https://builderforce.ai).
4. Ask it to build or change something — it will scan the repo, propose edits, and apply
   them on your approval.

## Running the model on your own machine

The extension speaks the OpenAI-compatible API that both runtimes expose, so no adapter or
extra tooling is involved.

1. **Start a runtime** and leave it serving:
   - **Ollama** — `ollama serve`, with at least one model pulled (`ollama pull qwen3:8b`).
     Listens on `http://127.0.0.1:11434`. Any Ollama model works, including a JetBrains
     Mellum 2.1 GGUF — `ollama pull hf.co/JetBrains/Mellum2.1-12B-A2.5B-Thinking-GGUF:Q4_K_M`
     (~8.1 GB) — which shows up as its own row under **On this device**.
   - **FreeToken** — start the engine for a model in the desktop app. Listens on
     `http://127.0.0.1:1919`.
2. **Turn it on** — tick **BuilderForce › Local Models: Enabled** in settings. Only change the
   two URL settings if you moved a runtime off its default address; both the bare address and
   the `/v1` form work.
3. **Pick a model** — run **BuilderForce: Pick Model** and choose a row under **On this
   device**. Each row is labelled with the runtime serving it.
4. **Chat as usual.** To go back to the gateway, pick any other model.

A runtime that isn't running simply contributes no rows — the picker still opens, so you can
run only one of the two.

### What stays on your machine, and what doesn't

**The inference is entirely local.** Your prompt, the code context gathered from your repo,
and the model's reply are exchanged only with the runtime on your machine. They are not sent
to the BuilderForce gateway or to any model provider, and the turn costs nothing from your
plan.

**Your transcript is still a platform record.** The sidebar chat saves its conversation to
your BuilderForce account exactly as it always has — that is what makes it the same
conversation in the web app — so the text of a local chat is stored server-side like any
other. The model that produced the text has no bearing on where the text is kept. The
BuilderForce chat agent's runs and the codebase scan store nothing when you are signed out.

If you need a turn that touches no server at all, use the BuilderForce agent in the VS Code chat view
with a local model picked and no account signed in.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `builderforce.baseUrl` | `https://api.builderforce.ai` | Gateway base URL; `/llm/v1/...` is appended. |
| `builderforce.defaultModel` | `""` | Default model id (empty = gateway chooses). |
| `builderforce.permissionMode` | `ask` | How the agent applies edits (`ask` \| `acceptEdits`). |
| `builderforce.localModels.enabled` | `false` | Offer models served by a runtime on this machine (Ollama, FreeToken) in the model picker. |
| `builderforce.localModels.ollamaUrl` | `http://127.0.0.1:11434` | Your Ollama runtime. `/v1/models` and `/v1/chat/completions` are appended, so the bare address and the `/v1` form both work. |
| `builderforce.localModels.freetokenUrl` | `http://127.0.0.1:1919` | Your FreeToken engine, same URL rules as above. |
| `builderforce.models.plan` / `.code` / `.review` | `""` | Model for each pipeline stage when the run has no model of its own (empty = the gateway picks by stage). The review model applies even to a picked model, so the author never reviews its own change. |
| `builderforce.models.subagent` | `""` | Model every sub-agent runs on, unless your model pick is explicit (empty = the `ROLE_MODELS` entry for its role, else the gateway orders by that role). |
| `builderforce.pipeline.routing` | `auto` | `auto` scores each request and runs a small one as one quick stage; `always` runs the full pipeline. Writing "full pipeline" in a request forces it. |
| `builderforce.pipeline.routeThreshold` | `0.5` | Score at or above which a request gets the full pipeline. Tune it with **Pipeline route report**. |
| `builderforce.pipeline.quickModel` | `""` | Model a quick pass codes on (empty = the coding-stage model, else the gateway's order). |
| `builderforce.maxRunBudgetUsd` | `0` | Stop a run once it has spent this many US dollars (0 = no cap). The model is warned at 80%. |
| `builderforce.images.maxEdge` | `1568` | Longest edge, in pixels, an attached image is resized to before it is sent. |
| `builderforce.images.jpegQuality` | `0.85` | First quality tried when an image has to be re-encoded (JPEG, or WebP when it is transparent). GIFs, and PNG/WebP/JPEG images within the size caps, are sent as they are. |

## Development

```bash
# From the repo root (one pnpm workspace, one lockfile):
pnpm install --filter "{./clients/vscode}..."
pnpm --dir clients/vscode run compile      # or: pnpm --dir clients/vscode run watch
# Press F5 in VS Code to launch the Extension Development Host
```

## Publishing

See [PUBLISHING.md](./PUBLISHING.md) for the dual-registry (VS Code Marketplace + Open VSX)
release process.

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code. Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).

The extension carries the `bfi` engine, partly ported from ggml, llama.cpp and ik_llama.cpp: any copy must also keep the notices in `out/bfi/` and `out/bfi-node/` (`THIRD_PARTY_NOTICES*`, from [packages/bfi-web](../../packages/bfi-web/) and [packages/bfi-node](../../packages/bfi-node/)).
