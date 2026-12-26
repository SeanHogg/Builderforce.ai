#!/usr/bin/env tsx
/**
 * Copy the native `bfi` engine addons into dist/bfi-node/ — every platform's
 * `bfi_node.<platform>-<arch>.node` the vendored `packages/bfi-node` carries, plus its
 * loader (`index.js`).
 *
 * The bundle inlines agent-tools' JS, but a `.node` binary is not JS: without this copy a
 * published install has no engine and the knowledge index serves exact + lexical only.
 * The runtime picks its own platform's file (`knowledge/index/onPremEmbedder.ts`); another
 * platform's is never loaded. The copy step is the editor's too (`scripts/lib/copyBfiAddons.mjs`).
 * `BFI_NATIVE_TARGET` keeps one platform's addon only.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { copyBfiNotices } from "../../scripts/lib/bfiNotices.mjs";
import { copyBfiAddons } from "../../scripts/lib/copyBfiAddons.mjs";
import { BFI_NODE_DIST_DIR } from "../src/agents/bfi-node-dist.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const from = path.resolve(projectRoot, "..", "packages", "bfi-node");
const to = path.join(projectRoot, "dist", BFI_NODE_DIST_DIR);

const target = process.env.BFI_NATIVE_TARGET;
const addons = copyBfiAddons({ from, to, target, withFace: true, packaging: true });
// The published package carries the engine, so it carries the licence notices of each addon in it.
if (addons.length > 0) copyBfiNotices({ from, to, target });
if (addons.length === 0) {
  console.warn("[copy-bfi-node-addons] no bfi-node addon vendored: the knowledge index serves exact + lexical only.");
} else {
  console.log(`[copy-bfi-node-addons] Copied ${addons.length} addon(s) to dist/${BFI_NODE_DIST_DIR}`);
}
