# Changelog

## Unreleased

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
