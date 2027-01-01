# BuilderForce for VS Code

A codebase-aware BuilderForce AI coding agent in your editor. One icon opens the Agent World, where
you see your agents, tasks and code, with the chat beside it. It runs on the BuilderForce
gateway, on models on your own machine, or on coding agents you already have installed.

## Where this fits
Part of BuilderForce's **Idea → Make → Run → Measure → Reach** method ([definitions](../../docs/specs/README.md)). This package serves **Make** and **Run**: the editor client where agents edit code with your approval and your team’s work runs. The agents are declared in the [Agent Environment](https://builderforce.ai/features/agent-environment) and their work finishes through [Autonomous Execution](https://builderforce.ai/features/autonomous-execution), so tickets close with verification evidence.

## Features

- **Choose where models run** — **Hybrid** tries this device first and then the cloud, **Local
  only** never uses the gateway, and **Specific model** always runs the one you pick. Run
  **BuilderForce: Choose Inference Mode**.
- **Use the agents you already have** — BuilderForce, Claude Code, Codex, Kimi and Gemini work in
  the same chat. **Auto Flow** picks which one makes the change and which one reviews it; you can
  also choose them yourself. The **Agents** tab of the `/` menu lists each agent once, with who
  leads the chat and who helps.
- **Knowledge graph** — **Review with BuilderForce** turns a folder into a graph of what its code
  does. You can export it as a knowledge pack or upload it.
- **Run the app beside the chat** — `/launch` starts the workspace app in the in-browser runtime.
- **Create and train** — build on the Canvas, and fine-tune or optimize a model in **Model
  Studio**.
- **Checks after every run** — a run's own changes are checked for problems such as type errors,
  import cycles, duplication and unused code, and sent back for up to two fix rounds.
- **Project views** — open the board and Project 360, and publish a site, from the editor.
- **Ship code by chatting** — describe what you want and the agent finds the right code, edits
  it (sandboxed to the open folder), runs your tests/build/lint to verify it works, and can
  commit, push, and open a PR — going from idea to shipped without leaving the editor. By
  default every change and command asks for your approval first.
- **Run your team's work from the editor** — open, update, and dispatch projects, tasks, and
  OKRs directly in chat, and kick off a run on a ticket and follow its status — no dashboard.
  **Needs you** in the World shows what waits on you (approvals, tasks, meetings) with one-click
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
- **Your gateway, your models** — defaults to `https://builderforce.ai/gateway`; override
  `builderforce.baseUrl` for self-hosted, and pick any model from the live pool or let the
  gateway choose.
- **Or run the model on your own machine** — local models are on by default. The built-in
  BuilderForce engine (BFI) needs no other install; models from **Ollama**, **FreeToken**,
  **llama.cpp**, **Unsloth** and **BuilderForce Desktop** also appear in the picker under **On this device**.
  The turn has the same tools, edits and approvals as any other chat, and uses none of your
  plan. See [Running the model on your own machine](#running-the-model-on-your-own-machine).

## Getting started

1. Install the extension and open the folder you want to work in.
2. Click the **BuilderForce** icon in the Activity Bar. The World and the chat open, and the sidebar closes.
3. Click **Sign in** in the chat or the World (a browser opens to approve, or paste an API key from
   https://builderforce.ai).
4. Ask it to build or change something — it will scan the repo, propose edits, and apply
   them on your approval.

## Running the model on your own machine

The built-in engine needs no separate runtime: run **BuilderForce: Download Model**, then pick the
model. To use another runtime, which the extension reaches over its OpenAI-compatible API:

1. **Start a runtime** and leave it serving:
   - **Ollama** — `ollama serve`, with at least one model pulled (`ollama pull qwen3:8b`).
     Listens on `http://127.0.0.1:11434`. Any Ollama model works, including a JetBrains
     Mellum 2.1 GGUF — `ollama pull hf.co/JetBrains/Mellum2.1-12B-A2.5B-Thinking-GGUF:Q4_K_M`
     (~8.1 GB) — which shows up as its own row under **On this device**.
   - **FreeToken** — start the engine for a model in the desktop app. Listens on
     `http://127.0.0.1:1919`.
   - **llama.cpp** or **Unsloth** — start its server and set its URL in settings; these two are
     not looked for until you do.
   - **BuilderForce Desktop** — found automatically when it is running.
2. **Check the settings** — **BuilderForce › Local Models: Enabled** is on by default. Only change
   the Ollama and FreeToken URLs if you moved them off their default address; both the bare
   address and the `/v1` form work.
3. **Pick a model** — run **BuilderForce: Pick Model** and choose a row under **On this
   device**. Each row is labelled with the runtime serving it.
4. **Chat as usual.** To go back to the gateway, pick any other model.

A runtime that isn't running simply contributes no rows — the picker still opens.

### What stays on your machine, and what doesn't

**With an on-device model, the inference is entirely local.** Your prompt, the code context gathered from your repo,
and the model's reply are exchanged only with the runtime on your machine. They are not sent
to the BuilderForce gateway or to any model provider, and the turn costs nothing from your
plan.

**Your transcript follows the inference mode.** In **Hybrid** and **Specific model**, work done on
this device, chats included, syncs to your BuilderForce account when you are connected, even when
a local model wrote the answer. In **Local only**, and whenever you are signed out, account sync
is off.

For a turn that uses no BuilderForce server, choose **Local only** and a model on this device.
**Kimi Code** is listed with local models but is not one: VS Code sends those requests to Kimi with
your own account.

## Settings

The main settings. The rest are in the Settings editor under **BuilderForce**.

| Setting | Default | Description |
| --- | --- | --- |
| `builderforce.baseUrl` | `https://builderforce.ai/gateway` | Gateway base URL; `/llm/v1/...` is appended. |
| `builderforce.inferenceMode` | unset | Where models run: `hybrid`, `local-only` or `specific`. Unset means Hybrid. |
| `builderforce.defaultModel` | `""` | Default model id (empty = gateway chooses). |
| `builderforce.permissionMode` | `ask` | How the agent applies edits (`ask` \| `acceptEdits`). |
| `builderforce.localModels.enabled` | `true` | Offer models on this machine in the model picker. |
| `builderforce.localModels.engine` | `auto` | Which local engine to use. `auto` tries the built-in engine (BFI) first. |
| `builderforce.localModels.expertMemory` | `auto` | Memory for the experts of a mixture-of-experts model: `auto` (the engine decides, and while it reads from disk it gives some memory back within a few seconds when other programs need it), `all` (never read from disk, so the whole model must fit), or a size such as `24GiB` (always read from disk, with at most that much in memory). |
| `builderforce.localModels.llamacppUrl` / `.unslothUrl` | `""` | Your llama.cpp or Unsloth server (empty = not looked for). |
| `builderforce.localModels.ollamaUrl` | `http://127.0.0.1:11434` | Your Ollama runtime. `/v1/models` and `/v1/chat/completions` are appended, so the bare address and the `/v1` form both work. |
| `builderforce.localModels.freetokenUrl` | `http://127.0.0.1:1919` | Your FreeToken engine, same URL rules as above. |
| `builderforce.models.plan` / `.code` | `""` | Model for the planning and coding stages when the run has no model of its own (empty = the gateway picks by stage). |
| `builderforce.models.review` | `""` | Preferred model for the independent review before publishing. Choose a different one from the model that writes the change. |
| `builderforce.pipeline.independentReview` | `auto` | When a different model must review changes before publishing. `auto` skips it when you selected a specific model; `required` always applies; `off` never does. |
| `builderforce.agents.acp` | `[]` | Add, change or hide the local coding agents offered in the chat. |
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

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.

The extension carries the `bfi` engine, partly ported from ggml, llama.cpp and ik_llama.cpp: any copy must also keep the notices in `out/bfi/` and `out/bfi-node/` (`THIRD_PARTY_NOTICES*`, from [packages/bfi-web](../../packages/bfi-web/) and [packages/bfi-node](../../packages/bfi-node/)).
