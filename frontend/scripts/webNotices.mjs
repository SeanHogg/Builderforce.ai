/**
 * Writes `public/THIRD_PARTY_PACKAGES.txt`: the licences of the npm packages in the web app's browser build, taken from what
 * webpack put into its chunks (`next.config.js` calls this once they are written). `/legal/third-party` links to it.
 *
 * The build fails on a package without a licence text or with a licence nobody accepted, as those of the other products do.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleNotices } from '../../scripts/lib/bundleNotices.mjs';
import { webpackMetafile } from '../../scripts/lib/webpackInputs.mjs';

const FRONTEND = resolve(fileURLToPath(new URL('../', import.meta.url)));
const FILE = 'THIRD_PARTY_PACKAGES.txt';

/** @param {import('webpack').Compilation} compilation  The browser's. */
export function writeWebNotices(compilation) {
  // The build stops on these by itself, and its modules may be incomplete.
  if (compilation.errors.length > 0) return;
  const notices = bundleNotices({ product: 'The BuilderForce web app', workingDir: FRONTEND, elsewhere: { '@seanhogg/bfi-web': '/bfi-threads/THIRD_PARTY_NOTICES' } });
  notices.addMetafile(webpackMetafile(compilation));
  // `copy-ort-runtime.mjs` serves these beside the bundle.
  const onnx = join(FRONTEND, 'node_modules', 'onnxruntime-web', 'dist');
  if (existsSync(join(FRONTEND, 'public', 'ort'))) for (const file of readdirSync(onnx).filter((name) => name.endsWith('.wasm'))) notices.addCopied(join(onnx, file));
  notices.write(join(FRONTEND, 'public', FILE));
}
