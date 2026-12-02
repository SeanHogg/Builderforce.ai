# BuilderForce Agents ACP Bridge

This document describes how the BuilderForce Agents ACP (Agent Client Protocol) bridge works,
how it maps ACP sessions to Gateway sessions, and how IDEs should invoke it.

## Overview

`builderforce acp` exposes an ACP agent over stdio and forwards prompts to a running
BuilderForce Agents Gateway over WebSocket. It keeps ACP session ids mapped to Gateway
session keys so IDEs can reconnect to the same agent transcript or reset it on
request.

Key goals:

- Minimal ACP surface area (stdio, NDJSON).
- Stable session mapping across reconnects.
- Works with existing Gateway session store (list/resolve/reset).
- Safe defaults (isolated ACP session keys by default).

## How can I use this

Use ACP when an IDE or tooling speaks Agent Client Protocol and you want it to
drive a BuilderForce Agents Gateway session.

Quick steps:

1. Run a Gateway (local or remote).
2. Configure the Gateway target (`gateway.remote.url` + auth) or pass flags.
3. Point the IDE to run `builderforce acp` over stdio.

Example config:

```bash
builderforce config set gateway.remote.url wss://gateway-host:18789
builderforce config set gateway.remote.token <token>
```

Example run:

```bash
builderforce acp --url wss://gateway-host:18789 --token <token>
```

## Selecting agents

The built-in bridge uses the Gateway's configured tools. Requests to attach MCP servers
when creating or loading a bridged session return an error.

The interactive `builderforce acp client` can forward a trusted VS Code MCP config to
another ACP implementation. Use `--mcp-config <file>` with the peer's `--server <command>`.
Supply its arguments with `--server-args`. The file is resolved from `--cwd`.
HTTP and SSE require support advertised by the peer.
ACP launches stdio servers in the session directory. Use literal configuration values
that the peer can consume.

ACP does not pick agents directly. It routes by the Gateway session key.

Use agent-scoped session keys to target a specific agent:

```bash
builderforce acp --session agent:main:main
builderforce acp --session agent:design:main
builderforce acp --session agent:qa:bug-123
```

Each ACP session maps to a single Gateway session key. One agent can have many
sessions; ACP defaults to an isolated `acp:<uuid>` session unless you override
the key or label.

## Zed editor setup

Add a custom ACP agent in `~/.config/zed/settings.json`:

```json
{
  "agent_servers": {
    "BuilderForce Agents ACP": {
      "type": "custom",
      "command": "builderforce",
      "args": ["acp"],
      "env": {}
    }
  }
}
```

To target a specific Gateway or agent:

```json
{
  "agent_servers": {
    "BuilderForce Agents ACP": {
      "type": "custom",
      "command": "builderforce",
      "args": [
        "acp",
        "--url",
        "wss://gateway-host:18789",
        "--token",
        "<token>",
        "--session",
        "agent:design:main"
      ],
      "env": {}
    }
  }
}
```

In Zed, open the Agent panel and select “BuilderForce Agents ACP” to start a thread.

## Execution Model

- ACP client spawns `builderforce acp` and speaks ACP messages over stdio.
- The bridge connects to the Gateway using existing auth config (or CLI flags).
- ACP `prompt` translates to Gateway `chat.send`.
- Gateway streaming events are translated back into ACP streaming events.
- ACP `cancel` maps to Gateway `chat.abort` for the active run.

## Permissions and modes

- Gateway `exec.approval.requested` events for sessions owned by the bridge become ACP `session/request_permission` requests with Allow once, Always allow and Deny options. The selected option is sent back through `exec.approval.resolve`.
- Cancelling the permission prompt leaves the approval open so another surface (Discord, a phone) or the Gateway timeout can decide. If another surface resolves it first, the bridge ignores the "unknown approval id" error.
- Session modes are thinking levels (`off`, `minimal`, `low`, `medium`, `high`; `xhigh` is accepted but not yet advertised per model). `newSession` and `loadSession` advertise them, and `setSessionMode` patches `thinkingLevel` and emits `current_mode_update`. Unknown modes are rejected with an invalid-params error.
- `unstable_setSessionModel` maps to `sessions.patch` with `model`, so the model can change mid-thread.

## Session Mapping

By default each ACP session is mapped to a dedicated Gateway session key:

- `acp:<uuid>` unless overridden.

You can override or reuse sessions in two ways:

1. CLI defaults

```bash
builderforce acp --session agent:main:main
builderforce acp --session-label "support inbox"
builderforce acp --reset-session
```

2. ACP metadata per session

```json
{
  "_meta": {
    "sessionKey": "agent:main:main",
    "sessionLabel": "support inbox",
    "resetSession": true,
    "requireExisting": false
  }
}
```

Rules:

- `sessionKey`: direct Gateway session key.
- `sessionLabel`: resolve an existing session by label.
- `resetSession`: mint a new transcript for the key before first use.
- `requireExisting`: fail if the key/label does not exist.

### Session Listing

ACP `listSessions` maps to Gateway `sessions.list` and returns a filtered
summary suitable for IDE session pickers. `_meta.limit` can cap the number of
sessions returned.

## Prompt Translation

ACP prompt inputs are converted into a Gateway `chat.send`:

- `text` and `resource` blocks become prompt text.
- `resource_link` with image mime types become attachments.
- The working directory can be prefixed into the prompt (default on, can be
  disabled with `--no-prefix-cwd`).

Gateway streaming events are translated into ACP `message` and `tool_call`
updates. Terminal Gateway states map to ACP `done` with stop reasons:

- `complete` -> `stop`
- `aborted` -> `cancel`
- `error` -> `error`

## Auth + Gateway Discovery

`builderforce acp` resolves the Gateway URL and auth from CLI flags or config:

- `--url` / `--token` / `--password` take precedence.
- Otherwise use configured `gateway.remote.*` settings.

## Operational Notes

- ACP sessions are stored in memory for the bridge process lifetime.
- Gateway session state is persisted by the Gateway itself.
- `--verbose` logs ACP/Gateway bridge events to stderr (never stdout).
- ACP runs can be canceled and the active run id is tracked per session.

## Surfaces over one runtime

All surfaces can drive the same Gateway through ACP:

- **VS Code:** set `builderforce.agentRuntime.transport` to `acp`. The extension spawns
  `builderforce acp` (executable from the machine-scoped `builderforce.agentRuntime.acpCommand`).
  The default stays `inProcess`.
- **Web:** the browser speaks ACP over the agent-host relay using `acp.message` frames, one
  `channelId` per tab. The runtime hosts one ACP agent per channel (at most 8).
- **ACP agents as providers:** set `protocol: "acp"` on a `cliBackends` entry and the Gateway
  runs that agent (Claude Code, Codex...) through the ACP client. Its permission requests go
  through the Gateway exec approval flow.
- **Worktree per session:** `sessions.patch { workspace: "worktree" }` (or `_meta.workspace`
  on ACP `newSession`) gives a session its own git worktree. `git.diff` and `git.commitPush`
  operate on that worktree; clients never send a path.
- **Phone alerts:** set `approvals.exec.push: true` to send exec approval requests as APNs alerts
  to registered iOS devices.

## Compatibility

- ACP bridge uses `@agentclientprotocol/sdk` (currently 0.13.x).
- Works with ACP clients that implement `initialize`, `newSession`,
  `loadSession`, `prompt`, `cancel`, and `listSessions`.

## Testing

- Unit: `src/acp/session.test.ts` covers run id lifecycle.
- Full gate: `pnpm build && pnpm check && pnpm test && pnpm docs:build`.

## Related Docs

- CLI usage: `docs/cli/acp.md`
- Session model: `docs/concepts/session.md`
- Session management internals: `docs/reference/session-management-compaction.md`
