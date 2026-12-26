/**
 * The inputs of a bundle that are files, from a metafile whose names may be more than that: esbuild also writes
 * `(disabled):<file>` for a module the package's `browser` field switches off, `<define:…>` for a value of our own
 * configuration, and `<namespace>:<path>` for what a plugin made. Anything else that is no file stops the notices by name:
 * nobody could say what it contains.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Names of nothing third-party: an emptied module, and a value from our own build configuration. */
const NOTHING = /^(\(disabled\):|<define:)/;
const NAMESPACE = /^([\w-]{2,}):/;

/**
 * @param {{ outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }> }} metafile
 * @param {string} workingDir  What its paths are relative to.
 * @param {string[]} [ownNamespaces]  The namespaces of our own esbuild plugins, whose contents are ours.
 * @returns {{ metafile: { outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }> }, problems: string[] }}
 */
export function fileInputs(metafile, workingDir, ownNamespaces = []) {
  const outputs = {};
  const problems = new Set();
  for (const [output, { inputs }] of Object.entries(metafile.outputs)) {
    const kept = {};
    for (const [input, entry] of Object.entries(inputs)) {
      if (entry.bytesInOutput === 0 || NOTHING.test(input) || ownNamespaces.includes(NAMESPACE.exec(input)?.[1])) continue;
      if (existsSync(resolve(workingDir, input))) kept[input] = entry;
      else problems.add(`${input} is bundled and is no file, so nothing says what it contains`);
    }
    outputs[output] = { inputs: kept };
  }
  return { metafile: { outputs }, problems: [...problems] };
}
