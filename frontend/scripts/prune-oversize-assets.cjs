/**
 * Drop the ORT WASM binaries Cloudflare would reject from the deploy's static assets.
 *
 * Cloudflare refuses a static asset over 25 MiB, and the deploy failure surfaces at the very
 * end of a release. ORT WASM at or under the cap is KEPT: `public/ort/` (see
 * copy-ort-runtime.mjs) is served to the web app and to the VS Code webview host
 * (`CanvasHost.wasmBaseUrl` = https://builderforce.ai/ort/), which load it at runtime.
 *
 * Runs after `opennextjs-cloudflare build`, over `.open-next/assets` (the `[assets]` directory in
 * wrangler.toml). The cap and the decision live in `cloudflareAssetCap.cjs`, shared with
 * `copy-ort-runtime.mjs`, so the two can never disagree about which runtime files ship.
 *
 * (This used to be pass 2 of `strip-worker-assets.js`. Pass 1 — moving next-on-pages' bundled
 * assets out of the worker — has no OpenNext equivalent: OpenNext writes assets to their own
 * directory from the start.)
 */
const fs = require('fs');
const path = require('path');
const { ORT_WASM_PATTERN, ortWasmDecision } = require('./cloudflareAssetCap.cjs');

/** Delete every over-cap ORT WASM under `dir`. Returns what was removed. */
function pruneOversizeOrtWasm(dir) {
  const stripped = [];
  if (!fs.existsSync(dir)) return stripped;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      stripped.push(...pruneOversizeOrtWasm(full));
      continue;
    }
    if (!ORT_WASM_PATTERN.test(entry.name)) continue;
    const size = fs.statSync(full).size;
    if (ortWasmDecision(entry.name, size) === 'keep') continue;
    fs.unlinkSync(full);
    stripped.push({ name: entry.name, size });
  }
  return stripped;
}

module.exports = { pruneOversizeOrtWasm };

if (require.main === module) {
  const assetsDir = path.join(process.cwd(), '.open-next/assets');
  if (!fs.existsSync(assetsDir)) {
    console.error(`[prune-oversize-assets] no assets at ${assetsDir} — run after \`opennextjs-cloudflare build\`, from the frontend package root.`);
    process.exit(1);
  }
  const stripped = pruneOversizeOrtWasm(assetsDir);
  for (const { name, size } of stripped) {
    console.log(`Stripped ${(size / 1024 / 1024).toFixed(1)} MiB ORT WASM:`, name);
  }
  const bytes = stripped.reduce((total, entry) => total + entry.size, 0);
  console.log(
    `Stripped ${stripped.length} ORT WASM file${stripped.length === 1 ? '' : 's'} ` +
      `(${(bytes / 1024 / 1024).toFixed(1)} MiB total, each over the 25 MiB per-asset cap) from static assets.`,
  );
}
