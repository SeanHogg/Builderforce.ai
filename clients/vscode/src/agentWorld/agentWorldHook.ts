import { appendFileSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { writeRefusal } from "../composerCommands/writeContainmentFs";
import { AGENT_WORLD_INBOX_SEGMENTS, mapClaudeHook } from "./claudeHookReport";

/**
 * The Claude Code hook (`out/agentWorldHook.js`, its own esbuild entry): Claude Code runs it per hook event with the event's
 * JSON on stdin. It appends ONE line (the event as Agent World events) to the workspace's inbox, which the extension watches
 * (`agentWorldConnectHost.ts`) and checks with `mapWorldReport`. It never blocks the agent: a failure is written to stderr
 * and exits 1, which Claude Code shows without stopping the turn (only exit 2 blocks).
 */

/** Past this size the inbox starts over (the host reads from 0 again when the file shrank). */
const INBOX_MAX_BYTES = 5 * 1024 * 1024;

function sizeOf(file: string): number {
  try {
    return statSync(file).size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }
}

async function main(input: string): Promise<void> {
  const payload: unknown = JSON.parse(input);
  const root = process.env.CLAUDE_PROJECT_DIR;
  if (!root || !isAbsolute(root)) throw new Error("no project directory");
  const events = mapClaudeHook(payload, root);
  if (events.length === 0) return;
  const inbox = join(root, ...AGENT_WORLD_INBOX_SEGMENTS);
  if (await writeRefusal(inbox, root)) throw new Error("unsafe inbox path");
  mkdirSync(dirname(inbox), { recursive: true });
  const line = `${JSON.stringify(events)}\n`;
  if (sizeOf(inbox) > INBOX_MAX_BYTES) writeFileSync(inbox, line);
  else appendFileSync(inbox, line);
}

const chunks: Buffer[] = [];
process.stdin.on("data", (chunk: Buffer) => chunks.push(chunk));
process.stdin.on("error", (error) => {
  process.stderr.write(`BuilderForce Agent World hook: could not read the hook input: ${error.message}\n`);
  process.exitCode = 1;
});
process.stdin.on("end", async () => {
  try {
    await main(Buffer.concat(chunks).toString("utf8"));
  } catch {
    process.stderr.write("BuilderForce Agent World hook: could not record event\n");
    process.exitCode = 1;
  }
});
