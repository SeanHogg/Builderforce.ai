/**
 * The interface number bfi-node's `index.js` and its addons share. `index.js` refuses an addon with another
 * number when it loads it, which a user would see as a slower engine: vendoring refuses the pair before.
 *
 * Only this machine's addon can be loaded, so the others are held to the source they were built from: the
 * build stamp ties each to the run's commit (`requireStamp`), and `src/lib.rs` there says its number.
 */
import { spawnSync } from 'node:child_process';

/** Where the addon declares its number, in `crates/bfi-node`. */
export const ADDON_SOURCE = 'src/lib.rs';

const numberIn = (text, pattern) => {
  const found = pattern.exec(text);
  return found ? Number(found[1]) : undefined;
};
/** The number `index.js` asks for. */
export const faceInterface = (indexJs) => numberIn(indexJs, /^const INTERFACE = (\d+);/m);
/** The number an addon built from this `lib.rs` has. */
export const addonInterface = (libRs) => numberIn(libRs, /^pub const INTERFACE: u32 = (\d+);/m);

/** The number both have at `commit`; throws when they differ or one states none. */
export function requireOneInterface({ indexJs, libRs, commit }) {
  const [face, addon] = [faceInterface(indexJs), addonInterface(libRs)];
  if (face === undefined || addon === undefined) {
    throw new Error(`${face === undefined ? 'index.js' : ADDON_SOURCE} at ${commit} states no INTERFACE number, so it cannot be checked that index.js and the addons work together`);
  }
  if (face !== addon) throw new Error(`index.js at ${commit} needs addon interface ${face}, but its addons have ${addon}: vendor a commit where both are the same`);
  return face;
}

/** In a process of its own: Windows locks a loaded addon's file until the process ends, and a crash ends only that one. */
const LOAD = `
const [index, addon] = process.argv.slice(1);
try {
  require(index).loadBfiNode(addon);
} catch (error) {
  console.log(JSON.stringify({ code: error.code, message: String(error.message) }));
}`;

/**
 * Loads `addonFile` through `indexFile`. `mismatch` is index.js's own refusal of an addon from another build. `unloaded`
 * is any other failure: the addon may lack a system library on this machine, which says nothing about the pair.
 *
 * @returns {{ mismatch?: string, unloaded?: string }}
 */
export function loadPair(indexFile, addonFile) {
  const run = spawnSync(process.execPath, ['-e', LOAD, indexFile, addonFile], { encoding: 'utf8', timeout: 60_000 });
  if (run.error || run.status !== 0) return { unloaded: run.error?.message ?? `the process ended with ${run.signal ?? run.status}: ${run.stderr.trim()}` };
  const said = run.stdout.trim();
  if (!said) return {};
  const { code, message } = JSON.parse(said.split('\n').at(-1));
  return code === 'addon_mismatch' ? { mismatch: message } : { unloaded: message };
}

/** `--check`: what is wrong with a vendored face, against the number its SOURCE.json records (none before it was recorded). */
export function interfaceProblems({ indexJs, record }) {
  const face = faceInterface(indexJs);
  if (record.interface === undefined || face === record.interface) return [];
  return [`index.js needs addon interface ${face ?? '(none stated)'}, but the vendored addons have ${record.interface}: vendor both from one run`];
}
