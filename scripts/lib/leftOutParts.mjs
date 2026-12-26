/**
 * Packages a build leaves out because only unused parts of a dependency import them. esbuild writes a chunk for a dynamic
 * `import()` even when the module around it is dropped, so a bundle carries such a package for nothing.
 *
 * An empty module stands in for each, and the build fails as soon as the part that imports it is really bundled: it would
 * otherwise break only when someone opens that part.
 */
export const LEFT_OUT = 'left-out';

/**
 * @param {string} product  What is built, for the message.
 * @param {string[]} names  The packages, as they are imported.
 */
export function leaveOut(product, names) {
  return {
    name: LEFT_OUT,
    setup(build) {
      build.initialOptions.metafile = true;
      build.onResolve({ filter: /./ }, ({ path }) => (names.includes(path) ? { path, namespace: LEFT_OUT } : undefined));
      build.onLoad({ filter: /./, namespace: LEFT_OUT }, () => ({ contents: 'module.exports = {};' }));
      build.onEnd(({ metafile }) => ({ errors: metafile ? usedParts(product, metafile) : [] }));
    },
  };
}

/** An error for each bundled file that imports a package left out; prints the unused importers, which are the reason. */
function usedParts(product, metafile) {
  const bundled = new Set(Object.values(metafile.outputs).flatMap(({ inputs }) => Object.entries(inputs)).filter(([, { bytesInOutput }]) => bytesInOutput > 0).map(([input]) => input));
  const importers = Object.entries(metafile.inputs).flatMap(([file, { imports }]) => imports
    .filter(({ path }) => path.startsWith(`${LEFT_OUT}:`)).map(({ path }) => ({ file, name: path.slice(LEFT_OUT.length + 1) })));
  for (const { file, name } of importers) if (!bundled.has(file)) console.log(`[${LEFT_OUT}] ${product} leaves out ${name}: its importer ${file} has no byte in the bundle`);
  return importers.filter(({ file }) => bundled.has(file))
    .map(({ file, name }) => ({ text: `${product} leaves ${name} out, and now bundles ${file}, which needs it: take ${name} off the list given to leaveOut().` }));
}
