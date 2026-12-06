/**
 * The platform bindings the bundled analyzers need on every OS the VSIX ships to (pure: no file system, no npm).
 *
 * knip 6 parses and resolves through `oxc-parser` / `oxc-resolver`, whose native code is a per-platform optional
 * dependency (`@oxc-parser/binding-<platform>`). `npm ci` installs only the BUILD machine's binding, and the VSIX is
 * one universal package built on one CI runner, so every other OS would get a knip that cannot start. Their
 * `binding-wasm32-wasi` fallback is NOT a substitute: on Windows it resolves no import at all, so knip reports every
 * file unused (measured 2026-12-05: 319 of agent-tools' files, 0 with the native binding), which the file fix would
 * then delete. A platform without its native binding must fail loudly instead.
 *
 * Targets are vsce's (`BFI_NATIVE_TARGET`, set by `vsce-platform.mjs`, the same vocabulary as the bfi addons and the
 * Teach helper): one target ships its own binding; unset (the CI universal package) ships every target's. Versions and
 * integrity come from `analyzers/package-lock.json`, so the lockfile stays the one pin.
 */

/** vsce target → the oxc binding suffix built for it. */
export const OXC_BINDING_SUFFIX = {
  "win32-x64": "win32-x64-msvc",
  "win32-arm64": "win32-arm64-msvc",
  "darwin-x64": "darwin-x64",
  "darwin-arm64": "darwin-arm64",
  "linux-x64": "linux-x64-gnu",
  "linux-arm64": "linux-arm64-gnu",
  "linux-armhf": "linux-arm-gnueabihf",
  "alpine-x64": "linux-x64-musl",
  "alpine-arm64": "linux-arm64-musl",
};

/** The packages whose native code is split into per-platform bindings. */
export const NATIVE_BINDING_SCOPES = ["@oxc-parser", "@oxc-resolver"];

/**
 * The binding packages to add for `target` (every target when undefined), read from the lockfile's `packages` map.
 * Each is `{ name, version, integrity }`, sorted by name. Throws when the target is unknown, or when the lockfile has
 * no binding for a wanted platform (an analyzer upgrade dropped one): a VSIX missing it would fail on that OS.
 * @param {Record<string, { version?: string, integrity?: string }>} lockPackages
 * @param {string | undefined} target
 */
export function analyzerBindingSpecs(lockPackages, target) {
  if (target !== undefined && !(target in OXC_BINDING_SUFFIX)) {
    throw new Error(`analyzer bindings: unknown vsce target "${target}" (known: ${Object.keys(OXC_BINDING_SUFFIX).join(", ")})`);
  }
  const suffixes = [...new Set(target === undefined ? Object.values(OXC_BINDING_SUFFIX) : [OXC_BINDING_SUFFIX[target]])];
  const specs = [];
  const missing = [];
  for (const scope of NATIVE_BINDING_SCOPES) {
    for (const suffix of suffixes) {
      const name = `${scope}/binding-${suffix}`;
      const entry = lockPackages[`node_modules/${name}`];
      if (!entry?.version || !entry.integrity) missing.push(name);
      else specs.push({ name, version: entry.version, integrity: entry.integrity });
    }
  }
  if (missing.length > 0) throw new Error(`analyzer bindings: analyzers/package-lock.json pins no ${missing.join(", ")}`);
  return specs.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The specs an install did not deliver exactly as locked: absent, another version, or other bytes. `installed` is the
 * `packages` map of the staging install's `node_modules/.package-lock.json`.
 * @param {{ name: string, version: string, integrity: string }[]} specs
 * @param {Record<string, { version?: string, integrity?: string }>} installed
 * @returns {string[]} one line per mismatch; empty when every binding matches the lockfile
 */
export function bindingMismatches(specs, installed) {
  const out = [];
  for (const s of specs) {
    const got = installed[`node_modules/${s.name}`];
    if (!got) out.push(`${s.name}: not installed`);
    else if (got.version !== s.version) out.push(`${s.name}: ${got.version} installed, ${s.version} locked`);
    else if (got.integrity !== s.integrity) out.push(`${s.name}: integrity differs from the lockfile`);
  }
  return out;
}
