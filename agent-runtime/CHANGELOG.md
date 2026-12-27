# Changelog

## 2026.10.34

- Local search now defaults to Qwen3-Embedding 0.6B (about 639 MB). Set `BUILDERFORCE_EMBED_MODEL_DOWNLOAD=0` to disable automatic downloads. Keyword search remains available without the model.

## 2026.10.33

- The bundled bfi 2026.12.26 engine uses the `r4` embedding recipe for Bonsai and custom GGUFs. Local memory search rebuilds those vectors from the original text.

## 2026.10.32

- Local search keeps the previous database when rebuilding a Bonsai or custom model index. Keyword search remains available while the engine loads.

## 2026.10.31

- Reindexing reports progress even if another sync was already running. A full reindex request waits for that sync to finish.
- Knowledge search tracks a custom GGUF separately. Reload the host after replacing a loaded file.

## 2026.10.30

- Memory search keeps a database per embedding provider and model. The first local default keeps the original filename. A new default can start from a consistent copy of its predecessor without replacing an existing database.

## 2026.10.27 — BREAKING (memory tool contract)

### BREAKING — one memory tool contract everywhere (MEM-G117)

`memory_recall`, `memory_remember` and `memory_forget` now take the same camelCase parameters in `@builderforce/agent-tools` (cloud Worker, cloud Container, on-prem), in the editor's `recall_facts` / `remember_fact`, in the `memory-lancedb` plugin and in `@seanhogg/builderforce-memory-mcp` 2026.10.106, all built from `@seanhogg/builderforce-memory/tool-contract` 2026.10.106. There are no transition aliases: a call that sends an old name FAILS with `<tool> failed: <old> was renamed to <new> in memory tool contract v2.` Update these values in your prompts, skills, saved tool calls and plugin configuration:

**Parameters (exact before → after)**

| Surface | Before | After | What to change |
| --- | --- | --- | --- |
| `memory_recall` (MCP server, SKILL.md) | `{"query": "q", "topK": 3}` / `{"k": 3}` | `{"query": "q", "limit": 3}` | rename to `limit`; agent-tools and lancedb already used `limit` |
| `memory_remember` (agent-tools) | `{"ttl_days": 7}` | `{"ttlMs": 604800000}` | milliseconds: `ttlMs = ttl_days × 86400000`. The cloud store clamps the TTL to 1–365 days (`api/src/domain/memory/memoryScope.ts`); the schema's `maximum` is `31536000000` (365 days) |
| memory-lancedb | tool `memory_store` | tool `memory_remember` | rename the tool in allow-lists and saved calls; `memory_store` no longer exists |
| `memory_remember` (memory-lancedb) | `{"text": "…"}` | `{"content": "…"}` | rename |
| `memory_remember` (memory-lancedb) | omitted `importance` stored `0.7` | omitted `importance` stores `0.5` | pass `"importance": 0.7` to keep the old default |
| `memory_remember` (memory-lancedb) | `key`, `tags`, `ttlMs`, `scope` silently dropped | rejected: `memory_remember failed: <name> is not supported here: <reason>` | omit them; the table assigns ids and keeps no tags, expiry or scope |
| `memory_forget` (memory-lancedb) | `{"memoryId": "<id>"}` | `{"key": "<id>"}` | rename; `key` is now REQUIRED (the id `memory_remember` / `memory_recall` returned) |
| `memory_forget` (memory-lancedb) | `{"query": "dark mode"}` deleted the single match above 0.9 similarity or listed up to 5 candidates (`- [<first 8 id chars>] …`) | rejected: `memory_forget failed: query is not supported here: memory_forget deletes by key only; find the memory's id with memory_recall, then pass it as key.` | call `memory_recall` with the query, then `memory_forget` with the full id as `key` |
| `remember_fact` (editor) | `scope`, `ttl_days`, `tags`, `importance`, `ttlMs` silently dropped (written project-scoped) | rejected in the JSON envelope: `{"ok": false, "error": "memory_remember failed: scope is not supported here: project facts are always scoped to the active project."}` (and the rename text for `ttl_days`) | send only `key` and `content` |
| `recall_facts` (editor) | `topK` / `k` silently dropped | rejected: `{"ok": false, "error": "memory_recall failed: topK was renamed to limit in memory tool contract v2."}` | send `limit` |

**Success text (memory-lancedb changed; exact before → after)**

| Tool | Before | After |
| --- | --- | --- |
| `memory_recall` | `Found 1 memories:\n\n1. [preference] The user prefers dark mode (85%)` | `Found 1 memories:\n\n• <id> score=0.850\n  [preference] The user prefers dark mode` (content clipped at 500 characters with `…`) |
| `memory_remember` | `Stored: "<first 100 chars>..."` (chunked: `Stored 3 chunks of "<first 80 chars>..."`); `details.ids` only | `Remembered "<id>".` (chunked: `Remembered "<id>". (3 chunks: <id>, <id>, <id>)`); `details.id` (first id) plus `details.ids` |
| `memory_forget` | `Memory <id> forgotten.` (by id) / `Forgotten: "<text>"` (by query) | `Forgot "<id>".` |
| a missing argument | `memory_forget`: `Provide query or memoryId.` with `details.error: "missing_param"` (not an error); `memory_recall` / `memory_store`: no check (the embedding call received `undefined`) | `memory_forget failed: key is required` / `memory_recall failed: query is required` / `memory_remember failed: content is required` (errors) |

agent-tools success results keep their structured `data` (`{ ok: true, … }`); `memory-mcp`'s success text is listed in its own changelog.

**Failures**

| Surface | Before | After |
| --- | --- | --- |
| agent-tools memory tools | `{ data: { ok: false, error } }`, not flagged | `isError: true`, `content: [{ type: "text", text: "<tool> failed: <message>" }]`; `data` still carries `{ ok: false, error }` |
| memory-lancedb | a failed embedding / LanceDB call THREW out of the tool | a result with `content: [{ type: "text", text: "<tool> failed: <message>" }]`, `details: { status: "error", error }` (what the runtime's `isToolResultError` reads) and `isError: true` |

Callers must check `isError` (agent-tools, MCP) or `details.status === "error"` (this runtime), or the `<tool> failed:` text. An `Error` contributes its message only (`memory_recall failed: embeddings down`, never `… failed: Error: embeddings down`).

A failed agent-tools memory call now counts toward the agent loop's tool-failure breaker (`failureStreak`, `packages/agent-loop/src/loop.ts`) like any other failed tool; a success clears it. That includes a write the user's Memory switch refused (`memory-off: Memory is OFF for this chat — nothing was remembered.`): the fact was NOT stored, so it is reported as a failed call. In the editor this was already the case (the refusal's `{ "ok": false }` envelope reads as a failed call), so no surface changes behaviour for a Memory-off refusal.

### Changes

- ACP: web clients can speak ACP through the agent-host relay (`acp.message` frames, one channel per tab).
- ACP: VS Code can opt in to the ACP transport (`builderforce.agentRuntime.transport`).
- ACP: `cliBackends` entries accept `protocol: "acp"` to run an ACP agent as a provider, with permission requests routed through Gateway approvals.
- Sessions: `sessions.patch { workspace: "worktree" }` gives a session its own git worktree; new `git.diff` and `git.commitPush` Gateway methods.
- Approvals: `approvals.exec.push` sends exec approval requests as APNs alerts.

### Security

- Android upgrades Bouncy Castle to 1.87.
- macOS upgrades Sparkle to 2.11.0 and requires signed, bundle-bound appcasts and archive verification before extraction for release updates.
- The docs translation tool upgrades `golang.org/x/net` to v0.65.0 and requires Go 1.26 or newer.

## 2026.3.11

### Fixes

- Surface gateway startup errors when running as a background service (`gateway start` / `gateway restart`). Previously, if the gateway crashed immediately (e.g. port conflict, lock contention), the error messages were only written to the JSON log file and the CLI returned success silently. Now the CLI waits briefly, detects the crash via runtime status check, reads recent ERROR entries from the rolling log, and prints them to the terminal.
- Fix missing `cron` property on `DaemonInstallOptions` type causing TypeScript error in `register-service-commands.ts`
- Fix missing `beforeEach` import in `install-id.test.ts`

### Changes

- Add `readRecentGatewayLogErrors()` to `daemon/diagnostics.ts` for reading ERROR-level entries from the rolling JSON log file after a given timestamp
- Add `detectServiceCrash()` post-start health check to `lifecycle-core.ts`, used by both `runServiceStart()` and `runServiceRestart()`
