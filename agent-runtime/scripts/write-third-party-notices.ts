#!/usr/bin/env tsx
/**
 * Write dist/THIRD_PARTY_NOTICES: the licence of every package inside dist/'s bundles and of every third-party file
 * copied into it, from what `tsdown` recorded and from where the files are installed. Fails the build, naming the
 * package, when a licence is missing or undecided. The control UI writes its own (`ui/vite.config.ts`), and the A2UI
 * bundle's are in the package's own THIRD_PARTY_NOTICES.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installedTreeSitterFiles, TREE_SITTER_GRAMMAR_WASMS } from "../../packages/code/src/parse/node/grammars.js";
import { bundleNotices, NOTICES_FILE } from "../../scripts/lib/bundleNotices.mjs";
import { addGrammars } from "../../scripts/lib/grammarNotices.mjs";
import { vendoredNotices } from "../../scripts/lib/packageNotices.mjs";
import { BFI_NODE_DIST_DIR } from "../src/agents/bfi-node-dist.js";
import { TREE_SITTER_DIST_DIR } from "../src/agents/tree-sitter-dist.js";
import { recordedInputs } from "./recordedInputs.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(projectRoot, "dist");
const codePackage = path.resolve(projectRoot, "..", "packages", "code");

const notices = bundleNotices({
  product: "The BuilderForce agent runtime",
  elsewhere: { "@seanhogg/bfi-node": `dist/${BFI_NODE_DIST_DIR}/${NOTICES_FILE}` },
});
for (const metafile of recordedInputs()) {
  notices.addMetafile(metafile);
}

// Only what the copy steps really put into dist/ (`copy-tree-sitter-wasm.ts`, `copy-export-html-templates.ts`).
const grammars = TREE_SITTER_GRAMMAR_WASMS.filter((file) => fs.existsSync(path.join(dist, TREE_SITTER_DIST_DIR, file)));
if (grammars.length > 0) {
  const files = installedTreeSitterFiles(codePackage);
  notices.addCopied(files.runtime);
  addGrammars(notices, grammars.map((file) => files.grammar(file)), codePackage);
}
notices.add(vendoredNotices(path.join(dist, "export-html", "vendor")));

notices.write(path.join(dist, NOTICES_FILE));
