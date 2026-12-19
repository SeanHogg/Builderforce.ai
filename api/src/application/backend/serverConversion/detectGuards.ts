/**
 * The middleware that may run before a route, and the source it runs — split from
 * `detect.ts` so the detector stays one pass.
 *
 * Where a guard applies is `detectHelpers.guardApplies`. WHAT it runs is part of the
 * route (round 5, L7): an approved agent handler for a route behind `requireAuth` was
 * approved against that `requireAuth`, so editing it must mark the handler stale. Each
 * guard carries a {@link GuardSource} — the registration's text, the text of any local
 * function it names, and the files of any function it imports — and a guarded route's
 * `bodyHash` covers all of them, plus every project file those files import, transitively
 * (round 7, L3; `guardClosure`).
 */

import { clipText } from '@builderforce/spend-contract';
import { textOf, unwrap, walk, type AstNode } from './ast';
import { joinPath } from './detectHelpers';
import type { Binding, FileFacts } from './detectFacts';

/** What a guard runs: text read in its own file, plus project files it imports a function from. */
export interface GuardSource {
  text: string;
  files: string[];
  /** The guard as a person reads it in the approval panel (`requireAuth`, `rateLimit({ max: 5 })`). */
  label: string;
  /** It runs a function from a workspace file detection did not read: no hash covers it (L3). */
  opaque?: true;
}

/** A guard placed at a full path; `exact` (a verb registration) applies only where its pattern matches (L2). */
export interface PlacedGuard {
  path: string;
  source: GuardSource;
  exact?: boolean;
}

/** A label never runs past this many characters. */
const LABEL_MAX = 80;

/**
 * The source of a registration `call` whose guard arguments are `args`: the call's text,
 * each argument's local definition (`localDefinition`), and the files the imported ones come from.
 */
export function guardSourceOf(
  source: string,
  call: AstNode,
  args: readonly unknown[],
  localDefinition: (arg: unknown) => AstNode | null,
  importedFile: (arg: unknown) => string | null,
  /** An argument imported from a workspace file detection did not read. */
  unread: (arg: unknown) => boolean = () => false,
  labelArgs: readonly unknown[] = args,
): GuardSource {
  const definitions: string[] = [];
  const files = new Set<string>();
  const seen = new Set<AstNode>();
  const pending: Array<{ root: AstNode; depth: number }> = [];
  let opaque = false;
  let bytes = 0;
  const enqueue = (root: AstNode | null, depth: number) => {
    if (!root || seen.has(root) || opaque) return;
    seen.add(root);
    const text = textOf(source, root);
    bytes += new TextEncoder().encode(text).byteLength;
    if (depth > MAX_GUARD_IMPORT_DEPTH || bytes > MAX_GUARD_BYTES) { opaque = true; return; }
    definitions.push(text);
    pending.push({ root, depth });
  };
  for (const arg of args) enqueue(localDefinition(arg) ?? unwrap(arg), 0);
  // Breadth first: cycles stop at the visited definition, and the shortest path sets depth.
  for (const { root, depth } of pending) {
    if (opaque) break;
    walk(root, (node) => {
      if (opaque || (node.type !== 'Identifier' && node.type !== 'CallExpression')) return;
      if (node.type === 'Identifier') enqueue(localDefinition(node), depth + 1);
      const file = importedFile(node);
      if (file) files.add(file);
      if (unread(node)) opaque = true;
    });
  }
  return {
    text: [textOf(source, call), ...definitions].join('\n'),
    files: [...files],
    label: labelArgs.flatMap((a) => { const n = unwrap(a); return n ? [clipText(textOf(source, n), LABEL_MAX)] : []; }).join(', '),
    ...(opaque ? { opaque: true as const } : {}),
  };
}

/** How many import hops below a guard's own files are hashed (L3). */
const MAX_GUARD_IMPORT_DEPTH = 4;
/** How many bytes of imported guard source are hashed, all files together (L3). */
const MAX_GUARD_BYTES = 256 * 1024;

/** The project files a file imports or re-exports from. */
const importedFiles = (f: FileFacts): string[] =>
  [...[...f.imports.values()].map((i) => i.file), ...[...f.reexports.values()].map((r) => r.file), ...f.reexportAll];

/**
 * One string for the sources of the guards in front of a route — their texts, then each
 * project file they import from and every file THOSE import, transitively, each once —
 * and whether it is `opaque`: a guard runs code no hash can cover. That is a guard from a
 * file detection did not read or parse, one that imports such a file or a module whose
 * target is unknown, or one whose imports run past {@link MAX_GUARD_IMPORT_DEPTH} hops or
 * {@link MAX_GUARD_BYTES} (round 7, L3). An opaque guard makes the route opaque-entry.
 */
export function guardClosure(sources: readonly GuardSource[], byFile: ReadonlyMap<string, FileFacts>): { text: string; opaque: boolean } {
  const unique = [...new Set(sources)];
  let opaque = unique.some((s) => s.opaque === true);
  const seen = new Set<string>();
  let bytes = 0;
  let frontier = [...new Set(unique.flatMap((s) => s.files))];
  for (let depth = 0; frontier.length > 0 && !opaque; depth++) {
    if (depth > MAX_GUARD_IMPORT_DEPTH) { opaque = true; break; }
    const next: string[] = [];
    for (const path of frontier) {
      if (seen.has(path)) continue;
      seen.add(path);
      const facts = byFile.get(path);
      bytes += new TextEncoder().encode(facts?.file.source).byteLength;
      if (!facts || bytes > MAX_GUARD_BYTES || facts.outside.size > 0 || facts.unresolved) { opaque = true; break; }
      next.push(...importedFiles(facts));
    }
    frontier = [...new Set(next)].filter((p) => !seen.has(p));
  }
  const files = [...seen].sort();
  return { text: [...unique.map((s) => s.text), ...files.map((f) => byFile.get(f)?.file.source ?? '')].join('\n'), opaque };
}

/**
 * Every guard of a binding AND of every router below it, as full paths. A request falls
 * through the routers mounted at a prefix in turn, so an `authRouter.use(requireAuth)`
 * mounted at `/api` runs before a sibling `todosRouter` mounted at `/api` — and before
 * the parent's own `/api` routes. Registration order is not modelled: conservative.
 */
export function guardsUnderOf(
  bindings: ReadonlyMap<string, Binding>,
  guards: ReadonlyMap<string, ReadonlyArray<{ prefix: string; source: GuardSource; exact?: boolean }>>,
  children: ReadonlyMap<string, ReadonlyArray<{ prefix: string; child: string }>>,
) {
  const under = (key: string, prefix: string, ancestors: ReadonlySet<string>): PlacedGuard[] => {
    if (ancestors.has(key)) return [];
    const base = joinPath(prefix, bindings.get(key)!.basePath);
    const next = new Set([...ancestors, key]);
    return [
      ...(guards.get(key) ?? []).map((g) => ({ path: joinPath(base, g.prefix), source: g.source, ...(g.exact ? { exact: true } : {}) })),
      ...(children.get(key) ?? []).flatMap(({ prefix: p, child }) => under(child, joinPath(base, p), next)),
    ];
  };
  return under;
}
