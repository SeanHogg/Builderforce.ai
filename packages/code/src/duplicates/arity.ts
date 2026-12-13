/**
 * arity.ts - the parameter count of a callable unit, read from its masked text. A class has none. Pure.
 */

import type { UnitKind } from "./types.js";

/** `const f = x => ...` : one bare parameter, no parentheses. */
const BARE_ARROW = /^\s*(?:export\s+)?(?:default\s+)?(?:const|let|var)\s+[\w$]+\s*(?::[^=]+)?=\s*(?:async\s+)?[A-Za-z_$][\w$]*\s*=>/;

export function paramCount(masked: string, kind: UnitKind): number | undefined {
  if (kind === "class") return undefined;
  if (BARE_ARROW.test(masked)) return 1;
  const open = masked.indexOf("(");
  if (open < 0) return undefined;
  let depth = 0;
  let angle = 0;
  let commas = 0;
  let any = false;
  let last = "";
  for (let i = open + 1; i < masked.length; i += 1) {
    const ch = masked[i]!;
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) break;
      depth -= 1;
    } else if (depth === 0) {
      if (ch === "<" && /[\w$]/.test(masked[i - 1] ?? "")) angle += 1;
      else if (ch === ">" && angle > 0 && masked[i - 1] !== "=") angle -= 1;
      else if (ch === "," && angle === 0) {
        commas += 1;
        last = ",";
        continue;
      }
    }
    if (!/\s/.test(ch)) {
      any = true;
      last = ch;
    }
  }
  if (!any) return 0;
  return commas + 1 - (last === "," ? 1 : 0);
}
