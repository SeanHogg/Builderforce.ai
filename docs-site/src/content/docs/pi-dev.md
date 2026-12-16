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

Use the dedicated script for the pi integration test set:

```bash
scripts/pi/run-tests.sh
```

To include the live test that exercises real provider behavior:

```bash
scripts/pi/run-tests.sh --live
```

The script runs all pi related unit tests via these globs:

- `src/agents/pi-*.test.ts`
- `src/agents/pi-embedded-*.test.ts`
- `src/agents/pi-tools*.test.ts`
- `src/agents/pi-settings.test.ts`
- `src/agents/pi-tool-definition-adapter.test.ts`
- `src/agents/pi-extensions/*.test.ts`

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
