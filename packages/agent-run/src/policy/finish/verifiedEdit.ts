import type { PolicyContext, PolicyToolCall } from "../hooks.js";
import { resultRecord } from "../verify/specValidation.js";

/** Only a local edit whose last requested deliverable is a specific, foreground check.
 * A successful command alone never proves unrelated work, publication or sign-off. */
export function verifiedEditReply(ctx: PolicyContext, call: PolicyToolCall, value: unknown, details: unknown): string | undefined {
  const { task, policy, state, messages } = ctx;
  if (call.name !== "run_command" || policy.ship?.mode !== "leave_uncommitted" ||
      policy.signoff || task.ticketId != null || task.dispatch.parentRunId != null || task.dispatch.source === "subagent" ||
      task.attachments?.length || state.telemetry?.toolErrors || state.specValidation || state.work?.length || state.telemetry?.firstSpawnTurn != null ||
      messages.some(row => row.role === "user" && row.person)) return;
  const args = call.args;
  if (typeof args.command !== "string" || args.background || args.cwd != null || args.workdir != null || args.args != null) return;
  const command = args.command.trim();
  if (!/^(?:(?:npm|pnpm|yarn) (?:run )?(?:test|check|typecheck|lint)|(?:node|tsx) (?:\.\/)?(?:scripts\/)?(?:verify|check|test)(?:-[\w-]+)?\.[cm]?[jt]s)$/.test(command)) return;
  const result = resultRecord(value);
  const meta = resultRecord(details);
  if ([result, meta].some(row => row.ok === false || row.timedOut || row.killed || row.error || (row.status && row.status !== "exited")) ||
      (result.exitCode ?? meta.exitCode) !== 0 || (meta.exitCode !== undefined && meta.exitCode !== 0)) return;
  if (messages.some(row => row.role === "user" && row.parts?.some(part => part.type !== "text"))) return;
  const request = (task.request ?? task.prompt).trim();
  const match = /^(.{1,600}?)[,. ]+\s*then\s+run\s+(.+?)\.?$/i.exec(request);
  if (!match || match[2]!.replace(/^\x60([^\x60]+)\x60$/, "$1") !== command) return;
  const edits = match[1]!;
  if (!/\b(?:fix|edit|change|update|replace|correct)\b/i.test(edits) ||
      /\b(?:not|never|don't|also|unless|without|commit|push|publish|deploy|review|explain|show|report|summarize|ticket|diff|plan|create|remove|delete|rename)\b|[?;\n]/i.test(edits)) return;
  const names = new Set(edits.match(/[\w./-]+\.[a-z][\w-]*/gi) ?? []);
  const paths = state.writtenPaths;
  if (!paths.length || names.size !== paths.length || !paths.every(path => names.has(path)) ||
      state.changedPaths?.some(path => !names.has(path))) return;
  return [...paths.map(path => "✓ \x60" + path + "\x60"), "✓ \x60" + command + "\x60 → 0"].join("\n\n");
}
