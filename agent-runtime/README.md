# @seanhogg/builderforce-agents

The BuilderForce agent virtualization runtime: a distributed AI coding agent runtime with secure orchestration. It runs agents next to the work they do, behind the channels and tools they are allowed to use. It works on its own, or as an agent host connected to a [Builderforce.ai](https://builderforce.ai) workspace.

```bash
npm install -g @seanhogg/builderforce-agents
```

Requires Node 22.13 or newer.

## Quick start

```bash
builderforce onboard        # set up the gateway, workspace and skills
builderforce gateway run    # run the gateway in the foreground
builderforce dashboard      # open the control UI
```

To register this machine as an agent host in a Builderforce workspace without prompts:

```bash
export BUILDERFORCE_TOKEN=<workspace-token>
builderforce connect --workspace <slug>
builderforce gateway
```

## Commands

| Command | What it does |
|---|---|
| `builderforce onboard` | Interactive setup of the gateway, workspace and skills |
| `builderforce connect` | Registers this machine as an agent host in a workspace |
| `builderforce gateway` | Runs, inspects and queries the gateway |
| `builderforce agent` | Runs one agent turn |
| `builderforce agents` | Manages isolated agents |
| `builderforce message` | Sends messages through a connected channel |
| `builderforce status`, `health`, `sessions` | Shows channel status, gateway health and stored sessions |
| `builderforce doctor` | Checks the gateway and channels, with quick fixes |
| `builderforce dashboard` | Opens the control UI |

Run `builderforce --help` for the full list.

## Channels

Agents can talk through these channel plugins, in `extensions/`: A2A, BlueBubbles, Discord, Feishu / Lark, Google Chat, iMessage, IRC, LINE, Matrix, Mattermost, Microsoft Teams, Nextcloud Talk, Nostr, Signal, Slack, Telegram, Tlon / Urbit, Twitch, WhatsApp and Zalo (official account or personal). Other extensions add voice calls, model provider sign-in, long-term memory and OpenTelemetry export.

## Write a plugin

| Import | What it is |
|---|---|
| `@seanhogg/builderforce-agents/plugin-sdk` | The types and helpers for channel and tool plugins |
| `@seanhogg/builderforce-agents/plugin-sdk/account-id` | Account id helpers only |
| `@seanhogg/builderforce-agents/cli-entry` | The CLI's entry file, for a host that starts it |
| `@seanhogg/builderforce-agents` | The runtime from code |

## Where this fits

Part of BuilderForce's **Idea → Make → Run → Measure → Reach** method ([definitions](../docs/specs/README.md)). This package serves **Make** and **Run**: the agent virtualization runtime that hosts agents next to the work they do.

See the [Agent Environment](https://builderforce.ai/features/agent-environment) and [Autonomous Execution](https://builderforce.ai/features/autonomous-execution) pages for how agents are declared and how their work finishes.

## Workspace layout

| Path | What lives there |
|---|---|
| `src/` | Runtime, CLI and gateway source |
| `ui/` | `builderforce-control-ui`, the control UI (see [`ui/README.md`](ui/README.md)) |
| `extensions/*` | Channel and tool adapters (messaging channels, voice, and so on), one workspace package each |
| `skills/` | Bundled agent skills |
| `docs/` | Runtime-specific documentation |

## Build and test

Run from this folder with `pnpm`.

| Command | What it does |
|---|---|
| `pnpm build` | Bundle the runtime, plugin SDK typings and build metadata |
| `pnpm dev` | Run the CLI from source |
| `pnpm ui:build` / `pnpm ui:dev` | Build or serve the control UI |
| `pnpm test` | Parallel unit test run |
| `pnpm check` | Format check, typecheck and lint |

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.

The runtime is partly ported from OpenClaw: any copy must also keep the notices in [THIRD_PARTY_NOTICES](./THIRD_PARTY_NOTICES).

The package carries the `bfi` engine, partly ported from ggml, llama.cpp and ik_llama.cpp: any copy must also keep the notices in `dist/bfi-node/` (`THIRD_PARTY_NOTICES*`, from [packages/bfi-node](../packages/bfi-node/)).
