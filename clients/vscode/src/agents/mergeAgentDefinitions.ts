import type { LocalAgentDefinition } from "./localAgentTypes";

const SLUG = /^[a-z0-9][a-z0-9_-]*$/i;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** A string-array field; undefined when absent, null when present but not an array of strings. */
function stringList(value: unknown): string[] | undefined | null {
  if (value === undefined) return undefined;
  return Array.isArray(value) && value.every((v) => typeof v === "string") ? (value as string[]) : null;
}

/** A string-map field; undefined when absent, null when present but not a map of strings. */
function stringMap(value: unknown): Record<string, string> | undefined | null {
  if (value === undefined) return undefined;
  return isRecord(value) && Object.values(value).every((v) => typeof v === "string") ? (value as Record<string, string>) : null;
}

/**
 * The built-in agents merged with the person's `builderforce.agents.acp` entries. An entry with a built-in id OVERRIDES that agent
 * (its label, command, args and env; a new command with no args drops the built-in's args, which belonged to the old command), and
 * `enabled: false` hides it. An entry with a new id is a registered agent of the person's own and needs a command. An invalid entry is
 * dropped and said so through `log`, never skipped silently.
 */
export function mergeAgentDefinitions(
  builtIns: readonly LocalAgentDefinition[],
  userEntries: unknown,
  log: (message: string) => void,
): LocalAgentDefinition[] {
  const byId = new Map<string, LocalAgentDefinition>(builtIns.map((d) => [d.id, d]));
  if (userEntries === undefined || userEntries === null) return [...byId.values()];
  if (!Array.isArray(userEntries)) {
    log("[local agents] builderforce.agents.acp must be an array; it was ignored");
    return [...byId.values()];
  }
  const seen = new Set<string>();
  userEntries.forEach((entry: unknown, index) => {
    const where = `builderforce.agents.acp[${index}]`;
    if (!isRecord(entry) || typeof entry.id !== "string" || !SLUG.test(entry.id)) {
      log(`[local agents] ${where} dropped: it needs an "id" of letters, digits, "-" or "_"`);
      return;
    }
    const id = entry.id;
    if (seen.has(id)) {
      log(`[local agents] ${where} dropped: "${id}" is already defined above`);
      return;
    }
    seen.add(id);
    if (entry.enabled === false) {
      byId.delete(id);
      return;
    }
    const args = stringList(entry.args);
    const env = stringMap(entry.env);
    if (args === null || env === null || (entry.command !== undefined && !nonEmpty(entry.command))) {
      log(`[local agents] ${where} ("${id}") dropped: "command" must be a non-empty string, "args" an array of strings and "env" a map of strings`);
      return;
    }
    const base = byId.get(id);
    if (!base && !nonEmpty(entry.command)) {
      log(`[local agents] ${where} ("${id}") dropped: a new agent needs a "command"`);
      return;
    }
    const command = nonEmpty(entry.command) ? entry.command.trim() : base!.launch.command;
    const commandChanged = base !== undefined && command !== base.launch.command;
    byId.set(id, {
      id,
      label: nonEmpty(entry.label) ? entry.label.trim() : base?.label ?? id,
      detectBin: base && !commandChanged ? base.detectBin : command,
      ...(base?.homeBin && !commandChanged ? { homeBin: base.homeBin } : {}),
      launch: { command, args: args ?? (commandChanged || !base ? [] : base.launch.args) },
      env: { ...(base?.env ?? {}), ...(env ?? {}) },
    });
  });
  return [...byId.values()];
}
