/**
 * What `out/THIRD_PARTY_NOTICES` covers besides the bundles: the VSIX also ships files that no metafile names (wasm,
 * the analyzers' own `node_modules`). `esbuild.mjs` tells this collector about each copy, where it makes it.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { bundleNotices } from "../../../scripts/lib/bundleNotices.mjs";
import { grammarNotices, WASMS_PACKAGE } from "../../../scripts/lib/grammarNotices.mjs";
import { installedWithoutLicence } from "../../../scripts/lib/packageNotices.mjs";

/** The analyzers' native bindings: built from the repository of the package beside them, and published without its licence. */
const BINDINGS = { "@oxc-parser/": "oxc-parser", "@oxc-resolver/": "oxc-resolver" };

/** @param {{ repoRoot: string }} options */
export function shippedNotices({ repoRoot }) {
  const engine = "out/bfi/THIRD_PARTY_NOTICES";
  const notices = bundleNotices({ product: "The BuilderForce extension", repoRoot, elsewhere: { "@seanhogg/bfi-web": engine, "@seanhogg/bfi-node": engine } });
  return {
    ...notices,
    /** `build` with the collector added to its plugins. */
    watched: (build) => ({ ...build, plugins: [...(build.plugins ?? []), notices.plugin] }),
    /** The grammar files copied from where they are installed. */
    addGrammars(files, codePackage) {
      const packaged = files.find((file) => file.replaceAll("\\", "/").includes(`/${WASMS_PACKAGE}/`));
      const manifest = packaged ? JSON.parse(readFileSync(path.join(path.dirname(packaged), "..", "package.json"), "utf8")) : null;
      if (packaged) notices.addCopied(packaged);
      notices.add(grammarNotices(files.map((file) => path.basename(file)), { codePackage, wasmsVersion: manifest?.version }));
    },
    /** Its packages ship whole, each with its own licence file; the ones without are named here. */
    addAnalyzers(nodeModules) {
      for (const { name, version } of installedWithoutLicence(nodeModules)) {
        const scope = Object.keys(BINDINGS).find((prefix) => name.startsWith(prefix));
        if (!scope) { notices.add({ notices: [], problems: [`${name} ${version} in out/analyzers carries no licence file`] }); continue; }
        const text = readFileSync(path.join(nodeModules, BINDINGS[scope], "LICENSE"), "utf8").replaceAll("\r\n", "\n").trim();
        notices.add({ notices: [{ name, version, url: "https://github.com/oxc-project", remarks: [`The package has no licence file. This is the one of ${BINDINGS[scope]}.`], texts: [text] }] });
      }
    },
  };
}
