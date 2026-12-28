/**
 * scanForPlaceholders — in-Worker detection of stub/placeholder code an agent
 * committed, so the shell-less cloud loop can BLOCK a `finish` that ships dead
 * scaffolding instead of a real implementation.
 *
 * Motivating failure (exec #53): a weak model, told to "use the existing email
 * infrastructure", instead wrote mock `email.ts`/`accounts.ts`/`logging.ts` ("// In
 * a real implementation, this would…") and re-declared an entire interface with
 * "// Assuming … is already defined" comments. The honesty gate
 * ([assertsUnrunVerification](../runtime/cloudAgentTools.ts)) catches
 * fabricated "tests pass" claims; this is its counterpart for fabricated CODE.
 *
 * The pattern table and the matcher are ONE shared owner —
 * `@builderforce/agent-tools/run-guards` `placeholders.ts`, the same one the Brain's per-write guard
 * reads. This file is only the repo IO around it: which paths are scannable, and reading
 * each committed file back (the same `readRepoFile` path as `verifyWrittenFiles`). We skip
 * prose/config (`.md`/`.json`/`.yaml`) and test/spec files (which legitimately mock and
 * simulate), so a clean finish is never blocked by a real file. Never throws.
 */
import { detectPlaceholderMarkers } from '@builderforce/agent-tools/run-guards';
import { readRepoFile, type RepoReadContext } from './readRepoContents';

/** Files whose placeholder-ish prose is expected/legitimate and must not block. */
const SKIP_EXT = /\.(md|markdown|json|ya?ml|lock|txt|csv|svg|png|jpe?g|gif|ico)$/i;
/** Tests/specs/mocks/fixtures legitimately simulate and mock — never scan them. */
const SKIP_TESTISH = /(^|[./])(__mocks__|__fixtures__|fixtures|mocks)([./]|$)|\.(test|spec|stories)\.[cm]?[jt]sx?$/i;

/** True when a written path should be scanned for stub markers. */
export function isScannablePath(path: string): boolean {
  return !SKIP_EXT.test(path) && !SKIP_TESTISH.test(path);
}

export interface PlaceholderScanResult {
  /** Files that still contain stub markers (the agent must finish or delete them). */
  flagged: Array<{ path: string; markers: string[] }>;
  /** Scannable files that came back clean. */
  clean: string[];
  /** Skipped (config/prose/test/unreadable/truncated). */
  skipped: string[];
}

/**
 * Read each written file back from the branch and flag any that still contain stub
 * markers. Runs only at finish time (one bounded fan-out), so it does not add
 * per-step cost. `ctx.ref` should be the branch the agent committed to.
 */
export async function scanWrittenForPlaceholders(
  ctx: RepoReadContext,
  paths: Iterable<string>,
): Promise<PlaceholderScanResult> {
  const list = [...paths];
  const outcomes = await Promise.all(list.map(async (path): Promise<
    { kind: 'flagged'; path: string; markers: string[] } | { kind: 'clean'; path: string } | { kind: 'skipped'; path: string }
  > => {
    if (!isScannablePath(path)) return { kind: 'skipped', path };
    const rf = await readRepoFile(ctx, path);
    // Unreadable (transient) or truncated for size → don't false-flag.
    if (!rf.ok || rf.truncated) return { kind: 'skipped', path };
    const markers = detectPlaceholderMarkers(rf.content);
    return markers.length ? { kind: 'flagged', path, markers } : { kind: 'clean', path };
  }));

  const flagged: Array<{ path: string; markers: string[] }> = [];
  const clean: string[] = [];
  const skipped: string[] = [];
  for (const o of outcomes) {
    if (o.kind === 'flagged') flagged.push({ path: o.path, markers: o.markers });
    else if (o.kind === 'clean') clean.push(o.path);
    else skipped.push(o.path);
  }
  return { flagged, clean, skipped };
}
