/**
 * driverKitBrain — the driver kit's Brain-host half (split out of `driverKit.ts`): what a driver whose surface runs on the Brain
 * (Rovr, the canvas, the browser worker, the VSIX Brain) hands its host in place of a real one, and what `prepare` builds for it
 * off the clock: the run's answer read off the host's persistence, an in-memory Evermind recall of the prompt's memory, and the
 * fixture mounted through the browser's attachment port. Re-exported through the kit's one entry (`driver-kit`).
 *
 * No static `node:*`: the browser-run drivers load this too; the attachment reads `node:*` lazily, only when a driver asks for it.
 */
import type { BenchPrompt } from "./contract.js";
import type { BenchWorkdir } from "./benchWorkdir.js";

/** A Brain run store's persistence port, as the kit observes it: the rows a chat saves. */
interface SavesRows { sendMessages(chatId: number, rows: never[]): Promise<unknown> }

/**
 * The surface's persistence with the run's answer read off it: the last assistant row with text it saved (in a chat `ofChat`
 * accepts, when given: a sub-agent's rows land in its own chat). The rows still reach the surface's own port untouched.
 */
export function captureAnswer<P extends SavesRows>(persistence: P, ofChat?: (chatId: number) => boolean): { persistence: P; answer(): string } {
  let answer = "";
  const send = persistence.sendMessages.bind(persistence) as (chatId: number, rows: readonly { role?: unknown; content?: unknown }[]) => Promise<unknown>;
  return {
    persistence: {
      ...persistence,
      sendMessages: async (chatId: number, rows: readonly { role?: unknown; content?: unknown }[]) => {
        const saved = await send(chatId, rows);
        if (!ofChat || ofChat(chatId)) for (const row of rows) if (row.role === "assistant" && typeof row.content === "string" && row.content) answer = row.content;
        return saved;
      },
    } as P,
    answer: () => answer,
  };
}

/** One memory as an Evermind recall returns it (`@seanhogg/builderforce-memory/evermind` `EvermindRecallItem`). */
export interface BenchRecallItem { id: number; text: string; score: number; tier: "project" }
/** An Evermind recall (`EvermindRecallResult`): the project's posture plus the recalled memories. */
export interface BenchRecall { seeded: boolean; version: number; mode: "connected"; items: BenchRecallItem[] }

/**
 * The prompt's `memory`, as a Brain host's memory port takes it (`EvermindRunHooks.recall`): an in-memory project memory that
 * recalls every seeded fact for any ask, as a seeded Evermind recalls a project's decisions. Undefined when the prompt seeds
 * nothing, so the run binds no memory at all (as a signed-out run does). Build it in `prepare`: seeding is off the clock.
 */
export function benchMemoryRecall(prompt: Pick<BenchPrompt, "memory">): { recall(query: string): Promise<BenchRecall | null> } | undefined {
  const facts = prompt.memory ?? [];
  if (facts.length === 0) return undefined;
  const items: BenchRecallItem[] = facts.map((fact, index) => ({ id: index + 1, text: fact.text, score: 1, tier: "project" }));
  return { recall: async (query) => (query.trim() ? { seeded: true, version: 1, mode: "connected", items } : null) };
}

/** What `prepare` is handed: the prompt, and the fixture copy when the driver asked for one. */
export interface BenchPrepareContext {
  prompt: BenchPrompt;
  workdir: BenchWorkdir | undefined;
}

// Mount a local fixture copy through the browser's read-only attachment port.
export async function prepareBrowserWorkspace({ prompt, workdir }: BenchPrepareContext) {
  if (!workdir) throw new Error('A browser attachment requires a fixture workspace');
  const { readFile, readdir } = await import('node:fs/promises');
  const { join, relative, sep } = await import('node:path');
  const workspaceFiles = new Map<string, string>();
  for (const entry of await readdir(workdir.root, { recursive: true, withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error('Unexpected link in attached workspace');
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    workspaceFiles.set(relative(workdir.root, path).split(sep).join('/'), await readFile(path, 'utf8'));
  }
  return { workspaceFiles, memory: benchMemoryRecall(prompt) };
}
