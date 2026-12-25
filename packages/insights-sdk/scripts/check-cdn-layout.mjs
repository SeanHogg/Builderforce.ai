#!/usr/bin/env node
/**
 * Post-build size + layout check. Fail if dist/assets is missing, if gzip
 * budgets are exceeded, or if the manifest is not the ReplayConfigService
 * contract. Run after `npm run build` (`npm run size`).
 */
import { createGzip } from 'node:zlib';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { LICENSE_BANNER, NOTICES_KEY, THIRD_PARTY_BANNER, noticesProblem } from './license-banner.mjs';

const root = dirname(fileURLToPath(new URL('.', import.meta.url)));
const assets = join(root, 'dist', 'assets');

const LOADER_MAX = 2 * 1024;
const RECORDER_MAX = 80 * 1024;

async function gzipBytes(file) {
  let n = 0;
  const sink = new Writable({
    write(chunk, _enc, cb) {
      n += chunk.length;
      cb();
    },
  });
  await pipeline(createReadStream(file), createGzip(), sink);
  return n;
}

function fail(msg) {
  console.error(`size: ${msg}`);
  process.exit(1);
}

if (!existsSync(assets)) {
  fail(`missing ${assets} — run npm run build first`);
}

const loader = join(assets, 'replay', 'v1', 'loader.js');
const embed = join(assets, 'embed', 'v1.js');
const manifestPath = join(assets, 'replay', 'manifest.json');
const recorderDir = join(assets, 'replay', 'r');

if (!existsSync(loader)) fail(`missing ${loader}`);
if (!existsSync(embed)) fail(`missing ${embed} — unifiedEmbedSnippet 404s without it`);
if (!existsSync(manifestPath)) fail(`missing ${manifestPath}`);
if (!existsSync(recorderDir)) fail(`missing ${recorderDir}`);

const recorders = readdirSync(recorderDir).filter((n) => /^recorder\.[0-9a-f]{10,}\.js$/.test(n));
if (recorders.length !== 1) {
  fail(`expected exactly one hashed recorder under replay/r, got ${recorders.join(',') || '(none)'}`);
}
const recorder = join(recorderDir, recorders[0]);

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const latest = manifest.latest;
if (!latest || typeof latest !== 'object') {
  fail('manifest.latest missing — ReplayConfigService cannot learn the recorder');
}
if (typeof latest.hash !== 'string' || !/^[0-9a-f]{10,}$/.test(latest.hash)) {
  fail('manifest.latest.hash must be at least 10 hex chars');
}
if (recorders[0] !== `recorder.${latest.hash}.js`) {
  fail(`manifest.latest.hash ${latest.hash} does not name ${recorders[0]}`);
}
if (latest.url !== `https://cdn.builderforce.ai/replay/r/recorder.${latest.hash}.js`) {
  fail(`manifest.latest.url is ${latest.url}`);
}
if (typeof latest.version !== 'string' || !latest.version) fail('manifest.latest.version missing');
if (typeof latest.builtAt !== 'string' || !latest.builtAt) fail('manifest.latest.builtAt missing');

const player = manifest.player;
if (!player || typeof player !== 'object') fail('manifest.player missing — the Insights player cannot load rrweb');
for (const [field, ext] of [['url', 'js'], ['cssUrl', 'css']]) {
  const m = new RegExp(String.raw`^https://cdn\.builderforce\.ai/(replay/r/player\.[0-9a-f]{10,}\.` + ext + ')$').exec(player[field] ?? '');
  if (!m) fail(`manifest.player.${field} is ${player[field]}`);
  if (!existsSync(join(assets, m[1]))) fail(`manifest.player.${field} names missing ${m[1]}`);
}

// The page-review runner's kit (PRD 33 §5.2): `page_capture` / `page_render_after` load it by this URL.
const pageKit = manifest.pageKit;
if (!pageKit || typeof pageKit !== 'object') fail('manifest.pageKit missing — the page-review runner cannot capture or render');
const pageKitMatch = /^https:\/\/cdn\.builderforce\.ai\/(replay\/r\/pagekit\.[0-9a-f]{10,}\.js)$/.exec(pageKit.url ?? '');
if (!pageKitMatch) fail(`manifest.pageKit.url is ${pageKit.url}`);
if (!existsSync(join(assets, pageKitMatch[1]))) fail(`manifest.pageKit.url names missing ${pageKitMatch[1]}`);

// Every script file is served without a LICENSE beside it, so each carries the notice itself.
for (const file of [loader, embed, recorder, join(assets, new URL(player.url).pathname), join(assets, pageKitMatch[1])]) {
  if (!readFileSync(file, 'utf8').startsWith(LICENSE_BANNER)) fail(`${file} does not start with the licence comment`);
}

// The files that contain third-party code also name the notices served beside them, which are the full upstream texts.
for (const file of [recorder, join(assets, new URL(player.url).pathname), join(assets, new URL(player.cssUrl).pathname)]) {
  if (!readFileSync(file, 'utf8').startsWith(THIRD_PARTY_BANNER)) fail(`${file} does not name the third-party notices`);
}
const notices = join(assets, NOTICES_KEY);
if (!existsSync(notices)) fail(`missing ${notices} — the recorder and player name it`);
const noticesError = noticesProblem(readFileSync(notices, 'utf8'));
if (noticesError) fail(noticesError);

const loaderGz = await gzipBytes(loader);
const recorderGz = await gzipBytes(recorder);
const embedRaw = statSync(embed).size;

if (loaderGz > LOADER_MAX) {
  fail(`loader gzip ${loaderGz} > ${LOADER_MAX} (2 KB)`);
}
if (recorderGz > RECORDER_MAX) {
  fail(`recorder gzip ${recorderGz} > ${RECORDER_MAX} (80 KB)`);
}

console.log(
  `size: loader ${loaderGz} B gz (≤ ${LOADER_MAX}), recorder ${recorderGz} B gz (≤ ${RECORDER_MAX}), embed ${embedRaw} B raw, hash=${latest.hash}`,
);
