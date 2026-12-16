---
title: "Pi Development Workflow"
---

# Pi Development Workflow

This guide summarizes a sane workflow for working on the pi integration in BuilderForce Agents.

## Type Checking and Linting

- Type check and build: `pnpm --dir agent-runtime build`
- Lint: `pnpm --dir agent-runtime lint`
- Format check: `pnpm --dir agent-runtime format`
- Full gate before pushing: `pnpm --dir agent-runtime lint && pnpm --dir agent-runtime build && pnpm --dir agent-runtime test`

## Running Pi Tests

There is no dedicated pi test script. The pi integration lives in `agent-runtime/src/agents/embedded-*` (the embedded runner and `subscribeEmbeddedSession`), and its tests run through `agent-runtime`'s own test scripts, filtered to those files:

```bash
# Unit tests
pnpm --dir agent-runtime test:fast src/agents/embedded-

# End-to-end tests (embedded-runner.*.e2e.test.ts, embedded-subscribe.*.e2e.test.ts)
pnpm --dir agent-runtime test:e2e src/agents/embedded-
```

To include the live tests that exercise real provider behavior (`test:live` sets `BUILDERFORCE_AGENTS_LIVE_TEST=1`):

```bash
pnpm --dir agent-runtime test:live src/agents/embedded-runner
```

## Manual Testing

Recommended flow:

- Run the gateway in dev mode:
  - `pnpm --dir agent-runtime gateway:dev`
- Trigger the agent directly:
  - `pnpm --dir agent-runtime builderforce agent --message "Hello" --thinking low`
- Use the TUI for interactive debugging:
  - `pnpm --dir agent-runtime tui`

For tool call behavior, prompt for a `read` or `exec` action so you can see tool streaming and payload handling.

## Clean Slate Reset

State lives under the BuilderForce Agents state directory. Default is `~/.builderforce`. If `BUILDERFORCE_AGENTS_STATE_DIR` is set, use that directory instead.

To reset everything:

- `builderforce.json` for config
- `credentials/` for auth profiles and tokens
- `agents/<agentId>/sessions/` for agent session history
- `agents/<agentId>/sessions.json` for the session index
- `sessions/` if legacy paths exist
- `workspace/` if you want a blank workspace

If you only want to reset sessions, delete `agents/<agentId>/sessions/` and `agents/<agentId>/sessions.json` for that agent. Keep `credentials/` if you do not want to reauthenticate.

## References

- [https://builderforce.ai/docs/help/testing](https://builderforce.ai/docs/help/testing)
- [https://builderforce.ai/docs/start/getting-started](https://builderforce.ai/docs/start/getting-started)
