/**
 * The repo's local packages — how a consumer's manifest names them.
 *
 * The repo is ONE pnpm workspace (root `pnpm-workspace.yaml`). A project depends on another with `workspace:*`, which
 * names a package rather than a path, so following it means resolving the name through the workspace project list
 * (`lib/workspacePackages.mjs`). A `link:`/`file:` specifier still resolves by path (agent-runtime's local `jest` shim
 * is the one left). `ensure-linked-builds.mjs` rebuilds a local package whose shipped `dist/` is older than its source,
 * and the affected-builds plan and the pre-push area graph follow the same edges — all through these helpers.
 */
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { findWorkspaceRoot, resolveWorkspaceSpec } from './lib/workspacePackages.mjs';

const PATH_PREFIXES = ['link:', 'file:'];

export function readManifest(dir) {
  const file = join(dir, 'package.json');
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/** Local packages this manifest depends on (`workspace:`, `link:`, `file:`), as absolute directories. */
export function linkedTargets(dir, manifest) {
  const specs = { ...manifest.dependencies, ...manifest.devDependencies };
  let root;
  const targets = [];
  for (const [name, spec] of Object.entries(specs)) {
    if (typeof spec !== 'string') continue;
    let target = null;
    if (spec.startsWith('workspace:')) {
      root ??= findWorkspaceRoot(dir);
      target = resolveWorkspaceSpec(dir, name, spec, root);
    } else if (PATH_PREFIXES.some((prefix) => spec.startsWith(prefix))) {
      const path = spec.slice(spec.indexOf(':') + 1);
      target = isAbsolute(path) ? path : resolve(dir, path);
    }
    if (target && existsSync(join(target, 'package.json'))) targets.push(target);
  }
  return targets;
}
