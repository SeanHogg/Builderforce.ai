/**
 * THE machine model store: one directory every Node host shares with the `bfi` CLI and
 * `bfi serve` (OWN-G006, own-model spec section 5). A file the editor downloads is listed by
 * `bfi ls` and served by `bfi serve`, and a file `bfi pull` wrote is found by the editor.
 *
 * It mirrors `models_dir()` in `builderforce-inference/crates/bfi-runtime/src/store.rs`
 * exactly: `BFI_MODELS_DIR` when set, else `<home>/.builderforce/models`. `bfi` walks the
 * directory recursively for `*.gguf`, so a model may sit at the top level (the editor's
 * file store) or in a sub-folder (a tenant artifact).
 *
 * Pure: the environment and the home directory are passed in, and the path is joined with
 * the separator the home directory already uses, so it needs neither `node:path` nor
 * `node:os` and runs in every host.
 */

/** The variable `bfi` reads for its store; the one override every host honours. */
export const BFI_MODELS_DIR_ENV = 'BFI_MODELS_DIR';

/** The store, relative to the home directory. */
export const MODEL_STORE_HOME_SEGMENTS: readonly string[] = ['.builderforce', 'models'];

/** The part of the environment this reads. */
export type ModelStoreEnv = Readonly<Record<string, string | undefined>>;

/** A Windows path (`C:\Users\x` or `\\server\share`) joins with a backslash; anything else with a slash. */
function separatorOf(base: string): '\\' | '/' {
  return /^[A-Za-z]:[\\/]/.test(base) || base.startsWith('\\\\') || (base.includes('\\') && !base.includes('/')) ? '\\' : '/';
}

/** `base` joined with `segments`, with no doubled separator. */
export function joinStorePath(base: string, ...segments: readonly string[]): string {
  const sep = separatorOf(base);
  const root = base.length > 1 ? base.replace(/[\\/]+$/, '') : base;
  const rest = segments.map((segment) => segment.replace(/^[\\/]+|[\\/]+$/g, '')).filter((segment) => segment !== '');
  if (rest.length === 0) return root;
  return root === sep || root === '' ? `${root}${rest.join(sep)}` : `${root}${sep}${rest.join(sep)}`;
}

/**
 * The model store directory: `BFI_MODELS_DIR` when it is set (and not blank), else
 * `<homedir>/.builderforce/models`.
 */
export function defaultModelStoreDir(env: ModelStoreEnv, homedir: string): string {
  const override = env[BFI_MODELS_DIR_ENV]?.trim();
  if (override) return override;
  return joinStorePath(homedir, ...MODEL_STORE_HOME_SEGMENTS);
}
