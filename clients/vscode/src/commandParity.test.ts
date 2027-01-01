import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * package.json `contributes.commands` <-> `registerCommand(...)` parity. A command id is read from a string literal, from a
 * `const NAME = "..."` constant, or from the `["a", "b"].map((id) => registerCommand(id, ...))` alias list.
 */
const srcDir = new URL('./', import.meta.url);

function sourceFiles(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return sourceFiles(new URL(`${entry.name}/`, dir));
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [readFileSync(new URL(entry.name, dir), 'utf8')] : [];
  });
}

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { contributes: { commands: Array<{ command: string }> } };
const declared = new Set(manifest.contributes.commands.map((c) => c.command));

const files = sourceFiles(srcDir);
const constants = new Map<string, string>();
for (const text of files) {
  for (const m of text.matchAll(/(?:const|readonly)\s+([A-Za-z_]\w*)(?:\s*:\s*[^=]+)?\s*=\s*["'`]([^"'`]+)["'`]/g)) constants.set(m[1]!, m[2]!);
}

function registeredIds(): { ids: Set<string>; unresolved: string[] } {
  const ids = new Set<string>();
  const unresolved: string[] = [];
  for (const text of files) {
    for (const m of text.matchAll(/registerCommand\(\s*([^,)]+)/g)) {
      const arg = m[1]!.trim();
      if (/^["']/.test(arg)) ids.add(arg.slice(1, -1));
      else if (arg === 'id') {
        for (const list of text.matchAll(/\[((?:\s*"[\w.]+",?)+)\s*\]\.map\(\(id\)/g)) {
          for (const literal of list[1]!.matchAll(/"([^"]+)"/g)) ids.add(literal[1]!);
        }
      } else if (constants.has(arg)) ids.add(constants.get(arg)!);
      else unresolved.push(arg);
    }
  }
  return { ids, unresolved };
}

/** Registered on purpose without a palette/menu contribution: each is invoked by code, a link, a chip or a keybinding. */
const INTERNAL: Record<string, string> = {
  'builderforce.openChat': 'back-compat alias of openBrain for existing keybindings and tasks',
  'builderforce.openWorldRecord': 'Agent World record deep link, executed by the world panel',
  'builderforce.openCreationSessionItem': 'creation-session tree item click target',
  'builderforce.diagnostics.walkCount': 'perf-gate probe: the count of workspace walks started',
  'builderforce.workspace.runComposerCommand': 'IDE API: runs one composer line (agent launch tool, perf and packaged scenarios)',
  'builderforce.openManager': 'the manager status bar item\'s click target',
  'builderforce.useWorkspace': 'the one workspace switch, executed by the webview host bridge',
  'builderforce.openKnowledgeReview': 'PreFetch "choose folder to review" chip command (agent-tools knowledgeRows)',
  'builderforce.localWork.createLinkedTicket': 'local work tree: executed by the chat/agent tools, not the palette',
  'builderforce.localWork.readTicket': 'local work tree: executed by the chat/agent tools, not the palette',
  // The focus commands of the former sidebar sections, which people have keybindings on (`panels/legacyViewCommands.ts`).
  'builderforce.welcome.focus': 'former section: opens the World on Needs you',
  'builderforce.work.focus': 'former section: opens the World on Needs you',
  'builderforce.inbox.focus': 'former section: opens the World on Needs you',
  'builderforce.localWork.focus': 'former section: opens the World on Changes',
  'builderforce.changes.focus': 'former section: opens the World on Changes',
  'builderforce.health.focus': 'former section: opens Insights',
  'builderforce.evermind.focus': 'former section: opens Knowledge on the models',
  'builderforce.skills.focus': 'former section: opens Knowledge on the procedures',
  'builderforce.voiceMarketplace.focus': 'former section: opens the Marketplace',
  'builderforce.chatViewSidebar.focus': 'former section: opens the chat',
};

describe('command parity: package.json contributes.commands <-> registerCommand', () => {
  const { ids, unresolved } = registeredIds();

  it('resolves every registerCommand id', () => {
    expect(unresolved).toEqual([]);
  });

  it('registers every declared command', () => {
    expect([...declared].filter((id) => !ids.has(id))).toEqual([]);
  });

  it('declares every registered command, or lists it as internal', () => {
    expect([...ids].filter((id) => !declared.has(id) && !(id in INTERNAL))).toEqual([]);
  });

  it('keeps the internal allowlist honest: each entry is registered and not also declared', () => {
    expect(Object.keys(INTERNAL).filter((id) => !ids.has(id) || declared.has(id))).toEqual([]);
  });
});
