/**
 * What a webpack compilation put into its chunks, in the shape of esbuild's metafile, so `bundleNotices.mjs` reads every
 * bundler the same way. A module webpack makes itself (its runtime, a context) belongs to no file and is not named.
 */
import { isAbsolute } from 'node:path';

/** The files behind one module: a concatenated one stands for several. */
function filesOf(module) {
  if (module.modules) return [...module.modules].flatMap(filesOf);
  const file = module.nameForCondition?.();
  return file && isAbsolute(file) ? [file] : [];
}

/**
 * @param {{ modules: Iterable<object>, chunkGraph: { getNumberOfModuleChunks: (module: object) => number } }} compilation  Once it was sealed.
 */
export function webpackMetafile({ modules, chunkGraph }) {
  const files = [...modules].filter((module) => chunkGraph.getNumberOfModuleChunks(module) > 0).flatMap(filesOf);
  return { outputs: { chunks: { inputs: Object.fromEntries(files.map((file) => [file, { bytesInOutput: 1 }])) } } };
}
