/**
 * What a rollup, rolldown or vite build put into its output, in the shape of esbuild's metafile, so `bundleNotices.mjs`
 * reads every bundler the same way. Only real files are named: a virtual module (`\0…`) is the bundler's own helper code.
 */
import { isAbsolute, resolve } from 'node:path';

const STYLESHEET = /\.(css|s[ac]ss|less)$/i;
const fileOf = (id) => id.replace(/[?#].*$/, '');

/**
 * @param {Record<string, { type: string, modules?: Record<string, { renderedLength: number }>, originalFileNames?: string[] }>} bundle
 *   What `generateBundle` gets.
 * @param {object} [options]
 * @param {string} [options.root]  What vite's asset names are relative to.
 * @param {string[]} [options.watched]  The files the build read; its stylesheets are taken from here, as `@import` leaves no module.
 */
export function rollupMetafile(bundle, { root = process.cwd(), watched = [] } = {}) {
  const outputs = {};
  const add = (output, file, bytesInOutput) => {
    if (isAbsolute(file)) (outputs[output] ??= { inputs: {} }).inputs[file] = { bytesInOutput };
  };
  for (const [output, { modules = {}, originalFileNames = [] }] of Object.entries(bundle)) {
    // A stylesheet's module is empty: its text goes into a .css asset.
    for (const [id, { renderedLength }] of Object.entries(modules)) add(output, fileOf(id), STYLESHEET.test(fileOf(id)) ? 1 : renderedLength);
    for (const file of originalFileNames) add(output, resolve(root, fileOf(file)), 1);
  }
  for (const file of watched.map(fileOf).filter((name) => STYLESHEET.test(name))) add('stylesheets', file, 1);
  return { outputs };
}

/**
 * The plugin that hands each finished build to `onMetafile`.
 *
 * @param {(metafile: ReturnType<typeof rollupMetafile>) => void} onMetafile
 */
export function collectInputs(onMetafile) {
  let root;
  return {
    name: 'third-party-notices',
    configResolved(config) { root = config.root; },
    generateBundle(_options, bundle) { onMetafile(rollupMetafile(bundle, { root, watched: this.getWatchFiles?.() ?? [] })); },
  };
}

/**
 * Both ends for a vite build with one collector: what it bundled goes in, and the notices are written beside the output.
 *
 * @param {ReturnType<typeof import('./bundleNotices.mjs').bundleNotices>} notices
 * @param {string} file
 */
export function writeNotices(notices, file) {
  return { ...collectInputs(notices.addMetafile), apply: 'build', writeBundle() { notices.write(file); } };
}
