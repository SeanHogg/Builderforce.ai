import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSourceFiles } from '../../scripts/lib/collectSourceFiles.mjs';

// Cloudflare 10021 caps encoded source maps separately from the compressed Worker.
// Wrangler includes a second copy of the generated OpenNext server inside its map.
// A null sourcesContent entry preserves every mapping, name and source index.
const bundle = process.env.WORKER_BUNDLE_DIR ?? fileURLToPath(new URL('../.wrangler/bundle/', import.meta.url));
const maps = collectSourceFiles(resolve(bundle), { match: /\.map$/ });
const limit = 60 * 1024 * 1024;
let total = 0;
for (const path of maps) {
  const raw = readFileSync(path, 'utf8');
  const map = JSON.parse(raw);
  let changed = false;
  if (Array.isArray(map.sourcesContent)) {
    for (const [i, source] of map.sources.entries()) {
      if (source.replaceAll('\\', '/').endsWith('.open-next/server-functions/default/frontend/handler.mjs')
        && map.sourcesContent[i] != null) {
        map.sourcesContent[i] = null;
        changed = true;
      }
    }
  }
  const output = changed ? JSON.stringify(map) : raw;
  if (changed) writeFileSync(path, output);
  total += Buffer.byteLength(output);
}
console.log(`Worker source maps: ${total} bytes across ${maps.length} files (60 MiB limit).`);
if (total > limit) throw new Error('Worker source maps exceed Cloudflare’s 60 MiB limit (10021).');
