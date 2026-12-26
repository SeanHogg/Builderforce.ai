import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { loadParser } from "../../../../scripts/lib/oxcParse.mjs";
import { BUNDLES, collectL10nStrings, compareBundles } from "../../scripts/check-l10n.mjs";

/**
 * The rules of `scripts/check-l10n.mjs` over small fixture sources. The real tree is checked by the script itself, in the
 * `type-check` CI leg (register entry OWN-G051).
 */
const parse = loadParser(path.resolve(__dirname, "../../../.."));

/** Collect over `{ "a.ts": source }`; `./b` resolves to `b.ts`. A file under `pkg/` is reachable but not itself checked. */
function collect(sources: Record<string, string>) {
  return collectL10nStrings({
    files: Object.keys(sources).filter((file) => !file.startsWith("pkg/")),
    read: (file) => sources[file]!,
    parse,
    resolveImport: (specifier) => {
      const file = `${specifier.replace(/^\.\//, "")}.ts`;
      return file in sources ? file : null;
    },
  });
}
const IMPORT = 'import * as vscode from "vscode";\n';
const usedIn = (body: string, others: Record<string, string> = {}) => {
  const { used, unresolved } = collect({ "a.ts": IMPORT + body, ...others });
  return { keys: [...used.keys()], unresolved: unresolved.length };
};
const found = (...keys: string[]) => ({ keys, unresolved: 0 });

describe("check-l10n: every form of an l10n.t call yields its key", () => {
  it.each([
    ["double quotes", 'vscode.l10n.t("Missing one");'],
    ["single quotes", "vscode.l10n.t('Missing one');"],
    ["a template without substitutions", "vscode.l10n.t(`Missing one`);"],
    ["an argument on the next line", 'vscode.l10n.t(\n  "Missing one",\n  1,\n);'],
    ["the object form", 'vscode.l10n.t({ message: "Missing one", args: [1] });'],
    ["a constant", 'const TEXT = "Missing one" as const;\nvscode.l10n.t(TEXT);'],
    ["a concatenation", 'vscode.l10n.t("Missing " + "one");'],
    ["an alias of t", 'function f() { const t = vscode.l10n.t; return t("Missing one"); }'],
    ["a destructured t", 'const { t } = vscode.l10n;\nt("Missing one");'],
    ["a wrapper that passes its message on", 'const say = (message: string, n: number) => vscode.l10n.t(message, n);\nsay("Missing one", 1);'],
    ["an injected t", 'function render(t: (m: string) => string) { return t("Missing one"); }\nrender(vscode.l10n.t);'],
    ["a t in an options object", 'function ask(opts: { t?: (m: string) => string }) { const t = opts.t ?? String; return t("Missing one"); }\nask({ t: (message, ...args) => vscode.l10n.t(message, ...args) });'],
    ["a label table walked by map", 'const LANES = [{ label: "Missing one" }];\nLANES.map((lane) => vscode.l10n.t(lane.label));'],
    ["a label table read by key", 'const LABEL: Record<string, string> = { a: "Missing one" };\nexport const f = (k: string) => vscode.l10n.t(LABEL[k]);'],
  ])("%s", (_form, body) => {
    expect(usedIn(body)).toEqual(found("Missing one"));
    // …and the bundles that do not have it are named, one missing key per form.
    const { used } = collect({ "a.ts": IMPORT + body });
    const bundles = Object.fromEntries(BUNDLES.map((name) => [name, {}]));
    expect(compareBundles(used, bundles).missing).toMatchObject([{ key: "Missing one", bundles: [...BUNDLES] }]);
  });

  it("the object form's key carries its comment, as VS Code spells it", () => {
    expect(usedIn('vscode.l10n.t({ message: "Open", comment: "a verb" });')).toEqual(found("Open/a verb"));
    expect(usedIn('vscode.l10n.t({ message: "Open", comment: ["a ", "verb"] });')).toEqual(found("Open/a verb"));
  });

  it("both sides of a condition count", () => {
    expect(usedIn('declare const on: boolean;\nvscode.l10n.t(on ? "On" : "Off");')).toEqual(found("On", "Off"));
  });

  it("a constant imported through a re-export, and one from a workspace package", () => {
    const others = { "b.ts": 'export { WORD } from "./c";', "c.ts": 'export const WORD = "From c";', "pkg/labels.ts": 'export const LABELS = { x: "From pkg" };' };
    expect(usedIn('import { WORD } from "./b";\nimport { LABELS } from "pkg/labels";\nvscode.l10n.t(WORD);\nfor (const [, v] of Object.entries(LABELS)) vscode.l10n.t(v);', others))
      .toEqual(found("From c", "From pkg"));
  });

  it("a label dictionary handed to a function in another file: strings, and [string, ...placeholders]", () => {
    const dictionary = `${IMPORT}export function dictionary(messages: Record<string, string | [string, ...string[]]>) {
      return () => { for (const [key, m] of Object.entries(messages)) typeof m === "string" ? vscode.l10n.t(m) : vscode.l10n.t(m[0], ...m.slice(1)); };
    }`;
    expect(usedIn('import { dictionary } from "./b";\ndictionary({ a: "Plain", b: ["With {0}", "{n}"] });', { "b.ts": dictionary })).toEqual(found("Plain", "With {0}"));
  });

  it("an inner declaration hides an outer t: that call is not an l10n call", () => {
    expect(usedIn('const t = vscode.l10n.t;\nt("Yes");\nfunction f() { const t = (s: string) => s.trim(); return t("No"); }')).toEqual(found("Yes"));
  });

  it("text in a comment or a string is not a call", () => {
    expect(usedIn('// vscode.l10n.t("In a comment")\nexport const doc = `vscode.l10n.t("In a string")`;')).toEqual(found());
  });
});

describe("check-l10n: what it cannot read is counted, never dropped", () => {
  it.each([
    ["a template with a runtime value", "export const f = (n: number) => vscode.l10n.t(`Row ${n}`);"],
    ["a runtime value", "export const f = () => vscode.l10n.t(process.title);"],
    ["a parameter nobody in the sources passes", "export function f(message: string) { return vscode.l10n.t(message.trim()); }"],
    ["t handed to code outside the sources", 'export const f = (keys: string[]) => keys.map(vscode.l10n.t);'],
    ["no argument", "(vscode.l10n.t as () => string)();"],
  ])("%s", (_form, body) => {
    expect(usedIn(body)).toEqual({ keys: [], unresolved: 1 });
  });

  it("a call that is only partly known keeps its known string and is still counted", () => {
    expect(usedIn('export const f = (on: boolean) => vscode.l10n.t(on ? "Known" : process.title);')).toEqual({ keys: ["Known"], unresolved: 1 });
  });
});

describe("check-l10n: the five bundles", () => {
  const used = new Map([["Save {0}", ["a.ts:1"]]]);
  const five = (change: Record<string, Record<string, string>> = {}) =>
    Object.fromEntries(BUNDLES.map((name) => [name, change[name] ?? { "Save {0}": "x {0}" }]));

  it("passes when every bundle has the key with its placeholders", () => {
    expect(compareBundles(used, five())).toEqual({ missing: [], uneven: [], empty: [], placeholderMismatch: [], unused: [] });
  });

  it("regression: names the one bundle that lacks a used key", () => {
    expect(compareBundles(used, five({ "bundle.l10n.fr.json": {} })).missing).toEqual([{ key: "Save {0}", at: ["a.ts:1"], bundles: ["bundle.l10n.fr.json"] }]);
  });

  it("a key nothing uses must still be in all five, and is reported as unused", () => {
    const report = compareBundles(used, five({ "bundle.l10n.de.json": { "Save {0}": "x {0}", Old: "Alt" } }));
    expect(report.uneven).toEqual([{ key: "Old", bundles: BUNDLES.filter((name) => name !== "bundle.l10n.de.json") }]);
    expect(report.unused).toEqual(["Old"]);
  });

  it("a dropped or renamed placeholder fails; a reordered or repeated one does not", () => {
    const mismatch = (text: string, key = "Save {0}") => compareBundles(new Map(), five({ "bundle.l10n.es.json": { [key]: text } })).placeholderMismatch.length;
    expect(mismatch("Guardar")).toBe(1);
    expect(mismatch("Guardar {1}")).toBe(1);
    expect(mismatch("{0}: guardar {0}")).toBe(0);
    expect(mismatch("{b} de {a}", "{a} of {b}")).toBe(0);
    expect(mismatch("{x} de {a}", "{a} of {b}")).toBe(1);
  });

  it("an empty translation fails", () => {
    expect(compareBundles(used, five({ "bundle.l10n.es.json": { "Save {0}": " " } })).empty).toEqual([{ bundle: "bundle.l10n.es.json", key: "Save {0}", text: " " }]);
  });
});
