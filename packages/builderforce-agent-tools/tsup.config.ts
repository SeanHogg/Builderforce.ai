import { cpSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';
import { libraryConfig } from '../../scripts/tsup.base.mjs';
import { sourcePackageAliasMap } from '../../scripts/sourcePackages.mjs';
import { publishedEntries } from './entries.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const sourceRoot = path.resolve(root, '../agent-tools');
const readSourceJson = (file: string) => JSON.parse(readFileSync(path.join(sourceRoot, file), 'utf8'));

const entry: Record<string, string> = Object.fromEntries(
  publishedEntries(readSourceJson('package.json').exports).map(({ name, target }) => [name, path.resolve(sourceRoot, target)]),
);
/** The plain-JS entry (`./node-scan`) has no declarations. */
const typedEntry = Object.fromEntries(Object.entries(entry).filter(([, file]) => file.endsWith('.ts')));

const sourceAliases = sourcePackageAliasMap(path.resolve(root, '../..'));
/** The source package's own `paths`, made absolute: its type-check already holds them complete. */
const typePaths = Object.fromEntries(
  Object.entries<string[]>(readSourceJson('tsconfig.json').compilerOptions.paths).map(([specifier, targets]) => [
    specifier,
    targets.map((target) => path.resolve(sourceRoot, target)),
  ]),
);

/**
 * Bundles the private, source-only `@builderforce/*` packages into `dist`, code and declarations alike
 * (see `packages/local-inference/tsup.config.ts` for why `dts.resolve` and the wider `rootDir` are needed).
 * The npm packages declared in `dependencies`, `@seanhogg/*` included, stay external.
 */
export default defineConfig(
  libraryConfig({
    entry,
    dts: {
      entry: typedEntry,
      resolve: [/^@builderforce\//],
      compilerOptions: { rootDir: '../..', paths: typePaths },
    },
    extra: {
      format: ['esm'],
      platform: 'node',
      target: 'es2022',
      tsconfig: '../agent-tools/tsconfig.json',
      esbuildOptions(options: { alias?: Record<string, string> }) {
        options.alias = { ...(options.alias ?? {}), ...sourceAliases };
      },
      // The Rust and Swift grammars are vendored: the loader reads them from <package root>/vendor.
      async onSuccess() {
        cpSync(path.resolve(root, '../code/vendor'), path.join(root, 'vendor'), { recursive: true });
      },
    },
  }),
);
