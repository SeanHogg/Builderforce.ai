/**
 * Is a file on disk a workspace folder's manifest? The path comparison needs `node:path` (and the platform's case
 * rules), so it lives in the extension, beside the shared `MANIFEST_READ_ORDER` it compares against.
 */
import * as path from "node:path";
import { MANIFEST_READ_ORDER } from "@builderforce/composer-commands";
import { samePath } from "../shared/samePath";

/**
 * Is this file a workspace folder's manifest — `<folder>/.builderforce/builderforce.json` or a
 * legacy root file — and not one nested in `node_modules` or a sub-app?
 */
export function isFolderManifest(file: string, roots: readonly string[]): boolean {
  return roots.some((root) => MANIFEST_READ_ORDER.some((relative) => samePath(file, path.join(root, ...relative.split("/")))));
}
