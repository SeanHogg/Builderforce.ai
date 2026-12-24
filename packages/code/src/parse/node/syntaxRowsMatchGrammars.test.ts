import { describe, expect, it } from "vitest";
import { SYNTAX_LANGUAGES } from "../../duplicates/syntax/languages.js";
import type { SyntaxLanguage } from "../../duplicates/syntax/types.js";
import { loadGrammar, wasmLocator } from "./wasmLoader.js";

/** The slice of a loaded web-tree-sitter `Language` this check reads (the loader's own type keeps it opaque). */
interface GrammarNames {
  idForNodeType(type: string, named: boolean): number | null;
  fieldIdForName(field: string): number | null;
}

/**
 * Every name a row sets as a node TYPE, a FIELD, or either (a unit part key is a field name, else a child type). Only what the row
 * writes: a defaulted key (`name`, `parameters`, `body`) is optional, so a grammar without it is no finding.
 */
function namesOf(row: SyntaxLanguage): { types: Set<string>; fields: Set<string>; typeOrField: Set<string> } {
  const types = new Set<string>([
    ...Object.keys(row.units), ...row.bindings, ...(row.bindingParents ?? []), ...row.literals, ...(row.literalParents ?? []),
    ...(row.literalLastChildOf ?? []), ...Object.keys(row.literalFields ?? {}), ...Object.keys(row.callees ?? {}),
    ...(row.calleeFirstChildOf ?? []), ...row.strings, ...row.numbers, ...row.comments,
    ...(row.test?.attributes ?? []), ...(row.test?.containers ?? []),
  ]);
  const fields = new Set<string>([...Object.values(row.literalFields ?? {}).flat(), ...Object.values(row.callees ?? {}).flat()]);
  const typeOrField = new Set<string>();
  for (const rule of Object.values(row.units)) {
    for (const t of [...(rule.methodIn ?? []), ...(rule.qualifiedBy ? [rule.qualifiedBy] : [])]) types.add(t);
    for (const k of [...(rule.name ?? []), rule.nameRepeat, rule.params, rule.paramItem, rule.body]) {
      if (k) typeOrField.add(k);
    }
  }
  return { types, fields, typeOrField };
}

describe("duplicate-detector rows name only what their grammar has", () => {
  it.each(Object.values(SYNTAX_LANGUAGES).map((row) => [row.id, row] as const))(
    "regression: every node type and field the %s row names exists in its grammar (a renamed node silently stops matching)",
    async (id, row) => {
      // A grouping family (C and C++) shares its leaf sets, so a name counts when any grammar of the family has it.
      const family = Object.values(SYNTAX_LANGUAGES).filter((r) => (r.groupFamily ?? r.id) === (row.groupFamily ?? row.id));
      const locator = wasmLocator();
      expect(locator).not.toBeNull();
      const grammars: GrammarNames[] = [];
      for (const member of family) {
        const loaded = await loadGrammar(locator!, `tree-sitter-${member.id}.wasm`);
        expect(loaded, `tree-sitter-${member.id}.wasm loads`).not.toBeNull();
        grammars.push(loaded!.lang as unknown as GrammarNames);
      }
      const isType = (t: string): boolean => grammars.some((g) => g.idForNodeType(t, true) !== null || g.idForNodeType(t, false) !== null);
      const isField = (f: string): boolean => grammars.some((g) => g.fieldIdForName(f) !== null);
      const { types, fields, typeOrField } = namesOf(row);
      expect({
        types: [...types].filter((t) => !isType(t)),
        fields: [...fields].filter((f) => !isField(f)),
        typeOrField: [...typeOrField].filter((k) => !isType(k) && !isField(k)),
      }).toEqual({ types: [], fields: [], typeOrField: [] });
    },
  );
});
