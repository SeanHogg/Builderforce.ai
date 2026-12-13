"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target2, all) => {
  for (var name in all)
    __defProp(target2, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/runFindings/index.ts
var runFindings_exports = {};
__export(runFindings_exports, {
  RUN_FINDING_POLICY: () => RUN_FINDING_POLICY,
  RUN_FINDING_REGISTRY: () => RUN_FINDING_REGISTRY,
  buildRunView: () => buildRunView,
  compareFindings: () => compareFindings2,
  detectRunFindings: () => detectRunFindings,
  traceWithPersistedSteps: () => traceWithPersistedSteps
});
module.exports = __toCommonJS(runFindings_exports);

// src/runFindings/policy.ts
var import_working = require("@seanhogg/builderforce-memory/working");
var RUN_FINDING_POLICY = Object.freeze({
  /** Read-only turns before the first write that make an analysis overrun. */
  analysisReadTurns: 8,
  /** Read-only turns after a readiness claim that leave it unkept. */
  unkeptReadTurns: 2,
  /** Turns that each made exactly one write, at which the run is writing serially. */
  serialSingleWriteTurns: 4,
  /** Prompt : completion ratio and prompt total at which the run's prompt is bloated. */
  promptBloatRatio: 50,
  promptBloatMinTokens: 5e5,
  /** Writes of one path that make churn. */
  editChurnWrites: 4,
  /** Argument bytes of one non-write call that are oversized. */
  oversizedArgBytes: 4 * 1024,
  /** Identical text (bytes) two calls of one tool must share to count as a copied block. */
  sharedArgBytes: 1024,
  /** A turn this slow (ms) is slow. */
  slowTurnMs: 6e4,
  /** Word-set overlap at which a pre-call text repeats the last kept one: memory's B7 fold threshold, so the
   *  diagnostic and the fold agree (`NARRATION_OVERLAP`, `@seanhogg/builderforce-memory/working`). */
  narrationOverlap: import_working.NARRATION_OVERLAP,
  /** Longest excerpt an evidence row quotes. */
  excerptChars: 160
});
var CHECK_TOOL = /diagnostic|typecheck|type[_-]check|(^|[_.-])tests?($|[_.-])|lint|(^|[_.-])verify($|[_.-])/i;
var CHECK_COMMAND = /\b(?:tsc|tsgo|vitest|jest|mocha|playwright|eslint|biome|oxlint|pytest|cargo\s+(?:check|test|clippy)|go\s+(?:test|vet))\b|\b(?:npm|pnpm|yarn|bun|npx)\b[^|;&\n]*?\b(?:test|lint|check|typecheck|type-check)\b/i;
var SHELL_TOOLS = /* @__PURE__ */ new Set(["run_command", "shell", "bash", "exec"]);

// src/runFindings/findingParts.ts
function finding(kind, severity, params, evidence) {
  const first = evidence.reduce((min, e) => Math.min(min, e.step), Number.POSITIVE_INFINITY);
  const subject = params.path ?? params.tool;
  const id = `${kind}:${subject !== void 0 ? `${subject}:` : ""}${Number.isFinite(first) ? first : 0}`;
  return { id, kind, severity, params, evidence };
}
function withUniqueIds(findings2) {
  const seen = /* @__PURE__ */ new Map();
  return findings2.map((f) => {
    const n = (seen.get(f.id) ?? 0) + 1;
    seen.set(f.id, n);
    return n === 1 ? f : { ...f, id: `${f.id}#${n}` };
  });
}
function excerpt(text) {
  const flat = text.replace(/\s+/g, " ").trim();
  const max = RUN_FINDING_POLICY.excerptChars;
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}\u2026` : flat;
}
function turnEvidence(t, label = "llm.complete", text) {
  return { step: t.step, turn: t.index, label, ...text ? { excerpt: excerpt(text) } : {} };
}
function callEvidence(c, path, text) {
  return {
    step: c.step,
    ...c.turn > 0 ? { turn: c.turn } : {},
    label: c.name,
    ...path ? { path } : {},
    ...text ? { excerpt: excerpt(text) } : {}
  };
}
function fileLedger(view) {
  const rows = /* @__PURE__ */ new Map();
  for (const c of view.calls) {
    if (c.check) for (const row2 of rows.values()) row2.checked = true;
    for (const path of c.paths) {
      const row2 = rows.get(path);
      if (row2) {
        row2.writes += 1;
        row2.lastWrite = c;
        row2.checked = false;
      } else {
        rows.set(path, { path, writes: 1, lastWrite: c, checked: false });
      }
    }
  }
  return [...rows.values()];
}
function unverifiedFiles(view) {
  return fileLedger(view).filter((r) => !r.checked);
}
function writeCalls(view) {
  return view.calls.filter((c) => c.write);
}

// src/runFindings/detectors/analysisOverrun.ts
function analysisOverrun(view) {
  const firstWrite = view.turns.find((t) => t.kind === "write");
  const before = firstWrite ? view.turns.filter((t) => t.index < firstWrite.index) : view.turns;
  const reads = before.filter((t) => t.kind === "read");
  const forced = before.find((t) => t.forced);
  const forcedByBudget = !!forced && view.routing.handOffsForced > 0;
  if (reads.length < RUN_FINDING_POLICY.analysisReadTurns && !forcedByBudget) return [];
  const evidence = [
    ...reads[0] ? [turnEvidence(reads[0])] : [],
    ...reads.length > 1 ? [turnEvidence(reads[reads.length - 1])] : [],
    ...forced ? [turnEvidence(forced, "loop.hand_off_due")] : []
  ];
  return [finding("analysis_overrun", forcedByBudget ? "error" : "warn", {
    readTurns: reads.length,
    firstWriteTurn: firstWrite?.index ?? 0
  }, evidence)];
}

// ../packages/code/src/walk/glob.ts
var REGEX_SPECIALS = /* @__PURE__ */ new Set([".", "+", "^", "$", "{", "}", "(", ")", "|", "[", "]", "\\", "/"]);
function globToRegExp(pattern) {
  pattern = pattern.replace(/\*{3,}/g, "**").replace(/(?:\*\*\/){2,}/g, "**/");
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i++;
        }
      } else {
        re += "[^/]*";
      }
    } else if (c === "?") {
      re += "[^/]";
    } else {
      re += REGEX_SPECIALS.has(c) ? "\\" + c : c;
    }
  }
  return new RegExp("^" + collapseWildcards(re) + "$", "i");
}
function collapseWildcards(re) {
  let prev;
  do {
    prev = re;
    re = re.replace(/(?:\.\*|\[\^\/\]\*)(?:\.\*|\[\^\/\]\*)+/g, (run) => run.includes(".*") ? ".*" : "[^/]*");
  } while (re !== prev);
  return re;
}
function matchGlob(pathPosix, pattern) {
  return globMatcher(pattern)(pathPosix);
}
function globMatcher(pattern) {
  const re = globToRegExp(pattern);
  if (!pattern.includes("/")) return (pathPosix) => re.test(pathPosix.slice(pathPosix.lastIndexOf("/") + 1));
  return (pathPosix) => re.test(pathPosix);
}
function toPosixPath(p) {
  return p.split("\\").join("/");
}
function stripLeadingDotSlash(p) {
  return p.replace(/^(?:\.\/+)+/, "");
}
function normalizeRelPath(value) {
  return stripLeadingDotSlash(toPosixPath(value.trim()));
}
function normalizeScopeDir(raw) {
  return toPosixPath(raw ?? "").trim().replace(/^\.\/+/, "").replace(/^\/+|\/+$/g, "");
}
function emptyGlobListingNote(glob, scopeDir, truncated) {
  const scope = normalizeScopeDir(scopeDir);
  const base = `No file matches glob "${glob}"${scope ? ` under "${scope}"` : ""}.`;
  if (truncated) {
    return `${base} This is NOT proof the file does not exist: the search was cut off before the tree was fully scanned, so this only means "not among the paths scanned so far". Narrow \`path\` to a smaller folder and re-run, or use \`search_code\`/\`find_symbol\` for a specific name, before concluding anything is missing.`;
  }
  return `${base} Try a broader pattern (e.g. "*${glob.replace(/[*?/]/g, "")}*"), or list_files without a glob to see the tree. 0 matches means no such file exists in the paths scanned \u2014 do not claim one is missing without trying a broader glob first.`;
}

// ../packages/code/src/parse/callShape.ts
function callPathOf(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  const a = args;
  for (const p of [a.path, a.file_path, a.filePath]) {
    if (typeof p === "string" && p.trim()) return toPosixPath(p.trim()).replace(/^\.\//, "");
  }
  return null;
}
function str(a, ...keys) {
  for (const k of keys) {
    const v = a[k];
    if (typeof v === "string") return v;
  }
  return void 0;
}
function entryOf(e, fallback, batched) {
  const content = str(e, "content");
  const before = str(e, "old_string", "oldString", "find");
  const after = str(e, "new_string", "newString", "replace");
  return {
    path: callPathOf(e) ?? fallback,
    batched,
    ...content !== void 0 ? { content } : {},
    ...before !== void 0 ? { before } : {},
    ...after !== void 0 ? { after } : {}
  };
}
function callWriteEntriesOf(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return [];
  const a = args;
  const top = entryOf(a, null, false);
  const out = [top];
  if (Array.isArray(a.edits)) {
    for (const raw of a.edits) {
      if (raw && typeof raw === "object" && !Array.isArray(raw)) out.push(entryOf(raw, top.path, true));
    }
  }
  return out;
}
function callChangesOf(args) {
  const out = [];
  for (const e of callWriteEntriesOf(args)) {
    if (!e.path) continue;
    if (e.content !== void 0) out.push({ path: e.path, content: e.content });
    else if (e.before !== void 0 && e.after !== void 0 && e.before !== e.after) out.push({ path: e.path, from: e.before, to: e.after });
  }
  return out;
}
function changedPathsOf(args) {
  return [...new Set(callChangesOf(args).map((c) => c.path))];
}

// ../packages/code/src/edit/edit-match.ts
var toLF = (s) => s.replace(/\r\n/g, "\n");
var countNewlines = (s) => s.split("\n").length - 1;
function dominantEol(content) {
  const all = countNewlines(content);
  if (all === 0) return null;
  const crlf = content.split("\r\n").length - 1;
  return crlf >= all - crlf ? "\r\n" : "\n";
}
function withEol(text, eol) {
  if (!eol) return text;
  const lf = toLF(text);
  return eol === "\n" ? lf : lf.replace(/\n/g, "\r\n");
}
function foldToLF(content) {
  const lf = toLF(content);
  const at = new Int32Array(lf.length + 1);
  let j = 0;
  for (let i = 0; i < content.length; i += 1) {
    at[j] = i;
    if (content.charCodeAt(i) === 13 && content.charCodeAt(i + 1) === 10) i += 1;
    j += 1;
  }
  at[j] = content.length;
  return { lf, at };
}
function spansOf(hay, needle, all) {
  const spans = [];
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + needle.length)) {
    spans.push([at, at + needle.length]);
    if (!all && spans.length === 2) break;
  }
  return spans;
}
function exactSpans(content, needle, all) {
  const { lf, at } = foldToLF(content);
  const folded = spansOf(lf, toLF(needle), all).map(([s, e]) => [at[s], at[e]]);
  if (folded.length > 0) return { tier: content.slice(folded[0][0], folded[0][1]) === needle ? "exact" : "crlf", spans: folded };
  return { tier: "exact", spans: spansOf(content, needle, all) };
}
var ESCAPE = /\\(["'nt\\])/g;
var UNESCAPED = { '"': '"', "'": "'", n: "\n", t: "	", "\\": "\\" };
var unescape = (s, kinds) => s.replace(ESCAPE, (seq, c) => kinds.has(c) ? UNESCAPED[c] : seq);
function overEscapedKinds(content, oldString) {
  const kinds = /* @__PURE__ */ new Set();
  for (const m of oldString.matchAll(ESCAPE)) {
    if (!content.includes(m[0])) kinds.add(m[1]);
  }
  return kinds.size ? kinds : null;
}
function fileLines(content) {
  const out = [];
  let start = 0;
  while (start <= content.length) {
    const nl = content.indexOf("\n", start);
    const lineEnd = nl === -1 ? content.length : nl;
    const end = lineEnd > start && content.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
    out.push({ start, end, next: nl === -1 ? content.length : nl + 1, text: content.slice(start, end) });
    if (nl === -1) break;
    start = nl + 1;
  }
  return out;
}
var indentOf = (line) => /^[ \t]*/.exec(line)[0];
var isWord = (ch) => ch !== void 0 && /\w/.test(ch);
var boundary = (a, b) => !isWord(a) || !isWord(b);
function fitLine(file, old, k, n, lastMustBeFull) {
  const f = file.trim();
  const o = old.trim();
  if (f === o) return "full";
  if (n === 1 || o === "") return null;
  if (k === 0 && f.endsWith(o) && boundary(f[f.length - o.length - 1], o[0])) return "suffix";
  if (k === n - 1 && !lastMustBeFull && f.startsWith(o) && boundary(o[o.length - 1], f[o.length])) return "prefix";
  return null;
}
var widthOf = (indent) => [...indent].reduce((w, ch) => w + (ch === "	" ? 4 : 1), 0);
function indentMap(lines, i, old, fits) {
  const map = [];
  for (let k = 0; k < old.length; k += 1) {
    if (fits[k] !== "full" || old[k].trim() === "") continue;
    const from = indentOf(old[k]);
    const to = indentOf(lines[i + k].text);
    const seen = map.find(([o]) => o === from);
    if (seen && seen[1] !== to) return null;
    if (!seen) map.push([from, to]);
  }
  for (const [oa, fa] of map) {
    for (const [ob, fb] of map) {
      const dOld = widthOf(oa) - widthOf(ob);
      const dFile = widthOf(fa) - widthOf(fb);
      if (Math.sign(dOld) !== Math.sign(dFile)) return null;
    }
  }
  return map;
}
function reindent(line, map) {
  if (line.trim() === "") return "";
  const ind = indentOf(line);
  let best;
  for (const pair of map) {
    if (ind.startsWith(pair[0]) && (!best || pair[0].length > best[0].length)) best = pair;
  }
  return best ? best[1] + line.slice(best[0].length) : line;
}
function whitespaceSplices(content, oldString, newString, all, eol) {
  const oldLF = toLF(oldString);
  const endsWithNewline = oldLF.endsWith("\n");
  const old = (endsWithNewline ? oldLF.slice(0, -1) : oldLF).split("\n");
  if (old.every((l) => l.trim() === "")) return [];
  const lines = fileLines(content);
  const n = old.length;
  const splices = [];
  for (let i = 0; i + n <= lines.length; ) {
    const fits = [];
    for (let k = 0; k < n; k += 1) {
      const fit = fitLine(lines[i + k].text, old[k], k, n, endsWithNewline);
      if (!fit) break;
      fits.push(fit);
    }
    const anchored = fits.length === n && fits.some((fit, k) => fit === "full" && old[k].trim() !== "");
    const map = anchored ? indentMap(lines, i, old, fits) : null;
    if (!map) {
      i += 1;
      continue;
    }
    splices.push(whitespaceSplice(content, lines, i, old, fits, map, newString, endsWithNewline, eol));
    if (!all && splices.length === 2) break;
    i += n;
  }
  return splices;
}
function whitespaceSplice(content, lines, i, old, fits, map, newString, endsWithNewline, eol) {
  const n = old.length;
  const first = lines[i];
  const last = lines[i + n - 1];
  const start = fits[0] === "suffix" ? first.start + first.text.trimEnd().length - old[0].trim().length : first.start;
  let end;
  let newLF = toLF(newString);
  if (fits[n - 1] === "prefix") end = last.start + indentOf(last.text).length + old[n - 1].trim().length;
  else if (!endsWithNewline) end = last.end;
  else if (last.next > last.end) end = last.next;
  else {
    end = content.length;
    if (newLF.endsWith("\n")) newLF = newLF.slice(0, -1);
  }
  const out = newLF.split("\n").map((l, k) => k === 0 && fits[0] === "suffix" ? l.trimStart() : reindent(l, map));
  return { start, end, text: out.join(eol) };
}
function matchEdit(content, oldString, newString, replaceAll, eol) {
  const decide = (tier2, splices) => {
    if (splices.length === 0) return null;
    if (splices.length > 1 && !replaceAll) return { ambiguous: true, matchCount: splices.length };
    return { tier: tier2, splices };
  };
  const spliced = (spans, text) => spans.map(([start, end]) => ({ start, end, text }));
  const exact = exactSpans(content, oldString, replaceAll);
  const t1 = decide(exact.tier, spliced(exact.spans, withEol(newString, eol)));
  if (t1) return t1;
  const kinds = overEscapedKinds(content, oldString);
  const repaired = kinds ? unescape(oldString, kinds) : null;
  const newRepaired = kinds ? unescape(newString, kinds) : newString;
  if (repaired !== null) {
    const t2 = decide("unescaped", spliced(exactSpans(content, repaired, replaceAll).spans, withEol(newRepaired, eol)));
    if (t2) return t2;
  }
  const writeEol = eol ?? "\n";
  const t3 = decide("whitespace", whitespaceSplices(content, oldString, newString, replaceAll, writeEol));
  if (t3 || repaired === null) return t3;
  return decide("whitespace", whitespaceSplices(content, repaired, newRepaired, replaceAll, writeEol));
}

// ../packages/code/src/edit/edit.ts
var BOM_CHAR_CODE = 65279;
var MIN_CONTAINS_NEEDLE = 8;
var EXCERPT_RADIUS = 3;
var EDIT_EXCERPT_CONTEXT = 2;
var EDIT_EXCERPT_MAX_LINES = 40;
function numberedLines(lines, from, to) {
  return lines.slice(from, to).map((l, i) => `${from + i + 1}: ${l}`).join("\n");
}
function excerptAfterEdit(content, region) {
  const lines = content.split(/\r?\n/);
  const from = Math.max(0, region.startLine - 1 - EDIT_EXCERPT_CONTEXT);
  const to = Math.min(lines.length, region.endLine + EDIT_EXCERPT_CONTEXT);
  if (to - from <= EDIT_EXCERPT_MAX_LINES) return numberedLines(lines, from, to);
  const half = Math.floor(EDIT_EXCERPT_MAX_LINES / 2);
  return `${numberedLines(lines, from, from + half)}
\u2026
${numberedLines(lines, to - half, to)}`;
}
function regionAt(content, offset, newS) {
  const startLine = countNewlines(content.slice(0, offset)) + 1;
  return { startLine, endLine: startLine + countNewlines(newS) };
}
function findNearest(content, oldString) {
  const needle = oldString.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0);
  if (!needle) return void 0;
  const lines = content.split(/\r?\n/);
  let index = lines.findIndex((l) => l.trim() === needle);
  if (index === -1 && needle.length >= MIN_CONTAINS_NEEDLE) index = lines.findIndex((l) => l.includes(needle));
  if (index === -1) return void 0;
  const from = Math.max(0, index - EXCERPT_RADIUS);
  const to = Math.min(lines.length, index + EXCERPT_RADIUS + 1);
  return { line: index + 1, excerpt: numberedLines(lines, from, to) };
}
function applyStringEdit(content, oldString, newString, replaceAll = false) {
  if (typeof oldString !== "string" || oldString.length === 0) {
    return { ok: false, error: "oldString is required" };
  }
  const bom = content.charCodeAt(0) === BOM_CHAR_CODE ? String.fromCharCode(BOM_CHAR_CODE) : "";
  if (bom) {
    const inner = applyStringEdit(content.slice(1), oldString, newString, replaceAll);
    return inner.ok && inner.content !== void 0 ? { ...inner, content: bom + inner.content } : inner;
  }
  const match = matchEdit(content, oldString, newString, replaceAll, dominantEol(content));
  if (match && "ambiguous" in match) {
    return {
      ok: false,
      error: "oldString is not unique; add more surrounding context or set replaceAll",
      matchCount: match.matchCount
    };
  }
  if (match) {
    const parts = [];
    let from = 0;
    for (const { start, end, text } of match.splices) {
      parts.push(content.slice(from, start), text);
      from = end;
    }
    parts.push(content.slice(from));
    const next = parts.join("");
    const first = match.splices[0];
    const region = regionAt(content, first.start, first.text);
    return { ok: true, content: next, replaced: match.splices.length, region, excerpt: excerptAfterEdit(next, region), matchedBy: match.tier };
  }
  const nearest = findNearest(content, oldString);
  return {
    ok: false,
    error: "oldString not found in file \u2014 read_file and copy the exact text (including indentation)",
    ...nearest ? { nearest } : {}
  };
}
function editedFilesOf(toolName, args) {
  const entries = callWriteEntriesOf(args);
  const top = entries[0] ?? null;
  const out = [];
  if (toolName === "edit_file") {
    for (const e of entries) {
      if (!e.path) continue;
      if (e.before !== void 0 || e.after !== void 0) {
        out.push({ path: e.path, ...e.before !== void 0 ? { before: e.before } : {}, ...e.after !== void 0 ? { after: e.after } : {} });
      } else if (e.batched) {
        out.push({ path: e.path });
      }
    }
  } else if (toolName === "write_file" && top?.path) {
    out.push({ path: top.path, ...top.content !== void 0 ? { after: top.content } : {} });
  }
  if (out.length === 0 && top?.path) out.push({ path: top.path });
  return out;
}
function editedPathsOf(toolName, args) {
  return [...new Set(editedFilesOf(toolName, args).map((f) => f.path))];
}
var EDIT_BATCH_MAX = 20;
function entryProblem(e) {
  if (typeof e.path !== "string" || e.path.trim() === "") return "path is required";
  if (typeof e.old_string !== "string" || e.old_string.length === 0) return "old_string is required";
  if (typeof e.new_string !== "string") return "new_string is required";
  return null;
}
function planBatchEdits(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return { edits: [], error: "edits must be a non-empty array" };
  if (raw.length > EDIT_BATCH_MAX) return { edits: [], error: `edits takes at most ${EDIT_BATCH_MAX} edits per call \u2014 split the rest into another edit_file` };
  const edits = raw;
  for (let i = 0; i < edits.length; i += 1) {
    const problem = entryProblem(edits[i]);
    if (problem) return { edits: [], error: `edit ${i + 1} (${edits[i].path ?? "?"}): ${problem}`, invalidAt: i };
  }
  return { edits };
}
async function applyBatchEdits(plan, io) {
  if (plan.error || plan.invalidAt !== void 0) {
    return { ok: false, files: [{ path: "", ok: false, error: plan.error ?? "invalid edits" }] };
  }
  const overlay = /* @__PURE__ */ new Map();
  const outcomes = [];
  for (let i = 0; i < plan.edits.length; i += 1) {
    const e = plan.edits[i];
    const base = overlay.has(e.path) ? overlay.get(e.path) : await io.read(e.path) ?? null;
    if (base === null || base === void 0) {
      return { ok: false, files: [...outcomes, { path: e.path, ok: false, error: `edit ${i + 1}: file not found \u2014 ${e.path}` }] };
    }
    const r = applyStringEdit(overlay.get(e.path) ?? base, e.old_string, e.new_string, e.replace_all === true);
    if (!r.ok || r.content == null) {
      return {
        ok: false,
        files: [...outcomes, { path: e.path, ok: false, error: `edit ${i + 1} (${e.path}): ${r.error ?? "did not match"}`, ...r.nearest ? { nearest: r.nearest } : {} }]
      };
    }
    overlay.set(e.path, r.content);
    outcomes.push({
      path: e.path,
      ok: true,
      content: r.content,
      ...r.replaced != null ? { replaced: r.replaced } : {},
      ...r.region ? { region: r.region } : {},
      ...r.excerpt ? { excerpt: r.excerpt } : {},
      ...r.matchedBy && r.matchedBy !== "exact" ? { matchedBy: r.matchedBy } : {}
    });
  }
  const written = /* @__PURE__ */ new Set();
  for (const o of outcomes) {
    if (written.has(o.path)) continue;
    written.add(o.path);
    await io.write(o.path, overlay.get(o.path));
  }
  return { ok: true, files: outcomes.map(({ content: _c, ...rest }) => rest) };
}

// ../packages/code/src/parse/expressionKeywords.ts
var EXPRESSION_KEYWORDS = /* @__PURE__ */ new Set([
  "return",
  "yield",
  "await",
  "case",
  "else",
  "in",
  "of",
  "typeof",
  "void",
  "throw",
  "do"
]);
var OPERATOR_KEYWORDS = /* @__PURE__ */ new Set(["instanceof", "new", "delete"]);
var EXPRESSION_OR_OPERATOR_KEYWORDS = /* @__PURE__ */ new Set([...EXPRESSION_KEYWORDS, ...OPERATOR_KEYWORDS]);

// ../packages/code/src/edit/editBalance.ts
var LEXED_EXTENSIONS = /* @__PURE__ */ new Set([
  "js",
  "jsx",
  "ts",
  "tsx",
  "mjs",
  "cjs",
  "mts",
  "cts",
  "json",
  "jsonc"
]);
var JSX_EXTENSIONS = /* @__PURE__ */ new Set(["jsx", "tsx"]);
var ZERO = Object.freeze({ curly: 0, paren: 0, square: 0 });
var WORD_START = /[A-Za-z_$]/;
var WORD_CHAR = /[\w$]/;
var JSX_NAME = /^[A-Za-z_$][\w$.:-]*/;
function extensionOf(ext) {
  const dot = ext.lastIndexOf(".");
  return (dot >= 0 ? ext.slice(dot + 1) : ext).toLowerCase();
}
function bracketBalance(text, options = {}) {
  const jsx = options.jsx === true;
  const out = { curly: 0, paren: 0, square: 0 };
  const n = text.length;
  let i = 0;
  let expr = true;
  const skipQuoted = (quote, multiline) => {
    i += 1;
    while (i < n && text[i] !== quote && (multiline || text[i] !== "\n")) i += !multiline && text[i] === "\\" ? 2 : 1;
    i += 1;
  };
  const tryRegex = () => {
    let j = i + 1;
    let inClass = false;
    while (j < n) {
      const c = text[j];
      if (c === "\n") return false;
      if (c === "\\") {
        j += 2;
        continue;
      }
      if (c === "[") inClass = true;
      else if (c === "]") inClass = false;
      else if (c === "/" && !inClass) {
        j += 1;
        while (j < n && /[a-z]/i.test(text[j])) j += 1;
        i = j;
        return true;
      }
      j += 1;
    }
    return false;
  };
  const container = () => {
    out.curly += 1;
    i += 1;
    code(true);
    if (text[i] === "}") {
      out.curly -= 1;
      i += 1;
    }
  };
  const skipSpace = () => {
    while (i < n && /\s/.test(text[i])) i += 1;
  };
  const jsxChildren = () => {
    while (i < n) {
      const c = text[i];
      if (c === "{") {
        container();
        continue;
      }
      if (c === "<") {
        if (text[i + 1] === "/") {
          const end = text.indexOf(">", i);
          i = end < 0 ? n : end + 1;
          return;
        }
        if (tryJsxElement()) continue;
      }
      i += 1;
    }
  };
  const tryJsxElement = () => {
    const start = i;
    i += 1;
    if (text[i] === ">") {
      i += 1;
      jsxChildren();
      return true;
    }
    const name = JSX_NAME.exec(text.slice(i, i + 200));
    if (!name) {
      i = start;
      return false;
    }
    i += name[0].length;
    let first = true;
    while (i < n) {
      skipSpace();
      if (i >= n) return true;
      const c = text[i];
      if (c === "/" && text[i + 1] === ">") {
        i += 2;
        return true;
      }
      if (c === ">") {
        i += 1;
        jsxChildren();
        return true;
      }
      if (c === "{") {
        container();
        first = false;
        continue;
      }
      const attr = JSX_NAME.exec(text.slice(i, i + 200));
      if (!attr || first && attr[0] === "extends") {
        i = start;
        return false;
      }
      first = false;
      i += attr[0].length;
      skipSpace();
      if (text[i] !== "=") continue;
      i += 1;
      skipSpace();
      if (text[i] === '"' || text[i] === "'") skipQuoted(text[i], true);
      else if (text[i] === "{") container();
    }
    return true;
  };
  function code(nested) {
    let depth = 0;
    while (i < n) {
      const ch = text[i];
      const next = text[i + 1];
      if (ch === "\n") {
        expr = true;
        i += 1;
        continue;
      }
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }
      if (ch === "/" && next === "/") {
        const end = text.indexOf("\n", i);
        i = end < 0 ? n : end;
        continue;
      }
      if (ch === "/" && next === "*") {
        const end = text.indexOf("*/", i + 2);
        i = end < 0 ? n : end + 2;
        continue;
      }
      if (ch === "/" && expr && tryRegex()) {
        expr = false;
        continue;
      }
      if (ch === '"' || ch === "'") {
        skipQuoted(ch, false);
        expr = false;
        continue;
      }
      if (ch === "`") {
        i += 1;
        template();
        expr = false;
        continue;
      }
      if (ch === "<" && jsx && expr && tryJsxElement()) {
        expr = false;
        continue;
      }
      if (WORD_START.test(ch) || /\d/.test(ch)) {
        const start = i;
        while (i < n && WORD_CHAR.test(text[i])) i += 1;
        expr = EXPRESSION_OR_OPERATOR_KEYWORDS.has(text.slice(start, i));
        continue;
      }
      if (ch === "{") {
        out.curly += 1;
        depth += 1;
        expr = true;
      } else if (ch === "}") {
        if (nested && depth === 0) return;
        out.curly -= 1;
        if (depth > 0) depth -= 1;
        expr = true;
      } else if (ch === "(" || ch === "[") {
        out[ch === "(" ? "paren" : "square"] += 1;
        expr = true;
      } else if (ch === ")" || ch === "]") {
        out[ch === ")" ? "paren" : "square"] -= 1;
        expr = false;
      } else expr = ch !== ".";
      i += 1;
    }
  }
  function template() {
    while (i < n) {
      const ch = text[i];
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === "`") {
        i += 1;
        return;
      }
      if (ch === "$" && text[i + 1] === "{") {
        i += 2;
        expr = true;
        code(true);
        if (text[i] === "}") i += 1;
        continue;
      }
      i += 1;
    }
  }
  code(false);
  return out;
}
function bracketDelta(before, after, ext) {
  const e = extensionOf(ext);
  if (!LEXED_EXTENSIONS.has(e)) return { ...ZERO };
  const options = { jsx: JSX_EXTENSIONS.has(e) };
  const b = bracketBalance(before, options);
  const a = bracketBalance(after, options);
  return { curly: a.curly - b.curly, paren: a.paren - b.paren, square: a.square - b.square };
}
function changesBalance(delta) {
  return delta.curly !== 0 || delta.paren !== 0 || delta.square !== 0;
}
function describeBracketDelta(d, style = "name") {
  const glyph = { curly: "`{}`", paren: "`()`", square: "`[]`" };
  return ["curly", "paren", "square"].filter((k) => d[k] !== 0).map((k) => `${style === "glyph" ? glyph[k] : k} ${d[k] > 0 ? "+" : ""}${d[k]}`).join(style === "glyph" ? ", " : " \xB7 ");
}

// src/runFindings/detectors/bracketBreak.ts
function bracketBreak(view) {
  const out = [];
  for (const c of view.calls) {
    if (!c.write) continue;
    for (const r of editedFilesOf(c.name, c.args)) {
      if (r.before === void 0 || r.after === void 0) continue;
      const delta = bracketDelta(r.before, r.after, r.path);
      if (!changesBalance(delta)) continue;
      out.push(finding(
        "bracket_break",
        "error",
        { path: r.path, delta: describeBracketDelta(delta) },
        [callEvidence(c, r.path, r.after)]
      ));
    }
  }
  return out;
}

// src/runFindings/detectors/editChurn.ts
function editChurn(view) {
  return fileLedger(view).filter((f) => f.writes >= RUN_FINDING_POLICY.editChurnWrites).map((f) => finding(
    "edit_churn",
    "warn",
    { path: f.path, writes: f.writes },
    view.calls.filter((c) => c.paths.includes(f.path)).map((c) => callEvidence(c, f.path))
  ));
}

// ../packages/local-first/src/platformRoutes.ts
var PLATFORM_ROUTE_RULES = Object.freeze([
  { path: "/api/auth", match: "contains", capability: "authenticate", note: "token exchange and session" },
  { path: "/api/vscode/tenants/*/token", capability: "authenticate", note: "the editor's tenant token exchange" },
  { path: "/chat/completions", match: "contains", capability: "gateway-inference", content: true, note: "a gateway completion \u2014 the prompt" },
  { path: "/api/brain/stream", capability: "gateway-inference", content: true, note: "the Brain's streamed turn \u2014 the prompt" },
  { path: "/llm/v1/models", capability: "connected-feature", note: "the model catalog" },
  { path: "/api/llm/models", capability: "connected-feature", note: "the model catalog" },
  { path: "/api/limbic/block", capability: "connected-feature", content: true, note: "personality block \u2014 once per session; the per-turn affect is appraised on the device" },
  { path: "/api/limbic", match: "prefix", capability: "connected-feature", content: true, note: "the personality / affect store" },
  { path: "/api/projects/*/evermind/recall", capability: "connected-feature", content: true, note: "memory recall \u2014 a read that sends the prompt" },
  { path: "/api/projects/*/evermind", match: "contains", capability: "connected-feature", content: true, note: "a project's Evermind memory" },
  { path: "/api/evermind", match: "contains", capability: "connected-feature", content: true, note: "Evermind memory" },
  { path: "/api/sync", match: "prefix", capability: "synchronize", content: true, note: "the local-first sync transport \u2014 the records themselves" },
  // PRD 36: a signed-in editor BINDS its local chat to a server chat so the chat's
  // tickets, usage and memory land on it. The bind sends a title and a project — never
  // the transcript (that is `/messages`, below, and the sync transport above).
  { path: "/api/brain/chats", capability: "connected-feature", note: "binding a chat to the account \u2014 its title and project only" },
  { path: "/api/brain/chats/*/messages", content: true, note: "a Brain chat's transcript" },
  { path: "/api/chats/*/messages", content: true, note: "a chat's transcript" },
  { path: "/api/brain/upload", content: true, note: "an uploaded file" },
  { path: "/api/brain/fetch-url", content: true, note: "a page fetched for the Brain \u2014 the URL the person gave" },
  { path: "/product-report", match: "suffix", content: true, note: "an error report \u2014 what was on screen" },
  // Sockets that carry the person's content (an upgrade is a GET, so these keep the
  // read default): live canvas sync, rooms and meetings, an execution's stream, an
  // agent host's chat. A socket that only says "something changed" is not tagged.
  { path: "/api/creation-sessions/*/ws", content: true, note: "a canvas session's live sync" },
  { path: "/api/guest/rooms/*/ws", content: true, note: "a guest room's shared transcript and meeting" },
  { path: "/api/agile/ceremonies/rooms/*/ws", content: true, note: "a ceremony room's live conversation" },
  { path: "/api/meetings/rooms/*/ws", content: true, note: "a meeting room's signalling" },
  { path: "/api/runtime/executions/*/stream", content: true, note: "an execution's live stream \u2014 messages, tool results, file changes" },
  { path: "/api/agent-hosts/*/ws", content: true, note: "an agent host's chat" },
  { path: "/api/guest/research", match: "prefix", content: true, note: "a guest canvas's research call \u2014 the query" },
  { path: "/api/guest/career", match: "prefix", content: true, note: "a guest canvas's career tool \u2014 the r\xE9sum\xE9 / job text" },
  { path: "/search", match: "suffix", capability: "connected-feature", note: "a search \u2014 a read" },
  { path: "/api/dashboards/query", capability: "connected-feature", note: "a dashboard query \u2014 a read" },
  { path: "/api/data-sources/*/query", capability: "connected-feature", note: "a data-source query \u2014 a read" },
  { path: "/api/vscode/connect", capability: "connected-feature", content: true, note: "editor presence includes machine identity" },
  { path: "/api/vscode/tasks", capability: "connected-feature", content: true, note: "the editor assignment list" },
  { path: "/api/runtime/attention", capability: "connected-feature", content: true, note: "workspace execution and input requests" }
]);

// ../packages/local-first/src/policy.ts
var LOCAL_FIRST_POLICY = Object.freeze({
  synchronize: false,
  gatewayInference: false,
  connectedFeatures: false,
  authenticate: false,
  modelDownloads: false,
  directProviders: false,
  externalMcp: false,
  gitRemotes: false
});

// ../packages/code/src/hash/fnv.ts
var FNV_OFFSET_BASIS = 2166136261;
var FNV_PRIME = 16777619;
function fnv1a32(text, seed = FNV_OFFSET_BASIS) {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

// ../packages/local-first/src/records.ts
var CANVAS_ENTITY_TYPES = [
  "canvas-board",
  "canvas-object",
  "canvas-edge",
  "canvas-timeline",
  "canvas-media"
];

// ../packages/local-first/src/payloadHash.ts
function hashPayload(payload) {
  const text = JSON.stringify(payload) ?? "null";
  return `fnv1a:${fnv1a32(text).toString(16).padStart(8, "0")}`;
}

// ../packages/local-first/src/recordPayloadMarker.ts
var NULL_PAYLOAD_HASH = hashPayload(null);

// ../packages/local-first/src/creationDestination.ts
var LOCAL_CREATE_PATHS = Object.freeze([
  Object.freeze({
    id: "localWork.createProject",
    module: "localWork.ts",
    entry: "createLocalWork(store).createProject",
    writes: Object.freeze(["project"])
  }),
  Object.freeze({
    id: "localWork.createTicket",
    module: "localWork.ts",
    entry: "createLocalWork(store).createTicket",
    writes: Object.freeze(["ticket"])
  }),
  Object.freeze({
    id: "transactionalRecord.commit",
    module: "transactionalRecord.ts",
    entry: "createTransactionalRecordStore(options).commit",
    writes: Object.freeze(["project", "ticket", "chat", "audit-run", "execution"])
  }),
  Object.freeze({
    id: "hostChatRecord.ensureChat",
    module: "hostChatRecord.ts",
    entry: "createHostChatLog(store).appendTurn/appendRun/appendStep/appendApproval",
    writes: Object.freeze(["chat"])
  }),
  Object.freeze({
    id: "hostChatRecord.appendRun",
    module: "hostChatRecord.ts",
    entry: "createHostChatLog(store).appendRun",
    writes: Object.freeze(["execution"])
  }),
  Object.freeze({
    id: "localAudit.createLocalAuditFinding",
    module: "localAudit.ts",
    entry: "createLocalAuditFinding(store, input)",
    writes: Object.freeze(["audit-finding"])
  }),
  Object.freeze({
    id: "factProvenance.remember",
    module: "factProvenance.ts",
    entry: "createFactStore(store).remember",
    writes: Object.freeze(["memory-fact"])
  })
]);

// ../packages/local-first/src/dependencyGraph.ts
var KNOWN_TYPES = /* @__PURE__ */ new Set([
  "project",
  "ticket",
  "chat",
  "message",
  "execution",
  "step",
  "approval",
  "audit-definition",
  "audit-run",
  "audit-finding",
  "change-set",
  "memory-fact",
  "attachment-manifest",
  "policy-snapshot",
  "remediation",
  "usage",
  "run-outcome",
  "chat-ticket-link",
  "run-delta",
  "project-memory-fact",
  ...CANVAS_ENTITY_TYPES
]);

// ../packages/local-first/src/tombstone.ts
var RESNAPSHOT = Object.freeze({ action: "resnapshot" });

// ../packages/local-first/src/inferenceMode.ts
var INFERENCE_MODES = Object.freeze(["hybrid", "local-only", "specific"]);

// ../packages/local-first/src/domainToolClass.ts
var LOCAL_DOMAIN_TOOL_NAMES = Object.freeze([
  "project-create",
  "project-update",
  "project-move",
  "project-archive",
  "ticket-create",
  "ticket-update",
  "ticket-move",
  "ticket-archive",
  "ticket-delete",
  "memory-recall",
  "local-memory-recall",
  "audit-finding",
  "local-audit-finding"
]);
var CONNECTED_ONLY_DOMAIN_TOOL_NAMES = Object.freeze([
  "cloud-execution",
  "meeting-join",
  "remote-session-read"
]);
var LOCAL = new Set(LOCAL_DOMAIN_TOOL_NAMES);
var CONNECTED = new Set(CONNECTED_ONLY_DOMAIN_TOOL_NAMES);
var LOCAL_CLASS = Object.freeze({ mode: "local" });
var CONNECTED_CLASS = Object.freeze({ mode: "connected-only" });
var UNKNOWN_CLASS = Object.freeze({ mode: "unknown" });

// ../packages/local-first/src/journalCodec.ts
var MAGIC_BYTES = 5;
var JOURNAL_HEADER_BYTES = MAGIC_BYTES + 8;
var RESET_PREFIX = new TextEncoder().encode('{"reset":true');
var TABLES = (() => {
  const tables = new Int32Array(8 * 256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? c >>> 1 ^ 3988292384 : c >>> 1;
    tables[n] = c;
  }
  for (let n = 0; n < 256; n += 1) {
    let c = tables[n];
    for (let k = 1; k < 8; k += 1) {
      c = tables[c & 255] ^ c >>> 8;
      tables[k * 256 + n] = c;
    }
  }
  return tables;
})();

// ../packages/local-first/src/journalCompaction.ts
var DEFAULT_JOURNAL_COMPACTION = Object.freeze({
  maxFrames: 8192,
  maxBytes: 64 * 1024 * 1024
});
var DEFAULT_COMPACTION_FRAME = Object.freeze({
  maxBytes: 256 * 1024,
  maxRows: 500
});
var encoder = new TextEncoder();

// ../packages/local-first/src/holdLimits.ts
var SYNC_EVENT_RETENTION_DAYS = 90;
var DAY_MS = 24 * 60 * 60 * 1e3;
var HOLD_MAX_AGE_MS = 7 * DAY_MS;
var DEPENDENCY_PENDING_MAX_AGE_MS = SYNC_EVENT_RETENTION_DAYS * DAY_MS;
var HOLD_BACKOFF_CAP_MS = 60 * 60 * 1e3;

// ../packages/local-first/src/syncLease.ts
var DEFAULT_COORDINATOR_WORK_TIMEOUT_MS = 5 * 6e4;

// ../packages/local-first/src/redaction.ts
var INDEXEDDB_REDACTED_KEYS = [
  "token",
  "password",
  "authorization",
  "cookie",
  "apikey",
  "clientsecret"
];
var INDEXEDDB_REDACTION_RULE = `Only exportForUploadOrLog() output may be uploaded or logged. It strips every secret-shaped key at every depth \u2014 a key whose lowercase name is one of ${INDEXEDDB_REDACTED_KEYS.join(", ")} or contains token, secret, password, authorization, cookie, or apikey \u2014 so accessToken, client_secret and sessionCookie are stripped too. The strip is recursive through arrays and nested objects, the input is not mutated, and a dropped key is absent rather than blanked. export() is the unfiltered local record and must not leave the device.`;

// ../packages/local-first/src/httpSyncTransport.ts
var MAX_RETRY_AFTER_MS = 60 * 60 * 1e3;

// ../packages/local-first/src/applyServerCursor.ts
var RESNAPSHOT2 = Object.freeze({ resnapshotRequired: true });

// src/ticketToolVocabulary.ts
var SERVER_TICKET_CREATE_TOOL = "builtin_tasks_create";
var LOCAL_TICKET_CREATE_LABEL = /ticket[-_.]create/i;
var TICKET_WRITE_TOOL = new RegExp(
  `(tasks|objectives|key_results|initiatives|portfolios|specs|roadmap)[._]create|chats[._]link_ticket|tickets[._]from_delta|${LOCAL_TICKET_CREATE_LABEL.source}`,
  "i"
);
function isTicketWriteTool(label) {
  return TICKET_WRITE_TOOL.test(label);
}
var SERVER = Object.freeze({
  createTool: SERVER_TICKET_CREATE_TOOL,
  local: false,
  kanbanScoping: true,
  createName: SERVER_TICKET_CREATE_TOOL
});
function isLocalTicketCreateLabel(label) {
  return LOCAL_TICKET_CREATE_LABEL.test(label);
}

// src/runFindings/detectors/filedThenInline.ts
function filedThenInline(view) {
  const { staffing } = view;
  if (staffing.ticketsCreated === 0 || staffing.dispatched > 0 || staffing.personaSubagents.some((p) => p.ok)) return [];
  const filed = view.calls.filter((c) => c.ok && isTicketWriteTool(c.name));
  const last = filed[filed.length - 1];
  if (!last) return [];
  const inline = view.calls.find((c) => c.write && c.step > last.step);
  if (!inline) return [];
  return [finding("filed_then_inline", "info", { tickets: staffing.ticketsCreated }, [
    ...filed.map((c) => callEvidence(c, void 0, typeof c.args.title === "string" ? c.args.title : void 0)),
    callEvidence(inline, inline.paths[0])
  ])];
}

// src/composingActivity.ts
function utf8ByteLength(text) {
  if (!text) return 0;
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text).length;
  let bytes = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    bytes += cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
  }
  return bytes;
}

// ../packages/agent-tools/src/modelRoles.ts
var MODEL_ROLES = ["plan", "code", "review", "verify", "explore", "chat", "utility"];
var MODEL_ROLE_DESCRIPTIONS = {
  plan: "Deciding \u2014 choosing an approach, breaking work down, sequencing it. Produces a decision, not code.",
  code: "Writing or editing code or files. Only when the child must CHANGE something; reading and reporting is never code.",
  review: "Judging \u2014 auditing, comparing, aligning or reconciling one thing against another (tickets vs roadmap, a diff vs its spec, a plan vs the code) and saying what is wrong or missing.",
  verify: "Mechanical checks \u2014 building, compiling, running tests and reading their output.",
  explore: "Locating and summarising \u2014 finding where something lives, bulk-reading pages or files and reporting what is there, without judging it.",
  chat: "A conversational answer with no task-shaped work behind it.",
  utility: "Small, mechanical, low-stakes work \u2014 formatting, extraction, a lookup."
};
var MISSING_ROLE_ERROR = `role is required \u2014 say what kind of work the child does so it is routed to a model suited to it: ${MODEL_ROLES.join(" | ")}. Auditing, comparing or aligning is review; locating or bulk-reading and summarising is explore; deciding is plan; code is only for a child that must change files.`;
var ROLE_SET = new Set(MODEL_ROLES);
function isModelRole(value) {
  return typeof value === "string" && ROLE_SET.has(value);
}
function requiredDelegationRole(raw) {
  const role = typeof raw === "string" ? raw.trim().toLowerCase() : raw;
  return isModelRole(role) ? role : null;
}

// ../packages/agent-tools/src/agentRoleManifest.ts
var PATH_RESOURCES = "resources";
var PATH_MAX_DEPTH = `${PATH_RESOURCES}.maxDepth`;

// ../packages/code/src/walk/skipDirs.ts
var VCS_DIRS = [".git", ".hg", ".svn"];
var DEPENDENCY_DIRS = ["node_modules", ".pnpm-store", ".venv", "venv", ".tox", "__pycache__"];
var DEPENDENCY_AND_VCS_DIRS = /* @__PURE__ */ new Set([...VCS_DIRS, ...DEPENDENCY_DIRS]);
var OUTPUT_DIRS = /* @__PURE__ */ new Set([
  ...DEPENDENCY_AND_VCS_DIRS,
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".wrangler",
  ".output",
  ".gradle",
  "dist",
  "build",
  "out",
  ".cache",
  ".turbo",
  ".vercel",
  "coverage",
  ".vscode-test"
]);
var WORKSPACE_SKIP_DIRS = /* @__PURE__ */ new Set([...OUTPUT_DIRS, "vendor", "target", ".idea"]);
function isInSkippedDir(path, isSkipped = (name) => WORKSPACE_SKIP_DIRS.has(name)) {
  const segments = path.split(/[\\/]+/);
  for (let i = 0; i < segments.length - 1; i++) if (isSkipped((segments[i] ?? "").toLowerCase())) return true;
  return false;
}
var VCS_METADATA_NAMES = new Set(VCS_DIRS);

// ../packages/agent-tools/src/writeScope.ts
function norm(path) {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}
function isAbs(path) {
  return path.startsWith("/") || /^[A-Za-z]:\//.test(norm(path));
}
function hasParent(path) {
  return norm(path).split("/").includes("..");
}
function join(root, rel2) {
  const base = norm(root);
  const rest = norm(rel2).replace(/^\.\//, "");
  return rest ? `${base}/${rest}` : base;
}
function resolveScope(entry, paths2) {
  if (entry.key === "root") return norm(paths2.root);
  const base = norm(paths2[entry.key]);
  const sub = entry.sub?.replace(/^[/\\]+|[/\\]+$/g, "");
  if (!sub || hasParent(sub)) return base;
  return `${base}/${norm(sub)}`;
}
function within(folder, target2, workspaceRoot) {
  const folderNorm = norm(folder);
  const root = norm(workspaceRoot);
  const raw = norm(target2).replace(/^\.\//, "");
  const abs = isAbs(raw) ? raw : join(root, raw);
  if (abs === folderNorm || abs.startsWith(`${folderNorm}/`)) return true;
  const folderRel = folderNorm.startsWith(`${root}/`) ? folderNorm.slice(root.length + 1) : folderNorm;
  if (raw === folderRel || raw.startsWith(`${folderRel}/`)) return true;
  const withoutDot = folderRel.replace(/^\.builderforce\//, "");
  return raw === withoutDot || raw.startsWith(`${withoutDot}/`);
}
function describe(entry) {
  if (entry.key === "root") return "the workspace root";
  return entry.sub ? `${entry.key}/${entry.sub}` : entry.key;
}
function writeAllowed(scope, paths2, target2, roleName) {
  if (scope === void 0) return { allowed: true };
  if (!target2.trim() || hasParent(target2)) {
    return { allowed: false, reason: `${roleName} may not write a path that leaves its scope` };
  }
  const folders = scope.map((entry) => resolveScope(entry, paths2));
  if (folders.some((folder) => within(folder, target2, paths2.root))) return { allowed: true };
  const where = scope.map(describe).join(" or ");
  return { allowed: false, reason: `${roleName} may only write under ${where}` };
}

// ../packages/agent-tools/src/gzipText.ts
async function readGzipText(bytes) {
  const stream = new DecompressionStream("gzip");
  const writer = stream.writable.getWriter();
  await writer.write(bytes);
  await writer.close();
  const decoded = await new Response(stream.readable).arrayBuffer();
  return new TextDecoder().decode(decoded);
}
function latin1Bytes(content) {
  const bytes = new Uint8Array(content.length);
  for (let i = 0; i < content.length; i++) bytes[i] = content.charCodeAt(i) & 255;
  return bytes;
}
function isGzipPath(path) {
  return path.toLowerCase().endsWith(".gz");
}

// ../packages/agent-tools/src/jsonKeyRead.ts
var JSON_KEY_READ_MAX_CHARS = 12e3;
var MAX_LISTED_KEYS = 60;
function keysOf(value) {
  return value !== null && typeof value === "object" ? Object.keys(value) : [];
}
function readJsonKey(text, key) {
  let root;
  try {
    root = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return { ok: false, error: "the file is not valid JSON, so `key` cannot be used \u2014 read it by line window instead" };
  }
  const segments = key.split(".").filter((s) => s.length > 0);
  if (segments.length === 0) return { ok: false, error: '`key` is empty \u2014 name a dot path such as "admin.visitorFlow"' };
  let node = root;
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const container = node !== null && typeof node === "object" ? node : null;
    if (!container || !Object.prototype.hasOwnProperty.call(container, segment)) {
      const at = segments.slice(0, i).join(".") || "(root)";
      return {
        ok: false,
        error: `key "${segments.slice(0, i + 1).join(".")}" not found \u2014 ${at} has no "${segment}"`,
        availableKeys: keysOf(node).slice(0, MAX_LISTED_KEYS)
      };
    }
    node = container[segment];
  }
  const content = JSON.stringify(node, null, 2) ?? "null";
  if (content.length <= JSON_KEY_READ_MAX_CHARS) return { ok: true, key: segments.join("."), content };
  return { ok: true, key: segments.join("."), tooLarge: true, size: content.length, childKeys: keysOf(node).slice(0, MAX_LISTED_KEYS) };
}

// ../packages/agent-tools/src/tool.ts
function defineTool(def) {
  return {
    name: def.name,
    requires: def.requires ?? [],
    schema: {
      type: "function",
      function: { name: def.name, description: def.description, parameters: def.parameters }
    },
    execute: def.execute
  };
}

// ../packages/agent-tools/src/toolAliases.ts
var TOOL_NAME_ALIASES = {
  list_dir: "list_files",
  listdir: "list_files",
  list_directory: "list_files",
  list_directories: "list_files",
  ls_dir: "list_files",
  // Shell / terminal
  bash: "run_command",
  shell: "run_command",
  run_terminal_cmd: "run_command",
  execute_command: "run_command",
  run_shell_command: "run_command",
  // Search
  grep: "search_code",
  codebase_search: "search_code",
  search_files: "search_code",
  find_files: "list_files",
  glob_file_search: "list_files",
  // Edit / write
  str_replace: "edit_file",
  search_replace: "edit_file",
  // NOT apply_patch: it carries patch syntax, edit_file is a unique-string replace - an unknown name gets the normal unknown-tool error.
  write_to_file: "write_file",
  create_file: "write_file",
  delete: "delete_file",
  // DEPRECATED rename (CIX-G017): `knowledge.search` searched SOPs/docs, not code, and is now `docs.search`. Persisted
  // callers and Brain conversation pins still name it; `resolveAdvertisedToolName` reads this table as its last tier.
  knowledge_search: "docs_search",
  builtin_knowledge_search: "builtin_docs_search"
};
function normalizeToolName(name) {
  return name.trim().toLowerCase();
}
var WORKSPACE_INSPECTION_TOOLS = [
  "read_file",
  "list_files",
  "search_code",
  "find_symbol",
  "file_outline"
];
var WORKSPACE_CODE_WRITE_TOOLS = ["write_file", "edit_file", "delete_file"];
var NATIVE_FILE_WRITE_TOOLS = ["write", "edit", "apply_patch"];
var NATIVE_FILE_TOOLS = ["read", ...NATIVE_FILE_WRITE_TOOLS];
function resolveToolAlias(name) {
  const key = name.trim().toLowerCase();
  return TOOL_NAME_ALIASES[key] ?? name;
}

// ../packages/agent-tools/src/registry.ts
function schemaForCapabilities(def, caps) {
  if (!def.describeFor) return def.schema;
  return { ...def.schema, function: { ...def.schema.function, description: def.describeFor(caps) } };
}
var ToolRegistry = class {
  tools = /* @__PURE__ */ new Map();
  constructor(defs = []) {
    for (const d of defs) this.register(d);
  }
  /** Register a tool. Throws on a duplicate name so two tools can't silently shadow. */
  register(def) {
    if (this.tools.has(def.name)) throw new Error(`duplicate tool '${def.name}'`);
    this.tools.set(def.name, def);
    return this;
  }
  has(name) {
    return this.tools.has(name);
  }
  get(name) {
    return this.tools.get(name);
  }
  /** True when `provider` advertises every capability `def` requires. */
  satisfies(def, caps) {
    return def.requires.every((c) => caps.has(c));
  }
  /** The tool definitions runnable under a raw capability set, in registration order. */
  toolsForCapabilities(caps) {
    return [...this.tools.values()].filter((d) => this.satisfies(d, caps));
  }
  /** The tool definitions a surface can actually run, in registration order. */
  toolsFor(provider) {
    return this.toolsForCapabilities(provider.capabilities);
  }
  /** The OpenAI-schema array for a raw capability set (schema-only surfaces, e.g. a
   *  container that runs its own loop and just needs the advertised schema). */
  schemasForCapabilities(caps) {
    return this.toolsForCapabilities(caps).map((d) => schemaForCapabilities(d, caps));
  }
  /** The OpenAI-schema array to send to the model for this surface. */
  schemasFor(provider) {
    return this.schemasForCapabilities(provider.capabilities);
  }
  /** Comma-separated tool names available to a surface — for the "unknown tool"
   *  error message so the model is told what it *can* call here. */
  availableNames(provider) {
    return this.toolsFor(provider).map((d) => d.name);
  }
  /**
   * Dispatch one tool call. Enforces capability gating at call time too (defense in
   * depth: a model can hallucinate a tool the surface didn't advertise), returning a
   * structured `ok:false` rather than throwing so the loop can feed it back.
   */
  async dispatch(name, args, ctx) {
    const resolved = resolveToolAlias(name);
    const def = this.tools.get(resolved);
    if (!def) {
      return {
        data: {
          ok: false,
          error: `unknown tool '${name}'. Available tools: ${this.availableNames(ctx.caps).join(", ")}.`
        }
      };
    }
    if (!this.satisfies(def, ctx.caps.capabilities)) {
      return {
        data: {
          ok: false,
          error: `tool '${resolved}' is not available on this surface (missing capability: ${def.requires.filter((c) => !ctx.caps.capabilities.has(c)).join(", ")}).`
        }
      };
    }
    return def.execute(args, ctx);
  }
};

// ../packages/agent-tools/src/tool-side-effect.ts
var TOOL_SIDE_EFFECT = {
  // ── CORE_TOOLS (includes symbols, semantic, git) ──────────────────────────
  list_files: "read",
  search_code: "read",
  read_file: "read",
  find_symbol: "read",
  file_outline: "read",
  semantic_search: "read",
  repo_map: "read",
  read_compressed: "read",
  // Its answer cache under .builderforce/ is a cache, like the symbol index
  // find_symbol keeps there — no change the person would review.
  local_research: "read",
  code_dossier: "read",
  // Opens a panel; nothing in the working tree changes.
  visualizer_show: "read",
  // Shells out to the analyzers and writes their artifacts under
  // .builderforce/code-analysis/, so it is a working-tree write, not a read.
  analyze_codebase: "mutate",
  // Deterministic line counts over the tracked files; reads only.
  measure_code_size: "read",
  write_file: "mutate",
  edit_file: "mutate",
  delete_file: "mutate",
  run_checks: "verify",
  run_command: "mutate",
  // A background job's status is a read; stopping one kills processes.
  command_status: "read",
  // Filters an output already retained from an earlier run_command — runs nothing.
  output_filter: "read",
  command_stop: "mutate",
  git_status: "read",
  git_diff: "read",
  git_history: "read",
  git_sync_latest: "mutate",
  git_undo: "mutate",
  git_redo: "mutate",
  git_commit: "mutate",
  git_push: "mutate",
  open_pull_request: "mutate",
  git_cleanup_merged: "mutate",
  web_fetch: "read",
  web_search: "read",
  memory_recall: "read",
  memory_remember: "mutate",
  memory_forget: "mutate",
  workspace__memory_search: "read",
  workspace__memory_read: "read",
  claim_resource: "mutate",
  release_resource: "mutate",
  workspace_note: "mutate",
  workspace_read: "read",
  ask_human: "read",
  update_prd: "mutate",
  finish: "read",
  // ── SKILL_TOOLS ───────────────────────────────────────────────────────────
  skill_propose: "mutate",
  skill_list: "read",
  // ── SUBAGENT_TOOLS (includes live control verbs) ──────────────────────────
  spawn_agent: "mutate",
  spawn_agents: "mutate",
  wait_agents: "read",
  message_agent: "mutate",
  stop_agent: "mutate"
};
function toolSideEffect(name) {
  return Object.prototype.hasOwnProperty.call(TOOL_SIDE_EFFECT, name) ? TOOL_SIDE_EFFECT[name] : void 0;
}
function isProgressBookkeeping(name) {
  return name === "remember_fact" || name === "memory_remember";
}
var CONTROL_TOOL_NAMES = ["finish", "ask_human", "ask_user"];

// ../packages/agent-tools/src/gate-lowering.ts
var CONTROL = new Set(CONTROL_TOOL_NAMES);

// ../packages/agent-tools/src/stableStringify.ts
function stableStringify(value) {
  if (value === null || value === void 0) return "null";
  if (typeof value === "number" && !Number.isFinite(value)) return JSON.stringify(String(value));
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (value instanceof Error) {
    return stableStringify({ name: value.name, message: value.message, stack: value.stack });
  }
  if (value instanceof Uint8Array) {
    return stableStringify({ type: "Uint8Array", data: Array.from(value) });
  }
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const record3 = value;
  const keys = Object.keys(record3).filter((k) => record3[k] !== void 0).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(record3[k])}`).join(",")}}`;
}

// ../packages/agent-tools/src/workspace-memory-tools.ts
function number(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
var workspaceMemorySearchTool = defineTool({
  name: "workspace__memory_search",
  description: "Search this agent's Markdown workspace notes (.builderforce/MEMORY.md, .builderforce/memory/*.md and any configured session sources) for earlier work, decisions, preferences, or todos. Results include snippets, file paths and line ranges, with a ref for readable Markdown excerpts.",
  parameters: {
    type: "object",
    properties: { query: { type: "string" }, maxResults: { type: "number" }, minScore: { type: "number" } },
    required: ["query"]
  },
  requires: ["workspace.memory"],
  async execute(args, { caps }) {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (!query) return { data: { ok: false, error: "query required" } };
    return { data: await caps.workspaceMemory.search(query, {
      maxResults: number(args.maxResults),
      minScore: number(args.minScore)
    }) };
  }
});
var workspaceMemoryReadTool = defineTool({
  name: "workspace__memory_read",
  description: "Read the Markdown excerpt identified by a ref returned from workspace memory search. Results keep the original path for citations. Search again if the reference is unavailable.",
  parameters: {
    type: "object",
    properties: { ref: { type: "string" } },
    required: ["ref"]
  },
  requires: ["workspace.memory"],
  async execute(args, { caps }) {
    const ref2 = typeof args.ref === "string" ? args.ref.trim() : "";
    if (!ref2) return { data: { ok: false, error: "ref required" } };
    return { data: await caps.workspaceMemory.read(ref2) };
  }
});

// ../packages/agent-tools/src/fileWindow.ts
var READ_DEFAULT_LINE_LIMIT = 2e3;
function sliceFileLines(content, start, end) {
  const lines = content.split("\n");
  const selected = lines.slice(start, end);
  return { content: selected.join("\n"), totalLines: lines.length, returnedLines: selected.length };
}
function windowFileContent(content, opts) {
  const start = opts?.offset && opts.offset > 1 ? Math.floor(opts.offset) : 1;
  const limit = opts?.limit && opts.limit > 0 ? Math.floor(opts.limit) : READ_DEFAULT_LINE_LIMIT;
  const slice = sliceFileLines(content, start - 1, start - 1 + limit);
  const offset = Math.min(start, slice.totalLines + 1);
  const last = offset - 1 + slice.returnedLines;
  return { ...slice, offset, truncated: last < slice.totalLines };
}
function fileWindowNote(win) {
  if (!win.truncated) return void 0;
  const lastLine = win.offset + win.returnedLines - 1;
  return `Showing lines ${win.offset}\u2013${lastLine} of ${win.totalLines}. To continue, call read_file again with offset ${lastLine + 1}.`;
}

// ../packages/code/src/parse/symbolTypes.ts
var SYMBOL_KINDS = [
  "function",
  "method",
  "field",
  "class",
  "interface",
  "type",
  "enum",
  "const",
  "struct",
  "trait",
  "module",
  "table",
  "heading"
];
var MAX_SYMBOLS_PER_FILE = 400;

// ../packages/code/src/parse/extension.ts
function extensionOf2(path) {
  const base = path.slice(path.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

// ../packages/code/src/parse/codeMask.ts
var SHELL_EXTENSIONS = /* @__PURE__ */ new Set(["sh", "bash", "zsh", "ps1"]);
var isShellPath = (path) => SHELL_EXTENSIONS.has(extensionOf2(path));
function codeLanguageOf(path) {
  const known = symbolLanguageOf(path);
  if (known) return known;
  if (!isShellPath(path)) return void 0;
  return extensionOf2(path) === "ps1" ? "powershell" : "shell";
}
var PROSE_LANGUAGES = /* @__PURE__ */ new Set(["markdown"]);
function isCodeLanguage(language) {
  return language !== void 0 && !PROSE_LANGUAGES.has(language);
}
function commentFamilyOf(language) {
  return language === "python" || language === "ruby" || language === "shell" || language === "powershell" ? "hash" : "c";
}
var IDENT_START = /[A-Za-z_]/;
var IDENT_PART = /[A-Za-z0-9_]/;
var REGEX_AFTER_WORD = EXPRESSION_OR_OPERATOR_KEYWORDS;
var MAX_REGEX_WORD = 10;
function startsRegex(out) {
  let word = "";
  for (let c = out.length - 1; c >= 0; c--) {
    const chunk = out[c];
    for (let k = chunk.length - 1; k >= 0; k--) {
      const ch = chunk[k];
      if (word === "" && (ch === " " || ch === "	" || ch === "\n" || ch === "\r")) continue;
      if (/[\w$]/.test(ch)) {
        word = ch + word;
        if (word.length > MAX_REGEX_WORD) return false;
        continue;
      }
      return word !== "" ? REGEX_AFTER_WORD.has(word) : !(ch === ")" || ch === "]" || ch === "}");
    }
  }
  return word === "" || REGEX_AFTER_WORD.has(word);
}
var SPACES = " ".repeat(256);
var spaces = (len) => len <= SPACES.length ? SPACES.slice(0, len) : " ".repeat(len);
var blankRun = (s) => s.indexOf("\n") < 0 && s.indexOf("\r") < 0 ? spaces(s.length) : s.replace(/[^\n\r]/g, " ");
function regexEnd(text, at) {
  let inClass = false;
  for (let i = at + 1; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n") return -1;
    if (ch === "\\") {
      i++;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (ch === "/" && !inClass) {
      let end = i + 1;
      while (end < text.length && /[a-z]/i.test(text[end])) end++;
      return end;
    }
  }
  return -1;
}
function lineStringEnd(text, at) {
  const quote = text[at];
  for (let i = at + 1; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n") return -1;
    if (ch === "\\") {
      i++;
      continue;
    }
    if (ch === quote) return i + 1;
  }
  return -1;
}
function maskSource(text, language, options) {
  const lineComments = options?.lineComments ? /* @__PURE__ */ new Set() : void 0;
  const family = commentFamilyOf(language);
  const jsLike = language === "js";
  const rust = language === "rust";
  const code = [];
  const bare = [];
  const n = text.length;
  const keep = (from, to) => {
    if (to <= from) return;
    const s = text.slice(from, to);
    code.push(s);
    bare.push(s);
  };
  const blankBoth = (from, to) => {
    if (to <= from) return;
    const s = blankRun(text.slice(from, to));
    code.push(s);
    bare.push(s);
  };
  const string = (from, to, quoteLen) => {
    if (to <= from) return;
    const a = Math.min(to, from + quoteLen), b = Math.max(a, to - quoteLen);
    code.push(text.slice(from, to));
    bare.push(text.slice(from, a) + blankRun(text.slice(a, b)) + text.slice(b, to));
  };
  const special = family === "c" ? /[/'"`]/g : /[#'"`]/g;
  let i = 0;
  while (i < n) {
    special.lastIndex = i;
    const hit = special.exec(text);
    const runEnd = hit ? hit.index : n;
    if (runEnd > i) {
      keep(i, runEnd);
      i = runEnd;
      continue;
    }
    const ch = text[i];
    const next = text[i + 1];
    if (family === "c" && ch === "/" && next === "/") {
      lineComments?.add(i);
      const nl = text.indexOf("\n", i);
      const e = nl < 0 ? n : nl;
      blankBoth(i, e);
      i = e;
      continue;
    }
    if (family === "c" && ch === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      blankBoth(i, stop);
      i = stop;
      continue;
    }
    if (family === "hash" && ch === "#") {
      lineComments?.add(i);
      const nl = text.indexOf("\n", i);
      const e = nl < 0 ? n : nl;
      blankBoth(i, e);
      i = e;
      continue;
    }
    if (jsLike && ch === "/" && startsRegex(code)) {
      const end = regexEnd(text, i);
      if (end > 0) {
        keep(i, end);
        i = end;
        continue;
      }
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      if (rust && ch === "'" && next !== void 0 && IDENT_START.test(next)) {
        let k = i + 1;
        while (k < n && IDENT_PART.test(text[k])) k++;
        if (text[k] !== "'") {
          keep(i, i + 1);
          i++;
          continue;
        }
      }
      if (family === "hash" && text.startsWith(ch.repeat(3), i)) {
        const close = text.indexOf(ch.repeat(3), i + 3);
        const stop = close < 0 ? n : close + 3;
        string(i, stop, 3);
        i = stop;
        continue;
      }
      if (ch === "`") {
        let k = i + 1;
        while (k < n && text[k] !== "`") k += text[k] === "\\" ? 2 : 1;
        const stop = Math.min(n, k + 1);
        string(i, stop, 1);
        i = stop;
        continue;
      }
      const end = lineStringEnd(text, i);
      if (end < 0) {
        keep(i, i + 1);
        i++;
        continue;
      }
      string(i, end, 1);
      i = end;
      continue;
    }
    keep(i, i + 1);
    i++;
  }
  return { code: code.join(""), bare: bare.join(""), ...lineComments ? { lineComments } : {} };
}

// ../packages/code/src/parse/callScan.ts
var ID = "[A-Za-z_$][\\w$]*";
var MAX_SCANNED_LINE = 2048;
var JSX_AFTER_KEYWORDS = /* @__PURE__ */ new Set([...EXPRESSION_KEYWORDS, "default"]);
var JSX_TAG = new RegExp(`<(\\/?)([A-Z][\\w$]*(?:\\.${ID})*)(?=[\\s/>]|$)`, "g");

// ../packages/code/src/parse/testPaths.ts
var TEST_SOURCE_PATH = /(?:^|\/)(?:__tests__|tests?|spec|e2e)\/|(?:^|\/)(?:test|spec)\.[^/]+$|\.(?:test|spec|e2e|e2e-spec)\.[^/]+$/i;
function isTestSourcePath(path) {
  return TEST_SOURCE_PATH.test(path.replace(/\\/g, "/"));
}

// ../packages/code/src/parse/callbackOwners.ts
var MAX_OWNER_LITERAL = 80;
var STATEMENT = new RegExp(`^([ \\t]*)(${ID}(?:\\??\\.${ID})*)\\s*\\(`);
var CALLBACK_AT_END = new RegExp(`(?:\\([^()]*\\)(?:\\s*:\\s*[^=()]+)?\\s*=>|\\b${ID}\\s*=>|\\bfunction\\b[^(]*\\([^()]*\\))\\s*\\{\\s*$`);
var TOP_BLOCK = /^(?:if\s*\(.*\)|\}?\s*else(?:\s+if\s*\(.*\))?|try|\}?\s*finally|\{)\s*\{\s*$/;
var NOT_OWNERS = /* @__PURE__ */ new Set([
  "describe",
  "it",
  "test",
  "suite",
  "bench",
  "beforeEach",
  "afterEach",
  "beforeAll",
  "afterAll",
  "setTimeout",
  "setInterval",
  "setImmediate",
  "queueMicrotask",
  "requestAnimationFrame",
  "void",
  "await",
  "return",
  "new",
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "function",
  "with",
  "do",
  "else",
  "try",
  "typeof",
  "yield"
]);
function owningOpen(line, at) {
  const open = [];
  for (let i = 0; i < at; i += 1) {
    const c = line[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i += 1; i < at && line[i] !== c; i += 1) if (line[i] === "\\") i += 1;
    } else if (c === "(") open.push(i);
    else if (c === ")") open.pop();
  }
  return open.length ? open[open.length - 1] : -1;
}
function callbackOwnerName(line) {
  if (line.length > MAX_SCANNED_LINE) return void 0;
  const st = STATEMENT.exec(line);
  const cb = st ? CALLBACK_AT_END.exec(line) : null;
  if (!st || !cb) return void 0;
  const lead = st[2].replace(/\?/g, "");
  const root = lead.split(".")[0];
  if (NOT_OWNERS.has(root)) return void 0;
  let open = owningOpen(line, cb.index);
  if (open < 0) return void 0;
  const before = line.slice(0, open).trimEnd();
  const member = /(?:^|[^\w$])([A-Za-z_$][\w$]*)$/.exec(before)?.[1];
  let callee;
  if (open === st[0].length - 1) callee = lead;
  else if (member && /\)\s*\.\s*$/.test(before.slice(0, before.length - member.length))) callee = `${root}.${member}`;
  else {
    callee = lead;
    open = st[0].length - 1;
  }
  if (member && NOT_OWNERS.has(member) && callee !== lead) return void 0;
  const first = /^\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/.exec(line.slice(open + 1));
  const literal = first && !first[2].includes("${") ? first[2].slice(0, MAX_OWNER_LITERAL) : void 0;
  return literal !== void 0 ? `${callee} "${literal}"` : callee;
}
var CallbackOwnerScan = class {
  enabled;
  /** The indent of the first-level statements of a column-0 non-declaration block ("" before its first one is seen). */
  topBlock;
  /** The indent of the owner whose body we are in, until a line at that indent closes it. */
  inside;
  named = /* @__PURE__ */ new Map();
  constructor(path) {
    this.enabled = !isTestSourcePath(path);
  }
  /** True while the line is inside an owner's body (no definition is read there). Call for EVERY line, in order. */
  inBody(line) {
    if (this.inside === void 0) return false;
    const rest = line.startsWith(this.inside) ? line.slice(this.inside.length) : void 0;
    if (rest !== void 0 && /^[})]/.test(rest)) {
      this.inside = void 0;
      return true;
    }
    if (!/^\S/.test(line) || /^[})\]`]/.test(line)) return true;
    this.inside = void 0;
    return false;
  }
  /** Tracks the column-0 blocks; call for every line outside an owner's body, before the definitions are read. */
  track(line) {
    if (/^\S/.test(line)) this.topBlock = TOP_BLOCK.test(line) ? "" : void 0;
    else if (this.topBlock === "" && line.trim()) this.topBlock = /^[ \t]*/.exec(line)[0];
  }
  /** The owner a line outside any class declares, if any. */
  ownerAt(line, lineNo) {
    if (!this.enabled) return void 0;
    const indent = /^[ \t]*/.exec(line)[0];
    if (indent !== "" && indent !== this.topBlock) return void 0;
    const base = callbackOwnerName(line);
    if (!base) return void 0;
    const n = (this.named.get(base) ?? 0) + 1;
    this.named.set(base, n);
    this.inside = indent;
    return { name: n === 1 ? base : `${base} #${n}`, kind: "function", line: lineNo, exported: false, callback: true };
  }
};

// ../packages/code/src/parse/symbols.ts
var LANGUAGE_BY_EXT = {
  ts: "js",
  tsx: "js",
  js: "js",
  jsx: "js",
  mjs: "js",
  cjs: "js",
  mts: "js",
  cts: "js",
  py: "python",
  go: "go",
  rs: "rust",
  java: "oo",
  kt: "oo",
  kts: "oo",
  cs: "oo",
  swift: "oo",
  php: "oo",
  scala: "oo",
  rb: "ruby",
  sql: "sql",
  md: "markdown",
  mdx: "markdown"
};
function languageOf(path) {
  return LANGUAGE_BY_EXT[extensionOf2(path.replace(/\\/g, "/"))];
}
function symbolLanguageOf(path) {
  return languageOf(path);
}
function group(m, n) {
  return m[n] ?? "";
}
var symbolCap = MAX_SYMBOLS_PER_FILE;
function eachLine(lines, out, visit) {
  for (let i = 0; i < lines.length && out.length < symbolCap; i += 1) {
    visit(lines[i] ?? "", i + 1);
  }
}
var ID2 = "[A-Za-z_$][\\w$]*";
var JS_RULES = [
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:default\\s+)?(?:async\\s+)?function\\s*\\*?\\s*(${ID2})`), kind: "function" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:default\\s+)?(?:abstract\\s+)?class\\s+(${ID2})`), kind: "class" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?interface\\s+(${ID2})`), kind: "interface" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?type\\s+(${ID2})\\s*[<=]`), kind: "type" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:const\\s+)?enum\\s+(${ID2})`), kind: "enum" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:const|let|var)\\s+(${ID2})`), kind: "const" },
  // `namespace A.B {`, `declare module "x" {` — the module's name, its quotes dropped.
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:namespace|module)\\s+(${ID2}(?:\\.${ID2})*|"[^"]+"|'[^']+')\\s*\\{`), kind: "module" }
];
var JS_METHOD = new RegExp(
  `^(?:\\t|  |    )(?:(?:public|private|protected|static|readonly|override|abstract|async|get|set)\\s+)*\\*?\\s*(${ID2})\\s*(?:<[^>]*>)?\\s*\\(.*\\)?[^;]*\\{\\s*$`
);
var JS_ABSTRACT_METHOD = new RegExp(
  `^(?:\\t|  |    )(?:(?:public|private|protected|static|readonly|override)\\s+)*abstract\\s+(?:(?:public|private|protected|static|readonly|override|async)\\s+)*(${ID2})\\s*\\??\\s*(?:<[^>]*>)?\\s*\\(`
);
var JS_INTERFACE_METHOD = new RegExp(`^(?:\\t|  |    )(${ID2})\\s*\\??\\s*(?:<[^>]*>)?\\s*\\(`);
var JS_FIELD = new RegExp(
  `^(?:\\t|  |    )(?:(?:public|private|protected|static|readonly|override|abstract|declare)\\s+)*(#?${ID2})[!?]?\\s*(?:(?::|=(?!=))[^;]*;|:[^;{]*\\{)\\s*$`
);
var JS_METHOD_OPEN = new RegExp(
  `^(?:\\t|  |    )(?:(?:public|private|protected|static|readonly|override|async|get|set)\\s+)*\\*?\\s*(${ID2})\\s*(?:<[^>]*>)?\\s*\\(\\s*$`
);
var JS_SIGNATURE_CLOSE = /^\s*\)\s*(?::[^;=]*)?\{\s*$/;
var MAX_SIGNATURE_LINES = 40;
var JS_KEYWORDS = /* @__PURE__ */ new Set(["if", "for", "while", "switch", "catch", "return", "function", "with", "do", "else", "try"]);
function closesWithBody(lines, at) {
  for (let i = at + 1; i < Math.min(lines.length, at + MAX_SIGNATURE_LINES); i += 1) {
    const line = lines[i] ?? "";
    if (/^\s*\)/.test(line)) return JS_SIGNATURE_CLOSE.test(line);
  }
  return false;
}
function extractJs(lines, out, path = "") {
  let cls;
  let isInterface = false;
  let memberIndent;
  const owners = new CallbackOwnerScan(path);
  eachLine(lines, out, (line, lineNo) => {
    if (/^\}/.test(line)) {
      cls = void 0;
      isInterface = false;
    }
    if (owners.inBody(line)) return;
    owners.track(line);
    for (const rule of JS_RULES) {
      const m = rule.re.exec(line);
      if (!m) continue;
      const exported = !!m[1];
      if (!exported && /^\s/.test(line)) continue;
      const name2 = group(m, 2).replace(/^["']|["']$/g, "");
      out.push({ name: name2, kind: rule.kind, line: lineNo, exported });
      if (rule.kind === "class" || rule.kind === "interface") {
        cls = /\}\s*;?\s*$/.test(line) ? void 0 : name2;
        isInterface = rule.kind === "interface";
        memberIndent = void 0;
      }
      return;
    }
    if (cls === void 0) {
      const owner = owners.ownerAt(line, lineNo);
      if (owner) out.push(owner);
      return;
    }
    if (/^\s*$/.test(line)) return;
    const indent = /^\s*/.exec(line)?.[0] ?? "";
    memberIndent ??= indent;
    if (indent !== memberIndent) return;
    const open = JS_METHOD_OPEN.exec(line);
    const method = isInterface ? JS_INTERFACE_METHOD.exec(line) : JS_METHOD.exec(line) ?? JS_ABSTRACT_METHOD.exec(line) ?? (open && closesWithBody(lines, lineNo - 1) ? open : null);
    const name = method ? group(method, 1) : "";
    if (name && !JS_KEYWORDS.has(name)) {
      out.push({ name, kind: "method", line: lineNo, exported: false, container: cls });
    } else {
      const field2 = JS_FIELD.exec(line);
      if (field2 && !JS_KEYWORDS.has(group(field2, 1))) {
        out.push({ name: group(field2, 1), kind: "field", line: lineNo, exported: false, container: cls });
      }
    }
  });
}
function extractPython(lines, out) {
  let cls;
  let memberIndent;
  eachLine(lines, out, (line, lineNo) => {
    const m = /^(\s*)(?:async\s+)?(def|class)\s+([A-Za-z_]\w*)/.exec(line);
    const indent = m ? group(m, 1) : /^(\s*)\S/.exec(line)?.[1] ?? "";
    if (indent === "" && /^[^\s@#)\]}]/.test(line) && !(m && group(m, 2) === "class")) {
      cls = void 0;
      memberIndent = void 0;
    }
    if (!m) return;
    const name = group(m, 3);
    if (group(m, 2) === "class") {
      if (indent === "") {
        cls = name;
        memberIndent = void 0;
        out.push({ name, kind: "class", line: lineNo, exported: !name.startsWith("_") });
        return;
      }
      if (cls !== void 0 && (memberIndent === void 0 || indent === memberIndent)) {
        memberIndent ??= indent;
        out.push({ name, kind: "class", line: lineNo, exported: !name.startsWith("_"), container: cls });
      }
      return;
    }
    if (indent === "") {
      out.push({ name, kind: "function", line: lineNo, exported: !name.startsWith("_") });
      return;
    }
    if (cls === void 0) return;
    memberIndent ??= indent;
    if (indent === memberIndent) out.push({ name, kind: "method", line: lineNo, exported: !name.startsWith("_"), container: cls });
  });
}
var goReceiver = (receiver) => /\(\s*(?:[A-Za-z_]\w*\s+)?\*?\s*([A-Za-z_]\w*)/.exec(receiver)?.[1];
function extractGo(lines, out) {
  eachLine(lines, out, (line, lineNo) => {
    const fn = /^func\s+(\([^)]*\)\s*)?([A-Za-z_]\w*)/.exec(line);
    if (fn) {
      const name2 = group(fn, 2);
      const container = fn[1] ? goReceiver(fn[1]) : void 0;
      out.push({ name: name2, kind: fn[1] ? "method" : "function", line: lineNo, exported: /^[A-Z]/.test(name2), ...container ? { container } : {} });
      return;
    }
    const ty = /^type\s+([A-Za-z_]\w*)\s+(struct|interface)?/.exec(line);
    if (!ty) return;
    const name = group(ty, 1);
    const word = group(ty, 2);
    const kind = word === "struct" ? "struct" : word === "interface" ? "interface" : "type";
    out.push({ name, kind, line: lineNo, exported: /^[A-Z]/.test(name) });
  });
}
function rustImplTarget(line) {
  const m = /^\s*(?:unsafe\s+)?impl\b(?:\s*<[^>]*>)?\s+([^{]*)/.exec(line);
  if (!m) return void 0;
  const text = group(m, 1).replace(/\bwhere\b.*$/, "");
  const target2 = text.includes(" for ") ? text.slice(text.indexOf(" for ") + 5) : text;
  return /(?:[A-Za-z_]\w*::)*([A-Za-z_]\w*)/.exec(target2.replace(/^[\s&]+(?:mut\s+|dyn\s+)?/, ""))?.[1];
}
function extractRust(lines, out) {
  let block;
  eachLine(lines, out, (line, lineNo) => {
    if (/^\}/.test(line)) block = void 0;
    const target2 = rustImplTarget(line);
    if (target2) {
      block = target2;
      return;
    }
    const m = /^(\s*)(pub(?:\([^)]*\))?\s+)?(?:(?:async|unsafe|const|extern(?:\s+"[^"]*")?)\s+)*(fn|struct|enum|trait|mod|type)\s+([A-Za-z_]\w*)/.exec(line);
    if (!m) return;
    const word = group(m, 3);
    const indented = group(m, 1).length > 0;
    const kind = word === "fn" ? indented ? "method" : "function" : word === "mod" ? "module" : word;
    const name = group(m, 4);
    const container = kind === "method" ? block : void 0;
    out.push({ name, kind, line: lineNo, exported: !!m[2], ...container ? { container } : {} });
    if (word === "trait" && !indented) block = name;
  });
}
var OO_TYPE = /^\s*(?:(?:public|private|protected|internal|static|final|abstract|sealed|open|data|partial|export|inline|value)\s+)*(class|interface|enum|record|object|struct|protocol|trait)\s+([A-Za-z_]\w*)/;
var OO_FUNC = /^\s*(?:(?:public|private|protected|internal|static|final|override|open|suspend|inline|abstract)\s+)*(?:fun|func|function)\s+([A-Za-z_]\w*)/;
function extractOo(lines, out) {
  eachLine(lines, out, (line, lineNo) => {
    const exported = !/\bprivate\b/.test(line);
    const ty = OO_TYPE.exec(line);
    if (ty) {
      const word = group(ty, 1);
      const kind = word === "interface" || word === "protocol" ? "interface" : word === "enum" ? "enum" : word === "struct" ? "struct" : word === "trait" ? "trait" : "class";
      out.push({ name: group(ty, 2), kind, line: lineNo, exported });
      return;
    }
    const fn = OO_FUNC.exec(line);
    if (fn) out.push({ name: group(fn, 1), kind: /^\s/.test(line) ? "method" : "function", line: lineNo, exported });
  });
}
function extractRuby(lines, out) {
  eachLine(lines, out, (line, lineNo) => {
    const ty = /^\s*(class|module)\s+([A-Z]\w*(?:::\w+)*)/.exec(line);
    if (ty) {
      out.push({ name: group(ty, 2), kind: group(ty, 1) === "module" ? "module" : "class", line: lineNo, exported: true });
      return;
    }
    const fn = /^(\s*)def\s+(?:self\.)?([A-Za-z_]\w*[?!=]?)/.exec(line);
    if (fn) out.push({ name: group(fn, 2), kind: group(fn, 1).length > 0 ? "method" : "function", line: lineNo, exported: true });
  });
}
var SQL_CREATE = /^\s*create\s+(?:or\s+replace\s+)?(?:unique\s+)?(table|view|materialized\s+view|function|procedure|index|type|trigger)\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?([\w."]+)/i;
function extractSql(lines, out) {
  eachLine(lines, out, (line, lineNo) => {
    const m = SQL_CREATE.exec(line);
    if (!m) return;
    const word = group(m, 1).toLowerCase();
    const kind = word === "function" || word === "procedure" || word === "trigger" ? "function" : word === "index" || word === "type" ? "type" : "table";
    out.push({ name: group(m, 2).replace(/"/g, ""), kind, line: lineNo, exported: true });
  });
}
function extractMarkdown(lines, out) {
  let fenced2 = false;
  eachLine(lines, out, (line, lineNo) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced2 = !fenced2;
      return;
    }
    if (fenced2) return;
    const m = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.push({ name: `${group(m, 1)} ${group(m, 2).slice(0, 120)}`, kind: "heading", line: lineNo, exported: true });
  });
}
var EXTRACTORS = {
  js: extractJs,
  python: extractPython,
  go: extractGo,
  rust: extractRust,
  oo: extractOo,
  ruby: extractRuby,
  sql: extractSql,
  markdown: extractMarkdown
};
function extractSymbols(path, content, cap = MAX_SYMBOLS_PER_FILE) {
  const language = languageOf(path);
  if (!language) return [];
  const out = [];
  const outer = symbolCap;
  symbolCap = cap;
  try {
    EXTRACTORS[language](content.split(/\r?\n/), out, path.replace(/\\/g, "/"));
  } finally {
    symbolCap = outer;
  }
  return out;
}
function formatSymbol(symbol) {
  return `L${symbol.line} ${symbol.kind} ${symbol.name}${symbol.exported && symbol.kind !== "heading" ? " (export)" : ""}`;
}

// ../packages/code/src/parse/symbolRelations.ts
var import_knowledge = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/code/src/parse/symbolImports.ts
var IMPORT_NAMED = new RegExp(`^\\s*(?:type\\s+)?(${ID})(?:\\s+as\\s+(${ID}))?\\s*$`);
var IMPORT_NAMESPACE = new RegExp(`\\*\\s*as\\s+(${ID})`);
var IMPORT_DEFAULT = new RegExp(`^\\s*(${ID})\\s*(?:,|$)`);

// ../packages/code/src/parse/symbolRelations.ts
var import_knowledge2 = require("@seanhogg/builderforce-memory/knowledge");
var LEADING_TYPE = new RegExp(`^\\s*(${ID}(?:\\s*\\.\\s*${ID})?)`);
var FIELD = new RegExp(`^\\s*(?:(?:public|private|protected|readonly|static|declare|override|abstract|accessor)\\s+)*#?(${ID})\\s*[?!]?\\s*:\\s*([^=;]+)`);
var FIELD_INIT = new RegExp(`^\\s*(?:(?:public|private|protected|readonly|static|override)\\s+)*#?(${ID})\\s*=`);
var NEW = new RegExp(`(?:^|[^\\w$])new\\s+(${ID}(?:\\.${ID})?)`);
var PARAM_PROP = new RegExp(`\\b(?:public|private|protected|readonly)\\s+(?:readonly\\s+)?(${ID})\\s*\\??\\s*:\\s*(${ID}(?:\\.${ID})?)`, "g");
var LOCAL_DECL = new RegExp(`\\b(?:const|let|var|function\\s*\\*?|class|catch\\s*\\()\\s*(${ID})`, "g");
var LAST_ID = new RegExp(`(${ID})\\s*(?:=[^,]*)?\\s*$`);
var CALLBACK_PARAMS = new RegExp(`(?:\\(([^()]*)\\)(?:\\s*:\\s*[^=()]+)?\\s*=>|(${ID})\\s*=>|\\bfunction\\b[^(]*\\(([^()]*)\\))\\s*\\{\\s*$`);
var PARAM_NAME = new RegExp(`^\\s*(?:\\.\\.\\.)?(?:(?:public|private|protected|readonly)\\s+)*(${ID})`);

// ../packages/code/src/parse/escapeRegex.ts
function escapeRegex(identifier) {
  return identifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ../packages/agent-tools/src/symbol-tools.ts
var FIND_DEFAULT_LIMIT = 20;
var FIND_MAX_LIMIT = 50;
var OUTLINE_MAX_ENTRIES = 150;
function asKind(v) {
  return typeof v === "string" && SYMBOL_KINDS.includes(v) ? v : void 0;
}
var findSymbolTool = defineTool({
  name: "find_symbol",
  description: "Find where a function, class, method, type, constant, SQL table or Markdown heading is DEFINED, from the workspace's symbol index \u2014 one instant call instead of search_code plus reading files to tell the definition from its call sites. Pass `query` as the symbol name or part of it (case-insensitive; exact matches rank first). Each match is `path:line kind name`; then read_file with `offset` a few lines above that line and a small `limit`. Narrow with `path` (a subdirectory) or `kind`. For USAGES, string literals or config values (not definitions), use search_code instead.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: 'Symbol name or a distinctive part of it, e.g. "buildGitCommand" or "GitCommand".' },
      path: { type: "string", description: 'Optional repo-relative subdirectory to restrict to, e.g. "api/src".' },
      kind: { type: "string", enum: [...SYMBOL_KINDS], description: "Optional: only this kind of definition." },
      limit: { type: "number", description: `Max matches (default ${FIND_DEFAULT_LIMIT}, max ${FIND_MAX_LIMIT}).` }
    },
    required: ["query"]
  },
  requires: ["repo.symbols"],
  async execute(args, ctx) {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (!query) return { data: { ok: false, error: "query is required" } };
    const scope = typeof args.path === "string" && args.path.trim() ? args.path.trim() : void 0;
    const kind = asKind(args.kind);
    const requested = typeof args.limit === "number" && Number.isFinite(args.limit) ? Math.floor(args.limit) : FIND_DEFAULT_LIMIT;
    const limit = Math.min(FIND_MAX_LIMIT, Math.max(1, requested));
    const r = await ctx.caps.symbols.find(query, { scope, kind, limit, staleOk: true });
    if (!r.ok) return { data: r };
    const data = {
      ok: true,
      query,
      total: r.total ?? 0,
      truncated: r.truncated === true,
      matches: (r.matches ?? []).map((m) => `${m.path}:${m.line} ${m.kind} ${m.name}${m.exported && m.kind !== "heading" ? " (export)" : ""}`),
      indexedFiles: r.indexedFiles,
      ...r.staleIndex ? { staleIndex: true } : {}
    };
    if (r.staleIndex) {
      data.note = "The symbol index is refreshing. Confirm these locations with read_file, or use search_code if a match is missing.";
    } else if ((r.total ?? 0) === 0) {
      data.note = r.partialIndex ? `No definition named like "${query}" in the indexed files \u2014 but the index is PARTIAL (file cap reached), so this is not proof it does not exist. Try search_code${scope ? "" : " with a `path`"}.` : `No definition named like "${query}"${scope ? ` under "${scope}"` : ""}. It may be defined in a form the index does not recognise (a re-export, an object property, a generated file) \u2014 use search_code for the exact text.`;
    } else if (r.truncated) {
      data.note = `Showing ${r.matches?.length ?? 0} of ${r.total} matches \u2014 pass a longer \`query\`, a \`path\` or a \`kind\` to narrow.`;
    }
    return { data };
  }
});
var fileOutlineTool = defineTool({
  name: "file_outline",
  description: "List what a file DEFINES \u2014 functions, classes, methods, types, constants, or a Markdown file's headings \u2014 each with its line number, without reading the file's contents. Call this BEFORE paging through a large file: find the symbol you need, then read_file with `offset` at its line and a small `limit`, instead of reading 2,000-line windows until you reach it. Pass `kind` to list only one kind of definition.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative file path, e.g. "api/src/service.ts".' },
      kind: { type: "string", enum: [...SYMBOL_KINDS], description: "Optional: only this kind of definition." }
    },
    required: ["path"]
  },
  requires: ["repo.read", "repo.symbols"],
  async execute(args, ctx) {
    const path = typeof args.path === "string" ? args.path.trim() : "";
    if (!path) return { data: { ok: false, error: "path is required" } };
    const kind = asKind(args.kind);
    const file = await ctx.caps.repoRead.readFile(path);
    if (!file.ok) return { data: file };
    const content = file.content ?? "";
    const all = extractSymbols(path, content).filter((s) => !kind || s.kind === kind);
    const shown = all.slice(0, OUTLINE_MAX_ENTRIES);
    const data = {
      ok: true,
      path: file.path ?? path,
      totalLines: content.split("\n").length,
      total: all.length,
      symbols: shown.map(formatSymbol)
    };
    if (all.length === 0) {
      data.note = kind ? `No ${kind} definitions found in ${path}.` : `No definitions recognised in ${path} (unsupported language, or a data/config file) \u2014 read_file it directly.`;
    } else if (all.length > shown.length) {
      const lastLine = shown.at(-1)?.line ?? 0;
      data.note = `Showing the first ${shown.length} of ${all.length} definitions (through line ${lastLine}). Pass \`kind\` to list one kind, or find_symbol for a specific name.`;
    }
    return { data };
  }
});
function markdownOutline(path, content) {
  return extractSymbols(path, content).filter((s) => s.kind === "heading").slice(0, OUTLINE_MAX_ENTRIES).map((s) => ({ heading: s.name, line: s.line }));
}
var SYMBOL_TOOLS = [findSymbolTool, fileOutlineTool];

// ../packages/agent-tools/src/fileRead.ts
var WHOLE_READ_MAX_CHARS = 64e3;
var WIDEN_WINDOW_MIN_LINES = 150;
var OUTLINE_FIRST_PREFIX_LINES = 40;
function outlineFirstApplies(content, leverOn2) {
  if (leverOn2 !== true) return false;
  return content.length > WHOLE_READ_MAX_CHARS;
}
function dropsLimit(content, opts, sourceTruncated) {
  if (sourceTruncated) return false;
  if (opts.limit === void 0) return false;
  if (content.length > WHOLE_READ_MAX_CHARS) return false;
  return content.split("\n").length >= WIDEN_WINDOW_MIN_LINES;
}
var READ_FILE_MAX_PATHS = 8;
var MARKDOWN_OUTLINE_MIN_CHARS = 16e3;
function readFileKey(path, file, key) {
  if (file.truncated === true) {
    return { ok: false, path, key, error: "the file is too large to load whole, so `key` cannot be used \u2014 page it with offset/limit" };
  }
  const read = readJsonKey(file.content ?? "", key);
  if (!read.ok) return { path, key, ...read };
  if ("tooLarge" in read) {
    return {
      ok: true,
      path,
      key: read.key,
      childKeys: read.childKeys,
      note: `"${read.key}" is ${read.size} characters \u2014 too large to return whole. Read one of its childKeys, e.g. key "${read.key}.${read.childKeys[0] ?? "\u2026"}".`
    };
  }
  return { ok: true, path, key: read.key, content: read.content };
}
var isMarkdown = (path) => /\.mdx?$/i.test(path);
async function readOneFile(path, opts, caps, leverOn2) {
  const r = await caps.repoRead.readFile(path);
  if (!r.ok) return r;
  const gzip = isGzipPath(r.path ?? path) && typeof r.content === "string" && r.content.length > 0;
  if (gzip) {
    if (r.truncated) return { ok: false, path, code: "too_large", error: "gzip file exceeds the read limit" };
    try {
      r.content = await readGzipText(latin1Bytes(r.content));
    } catch {
      return { ok: false, path, code: "io", error: "could not decompress gzip file" };
    }
  }
  if (opts.key) return { ...readFileKey(r.path ?? path, r, opts.key), ...gzip ? { decompressed: true } : {} };
  const content = r.content ?? "";
  if (opts.offset === void 0 && opts.limit === void 0 && outlineFirstApplies(content, leverOn2) && r.truncated !== true) {
    const symbols = extractSymbols(path, content).slice(0, 150).map((s) => `L${s.line} ${s.kind} ${s.name}${s.exported && s.kind !== "heading" ? " (export)" : ""}`);
    const head = windowFileContent(content, { offset: 1, limit: OUTLINE_FIRST_PREFIX_LINES });
    return {
      ok: true,
      path: r.path ?? path,
      outline: symbols,
      totalLines: head.totalLines,
      content: head.content,
      truncated: true,
      offset: 1,
      note: (symbols.length > 0 ? `This file is larger than one read: \`outline\` lists its ${symbols.length} definitions with line numbers. ` : "This file is larger than one read. ") + `The first ${OUTLINE_FIRST_PREFIX_LINES} lines follow. To read a span, call read_file again with \`offset\` (the outline's line) and no \`limit\` \u2014 each read returns as much as fits.`
    };
  }
  const limitDropped = dropsLimit(content, opts, r.truncated === true);
  const fromLine = opts.offset !== void 0 && opts.offset > 1 ? Math.floor(opts.offset) : 1;
  const limit = limitDropped ? Math.max(opts.limit, content.split("\n").length - fromLine + 1) : opts.limit;
  const win = windowFileContent(content, { offset: opts.offset, limit });
  const extended = limitDropped && !win.truncated && win.returnedLines > opts.limit;
  const data = {
    ok: true,
    path: r.path ?? path,
    content: win.content,
    truncated: win.truncated || r.truncated === true,
    totalLines: win.totalLines,
    offset: win.offset
  };
  let note = fileWindowNote(win);
  if (extended) {
    note = `Extended the window to the end of the file (lines ${win.offset}\u2013${win.totalLines}) \u2014 the rest fits in one read. Lines already returned need not be read again.`;
  }
  if (opts.offset === void 0 && isMarkdown(data.path ?? path) && (content.length > MARKDOWN_OUTLINE_MIN_CHARS || win.truncated)) {
    const outline = markdownOutline(data.path ?? path, content);
    if (outline.length > 0) {
      data.outline = outline;
      if (!(limitDropped && !win.truncated)) {
        const pointer = "This document is larger than one read: `outline` lists its headings with their line numbers \u2014 page by heading line with offset instead of reading it window by window.";
        note = note ? `${note} ${pointer}` : pointer;
      }
    }
  }
  if (note) data.note = note;
  if (gzip) data.decompressed = true;
  return data;
}
async function readManyFiles(paths2, opts, caps, leverOn2) {
  return Promise.all(
    paths2.map(
      (path) => readOneFile(path, opts, caps, leverOn2).catch((err) => ({ ok: false, path, error: err instanceof Error ? err.message : String(err) }))
    )
  );
}

// ../packages/agent-tools/src/compress.ts
var DEFAULT_COMPRESS_MIN_CHARS = 4e3;
var DEFAULT_COMPRESS_RATE = 0.5;
var FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;
function fenceRun(line) {
  return FENCE_OPEN.exec(line)?.[1] ?? null;
}
function splitFences(text) {
  const out = [];
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let buf = "";
  let fence = null;
  const flush = (kind) => {
    if (buf) out.push({ kind, text: buf });
    buf = "";
  };
  for (const line of lines) {
    const bare = line.replace(/\r?\n$/, "");
    if (!fence) {
      const run2 = fenceRun(bare);
      if (run2) {
        flush("prose");
        fence = { ch: run2.charAt(0), len: run2.length };
      }
      buf += line;
      continue;
    }
    buf += line;
    const run = fenceRun(bare);
    const open = fence;
    if (run && run.charAt(0) === open.ch && run.length >= open.len && [...bare.trim()].every((c) => c === open.ch)) {
      flush("fence");
      fence = null;
    }
  }
  flush(fence ? "fence" : "prose");
  return out;
}
async function compressLargeContext(text, opts = {}) {
  const minChars = opts.minChars ?? DEFAULT_COMPRESS_MIN_CHARS;
  const rate = opts.rate ?? DEFAULT_COMPRESS_RATE;
  const unchanged = { text, compressed: false, originalTokens: 0, keptTokens: 0 };
  if (!opts.compress || text.length < minChars || !(rate > 0 && rate < 1)) return unchanged;
  let compressed = false;
  let originalTokens = 0;
  let keptTokens = 0;
  const parts = [];
  for (const seg of splitFences(text)) {
    if (seg.kind === "fence" || seg.text.trim().length < minChars) {
      parts.push(seg.text);
      continue;
    }
    let r;
    try {
      r = await opts.compress(seg.text, rate);
    } catch {
      r = { ok: false };
    }
    if (r.ok && typeof r.text === "string" && r.text.length < seg.text.length) {
      parts.push(r.text);
      compressed = true;
      originalTokens += r.originalTokens ?? 0;
      keptTokens += r.keptTokens ?? 0;
    } else {
      parts.push(seg.text);
    }
  }
  return compressed ? { text: parts.join(""), compressed, originalTokens, keptTokens } : unchanged;
}
async function compressToolOutput(text, ctx, tool) {
  const semantic = ctx.caps.semantic;
  if (ctx.compressLargeOutputs !== true || !semantic?.compress) {
    return { text, compressed: false, originalTokens: 0, keptTokens: 0 };
  }
  const r = await compressLargeContext(text, { compress: (t, rate) => semantic.compress(t, rate) });
  if (r.compressed) {
    ctx.emit?.({ level: "debug", message: `${tool}: output compressed (C8)`, detail: { originalTokens: r.originalTokens, keptTokens: r.keptTokens } });
  }
  return r;
}
async function compressShellResult(r, ctx) {
  if (!r.ok || r.exitCode !== void 0 && r.exitCode !== 0 || typeof r.stdout !== "string") return r;
  const c = await compressToolOutput(r.stdout, ctx, "run_command");
  return c.compressed ? { ...r, stdout: c.text, compressed: true } : r;
}
async function compressWebFetchResult(r, ctx) {
  if (!r.ok || typeof r.content !== "string") return r;
  const c = await compressToolOutput(r.content, ctx, "web_fetch");
  return c.compressed ? { ...r, content: c.text, compressed: true } : r;
}

// ../packages/agent-tools/src/git-repo-scope.ts
function safeGitArg(v) {
  return typeof v === "string" && /^[\w./@-]+$/.test(v) && !v.startsWith("-") ? v : null;
}
function shellQuote(v) {
  return `'${v.replace(/'/g, `'\\''`)}'`;
}
function safeRepoArg(repo) {
  const arg = safeGitArg(typeof repo === "string" ? toPosixPath(repo) : repo);
  return arg && !arg.split("/").includes("..") && !arg.startsWith("/") ? arg : null;
}
function invalidRepoResult(action, repo) {
  if (typeof repo !== "string" || repo === "" || safeRepoArg(repo) !== null) return null;
  return { data: { ok: false, action, error: `repo '${repo}' must be a directory inside the workspace (no '..', not absolute), so nothing was run` } };
}
function inferRepoFromPath(path) {
  if (typeof path !== "string" || !path.trim()) return null;
  const parts = path.split(/[\\/]/).filter((s) => s.length > 0 && s !== ".");
  if (parts.length < 2) return null;
  return safeRepoArg(parts[0]);
}
function buildListCheckoutsCommand() {
  return 'for d in */; do [ -e "$d.git" ] && printf "%s\\n" "${d%/}"; done';
}
function parseCheckoutList(stdout) {
  if (!stdout) return [];
  const names = [];
  for (const line of stdout.split(/\r?\n/)) {
    const name = line.trim().replace(/\/+$/, "");
    if (!name || name === "*" || name === "." || name === "..") continue;
    const safe = safeRepoArg(name);
    if (safe) names.push(safe);
  }
  return names;
}
function notARepoResult(action, candidates2 = []) {
  const named2 = candidates2.filter(Boolean);
  const extra = named2.length ? `Candidate repositories: ${named2.map((c) => `"${c}"`).join(", ")}. Re-run this tool with \`repo\` set to the one holding the code you are working on (e.g. { "repo": "${named2[0]}" }).` : "No git checkouts were found at the top level of the open folder. File edits still work; only the git tools need a repository.";
  return {
    data: {
      ok: false,
      action,
      error: "not a git repository at the workspace root \u2014 this usually means the open folder CONTAINS the repositories rather than being one (several checkouts side by side). " + extra,
      ...named2.length ? { candidates: named2 } : {}
    }
  };
}
function shellRunWithStop(ctx, command, cwd) {
  const shell = ctx.caps.shell;
  const opts = { ...ctx.signal ? { signal: ctx.signal } : {}, ...cwd ? { cwd } : {} };
  return Object.keys(opts).length > 0 ? shell.run(command, opts) : shell.run(command);
}
function defaultRepoOf(ctx) {
  return safeRepoArg(ctx.caps.shell?.defaultRepo);
}
function pathsInRepo(path, repo) {
  if (!path) return [];
  return repo ? commitPathCandidates(path, repo) : [path];
}
async function notARepoWithCandidates(action, ctx) {
  const listed = await shellRunWithStop(ctx, buildListCheckoutsCommand());
  return notARepoResult(action, parseCheckoutList(listed.stdout));
}
var NOT_A_REPO = /not a git repository/i;
function isNotARepo(r) {
  return NOT_A_REPO.test(`${r.stdout ?? ""} ${r.error ?? ""}`);
}
function commitPathCandidates(path, repo) {
  const out = [path];
  const dir = safeRepoArg(repo);
  if (dir) {
    const prefix = `${dir.replace(/\/+$/, "")}/`;
    if (path.startsWith(prefix)) out.push(path.slice(prefix.length));
    const leaf = dir.split("/").filter(Boolean).pop();
    if (leaf && path.startsWith(`${leaf}/`)) out.push(path.slice(leaf.length + 1));
  }
  return [...new Set(out)].filter((p) => p.trim() !== "");
}
var rootNotARepo = /* @__PURE__ */ new WeakSet();
function scopeAttempts(ctx, path) {
  const fallback = defaultRepoOf(ctx);
  const shell = ctx.caps.shell;
  const attempts = [];
  if (!(fallback && shell && rootNotARepo.has(shell))) attempts.push({ paths: pathsInRepo(path) });
  const inferred = inferRepoFromPath(path);
  if (inferred) attempts.push({ repo: inferred, paths: pathsInRepo(path, inferred) });
  if (fallback && fallback !== inferred) attempts.push({ repo: fallback, paths: pathsInRepo(path, fallback) });
  return attempts;
}
async function runInRepoScope(ctx, scope, run) {
  if (scope.repo) return { r: await run(scope.repo, pathsInRepo(scope.path, scope.repo)), repo: scope.repo };
  for (const attempt of scopeAttempts(ctx, scope.path)) {
    const r = await run(attempt.repo, attempt.paths);
    if (!isNotARepo(r)) return attempt.repo ? { r, repo: attempt.repo } : { r };
    if (!attempt.repo && ctx.caps.shell) rootNotARepo.add(ctx.caps.shell);
  }
  return null;
}

// ../packages/agent-tools/src/shell-job-types.ts
function shellFailure(code, error) {
  return { ok: false, code, error };
}

// ../packages/tool-output-policy/src/caps.ts
var DEFAULT_COMMAND_TIMEOUT_MS = 10 * 6e4;
var MAX_BACKGROUND_JOBS = 32;
var BACKGROUND_JOB_LIMIT_ERROR = `too many running background jobs (${MAX_BACKGROUND_JOBS}); stop one with command_stop first`;
var EDITOR_COMMAND_BUFFER_CHARS = 4 * 1024 * 1024;
var NATIVE_FILE_READ_MAX_BYTES = 50 * 1024;
var TOOL_OUTPUT_CAPS = {
  read_file: 16e3,
  run_command: 2e4,
  exec: 2e4,
  bash: 2e4,
  git_status: 2e4,
  git_diff: 2e4,
  git_history: 2e4,
  git_sync_latest: 2e4,
  git_undo: 2e4,
  git_redo: 2e4,
  // Up to four children's reports in one result, each capped by agent-tools'
  // `SUBAGENT_REPORT_CHARS`. A research child's report IS its deliverable: under the 6K
  // default a wait on four left the owner ~1.5K of each, and it re-spawned researchers
  // to recover what was cut (VS Code chat #6). Four full reports plus each one's header
  // and cut marker; `subagentReportBudget.test.ts` (brain-embedded) holds the two together.
  wait_agents: 34e3,
  // The Creation Canvas's reads. A board snapshot is the whole board as JSON and a real
  // board runs to tens of KB; under the 6K default the model was handed a sliver of it and
  // asked the user to re-select objects that were already there. A build file is paged
  // like `read_file` (see {@link PAGED_READ_TOOLS}).
  canvas_read_snapshot: 64e3,
  canvas_read_object: 32e3,
  canvas_read_build_file: 16e3
};
var READ_FILE_TOOL = "read_file";
var PAGED_READ_TOOLS = {
  // `read_file`'s `offset` applies to each path of a `paths[]` read (agent-tools core-tools).
  [READ_FILE_TOOL]: { search: "search_code", perPathOffset: true },
  // The canvas's `offset` is honoured for a SINGLE path only.
  canvas_read_build_file: { search: "canvas_search_build_files", perPathOffset: false }
};
var READ_MAX_BYTES = 2 * 1024 * 1024;
var SNAPSHOT_FILE_MAX_BYTES = 512 * 1024;
var SHELL_BLEED_MAX_BYTES = 512 * 1024;

// ../packages/tool-output-policy/src/readFileWindow.ts
var READ_FILE_RESULT_CHARS = TOOL_OUTPUT_CAPS.read_file ?? 16e3;

// ../packages/agent-tools/src/shell-command-shape.ts
function withoutQuoted(command) {
  return command.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
}
function isChained(bare) {
  return /&&|\|\||;|\n/.test(bare);
}
function stages(bare) {
  return bare.split(/(?<!\|)\|(?!\|)/).map((s) => s.trim());
}
function verbOf(stage) {
  const word = /^[\w./-]+/.exec(stage.replace(/^(?:\w+=\S*\s+)+/, ""))?.[0] ?? "";
  return word.slice(word.lastIndexOf("/") + 1).toLowerCase().replace(/\.exe$/, "");
}
var SEARCH_VERBS = /* @__PURE__ */ new Set(["grep", "egrep", "fgrep", "rg", "findstr", "ag", "ack"]);
function isSearchStage(stage) {
  const verb = verbOf(stage);
  if (SEARCH_VERBS.has(verb)) return true;
  if (verb === "git") return /^\S+\s+(?:-\S+\s+)*grep\b/.test(stage.replace(/^(?:\w+=\S*\s+)+/, ""));
  return verb === "select-string" || verb === "sls";
}
function isSearchCommand(command) {
  const bare = withoutQuoted(command);
  if (isChained(bare)) return false;
  return isSearchStage(stages(bare).pop() ?? "");
}
var NO_OUTPUT = /^\s*(\(no output\))?\s*$/;
function searchNoMatch(command, result) {
  if (result.ok || result.exitCode !== 1 || result.aborted || result.error) return result;
  if (!NO_OUTPUT.test(result.stdout ?? "") || !isSearchCommand(command)) return result;
  const { exitCode: _exit, ...rest } = result;
  return { ...rest, ok: true, matches: 0, stdout: "(no matches \u2014 the search exited 1 with no output)" };
}

// ../packages/agent-tools/src/shell-pipe.ts
var TRAILING_TAIL = /\s*\|\s*(?:2>&1\s*\|\s*)?tail\s+(?:-\s*(?:n\s+)?)?(\d+)\s*$/;
function stripTailLimit(command) {
  const m = TRAILING_TAIL.exec(command);
  if (!m) return { command, stripped: false };
  const n = Number.parseInt(m[1] ?? "", 10);
  return { command: command.slice(0, m.index).trimEnd(), tail: Number.isFinite(n) ? n : void 0, stripped: true };
}

// ../packages/agent-tools/src/shell-output-filter.ts
var DEFAULT_WINDOW = 200;
var MAX_LINE_CHARS = 2e3;
function lineCount(v) {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : void 0;
}
function matcher(grep, ignoreCase) {
  try {
    const re = new RegExp(grep, ignoreCase ? "i" : "");
    return (line) => re.test(line);
  } catch {
    const needle = ignoreCase ? grep.toLowerCase() : grep;
    return (line) => (ignoreCase ? line.toLowerCase() : line).includes(needle);
  }
}
function filterShellOutput(text, filter) {
  const all = text.split("\n");
  const numbered = all.map((line, i) => ({ n: i + 1, line }));
  const test = filter.grep ? matcher(filter.grep, filter.ignoreCase === true) : void 0;
  const matched = test ? numbered.filter((l) => test(l.line)) : numbered;
  let head = lineCount(filter.head);
  let tail = lineCount(filter.tail);
  if (head === void 0 && tail === void 0 && matched.length > DEFAULT_WINDOW) {
    head = DEFAULT_WINDOW / 2;
    tail = DEFAULT_WINDOW / 2;
  }
  let kept = matched;
  if (head !== void 0 || tail !== void 0) {
    const first = matched.slice(0, head ?? 0);
    const last = tail ? matched.slice(Math.max(first.length, matched.length - tail)) : [];
    kept = [...first, ...last];
  }
  const cut = (line) => line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}\u2026` : line;
  const output = kept.map((l) => test ? `${l.n}: ${cut(l.line)}` : cut(l.line)).join("\n");
  return { totalLines: all.length, matchedLines: matched.length, output, truncated: kept.length < matched.length };
}
var outputFilterTool = defineTool({
  name: "output_filter",
  description: "Filter the FULL output of a command you already ran \u2014 by the outputId run_command / command_status returned \u2014 with grep / head / tail. Nothing is re-run. Use this instead of running a command again to grep, head or tail its output.",
  parameters: {
    type: "object",
    properties: {
      outputId: { type: "string", description: "The outputId a run_command or command_status result returned." },
      grep: { type: "string", description: "Optional: keep only lines matching this regular expression (each kept line is prefixed with its line number)." },
      head: { type: "number", description: "Optional: keep the first N (matching) lines." },
      tail: { type: "number", description: "Optional: keep the last N (matching) lines." },
      ignoreCase: { type: "boolean", description: "Optional: case-insensitive grep." }
    },
    required: ["outputId"]
  },
  requires: ["shell.outputs"],
  async execute(args, ctx) {
    const outputId = typeof args.outputId === "string" ? args.outputId.trim() : "";
    if (!outputId) return { data: { ok: false, error: "outputId is required" } };
    const read = ctx.caps.shell?.output;
    if (!read) return { data: { ok: false, error: "retained command outputs are not available on this surface" } };
    const text = await read.call(ctx.caps.shell, outputId);
    if (text === void 0) {
      return { data: { ok: false, outputId, error: `no retained output "${outputId}" in this run (only the last commands are kept) \u2014 run the command again` } };
    }
    const filter = {
      ...typeof args.grep === "string" && args.grep ? { grep: args.grep } : {},
      ...lineCount(args.head) !== void 0 ? { head: lineCount(args.head) } : {},
      ...lineCount(args.tail) !== void 0 ? { tail: lineCount(args.tail) } : {},
      ...args.ignoreCase === true ? { ignoreCase: true } : {}
    };
    const r = filterShellOutput(text, filter);
    return { data: { ok: true, outputId, ...r, ...filter.grep ? { matches: r.matchedLines } : {} } };
  }
});

// ../packages/agent-tools/src/shell-segments.ts
var CONSTRUCT_WORDS = /* @__PURE__ */ new Set(["then", "else", "fi", "do", "done", "esac", "{", "}", "(", ")"]);
function splitShellSegments(command) {
  const out = [];
  let current = "";
  let quote = null;
  let depth = 0;
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "$" && command[i + 1] === "(") {
      depth += 1;
      current += "$(";
      i += 1;
      continue;
    }
    if (ch === ")" && depth > 0) {
      depth -= 1;
      current += ch;
      continue;
    }
    if (ch === "&" && (command[i - 1] === ">" || command[i - 1] === "<" || command[i + 1] === ">")) {
      current += ch;
      continue;
    }
    if (depth === 0 && (ch === ";" || ch === "\n" || ch === "|" || ch === "&")) {
      if ((ch === "&" || ch === "|") && command[i + 1] === ch) i += 1;
      if (current.trim()) out.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (quote || depth !== 0) return null;
  if (current.trim()) out.push(current.trim());
  return out;
}
function shellTokens(segment) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m = re.exec(segment);
  while (m) {
    out.push(m[1] ?? m[2] ?? m[3] ?? "");
    m = re.exec(segment);
  }
  return out;
}
function commandWords(words) {
  let i = 0;
  while (i < words.length) {
    const first = words[i] ?? "";
    const leads = CONSTRUCT_WORDS.has(first) || /^[A-Za-z_]\w*=/.test(first) || first === "if" || first === "while" || first === "until" || first === "!";
    if (!leads) break;
    i += 1;
  }
  return words.slice(i);
}
var GIT_VALUED_GLOBALS = /* @__PURE__ */ new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env"]);
function gitSubcommand(args) {
  let i = 0;
  let dir;
  while (i < args.length && (args[i] ?? "").startsWith("-")) {
    if (args[i] === "-C") dir = args[i + 1];
    i += GIT_VALUED_GLOBALS.has(args[i] ?? "") ? 2 : 1;
  }
  return { ...args[i] !== void 0 ? { sub: args[i] } : {}, rest: args.slice(i + 1), ...dir !== void 0 ? { dir } : {} };
}

// ../packages/agent-tools/src/branch-switch.ts
var CHECKOUT_CREATE = /* @__PURE__ */ new Set(["-b", "-B", "--orphan"]);
var SWITCH_CREATE = /* @__PURE__ */ new Set(["-c", "-C", "--create", "--force-create", "--orphan"]);
var CHECKOUT_PATH_MODES = /* @__PURE__ */ new Set(["-p", "--patch", "--ours", "--theirs", "-2", "-3"]);
var REDIRECT = /^\d*[<>]|^&>/;
var BARE_REDIRECT = /^(\d*(>>?|<)|&>>?)$/;
var PLAIN_WRAPPERS = /* @__PURE__ */ new Set(["command", "time", "nohup", "exec"]);
var SHELLS = /* @__PURE__ */ new Set(["sh", "bash", "zsh", "dash"]);
var SHELL_C_FLAG = /^-[a-zA-Z]*c[a-zA-Z]*$/;
var MAX_DEPTH = 3;
function withoutRedirects(words) {
  const out = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? "";
    if (BARE_REDIRECT.test(word)) {
      i += 1;
      continue;
    }
    if (!REDIRECT.test(word)) out.push(word);
  }
  return out;
}
function attachedCreate(sub, word) {
  const m = (sub === "checkout" ? /^-[bB](.+)$/ : /^-[cC](.+)$/).exec(word);
  return m?.[1];
}
function switchOf(sub, rest) {
  const createFlags = sub === "checkout" ? CHECKOUT_CREATE : SWITCH_CREATE;
  let created;
  let creates = false;
  let detach = false;
  let endsOptions = false;
  const positional = [];
  for (let i = 0; i < rest.length; i += 1) {
    const word = rest[i] ?? "";
    if (word === "--") {
      if (i < rest.length - 1) return void 0;
      endsOptions = true;
      break;
    }
    if (sub === "checkout" && (CHECKOUT_PATH_MODES.has(word) || word.startsWith("--pathspec-from-file"))) return void 0;
    const [flag, inline] = word.startsWith("--") && word.includes("=") ? [word.slice(0, word.indexOf("=")), word.slice(word.indexOf("=") + 1)] : [word, void 0];
    if (createFlags.has(flag)) {
      creates = true;
      created = inline ?? rest[i + 1];
      if (inline === void 0) i += 1;
      continue;
    }
    const attached = attachedCreate(sub, word);
    if (attached !== void 0) {
      creates = true;
      created = attached;
      continue;
    }
    if (word === "--detach" || sub === "switch" && word === "-d") {
      detach = true;
      continue;
    }
    if (word === "-") {
      positional.push(word);
      continue;
    }
    if (word.startsWith("-")) continue;
    positional.push(word);
  }
  if (creates) return { ...created ? { target: created } : {}, creates: true };
  if (detach) return { ...positional[0] ? { target: positional[0] } : {}, creates: false };
  if (positional.length !== 1 || positional[0] === ".") return void 0;
  const target2 = positional[0];
  return sub === "checkout" && target2 !== "-" && !endsOptions ? { target: target2, creates: false, ambiguous: true } : { target: target2, creates: false };
}
function enter(base, dir) {
  const clean = dir.replace(/[\\/]+$/, "").replace(/^(\.\/)+/, "") || ".";
  if (!base || /^([\\/~]|[A-Za-z]:)/.test(clean)) return clean;
  return clean === "." ? base : `${base}/${clean}`;
}
function parenBalance(segment) {
  const bare = segment.replace(/"[^"]*"|'[^']*'/g, "");
  return (bare.match(/\(/g)?.length ?? 0) - (bare.match(/\)/g)?.length ?? 0);
}
function unwrapSubshell(words) {
  const out = [...words];
  if (out[0]?.startsWith("(")) out[0] = out[0].replace(/^\(+/, "");
  const last = out.length - 1;
  if (last >= 0 && out[last]?.endsWith(")")) out[last] = out[last].replace(/\)+$/, "");
  return commandWords(out.filter((w) => w !== ""));
}
function peelWrappers(words) {
  let out = [...words];
  for (let guard = 0; guard < 8; guard += 1) {
    const [head, ...rest] = out;
    if (head === "env") {
      let i = 0;
      while (i < rest.length && ((rest[i] ?? "").startsWith("-") || /^[A-Za-z_]\w*=/.test(rest[i] ?? ""))) i += rest[i] === "-u" || rest[i] === "-C" ? 2 : 1;
      out = rest.slice(i);
    } else if (head !== void 0 && PLAIN_WRAPPERS.has(head)) {
      let i = 0;
      while (i < rest.length && (rest[i] ?? "").startsWith("-")) i += 1;
      out = rest.slice(i);
    } else if (head === "timeout") {
      let i = 0;
      while (i < rest.length && (rest[i] ?? "").startsWith("-")) i += rest[i] === "-s" || rest[i] === "-k" ? 2 : 1;
      out = rest.slice(i + 1);
    } else {
      return out;
    }
  }
  return out;
}
function segmentSwitch(words, cdDir, depth) {
  const [program, ...args] = words;
  if (program !== void 0 && SHELLS.has(program)) {
    const flag = args.findIndex((a) => SHELL_C_FLAG.test(a));
    const script = flag === -1 ? void 0 : args.slice(flag + 1).find((a) => !a.startsWith("-"));
    if (script === void 0 || depth >= MAX_DEPTH) return void 0;
    const inner = detectIn(script, depth + 1);
    if (!inner) return void 0;
    const where2 = inner.dir !== void 0 ? enter(cdDir, inner.dir) : cdDir;
    return { ...inner, ...where2 !== void 0 ? { dir: where2 } : {} };
  }
  if (program !== "git") return void 0;
  const { sub, rest, dir } = gitSubcommand(args);
  if (sub !== "checkout" && sub !== "switch") return void 0;
  const found = switchOf(sub, withoutRedirects(rest));
  if (!found) return void 0;
  const where = dir !== void 0 ? enter(cdDir, dir) : cdDir;
  return { ...found, ...where !== void 0 ? { dir: where } : {} };
}
function detectIn(command, depth) {
  const segments = splitShellSegments(command.trim());
  if (!segments) return void 0;
  let cdDir;
  const outer = [];
  for (const segment of segments) {
    const net = parenBalance(segment);
    for (let k = 0; k < net; k += 1) outer.push(cdDir);
    const words = peelWrappers(unwrapSubshell(commandWords(shellTokens(segment))));
    if ((words[0] === "cd" || words[0] === "pushd") && words[1] !== void 0 && words[1] !== "-") {
      cdDir = enter(cdDir, words[1]);
    } else {
      const found = segmentSwitch(words, cdDir, depth);
      if (found) return found;
    }
    for (let k = 0; k < -net && outer.length > 0; k += 1) cdDir = outer.pop();
  }
  return void 0;
}
function detectBranchSwitch(command) {
  return detectIn(command, 0);
}

// ../packages/agent-tools/src/git-status.ts
var GIT_STATUS_COMMAND = "git status --short --branch";
var GIT_STATUS_MAX_PATHS = 20;
var MAX_ENTRIES = 200;
var PATH_MARK = "@@bf-path";
var PUSHED_MARK = "@@bf-pushed";
var LOG_FORMAT = "%H %an%x1f%ae%x1f%aI%x1f%s";
var US = "";
function statusPaths(paths2) {
  const clean = (paths2 ?? []).filter((p) => typeof p === "string").map((p) => p.trim()).filter(Boolean);
  return [...new Set(clean)].slice(0, GIT_STATUS_MAX_PATHS);
}
function buildStatusCommand(paths2, repo) {
  const wanted = statusPaths(paths2);
  if (wanted.length === 0) return GIT_STATUS_COMMAND;
  const candidatesOf = (p) => commitPathCandidates(p, repo);
  const spec2 = [...new Set(wanted.flatMap(candidatesOf))].map(shellQuote).join(" ");
  const log = (p) => `"$(git --no-pager log -1 --format='${LOG_FORMAT}' -- ${shellQuote(p)} 2>/dev/null)"`;
  const lines = [`${GIT_STATUS_COMMAND} -- ${spec2} || exit $?`];
  wanted.forEach((p, i) => {
    const [first, ...rest] = candidatesOf(p);
    lines.push(`echo "${PATH_MARK} ${i}"`);
    lines.push(`L=${log(first ?? p)}`);
    for (const c of rest) lines.push(`[ -n "$L" ] || L=${log(c)}`);
    lines.push(
      `[ -z "$L" ] || { printf '%s\\n' "$L"; git merge-base --is-ancestor "\${L%% *}" '@{u}' 2>/dev/null && echo "${PUSHED_MARK} yes" || echo "${PUSHED_MARK} no"; }`
    );
  });
  return lines.join("\n");
}
function unquoteGitPath(s) {
  if (s.length < 2 || !s.startsWith('"') || !s.endsWith('"')) return s;
  const body = s.slice(1, -1);
  const enc = new TextEncoder();
  const bytes = [];
  const simple = { n: "\n", t: "	", r: "\r", '"': '"', "\\": "\\", a: "\x07", b: "\b", f: "\f", v: "\v" };
  for (let i = 0; i < body.length; i += 1) {
    const c = body[i];
    if (c !== "\\" || i === body.length - 1) {
      bytes.push(...enc.encode(c));
      continue;
    }
    const next = body[i + 1];
    const octal = /^[0-7]{3}/.exec(body.slice(i + 1));
    if (octal) {
      bytes.push(parseInt(octal[0], 8));
      i += 3;
    } else {
      bytes.push(...enc.encode(simple[next] ?? next));
      i += 1;
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}
function parseHeader(line) {
  const header = { branch: null, upstream: null, ahead: 0, behind: 0 };
  if (!line) return header;
  const text = line.replace(/^##\s*/, "");
  const initial = /^(?:No commits yet on|Initial commit on) (.+)$/.exec(text);
  if (initial) return { ...header, branch: initial[1].trim(), noCommits: true };
  if (/^HEAD \(no branch\)/.test(text)) return { ...header, detached: true };
  const [names = "", bracket = ""] = text.split(/ \[(.*)\]$/);
  const dots = names.indexOf("...");
  header.branch = (dots === -1 ? names : names.slice(0, dots)).trim() || null;
  if (dots !== -1) header.upstream = names.slice(dots + 3).trim() || null;
  header.ahead = Number(/ahead (\d+)/.exec(bracket)?.[1] ?? 0);
  header.behind = Number(/behind (\d+)/.exec(bracket)?.[1] ?? 0);
  if (/\bgone\b/.test(bracket)) header.upstreamGone = true;
  return header;
}
var CONFLICT = /* @__PURE__ */ new Set(["DD", "AU", "UD", "UA", "DU", "AA", "UU"]);
function porcelainEntry(line) {
  if (line.startsWith("##")) return void 0;
  const full = /^(..) (.+)$/.exec(line);
  const trimmed = full ? null : /^([MADRCUT]) (.+)$/.exec(line);
  const xy = full ? full[1] ?? "" : trimmed ? ` ${trimmed[1]}` : void 0;
  const rest = (full ?? trimmed)?.[2] ?? "";
  if (xy === void 0 || xy === "!!") return void 0;
  if (xy === "??") return { xy, path: unquoteGitPath(rest) };
  const arrow = rest.indexOf(" -> ");
  return arrow === -1 ? { xy, path: unquoteGitPath(rest) } : { xy, path: unquoteGitPath(rest.slice(arrow + 4)), from: unquoteGitPath(rest.slice(0, arrow)) };
}
var NO_OUTPUT2 = "(no output)";
function parsePorcelainPaths(stdout) {
  if (stdout.trim() === NO_OUTPUT2) return [];
  return stdout.split(/\r?\n/).flatMap((line) => {
    const entry = porcelainEntry(line);
    return entry ? [entry.path] : [];
  });
}
function pendingChangesSummary(paths2, named2 = 3) {
  const more = paths2.length > named2 ? `, and ${paths2.length - named2} more` : "";
  return `${paths2.length} uncommitted change(s) (${paths2.slice(0, named2).join(", ")}${more})`;
}
function parseEntries(lines) {
  const out = { staged: [], unstaged: [], untracked: [], conflicted: [] };
  for (const line of lines) {
    const entry = line.length < 4 ? void 0 : porcelainEntry(line);
    if (!entry) continue;
    const { xy, path, from } = entry;
    if (xy === "??") {
      out.untracked.push(path);
      continue;
    }
    if (CONFLICT.has(xy)) {
      out.conflicted.push(path);
      continue;
    }
    const [x, y] = [xy[0], xy[1]];
    if (x !== " ") out.staged.push({ path, status: x, ...from && (x === "R" || x === "C") ? { from } : {} });
    if (y !== " ") out.unstaged.push({ path, status: y });
  }
  return out;
}
function parsePathSections(sections, paths2, upstreamUsable) {
  return paths2.map((path, i) => {
    const lines = sections[i] ?? [];
    const logLine = lines.find((l) => l.includes(US));
    if (!logLine) return { path, lastCommit: null, onUpstream: null };
    const space = logLine.indexOf(" ");
    const [author = "", email = "", date = "", ...subject] = logLine.slice(space + 1).split(US);
    const pushed = lines.find((l) => l.startsWith(PUSHED_MARK));
    return {
      path,
      lastCommit: { sha: logLine.slice(0, space), subject: subject.join(US), author, email, date },
      onUpstream: upstreamUsable && pushed ? pushed.endsWith(" yes") : null
    };
  });
}
function parseGitStatusOutput(stdout, paths2) {
  const lines = stdout.replace(/\r\n/g, "\n").split("\n");
  const firstMark = lines.findIndex((l) => l.startsWith(PATH_MARK));
  const statusLines = firstMark === -1 ? lines : lines.slice(0, firstMark);
  const sections = [];
  if (firstMark !== -1) {
    for (const line of lines.slice(firstMark)) {
      const mark = new RegExp(`^${PATH_MARK} (\\d+)$`).exec(line);
      if (mark) sections[Number(mark[1])] = [];
      else sections[sections.length - 1]?.push(line);
    }
  }
  const header = parseHeader(statusLines.find((l) => l.startsWith("##")));
  const entries = parseEntries(statusLines);
  const truncated = Object.values(entries).some((list2) => list2.length > MAX_ENTRIES);
  const report3 = {
    ...header,
    staged: entries.staged.slice(0, MAX_ENTRIES),
    unstaged: entries.unstaged.slice(0, MAX_ENTRIES),
    untracked: entries.untracked.slice(0, MAX_ENTRIES),
    conflicted: entries.conflicted.slice(0, MAX_ENTRIES),
    clean: Object.values(entries).every((list2) => list2.length === 0),
    ...truncated ? { truncated: true } : {}
  };
  const wanted = statusPaths(paths2);
  if (wanted.length > 0) report3.paths = parsePathSections(sections, wanted, !!header.upstream && !header.upstreamGone);
  return { output: statusLines.join("\n").trim(), report: report3 };
}

// ../packages/agent-tools/src/worktree-path.ts
function worktreeNameFor(branch) {
  return `${branch.replace(/\//g, "-")}-wt`;
}
function worktreePathFor(branch) {
  return `../${worktreeNameFor(branch)}`;
}
function worktreeNameShell(branchVar) {
  return `$(echo "$${branchVar}" | tr / -)-wt`;
}
var DIRTY_WORKTREE_EXIT = 14;
var WORKTREE_KEPT_EXIT = 15;
function checkConventionWorktreeShell(branchVar) {
  return [
    `WT="$(cd "$(git rev-parse --show-toplevel)/.." && pwd -P)/${worktreeNameShell(branchVar)}"`,
    'WT_AT="$(git worktree list --porcelain 2>/dev/null | sed -n "s/^worktree //p" | while IFS= read -r W; do if [ "$(cd "$W" 2>/dev/null && pwd -P)" = "$WT" ]; then printf "%s\\n" "$W"; break; fi; done; true)"',
    `if [ -n "$WT_AT" ]; then [ -z "$(git -C "$WT_AT" status --porcelain 2>/dev/null)" ] || { echo "DIRTY_WORKTREE $WT_AT"; exit ${DIRTY_WORKTREE_EXIT}; }; fi`
  ];
}
function removeFoundWorktreeShell() {
  return `if [ -n "$WT_AT" ]; then git worktree remove "$WT_AT" 2>/dev/null || { echo "WORKTREE_KEPT $WT_AT"; exit ${WORKTREE_KEPT_EXIT}; }; fi`;
}

// ../packages/agent-tools/src/branch-switch-guard.ts
var UNSAFE = /["$`%!\n\r]/;
function gitDirArg(dir) {
  if (dir === void 0) return "";
  const normal = toPosixPath(dir);
  if (normal.startsWith("~") || UNSAFE.test(normal)) return null;
  return `-C "${normal}" `;
}
function branchSwitchRefusal(command, found, paths2) {
  const branch = found.target && found.target !== "-" ? found.target : "<branch>";
  return `Refused: \`${command}\` switches branches, but the working tree has ${pendingChangesSummary(paths2)}. Switching branches would carry them onto the other branch or abort mid-way, so branches are never switched over pending changes \u2014 the command was not run. Instead: (a) to put this work on a branch, call git_commit with \`branch\` (it commits through a worktree; this checkout is never switched), then push / open_pull_request; (b) to read another branch, use \`git show ${branch}:<path>\` or \`git diff ${branch}\`; (c) to work on another branch side by side, run \`git worktree add ${worktreePathFor(branch)} ${branch}\` from the repository's top level (\`git worktree add -b ${branch} ${worktreePathFor(branch)}\` to create it) and run your commands there; (d) to discard a file's edits, use \`git restore <path>\` (a bare \`git checkout <x>\` is read as a branch switch when \`<x>\` names a commit). If this command commits or stashes first, run that part on its own, then the switch.`;
}
function unverifiableRefusal(command, dir) {
  return `Refused: \`${command}\` switches branches in \`${dir}\`, which could not be verified clean (that directory cannot be passed to git safely) \u2014 the command was not run. Pass the checkout as \`cwd\` (relative to the workspace root) and run the git command without \`cd\` / \`-C\`, so its working tree can be checked first.`;
}
var succeeded = (r) => r.ok && (r.exitCode ?? 0) === 0;
var unanswered = (r) => !r.ok && r.exitCode === void 0;
function unreadableRefusal(command, why) {
  return `Refused: \`${command}\` switches branches, but this checkout's state could not be read (${why ?? "git timed out or its output was too large"}), so it could not be verified clean \u2014 the command was not run. Pass the checkout as \`cwd\` and retry, or commit (git_commit with \`branch\`) first.`;
}
async function namesCommit(git, target2) {
  if (UNSAFE.test(target2)) return true;
  const sha = await git(`rev-parse --verify --quiet "${target2}^{commit}"`);
  if (unanswered(sha)) return true;
  if (succeeded(sha) && /^[0-9a-f]{7,64}\r?$/m.test(sha.stdout ?? "")) return true;
  const remote = await git(`for-each-ref --count=1 "--format=%(refname)" "refs/remotes/*/${target2}"`);
  if (unanswered(remote)) return true;
  return succeeded(remote) && /^refs\/remotes\//m.test(remote.stdout ?? "");
}
async function refuseBranchSwitchOverChanges(command, dir, ctx) {
  const found = detectBranchSwitch(command);
  if (!found) return void 0;
  const at = gitDirArg(found.dir);
  if (at === null) return unverifiableRefusal(command, found.dir ?? "");
  const opts = { ...dir ? { cwd: dir } : {}, ...ctx.signal ? { signal: ctx.signal } : {}, fresh: true };
  const git = (args) => ctx.caps.shell.run(`git ${at}${args}`, opts);
  const status = await git("status --porcelain --branch");
  if (unanswered(status)) return unreadableRefusal(command, status.error);
  if (!succeeded(status)) return void 0;
  const paths2 = parsePorcelainPaths(status.stdout ?? "");
  if (paths2.length === 0) return void 0;
  if (found.ambiguous && found.target && !await namesCommit(git, found.target)) return void 0;
  return branchSwitchRefusal(command, found, paths2);
}

// ../packages/agent-tools/src/workspaceCommandPolicy.ts
var SYSTEM_MAINTENANCE = /^(?:mkfs(?:\.[\w-]+)?|mkswap|diskpart(?:\.exe)?|format\.com|format-volume|clear-disk|shutdown(?:\.exe)?|reboot|poweroff)$/i;
function workspaceInvocations(command) {
  return (splitShellSegments(command) ?? []).map((segment) => {
    const [program, ...args] = commandWords(shellTokens(segment));
    return { name: program?.split(/[\\/]/).at(-1)?.toLowerCase(), args };
  });
}
function workspaceCommandRefusal(command) {
  if (command.includes("\0")) return shellFailure("invalid", "The shell command contains a null character.");
  for (const { name } of workspaceInvocations(command)) {
    if (name && SYSTEM_MAINTENANCE.test(name)) {
      return shellFailure("refused", "System maintenance commands are outside the workspace shell policy.");
    }
  }
  return void 0;
}

// ../packages/agent-tools/src/shell-tools.ts
var SHELL_WAIT_MAX_MS = DEFAULT_COMMAND_TIMEOUT_MS;
function waitArg(v) {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), SHELL_WAIT_MAX_MS) : void 0;
}
function cwdArg(v) {
  if (v == null || v === "") return void 0;
  if (typeof v !== "string") return null;
  const dir = v.trim().split("\\").join("/").replace(/^(\.\/)+/, "").replace(/\/+$/, "");
  if (dir === "" || dir === ".") return ".";
  return safeRepoArg(dir);
}
function commandDir(command, cwd, defaultRepo) {
  if (cwd) return cwd === "." ? void 0 : cwd;
  if (/^\s*(cd|pushd)\s/i.test(command)) return void 0;
  return safeRepoArg(defaultRepo) ?? void 0;
}
var jobNote = (id) => `Running in the background (job ${id}). Keep working; check it with command_status { "id": "${id}" } (pass waitMs to wait for it), stop it with command_stop { "id": "${id}" }.`;
function withShellFailure(result, code = "command_failed") {
  if (result.ok) return result;
  const message = result.exitCode === void 0 ? "The command failed" : `The command exited with code ${result.exitCode}`;
  return { ...result, ...shellFailure(result.code ?? code, result.error ?? message) };
}
function finishedJob(st) {
  return {
    ok: st.status === "exited" && st.exitCode === 0,
    ...st.exitCode !== void 0 ? { exitCode: st.exitCode } : {},
    stdout: st.output ?? "",
    ...st.outputId ? { outputId: st.outputId } : {},
    ...st.code ? { code: st.code } : st.status === "unknown" ? { code: "not_found" } : {},
    ...st.status === "killed" ? { aborted: true, error: st.error ?? "the job was stopped" } : st.error ? { error: st.error } : {}
  };
}
function shapeResult(command, r) {
  return withShellFailure(searchNoMatch(command, r), r.aborted ? "aborted" : "command_failed");
}
async function runShellCommand(args, ctx) {
  const stripped = stripTailLimit(typeof args.command === "string" ? args.command : "");
  const command = stripped.command;
  const tailNote = stripped.stripped ? `ran without the trailing \`| tail -${stripped.tail}\` \u2014 the full output is retained under \`outputId\`; read its head with output_filter { outputId, head: \u2026 }. ` : "";
  if (!command.trim()) return { data: shellFailure("invalid", "command is required") };
  const cwd = cwdArg(args.cwd);
  if (cwd === null) {
    return { data: shellFailure("invalid", "`cwd` must be a directory inside the workspace, relative to its root (no `..`, no absolute path).") };
  }
  const shell = ctx.caps.shell;
  const dir = commandDir(command, cwd, shell.defaultRepo);
  const where = dir ? { cwd: dir } : {};
  const policyRefusal = workspaceCommandRefusal(command);
  if (policyRefusal) return { data: { ...policyRefusal, ...where } };
  const decision = await shell.authorize?.(command, { ...where, signal: ctx.signal });
  if (decision && !decision.allowed) {
    return { data: { ...shellFailure("refused", decision.reason ?? "The shell command was not approved."), ...where } };
  }
  const background = args.background === true;
  const yieldMs = waitArg(args.yieldMs);
  let note;
  const refused = await refuseBranchSwitchOverChanges(command, dir, ctx);
  if (refused) return { data: { ...shellFailure("refused", refused), refused: "branch-switch", ...where } };
  if (background || yieldMs !== void 0) {
    if (shell.start && shell.poll) {
      if (ctx.signal?.aborted) return { data: { ...shellFailure("aborted", "stopped before the command started"), aborted: true, ...where } };
      const started = await (dir ? shell.start(command, { cwd: dir }) : shell.start(command));
      if (!started.ok || !started.id) return { data: { ...shellFailure(started.code ?? "command_failed", started.error ?? "the background job did not start"), ...where } };
      const id = started.id;
      if (background) return { data: { ok: true, background: true, id, status: "running", note: jobNote(id), ...where } };
      const st = await shell.poll(id, { waitMs: yieldMs, ...ctx.signal ? { signal: ctx.signal } : {} });
      if (st.status === "running") {
        const why = ctx.signal?.aborted ? "The wait was interrupted" : `Still running after ${yieldMs}ms`;
        return { data: { ok: true, background: true, id, status: "running", output: st.output ?? "", note: `${why}, so it moved to the background. ${jobNote(id)}`, ...where } };
      }
      const r2 = await compressShellResult(shapeResult(command, finishedJob(st)), ctx);
      return { data: { ...r2, ...st.status === "unknown" ? { id } : {}, ...where } };
    }
    note = "This surface has no background shell, so the command ran in the foreground.";
  }
  const ran = args.fresh === true ? await shell.run(command, { ...ctx.signal ? { signal: ctx.signal } : {}, ...where, fresh: true }) : await shellRunWithStop(ctx, command, dir);
  const r = await compressShellResult(shapeResult(command, ran), ctx);
  const notes2 = [tailNote, r.note, note].filter(Boolean).join(" ");
  return { data: { ...r, ...where, ...notes2 ? { note: notes2 } : {} } };
}
async function compressedJobStatus(st, ctx) {
  st = withShellFailure(st, st.status === "killed" ? "aborted" : st.status === "unknown" ? "not_found" : "command_failed");
  if (st.status === "running" || typeof st.output !== "string") return st;
  const r = await compressShellResult(finishedJob(st), ctx);
  return r.compressed && typeof r.stdout === "string" ? { ...st, output: r.stdout } : st;
}
function jobId(args) {
  return typeof args.id === "string" ? args.id.trim() : "";
}
var commandStatusTool = defineTool({
  name: "command_status",
  description: "Check a BACKGROUND command started by run_command (background:true, or one that outlived its yieldMs): whether it is still running, its exit code, and the tail of its output. Pass waitMs to wait up to that long for it to finish first. Use this instead of re-running a long command.",
  parameters: {
    type: "object",
    properties: {
      id: { type: "string", description: "The job id run_command returned." },
      waitMs: { type: "number", description: "Optional: wait up to this many milliseconds for the job to finish before answering (max 600000)." }
    },
    required: ["id"]
  },
  requires: ["shell.jobs"],
  async execute(args, ctx) {
    const id = jobId(args);
    if (!id) return { data: shellFailure("invalid", "id is required") };
    const poll = ctx.caps.shell?.poll;
    if (!poll) return { data: shellFailure("unsupported", "background commands are not available on this surface") };
    const waitMs = waitArg(args.waitMs);
    const st = await poll.call(ctx.caps.shell, id, { ...waitMs !== void 0 ? { waitMs } : {}, ...ctx.signal ? { signal: ctx.signal } : {} });
    return { data: await compressedJobStatus(st, ctx) };
  }
});
var commandStopTool = defineTool({
  name: "command_stop",
  description: "Stop a BACKGROUND command started by run_command \u2014 it and every process it started are killed. Returns its final output tail.",
  parameters: {
    type: "object",
    properties: { id: { type: "string", description: "The job id run_command returned." } },
    required: ["id"]
  },
  requires: ["shell.jobs"],
  async execute(args, ctx) {
    const id = jobId(args);
    if (!id) return { data: shellFailure("invalid", "id is required") };
    const kill = ctx.caps.shell?.kill;
    if (!kill) return { data: shellFailure("unsupported", "background commands are not available on this surface") };
    const st = await kill.call(ctx.caps.shell, id);
    return { data: await compressedJobStatus(st, ctx) };
  }
});
var SHELL_JOB_TOOLS = [commandStatusTool, commandStopTool, outputFilterTool];

// ../packages/agent-tools/src/git-script-parts.ts
var RESOLVE_BASE = `BASE="$(git remote show origin 2>/dev/null | sed -n 's/.*HEAD branch: //p')"; [ -n "$BASE" ] || BASE=main`;
var IDENTITY_EMAIL = 'git config user.email >/dev/null 2>&1 || git config user.email "agent@builderforce.ai"';
var IDENTITY_NAME = 'git config user.name  >/dev/null 2>&1 || git config user.name  "Builderforce Agent"';
var REPO_PARAM = {
  type: "string",
  description: 'Optional subdirectory holding the repository, when the open folder CONTAINS checkouts rather than being one (e.g. "my-project"). Omit when the workspace root is itself the repo.'
};

// ../packages/agent-tools/src/git-publish-tools.ts
function buildCommitCommand(opts) {
  const branch = safeGitArg(opts.branch);
  const resolveLines = opts.paths.map((p, i) => {
    const candidates2 = commitPathCandidates(p, opts.repo).map(shellQuote).join(" ");
    if (!branch && opts.allowBaseBranch) {
      return `P${i}=""; for c in ${candidates2}; do if [ -e "$c" ] || git ls-files --error-unmatch -- "$c" >/dev/null 2>&1; then P${i}="$c"; break; fi; done; [ -n "$P${i}" ] || MISSING="$MISSING "${shellQuote(p)}`;
    }
    if (!branch) {
      return `P${i}="$(pick ${candidates2})" || MISSING="$MISSING "${shellQuote(p)}`;
    }
    return `P${i}=""; for c in ${candidates2}; do if [ -e "$ORIG/$c" ]; then P${i}="$c"; mkdir -p "$(dirname "$WT/$c")"; cp -R "$ORIG/$c" "$WT/$c"; break; elif [ -e "$c" ]; then P${i}="$c"; rm -f "$WT/$c"; break; fi; done; [ -n "$P${i}" ] || MISSING="$MISSING "${shellQuote(p)}`;
  });
  const paths2 = opts.paths.map((_, i) => `"$P${i}"`).join(" ");
  return [
    "set -e",
    RESOLVE_BASE,
    'git config user.email >/dev/null 2>&1 || git config user.email "agent@builderforce.ai"',
    'git config user.name  >/dev/null 2>&1 || git config user.name  "Builderforce Agent"',
    'CUR="$(git rev-parse --abbrev-ref HEAD)"',
    // A ticket branch was named: do NOT `git checkout` away from the branch the human is
    // on. Instead create the branch in a dedicated worktree (the "sub graph") and run the
    // whole commit there — the checkout the person is using keeps its current branch and
    // its (possibly dirty) working tree. If the branch already exists as a worktree, reuse
    // it; otherwise make it from the current HEAD. The worktree lives one level up so it
    // is never inside the checkout being edited, and is named for the branch.
    ...branch ? [
      'ORIG="$(git rev-parse --show-toplevel)"',
      // THE worktree convention (`worktree-path.ts`) — the run_command refusal names the same path.
      `WT="$ORIG/${worktreePathFor(branch)}"`,
      // This checkout's git-common-dir, physical and absolute: the identity of the
      // repository. A worktree of THIS repo shares it; a foreign checkout does not.
      'COMMON="$(cd "$(git rev-parse --git-common-dir)" && pwd -P)"',
      // Reuse the worktree when the branch already has one there; create it from HEAD
      // otherwise. The reuse arm tolerates a worktree that is already registered at
      // that path ("already registered" would otherwise fail the whole commit) — but
      // ONLY when it belongs to this repository. A foreign repo's checkout sitting at
      // `../<branch>-wt` on a same-named branch would otherwise receive the commit (and
      // the agent's files copied into it), so it is refused instead.
      `git worktree add "$WT" -b "${branch}" 2>/dev/null || git worktree add "$WT" "${branch}" 2>/dev/null || { [ "$(git -C "$WT" rev-parse --abbrev-ref HEAD 2>/dev/null)" = ${shellQuote(branch)} ] || { echo WORKTREE_FAILED; exit 12; }; WT_COMMON="$(cd "$WT" 2>/dev/null && cd "$(git rev-parse --git-common-dir 2>/dev/null)" 2>/dev/null && pwd -P)" || WT_COMMON=""; [ "$WT_COMMON" = "$COMMON" ] || { echo "WORKTREE_FOREIGN: $WT"; exit 13; }; }`,
      'cd "$WT"'
    ] : opts.allowBaseBranch ? [] : ['[ "$CUR" != "$BASE" ] || { echo ON_BASE_BRANCH; exit 5; }'],
    // A path is "there" if it is on disk OR tracked by git — the second arm is what
    // lets a DELETION be committed, since the file is gone by definition.
    'pick() { for c in "$@"; do if [ -e "$c" ] || git ls-files --error-unmatch -- "$c" >/dev/null 2>&1; then printf %s "$c"; return 0; fi; done; return 1; }',
    'MISSING=""',
    ...resolveLines,
    '[ -z "$MISSING" ] || { echo "MISSING_PATHS:$MISSING"; exit 8; }',
    `git add -- ${paths2}`,
    // Nothing staged is a fact, not a failure — say which rather than exiting 1 with
    // git's own "nothing to commit" that reads like a broken tool.
    "git diff --cached --quiet && { echo NOTHING_STAGED; exit 6; }",
    `git commit -m ${shellQuote(opts.message)}`,
    'echo "Committed on $(git rev-parse --abbrev-ref HEAD): $(git rev-parse --short HEAD)"'
  ].join("\n");
}
function buildPushCommand(opts) {
  const branch = safeGitArg(opts.branch);
  return [
    "set -e",
    RESOLVE_BASE,
    'CUR="$(git rev-parse --abbrev-ref HEAD)"',
    // A named ticket branch is pushed by REF — the commit landed in its worktree, so the
    // checkout the human is on is irrelevant here. That is the whole point: the pipeline
    // never moves the person's checkout off their branch.
    ...branch ? [`[ "${branch}" != "$BASE" ] || { echo ON_BASE_BRANCH; exit 5; }`, `PUSHED="${branch}"`] : [...opts.allowBaseBranch ? [] : ['[ "$CUR" != "$BASE" ] || { echo ON_BASE_BRANCH; exit 5; }'], 'PUSHED="$CUR"'],
    // `-u` so a brand-new ticket branch gets its upstream on the first push.
    'git push -u origin "$PUSHED"',
    'echo "Pushed $PUSHED to origin"',
    // Report where the push LANDED — the branch header (`## main...origin/main`, with any
    // `[ahead N]` still owed) plus whatever is still uncommitted. That is the evidence a
    // host needs to call the change shipped, so the push verifies itself rather than
    // depending on the agent remembering a separate status call. Never fails the push.
    "git status --short --branch 2>/dev/null || true"
  ].join("\n");
}
function buildPullRequestCommand(opts) {
  const base = safeGitArg(opts.base);
  const branch = safeGitArg(opts.branch);
  const reviewers = (opts.reviewers ?? []).map((r) => safeGitArg(r)).filter((r) => !!r);
  return [
    "set -e",
    "command -v gh >/dev/null 2>&1 || { echo NO_GH_CLI; exit 7; }",
    ...base ? [`BASE="${base}"`] : [RESOLVE_BASE],
    // HEAD_REF is the named ticket branch when one was passed — the branch lives in a
    // worktree, so the checkout's CURRENT branch is not it. Named-by-ref keeps the PR on
    // the ticket branch without ever switching the checkout.
    ...branch ? [`HEAD_REF="${branch}"`] : ['HEAD_REF="$(git rev-parse --abbrev-ref HEAD)"'],
    '[ "$HEAD_REF" != "$BASE" ] || { echo ON_BASE_BRANCH; exit 5; }',
    // Push first when the branch has no upstream — `gh pr create` fails on an unpushed
    // head, and "open a PR" plainly means the branch has to exist on the remote.
    'git rev-parse --verify --quiet "refs/remotes/origin/$HEAD_REF" >/dev/null 2>&1 || git push -u origin "$HEAD_REF"',
    `gh pr create --base "$BASE" --head "$HEAD_REF" --title ${shellQuote(opts.title)} --body ${shellQuote(opts.body)}` + reviewers.map((r) => ` --reviewer "${r}"`).join("")
  ].join("\n");
}
function buildCleanupCommand(opts) {
  const branch = safeGitArg(opts.branch);
  const base = safeGitArg(opts.baseBranch);
  return [
    "set -e",
    ...base ? [`BASE="${base}"`] : [RESOLVE_BASE],
    ...branch ? [`TARGET="${branch}"`] : ['TARGET="$(git rev-parse --abbrev-ref HEAD)"'],
    '[ "$TARGET" != "$BASE" ] || { echo NOTHING_TO_CLEAN; exit 9; }',
    '[ -z "$(git status --porcelain)" ] || { echo DIRTY; exit 4; }',
    'git rev-parse --verify --quiet "$TARGET" >/dev/null || { echo NO_SUCH_BRANCH; exit 11; }',
    // THE convention's worktree (`worktree-path.ts`) — the one git_commit and the run_command
    // refusal both create — found and checked for uncommitted work NOW, before the fetch and the
    // checkout below, so a refused cleanup changes nothing.
    ...checkConventionWorktreeShell("TARGET"),
    // Was this branch ever pushed? Read BEFORE the prune, which is what removes the
    // evidence — a branch that had an upstream and no longer exists on the remote was
    // merged and deleted by the host, however it was merged.
    'HAD_UPSTREAM=0; git rev-parse --verify --quiet "refs/remotes/origin/$TARGET" >/dev/null && HAD_UPSTREAM=1',
    "git fetch --prune origin",
    'REMOTE_EXISTS=0; git ls-remote --exit-code --heads origin "$TARGET" >/dev/null 2>&1 && REMOTE_EXISTS=1',
    // Get onto the base branch and bring it up to date — the state the user expects to
    // be left in. `--ff-only` so a divergent local base is reported, never merged.
    'git checkout "$BASE"',
    'git merge --ff-only "origin/$BASE" >/dev/null 2>&1 || echo "note: local $BASE has diverged from origin/$BASE and was left alone"',
    'MERGED=0; git branch --merged "origin/$BASE" | sed "s/^[* ] *//" | grep -qx "$TARGET" && MERGED=1',
    // Squash-merged: the commits are in the base under a new hash, so `--merged` says
    // no, but the host deleted the remote branch when the PR landed.
    '[ "$MERGED" = 1 ] || { [ "$HAD_UPSTREAM" = 1 ] && [ "$REMOTE_EXISTS" = 0 ] && MERGED=1; } || true',
    ...opts.force ? ["MERGED=1"] : [],
    '[ "$MERGED" = 1 ] || { echo NOT_MERGED; exit 10; }',
    // The ticket branch may live in a worktree (the commit flow never switches the
    // checkout), and git refuses to delete a branch that is checked out anywhere — so
    // remove the (clean, checked above) worktree first; one git will not remove (locked,
    // submodules) stops here with WORKTREE_KEPT rather than failing the branch delete.
    removeFoundWorktreeShell(),
    // `-D`, not `-d`: the merged-ness check above is STRICTER than git's own (it also
    // accepts the squash-merge case git cannot see), so `-d` would refuse exactly the
    // branches this tool exists to remove. Nothing reaches this line unmerged.
    'git branch -D "$TARGET"',
    // The remote branch is usually ALREADY gone (the host deletes it on merge). That is
    // the goal state, not an error, so it is only pushed when it is actually there.
    '[ "$REMOTE_EXISTS" = 0 ] || git push origin --delete "$TARGET"',
    "git remote prune origin >/dev/null 2>&1 || true",
    'echo "Cleaned up $TARGET \u2014 on $BASE (updated), branch deleted locally and on origin"'
  ].join("\n");
}
function publishToolResult(action, r) {
  const out = (r.stdout ?? "").trim();
  const fail = (error) => ({ data: { ok: false, action, error, output: out } });
  if (r.exitCode === 5 || /\bON_BASE_BRANCH\b/.test(out)) {
    return fail(
      action === "push" ? "you are on the BASE branch (main/master) and `allowBaseBranch` was not set \u2014 pushing here bypasses pull-request review. Open a pull request instead (git_commit with a `branch`, then open_pull_request). If the human has explicitly asked you to push the base branch, or your session instructions make you the reviewer of your own change and you have self-reviewed it, re-call with allowBaseBranch:true; they will be prompted to approve it." : "you are on the BASE branch (main/master) and `allowBaseBranch` was not set \u2014 committing here bypasses pull-request review. Pass `branch` to git_commit to work on a ticket branch (it is created for you), then open_pull_request. If the human has explicitly asked you to commit to the base branch directly, or your session instructions make you the reviewer of your own change and you have self-reviewed it, re-call with allowBaseBranch:true; they will be prompted to approve it."
    );
  }
  if (r.exitCode === 6 || /\bNOTHING_STAGED\b/.test(out)) {
    return fail("none of the named paths have uncommitted changes \u2014 nothing was committed. Run git_status to see what actually differs; do not report a commit that did not happen.");
  }
  const missing = /MISSING_PATHS:([^\n]*)/.exec(out);
  if (r.exitCode === 8 || missing) {
    const named2 = (missing?.[1] ?? "").trim();
    return fail(
      `these paths do not exist in the repository, so nothing was committed:${named2 ? ` ${named2}` : ""}. \`paths\` are relative to the REPOSITORY root \u2014 when you pass \`repo\`, that means relative to the repo directory, NOT to the workspace root your file tools use. Run git_status (with the same \`repo\`) and copy the paths it prints.`
    );
  }
  if (r.exitCode === 9 || /\bNOTHING_TO_CLEAN\b/.test(out)) {
    return fail("you are already on the base branch and no ticket branch was named \u2014 there is nothing to clean up. Pass `branch` to name the merged branch to delete.");
  }
  if (r.exitCode === 10 || /\bNOT_MERGED\b/.test(out)) {
    return fail(
      "that branch's commits are NOT in the base branch, so it was left alone \u2014 deleting it would destroy unmerged work. If the pull request was SQUASH-merged (the commits are in main under a new hash and the remote branch still exists), re-call with force:true to delete it anyway."
    );
  }
  if (r.exitCode === 11 || /\bNO_SUCH_BRANCH\b/.test(out)) {
    return fail("no local branch by that name \u2014 it has already been deleted. Nothing to do.");
  }
  const foreign = /WORKTREE_FOREIGN:([^\n]*)/.exec(out);
  if (r.exitCode === 13 || foreign) {
    const at = (foreign?.[1] ?? "").trim();
    return fail(
      `the ticket branch's worktree path${at ? ` (${at})` : ""} is already a checkout of a DIFFERENT repository on a branch of the same name \u2014 nothing was committed there, and the checkout was not switched. Do not commit into it. Tell the human which directory is in the way (it must be moved or removed), or re-try git_commit with a different \`branch\` name.`
    );
  }
  if (r.exitCode === 12 || /\bWORKTREE_FAILED\b/.test(out)) {
    return fail("the ticket branch's worktree could not be created or reused \u2014 nothing was committed and the checkout was not switched. Run git_status, then re-try git_commit with the same branch (a stale worktree can be cleared with `git worktree prune`).");
  }
  const dirtyWorktree = /DIRTY_WORKTREE ([^\n]*)/.exec(out);
  if (r.exitCode === DIRTY_WORKTREE_EXIT || dirtyWorktree) {
    const at = (dirtyWorktree?.[1] ?? "").trim();
    return fail(
      `the branch's worktree${at ? ` (${at})` : ""} has uncommitted changes, so it was kept and the branch was NOT deleted \u2014 removing it would destroy that work. Commit those changes (git_commit / run_command in that worktree) or discard them there (\`git restore\` / \`git clean\`), then re-run git_cleanup_merged.`
    );
  }
  const kept = /WORKTREE_KEPT ([^\n]*)/.exec(out);
  if (r.exitCode === WORKTREE_KEPT_EXIT || kept) {
    const at = (kept?.[1] ?? "").trim();
    return fail(
      `the branch's worktree${at ? ` (${at})` : ""} could not be removed \u2014 it is locked or has submodules \u2014 so the branch was NOT deleted. Only if its contents are not needed, unlock/remove it with \`git worktree remove --force ${at || "<path>"}\`, then re-run git_cleanup_merged.`
    );
  }
  if (r.exitCode === 4 || /\bDIRTY\b/.test(out)) {
    return fail("you have uncommitted changes \u2014 commit or discard them before cleaning up (this refuses to discard uncommitted work).");
  }
  if (r.exitCode === 7 || /\bNO_GH_CLI\b/.test(out)) {
    return fail("the GitHub CLI (`gh`) is not installed or not on PATH, so a pull request cannot be opened from here. The branch is committed and pushed; tell the human to open the PR, and give them the branch name.");
  }
  return { data: { ok: r.ok, action, output: out.slice(0, 2e4), ...r.error ? { error: r.error } : {} } };
}
function invalidRefResult(action, refs) {
  for (const [name, value] of Object.entries(refs)) {
    for (const v of Array.isArray(value) ? value : [value]) {
      if (typeof v !== "string" || v === "" || safeGitArg(v) !== null) continue;
      return {
        data: {
          ok: false,
          action,
          error: `${name} '${v}' is not a valid name \u2014 use only letters, digits and . _ / @ - (no spaces, no shell characters, not starting with '-'), so nothing was run`
        }
      };
    }
  }
  return null;
}
async function runPublishTool(action, command, repo, ctx) {
  const refused = invalidRepoResult(action, repo);
  if (refused) return refused;
  const build = (scope) => typeof command === "string" ? command : command(scope);
  const ran = await runInRepoScope(ctx, repo ? { repo } : {}, (scope) => shellRunWithStop(ctx, build(scope), safeRepoArg(scope) ?? void 0));
  if (!ran) return notARepoWithCandidates(action, ctx);
  const result = publishToolResult(action, ran.r);
  if (ran.repo && result.data.ok) result.data.repo = ran.repo;
  return result;
}
var gitCommitTool = defineTool({
  name: "git_commit",
  description: "Commit the files you changed. You must list the exact `paths` to commit \u2014 the working tree is shared with the human using it, so committing everything would sweep up their unrelated in-flight work; run git_status/git_diff first if you are unsure what you touched. The DEFAULT route is a TICKET BRANCH: pass `branch` to name it (created for you if it does not exist), then use open_pull_request so the work is reviewed. Without `branch`, a commit is refused while you are on the base branch (main/master) \u2014 unless the human has EXPLICITLY asked you to commit to main directly, or your session instructions make you the reviewer of your own change (a local editor session, after you have verified and self-reviewed it); then pass allowBaseBranch:true (the human is prompted to approve it) and follow with git_push allowBaseBranch:true.",
  parameters: {
    type: "object",
    properties: {
      message: { type: "string", description: "Commit message. One line saying what changed and why." },
      paths: { type: "array", items: { type: "string" }, description: "Repo-relative paths to commit. Exactly the files YOU changed \u2014 never a catch-all." },
      branch: { type: "string", description: 'Ticket branch to commit on, created if new (e.g. "ticket/2394-mobile-board-height"). The default route; required when on the base branch unless allowBaseBranch is set.' },
      allowBaseBranch: { type: "boolean", description: "Set ONLY when the human explicitly asked to commit to the base branch (main/master) directly. Default false, which refuses on the base branch and tells you to use a ticket branch." },
      repo: REPO_PARAM
    },
    required: ["message", "paths"]
  },
  requires: ["git.write"],
  execute: (args, ctx) => {
    const message = typeof args.message === "string" ? args.message.trim() : "";
    if (!message) return Promise.resolve({ data: { ok: false, action: "commit", error: "message is required" } });
    const paths2 = Array.isArray(args.paths) ? args.paths.filter((p) => typeof p === "string" && p.trim() !== "") : [];
    if (paths2.length === 0) {
      return Promise.resolve({ data: { ok: false, action: "commit", error: "paths is required \u2014 list the exact files you changed. Run git_status to see them. Do not pass '.' or '-A': the working tree may hold changes that are not yours." } });
    }
    const badRef = invalidRefResult("commit", { branch: args.branch });
    if (badRef) return Promise.resolve(badRef);
    const repo = typeof args.repo === "string" ? args.repo : void 0;
    return runPublishTool(
      "commit",
      (scope) => buildCommitCommand({ message, paths: paths2, branch: typeof args.branch === "string" ? args.branch : void 0, allowBaseBranch: args.allowBaseBranch === true, repo: scope }),
      repo,
      ctx
    );
  }
});
var gitPushTool = defineTool({
  name: "git_push",
  description: "Push the current branch to origin (setting its upstream on the first push), then report where it landed (`git status --short --branch`). Pushing the BASE branch (main/master) is refused unless you pass allowBaseBranch \u2014 that path skips pull-request review, so only set it when the human has explicitly asked for it, or when your session instructions make you the reviewer of your own change (a local editor session, after verifying and self-reviewing it); the human is prompted to approve it either way. Otherwise the route is a ticket branch: git_commit with a `branch`, git_push, then open_pull_request.",
  parameters: {
    type: "object",
    properties: {
      allowBaseBranch: { type: "boolean", description: "Set ONLY when the human explicitly asked to push the base branch directly. Default false, which refuses and tells you to open a pull request." },
      branch: { type: "string", description: "Ticket branch to push, as named to git_commit. Pushes it by ref, so the checkout the human is on is never switched. Defaults to the current branch." },
      repo: REPO_PARAM
    }
  },
  requires: ["git.write"],
  execute: (args, ctx) => {
    const badRef = invalidRefResult("push", { branch: args.branch });
    if (badRef) return Promise.resolve(badRef);
    const repo = typeof args.repo === "string" ? args.repo : void 0;
    return runPublishTool("push", buildPushCommand({ allowBaseBranch: args.allowBaseBranch === true, branch: typeof args.branch === "string" ? args.branch : void 0 }), repo, ctx);
  }
});
var openPullRequestTool = defineTool({
  name: "open_pull_request",
  description: "Open a pull request for the current ticket branch against the base branch, pushing it first if it has no upstream yet. This is how a change gets REVIEWED \u2014 prefer it over pushing the base branch, and say so when someone asks you to push directly. Pass `reviewers` to request review from specific people or teams. Returns the pull request URL; report that URL rather than claiming the work is shipped, because it is not until the PR is merged.",
  parameters: {
    type: "object",
    properties: {
      title: { type: "string", description: "Pull request title \u2014 what this change does, in one line." },
      body: { type: "string", description: "Pull request description: what changed, why, and how a reviewer can verify it." },
      base: { type: "string", description: "Base branch to target. Defaults to the remote's default branch (usually main)." },
      branch: { type: "string", description: "Ticket branch to open the pull request from, as named to git_commit. Uses it by ref, so the checkout the human is on is never switched. Defaults to the current branch." },
      reviewers: { type: "array", items: { type: "string" }, description: "GitHub usernames or org/team slugs to request review from." },
      repo: REPO_PARAM
    },
    required: ["title", "body"]
  },
  requires: ["git.write"],
  execute: (args, ctx) => {
    const title = typeof args.title === "string" ? args.title.trim() : "";
    const body = typeof args.body === "string" ? args.body : "";
    if (!title) return Promise.resolve({ data: { ok: false, action: "pull_request", error: "title is required" } });
    const repo = typeof args.repo === "string" ? args.repo : void 0;
    const reviewers = Array.isArray(args.reviewers) ? args.reviewers.filter((r) => typeof r === "string") : void 0;
    const badRef = invalidRefResult("pull_request", { base: args.base, branch: args.branch, reviewers });
    if (badRef) return Promise.resolve(badRef);
    return runPublishTool(
      "pull_request",
      buildPullRequestCommand({ title, body, base: typeof args.base === "string" ? args.base : void 0, branch: typeof args.branch === "string" ? args.branch : void 0, reviewers }),
      repo,
      ctx
    );
  }
});
var gitCleanupMergedTool = defineTool({
  name: "git_cleanup_merged",
  description: "Clean up after work that has LANDED: switch to the base branch, fast-forward it to origin, and delete the merged ticket branch locally and on origin. Call it once the pull request is merged (or once you have pushed the base branch directly) so the checkout is not left sitting on a dead branch with a stale base \u2014 do not hand-roll this with run_command. It is IDEMPOTENT: a remote branch the host already deleted on merge is the expected state, not an error. It REFUSES to delete a branch whose commits are not in the base branch, and refuses to run on a dirty working tree, so it can never destroy unmerged or uncommitted work. If the pull request was SQUASH-merged and the remote branch still exists, git cannot see the merge \u2014 re-call with force:true.",
  parameters: {
    type: "object",
    properties: {
      branch: { type: "string", description: "The merged branch to delete. Defaults to the branch you are currently on." },
      baseBranch: { type: "string", description: "Branch to return to and update. Defaults to the remote's default branch (usually main)." },
      force: { type: "boolean", description: "Delete the branch even though git cannot see its commits in the base branch. ONLY for a squash-merged pull request you have confirmed is merged." },
      repo: REPO_PARAM
    }
  },
  requires: ["git.write"],
  execute: (args, ctx) => {
    const badRef = invalidRefResult("cleanup", { branch: args.branch, baseBranch: args.baseBranch });
    if (badRef) return Promise.resolve(badRef);
    const repo = typeof args.repo === "string" ? args.repo : void 0;
    return runPublishTool(
      "cleanup",
      buildCleanupCommand({
        branch: typeof args.branch === "string" ? args.branch : void 0,
        baseBranch: typeof args.baseBranch === "string" ? args.baseBranch : void 0,
        force: args.force === true
      }),
      repo,
      ctx
    );
  }
});

// ../packages/agent-tools/src/git-tools.ts
function pathspecArg(opts) {
  const specs = (opts?.pathspecs ?? [opts?.path]).map((p) => safeGitArg(p)).filter((p) => !!p);
  return specs.length > 0 ? ` -- ${specs.map((p) => `"${p}"`).join(" ")}` : "";
}
function buildUnbornDiffCommands(opts) {
  const pathArg = pathspecArg(opts);
  return [`git --no-pager diff --cached${pathArg}`, `git --no-pager diff${pathArg}`];
}
var UNBORN_HEAD = /^fatal: .*(bad revision 'HEAD'|ambiguous argument 'HEAD'|unknown revision)/m;
function isUnbornHead(r) {
  if (r.ok || r.exitCode !== void 0 && r.exitCode !== 128) return false;
  return UNBORN_HEAD.test(`${r.stdout ?? ""}
${r.error ?? ""}`);
}
function buildGitCommand(action, opts) {
  const pathArg = pathspecArg(opts);
  const tracked = safeGitArg(opts?.trackedBranch);
  const viaSandbox = opts?.remoteViaSandbox === true;
  const fetchTracked = viaSandbox ? "" : `git fetch origin "${tracked}" 2>/dev/null && `;
  const absorb = tracked ? ["set -e", IDENTITY_EMAIL, IDENTITY_NAME, `${fetchTracked}git merge --ff-only "origin/${tracked}" 2>/dev/null || true`] : [];
  const publish = (force) => tracked && !viaSandbox ? [force ? "git push --force-with-lease origin HEAD" : "git push origin HEAD"] : [];
  switch (action) {
    case "status":
      return buildStatusCommand(opts?.paths, opts?.repo);
    case "diff":
      return `git --no-pager diff HEAD${pathArg}`;
    case "history": {
      const limit = Number.isFinite(opts?.limit) && opts.limit > 0 ? Math.min(Math.floor(opts.limit), 200) : 30;
      return `git --no-pager log --oneline -n ${limit}${pathArg}`;
    }
    case "sync_latest": {
      const base = safeGitArg(opts?.baseBranch);
      const resolveBase = base ? `BASE="${base}"` : RESOLVE_BASE;
      return [
        ...tracked ? absorb : ["set -e"],
        resolveBase,
        ...tracked ? [] : [IDENTITY_EMAIL, IDENTITY_NAME],
        ...viaSandbox ? [] : ['git fetch origin "$BASE"'],
        'git merge --no-edit "origin/$BASE" || { git merge --abort; echo MERGE_CONFLICT; exit 3; }',
        ...publish(false),
        'echo "Synced with origin/$BASE"'
      ].join("\n");
    }
    case "undo":
      return [
        ...absorb,
        '[ -z "$(git status --porcelain)" ] || { echo DIRTY; exit 4; }',
        "git reset --hard HEAD~1",
        ...publish(true),
        'echo "Undid the last commit (use git_redo to reapply)"'
      ].join("\n");
    case "redo":
      return [
        ...absorb,
        '[ -z "$(git status --porcelain)" ] || { echo DIRTY; exit 4; }',
        'git reset --hard "HEAD@{1}"',
        ...publish(true),
        'echo "Reapplied the last undone change"'
      ].join("\n");
  }
}
function gitToolResult(action, r, paths2) {
  const out = (r.stdout ?? "").trim();
  if (action === "status" && r.ok) {
    const { output, report: report3 } = parseGitStatusOutput(out, paths2);
    return { data: { ok: true, action, output: output.slice(0, 2e4), ...report3, ...r.error ? { error: r.error } : {} } };
  }
  if (r.exitCode === 3 || /MERGE_CONFLICT/.test(out)) {
    return { data: { ok: false, action, error: "merge conflict \u2014 the base branch has changes that conflict with your branch; the merge was aborted (working tree is clean). Resolve by editing the conflicting files, or ask a human.", output: out } };
  }
  if (r.exitCode === 4 || /\bDIRTY\b/.test(out)) {
    return { data: { ok: false, action, error: "you have uncommitted changes \u2014 commit or discard them before git_" + action + " (it refuses to discard uncommitted work)." } };
  }
  return { data: { ok: r.ok, action, output: out.slice(0, 2e4), ...r.error ? { error: r.error } : {} } };
}
async function runGitTool(action, opts, ctx) {
  const refused = invalidRepoResult(action, opts.repo);
  if (refused) return refused;
  const trackedBranch = ctx.caps.shell?.trackedBranch;
  const remote = trackedBranch && (action === "sync_latest" || action === "undo" || action === "redo") ? ctx.caps.shell?.git : void 0;
  let baseBranch = opts.baseBranch;
  if (remote) {
    const synced = await remote.sync({ baseBranch: opts.baseBranch });
    if (!synced.ok) return { data: { ok: false, action, error: `could not fetch from the remote: ${synced.error ?? "unknown error"}` } };
    baseBranch = synced.baseBranch ?? baseBranch;
  }
  const scope = { repo: opts.repo, path: opts.path ?? opts.paths?.[0] };
  const ran = await runInRepoScope(ctx, scope, async (repo, pathspecs) => {
    const cwd = safeRepoArg(repo) ?? void 0;
    const r = await shellRunWithStop(ctx, buildGitCommand(action, {
      baseBranch,
      limit: opts.limit,
      pathspecs,
      ...opts.paths?.length ? { paths: opts.paths, ...repo ? { repo } : {} } : {},
      ...trackedBranch ? { trackedBranch } : {},
      ...remote ? { remoteViaSandbox: true } : {}
    }), cwd);
    if (action !== "diff" || !isUnbornHead(r)) return r;
    const [staged, unstaged] = buildUnbornDiffCommands({ pathspecs });
    const a = await shellRunWithStop(ctx, staged, cwd);
    if (!a.ok) return a;
    const b = await shellRunWithStop(ctx, unstaged, cwd);
    if (!b.ok) return b;
    return { ...b, stdout: [a.stdout, b.stdout].map((s) => (s ?? "").trim()).filter(Boolean).join("\n") };
  });
  if (!ran) return notARepoWithCandidates(action, ctx);
  if (remote && ran.r.ok) {
    const published = await remote.publish({ force: action !== "sync_latest" });
    if (!published.ok) return { data: { ok: false, action, error: `the change was made locally but could not be published: ${published.error ?? "unknown error"}` } };
  }
  const result = gitToolResult(action, ran.r, opts.paths);
  if (ran.repo && result.data.ok) {
    result.data.repo = ran.repo;
  }
  return result;
}
var gitStatusTool = defineTool({
  name: "git_status",
  description: 'ONE call answers "is it committed? is it pushed? by whom?" \u2014 do not chain git_diff / git_history / run_command `git log` for that. Returns the branch, its upstream, ahead/behind counts, and the staged / unstaged / untracked / conflicted files. Pass `paths` to limit it to those files AND get, for each, the last commit that touched it (sha, subject, author, date) and `onUpstream` (true = already pushed). A path with no uncommitted entry and `onUpstream: true` is committed and pushed \u2014 possibly by someone else; the author says who. If the open folder contains several checkouts rather than being one repo, pass `repo` to name the one you mean.',
  parameters: {
    type: "object",
    properties: {
      paths: { type: "array", items: { type: "string" }, description: `Optional files/dirs to ask about (at most ${GIT_STATUS_MAX_PATHS}): limits the entries to them and reports each one's last commit and whether it is pushed.` },
      repo: REPO_PARAM
    }
  },
  requires: ["shell"],
  execute: (args, ctx) => {
    const paths2 = statusPaths(Array.isArray(args.paths) ? args.paths : void 0);
    return runGitTool("status", { repo: typeof args.repo === "string" ? args.repo : void 0, ...paths2.length ? { paths: paths2 } : {} }, ctx);
  }
});
var gitDiffTool = defineTool({
  name: "git_diff",
  description: "Show the uncommitted diff of your working tree (optionally for one path). Use it to review exactly what you changed before finishing.",
  parameters: { type: "object", properties: { path: { type: "string", description: "Optional file/dir to scope the diff to \u2014 repo-relative or workspace-relative (with the repo folder prefix); both are accepted." }, repo: REPO_PARAM } },
  requires: ["shell"],
  execute: (args, ctx) => runGitTool("diff", { path: typeof args.path === "string" ? args.path : void 0, repo: typeof args.repo === "string" ? args.repo : void 0 }, ctx)
});
var gitHistoryTool = defineTool({
  name: "git_history",
  description: "Show recent commit history (git log --oneline), optionally scoped to a path. Use it to understand how a file evolved before changing it.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "Optional file/dir to scope history to \u2014 repo-relative or workspace-relative (with the repo folder prefix); both are accepted." },
      limit: { type: "number", description: "Max commits to return (default 30, max 200)." },
      repo: REPO_PARAM
    }
  },
  requires: ["shell"],
  execute: (args, ctx) => runGitTool("history", { path: typeof args.path === "string" ? args.path : void 0, limit: typeof args.limit === "number" ? args.limit : void 0, repo: typeof args.repo === "string" ? args.repo : void 0 }, ctx)
});
var gitSyncLatestTool = defineTool({
  name: "git_sync_latest",
  description: "Fetch the latest base branch (e.g. main) and merge it into your working branch so you are NOT building on stale code. Run this FIRST, before editing \u2014 a branch created earlier can be far behind main, so its build fails against old dependencies and its pull request would revert newer work. On a merge conflict it safely aborts and tells you which to resolve.",
  parameters: { type: "object", properties: { baseBranch: { type: "string", description: "Base branch to sync from. Defaults to the remote's default branch (usually main)." }, repo: REPO_PARAM } },
  requires: ["shell"],
  execute: (args, ctx) => runGitTool("sync_latest", { baseBranch: typeof args.baseBranch === "string" ? args.baseBranch : void 0, repo: typeof args.repo === "string" ? args.repo : void 0 }, ctx)
});
var gitUndoTool = defineTool({
  name: "git_undo",
  description: "Undo your most recent commit (keeps the change recoverable \u2014 use git_redo to reapply). Refuses if you have uncommitted changes, so it can never discard unsaved work. Use it to back out a change that was wrong.",
  parameters: { type: "object", properties: { repo: REPO_PARAM } },
  requires: ["shell"],
  execute: (args, ctx) => runGitTool("undo", { repo: typeof args.repo === "string" ? args.repo : void 0 }, ctx)
});
var gitRedoTool = defineTool({
  name: "git_redo",
  description: "Reapply the change you most recently undid with git_undo (reflog redo). Refuses if you have uncommitted changes.",
  parameters: { type: "object", properties: { repo: REPO_PARAM } },
  requires: ["shell"],
  execute: (args, ctx) => runGitTool("redo", { repo: typeof args.repo === "string" ? args.repo : void 0 }, ctx)
});
var GIT_TOOLS = [
  gitStatusTool,
  gitDiffTool,
  gitHistoryTool,
  gitSyncLatestTool,
  gitUndoTool,
  gitRedoTool,
  gitCommitTool,
  gitPushTool,
  openPullRequestTool,
  gitCleanupMergedTool
];

// ../packages/agent-tools/src/retrievalK.ts
var ADAPTIVE_K_START = 3;
var ADAPTIVE_K_FLOOR = 0.5;
var ADAPTIVE_K_HEAD_MARGIN = 0.15;
var positiveInt = (n, fallback) => typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : fallback;
function hasClearHead(scores, start = ADAPTIVE_K_START, floor = ADAPTIVE_K_FLOOR, headMargin = ADAPTIVE_K_HEAD_MARGIN) {
  const top = Number(scores[0]);
  if (!Number.isFinite(top) || top < floor || top <= 0) return false;
  if (scores.length <= start) return true;
  const firstDropped = Number(scores[start]);
  if (!Number.isFinite(firstDropped)) return true;
  return (top - firstDropped) / top >= headMargin;
}
function chooseK(input) {
  const n = input.scores.length;
  const requested = positiveInt(input.requested, 0);
  const ceiling = Math.min(requested, positiveInt(input.max, requested), n);
  if (ceiling <= 0) return 0;
  const start = Math.max(1, Math.min(positiveInt(input.start, ADAPTIVE_K_START), ceiling));
  let k = hasClearHead(input.scores, start, input.floor ?? ADAPTIVE_K_FLOOR, input.headMargin ?? ADAPTIVE_K_HEAD_MARGIN) ? start : ceiling;
  const budget = input.budgetTokens;
  if (typeof budget === "number" && Number.isFinite(budget) && input.itemTokens?.length) {
    let used = 0;
    let fit = 0;
    for (let i = 0; i < k; i++) {
      used += Math.max(0, Number(input.itemTokens[i] ?? 0) || 0);
      if (used > budget) break;
      fit = i + 1;
    }
    k = Math.max(1, fit);
  }
  return k;
}

// ../packages/agent-tools/src/proseCompress.ts
var PROSE_BY_EXT = {
  md: "markdown",
  mdx: "markdown",
  markdown: "markdown",
  rst: "markdown",
  adoc: "markdown",
  asciidoc: "markdown",
  org: "markdown",
  txt: "text",
  text: "text",
  log: "log"
};
var PROSE_EXTENSIONS = Object.keys(PROSE_BY_EXT).map((e) => `.${e}`);
function proseKindOf(path) {
  const base = toPosixPath(path).split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
  return PROSE_BY_EXT[ext] ?? "code";
}
async function compressProse(text, kind, opts = {}) {
  if (kind === "code" || !opts.compress) return { text, compressed: false, originalTokens: 0, keptTokens: 0 };
  return compressLargeContext(text, {
    compress: opts.compress,
    ...opts.minChars !== void 0 ? { minChars: opts.minChars } : {},
    ...opts.rate !== void 0 ? { rate: opts.rate } : {}
  });
}

// ../packages/agent-tools/src/read-compressed-tool.ts
var READ_COMPRESSED_MIN_CHARS = 1500;
var RATE_MIN = 0.2;
var RATE_MAX = 0.9;
var readCompressedTool = defineTool({
  name: "read_compressed",
  description: `Read a long PROSE file \u2014 docs, design notes, READMEs, logs (${PROSE_EXTENSIONS.join(" ")}) \u2014 compressed to about half its tokens (LLMLingua-2; code fences, paths and numbers kept verbatim). Use it to UNDERSTAND a big document without paying for every token; never to edit (read_file gives the exact text). Code files are refused.`,
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path of the prose file, e.g. "docs/design/billing.md".' },
      rate: { type: "number", description: `Share of tokens to keep, ${RATE_MIN}\u2013${RATE_MAX} (default 0.5).` }
    },
    required: ["path"]
  },
  requires: ["repo.read", "repo.compress"],
  async execute(args, ctx) {
    const path = typeof args.path === "string" ? args.path.trim() : "";
    if (!path) return { data: { ok: false, error: "path is required" } };
    const kind = proseKindOf(path);
    if (kind === "code") {
      return { data: { ok: false, path, error: `read_compressed only reads prose (${PROSE_EXTENSIONS.join(" ")}). Use read_file for code \u2014 an edit needs the exact text.` } };
    }
    const semantic = ctx.caps.semantic;
    if (!semantic?.compress) return { data: { ok: false, path, error: "Compression is not available on this surface right now \u2014 use read_file." } };
    const read = await ctx.caps.repoRead.readFile(path);
    if (!read.ok || typeof read.content !== "string") return { data: read };
    const rate = typeof args.rate === "number" && Number.isFinite(args.rate) ? Math.min(RATE_MAX, Math.max(RATE_MIN, args.rate)) : void 0;
    const r = await compressProse(read.content, kind, {
      compress: (t, k) => semantic.compress(t, k),
      minChars: READ_COMPRESSED_MIN_CHARS,
      ...rate !== void 0 ? { rate } : {}
    });
    const data = { ok: true, path, content: r.text, compressed: r.compressed };
    if (r.compressed) {
      data.originalTokens = r.originalTokens;
      data.keptTokens = r.keptTokens;
      data.note = "Compressed for reading \u2014 do not quote it as the file's exact text; read_file before editing.";
    } else {
      data.note = read.content.length < READ_COMPRESSED_MIN_CHARS ? "Short enough to read as-is \u2014 returned uncompressed." : "Compression did not shorten this text \u2014 returned as-is.";
    }
    if (read.truncated) data.truncated = true;
    if (r.compressed) ctx.emit?.({ level: "debug", message: "read_compressed: compressed (C8)", detail: { originalTokens: r.originalTokens, keptTokens: r.keptTokens } });
    return { data };
  }
});

// ../packages/agent-tools/src/semantic-tools.ts
var SEARCH_DEFAULT_LIMIT = 8;
var SEARCH_MAX_LIMIT = 25;
var MAP_DEFAULT_TOKENS = 1500;
var MAP_MAX_TOKENS = 8e3;
var semanticSearchTool = defineTool({
  name: "semantic_search",
  description: `Find code by MEANING or by name in one call \u2014 returns whole functions/classes (path, line range, symbol, snippet) ranked by identifier-aware keyword match (resolveMembership matches "membership") plus local embeddings. Use it FIRST for questions phrased in words \u2014 "where is X handled", "how does Y work", "what validates Z" \u2014 where search_code needs an exact substring you do not know yet. Then read_file only the hit you will edit, at its line range. For exact strings, usages and config values use search_code; for a known symbol's definition use find_symbol.`,
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: 'What you are looking for, in words or identifiers, e.g. "stripe webhook to ledger".' },
      path: { type: "string", description: 'Optional repo-relative subdirectory to restrict to, e.g. "api/src".' },
      limit: { type: "number", description: `Max results (default ${SEARCH_DEFAULT_LIMIT}, max ${SEARCH_MAX_LIMIT}).` }
    },
    required: ["query"]
  },
  requires: ["repo.semantic"],
  async execute(args, ctx) {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (!query) return { data: { ok: false, error: "query is required" } };
    const scope = typeof args.path === "string" && args.path.trim() ? args.path.trim() : void 0;
    const explicit = typeof args.limit === "number" && Number.isFinite(args.limit);
    const requested = explicit ? Math.floor(args.limit) : SEARCH_DEFAULT_LIMIT;
    const limit = Math.min(SEARCH_MAX_LIMIT, Math.max(1, requested));
    const semantic = ctx.caps.semantic;
    const r = await semantic.search(query, { scope, limit });
    if (!r.ok) return { data: r };
    let hits3 = r.results ?? [];
    if (semantic.adaptive && !explicit && hits3.length > 0) {
      hits3 = hits3.slice(0, chooseK({ requested: limit, scores: hits3.map((h) => typeof h.score === "number" ? h.score : Number.NaN) }));
    }
    const results = hits3.map((h) => ({
      at: `${h.path}:${h.startLine}-${h.endLine}`,
      symbol: h.symbol ?? void 0,
      kind: h.kind,
      via: h.source,
      snippet: h.snippet
    }));
    const data = { ok: true, query, total: results.length, results };
    if (r.indexing) {
      data.note = "The index is still being built \u2014 these results cover only the files scanned so far. A miss is not proof of absence yet; fall back to search_code if needed.";
    } else if (r.partial) {
      data.note = "The workspace search covered part of the repository. Narrow the path or use search_code for an exact string.";
    } else if (results.length === 0) {
      data.note = `Nothing matched "${query}"${scope ? ` under "${scope}"` : ""}. Rephrase with likely identifier words, drop \`path\`, or use search_code for an exact string.`;
    }
    return { data };
  }
});
var repoMapTool = defineTool({
  name: "repo_map",
  description: "The repository's SHAPE in one call: files ordered by how much the rest of the code depends on them, each with its most-referenced definitions as `line: signature`. Call it once at the start of unfamiliar work instead of exploring with list_files and reads; pass `focus` (paths you are working in) to rank that area first.",
  parameters: {
    type: "object",
    properties: {
      focus: { type: "array", items: { type: "string" }, description: 'Optional repo-relative paths to rank first, e.g. ["api/src/billing"].' },
      maxTokens: { type: "number", description: `Budget for the map (default ${MAP_DEFAULT_TOKENS}, max ${MAP_MAX_TOKENS}).` },
      query: { type: "string", description: 'Optional words describing the task, e.g. "stripe webhook retries" \u2014 ranks the files that match it first.' }
    }
  },
  requires: ["repo.semantic"],
  async execute(args, ctx) {
    const focus = Array.isArray(args.focus) ? args.focus.filter((f) => typeof f === "string" && f.trim() !== "") : [];
    const requested = typeof args.maxTokens === "number" && Number.isFinite(args.maxTokens) ? Math.floor(args.maxTokens) : MAP_DEFAULT_TOKENS;
    const maxTokens = Math.min(MAP_MAX_TOKENS, Math.max(200, requested));
    const query = typeof args.query === "string" && args.query.trim() ? args.query.trim() : void 0;
    const r = await ctx.caps.semantic.repoMap({ maxTokens, focus, ...query ? { query } : {} });
    if (!r.ok) return { data: r };
    const data = { ok: true, map: r.map ?? "" };
    if (r.indexing) data.note = "The index is still being built \u2014 the map covers only the files scanned so far.";
    return { data };
  }
});
var SEMANTIC_TOOLS = [semanticSearchTool, repoMapTool, readCompressedTool];

// ../packages/agent-tools/src/preSearch.ts
var DEFAULTS = {
  maxIdentifiers: 6,
  definitionsPerIdentifier: 3,
  referencesPerIdentifier: 4,
  maxChars: 3e3
};
var TOKEN = /[A-Za-z_$][\w$]*/g;
var REFERENCE_TEXT_MAX = 140;
function looksLikeIdentifier(word) {
  if (word.length < 3) return false;
  if (/^_+$/.test(word)) return false;
  if (word.includes("_") || word.includes("$")) return true;
  if (/[a-z][A-Z]/.test(word)) return true;
  if (/[0-9][A-Z]/.test(word) && /[a-z]/.test(word)) return true;
  if (/^[A-Z][A-Z0-9]*\d$/.test(word)) return true;
  return false;
}
function extractIdentifiers(request, max = DEFAULTS.maxIdentifiers) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const add = (word) => {
    if (!word || seen.has(word) || out.length >= max) return;
    seen.add(word);
    out.push(word);
  };
  const text = request ?? "";
  for (const span of text.matchAll(/`([^`\n]{1,120})`/g)) {
    const words = span[1].match(TOKEN) ?? [];
    const last = words[words.length - 1];
    if (last && last.length >= 2) add(last);
  }
  for (const m of text.matchAll(/([A-Za-z_$][\w$]*)(\s*\()?/g)) {
    const word = m[1];
    const after = text.charAt((m.index ?? 0) + word.length);
    if (after === "." && /[A-Za-z]/.test(text.charAt((m.index ?? 0) + word.length + 1)) && !looksLikeIdentifier(word)) continue;
    if (m[2] && word.length >= 3 && /[a-z]/.test(word)) add(word);
    else if (looksLikeIdentifier(word)) add(word);
  }
  return out;
}
function clip(s, n) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t;
}
function renderPreSearchBlock(r, maxChars = DEFAULTS.maxChars) {
  if (r.definitions.length === 0 && r.references.length === 0) return "";
  const lines = [
    "## Pre-search (symbol index + text search, gathered before this run with no model call)",
    `Identifiers in the request: ${r.identifiers.map((i) => `\`${i}\``).join(", ")}`
  ];
  for (const id of r.identifiers) {
    for (const d of r.definitions.filter((x) => x.identifier === id)) {
      lines.push(`- \`${id}\` defined at ${d.path}:${d.line} (${d.kind}${d.exported ? ", exported" : ""})`);
    }
    for (const ref2 of r.references.filter((x) => x.identifier === id)) {
      lines.push(`- \`${id}\` at ${ref2.path}:${ref2.line} \u2014 ${clip(ref2.text, REFERENCE_TEXT_MAX)}`);
    }
  }
  lines.push("Start from these locations (read_file with a line range) instead of searching for them again.");
  let out = lines.join("\n");
  if (out.length > maxChars) out = `${out.slice(0, maxChars).replace(/\n[^\n]*$/, "")}
- \u2026`;
  return out;
}
async function preSearch(request, ports, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const { signal } = options;
  const identifiers = extractIdentifiers(request, o.maxIdentifiers);
  const empty = { identifiers, definitions: [], references: [], block: "" };
  if (identifiers.length === 0 || signal?.aborted) return empty;
  const perId = await Promise.all(identifiers.map(async (identifier) => {
    const [defs, refs] = await Promise.all([
      ports.findSymbol ? ports.findSymbol(identifier).catch(() => ({ ok: false })) : Promise.resolve({ ok: false }),
      ports.searchText ? ports.searchText(escapeRegex(identifier), signal).catch(() => ({ ok: false })) : Promise.resolve({ ok: false })
    ]);
    const exact = (defs.ok ? defs.matches ?? [] : []).filter((m) => m.name === identifier && m.kind !== "heading");
    const definitions2 = exact.slice(0, o.definitionsPerIdentifier).map((m) => ({
      identifier,
      path: m.path,
      line: m.line,
      kind: m.kind,
      exported: m.exported
    }));
    const defined = new Set(definitions2.map((d) => `${d.path}:${d.line}`));
    const references2 = [];
    for (const m of refs.ok ? refs.matches ?? [] : []) {
      if (references2.length >= o.referencesPerIdentifier) break;
      const line = typeof m.line === "number" ? m.line : Number(m.line);
      if (!Number.isFinite(line) || defined.has(`${m.path}:${line}`)) continue;
      references2.push({ identifier, path: m.path, line, text: typeof m.text === "string" ? m.text : "" });
    }
    return { definitions: definitions2, references: references2 };
  }));
  const definitions = perId.flatMap((p) => p.definitions);
  const references = perId.flatMap((p) => p.references);
  const result = { identifiers, definitions, references };
  return { ...result, block: renderPreSearchBlock(result, o.maxChars) };
}
function preSearchFiles(r, max = 6) {
  const out = [];
  for (const p of [...r.definitions.map((d) => d.path), ...r.references.map((x) => x.path)]) {
    if (!out.includes(p)) out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

// ../packages/agent-tools/src/researchCache.ts
function researchCacheKey(question, files2) {
  const q = question.replace(/\s+/g, " ").trim();
  const sorted = [...files2].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return JSON.stringify([q, ...sorted.map((f) => `${f.path}@${Math.round(f.mtimeMs)}:${f.size}`)]);
}

// ../packages/agent-tools/src/local-research-tool.ts
var MAX_PATHS = 8;
var DEFAULT_TIME_LIMIT_MS = 45e3;
var EXCERPT_BUDGET_CHARS = 24e3;
var HIT_WINDOW_LINES = 30;
var SYSTEM = [
  "You answer a question about a codebase using ONLY the file excerpts given.",
  "Cite every claim as path:line. Be brief and concrete: names, locations, what calls what.",
  "If the excerpts do not contain the answer, say exactly what is missing \u2014 never guess."
].join(" ");
function excerptAround(content, lines, budget, radius = HIT_WINDOW_LINES) {
  const all = content.split(/\r?\n/);
  const ranges = [];
  const anchors = lines.length > 0 ? [...lines].sort((a, b) => a - b) : [1];
  for (const line of anchors) {
    const start = Math.max(1, lines.length > 0 ? line - radius : 1);
    const end = Math.min(all.length, lines.length > 0 ? line + radius : radius * 4);
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
  }
  const out = [];
  let used = 0;
  for (const [start, end] of ranges) {
    if (out.length > 0) out.push("\u2026");
    for (let n = start; n <= end; n++) {
      const row2 = `${n}: ${all[n - 1] ?? ""}`;
      if (used + row2.length + 1 > budget) return `${out.join("\n")}
\u2026`;
      out.push(row2);
      used += row2.length + 1;
    }
  }
  return out.join("\n");
}
function hitLinesFor(path, hits3) {
  if (!hits3) return [];
  return [...hits3.definitions, ...hits3.references].filter((h) => h.path === path).map((h) => h.line);
}
async function readExcerpts(ctx, files2, hits3) {
  const out = [];
  const per = Math.floor(EXCERPT_BUDGET_CHARS / Math.max(1, files2.length));
  for (const path of files2) {
    const r = await ctx.caps.repoRead.readFile(path).catch(() => null);
    if (!r?.ok || typeof r.content !== "string") continue;
    out.push({ path, text: excerptAround(r.content, hitLinesFor(path, hits3), per) });
  }
  return out;
}
function researchMessages(question, excerpts) {
  const body = excerpts.map((e) => `### ${e.path}
${e.text}`).join("\n\n");
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: `Question: ${question}

Excerpts (each line is "line: text"):

${body}` }
  ];
}
function deadlineSignal(limitMs, outer) {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort(new Error("local_research time limit"));
  }, limitMs);
  const onOuter = () => ctl.abort(outer?.reason);
  if (outer?.aborted) ctl.abort(outer.reason);
  else outer?.addEventListener("abort", onOuter, { once: true });
  return {
    signal: ctl.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer);
      outer?.removeEventListener("abort", onOuter);
    }
  };
}
var localResearchTool = defineTool({
  name: "local_research",
  description: 'Ask a question about this codebase and have a LOCAL model on this machine read the relevant files and answer it \u2014 free, no paid tokens. Name the files in `paths`; without them, files are chosen by a symbol-index + text search for the identifiers in the question. Use it for "how does X work", "what calls Y", "summarize these files" before reading large files yourself. Answers cite path:line and are cached until a file changes. If the local model runs out of time you get the search hits instead.',
  parameters: {
    type: "object",
    properties: {
      question: { type: "string", description: 'What you want to know, naming identifiers where you can, e.g. "how does resolveMembership pick the tenant?".' },
      paths: { type: "array", items: { type: "string" }, description: `Optional repo-relative files to read (max ${MAX_PATHS}).` }
    },
    required: ["question"]
  },
  requires: ["repo.read", "local.research"],
  async execute(args, ctx) {
    const question = typeof args.question === "string" ? args.question.trim() : "";
    if (!question) return { data: { ok: false, error: "question is required" } };
    const research = ctx.caps.research;
    if (!research) return { data: { ok: false, error: "No local model is available on this machine right now." } };
    const named2 = Array.isArray(args.paths) ? [...new Set(args.paths.filter((p) => typeof p === "string" && p.trim() !== "").map((p) => p.trim()))].slice(0, MAX_PATHS) : [];
    const hits3 = await preSearch(question, {
      ...ctx.caps.symbols ? { findSymbol: (q) => ctx.caps.symbols.find(q, { limit: 20 }) } : {},
      ...ctx.caps.repoRead ? { searchText: (q, signal) => ctx.caps.repoRead.searchCode(q, void 0, signal ? { signal } : void 0) } : {}
    }, ctx.signal ? { signal: ctx.signal } : {}).catch(() => null);
    const chosen = named2.length > 0 ? named2 : hits3 ? preSearchFiles(hits3) : [];
    if (chosen.length === 0) {
      return { data: { ok: false, question, error: "No files matched the question \u2014 pass `paths`, or name an identifier from the code." } };
    }
    const fingerprints = await research.fingerprint(chosen);
    const files2 = fingerprints.map((f) => f.path);
    if (files2.length === 0) return { data: { ok: false, question, error: `None of these files could be read: ${chosen.join(", ")}` } };
    const key = researchCacheKey(question, fingerprints);
    const cached = await research.cache?.get(key).catch(() => void 0);
    if (cached) return { data: { ok: true, question, files: files2, answer: cached, cached: true } };
    const excerpts = await readExcerpts(ctx, files2, hits3);
    const deadline = deadlineSignal(research.timeLimitMs ?? DEFAULT_TIME_LIMIT_MS, ctx.signal);
    const partial = (reason) => ({
      data: { ok: true, partial: true, question, files: files2, reason, ...hits3?.block ? { hits: hits3.block } : {}, note: "The local model did not finish \u2014 these are the deterministic search hits. Read the files they name directly." }
    });
    try {
      const stopped = new Promise((_, reject) => {
        if (deadline.signal.aborted) reject(deadline.signal.reason ?? new Error("aborted"));
        deadline.signal.addEventListener("abort", () => reject(deadline.signal.reason ?? new Error("aborted")), { once: true });
      });
      stopped.catch(() => void 0);
      const answer2 = (await Promise.race([research.complete(researchMessages(question, excerpts), deadline.signal), stopped])).trim();
      if (!answer2) return partial("the local model returned an empty answer");
      await research.cache?.set(key, answer2).catch(() => void 0);
      return { data: { ok: true, question, files: files2, answer: answer2 } };
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      return partial(deadline.timedOut() ? "the local model ran out of time" : `the local model failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      deadline.dispose();
    }
  }
});

// ../packages/agent-tools/src/knowledge/viewSpec.ts
var VIEW_IDS = ["transit", "system", "graph", "3d", "map", "heat", "style", "features", "sequence", "flow", "list"];
var VIEW_HEIGHTS = ["loc", "parts", "changes"];
var HEIGHTS = VIEW_HEIGHTS;
var VIEW_SPEC_LIMITS = { text: 512, refs: 200, pieces: 50 };
var OPTIONAL_TEXTS = ["say", "scope", "select", "lens", "colourBy"];
var isText = (v) => typeof v === "string" && v.length <= VIEW_SPEC_LIMITS.text;
var isTexts = (v, cap) => Array.isArray(v) && v.length <= cap && v.every(isText);
var isOneOf = (v, values) => typeof v === "string" && values.includes(v);
function parseViewSpec(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return void 0;
  const v = value;
  if (!isText(v.title) || !v.title.trim() || !isOneOf(v.view, VIEW_IDS)) return void 0;
  const spec2 = { title: v.title, view: v.view, pieces: [] };
  for (const key of OPTIONAL_TEXTS) {
    const text = v[key];
    if (text === void 0) continue;
    if (!isText(text)) return void 0;
    spec2[key] = text;
  }
  if (v.line !== void 0) {
    if (!Number.isInteger(v.line) || v.line < 1) return void 0;
    spec2.line = v.line;
  }
  if (v.highlight !== void 0) {
    if (!isTexts(v.highlight, VIEW_SPEC_LIMITS.refs)) return void 0;
    spec2.highlight = [...v.highlight];
  }
  if (v.pieces !== void 0) {
    if (!isTexts(v.pieces, VIEW_SPEC_LIMITS.pieces)) return void 0;
    spec2.pieces = [...v.pieces];
  }
  if (v.height !== void 0) {
    if (!isOneOf(v.height, HEIGHTS)) return void 0;
    spec2.height = v.height;
  }
  if (v.dimOthers !== void 0) {
    if (typeof v.dimOthers !== "boolean") return void 0;
    spec2.dimOthers = v.dimOthers;
  }
  return spec2;
}

// ../packages/agent-tools/src/knowledge/visualizerTool.ts
var failed = (error) => ({ data: { ok: false, error } });
var visualizerShowTool = defineTool({
  name: "visualizer_show",
  description: "Show something in the code visualizer: pick a view, optionally drill to, select or highlight node refs. Returns how much was drawn, which refs are not on the map (`missing`), and `pending`: refs accepted but not yet confirmed lit because the map is truncated.",
  parameters: {
    type: "object",
    properties: {
      title: { type: "string", description: "What this view shows." },
      say: { type: "string", description: "One sentence shown with the view." },
      view: { type: "string", enum: [...VIEW_IDS] },
      scope: { type: "string", description: "Node ref to drill to." },
      select: { type: "string", description: "Node ref to select." },
      line: { type: "integer", minimum: 1 },
      highlight: { type: "array", items: { type: "string" }, description: "Node refs to highlight." },
      dimOthers: { type: "boolean" },
      lens: { type: "string" },
      colourBy: { type: "string", description: "A metric id such as owner or churn." },
      height: { type: "string", enum: [...VIEW_HEIGHTS] },
      pieces: { type: "array", items: { type: "string" } }
    },
    required: ["title", "view"]
  },
  requires: ["visualizer.view"],
  async execute(args, ctx) {
    const visualizer = ctx.caps.visualizer;
    if (!visualizer) return failed("No visualizer is available on this surface.");
    const spec2 = parseViewSpec(args);
    if (!spec2) return failed(`Invalid view: give a title, a view (one of ${VIEW_IDS.join(", ")}) and well-formed optional fields.`);
    try {
      const { drawn, missing, pending } = await visualizer.show(spec2);
      return { data: { ok: true, drawn, missing, ...pending?.length ? { pending } : {} } };
    } catch (error) {
      return failed(error instanceof Error ? error.message : String(error));
    }
  }
});

// ../packages/agent-tools/src/knowledge/dossier/build.ts
var import_knowledge8 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/codeNodes.ts
var import_knowledge3 = require("@seanhogg/builderforce-memory/knowledge");
var import_working2 = require("@seanhogg/builderforce-memory/working");
var import_ingest = require("@seanhogg/builderforce-memory/ingest");
var CODE_PACK_ID = "code";
var CODE_BADGES = {
  /** The symbol extractor's language family (`js`, `python`, …). */
  language: "language",
  /** Definitions in the file. */
  symbols: "symbols",
  /** Exported definitions in the file. */
  exports: "exports",
  /** knip: `'file'` when the whole file is unused. */
  unused: "unused",
  /** knip: unused exports in the file. */
  unusedExports: "unusedExports",
  /** knip: unused dependencies declared by the file (a package manifest). */
  unusedDependencies: "unusedDependencies",
  /** knip: the names of the file's unused exports, sorted and comma-joined: one `unused-export` finding each (PRD 41 §C3). */
  unusedExportNames: "unusedExportNames",
  /** knip: the names of the manifest's unused dependencies, sorted and comma-joined: one `unused-dependency` finding each. */
  unusedDependencyNames: "unusedDependencyNames",
  /** Lines in the file (deterministic): the god-module finding's size measure. */
  lines: "lines",
  /** Sum of cyclomatic complexity over the file's functions (deterministic). */
  complexity: "complexity",
  /** The worst function's cyclomatic complexity (deterministic). */
  maxComplexity: "maxComplexity",
  /** 0..1 line coverage from `coverage-final.json` / `lcov.info` under the root (runtime). */
  coverage: "coverage",
  /** Commits touching the file in the last 90 days, from the host's `HistoryPort` (deterministic). */
  churn: "churn",
  /** The file's co-change partners over the last year of history (memory's `encodeCoChange`, PRD 38 P4); absent with none. */
  coChange: import_knowledge3.COCHANGE_BADGE,
  /** First CODEOWNERS owner of the file (deterministic). */
  owner: "owner",
  /** Comma-separated design-pattern ids (heuristic). */
  patterns: "patterns",
  /** `METHOD path` route registrations joined by `;`, capped at 50 (deterministic). */
  routes: "routes",
  /** The rule that placed the file's layer: `folder`, `name` or `imports`. */
  layerRule: "layerRule",
  /** `1` on a package entry point a manifest names (`main` / `bin` / `exports`): layer resolution reads it, never the filesystem. */
  entry: "entry",
  /** Comma-joined ids of the known external services the file imports (`postgres,llm`), from `externalServices.ts` (deterministic). */
  externals: "externals",
  /** Comma-joined concurrency the file starts (`durable-object:ChatRoom,poller`), from `codeConcurrency.ts` (deterministic). */
  concurrency: "concurrency",
  /** `@builderforce/code-shield`'s 0..100 risk score for the file (deterministic); present only above 0. */
  securityRisk: "securityRisk",
  /** The rule ids behind `securityRisk`, sorted and comma-joined, capped: ids only, never matched text. */
  securityRules: "securityRules"
};

// ../packages/agent-tools/src/knowledge/dossier/extractors/support.ts
var import_knowledge5 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/deploy/deployNodes.ts
var import_knowledge4 = require("@seanhogg/builderforce-memory/knowledge");
var DEPLOY_TYPES = { unit: "deployable-unit", binding: "deploy-binding" };
var DEPLOY_BADGES = {
  type: "type",
  unitKind: "unitKind",
  runtime: "runtime",
  /** Comma-joined port numbers. */
  ports: "ports",
  /** Comma-joined env var NAMES (capped at 40). */
  env: "env",
  /** `;`-joined schedules. */
  cron: "cron",
  /** Comma-joined root-relative folders / files it builds from ('.' = the root). */
  source: "source",
  /** Comma-joined `kind:name` of its bindings. */
  bindings: "bindings",
  /** Comma-joined queue names it sends to / consumes. */
  produces: "produces",
  consumes: "consumes",
  externals: CODE_BADGES.externals,
  /** Binding nodes: what kind of resource it is. */
  bindingKind: "bindingKind",
  /** The descriptor's file node: its family (`wrangler`, `compose`, …) and how many units it declares. */
  deploy: "deploy",
  units: "units",
  /** A package.json's `workspaces` globs, comma-joined. */
  workspaces: "workspaces"
};
var UNIT_PREFIX = `ent:${CODE_PACK_ID}:unit:`;
var BINDING_PREFIX = `ent:${CODE_PACK_ID}:binding:`;

// ../packages/agent-tools/src/knowledge/dossier/extractors/what/data.ts
var DEPLOY_NODE_TYPES = new Set(Object.values(DEPLOY_TYPES));

// ../packages/agent-tools/src/knowledge/dossier/extractors/where/area.ts
var import_knowledge6 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/dossier/algorithms/testIntent.ts
var QUOTED = String.raw`(['"\x60])((?:\\.|(?!\1)[^\\\n])+)\1`;
var BLOCK = String.raw`(?<![.\w])(?:describe|it|test|context)`;
var PLAIN = new RegExp(String.raw`${BLOCK}(?:\.(?:only|skip|concurrent|todo))*\s*\(\s*${QUOTED}`, "g");
var EACH = new RegExp(String.raw`${BLOCK}(?:\.\w+)*\.each\b[\s\S]{0,600}?[)\x60]\s*\(\s*${QUOTED}`, "g");

// ../packages/agent-tools/src/knowledge/dossier/extractors/how/flow.ts
var import_knowledge7 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/dossier/model.ts
var DOSSIER_FACETS = ["who", "what", "where", "when", "why", "how"];

// ../packages/agent-tools/src/knowledge/dossier/build.ts
var MAX_SCOPE_QUERY_CHARS = 512;

// ../packages/agent-tools/src/knowledge/dossier/dossierTool.ts
var MAX_ROOT_ID_CHARS = 256;
var failed2 = (error) => ({ data: { ok: false, error } });
var textArg = (value) => typeof value === "string" ? value.trim() : "";
var codeDossierTool = defineTool({
  name: "code_dossier",
  description: "Who, what, where, when, why and how for a part of this codebase, derived deterministically from the knowledge graph, git history and file text. Every answer cites its evidence; a facet with no answer is listed as a gap with the reason. Interpret the result; do not guess beyond it.",
  parameters: {
    type: "object",
    properties: {
      scope: { type: "string", description: "A node ref, repo-relative path, path suffix or symbol name. Omit for the whole root." },
      facets: { type: "array", items: { type: "string", enum: [...DOSSIER_FACETS] }, description: "Only these facets." },
      rootId: { type: "string", description: "Another open root, by id. Omit for the current one." }
    }
  },
  requires: ["knowledge.dossier"],
  async execute(args, ctx) {
    const capability = ctx.caps.dossier;
    if (!capability) return failed2("No code dossier is available on this surface.");
    const scope = textArg(args.scope);
    const rootId = textArg(args.rootId);
    if (scope.length > MAX_SCOPE_QUERY_CHARS) return failed2(`scope is longer than ${MAX_SCOPE_QUERY_CHARS} characters.`);
    if (rootId.length > MAX_ROOT_ID_CHARS) return failed2(`rootId is longer than ${MAX_ROOT_ID_CHARS} characters.`);
    const asked = Array.isArray(args.facets) ? args.facets : [];
    const facets = DOSSIER_FACETS.filter((f) => asked.includes(f));
    try {
      const dossier = await capability.dossier({
        ...scope ? { scope } : {},
        ...rootId ? { rootId } : {},
        ...facets.length > 0 ? { facets } : {}
      });
      return { data: { ok: true, dossier } };
    } catch (error) {
      return failed2(error instanceof Error ? error.message : String(error));
    }
  }
});

// ../packages/agent-tools/src/knowledge/dossier/tools.ts
var DOSSIER_TOOLS = [codeDossierTool, visualizerShowTool];

// ../packages/agent-tools/src/scopeArg.ts
var SAFE_SCOPE = /^[a-zA-Z0-9_.][a-zA-Z0-9_./-]*$/;
function scopeArgError(scope) {
  return !SAFE_SCOPE.test(scope) || scope.split("/").includes("..") ? "path must be a relative project directory without traversal or shell syntax" : null;
}

// ../packages/agent-tools/src/codeAnalysis.ts
var import_knowledge9 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/layerRules.ts
var import_knowledge10 = require("@seanhogg/builderforce-memory/knowledge");
var LAYER_RULE_PREFIX = "kg-layer";
function alternation(globs) {
  if (globs.length === 0) return void 0;
  return globs.map((g) => `(?:${(0, import_knowledge10.globToRegExp)(g).source})`).join("|");
}
function matchOf(rule, earlier) {
  const not = alternation(earlier.flatMap((r) => r.match));
  return { path: alternation(rule.match), ...not ? { pathNot: not } : {} };
}
function toLayerRules(reg) {
  if (!reg.allow) return [];
  const ordered = reg.partitions;
  const named2 = ordered.filter((r) => r.id !== import_knowledge10.TOP_LEVEL_FOLDER && r.match.length > 0);
  const matchById = new Map(named2.map((r) => [r.id, matchOf(r, ordered.slice(0, ordered.indexOf(r)))]));
  const rules = [];
  for (const from of named2) {
    for (const to of named2) {
      const verdict = (0, import_knowledge10.verdictOf)(from.id, to.id, reg);
      if (verdict !== "upward" && verdict !== "skips") continue;
      rules.push({
        name: `${LAYER_RULE_PREFIX}-${from.id}-to-${to.id}`,
        comment: `${from.id} may not use ${to.id} (${verdict})`,
        severity: verdict === "upward" ? "error" : "warn",
        from: matchById.get(from.id),
        to: matchById.get(to.id)
      });
    }
  }
  return rules;
}

// ../packages/agent-tools/src/analyzerPins.ts
var TYPESCRIPT_PIN = "typescript@6.0.2";
var OXC_PINS = {
  "oxc-parser": "0.161.0",
  "oxc-resolver": "11.24.2"
};
var IMPORT_GRAPH_VERSION = `1.0.0+oxc-${OXC_PINS["oxc-parser"]}`;
var ANALYZER_VERSIONS = {
  "import-graph": IMPORT_GRAPH_VERSION,
  jscpd: "4.0.5",
  knip: "6.52.0"
};
var BUNDLED_NPM_PINS = {
  jscpd: ANALYZER_VERSIONS.jscpd,
  knip: ANALYZER_VERSIONS.knip,
  ...OXC_PINS,
  typescript: TYPESCRIPT_PIN.slice(TYPESCRIPT_PIN.lastIndexOf("@") + 1)
};

// ../packages/agent-tools/src/delta/adapters/analyzer.ts
var ANALYZER_TIMEOUT_MS = 5 * 6e4;
var skipped = (tool, reason, version = "") => ({ tool, version, status: "skipped", reason, findings: [] });
var failed3 = (tool, reason, version = "") => ({ tool, version, status: "failed", reason, findings: [] });
var runFailure = (r) => r.overflow ? "output-too-large" : r.timedOut ? "timeout" : "exit-failed";
var cutShort = (r) => !!r.timedOut || !!r.overflow;
var ignoredGlobs = (ignored) => (ignored ?? []).map((d) => `${d.replace(/\/+$/, "")}/**`);
function ignoredRegex(ignored) {
  const dirs = (ignored ?? []).map((d) => d.replace(/\/+$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return dirs.length > 0 ? `^(?:${dirs.join("|")})(?:/|$)` : void 0;
}
function bundledArgv(side, tool, args) {
  const entry = side.entries[tool];
  return entry ? ["node", entry, ...args] : void 0;
}
var missingReason = (side) => side.bundled ? "analyzer-unavailable" : "tool-absent";

// ../packages/agent-tools/src/analyzerSpecs.ts
function spec(name, version, bin, args) {
  const packages = [`${name}@${version}`];
  return { name, version, packages, bin, args, command: analyzerCommand({ packages, bin, args }, ".") };
}
function inHouse(name, version, bin, args) {
  return { name, version, packages: [], bin, args, command: void 0 };
}
var ANALYZERS = [
  // The import graph (oxc parser + resolver, no TypeScript compiler API): `@builderforce/code/importGraph/node`'s CLI.
  inHouse("import-graph", ANALYZER_VERSIONS["import-graph"], "import-graph", "--config=.builderforce/code-analysis/dependencies.json {scope}"),
  spec("jscpd", ANALYZER_VERSIONS.jscpd, "jscpd", "--silent --reporters=json --min-lines=5 --min-tokens=50 --ignore=**/node_modules/**,**/.git/**,**/dist/**,**/out/**,**/build/**,**/.builderforce/** --output=.builderforce/code-analysis {scope}"),
  spec("knip", ANALYZER_VERSIONS.knip, "knip", "--reporter=json --no-progress")
];
var bundled;
function bundledAnalyzers() {
  return bundled;
}
function analyzerCommand(a, scope, entry) {
  const args = a.args.replace("{scope}", () => scope);
  return entry ? `node "${entry}" ${args}` : `npm exec --yes ${a.packages.map((p) => `--package=${p}`).join(" ")} --call="${a.bin} ${args}"`;
}
function parseAnalyzerJson(text) {
  const start = text.indexOf("{");
  if (start < 0) throw new Error("No JSON report in analyzer output");
  let depth = 0, quoted = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error("Truncated analyzer JSON report");
}
function importGraphConfig(partitions) {
  const forbidden = partitions ? toLayerRules(partitions) : [];
  return {
    ...forbidden.length ? { forbidden } : {},
    options: { exclude: { path: "(^|/)(node_modules|[.]git|[.]builderforce|dist|out|build)(/|$)" } }
  };
}
function importGraphConfigWith(partitions, ignored) {
  const config = importGraphConfig(partitions);
  const extra = ignoredRegex(ignored);
  if (!extra) return config;
  const options = config.options ?? {};
  const base = options.exclude?.path;
  return { ...config, options: { ...options, exclude: { ...options.exclude ?? {}, path: base ? `${base}|${extra}` : extra } } };
}

// ../packages/agent-tools/src/knowledge/workspaceFingerprint.ts
var import_ingest2 = require("@seanhogg/builderforce-memory/ingest");

// ../packages/agent-tools/src/knowledge/fsDirectorySource.ts
var import_knowledge12 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/knowledgeWalk.ts
var BUILDERFORCE_INPUTS = /* @__PURE__ */ new Set([".builderforce/ignore", ".builderforce/partitions.json"]);
function isBuilderforceState(rel2) {
  const path = toPosixPath(rel2);
  return path.split("/").includes(".builderforce") && !BUILDERFORCE_INPUTS.has(path);
}

// ../packages/agent-tools/src/knowledge/statWalk.ts
var import_knowledge11 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/shaCache.ts
function createShaCache(opts = {}) {
  const max = opts.max ?? 8;
  const now = opts.now ?? (() => Date.now());
  const entries = /* @__PURE__ */ new Map();
  const join2 = (key, entry, signal) => {
    entry.waiting += 1;
    if (!signal) return;
    const stop = () => {
      entry.stopped += 1;
      if (entry.settled || entry.stopped < entry.waiting) return;
      entry.controller.abort();
      if (entries.get(key) === entry) entries.delete(key);
    };
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  };
  return {
    getOrRun(key, work, signal, runOpts) {
      if (key === null) return work(signal);
      const hit = entries.get(key);
      if (hit && !runOpts?.fresh && (hit.expires === void 0 || hit.expires > now())) {
        join2(key, hit, signal);
        entries.delete(key);
        entries.set(key, hit);
        return hit.run;
      }
      if (hit) entries.delete(key);
      const controller = new AbortController();
      const entry = { run: void 0, waiting: 0, stopped: 0, controller, settled: false };
      entries.set(key, entry);
      if (opts.maxPerGroup !== void 0 && opts.groupOf) {
        const group2 = opts.groupOf(key);
        const mine = [...entries.keys()].filter((k) => opts.groupOf(k) === group2);
        for (const k of mine.slice(0, Math.max(0, mine.length - opts.maxPerGroup))) entries.delete(k);
      }
      while (entries.size > max) entries.delete(entries.keys().next().value);
      join2(key, entry, signal);
      entry.run = work(controller.signal);
      const drop = () => {
        if (entries.get(key) === entry) entries.delete(key);
      };
      entry.run.then((value) => {
        entry.settled = true;
        const verdict = opts.keep ? opts.keep(value) : true;
        if (verdict === false) return drop();
        const lifetime = typeof verdict === "number" ? verdict : opts.ttlMs;
        if (lifetime !== void 0) entry.expires = now() + lifetime;
      }, () => {
        entry.settled = true;
        drop();
      });
      return entry.run;
    },
    clear: () => entries.clear(),
    get size() {
      return entries.size;
    }
  };
}

// ../packages/agent-tools/src/knowledge/workspaceFingerprint.ts
var GIT = "git --no-optional-locks";
var FINGERPRINT_TTL_MS = 2e3;
var REVIEW_INPUT_FILES = [".builderforce/ignore", ".builderforce/partitions.json"];
async function gitText(ctx, command) {
  try {
    const r = await shellRunWithStop(ctx, command);
    return r.exitCode === 0 ? (r.stdout ?? "").trimEnd() : null;
  } catch {
    return null;
  }
}
var pathOfStatusLine = (line) => line.slice(3).replace(/^"|"$/g, "");
var OBJECT_ID = /^[0-9a-f]{40,64}$/;
var WORKING_TREE_SCRIPT = [
  "set -e",
  `cd "$(${GIT} rev-parse --show-toplevel)"`,
  'idx="$(mktemp -u)"',
  `trap 'rm -f "$idx"' EXIT`,
  `cp "$(${GIT} rev-parse --git-path index)" "$idx" 2>/dev/null || true`,
  'export GIT_INDEX_FILE="$idx"',
  `${GIT} add -A -- . ':(exclude,glob)**/.builderforce/**'`,
  ...REVIEW_INPUT_FILES.map((f) => `if [ -f "${f}" ]; then ${GIT} add -f -- "${f}"; fi`),
  `${GIT} write-tree`
].join("\n");
async function workingTreeId(ctx) {
  const out = await gitText(ctx, WORKING_TREE_SCRIPT);
  const id = out?.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop();
  return id && OBJECT_ID.test(id) ? id : null;
}
async function readFingerprint(ctx) {
  const head = await gitText(ctx, `${GIT} rev-parse --show-toplevel --show-prefix HEAD`);
  const lines = head?.split(/\r?\n/) ?? [];
  const commit = lines.at(-1)?.trim();
  if (!commit || !OBJECT_ID.test(commit)) return { commit: null, branch: null, dirty: null };
  const prefix = lines.length >= 3 ? (lines[1] ?? "").trim().replace(/\/+$/, "") : "";
  const branch = (await gitText(ctx, `${GIT} branch --show-current`))?.trim() ?? null;
  const status = await gitText(ctx, `${GIT} status --porcelain --untracked-files=all`);
  if (status === null) return { commit, branch, dirty: null, prefix };
  const changes = status.split("\n").filter((line) => line.trim() && !isBuilderforceState(pathOfStatusLine(line)));
  if (changes.length === 0) return { commit, branch, dirty: false, prefix };
  const tree = await workingTreeId(ctx);
  return { commit, branch, dirty: true, prefix, ...tree ? { dirtyHash: (0, import_ingest2.hashText)(tree).slice(0, 16) } : {} };
}
var memos = /* @__PURE__ */ new WeakMap();
async function workspaceFingerprint(ctx) {
  const shell = ctx.caps.shell;
  if (!shell) return { commit: null, branch: null, dirty: null };
  let memo = memos.get(shell);
  if (!memo) memos.set(shell, memo = createShaCache({ ttlMs: FINGERPRINT_TTL_MS, max: 1 }));
  return memo.getOrRun("fingerprint", (shared) => readFingerprint({ caps: ctx.caps, ...shared ? { signal: shared } : {} }), ctx.signal);
}

// ../packages/agent-tools/src/delta/adapters/importGraph.ts
var import_ingest3 = require("@seanhogg/builderforce-memory/ingest");
var import_knowledge13 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/delta/adapters/bundledTool.ts
var ARTIFACTS = ".builderforce/code-analysis";
var npmExecArgv = (spec2, args) => ["npm", "exec", "--yes", ...spec2.packages.map((p) => `--package=${p}`), `--call=${spec2.bin} ${args.join(" ")}`];
async function runBundled(name, side, exec, signal, opts = {}) {
  const spec2 = ANALYZERS.find((a) => a.name === name);
  const entry = side.entries[name];
  const viaNpm = !entry && !side.bundled && opts.npmExec === true && spec2.packages.length > 0;
  if (!entry && !viaNpm) return skipped(name, missingReason(side), spec2.version);
  const scope = opts.scope ?? ".";
  let launched = false;
  let scratch;
  try {
    scratch = await exec.tempDir();
    const dir = scratch.path;
    const base = spec2.args.split(" ").map((a) => a.replace("{scope}", () => scope).replace(ARTIFACTS, () => dir));
    const args = opts.args ? opts.args(base) : base;
    const argv = viaNpm ? npmExecArgv(spec2, args) : bundledArgv(side, name, args);
    await opts.prepare?.(dir);
    const r = await exec.run(argv, { cwd: opts.cwd ? opts.cwd(side.dir, scope) : side.dir, timeoutMs: ANALYZER_TIMEOUT_MS, ...signal ? { signal } : {} });
    launched = true;
    if (!r.started) return skipped(name, "analyzer-unavailable", spec2.version);
    if (cutShort(r)) return failed3(name, runFailure(r), spec2.version);
    const text = opts.reportFile ? await exec.readText(`${dir}/${opts.reportFile}`) : r.stdout;
    if (!text) return entry && opts.silentIsUnavailable ? skipped(name, "analyzer-unavailable", spec2.version) : failed3(name, "exit-failed", spec2.version);
    try {
      const report3 = parseAnalyzerJson(text);
      if (!report3 || typeof report3 !== "object") return failed3(name, "invalid-report", spec2.version);
      const normalized = opts.normalize ? opts.normalize(report3) : report3;
      if (opts.validate && !opts.validate(normalized)) return failed3(name, "invalid-report", spec2.version);
      return { version: spec2.version, report: normalized };
    } catch {
      return failed3(name, "invalid-report", spec2.version);
    }
  } catch (error) {
    if (entry && !launched) return skipped(name, "analyzer-unavailable", spec2.version);
    return failed3(name, String(error).slice(0, 1e3), spec2.version);
  } finally {
    if (scratch) void scratch.dispose().catch(() => void 0);
  }
}
var isRunResult = (v) => "status" in v;

// ../packages/agent-tools/src/delta/adapters/importGraph.ts
var unresolvedImports = (report3) => report3.modules.flatMap((m) => m.dependencies ?? []).filter((d) => d.couldNotResolve).length;
var importGraphLaunch = {
  reportLabel: "dependency",
  unresolved: unresolvedImports,
  // The analysis's own configuration with the layer registry's rules (read from the BEFORE side by the host), plus the
  // folders git ignores in the after tree, so both sides measure one file universe.
  options: (side, exec) => ({
    prepare: (scratch) => exec.writeText(`${scratch}/dependencies.json`, JSON.stringify(importGraphConfigWith(side.partitions, side.ignored))),
    validate: (report3) => Array.isArray(report3.modules)
  })
};

// ../packages/agent-tools/src/delta/adapters/jscpd.ts
var import_knowledge14 = require("@seanhogg/builderforce-memory/knowledge");
var jscpdLaunch = {
  reportLabel: "duplication",
  options: (side) => {
    const extra = ignoredGlobs(side.ignored);
    const scopes = side.scopes && side.scopes.length > 0 ? [...side.scopes] : ["."];
    return {
      reportFile: "jscpd-report.json",
      args: (args) => args.map((a) => a.startsWith("--ignore=") && extra.length > 0 ? `${a},${extra.join(",")}` : a).flatMap((a, i, all) => i === all.length - 1 && a === "." ? scopes : [a]),
      validate: (report3) => Array.isArray(report3.duplicates)
    };
  }
};

// ../packages/agent-tools/src/delta/adapters/knip.ts
var import_knowledge15 = require("@seanhogg/builderforce-memory/knowledge");
function knipReportCompat(report3) {
  if (Array.isArray(report3.files) || !Array.isArray(report3.issues)) return report3;
  const files2 = report3.issues.filter((row2) => row2 && typeof row2.file === "string" && Array.isArray(row2.files) && row2.files.length > 0).map((row2) => row2.file);
  return { ...report3, files: files2 };
}
var knipLaunch = {
  reportLabel: "unused-code",
  options: () => ({
    // Knip analyses the directory it RUNS in, so the scope is its working directory rather than a `cd` written into the command.
    cwd: (dir, scope) => scope === "." ? dir : dir === "." ? scope : `${dir}/${scope}`,
    normalize: knipReportCompat,
    validate: (report3) => Array.isArray(report3.issues)
  })
};

// ../packages/agent-tools/src/delta/adapters/bundledLaunches.ts
var BUNDLED_LAUNCHES = {
  "import-graph": importGraphLaunch,
  jscpd: jscpdLaunch,
  knip: knipLaunch
};

// ../packages/agent-tools/src/knowledge/analysisRetention.ts
var FAILED_RETAIN_MS = 2 * 6e4;
var DETERMINISTIC_RETAIN_MS = 6 * 60 * 6e4;
var TRANSIENT_FAILURE = /time[ds]?[ -]?out|timeout|ETIMEDOUT|abort|cancel|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|socket hang up|fetch failed|network|EBUSY|EMFILE|ENOMEM|killed/i;
function isTransientToolFailure(tool) {
  return tool.status === "failed" && TRANSIENT_FAILURE.test(tool.error ?? "");
}

// ../packages/agent-tools/src/settleAnalyzer.ts
function failureText(reason, reportLabel) {
  if (reason === "invalid-report") return `Invalid ${reportLabel} report`;
  if (reason === "exit-failed") return "Analyzer output is empty or truncated; scan a smaller project";
  return reason ?? "Analyzer failed";
}
async function settleAnalyzer(analyzer, env) {
  const { name, version } = analyzer;
  const { l3 } = env;
  const done = (tool, raw = null) => ({ tool: { name, version, ...tool }, raw });
  const l3Key = l3 ? await l3.keyOf(name).catch(() => void 0) : void 0;
  const hit = l3 && l3Key ? await l3.cache.get(l3Key, name).catch(() => void 0) : void 0;
  if (hit?.raw !== void 0) return done({ status: "complete" }, hit.raw);
  const verdicts = l3 && l3Key ? l3.cache.verdicts : void 0;
  const known = verdicts ? await verdicts.get(l3Key).catch(() => void 0) : void 0;
  if (known) return done({ status: "failed", error: known.error });
  const fail = async (error, raw = null, durable = false) => {
    if (verdicts && (durable || !isTransientToolFailure({ status: "failed", error }))) await verdicts.put(l3Key, { status: "failed", error }).catch(() => void 0);
    return done({ status: "failed", error }, raw);
  };
  const launch = BUNDLED_LAUNCHES[name];
  const run = await runBundled(name, env.side, env.exec, void 0, { ...launch.options(env.side, env.exec), scope: env.scope, npmExec: true, silentIsUnavailable: true });
  if (isRunResult(run)) {
    const timeout = env.timedOut?.();
    if (timeout) return fail(timeout, null, true);
    return run.status === "skipped" ? done({ status: "not_measured", reason: "analyzer-unavailable" }) : fail(failureText(run.reason, launch.reportLabel));
  }
  const unresolved = launch.unresolved?.(run.report) ?? 0;
  if (unresolved) return fail(`${unresolved} imports could not be resolved; graph coverage is incomplete.`, run.report);
  try {
    if (l3 && l3Key) await l3.cache.put(l3Key, { result: l3.toResult(name, version, run.report), raw: run.report }).catch(() => void 0);
  } catch (error) {
    return fail(String(error).slice(0, 1e3));
  }
  return done({ status: "complete" }, run.report);
}

// ../packages/agent-tools/src/shellAnalyzerExec.ts
function base64Utf8(text) {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
var shellWord = (arg) => /\s/.test(arg) ? `"${arg}"` : arg;
var commandOf = (argv) => argv[0] === "node" && argv.length > 1 ? ["node", `"${argv[1]}"`, ...argv.slice(2).map(shellWord)].join(" ") : argv.map(shellWord).join(" ");
var nodeScript = (script) => `node -e "${script}"`;
function shellAnalyzerExec(ctx) {
  return {
    async run(argv, opts) {
      const cwd = opts.cwd !== "." ? opts.cwd : void 0;
      const r = await shellRunWithStop(ctx, commandOf(argv), cwd);
      return { started: true, exitCode: r.exitCode ?? null, stdout: r.stdout ?? "", stderr: "" };
    },
    async readText(path) {
      const file = await ctx.caps.repoRead.readFile(path);
      return file.truncated ? void 0 : file.content;
    },
    async writeText(path, text) {
      const dir = path.slice(0, path.lastIndexOf("/"));
      const r = await shellRunWithStop(ctx, nodeScript(`const f=require('fs');f.mkdirSync('${dir}',{recursive:true});f.writeFileSync('${path}',Buffer.from('${base64Utf8(text)}','base64'))`));
      if (!r.ok) throw new Error(`Could not write ${path}`);
    },
    async tempDir() {
      const path = `.builderforce/code-analysis/${crypto.randomUUID()}`;
      const r = await shellRunWithStop(ctx, nodeScript(`require('fs').mkdirSync('${path}',{recursive:true})`));
      if (!r.ok) throw new Error("Could not create the analysis output directory");
      return { path, dispose: async () => void 0 };
    }
  };
}

// ../packages/agent-tools/src/codeAnalysisTool.ts
function createAnalyzeCodebaseTool(options = {}) {
  const l3 = options.l3;
  const timeoutMs = options.analyzerTimeoutMs ?? ANALYZER_TIMEOUT_MS;
  return defineTool({
    name: "analyze_codebase",
    description: "Measure JS/TS import edges and cycles (runtime and type-only, apart) and layer-rule violations with the built-in import graph, duplicate code with jscpd, and unused-file/export/dependency candidates with Knip. Runs the analyzers bundled with the host when it ships them; jscpd and Knip otherwise download their pinned packages through npm cache on first use, and the import graph (built in, no npm form) is not_measured where the host does not bundle it. An analyzer that cannot start is reported not_measured, never as zero findings. Writes per-scan artifacts under .builderforce/code-analysis. The audit host saves the full snapshot for the visualizer; cloud images return a bounded summary after upload. Report findings normally after this tool. Preserve failed-tool coverage; do not claim missing results are clean.",
    parameters: { type: "object", properties: { path: { type: "string", description: "Relative project/package directory; use a smaller package for large monorepos. Defaults to repository root." } } },
    requires: ["shell", "repo.read"],
    async execute(args, ctx) {
      const scope = typeof args.path === "string" ? args.path : ".";
      const scopeError = scopeArgError(scope);
      if (scopeError) return { data: { error: scopeError } };
      const tools = [];
      const id = crypto.randomUUID();
      const outputs = [];
      const ignored = l3 ? await l3.ignored().catch(() => []) : void 0;
      const entries = bundledAnalyzers();
      const side = {
        side: "after",
        dir: ".",
        changed: [],
        entries: entries ?? {},
        bundled: entries !== void 0,
        ...ignored ? { ignored } : {},
        ...options.partitions ? { partitions: options.partitions } : {}
      };
      for (const analyzer of ANALYZERS) {
        options.onToolStarted?.(analyzer.name);
        const began = Date.now();
        const deadline = AbortSignal.timeout(timeoutMs);
        const toolCtx = { ...ctx, signal: ctx.signal ? AbortSignal.any([ctx.signal, deadline]) : deadline };
        const timedOut = () => deadline.aborted && !ctx.signal?.aborted ? `${analyzer.name} timed out after ${Math.round(timeoutMs / 1e3)}s` : void 0;
        const settled = await settleAnalyzer(analyzer, { exec: shellAnalyzerExec(toolCtx), side, scope, timedOut, ...l3 ? { l3 } : {} });
        outputs.push(settled.raw);
        const tool = { ...settled.tool, ms: Date.now() - began };
        tools.push(tool);
        options.onToolSettled?.(tool);
      }
      const { commit, branch, dirty, dirtyHash } = await workspaceFingerprint(ctx);
      const remote = (await gitText(ctx, `${GIT} remote get-url origin`))?.trim().replace(/^git@github.com:/, "https://github.com/").replace(/\.git$/, "");
      const repository = remote && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(remote) ? remote : void 0;
      const snapshot = {
        version: 1,
        id,
        capturedAt: (/* @__PURE__ */ new Date()).toISOString(),
        source: { commit, branch, scope, dirty, ...dirtyHash ? { dirtyHash } : {}, ...repository ? { repository } : {} },
        tools,
        ...(0, import_knowledge9.normalizeAnalysis)(outputs[0], outputs[1], outputs[2], scope)
      };
      return { data: { snapshot } };
    }
  });
}
var analyzeCodebaseTool = createAnalyzeCodebaseTool();

// ../packages/code/src/measure/lineCounts.ts
function physicalLineCount(text) {
  if (text.length === 0) return 0;
  let n = 1;
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) n++;
  return text.endsWith("\n") ? n - 1 : n;
}
function codeLineCount(text, path) {
  const masked = maskSource(text, codeLanguageOf(path)).code;
  let n = 0;
  for (const line of masked.split("\n")) if (line.trim() !== "") n++;
  return n;
}

// ../packages/code/src/measure/codeSize.ts
var GOD_FILE_LINES = 400;
var DEFAULT_TOP_N = 25;
var isTestPath = (path) => /(^|\/)__tests__\//.test(path) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(path);
var isMeasuredCodePath = (path) => isCodeLanguage(codeLanguageOf(path));
var isProductionCodePath = (path) => isMeasuredCodePath(path) && !isTestSourcePath(path);
function topDirOf(path) {
  const p = path.replace(/\\/g, "/").replace(/^\.?\//, "");
  const i = p.indexOf("/");
  return i < 0 ? "." : p.slice(0, i);
}
function summarizeCodeSize(files2, opts = {}) {
  const topN = opts.topN ?? DEFAULT_TOP_N;
  const out = { files: 0, physicalLines: 0, codeLines: 0, testCodeLines: 0, godFiles: 0, largest: [], byTopDir: {} };
  const sizes = [];
  for (const f of files2) {
    if (!isMeasuredCodePath(f.path)) continue;
    const physical = physicalLineCount(f.text), code = codeLineCount(f.text, f.path);
    const test = isTestSourcePath(f.path);
    const dir = out.byTopDir[topDirOf(f.path)] ??= { code: 0, test: 0 };
    out.files++;
    out.physicalLines += physical;
    if (test) {
      out.testCodeLines += code;
      dir.test += code;
      continue;
    }
    out.codeLines += code;
    dir.code += code;
    if (physical > GOD_FILE_LINES) out.godFiles++;
    sizes.push({ path: f.path, physicalLines: physical });
  }
  out.largest = sizes.sort((a, b) => b.physicalLines - a.physicalLines || (a.path < b.path ? -1 : 1)).slice(0, Math.max(0, topN));
  return out;
}

// ../packages/agent-tools/src/measureCodeSize.ts
var DEFAULT_MEASURE_MAX_FILES = 5e3;
var HARD_MEASURE_MAX_FILES = 5e4;
var READ_CONCURRENCY = 8;
var MAX_REPORTED_SKIPS = 20;
var measuredPathsOf = (listed) => listed.filter((p) => p !== "" && isMeasuredCodePath(p) && !isInSkippedDir(p)).sort();
async function readAll(port, paths2) {
  const files2 = [];
  const skipped2 = [];
  const skip = (path, reason) => {
    if (skipped2.length < MAX_REPORTED_SKIPS) skipped2.push({ path, reason });
  };
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < paths2.length; i = next++) {
      if (port.signal?.aborted) return;
      const path = paths2[i];
      try {
        const text = await port.read(path);
        if (typeof text === "string") files2.push({ path, text });
        else skip(path, "unreadable");
      } catch (error) {
        skip(path, String(error));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, paths2.length) }, worker));
  return { files: files2, skipped: skipped2 };
}
async function measureCodeSize(port, opts = {}) {
  const scope = opts.scope ?? ".";
  const bad = scopeArgError(scope);
  if (bad) return { error: bad };
  const listed = await port.listTracked(scope);
  if (listed === null) return { error: "could not list tracked files (not a git repository?)" };
  const paths2 = measuredPathsOf(listed);
  const maxFiles = Math.min(HARD_MEASURE_MAX_FILES, Math.max(1, opts.maxFiles ?? DEFAULT_MEASURE_MAX_FILES));
  const { files: files2, skipped: skipped2 } = await readAll(port, paths2.slice(0, maxFiles));
  return {
    summary: summarizeCodeSize(files2, opts.topN === void 0 ? {} : { topN: opts.topN }),
    commit: await port.head(),
    scope,
    truncated: paths2.length > maxFiles,
    skipped: skipped2
  };
}

// ../packages/agent-tools/src/measureCodeSizeTool.ts
function codeSizePortOf(ctx) {
  const read = ctx.caps.repoRead;
  return {
    listTracked: async (scope) => {
      const out = await gitText(ctx, `${GIT} ls-files -z -- ${scope}`);
      return out === null ? null : out.split("\0");
    },
    read: async (path) => {
      const r = await read.readFile(path);
      return r.ok && typeof r.content === "string" ? r.content : void 0;
    },
    head: async () => await gitText(ctx, `${GIT} rev-parse HEAD`) || null,
    ...ctx.signal ? { signal: ctx.signal } : {}
  };
}
var measureCodeSizeTool = defineTool({
  name: "measure_code_size",
  description: "Measure the size of the code deterministically (no model call): production code lines (non-blank, non-comment), test code lines, files over 400 lines (god files), the largest files and a per top-folder breakdown, over the git-tracked files in a scope. Use it to show a before/after reduction. Returns { summary, commit, scope, truncated, skipped }.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "Relative directory to measure; defaults to the repository root." },
      maxFiles: { type: "number", description: `Most measured files to read (default ${DEFAULT_MEASURE_MAX_FILES}, at most ${HARD_MEASURE_MAX_FILES}).` }
    }
  },
  requires: ["shell", "repo.read"],
  async execute(args, ctx) {
    const scope = typeof args.path === "string" ? args.path : ".";
    const maxFiles = typeof args.maxFiles === "number" && Number.isFinite(args.maxFiles) ? Math.floor(args.maxFiles) : void 0;
    const measured2 = await measureCodeSize(codeSizePortOf(ctx), { scope, ...maxFiles === void 0 ? {} : { maxFiles } });
    return { data: { ...measured2 } };
  }
});

// ../packages/agent-tools/src/writeOverwriteGuard.ts
var WRITE_OVERWRITE_LARGE_BYTES = 2048;
var WRITE_OVERWRITE_SHRINK_RATIO = 0.5;
function utf8ByteLength2(text) {
  return new TextEncoder().encode(text).length;
}
var NOT_FOUND = /not found|no such file|enoent|does not exist|404\b/i;
function isNotFoundReadError(error) {
  return !!error && NOT_FOUND.test(error);
}
function probeFromRepoRead(read) {
  if (!read.ok) {
    if (isNotFoundReadError(read.error)) return { status: "missing" };
    return { status: "unreadable", reason: read.error?.trim() || "read failed" };
  }
  const content = read.content ?? "";
  if (read.truncated) {
    const contentLines = content === "" ? 0 : content.split(/\r?\n/).length;
    const totalLines = typeof read.totalLines === "number" && Number.isFinite(read.totalLines) ? read.totalLines : null;
    if (totalLines != null && contentLines > 0) {
      const windowBytes = utf8ByteLength2(content);
      return { status: "ok", bytes: Math.round(windowBytes * (totalLines / contentLines)), truncated: true };
    }
    return {
      status: "unreadable",
      reason: "read was truncated; refusing to overwrite without the full file"
    };
  }
  if (content === "") {
    if (read.totalLines === 0) return { status: "ok", bytes: 0 };
    return {
      status: "unreadable",
      reason: "read returned empty contents; refusing to treat that as an empty file"
    };
  }
  return { status: "ok", bytes: utf8ByteLength2(content) };
}
function refuseWriteOverwrite(probe, incoming) {
  if (probe.status === "missing") return null;
  if (probe.status === "unreadable") {
    return `cannot overwrite: ${probe.reason}. A failed or empty read is not an empty file \u2014 use edit_file after a successful read, or create a new path.`;
  }
  const incomingBytes = utf8ByteLength2(incoming);
  if (probe.bytes >= WRITE_OVERWRITE_LARGE_BYTES && incomingBytes < probe.bytes * WRITE_OVERWRITE_SHRINK_RATIO) {
    return `refusing to replace a large existing file (${probe.bytes} bytes) with a much smaller body (${incomingBytes} bytes). Use edit_file for surgical changes.`;
  }
  return null;
}

// ../packages/agent-tools/src/core-tools.ts
function refuseWriteScope(path, ctx) {
  const gate = ctx.writeScope;
  if (!gate) return null;
  const decision = writeAllowed(gate.scope, gate.paths, path, gate.roleName);
  return decision.allowed ? null : decision.reason ?? "write refused";
}
var listFilesTool = defineTool({
  name: "list_files",
  description: "List repo files (recursively) on the ticket branch so you can discover the existing codebase before editing. Optionally pass `path` to scope to a subdirectory. To FIND A FILE BY NAME, pass `glob` \u2014 e.g. `ROADMAP.md` (matches that filename at any depth, case-insensitive) or `src/**/*.test.ts`. Use `glob` instead of concluding a file is missing: a large repo's unfiltered listing is summarized to directories, but a `glob` always returns the matching files in full.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Optional repo-relative subdirectory to scope to, e.g. "src/components".' },
      glob: { type: "string", description: 'Optional filename/glob filter, e.g. "ROADMAP.md", "*.md", or "src/**/*.ts". Case-insensitive; a name with no "/" matches the basename at any depth.' }
    }
  },
  requires: ["repo.read"],
  async execute(args, ctx) {
    const sub = typeof args.path === "string" ? args.path : void 0;
    const glob = typeof args.glob === "string" && args.glob.trim() ? args.glob.trim() : void 0;
    const r = await ctx.caps.repoRead.listFiles(sub, glob);
    if (glob && r.ok && (r.paths?.length ?? 0) === 0) {
      return {
        data: {
          ...r,
          note: emptyGlobListingNote(glob, sub, r.truncated === true)
        }
      };
    }
    return { data: r };
  }
});
var searchCodeTool = defineTool({
  name: "search_code",
  description: 'Search the repo for a string/symbol in one call \u2014 use this FIRST to find where something is referenced instead of reading files one by one. Returns matching file paths with line fragments. Pass `query` as an EXACT substring/regex (a symbol, import path, or config key), NOT a natural-language phrase \u2014 a multi-word phrase rarely appears verbatim on one line and will match nothing. On a large monorepo, scope the search with `path` (a subdirectory) to search just that subtree. 0 results with `truncated:false` means the term does not appear (so "remove all references to X" then means there is nothing to remove \u2014 say so, do not invent a change); 0 results with `truncated:true` means the search was cut short before scanning everything \u2014 narrow it with `path` or a more specific `query` and try again, do NOT conclude the term is absent. Then read_file the matches you intend to edit.',
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "Exact text or symbol to find, e.g. a model id, function name, import path, or config key. NOT a natural-language phrase." },
      path: { type: "string", description: 'Optional repo-relative subdirectory to restrict the search to, e.g. "packages/brain-ui". Use this to avoid truncation on a big repo.' }
    },
    required: ["query"]
  },
  requires: ["repo.search"],
  async execute(args, ctx) {
    const query = typeof args.query === "string" ? args.query : "";
    if (!query.trim()) return { data: { ok: false, error: "query is required" } };
    const scope = typeof args.path === "string" && args.path.trim() ? args.path.trim() : void 0;
    const r = await ctx.caps.repoRead.searchCode(query, scope);
    if (r.ok && r.total === 0) {
      const note = r.truncated ? `Search was truncated before scanning the whole${scope ? " subtree" : " repo"} \u2014 this is NOT proof the term is absent. Re-run scoped to a subdirectory via \`path\`${scope ? " (a narrower one)" : ""}, or use a more specific \`query\`.` : `No matches${scope ? ` under "${scope}"` : ""} \u2014 the term is not referenced${scope ? " there (try without `path` to search the whole repo)" : ""}. If the task was to remove/replace it, there is nothing to change; say so instead of inventing an edit.`;
      return { data: { ...r, note } };
    }
    return { data: r };
  }
});
var readFileTool = defineTool({
  name: "read_file",
  description: "Read a repo file on the ticket branch. Returns up to " + READ_DEFAULT_LINE_LIMIT + " lines at a time: a large file comes back as a paginated line window (never a hard failure), and the result's `truncated`/`totalLines` tell you when more remains \u2014 read the next chunk by calling again with `offset`. To read several files at once pass `paths` (up to " + READ_FILE_MAX_PATHS + ') instead of `path`: you get `files`, one result per path. A first read of a large Markdown document also returns its `outline` (headings with line numbers) \u2014 page by heading line with `offset`. For a large JSON file (an i18n catalog, a config) pass `key` with a dot path such as "admin.visitorFlow" to get just that subtree instead of paging line windows. Always read a file before editing it so you preserve existing code and only change what is needed.',
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path, e.g. "src/feature.ts".' },
      paths: {
        type: "array",
        items: { type: "string" },
        maxItems: READ_FILE_MAX_PATHS,
        description: `Instead of \`path\`: up to ${READ_FILE_MAX_PATHS} repo-relative paths read in one call. offset/limit/key apply to each.`
      },
      offset: { type: "number", description: "1-based line to start reading from (for paging through a large file). Default 1." },
      limit: { type: "number", description: `Max lines to return. Default ${READ_DEFAULT_LINE_LIMIT}. Read the next window with offset = previous offset + returned lines.` },
      key: { type: "string", description: 'JSON files only: a dot path (e.g. "admin.visitorFlow") \u2014 returns that subtree, or its child keys when it is too large. Ignores offset/limit.' }
    }
  },
  requires: ["repo.read"],
  async execute(args, ctx) {
    const path = typeof args.path === "string" ? args.path : "";
    const paths2 = !path && Array.isArray(args.paths) ? args.paths.filter((p) => typeof p === "string" && p.trim() !== "") : [];
    if (!path && paths2.length === 0) return { data: { ok: false, error: "path is required (or paths: a list of up to " + READ_FILE_MAX_PATHS + ")" } };
    if (paths2.length > READ_FILE_MAX_PATHS) return { data: { ok: false, error: `paths takes at most ${READ_FILE_MAX_PATHS} files per call \u2014 split the rest into another read_file` } };
    const opts = {
      offset: typeof args.offset === "number" && args.offset > 0 ? Math.floor(args.offset) : void 0,
      limit: typeof args.limit === "number" && args.limit > 0 ? Math.floor(args.limit) : void 0,
      key: typeof args.key === "string" ? args.key.trim() : ""
    };
    if (!path) return { data: { ok: true, files: await readManyFiles(paths2, opts, ctx.caps, ctx.outlineFirstReads) } };
    return { data: await readOneFile(path, opts, ctx.caps, ctx.outlineFirstReads) };
  }
});
var writeFileTool = defineTool({
  name: "write_file",
  description: 'Create a new file, or replace a whole file you have already read, with its complete contents. Prefer edit_file for surgical changes to an existing file \u2014 write_file refuses to replace a large existing file with a much smaller body, and a failed or empty read of a path you are about to overwrite is a hard stop (not an empty file). New-file create (read 404 / not found) is still allowed. How the write lands depends on the surface: in an editor/on-prem workspace it edits the file in place; in a cloud/review run it is staged on the ticket branch as a reviewable pending change. Do NOT narrate a specific mechanism (e.g. "opened a PR") \u2014 just state what the file now contains. Use once per deliverable file. Provide the FULL file content.',
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path, e.g. "src/feature.ts".' },
      content: { type: "string", description: "Complete file content (no placeholders)." },
      summary: { type: "string", description: "One-line description of the change." }
    },
    required: ["path", "content"]
  },
  requires: ["repo.write"],
  async execute(args, ctx) {
    const path = typeof args.path === "string" ? args.path : "";
    const content = typeof args.content === "string" ? args.content : "";
    const summary = typeof args.summary === "string" ? args.summary : void 0;
    if (!path || !content) return { data: { ok: false, error: "path and content are both required" } };
    const scopeRefusal = refuseWriteScope(path, ctx);
    if (scopeRefusal) return { data: { ok: false, error: scopeRefusal } };
    if (ctx.caps.repoRead) {
      let existing;
      try {
        existing = await ctx.caps.repoRead.readFile(path);
      } catch (err) {
        const reason = err instanceof Error ? err.message : "read failed";
        return {
          data: {
            ok: false,
            error: `cannot overwrite: ${reason}. A failed or empty read is not an empty file \u2014 use edit_file after a successful read, or create a new path.`
          }
        };
      }
      const refusal = refuseWriteOverwrite(probeFromRepoRead(existing), content);
      if (refusal) return { data: { ok: false, error: refusal } };
    }
    const r = await ctx.caps.repoWrite.writeFile(path, content, summary);
    return { data: r.ok ? { ok: true, branch: r.branch, commitUrl: r.commitUrl } : { ok: false, error: r.error } };
  }
});
var deleteFileTool = defineTool({
  name: "delete_file",
  description: 'Remove a file from the ticket branch so it does NOT ship in the pull request. Use this to clean up dead code: a stub/placeholder, an unreferenced file, or a file a PRIOR pass on this branch created that should not be part of the final change. The "Files already on this branch" list in your context shows what a prior pass left \u2014 reconcile against it. Verify the file is genuinely unused (search_code for its exports) before deleting. Deleting a file not on the branch is a no-op (reported back), not an error.',
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path to remove, e.g. "src/utils/email.ts".' },
      reason: { type: "string", description: 'One-line why this file should not ship (e.g. "stub superseded by existing email infra").' }
    },
    required: ["path"]
  },
  requires: ["repo.delete"],
  async execute(args, ctx) {
    const path = typeof args.path === "string" ? args.path : "";
    if (!path) return { data: { ok: false, error: "path is required" } };
    const scopeRefusal = refuseWriteScope(path, ctx);
    if (scopeRefusal) return { data: { ok: false, error: scopeRefusal } };
    const reason = typeof args.reason === "string" ? args.reason : void 0;
    const r = await ctx.caps.repoWrite.deleteFile(path, reason);
    if (r.ok && r.deleted === false) return { data: { ok: true, deleted: false, note: r.note } };
    return { data: r.ok ? { ok: true, deleted: true, branch: r.branch, commitUrl: r.commitUrl } : { ok: false, error: r.error } };
  }
});
var editFileTool = defineTool({
  name: "edit_file",
  description: "Make a surgical in-place edit to an existing file on the ticket branch: replace an exact snippet with new text, without rewriting the whole file. Read the file first so `old_string` matches EXACTLY (including indentation). `old_string` must be unique in the file unless you set `replace_all`. Prefer this over write_file for small changes to large files. A success returns `excerpt` \u2014 the edited lines with line numbers and a little context \u2014 so do NOT re-read the file to check the edit. A miss returns `nearest` \u2014 the closest matching line and its neighbours \u2014 copy `old_string` from there. To change SEVERAL files (or several spots) in one call, pass `edits`: an array of {path, old_string, new_string, replace_all?} (up to 20). A batch is ATOMIC \u2014 all edits apply or none, and on failure the result names the FIRST edit that did not match \u2014 so a multi-file refactor is one call, not a chain that can half-apply.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path, e.g. "src/feature.ts".' },
      old_string: { type: "string", description: "The exact text to replace (must match the file byte-for-byte)." },
      new_string: { type: "string", description: "The replacement text." },
      replace_all: { type: "boolean", description: "Replace every occurrence instead of requiring a unique match. Default false." },
      edits: {
        type: "array",
        maxItems: 20,
        description: "BATCH (instead of path/old_string/new_string): up to 20 {path, old_string, new_string, replace_all?} edits applied atomically in one call. All apply or none; a failure names the first edit that did not match.",
        items: {
          type: "object",
          properties: {
            path: { type: "string", description: 'Repo-relative path, e.g. "src/feature.ts".' },
            old_string: { type: "string", description: "The exact text to replace (must match the file byte-for-byte)." },
            new_string: { type: "string", description: "The replacement text." },
            replace_all: { type: "boolean", description: "Replace every occurrence. Default false." }
          },
          required: ["path", "old_string", "new_string"]
        }
      }
    },
    required: []
  },
  requires: ["repo.edit"],
  async execute(args, ctx) {
    if (Array.isArray(args.edits)) {
      for (const edit of args.edits) {
        if (edit && typeof edit === "object" && typeof edit.path === "string") {
          const refusal = refuseWriteScope(edit.path, ctx);
          if (refusal) return { data: { ok: false, error: refusal } };
        }
      }
      const plan = planBatchEdits(args.edits);
      if (plan.error) return { data: { ok: false, error: plan.error } };
      const read = async (p) => {
        const r2 = await ctx.caps.repoRead?.readFile(p);
        return r2 && r2.ok && typeof r2.content === "string" ? r2.content : null;
      };
      const batch = await applyBatchEdits(plan, {
        read,
        write: async (p, content) => {
          await ctx.caps.repoWrite.writeFile(p, content, "edit_file batch");
        }
      });
      if (!batch.ok) {
        const failed4 = batch.files[batch.files.length - 1];
        return { data: { ok: false, error: failed4.error ?? "batch failed", files: batch.files.map(({ content: _c, ...rest }) => rest) } };
      }
      return {
        data: {
          ok: true,
          batched: true,
          count: batch.files.length,
          files: batch.files.map(({ content: _c, ok, path: path2, error, nearest, ...facts }) => ({
            path: path2,
            ok,
            ...Object.keys(facts).length ? facts : {},
            ...error ? { error } : {},
            ...nearest ? { nearest } : {}
          }))
        }
      };
    }
    const path = typeof args.path === "string" ? args.path : "";
    const oldString = typeof args.old_string === "string" ? args.old_string : "";
    const newString = typeof args.new_string === "string" ? args.new_string : "";
    const replaceAll = args.replace_all === true;
    if (!path || !oldString) return { data: { ok: false, error: "path and old_string are required" } };
    const scopeRefusal = refuseWriteScope(path, ctx);
    if (scopeRefusal) return { data: { ok: false, error: scopeRefusal } };
    const r = await ctx.caps.repoWrite.editFile(path, oldString, newString, replaceAll);
    return {
      data: r.ok ? {
        ok: true,
        ...r.branch ? { branch: r.branch } : {},
        ...r.commitUrl ? { commitUrl: r.commitUrl } : {},
        replaced: r.replaced,
        ...r.region ? { region: r.region } : {},
        ...r.excerpt ? { excerpt: r.excerpt } : {}
      } : { ok: false, error: r.error, ...r.nearest ? { nearest: r.nearest } : {} }
    };
  }
});
var memoryRecallTool = defineTool({
  name: "memory_recall",
  description: "Recall durable facts from cross-run memory that are relevant to a query \u2014 decisions, fixes, project conventions, user preferences you (or another run) stored earlier. Call this FIRST when a task touches an area you may have worked before, instead of re-reading large files or history. Returns the most relevant stored entries (key + content); 0 results means nothing relevant is stored yet.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "What you want to remember about, e.g. a subsystem, decision, or convention." },
      limit: { type: "number", description: "Max entries to return (default 5)." }
    },
    required: ["query"]
  },
  requires: ["memory"],
  async execute(args, ctx) {
    const query = typeof args.query === "string" ? args.query : "";
    if (!query.trim()) return { data: { ok: false, error: "query is required" } };
    const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? args.limit : void 0;
    const r = await ctx.caps.memory.recall(query, limit);
    return { data: r };
  }
});
var memoryRememberTool = defineTool({
  name: "memory_remember",
  description: "Store ONE durable fact in cross-run memory so a future run can recall it instead of re-deriving it \u2014 a decision, a non-obvious fix, a project constraint, or a user preference. Keep content to one tight line. Use a stable, descriptive key (e.g. 'release-checklist', 'auth-flow'); reusing a key overwrites it. Do NOT store things the repo/git already records or facts that only matter to the current turn.",
  parameters: {
    type: "object",
    properties: {
      key: { type: "string", description: "Stable, descriptive identifier for the fact, e.g. 'deploy-command'." },
      content: { type: "string", description: "The fact, as one concise line." },
      tags: { type: "array", items: { type: "string" }, description: "Optional tags for grouping/filtering." },
      importance: { type: "number", description: "0\u20131; higher surfaces earlier. Default 0.5." },
      scope: {
        type: "string",
        enum: ["tenant", "project", "ticket", "agent"],
        description: "How widely this fact should be visible. 'agent' = only your own future runs (your private memory); 'ticket' = only this ticket's runs; 'project' (default) = every run on this project; 'tenant' = the whole workspace. Prefer the NARROWEST scope that is still true \u2014 a project convention is 'project', not 'tenant'."
      },
      ttl_days: {
        type: "number",
        description: "Forget automatically after this many days. Use it for anything time-bound (a release date, a temporary workaround, an in-flight migration). Omit only for facts that stay true indefinitely."
      }
    },
    required: ["key", "content"]
  },
  requires: ["memory"],
  async execute(args, ctx) {
    const key = typeof args.key === "string" ? args.key : "";
    const content = typeof args.content === "string" ? args.content : "";
    if (!key.trim() || !content.trim()) return { data: { ok: false, error: "key and content are required" } };
    const tags = Array.isArray(args.tags) ? args.tags.filter((t) => typeof t === "string") : void 0;
    const importance = typeof args.importance === "number" && Number.isFinite(args.importance) ? args.importance : void 0;
    const scope = MEMORY_SCOPES.includes(args.scope) ? args.scope : void 0;
    const ttlDays = typeof args.ttl_days === "number" && Number.isFinite(args.ttl_days) && args.ttl_days > 0 ? args.ttl_days : void 0;
    const r = await ctx.caps.memory.remember(key, content, { tags, importance, scope, ttlDays });
    return { data: r };
  }
});
var MEMORY_SCOPES = ["tenant", "project", "ticket", "agent"];
var memoryForgetTool = defineTool({
  name: "memory_forget",
  description: "Delete one stored fact from cross-run memory by its key. Use when a fact you (or an earlier run) stored has become WRONG \u2014 a decision was reversed, a workaround was removed, a convention changed. Correcting a fact is memory_remember with the same key; this is for facts that should no longer exist at all.",
  parameters: {
    type: "object",
    properties: { key: { type: "string", description: "The key of the fact to delete." } },
    required: ["key"]
  },
  requires: ["memory", "memory.forget"],
  async execute(args, ctx) {
    const key = typeof args.key === "string" ? args.key : "";
    if (!key.trim()) return { data: { ok: false, error: "key is required" } };
    const r = await ctx.caps.memory.forget(key);
    return { data: r };
  }
});
var claimResourceTool = defineTool({
  name: "claim_resource",
  description: "Reserve a shared resource before you work on it, so a peer agent working the same ticket does not change it underneath you. Pass a file path ('src/app.ts'), a directory ('src/api/'), or 'repo' for the whole tree. Returns granted:false with the current holder when someone else has it \u2014 then work on something else, or leave a workspace_note explaining what you need. Writes to a path held by another agent are refused whether or not you claim first.",
  parameters: {
    type: "object",
    properties: {
      resource: { type: "string", description: "What to reserve: a repo-relative file path, a directory, or 'repo'." },
      mode: {
        type: "string",
        enum: ["exclusive", "shared"],
        description: "'exclusive' (default) to write it; 'shared' to signal you are reading it and block others' exclusive claims."
      },
      reason: { type: "string", description: "One line on why you need it \u2014 shown to the peer agent that gets refused." }
    },
    required: ["resource"]
  },
  requires: ["coordinate"],
  async execute(args, ctx) {
    const resource = typeof args.resource === "string" ? args.resource : "";
    if (!resource.trim()) return { data: { ok: false, error: "resource is required" } };
    const mode = args.mode === "shared" || args.mode === "exclusive" ? args.mode : void 0;
    const reason = typeof args.reason === "string" ? args.reason : void 0;
    const r = await ctx.caps.coordination.claim(resource, { mode, reason });
    return { data: r };
  }
});
var releaseResourceTool = defineTool({
  name: "release_resource",
  description: "Release a resource you claimed, so a peer agent can take it. Do this as soon as you are finished with it rather than holding it to the end of the run. Every lease this run holds is released automatically when the run ends, so this is an optimisation, not a requirement.",
  parameters: {
    type: "object",
    properties: { resource: { type: "string", description: "The resource string you claimed." } },
    required: ["resource"]
  },
  requires: ["coordinate"],
  async execute(args, ctx) {
    const resource = typeof args.resource === "string" ? args.resource : "";
    if (!resource.trim()) return { data: { ok: false, error: "resource is required" } };
    const r = await ctx.caps.coordination.release(resource);
    return { data: r };
  }
});
var workspaceNoteTool = defineTool({
  name: "workspace_note",
  description: "Publish a short note on the shared workspace for this ticket, readable by every agent working it (now or later in the ticket's lifecycle). Use it to declare intent ('I own the DB migration'), hand off a finding, or record a decision a peer must not contradict. Reusing a key overwrites that note. This is WORKING state for the current ticket \u2014 durable cross-ticket knowledge belongs in memory_remember.",
  parameters: {
    type: "object",
    properties: {
      key: { type: "string", description: "Short stable identifier, e.g. 'owns-migration' or 'api-contract'." },
      content: { type: "string", description: "The note, in one or two lines." }
    },
    required: ["key", "content"]
  },
  requires: ["coordinate"],
  async execute(args, ctx) {
    const key = typeof args.key === "string" ? args.key : "";
    const content = typeof args.content === "string" ? args.content : "";
    if (!key.trim() || !content.trim()) return { data: { ok: false, error: "key and content are required" } };
    const r = await ctx.caps.coordination.postNote(key, content);
    return { data: r };
  }
});
var workspaceReadTool = defineTool({
  name: "workspace_read",
  description: "Read the shared workspace for this ticket \u2014 notes posted by peer agents plus the resources they currently hold. Call this EARLY when a ticket may be staffed by more than one agent, so you plan around what others already own instead of colliding with them.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "Optional filter; omit to read everything." },
      limit: { type: "number", description: "Max notes to return (default 20)." }
    }
  },
  requires: ["coordinate"],
  async execute(args, ctx) {
    const query = typeof args.query === "string" && args.query.trim() ? args.query : void 0;
    const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? args.limit : void 0;
    const [notes2, leases] = await Promise.all([
      ctx.caps.coordination.readNotes(query, limit),
      ctx.caps.coordination.listClaims()
    ]);
    if (!notes2.ok) return { data: notes2 };
    return { data: { ok: true, notes: notes2.notes ?? [], heldResources: leases.ok ? leases.leases ?? [] : [] } };
  }
});
var webFetchTool = defineTool({
  name: "web_fetch",
  description: "Fetch a single URL and return its readable text content (HTML is reduced to text/markdown). Use to read documentation, an API spec, an issue, or any page you have an exact URL for. Returns the status and the (possibly truncated) content.",
  parameters: {
    type: "object",
    properties: {
      url: { type: "string", description: "The absolute http(s) URL to fetch." }
    },
    required: ["url"]
  },
  requires: ["web"],
  async execute(args, ctx) {
    const url = typeof args.url === "string" ? args.url : "";
    if (!url.trim()) return { data: { ok: false, error: "url is required" } };
    const r = await compressWebFetchResult(await ctx.caps.web.fetch(url), ctx);
    return { data: r };
  }
});
var webSearchTool = defineTool({
  name: "web_search",
  description: 'Search the public web for a query and return ranked results (title, url, snippet) plus `coverage` and `attribution`. Use to discover sources/docs when you don\'t have an exact URL; then web_fetch the most relevant result. `coverage: "owned_index"` means this workspace\'s own previously-crawled corpus answered directly; `"web"` or `"encyclopedic"` means a vendor answered and the found pages are being indexed for next time. When `coverage` is "encyclopedic" the index behind this workspace is narrower than a general web engine \u2014 report what you actually found and say what you could not find, rather than filling the gap from memory.',
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "The search query." }
    },
    required: ["query"]
  },
  requires: ["web.search"],
  async execute(args, ctx) {
    const query = typeof args.query === "string" ? args.query : "";
    if (!query.trim()) return { data: { ok: false, error: "query is required" } };
    if (!ctx.caps.web?.search) return { data: { ok: false, error: "web search is not available on this surface" } };
    const r = await ctx.caps.web.search(query);
    return { data: r };
  }
});
var runChecksTool = defineTool({
  name: "run_checks",
  description: "Statically validate the files you have written: it parses committed JSON/YAML and runs the platform's shell-free changed-source quality policies, returning structured path/line/rule diagnostics to fix BEFORE finishing. On the cloud Worker it ALSO polls CI (build/type-check/test) for this branch's HEAD and reports success/pending/failure \u2014 that is this executor's in-run substitute for a local shell. The same static validation runs automatically at finish, so it cannot be skipped. Never claim a build/test passed unless this tool (or run_command on a Container) reported success.",
  parameters: { type: "object", properties: {} },
  requires: ["static-check"],
  async execute(_args, ctx) {
    const r = await ctx.caps.staticCheck.verify();
    return { data: r };
  }
});
var runCommandTool = defineTool({
  name: "run_command",
  description: "Run a shell command in the checked-out repository (real shell). Use it to install dependencies and run the build, type-check, lint, and tests. Returns combined stdout/stderr and the exit code. Verify your changes this way BEFORE calling finish. Do not re-run a command to grep/head/tail its output: when the result has an outputId and the output_filter tool is available, use output_filter on it. It refuses a branch switch (git checkout / git switch) while the working tree has uncommitted changes \u2014 use a git worktree, or git_commit with `branch`, instead.",
  parameters: {
    type: "object",
    properties: {
      command: { type: "string", description: 'The shell command to run, e.g. "npm install" or "npm test".' },
      cwd: { type: "string", description: 'Optional directory to run in, relative to the workspace root (e.g. "my-project"). Defaults to the run\'s repository; "." is the workspace root. Use this instead of a `cd X &&` prefix.' },
      background: { type: "boolean", description: "Run a long command (a dev server, a full test suite, a build) in the background: returns a job id at once; check it with command_status, stop it with command_stop." },
      yieldMs: { type: "number", description: "Optional: run in the foreground up to this many milliseconds, then hand back a background job id if it is still running." },
      fresh: { type: "boolean", description: "Optional: run it even if an identical read-only command (type-check, test, lint, git status\u2026) already ran with no file changed since \u2014 by default that earlier result comes back marked cached." }
    },
    required: ["command"]
  },
  requires: ["shell"],
  // Where it runs, Stop, and the background modes live in `shell-tools.ts`.
  execute: (args, ctx) => runShellCommand(args, ctx)
});
var askHumanTool = defineTool({
  name: "ask_human",
  description: `Pause and ask a human for input when you are genuinely BLOCKED \u2014 a requirement is ambiguous, you cannot find an expected file/system after searching, a decision needs product/business judgement, or you would otherwise have to guess. The run pauses (no further token spend) and the question goes to the team's human-requests queue with a notification; when someone answers, you resume automatically with their answer and continue. Prefer this over guessing or finishing with a "could not proceed" summary \u2014 a blocked task that asks gets unblocked; one that gives up silently does not. Do NOT use it for things you can determine yourself with list_files/search_code/read_file.`,
  parameters: {
    type: "object",
    properties: {
      question: { type: "string", description: "The specific question for the human. Be concrete and self-contained \u2014 they may not have the full task context." },
      context: { type: "string", description: "Optional: what you have tried / why you are blocked, so the human can answer well." }
    },
    required: ["question"]
  },
  requires: ["human"],
  async execute(args, ctx) {
    const question = typeof args.question === "string" ? args.question.trim() : "";
    const context = typeof args.context === "string" ? args.context : void 0;
    if (!question) return { data: { ok: false, error: "question is required to ask a human" } };
    const r = await ctx.caps.human.ask(question, context);
    if (r.paused) {
      return {
        control: { kind: "ask_human", approvalId: r.approvalId, question },
        data: { ok: true, paused: true, note: r.note ?? "Question sent to a human. The run is paused until it is answered; you will resume with the answer." }
      };
    }
    return { data: { ok: true, paused: false, answer: r.answer ?? null, note: r.note } };
  }
});
var updatePrdTool = defineTool({
  name: "update_prd",
  description: `Record a change on THIS TICKET'S PRD \u2014 the shared spec you were given in your context and that every other agent on this ticket reads. Use mode "append" (the default, and the safe one) to add a dated, signed note: a decision you made, a constraint you discovered, an assumption you had to take, or work you deliberately left out of scope. Use mode "section" ONLY to correct a section that is actually WRONG \u2014 it replaces that section's whole body, so pass the full replacement text, not a fragment; name the section by its exact heading (e.g. "Acceptance criteria", "Implementation Notes"). If the heading does not exist the call fails and returns the headings that do \u2014 retry with one of those, or append instead. This is not a substitute for doing the work: keep it to what a later run genuinely needs to know.`,
  parameters: {
    type: "object",
    properties: {
      mode: {
        type: "string",
        enum: ["append", "section"],
        description: `"append" adds a dated, attributed note at the end (nothing already written is lost). "section" REPLACES the named section's body \u2014 only for correcting something wrong.`
      },
      section: {
        type: "string",
        description: 'Required when mode is "section": the exact heading to replace, without the leading "##" (e.g. "Acceptance criteria").'
      },
      content: {
        type: "string",
        description: `The markdown to record. For mode "append", the note. For mode "section", the section's COMPLETE new body.`
      }
    },
    required: ["mode", "content"]
  },
  requires: ["prd.write"],
  async execute(args, ctx) {
    const mode = args.mode === "section" ? "section" : "append";
    const content = typeof args.content === "string" ? args.content.trim() : "";
    if (!content) return { data: { ok: false, error: "content is required" } };
    if (mode === "section") {
      const heading = typeof args.section === "string" ? args.section.trim() : "";
      if (!heading) {
        return {
          data: {
            ok: false,
            error: 'section is required when mode is "section" \u2014 pass the exact heading to replace, or use mode "append" to add a note instead.'
          }
        };
      }
      const edited = await ctx.caps.prd.editSection(heading, content);
      return { data: edited };
    }
    const appended = await ctx.caps.prd.append(content);
    return { data: appended };
  }
});
var finishTool = defineTool({
  name: "finish",
  description: 'Call ONLY when the task is fully complete \u2014 every deliverable file written with real, working content (no stubs/placeholders) and every task/PRD requirement implemented. Your changes open a pull request for human review, so a partial scaffold is not "done". Provide a concise summary of what was delivered. Do NOT assert that a build/type-check/lint/test passed \u2014 you cannot run those here (CI on the PR verifies). If you are blocked rather than done, call ask_human instead of finishing with a "could not proceed" summary.',
  parameters: {
    type: "object",
    properties: { summary: { type: "string", description: "What was delivered." } },
    required: ["summary"]
  },
  // No capability: every surface can finish. The engine applies the honesty +
  // anti-stub finish gates around this control signal (loop policy, not a tool).
  async execute(args) {
    const summary = typeof args.summary === "string" ? args.summary.trim() : "";
    return { control: { kind: "finish", summary }, data: { ok: true } };
  }
});
var CORE_TOOLS = [
  listFilesTool,
  searchCodeTool,
  readFileTool,
  ...SYMBOL_TOOLS,
  ...SEMANTIC_TOOLS,
  localResearchTool,
  ...DOSSIER_TOOLS,
  writeFileTool,
  editFileTool,
  deleteFileTool,
  runChecksTool,
  runCommandTool,
  ...SHELL_JOB_TOOLS,
  analyzeCodebaseTool,
  measureCodeSizeTool,
  ...GIT_TOOLS,
  webFetchTool,
  webSearchTool,
  memoryRecallTool,
  memoryRememberTool,
  memoryForgetTool,
  workspaceMemorySearchTool,
  workspaceMemoryReadTool,
  claimResourceTool,
  releaseResourceTool,
  workspaceNoteTool,
  workspaceReadTool,
  askHumanTool,
  updatePrdTool,
  finishTool
];
function buildCoreToolRegistry() {
  return new ToolRegistry(CORE_TOOLS);
}

// ../packages/agent-tools/src/knowledge-notes.ts
var import_working3 = require("@seanhogg/builderforce-memory/working");
var import_workspace = require("@seanhogg/builderforce-memory/workspace");

// ../packages/agent-tools/src/toolFailure.ts
function isFailedToolResult(result) {
  if (result == null) return false;
  if (typeof result === "object") {
    const r = result;
    if (r.ok === false) return true;
    if (typeof r.error === "string" && r.error) return true;
    return false;
  }
  if (typeof result === "string") {
    return /"ok"\s*:\s*false/.test(result) || /"error"\s*:\s*"[^"]/.test(result);
  }
  return false;
}

// ../packages/agent-tools/src/memoryFactKeys.ts
var import_working4 = require("@seanhogg/builderforce-memory/working");

// ../packages/agent-tools/src/run-knowledge.ts
var import_working5 = require("@seanhogg/builderforce-memory/working");

// ../packages/agent-tools/src/skill-tools.ts
var skillProposeTool = defineTool({
  name: "skill_propose",
  description: "Propose a reusable SKILL \u2014 a procedure a future agent can follow \u2014 drafted from work you just completed and verified. Use it when you worked out a repeatable way to do something non-obvious in this codebase (a migration + guard + test sequence, a release path, a debugging route) and a future run would otherwise rediscover it. Do NOT propose a skill for a one-off fix, for something the repo already documents, or for a procedure you did not actually complete. The draft goes to a human for review; it does not take effect until approved.",
  parameters: {
    type: "object",
    properties: {
      slug: {
        type: "string",
        description: "Stable kebab-case id, e.g. 'add-a-schema-column'. Re-using one revises your existing draft."
      },
      name: { type: "string", description: "Short human title, e.g. 'Add a schema column end to end'." },
      description: {
        type: "string",
        description: "One line saying WHEN to use this skill \u2014 a future agent matches on this, so name the situation, not the steps."
      },
      body: {
        type: "string",
        description: "The procedure as Markdown: ordered steps, exact commands, and how to tell it worked."
      },
      evidence: {
        type: "string",
        description: "What proves this procedure works \u2014 the graded proof, the merged PR, the passing check."
      }
    },
    required: ["slug", "name", "description", "body"]
  },
  requires: ["skill.author"],
  async execute(args, ctx) {
    const str4 = (v) => typeof v === "string" ? v.trim() : "";
    const slug = str4(args.slug);
    const name = str4(args.name);
    const description = str4(args.description);
    const body = str4(args.body);
    if (!slug || !name || !description || !body) {
      return { data: { ok: false, error: "slug, name, description and body are all required" } };
    }
    const evidence = str4(args.evidence);
    const r = await ctx.caps.skillAuthor.propose({
      slug,
      name,
      description,
      body,
      ...evidence ? { evidence } : {}
    });
    return { data: r };
  }
});
var skillListTool = defineTool({
  name: "skill_list",
  description: "List the skills this workspace already has \u2014 approved ones you can follow, and drafts awaiting review. Call it before proposing, so you revise an existing draft instead of adding a near-duplicate.",
  parameters: { type: "object", properties: {} },
  requires: ["skill.author"],
  async execute(_args, ctx) {
    const r = await ctx.caps.skillAuthor.list();
    return { data: r };
  }
});
var SKILL_TOOLS = [skillProposeTool, skillListTool];

// ../packages/agent-tools/src/live-subagent-tools.ts
var LIVE_DELEGATION_NOTE = "HERE the child runs IN THE BACKGROUND: the call returns its handle at once and you keep working \u2014 plan, code, or start more children \u2014 while it does its slice. Its messages appear in the chat under its own name, and its report reaches you on its own when it finishes (call wait_agents only when you cannot go on without it). Redirect it with message_agent; cancel it with stop_agent. Do not edit the files a child is working on while it runs.";
var BLOCKING_DELEGATION_NOTE = "HERE the call BLOCKS: you wait while the child does its slice, and its report is the call's result. There is no background handle, nothing to wait for or redirect afterwards, so delegate a slice you can afford to wait for. A child cannot delegate further.";
function delegationNote(caps) {
  return caps.has("orchestrate.live") ? LIVE_DELEGATION_NOTE : BLOCKING_DELEGATION_NOTE;
}
function withDelegationNote(def) {
  return { ...def, describeFor: (caps) => def.schema.function.description.replace(LIVE_DELEGATION_NOTE, delegationNote(caps)) };
}
var VERIFY_DELEGATION_STEP = 'Hand the checking to ONE verify sub-agent (spawn_agent, role "verify"): brief it with the files changed and how to know the change is done; it runs the narrowest type-check, build and tests on a cheaper model and reports each failure verbatim. Fix what it reports \u2014 yourself or with a code sub-agent \u2014 and verify again until it passes. When the checks are only a few known commands, do not delegate them: run them yourself with run_command background:true. Never run a command a live child was briefed to run \u2014 call wait_agents for its result.';
var VERIFY_STEP = `${VERIFY_DELEGATION_STEP} Where you cannot spawn, run the narrowest type-check, build and tests that cover what you touched yourself, and fix whatever fails.`;
var RESOLVE_OPEN_ISSUES = "resolve every open issue the reports name: fix it yourself, send it back with message_agent, or hand it to a code sub-agent";
var LIVE_FANOUT_NEXT = `Keep working on anything not delegated. When their reports are in (they arrive on their own, or call wait_agents), ${RESOLVE_OPEN_ISSUES}; fix anything the slices broke between them, then check the combined result. ${VERIFY_DELEGATION_STEP} Report per workstream and ticket.`;
var OPEN_ISSUES_HEAD = `Open issues \u2014 yours before you finish (${RESOLVE_OPEN_ISSUES}; then verify again):`;
var SUBAGENT_CONTROL_TOOL_NAMES = { wait: "wait_agents", message: "message_agent", stop: "stop_agent" };
var MAX_WAIT_SECONDS = 600;
var DEFAULT_WAIT_SECONDS = 300;
var handlesOf = (v) => Array.isArray(v) ? v.filter((h) => typeof h === "string" && h.trim() !== "").map((h) => h.trim()) : [];
var live2 = (ctx) => ctx.caps.orchestration?.live ?? null;
var unavailable = () => ({ data: { ok: false, error: "this surface runs no background sub-agents" } });
var waitAgentsTool = defineTool({
  name: SUBAGENT_CONTROL_TOOL_NAMES.wait,
  description: "Wait for your running sub-agents and collect their reports. Use it only when your next step depends on their results (e.g. verifying and committing a fan-out). Pass `agents` to wait for specific handles; omit it to wait for all of yours. Returns the reports that came in and which are still running at the timeout.",
  parameters: {
    type: "object",
    properties: {
      agents: { type: "array", items: { type: "string" }, description: "Handles to wait for, e.g. ['a1','a3']. Omit for all of yours." },
      timeout_seconds: { type: "number", description: `How long to wait (default ${DEFAULT_WAIT_SECONDS}, max ${MAX_WAIT_SECONDS}).` }
    }
  },
  requires: ["orchestrate.live"],
  async execute(args, ctx) {
    const controls = live2(ctx);
    if (!controls) return unavailable();
    const seconds = Math.min(MAX_WAIT_SECONDS, Math.max(1, Number(args.timeout_seconds) || DEFAULT_WAIT_SECONDS));
    const { reports, running, note } = await controls.wait(handlesOf(args.agents), seconds * 1e3, ctx.signal);
    const changedFiles = [...new Set(reports.flatMap((r) => r.changedFiles ?? []))];
    return {
      data: {
        ok: true,
        reports,
        running,
        // Read by the ticket backstop (`codeChangesOf`) like any delegation result.
        ...changedFiles.length ? { changedFiles } : {},
        ...note ? { note } : running.length ? { note: `${running.join(", ")} still running \u2014 their reports will reach you when they finish.` } : {}
      }
    };
  }
});
var messageAgentTool = defineTool({
  name: SUBAGENT_CONTROL_TOOL_NAMES.message,
  description: "Redirect one of your running sub-agents mid-task: narrow its scope, correct a wrong assumption, hand it a fact it lacks. It reads the message before its next step. The message is shown in the chat.",
  parameters: {
    type: "object",
    properties: {
      agent: { type: "string", description: "The child's handle, e.g. 'a2'." },
      message: { type: "string", description: "The direction, standalone \u2014 it has none of your conversation." }
    },
    required: ["agent", "message"]
  },
  requires: ["orchestrate.live"],
  async execute(args, ctx) {
    const controls = live2(ctx);
    if (!controls) return unavailable();
    const handle = typeof args.agent === "string" ? args.agent.trim() : "";
    const text = typeof args.message === "string" ? args.message.trim() : "";
    if (!handle || !text) return { data: { ok: false, error: "agent and message are required" } };
    const out = await controls.message(handle, text);
    return { data: out };
  }
});
var stopAgentTool = defineTool({
  name: SUBAGENT_CONTROL_TOOL_NAMES.stop,
  description: "Stop running sub-agents of yours \u2014 one or more by handle, or all of them. A stopped child reports what it had done.",
  parameters: {
    type: "object",
    properties: {
      agents: { type: "array", items: { type: "string" }, description: "Handles to stop. Omit to stop ALL of your running children." }
    }
  },
  requires: ["orchestrate.live"],
  async execute(args, ctx) {
    const controls = live2(ctx);
    if (!controls) return unavailable();
    const named2 = handlesOf(args.agents);
    const stopped = await controls.stop(named2.length ? named2 : "all");
    return { data: { ok: true, stopped } };
  }
});
var SUBAGENT_CONTROL_TOOLS = [waitAgentsTool, messageAgentTool, stopAgentTool];

// ../packages/agent-tools/src/subagent-tools.ts
var ROLE_ENUM_DESCRIPTION = MODEL_ROLES.map((role) => `${role} \u2014 ${MODEL_ROLE_DESCRIPTIONS[role]}`).join(" \xB7 ");
var HANDOFF_NOTE = "The child does not see this conversation. Put the job in `task` and every fact you already established (counts, conclusions, what you ruled out, pages or files already read) in `context` \u2014 the child starts from it instead of re-deriving it; where the host keeps your run record it also appends the files, windows and data calls you already made. Its report carries its coverage (what it read, with offsets) and, where the host keeps them, the path of a file holding the data it collected \u2014 read that file instead of fetching the same pages again.";
var HANDOFF_CHARS = 2e3;
var HANDOFF_HEAD = "Already established by your owner \u2014 do not re-derive:";
function ownerHandoffBlock(input, maxChars = HANDOFF_CHARS) {
  const context = (input.context ?? "").trim();
  const established = (input.established ?? []).map((l) => l.trim()).filter(Boolean);
  if (!context && established.length === 0) return "";
  const lines = [HANDOFF_HEAD];
  let used = HANDOFF_HEAD.length;
  if (context) {
    const room = Math.max(0, maxChars - used - 1);
    const clipped = context.length > room ? `${context.slice(0, Math.max(0, room - 1))}\u2026` : context;
    lines.push(clipped);
    used += clipped.length + 1;
  }
  if (established.length) {
    const head = "Your owner already made these calls; their conclusions are stated above. Re-read only what you need verbatim:";
    if (used + head.length + 1 < maxChars) {
      lines.push(head);
      used += head.length + 1;
      let shown = 0;
      for (const line of established) {
        const row2 = `- ${line}`;
        const rest = established.length - shown - 1;
        const tail = rest > 0 ? `- \u2026 and ${rest} more` : "";
        if (used + row2.length + 1 + (rest > 0 ? tail.length + 1 : 0) > maxChars) break;
        lines.push(row2);
        used += row2.length + 1;
        shown += 1;
      }
      if (shown < established.length) lines.push(`- \u2026 and ${established.length - shown} more`);
    }
  }
  return lines.join("\n");
}
function briefWithHandoff(task, block) {
  return block ? `${task}

${block}` : task;
}
var CONTEXT_PARAM = {
  type: "string",
  description: "Facts you have ALREADY established that the child must not re-derive \u2014 counts, conclusions, what you ruled out, which pages/files/windows you already read and what they held. Shown to the child first under 'Already established by your owner'."
};
var spawnAgentTool = withDelegationNote(defineTool({
  name: "spawn_agent",
  description: "Delegate a self-contained sub-task to a child agent that works in its OWN context and reports back when it is done. Use it when finding something out would take many turns you do not want to carry \u2014 locating where a behaviour lives across an unfamiliar tree, checking whether a pattern is used anywhere else, summarising a large file you only need one fact from. " + HANDOFF_NOTE + " Name its `role` \u2014 it decides which model does the work. Do NOT delegate work you can do in a turn or two. The child is a clone of you: it holds every tool you hold and carries its slice out end to end \u2014 investigating, editing, running commands, recording the work. You remain accountable for what ships, so check what it reports. " + LIVE_DELEGATION_NOTE,
  parameters: {
    type: "object",
    properties: {
      label: {
        type: "string",
        description: "A few words naming the delegation, e.g. 'locate the auth middleware'. Shown on the run timeline."
      },
      task: {
        type: "string",
        description: "The child's job: what to find out or do, where to look, and exactly what to report back. Facts you already established go in `context`."
      },
      context: CONTEXT_PARAM,
      role: {
        type: "string",
        enum: [...MODEL_ROLES],
        description: `REQUIRED. What kind of work the child's turns are \u2014 the surface routes them to a model suited to it, and the child keeps that model for its whole life. ${ROLE_ENUM_DESCRIPTION}`
      },
      as_agent: {
        type: "string",
        description: "Run the child AS one of the workspace's agents \u2014 its id or name (e.g. 'Ada'). The child adopts that agent's role, bio, skills and personality so the delegated slice is done in that agent's voice and expertise. Prefer an agent already in this chat (builtin_chats_list_agents) or from builtin_cloud_agents_list_mine. Optional: when no teammate's role fits the slice, omit it and the child runs as a plain sub-agent."
      }
    },
    required: ["label", "task", "role"]
  },
  requires: ["orchestrate"],
  async execute(args, ctx) {
    const str4 = (v) => typeof v === "string" ? v.trim() : "";
    const label = str4(args.label);
    const task = str4(args.task);
    if (!task) return { data: { ok: false, error: "task is required \u2014 the child sees none of your conversation" } };
    const role = requiredDelegationRole(args.role);
    if (!role) return { data: { ok: false, error: MISSING_ROLE_ERROR } };
    const asAgent = str4(args.as_agent);
    const r = await ctx.caps.orchestration.spawn({
      label: label || task.slice(0, 60),
      // The cloud surface keeps no owner run record here: the hand-off is the owner's `context`.
      task: briefWithHandoff(task, ownerHandoffBlock({ context: str4(args.context) })),
      role,
      ...asAgent ? { asAgent } : {}
    });
    return { data: r, ...r.ok ? {} : { isError: true } };
  }
}));
var MAX_WORKSTREAMS = 4;
var FANOUT_OUTPUT_CHARS = 4800;
var SPAWN_AGENTS_TOOL = "spawn_agents";
function parseWorkstreams(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return "workstreams is required \u2014 one entry per independent slice";
  if (raw.length > MAX_WORKSTREAMS) {
    return `at most ${MAX_WORKSTREAMS} workstreams per call \u2014 run the rest in a second call once these are back`;
  }
  const str4 = (v) => typeof v === "string" ? v.trim() : "";
  const out = [];
  for (const [i, item2] of raw.entries()) {
    const w = item2 ?? {};
    const task = str4(w.task);
    if (!task) return `workstream ${i + 1} has no task \u2014 each child sees none of your conversation`;
    const role = requiredDelegationRole(w.role);
    if (!role) return `workstream ${i + 1}: ${MISSING_ROLE_ERROR}`;
    const ticket = str4(w.ticket);
    const context = str4(w.context);
    out.push({
      label: str4(w.label) || task.slice(0, 60),
      task,
      ...ticket ? { ticket } : {},
      role,
      ...context ? { context } : {},
      asAgent: str4(w.as_agent)
    });
  }
  return out;
}
var spawnAgentsTool = withDelegationNote(defineTool({
  name: SPAWN_AGENTS_TOOL,
  description: `Run SEVERAL independent workstreams side by side \u2014 up to ${MAX_WORKSTREAMS} child agents at once, each in its own context, each reporting back to the chat. Use it when the request splits into slices that do not depend on each other: a PRD's workstreams, one change per package or feature. Each child is a clone of you with every tool you hold, and carries its slice out end to end. Give slices that do not touch the same files, so they do not overwrite each other; once their reports are in, check the combined result and report per workstream. File one ticket per workstream first and pass its id as \`ticket\`. Every \`task\` must stand alone: what to change, where, and how to know it is done; name each workstream's \`role\`. ` + HANDOFF_NOTE + " " + LIVE_DELEGATION_NOTE,
  parameters: {
    type: "object",
    properties: {
      workstreams: {
        type: "array",
        minItems: 1,
        maxItems: MAX_WORKSTREAMS,
        description: "One entry per independent slice of the work.",
        items: {
          type: "object",
          properties: {
            label: { type: "string", description: "A few words naming the workstream, e.g. 'W8: company \u2192 project'." },
            task: { type: "string", description: "The child's complete, standalone brief." },
            context: CONTEXT_PARAM,
            ticket: { type: "string", description: "The ticket this workstream delivers, echoed in the result." },
            role: { type: "string", enum: [...MODEL_ROLES], description: `REQUIRED. What kind of work this child does \u2014 it routes the child's model. ${ROLE_ENUM_DESCRIPTION}` },
            as_agent: { type: "string", description: "Run this workstream AS one of the workspace's agents (its name or id). Optional: omit it when no teammate's role fits, and the child runs as a plain sub-agent." }
          },
          required: ["label", "task", "role"]
        }
      }
    },
    required: ["workstreams"]
  },
  requires: ["orchestrate.fanout"],
  // The CLOUD form: each child is one `orchestrate` spawn — its own durable run. The
  // editor starts its children as runs in its own process (`subagentFanOutTool.ts`) on
  // the same schema and parser.
  async execute(args, ctx) {
    const parsed = parseWorkstreams(args.workstreams);
    if (typeof parsed === "string") return { data: { ok: false, error: parsed } };
    const outputChars = Math.floor(FANOUT_OUTPUT_CHARS / parsed.length);
    const results = await Promise.all(parsed.map((w) => ctx.caps.orchestration.spawn({
      label: w.label,
      task: briefWithHandoff(w.task, ownerHandoffBlock({ ...w.context ? { context: w.context } : {} })),
      role: w.role,
      outputChars,
      ...w.ticket ? { ticket: w.ticket } : {},
      ...w.asAgent ? { asAgent: w.asAgent } : {}
    }).then((r) => ({ label: w.label, ...r }))));
    return {
      data: {
        ok: results.every((r) => r.ok),
        workstreams: results,
        next: LIVE_FANOUT_NEXT
      }
    };
  }
}));
var SUBAGENT_TOOLS = [spawnAgentTool, spawnAgentsTool, ...SUBAGENT_CONTROL_TOOLS];

// ../packages/agent-tools/src/childCapabilities.ts
var DELEGATION_CAPABILITIES = ["orchestrate", "orchestrate.fanout", "orchestrate.live"];
var NON_DELEGABLE_CAPABILITIES = ["human", "skill.author"];
var CHILD_WITHHELD_CAPABILITIES = /* @__PURE__ */ new Set([...NON_DELEGABLE_CAPABILITIES, ...DELEGATION_CAPABILITIES]);

// ../packages/agent-tools/src/knowledge/codePack.ts
var import_knowledge29 = require("@seanhogg/builderforce-memory/knowledge");
var import_ingest5 = require("@seanhogg/builderforce-memory/ingest");

// ../packages/secret-redaction/src/index.ts
var shape = (id, label, re, hint) => hint ? { id, label, re, hint } : { id, label, re };
var SECRET_SHAPES = [
  // PEM blocks, and PGP armor (`-----BEGIN PGP PRIVATE KEY BLOCK-----`). An unterminated block (a capped tool output) is
  // redacted to the end of the text: the body is the secret.
  shape("private-key", "private key block", /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|[\s\S]*)/gi, /-----BEGIN /i),
  // OpenAI / Anthropic / OpenRouter style keys: `sk-proj-…`, `sk-ant-api03-…`, test/live-mode `sk-test-…` / `sk-live-…`, legacy
  // `sk-` + base62. A bare `sk-` needs a hyphen-free run of 16+ chars, so a package name like `sk-learn-components` is not a key.
  shape("openai-key", "OpenAI-style key", /\b(sk-(?:(?:proj|svcacct|admin|ant\d*|or-v\d|test|live)-[A-Za-z0-9_-]{16,}|[A-Za-z0-9_]{16,}))(?![A-Za-z0-9_])/gi, /sk-/i),
  shape("github-token", "GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{20,})\b/gi, /gh[pousr]_/i),
  shape("github-pat", "GitHub fine-grained token", /\b(github_pat_[A-Za-z0-9_]{20,})\b/gi, /github_pat_/i),
  shape("slack-token", "Slack token", /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/gi, /xox[baprs]-/i),
  shape("slack-rotating-token", "Slack rotating token", /\b(xoxe[.-][A-Za-z0-9._-]{10,})/g, /xoxe[.-]/),
  shape("slack-app-token", "Slack app token", /\b(xapp-[A-Za-z0-9-]{10,})\b/gi, /xapp-/i),
  shape("groq-key", "Groq key", /\b(gsk_[A-Za-z0-9_-]{10,})\b/gi, /gsk_/i),
  shape("google-api-key", "Google API key", /\b(AIza[0-9A-Za-z\-_]{20,})\b/gi, /AIza/i),
  shape("google-oauth-token", "Google OAuth access token", /\b(ya29\.[A-Za-z0-9_-]{20,})/g, /ya29\./),
  shape("google-client-secret", "Google OAuth client secret", /\b(GOCSPX-[A-Za-z0-9_-]{20,})/g, /GOCSPX-/),
  shape("perplexity-key", "Perplexity key", /\b(pplx-[A-Za-z0-9_-]{10,})\b/gi, /pplx-/i),
  shape("npm-token", "npm token", /\b(npm_[A-Za-z0-9]{10,})\b/gi, /npm_/i),
  // AWS access key ids (long-term AKIA, temporary ASIA).
  shape("aws-access-key", "AWS access key id", /\b((?:AKIA|ASIA)[A-Z0-9]{16})\b/g, /AKIA|ASIA/),
  // Stripe secret/restricted keys and webhook secrets.
  shape("stripe-key", "Stripe secret key", /\b((?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,})\b/g, /(?:sk|rk)_(?:live|test)_/),
  shape("stripe-webhook-secret", "Stripe webhook secret", /\b(whsec_[A-Za-z0-9]{8,})\b/g, /whsec_/),
  shape("gitlab-token", "GitLab token", /\b(glpat-[A-Za-z0-9_-]{20,})/g, /glpat-/),
  shape("huggingface-token", "Hugging Face token", /\b(hf_[A-Za-z0-9]{20,})\b/g, /hf_/),
  shape("sendgrid-key", "SendGrid key", /\b(SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})\b/g, /SG\./),
  // Our own credentials: `<prefix>_<hex>` (api `generateApiKey`): bfk workspace, bfa agent-host, bfr site, bfq/bff/bfx ingest and
  // LRS keys, clk/clu legacy agent-host keys. The body is random hex, so it holds a digit: an all-letter word with the same
  // prefix (`bfi_unavailable`, a code/reason string) is not a key.
  shape("builderforce-key", "BuilderForce API key", /\b((?:bf[a-z]|cl[ku])_(?=[A-Za-z]*\d)[A-Za-z0-9]{8,})\b/g, /(?:bf[a-z]|cl[ku])_/),
  // A bare JWT (header.payload.signature, all base64url).
  shape("jwt", "JSON web token", /\b(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g, /eyJ/),
  // Telegram Bot API URLs embed the token as `/bot<token>/...`.
  shape("telegram-bot-url", "Telegram bot token", /\bbot(\d{6,}:[A-Za-z0-9_-]{20,})\b/gi, /bot\d{6}/i),
  shape("telegram-bot-token", "Telegram bot token", /\b(\d{6,}:[A-Za-z0-9_-]{20,})\b/gi, /\d{6}:/)
];
var TYPE_WORD = String.raw`(?:string|number|boolean|null|undefined|true|false)`;
var VALUE_ENV = String.raw`(?:\\"([^"\\\n]*)\\"|"((?:[^"\\\n]|\\.)*)"|'([^'\n]*)'|([^\s"'\\]+))`;
var NOT_MASKED = String.raw`(?![^\s"'\\]*…)`;
var VALUE_CONFIG = String.raw`(?:\\"${NOT_MASKED}(?!${TYPE_WORD}\\")([^"\\\n]{3,})\\"|"${NOT_MASKED}(?!${TYPE_WORD}")([^"\\\n]{3,})"|'${NOT_MASKED}(?!${TYPE_WORD}')([^'\\\n]{3,})'|` + String.raw`${NOT_MASKED}(?!${TYPE_WORD}\b)(?![A-Za-z_$][\w$.]*\()(?![A-Za-z_$][\w$]*(?:\.[\w$]+)+;?(?:[\s"',&)\]}\\]|$))([^\s"',&\\]{6,})(?=[\s"',&)\]}\\]|$))`;
var SECRET_WORD = String.raw`(?:password|passwd|passphrase|secret|token|api[-_]?key|private[-_]?key|access[-_]?key)`;
var DEFAULT_SECRET_PATTERNS = [
  // ENV-style assignments: an UPPER_CASE name in which KEY/TOKEN/SECRET/PASSWORD/PASSWD is a whole `_`-delimited word
  // (`SECRET_KEY_BASE=…`, `API_KEY_2=…`, `GITHUB_TOKEN=…`), so `MONKEY` / `HOTKEY` are not assignments; `isBenignKey` then skips
  // a name that is a reference or a database/cache key (`TOKEN_COUNT`, `KEY_ID`, `PRIMARY_KEY`, `SORT_KEY`). Case-sensitive.
  // The value may be quoted and contain spaces. NO nested quantifiers: the lookahead finds the word once, the name is one
  // unambiguous run (a regex that is quadratic or exponential here is a ReDoS on attacker-controlled tool output).
  { id: "env-assignment", re: new RegExp(String.raw`(?<![A-Za-z0-9_])(?=(?:[A-Z0-9]+_+)*?(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|APIKEY)(?![A-Z0-9]))(?<key>[A-Z][A-Z0-9]*(?:_+[A-Z0-9]+)*)\s*[=:]\s*${VALUE_ENV}`, "g") },
  // Lower-case / camelCase / snake_case config, CLI and source assignments (`password=hunter2`, `export github_token=…`,
  // `refresh_token=…`), only for a name containing a secret word and a secret-LIKE value. The key is ONE `[\w-]+` run found by
  // a lookahead (no nested quantifier, starts only at a run boundary) and `isBenignKey` then judges the whole captured key.
  { id: "assignment", re: new RegExp(String.raw`(?<![\w-])(?=[\w-]*?${SECRET_WORD})(?<key>[\w-]+)\s*[=:]\s*${VALUE_CONFIG}`, "gi") },
  // JSON fields inside text, any spelling of the key (`apiKey`, `access_token`, `client_secret`).
  { id: "json-field", re: new RegExp(String.raw`"(?=[\w.-]*?${SECRET_WORD})(?<key>[\w.-]+)"\s*:\s*"((?:[^"\\]|\\.)+)"`, "gi") },
  // CLI flags (`--token x`, `--token "x"`, `--token=x`).
  { id: "cli-flag", re: /--(?:api[-_]?key|token|secret|password|passwd)(?:\s+|=)(\\"|["']?)([^\s"'\\]+)\1/gi },
  // Authorization headers: a scheme (`Bearer x`, `Basic x`, `token x`) or a bare token-shaped credential (20+ chars with a digit).
  // `Authorization: denied for user` is prose, not a credential.
  { id: "authorization", re: /Authorization\s*[:=]\s*(?:(?:Bearer|Basic|Token|Digest|Negotiate|ApiKey|OAuth)\s+([A-Za-z0-9._\-+=/~]{8,})|(?=[A-Za-z0-9._\-+=/~]*\d)([A-Za-z0-9._\-+=/~]{20,}))/gi },
  { id: "bearer", re: /\bBearer\s+([A-Za-z0-9._\-+=]{18,})\b/gi },
  // Credentials embedded in a URL: scheme://[user]:PASSWORD@host (the user may be empty: redis://:pw@host).
  { id: "url-credential", re: /:\/\/[^\s/:@]*:([^\s/@\\"]+)@/g },
  // Provider token prefixes (PEM blocks included).
  ...SECRET_SHAPES.map(({ id, re }) => ({ id, re, known: true }))
];
var MIN_LENGTH = 18;
var KEEP_START = 6;
var KEEP_END = 4;
function maskToken(token) {
  if (token.length < MIN_LENGTH) return "***";
  return `${token.slice(0, KEEP_START)}\u2026${token.slice(-KEEP_END)}`;
}
function redactPemBlock(block) {
  const lines = block.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return "***";
  const last = lines[lines.length - 1];
  if (!/-----END /.test(last)) return `${lines[0]}
\u2026redacted\u2026`;
  return `${lines[0]}
\u2026redacted\u2026
${last}`;
}
function redactMatch(match, groups, isKnown, mode = "strict", mask) {
  if (/PRIVATE KEY(?: BLOCK)?-----/.test(match)) return mask ?? redactPemBlock(match);
  const token = groups.filter((v) => typeof v === "string" && v.length > 0).at(-1);
  if (token === void 0) return match;
  const masked = mask ?? (mode === "display" || isKnown ? maskToken(token) : "***");
  const at = match.lastIndexOf(token);
  return match.slice(0, at) + masked + match.slice(at + token.length);
}
function redactText(text, patterns = DEFAULT_SECRET_PATTERNS, mode = "strict", label) {
  if (!text) return text;
  let next = text;
  for (const { re, known: isKnown, id } of patterns) {
    next = next.replace(re, (...args) => {
      const last = args[args.length - 1];
      const named2 = typeof last === "object" && last !== null ? last : void 0;
      let groups = args.slice(1, args.length - (named2 ? 3 : 2));
      if (named2 && "key" in named2) {
        if (named2.key !== void 0 && isBenignKey(named2.key)) return args[0];
        groups = groups.slice(1);
      }
      return redactMatch(args[0], groups, isKnown === true, mode, label ? label(id ?? "secret") : void 0);
    });
  }
  return next;
}
var BENIGN_LAST_WORDS = /* @__PURE__ */ new Set([
  "id",
  "ids",
  "count",
  "name",
  "consent",
  "type",
  "length",
  "policy",
  "status",
  "enabled",
  "provided",
  "provider",
  "mode",
  "kind",
  "required"
]);
var NON_SECRET_KEY_QUALIFIERS = /* @__PURE__ */ new Set([
  "primary",
  "foreign",
  "sort",
  "partition",
  "cache",
  "hot",
  "shortcut",
  "row",
  "index",
  "hash",
  "lookup",
  "unique",
  "composite"
]);
var CURSOR_WORDS = /* @__PURE__ */ new Set(["page", "next", "prev", "previous", "continuation"]);
function keyWords(key) {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[\s_.-]+/).filter(Boolean);
}
function isBenignKey(key) {
  const words = keyWords(key);
  const last = words.at(-1);
  if (last === void 0) return false;
  if (BENIGN_LAST_WORDS.has(last)) return true;
  if (last === "key" && words.length > 1 && NON_SECRET_KEY_QUALIFIERS.has(words[words.length - 2])) return true;
  return last === "token" && words.length > 1 && CURSOR_WORDS.has(words[words.length - 2]);
}

// ../packages/code-shield/src/rules/secretRules.ts
var LEGACY_SHAPE_RULE_IDS = {
  "openai-key": "secret.provider-api-key",
  "google-api-key": "secret.provider-api-key",
  "stripe-key": "secret.provider-api-key",
  // The hand-written GitHub rule matched both `gh*_` tokens and fine-grained `github_pat_` tokens under one id.
  "github-pat": "secret.github-token"
};
var HIGH_SHAPES = /* @__PURE__ */ new Set([
  "slack-token",
  "slack-rotating-token",
  "slack-app-token",
  "jwt",
  "telegram-bot-url",
  "telegram-bot-token",
  "stripe-webhook-secret"
]);
var FULL_SEVERITY_IN_TESTS = /* @__PURE__ */ new Set([
  "private-key",
  "aws-access-key",
  "github-token",
  "github-pat",
  "slack-token",
  "openai-key",
  "google-api-key",
  "stripe-key"
]);
var ATTACK_PRIVATE_KEY = "T1552.004";
var ATTACK_CREDENTIALS = "T1552.001";
var stateless = (re) => new RegExp(re.source, re.flags.replace(/[gy]/g, ""));
function secretRuleFor(shape2) {
  const critical = !HIGH_SHAPES.has(shape2.id);
  return {
    id: LEGACY_SHAPE_RULE_IDS[shape2.id] ?? `secret.${shape2.id}`,
    category: "secret",
    severity: critical ? "CRITICAL" : "HIGH",
    weight: critical ? 50 : 30,
    cwe: "CWE-798",
    attack: shape2.id === "private-key" ? ATTACK_PRIVATE_KEY : ATTACK_CREDENTIALS,
    scope: "line",
    paths: "secret",
    title: shape2.id === "private-key" ? "Private key committed" : `${shape2.label} committed`,
    pattern: stateless(shape2.re),
    ...shape2.hint ? { requiresContext: shape2.hint } : {},
    remediation: shape2.id === "private-key" ? "Remove the key from the repository, rotate it, and load it from the secret store." : "Revoke and rotate the credential with its provider; never commit it, load it from the secret store.",
    ...FULL_SEVERITY_IN_TESTS.has(shape2.id) ? {} : { testPathSeverity: "MEDIUM" }
  };
}
var SHAPE_RULES = SECRET_SHAPES.map(secretRuleFor);
var SECRET_RULES = [
  ...SHAPE_RULES,
  {
    id: "secret.hardcoded-credential",
    category: "secret",
    severity: "HIGH",
    weight: 30,
    cwe: "CWE-798",
    attack: "T1552.001",
    scope: "line",
    paths: "secret",
    title: "Hard-coded credential assignment",
    pattern: /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*['"][^'"\s]{12,}['"]/i,
    requiresContext: /(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*['"]/i,
    remediation: "Move the value to configuration / the secret store and reference it by name.",
    // A generic assignment in a test or fixture is usually a fake: reported, but as MEDIUM (informs, never holds a merge).
    testPathSeverity: "MEDIUM"
  }
];

// ../packages/code-shield/src/signatures.ts
var EICAR_RULE = {
  id: "signature.eicar",
  category: "malware-signature",
  severity: "CRITICAL",
  weight: 100,
  scope: "source",
  paths: "any",
  title: "EICAR antivirus test signature",
  // Built from pieces so this source file does not itself carry the literal string.
  pattern: new RegExp(["X5O!P%@AP\\[4\\\\PZX54\\(P\\^\\)7CC\\)7\\}\\$", "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!", "\\$H\\+H\\*"].join("")),
  remediation: "Remove the file; it is the standard antivirus test signature."
};

// ../packages/code-shield/src/engine.ts
var DEFAULT_MAX_FILE_BYTES = 1024 * 1024;

// ../packages/sarif/src/emit.ts
var SARIF_BASELINE_STATES = ["new", "unchanged", "updated", "absent"];

// ../packages/sarif/src/parse.ts
var BASELINE = new Set(SARIF_BASELINE_STATES);

// ../packages/agent-tools/src/knowledge/codeComplexity.ts
var TERNARY = String.raw`\?(?![.:,)=]|\(\s*\)\s*:)`;
var JS_DECISIONS = new RegExp(String.raw`\b(?:if|for|while|case|catch)\b|&&|\|\||\?\?|${TERNARY}`, "g");
var OO_DECISIONS = new RegExp(String.raw`\b(?:if|for|foreach|while|case|catch)\b|&&|\|\||\?\?|${TERNARY}`, "g");

// ../packages/agent-tools/src/knowledge/codeConcurrency.ts
var import_knowledge16 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/codePatterns.ts
var import_knowledge17 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/codeRoutes.ts
var METHODS = "get|post|put|patch|delete|options|head|all";
var ROUTER_FILE = new RegExp(
  String.raw`\bfrom\s*['"](?:hono(?:/[^'"]*)?|@hono/[^'"]*|express|fastify|koa-router|@koa/router|[^'"]*/router(?:\.js)?)['"]` + String.raw`|\brequire\s*\(\s*['"](?:express|hono)['"]\s*\)|\bnew\s+Hono\b|\bexpress\.Router\s*\(|\bRouter\s*\(\s*\)`
);
var REGISTRATION = new RegExp(String.raw`([A-Za-z_$][\w$]*)\s*\.\s*(${METHODS}|route)\s*\(\s*(['"` + "`" + String.raw`])(/[^'"` + "`" + String.raw`]*)\3\s*(,)?`, "g");
var NEXT_WITH_PATH = new RegExp(String.raw`\s*\.\s*(${METHODS})\s*\(\s*(['"` + "`" + String.raw`])(/[^'"` + "`" + String.raw`]*)\2\s*,`, "y");
var NEXT_ANY = new RegExp(String.raw`\s*\.\s*(${METHODS})\s*\(`, "y");

// ../packages/agent-tools/src/knowledge/codeFindings.ts
var import_knowledge23 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/rules/unusedDependency.ts
var import_knowledge19 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/rules/unusedItems.ts
var import_knowledge18 = require("@seanhogg/builderforce-memory/knowledge");
var codeFiles = (g) => g.nodes.filter((n) => n.pack === CODE_PACK_ID && n.kind === "file").sort((a, b) => (0, import_knowledge18.compareStr)(a.ref, b.ref));
var namesOf = (n, badge2) => [...new Set(String(n.badges?.[badge2] ?? "").split(",").filter(Boolean))].sort(import_knowledge18.compareStr);
function itemFindings(n, item2) {
  const ref2 = n.ref;
  const names = namesOf(n, item2.names);
  if (names.length === 0) {
    const count = Number(n.badges?.[item2.count] ?? 0) || 0;
    return count > 0 ? [(0, import_knowledge18.finding)(item2.kind, CODE_PACK_ID, [ref2], "info", { count, files: 1 }, void 0, (0, import_knowledge18.refAnchor)(ref2))] : [];
  }
  return names.map((name) => {
    const anchor = `${ref2}#${name}`;
    return (0, import_knowledge18.finding)(item2.kind, CODE_PACK_ID, [ref2], "info", { count: 1, files: 1, name }, [anchor], { anchor, anchorKind: item2.anchorKind });
  });
}

// ../packages/agent-tools/src/knowledge/rules/unusedDependency.ts
var ITEM = { kind: "unused-dependency", names: CODE_BADGES.unusedDependencyNames, count: CODE_BADGES.unusedDependencies, anchorKind: "package" };
var unusedDependencyRule = (0, import_knowledge19.defineRule)({
  id: "code.unused-dependency",
  version: 1,
  reads: [],
  // the knowledge graph only
  scope: "global",
  extraInputs: ["knowledge"],
  derive: ({ extra: { knowledge: k } }) => codeFiles(k.graph).flatMap((n) => itemFindings(n, ITEM))
});

// ../packages/agent-tools/src/knowledge/rules/unusedExport.ts
var import_knowledge20 = require("@seanhogg/builderforce-memory/knowledge");
var ITEM2 = { kind: "unused-export", names: CODE_BADGES.unusedExportNames, count: CODE_BADGES.unusedExports, anchorKind: "symbol" };
var unusedExportRule = (0, import_knowledge20.defineRule)({
  id: "code.unused-export",
  version: 1,
  reads: [],
  // the knowledge graph only
  scope: "global",
  extraInputs: ["knowledge"],
  derive: ({ extra: { knowledge: k } }) => codeFiles(k.graph).flatMap((n) => itemFindings(n, ITEM2))
});

// ../packages/agent-tools/src/knowledge/rules/securityRisk.ts
var import_knowledge21 = require("@seanhogg/builderforce-memory/knowledge");
var MIN_RISK = 40;
var BLOCK_RISK = 80;
var securityRiskRule = (0, import_knowledge21.defineRule)({
  id: "code.security-risk",
  version: 1,
  reads: [],
  // the knowledge graph only
  scope: "global",
  extraInputs: ["knowledge"],
  derive: ({ extra: { knowledge: k } }) => codeFiles(k.graph).flatMap((n) => {
    const risk = Number(n.badges?.[CODE_BADGES.securityRisk] ?? 0) || 0;
    if (risk < MIN_RISK) return [];
    const rules = String(n.badges?.[CODE_BADGES.securityRules] ?? "");
    return [(0, import_knowledge21.finding)("security-risk", CODE_PACK_ID, [n.ref], risk >= BLOCK_RISK ? "error" : "warn", { count: 1, files: 1, risk, rules }, void 0, (0, import_knowledge21.refAnchor)(n.ref))];
  })
});

// ../packages/agent-tools/src/knowledge/rules/unusedFile.ts
var import_knowledge22 = require("@seanhogg/builderforce-memory/knowledge");
var unusedFileRule = (0, import_knowledge22.defineRule)({
  id: "code.unused-file",
  version: 1,
  reads: [],
  // the knowledge graph only
  scope: "global",
  extraInputs: ["knowledge"],
  derive: ({ extra: { knowledge: k } }) => codeFiles(k.graph).filter((n) => n.badges?.[CODE_BADGES.unused] === "file").map((n) => (0, import_knowledge22.finding)("unused-file", CODE_PACK_ID, [n.ref], "info", { count: 1, files: 1 }, void 0, (0, import_knowledge22.refAnchor)(n.ref)))
});

// ../packages/agent-tools/src/knowledge/codeFindings.ts
var CODE_FACT_RULES = Object.freeze([unusedFileRule, unusedExportRule, unusedDependencyRule, securityRiskRule]);

// ../packages/agent-tools/src/knowledge/codeRollup.ts
var import_knowledge26 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/moduleAliases.ts
var import_knowledge24 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/rootId.ts
var import_knowledge25 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/deploy/deployParser.ts
var import_knowledge27 = require("@seanhogg/builderforce-memory/knowledge");
var import_ingest4 = require("@seanhogg/builderforce-memory/ingest");

// ../packages/agent-tools/src/knowledge/deploy/parseDescriptor.ts
var MAX_DESCRIPTOR_CHARS = 256 * 1024;

// ../packages/agent-tools/src/knowledge/codeLayers.ts
var import_knowledge28 = require("@seanhogg/builderforce-memory/knowledge");
var FOLDER_LAYERS = {
  presentation: ["routes", "components", "app", "pages", "webview", "views", "hooks", "handlers", "controllers", "ui"],
  application: ["application", "use-cases", "usecases", "services", "lib", "clients", "commands", "queries"],
  domain: ["domain", "models", "entities", "types"],
  infrastructure: ["infrastructure", "db", "adapters", "repositories", "providers", "storage", "persistence", "migrations"]
};
var NOT_AT_TOP_LEVEL = /* @__PURE__ */ new Set(["clients"]);
var NAME_RULES = [
  { layer: "presentation", globs: ["*.tsx", "*.jsx", "*.vue", "*.svelte"], beatsFolder: true },
  { layer: "infrastructure", globs: ["*Repository.*", "*Adapter.*", "*Provider.*", "*Storage.*", "*Gateway.*", "*Dao.*"] },
  { layer: "domain", globs: ["*.types.*", "*.model.*", "*.entity.*", "*Model.*", "*Entity.*", "*Types.*", "types.*", "models.*", "entities.*"] },
  { layer: "application", globs: ["*Service.*", "*UseCase.*", "*Client.*", "*Command.*", "*Query.*", "*Manager.*"] },
  { layer: "presentation", globs: ["use*.*"], guard: /^use[A-Z]/ },
  { layer: "presentation", globs: ["*Route.*", "*Routes.*", "*Handler.*", "*Controller.*", "*Page.*", "*View.*", "*.route.*"] }
];
var ALLOW = {
  presentation: ["application", "domain"],
  application: ["domain"],
  domain: [],
  infrastructure: ["domain", "application"]
};
var TABLE_LAYERS = Object.keys(FOLDER_LAYERS);
function defaultLayerRegistry() {
  return {
    layerSet: "default",
    partitions: TABLE_LAYERS.map((id, order) => ({
      id,
      order,
      match: [
        ...FOLDER_LAYERS[id].map((seg) => NOT_AT_TOP_LEVEL.has(seg) ? `**/*/${seg}/**` : `**/${seg}/**`),
        ...NAME_RULES.filter((r) => r.layer === id && !r.guard).flatMap((r) => r.globs.map((g) => `**/${g}`))
      ]
    })),
    allow: { ...ALLOW }
  };
}
var CODE_LAYERS = defaultLayerRegistry();

// ../packages/agent-tools/src/knowledge/knowledgePacks.ts
var import_knowledge31 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/documents/documentsPack.ts
var import_knowledge30 = require("@seanhogg/builderforce-memory/knowledge");
var import_ingest6 = require("@seanhogg/builderforce-memory/ingest");

// ../packages/document-contract/src/mediaTypes.ts
var PDF_MEDIA_TYPE = "application/pdf";
var DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// ../packages/agent-tools/src/knowledge/documents/documentMediaTypes.ts
var XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
var PPTX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
var ODT_MEDIA_TYPE = "application/vnd.oasis.opendocument.text";
var ODS_MEDIA_TYPE = "application/vnd.oasis.opendocument.spreadsheet";
var ODP_MEDIA_TYPE = "application/vnd.oasis.opendocument.presentation";
var EXTRACTABLE_DOCUMENT_MEDIA_TYPES = [
  PDF_MEDIA_TYPE,
  DOCX_MEDIA_TYPE,
  XLSX_MEDIA_TYPE,
  PPTX_MEDIA_TYPE,
  ODT_MEDIA_TYPE,
  ODS_MEDIA_TYPE,
  ODP_MEDIA_TYPE
];
var isExtractableDocumentType = (mediaType) => EXTRACTABLE_DOCUMENT_MEDIA_TYPES.includes(mediaType.trim().toLowerCase());

// ../packages/agent-tools/src/knowledge/documents/documentsPack.ts
var DOCUMENTS_PACK_ID = "documents";
var documentsParser = {
  ...import_ingest6.plainTextParser,
  id: "documents",
  accepts: (source) => source.content.kind === "text" && isExtractableDocumentType(source.content.mediaType ?? "")
};
var DOCUMENTS_PACK = {
  id: DOCUMENTS_PACK_ID,
  parsers: [documentsParser],
  ...import_knowledge30.DOCS_PACK.judgement ? { judgement: import_knowledge30.DOCS_PACK.judgement } : {}
};

// ../packages/agent-tools/src/knowledge/codeExtracted.ts
var import_knowledge32 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/facts/fileFactsOf.ts
var import_knowledge34 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/facts/factsAst.ts
var import_knowledge33 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/reviewRunner.ts
var import_knowledge45 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/rootNotes.ts
function createRootNotes() {
  const notes2 = /* @__PURE__ */ new Map();
  return {
    note(rootId, value) {
      if (value === void 0) notes2.delete(rootId);
      else notes2.set(rootId, value);
    },
    peek: (rootId) => notes2.get(rootId),
    take(rootId) {
      const value = notes2.get(rootId);
      notes2.delete(rootId);
      return value;
    }
  };
}

// ../packages/agent-tools/src/knowledge/analyzerTools.ts
var notes = createRootNotes();
var noteAnalyzerTools = notes.note;
var analyzerToolsOf = notes.peek;

// ../packages/agent-tools/src/knowledge/codeEntryPoints.ts
var LITERAL = String.raw`(?:"[^"\n]*"|'[^'\n]*'|\x60[^\x60\n$]*\x60)`;
var LITERAL_RE = new RegExp(LITERAL, "g");
var INPUT_FORMS = [
  new RegExp(String.raw`^${LITERAL}`),
  new RegExp(String.raw`^\[\s*(?:${LITERAL}\s*,?\s*)*\]`),
  new RegExp(String.raw`^\{\s*(?:(?:[\w$-]+|${LITERAL})\s*:\s*${LITERAL}\s*,?\s*)*\}`)
];

// ../packages/agent-tools/src/knowledge/codeGraph.ts
var import_knowledge36 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/deploy/deployGraph.ts
var import_knowledge35 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/codeRootSignals.ts
var import_knowledge39 = require("@seanhogg/builderforce-memory/knowledge");
var import_ingest7 = require("@seanhogg/builderforce-memory/ingest");

// ../packages/agent-tools/src/knowledge/codeCoverage.ts
var MAX_FILE_BYTES = 40 * 1024 * 1024;

// ../packages/agent-tools/src/knowledge/codeOwners.ts
var import_knowledge37 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/historyPort.ts
var import_knowledge38 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/fileEdits.ts
var import_knowledge40 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/graphReads.ts
var noted = createRootNotes();

// ../packages/agent-tools/src/knowledge/workspaceAnalysis.ts
var import_ingest8 = require("@seanhogg/builderforce-memory/ingest");

// ../packages/agent-tools/src/knowledge/graphIgnore.ts
var import_knowledge41 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/workspaceAnalysis.ts
var MAX_GRAPH_FILE_BYTES = 256 * 1024;
var cache = createShaCache({
  keep: (held) => held.retainMs === 0 ? false : held.retainMs ?? true
});

// ../packages/agent-tools/src/knowledge/reviewJudgePass.ts
var import_knowledge42 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/judgement.ts
var import_knowledge43 = require("@seanhogg/builderforce-memory/knowledge");
var KNOWLEDGE_EXTRACT_SYSTEM = [
  "You read one section of a document and list what it asserts.",
  'Reply with JSON only: {"extract":[{"ref":<the ref given>,"claims":[{"subject","predicate","object","quote"}],"entities":[{"name","type"}]}]}.',
  'A claim is one factual assertion the text makes. "quote" is the supporting text, at most 3 lines, copied verbatim.',
  "Entities are the named things the section is about (people, organisations, systems, documents, terms).",
  "Return empty arrays when the section asserts nothing."
].join("\n");
var KNOWLEDGE_COMPARE_SYSTEM = [
  "You compare two claims.",
  'Reply with JSON only: {"compare":[{"a":<ref a>,"b":<ref b>,"relation":"contradicts"|"agrees"|"unrelated","confidence":<0..1>}]}.'
].join("\n");

// ../packages/agent-tools/src/knowledge/measuredWith.ts
var import_knowledge44 = require("@seanhogg/builderforce-memory/knowledge");
var TYPESCRIPT_VERSION = TYPESCRIPT_PIN.slice(TYPESCRIPT_PIN.lastIndexOf("@") + 1);

// ../packages/agent-tools/src/knowledge/humanFact.ts
var import_knowledge46 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/index/persistence.ts
var import_knowledge47 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/replicaQueue.ts
var import_knowledge48 = require("@seanhogg/builderforce-memory/knowledge");
var import_pack = require("@seanhogg/builderforce-memory/knowledge/pack");

// ../packages/agent-tools/src/knowledge/replicatedStore.ts
var import_pack2 = require("@seanhogg/builderforce-memory/knowledge/pack");

// ../packages/agent-tools/src/knowledge/replicaPump.ts
var import_pack5 = require("@seanhogg/builderforce-memory/knowledge/pack");

// ../packages/agent-tools/src/knowledge/replicaPack.ts
var import_knowledge49 = require("@seanhogg/builderforce-memory/knowledge");
var import_pack3 = require("@seanhogg/builderforce-memory/knowledge/pack");
var DEFAULT_MAX_DECODED = 16 * 1024 * 1024;
var EMPTY_PACK = { rootId: "", baseGeneration: 0, targetDigest: import_pack3.ZERO_DIGEST };
var EMPTY_EXTRACTED_BYTES = (0, import_pack3.jsonBytesOf)({ ...EMPTY_PACK, extracted: [] });

// ../packages/agent-tools/src/knowledge/replicaGenerationCheck.ts
var GENERATION_CHECK_INTERVAL_MS = 10 * 6e4;

// ../packages/agent-tools/src/knowledge/replicaReconcile.ts
var import_pack4 = require("@seanhogg/builderforce-memory/knowledge/pack");
var EMPTY_ROOT = (0, import_pack4.manifestTree)([]).root;

// ../packages/agent-tools/src/knowledge/replicaPump.ts
var MAX_ANALYSIS_BYTES = 2 * 1024 * 1024;
var MAX_SYNC_PACK_BYTES = 24 * 1024 * 1024;

// ../packages/agent-tools/src/knowledge/replicaFirstSync.ts
var import_knowledge50 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/claimSimilarity.ts
var import_knowledge51 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/portablePack.ts
var import_knowledge52 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/packGraph.ts
var import_knowledge53 = require("@seanhogg/builderforce-memory/knowledge");
var import_ingest9 = require("@seanhogg/builderforce-memory/ingest");

// ../packages/agent-tools/src/knowledge/codeGraphFindings.ts
var import_knowledge54 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/knowledge/runTraces.ts
var MAX_TRACE_FILE_BYTES = 2 * 1024 * 1024;

// ../packages/agent-tools/src/knowledge/pinpointMatch.ts
var import_knowledge55 = require("@seanhogg/builderforce-memory/knowledge");
var MAX_PINPOINT_IMAGE_BYTES = 8 * 1024 * 1024;
var MAX_DATA_URL_CHARS = Math.ceil(MAX_PINPOINT_IMAGE_BYTES * 4 / 3) + 64;
var PINPOINT_VISION_SYSTEM = [
  "You read a screenshot of a software product.",
  'Reply with JSON only: {"description": one line saying what the screen shows and, if it looks stuck or broken, how,',
  '"texts": the exact visible strings (labels, headings, buttons, status text, error messages), at most 12, verbatim}.'
].join(" ");

// ../packages/agent-tools/src/knowledge/replicaLock.ts
var LOCK_REFRESH_MS = 3e4;
var LOCK_STALE_MS = 12e4;
var LOCK_FRESH_MS = LOCK_STALE_MS - LOCK_REFRESH_MS;

// ../packages/agent-tools/src/toolSearch.ts
var LEXICAL_WEIGHTS = { name: 10, description: 1, body: 0.25 };

// ../packages/agent-tools/src/delta/adapters/gitleaks.ts
var import_knowledge56 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/delta/adapters/osv.ts
var import_knowledge57 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/agent-tools/src/delta/adapters/sarifTools.ts
var import_knowledge58 = require("@seanhogg/builderforce-memory/knowledge");
var SEMGREP_TOOL = "semgrep";
var CODEQL_TOOL = "codeql";
var SARIF_KINDS = { [SEMGREP_TOOL]: "semgrep-finding", [CODEQL_TOOL]: "codeql-finding" };

// ../packages/agent-tools/src/delta/adapters/l3Cache.ts
var import_retrieval = require("@seanhogg/builderforce-memory/retrieval");

// ../packages/agent-tools/src/delta/adapters/typescript.ts
var import_knowledge59 = require("@seanhogg/builderforce-memory/knowledge");
var TYPESCRIPT_VERSION2 = TYPESCRIPT_PIN.slice(TYPESCRIPT_PIN.lastIndexOf("@") + 1);

// ../packages/agent-tools/src/delta/dynamic/host.ts
var DYNAMIC_STEP_CAP_MS = 30 * 6e4;

// ../packages/agent-tools/src/specs/specOpenItems.ts
var ITEM_TOKEN = String.raw`(?:§\s?\d+[a-z]?(?:\.\d+[a-z]?)*|[A-Z][A-Z0-9]*-\d+[A-Za-z0-9]*(?:\.\d+)*|[A-Z]{1,3}\d+(?:\.\d+)*[a-z]?)`;
var WHOLE_TOKEN = new RegExp(`^${ITEM_TOKEN}$`);
var LEADING_TOKEN = new RegExp(`^(${ITEM_TOKEN})(?=$|[\\s:.,;)\\]*_\`\u2014\u2013]|-\\s)`);
var SEPARATED_TOKEN = new RegExp(`^${ITEM_TOKEN}[*_\`\\]]*(?=$|\\s*[:\u2014\u2013)]|\\s+-\\s|\\.(?:\\s|$))`);

// ../packages/run-guards/src/fingerprint.ts
function callFingerprint(tool, args) {
  let text;
  try {
    text = stableStringify(args ?? {});
  } catch {
    text = String(args ?? "");
  }
  return `${tool}:${text}`;
}
function contentHash3(text) {
  return `${text.length.toString(36)}.${fnv1a32(text).toString(36)}`;
}
function pathArgOf(args) {
  return callPathOf(args);
}

// ../packages/run-guards/src/checkCommand.ts
var WRAPPERS = /* @__PURE__ */ new Set(["pnpm", "npm", "npx", "yarn", "bun", "bunx"]);
var WRAPPER_VERBS = /* @__PURE__ */ new Set(["exec", "run", "dlx", "x", "run-script"]);
var VALUE_FLAGS = /* @__PURE__ */ new Set(["--filter", "-F", "-C", "--dir", "--prefix", "-w", "--workspace", "--cwd"]);
var RUNNERS = /* @__PURE__ */ new Set(["tsc", "tsgo", "vitest", "jest", "pytest", "mocha", "eslint", "biome", "ruff", "mypy", "playwright"]);
var CHECK_SCRIPT = /^(test|tests|lint|typecheck|type-check|check)(:[\w.-]+)?$/i;
var SUBCOMMAND_RUNNERS = { cargo: /* @__PURE__ */ new Set(["test", "check", "clippy"]), go: /* @__PURE__ */ new Set(["test", "vet"]) };
var VCS_BOOKKEEPING = /* @__PURE__ */ new Set(["add", "commit", "status", "diff", "log", "push", "show", "fetch"]);
function shellCommandOf(args) {
  if (!args || typeof args !== "object") return "";
  const a = args;
  return typeof a.command === "string" ? a.command : typeof a.cmd === "string" ? a.cmd : "";
}
function tokensOf(segment) {
  return segment.trim().split(/\s+/).filter(Boolean).map((t) => t.replace(/^["']|["']$/g, ""));
}
function executableTokensOf(command) {
  const segments = command.split(/&&|\|\||;/).map(tokensOf).filter((t2) => t2.length > 0 && t2[0] !== "cd" && t2[0] !== "pushd");
  let t = segments[0] ?? [];
  let i = 0;
  while (i < t.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t[i]) || t[i] === "env")) i += 1;
  t = t.slice(i);
  if (t.length > 0 && WRAPPERS.has(t[0])) {
    let j = 1;
    for (; ; ) {
      const tok = t[j];
      if (tok === void 0) break;
      if (VALUE_FLAGS.has(tok)) j += 2;
      else if (tok.startsWith("-")) j += 1;
      else if (WRAPPER_VERBS.has(tok)) j += 1;
      else break;
    }
    t = t.slice(j);
  }
  return t.map((tok, k) => k === 0 ? tok.split(/[\\/]/).pop() ?? tok : tok);
}
function runsCheck(command) {
  const [exe, sub] = executableTokensOf(command);
  if (!exe) return false;
  if (RUNNERS.has(exe) || CHECK_SCRIPT.test(exe)) return true;
  const subs = SUBCOMMAND_RUNNERS[exe];
  return !!subs && !!sub && subs.has(sub);
}
var SUITE_SCRIPT = /^(test|tests|lint|typecheck|type-check|check)$/i;
var SUITE_RUNNERS = /* @__PURE__ */ new Set(["vitest", "jest", "pytest", "mocha", "playwright"]);
var RATCHET_SCRIPT = /^check-[\w.-]*ratchet[\w.-]*\.(?:m|c)?[jt]s$/i;
function untilPipe(tokens) {
  const end = tokens.findIndex((t) => t === "|" || /^\d*>/.test(t) || t.startsWith("<"));
  return end < 0 ? [...tokens] : tokens.slice(0, end);
}
function fullSuiteKey(command) {
  const [exe, ...rest] = untilPipe(executableTokensOf(command));
  if (!exe) return null;
  const positional = rest.filter((tok) => !tok.startsWith("-"));
  const script = positional.length === 1 ? positional[0].split(/[\\/]/).pop() ?? "" : "";
  const sweeps = SUITE_SCRIPT.test(exe) && positional.length === 0 || SUITE_RUNNERS.has(exe) && positional.every((tok) => tok === "run") || (exe === "node" || exe === "tsx") && RATCHET_SCRIPT.test(script) && !rest.includes("--update");
  return sweeps ? untilPipe(tokensOf(command)).join(" ") : null;
}
function isVcsBookkeeping(command) {
  const [exe, sub] = executableTokensOf(command);
  return exe === "git" && !!sub && VCS_BOOKKEEPING.has(sub);
}

// ../packages/run-guards/src/readOnlyShell.ts
var READ_ONLY_PROGRAMS = /* @__PURE__ */ new Set([
  "cat",
  "head",
  "tail",
  "wc",
  "ls",
  "dir",
  "pwd",
  "echo",
  "printf",
  "grep",
  "egrep",
  "fgrep",
  "rg",
  "find",
  "tree",
  "stat",
  "file",
  "du",
  "df",
  "which",
  "where",
  "type",
  "sort",
  "uniq",
  "cut",
  "tr",
  "jq",
  "basename",
  "dirname",
  "realpath",
  "readlink",
  "date",
  "true",
  "false",
  "test",
  "[",
  "diff",
  "cmp",
  "comm",
  "nl",
  "column",
  "less",
  "more",
  "sed",
  "cd",
  "read",
  "whoami",
  "hostname",
  "uname",
  "node",
  "npm",
  "pnpm",
  "yarn",
  "python",
  "python3"
]);
var INFO_ONLY_PROGRAMS = /* @__PURE__ */ new Set(["node", "npm", "pnpm", "yarn", "python", "python3"]);
var INFO_FLAGS = /* @__PURE__ */ new Set(["--version", "-v", "-V", "version", "--help", "-h"]);
var READ_ONLY_GIT = /* @__PURE__ */ new Set([
  "status",
  "log",
  "show",
  "diff",
  "rev-list",
  "rev-parse",
  "ls-files",
  "ls-tree",
  "ls-remote",
  "cat-file",
  "merge-base",
  "for-each-ref",
  "describe",
  "blame",
  "shortlog",
  "grep",
  "name-rev",
  "count-objects",
  "whatchanged",
  "cherry",
  "show-ref",
  "show-branch",
  "range-diff",
  "var",
  "check-ignore",
  "check-attr"
]);
function substitutions(segment) {
  const out = [];
  let i = segment.indexOf("$(");
  while (i >= 0) {
    let depth = 1;
    let j = i + 2;
    for (; j < segment.length && depth > 0; j += 1) {
      if (segment[j] === "(") depth += 1;
      else if (segment[j] === ")") depth -= 1;
    }
    out.push(segment.slice(i + 2, j - 1));
    i = segment.indexOf("$(", j);
  }
  return out;
}
function writesViaRedirect(segment) {
  const unquoted = segment.replace(/"[^"]*"|'[^']*'/g, '""');
  const re = /(\d*)>>?\s*(&\d+|\S+)?/g;
  let m = re.exec(unquoted);
  while (m) {
    const target2 = m[2] ?? "";
    if (!/^(&\d+|\/dev\/null|nul|NUL|\$null)$/.test(target2)) return true;
    m = re.exec(unquoted);
  }
  return false;
}
function gitIsReadOnly(args) {
  const { sub, rest } = gitSubcommand(args);
  if (!sub) return true;
  if (READ_ONLY_GIT.has(sub)) return true;
  const flags = new Set(rest.filter((a) => a.startsWith("-")));
  const positional = rest.filter((a) => !a.startsWith("-"));
  switch (sub) {
    case "branch": {
      const writes = ["-d", "-D", "--delete", "-m", "-M", "--move", "-c", "-C", "--copy", "-f", "--force", "-u", "--set-upstream-to", "--unset-upstream", "--edit-description"];
      if (writes.some((f) => flags.has(f) || [...flags].some((x) => x.startsWith(`${f}=`)))) return false;
      if (flags.has("--list") || flags.has("-l")) return true;
      const valued = /* @__PURE__ */ new Set(["--format", "--sort", "--contains", "--no-contains", "--merged", "--no-merged", "--points-at"]);
      for (let k = 0; k < rest.length; k += 1) {
        const word = rest[k] ?? "";
        if (word.startsWith("-")) {
          if (valued.has(word)) k += 1;
          continue;
        }
        return false;
      }
      return true;
    }
    case "tag":
      return positional.length === 0 || flags.has("-l") || flags.has("--list");
    case "remote":
      return positional.length === 0 || ["show", "get-url"].includes(positional[0] ?? "");
    case "stash":
    case "notes":
    case "worktree":
      return ["list", "show"].includes(positional[0] ?? "");
    case "reflog":
      return positional.length === 0 || positional[0] === "show";
    case "config":
      return ["--get", "--get-all", "--get-regexp", "--list", "-l"].some((f) => flags.has(f));
    case "symbolic-ref":
      return positional.length <= 1 && !flags.has("-d") && !flags.has("--delete");
    default:
      return false;
  }
}
function segmentIsReadOnly(segment, depth) {
  if (depth > 4) return false;
  for (const body of substitutions(segment)) {
    if (!commandIsReadOnly(body, depth + 1)) return false;
  }
  const flat = segment.replace(/\$\((?:[^()]|\([^()]*\))*\)/g, "X");
  if (writesViaRedirect(flat)) return false;
  const [program, ...args] = commandWords(shellTokens(flat));
  if (program === void 0) return true;
  if (program === "for" || program === "case") return true;
  if (program === "git") return gitIsReadOnly(args);
  if (!READ_ONLY_PROGRAMS.has(program)) return false;
  if (INFO_ONLY_PROGRAMS.has(program)) return args.length > 0 && args.every((a) => INFO_FLAGS.has(a));
  if (program === "sed") return !args.some((a) => a === "-i" || a.startsWith("-i") || a === "--in-place" || a.startsWith("--in-place="));
  if (program === "find") return !args.some((a) => ["-delete", "-exec", "-execdir", "-ok", "-okdir", "-fprint", "-fprintf", "-fls"].includes(a));
  if (program === "sort") return !args.some((a) => a === "-o" || a.startsWith("--output"));
  return true;
}
function commandIsReadOnly(command, depth) {
  if (/`/.test(command)) return false;
  const segments = splitShellSegments(command);
  if (!segments || segments.length === 0) return false;
  return segments.every((s) => segmentIsReadOnly(s, depth));
}
function isReadOnlyShellCommand(command) {
  const trimmed = command.trim();
  if (!trimmed) return false;
  return commandIsReadOnly(trimmed, 0);
}
function isReadOnlyShellCall(tool, args) {
  if (tool !== "run_command" || !args || typeof args !== "object") return false;
  const record3 = args;
  const command = typeof record3.command === "string" ? record3.command : typeof record3.cmd === "string" ? record3.cmd : "";
  return isReadOnlyShellCommand(command);
}

// ../packages/run-guards/src/waitCeiling.ts
var MAX_WAIT_TURNS = 12;
var WaitCeiling = class {
  turns;
  digest;
  constructor(state = {}) {
    this.turns = state.waitTurns ?? 0;
    this.digest = state.waitDigest;
  }
  /** One wait-only turn (or wait call) with no ground progress, waiting on `digest`. Returns whether it is still exempt from idling. */
  waited(digest) {
    this.turns += 1;
    this.digest = digest;
    return this.turns <= MAX_WAIT_TURNS;
  }
  /** Ground progress, or a call that is not a wait: the count starts over. */
  reset() {
    this.turns = 0;
    this.digest = void 0;
  }
  snapshot() {
    return this.turns > 0 ? { waitTurns: this.turns, ...this.digest !== void 0 ? { waitDigest: this.digest } : {} } : {};
  }
};

// ../packages/run-guards/src/noProgress.ts
var NO_PROGRESS_TURNS = 4;
var CHURN_TURNS = 12;
var REGROUND_TURNS = 8;
var MAX_SEEN = 500;
var TEST_PATH = /(^|\/)(__tests__|tests?|spec)\/|\.(test|spec)\.[a-z0-9]+$|_test\.(go|py)$/i;
function isCheckCallDefault(tool, args) {
  if (tool === "run_checks" || tool === "run_tests") return true;
  if (tool !== "run_command") return false;
  return runsCheck(shellCommandOf(args));
}
function isTestPath2(path) {
  return TEST_PATH.test(path.split("\\").join("/"));
}
var JOB_POLL_TOOLS = /* @__PURE__ */ new Set(["command_status", "command_stop"]);
var MAX_CHECK_JOBS = 16;
function recordOf(result) {
  return result && typeof result === "object" && !Array.isArray(result) ? result : null;
}
function startedJobOf(result) {
  const r = recordOf(result);
  if (!r || r.background !== true || r.status !== "running" || typeof r.id !== "string" || !r.id.trim()) return null;
  return r.id.trim();
}
function finishedJob2(result) {
  const status = recordOf(result)?.status;
  return typeof status === "string" && status !== "running";
}
function checkPassed(ok, result, poll) {
  if (!ok) return false;
  const r = recordOf(result);
  if (typeof r?.exitCode === "number" && r.exitCode !== 0) return false;
  return !poll || r?.status === "exited";
}
function resultDigest(result) {
  let text;
  try {
    text = JSON.stringify(result ?? null) ?? "";
  } catch {
    text = String(result);
  }
  return contentHash3(text.slice(0, 8e3));
}
var NoProgressTracker = class {
  seen;
  changes;
  idleTurns;
  lastCheck;
  checkJobs;
  groundThisTurn = false;
  churnThisTurn = false;
  /** This turn's calls, and the digests of the still-running waits among them: a turn made ONLY of waits is not idle. */
  callsThisTurn = 0;
  waitsThisTurn = [];
  /** The ceiling on waiting on an unchanged state (`waitCeiling.ts`). */
  waits;
  churnTurns;
  lastGround = false;
  lastIdle = false;
  turn = 0;
  lastSeenAt;
  targetOf;
  isCheckCall;
  isPlatformProgress;
  constructor(state, ports = {}) {
    this.seen = new Set(state?.seen ?? []);
    this.changes = new Set(state?.changes ?? []);
    this.idleTurns = state?.idleTurns ?? 0;
    this.churnTurns = state?.churnTurns ?? 0;
    this.lastCheck = state?.lastCheck;
    this.checkJobs = (state?.checkJobs ?? []).slice(-MAX_CHECK_JOBS);
    this.turn = 0;
    this.lastSeenAt = new Map(Object.entries(state?.lastSeenAt ?? {}));
    this.targetOf = ports.targetOf ?? ((_tool, args) => pathArgOf(args));
    this.isCheckCall = ports.isCheckCall ?? isCheckCallDefault;
    this.isPlatformProgress = ports.isPlatformProgress;
    this.waits = new WaitCeiling(state);
  }
  /**
   * One call of the current turn ran. `wrote` = it changed content (a file edit, or a
   * mutating command that names no file). Returns
   * whether the call was a check whose result CHANGED — a failing check that answers
   * differently each time is the run fixing things, not repeating a failure.
   */
  observe(tool, args, outcome) {
    const delegated = outcome.delegatedPaths ?? [];
    this.callsThisTurn += 1;
    if (outcome.ok && outcome.waitingOn) this.waitsThisTurn.push(outcome.waitingOn);
    const targets = [...new Set([this.targetOf(tool, args), ...changedPathsOf(args), ...delegated].filter((p) => !!p))];
    for (const path of targets) {
      if (!this.seen.has(path)) {
        this.seen.add(path);
        if (this.seen.size > MAX_SEEN) this.seen.delete(this.seen.values().next().value);
        this.groundThisTurn = true;
      } else {
        const last = this.lastSeenAt.get(path);
        if (last === void 0 || this.turn - last >= REGROUND_TURNS) this.groundThisTurn = true;
      }
      this.lastSeenAt.set(path, this.turn);
    }
    if (outcome.ok && targets.length === 0 && this.isPlatformProgress?.(tool, args)) this.groundThisTurn = true;
    if (outcome.ok && outcome.delegationReported) this.groundThisTurn = true;
    if (outcome.ok && (outcome.wrote || delegated.length > 0)) {
      if (targets.some(isTestPath2)) this.groundThisTurn = true;
      const fingerprint = contentHash3(callFingerprint(tool, args));
      if (!this.changes.has(fingerprint)) {
        this.changes.add(fingerprint);
        if (this.changes.size > MAX_SEEN) this.changes.delete(this.changes.values().next().value);
        this.churnThisTurn = true;
      }
    }
    const poll = this.isCheckJobPoll(tool, args);
    if (!poll && !this.isCheckCall(tool, args)) return { checkChanged: false };
    const job = startedJobOf(outcome.result);
    if (!poll && job) {
      this.rememberJob(job);
      return { checkChanged: false, check: "pending" };
    }
    if (poll && !finishedJob2(outcome.result)) return { checkChanged: false, check: "pending" };
    const check2 = checkPassed(outcome.ok, outcome.result, poll) && (poll || !isReadOnlyShellCall(tool, args)) ? "passed" : "failed";
    const digest = resultDigest(outcome.result);
    if (digest === this.lastCheck) return { checkChanged: false, check: check2 };
    this.groundThisTurn = true;
    this.lastCheck = digest;
    return { checkChanged: true, check: check2 };
  }
  /**
   * A child's report that reached the run OUTSIDE a call (injected as a message): the files
   * it changed are paths the run reached, and a report that moved the work is ground — the
   * same reading a `wait_agents` result gets.
   */
  noteChildReport(changedPaths, moved) {
    for (const path of changedPaths) {
      if (!this.seen.has(path)) {
        this.seen.add(path);
        if (this.seen.size > MAX_SEEN) this.seen.delete(this.seen.values().next().value);
      }
      this.lastSeenAt.set(path, this.turn);
    }
    if (moved || changedPaths.length > 0) this.groundThisTurn = true;
  }
  /** A poll of a background job a check command started ({@link JOB_POLL_TOOLS}). */
  isCheckJobPoll(tool, args) {
    if (!JOB_POLL_TOOLS.has(tool) || !args || typeof args !== "object") return false;
    const id = args.id;
    return typeof id === "string" && this.checkJobs.includes(id.trim());
  }
  rememberJob(id) {
    this.checkJobs = [...this.checkJobs.filter((j) => j !== id), id].slice(-MAX_CHECK_JOBS);
  }
  /** The turn's calls all ran. Returns the idle-turn streak after it. */
  endTurn() {
    let progressed = this.groundThisTurn;
    if (this.groundThisTurn) this.churnTurns = 0;
    else if (this.churnThisTurn) {
      this.churnTurns += 1;
      progressed = this.churnTurns <= CHURN_TURNS;
    }
    const allWaiting = this.callsThisTurn > 0 && this.waitsThisTurn.length === this.callsThisTurn;
    if (allWaiting && !this.groundThisTurn) {
      if (this.waits.waited([...this.waitsThisTurn].sort().join("|"))) progressed = true;
    } else if (this.callsThisTurn > 0 || this.groundThisTurn) this.waits.reset();
    this.lastGround = this.groundThisTurn;
    this.lastIdle = !progressed;
    this.idleTurns = progressed ? 0 : this.idleTurns + 1;
    this.groundThisTurn = false;
    this.churnThisTurn = false;
    this.callsThisTurn = 0;
    this.waitsThisTurn = [];
    this.turn += 1;
    return this.idleTurns;
  }
  /** Whether the turn {@link endTurn} last closed made GROUND progress (not churn alone). */
  get lastTurnGround() {
    return this.lastGround;
  }
  /** Whether the turn {@link endTurn} last closed made NO progress at all (neither
   *  ground nor churn) — the pure-idle turn the B4 batching nudge targets. */
  get lastTurnIdle() {
    return this.lastIdle;
  }
  /** Start the window over (the run was steered, escalated or resumed by a human). */
  reset() {
    this.idleTurns = 0;
    this.groundThisTurn = false;
    this.churnThisTurn = false;
    this.callsThisTurn = 0;
    this.waitsThisTurn = [];
  }
  snapshot() {
    return {
      seen: [...this.seen],
      idleTurns: this.idleTurns,
      ...this.lastSeenAt.size ? { lastSeenAt: Object.fromEntries(this.lastSeenAt) } : {},
      ...this.changes.size ? { changes: [...this.changes] } : {},
      ...this.churnTurns ? { churnTurns: this.churnTurns } : {},
      ...this.lastCheck ? { lastCheck: this.lastCheck } : {},
      ...this.checkJobs.length ? { checkJobs: [...this.checkJobs] } : {},
      ...this.waits.snapshot()
    };
  }
};

// ../packages/run-guards/src/delegatedChanges.ts
var DELEGATION_TOOLS = /* @__PURE__ */ new Set(["spawn_agent", SPAWN_AGENTS_TOOL, SUBAGENT_CONTROL_TOOL_NAMES.wait, "hand_off"]);
function isDelegationTool(tool) {
  return DELEGATION_TOOLS.has(tool);
}
var WAIT_POLL_TOOLS = /* @__PURE__ */ new Set([SUBAGENT_CONTROL_TOOL_NAMES.wait, ...JOB_POLL_TOOLS]);
function isWaitPollTool(tool) {
  return WAIT_POLL_TOOLS.has(tool);
}
function recordOf2(result) {
  return result && typeof result === "object" && !Array.isArray(result) ? result : null;
}
function waitDigestOf(tool, result) {
  if (!isWaitPollTool(tool)) return null;
  const r = recordOf2(result);
  if (!r) return null;
  if (Array.isArray(r.running) && r.running.length > 0) {
    return `${tool}:${r.running.map((h) => String(h)).sort().join(",")}`;
  }
  if (r.status === "running") return `${tool}:${typeof r.id === "string" ? r.id : ""}:running`;
  return null;
}
function pathsOf(files2) {
  if (!Array.isArray(files2)) return [];
  const paths2 = files2.filter((f) => typeof f === "string").map((f) => f.trim()).filter((f) => f.length > 0);
  return [...new Set(paths2)];
}
function delegatedChangedPathsOf(tool, result) {
  return isDelegationTool(tool) ? pathsOf(recordOf2(result)?.changedFiles) : [];
}
function reportMovedWork(report3) {
  const r = recordOf2(report3);
  return !!r && (r.state === "done" || pathsOf(r.changedFiles).length > 0);
}
function delegationReportedOf(tool, result) {
  if (!isDelegationTool(tool)) return false;
  const reports = recordOf2(result)?.reports;
  return Array.isArray(reports) && reports.some(reportMovedWork);
}
function childReportProgressOf(report3) {
  return { changedPaths: pathsOf(report3.changedFiles), moved: reportMovedWork(report3) };
}

// ../packages/run-guards/src/changedFiles.ts
var DIRECT_WRITE_TOOLS = new Set(WORKSPACE_CODE_WRITE_TOOLS);

// ../packages/run-guards/src/verifiedWork.ts
var VerifiedWork = class {
  wrote;
  verified;
  offered;
  constructor(state = {}) {
    this.wrote = state.wrote === true;
    this.verified = this.wrote && state.verified === true;
    this.offered = state.finishOffered === true;
  }
  /** A successful write (a file change, or a mutating command that is not a check). */
  noteWrite() {
    this.wrote = true;
    this.verified = false;
    this.offered = false;
  }
  /** A `finish` was offered. Until the run writes again, it is not offered twice. */
  noteFinishOffered() {
    this.offered = true;
  }
  /** A `finish` was already offered since the last write. */
  get finishOffered() {
    return this.offered;
  }
  /** A check answered. Only a check after a write verifies anything. */
  noteCheck(passed) {
    if (this.wrote) this.verified = passed;
  }
  /** The run's change is made and a check passed after its last write. */
  get isVerified() {
    return this.wrote && this.verified;
  }
  snapshot() {
    return {
      ...this.wrote ? { wrote: true } : {},
      ...this.isVerified ? { verified: true } : {},
      ...this.offered ? { finishOffered: true } : {}
    };
  }
};

// ../packages/run-guards/src/reverifyTracker.ts
var MAX_REVERIFY_PATHS = 200;
function addBounded(set, path) {
  set.delete(path);
  set.add(path);
  while (set.size > MAX_REVERIFY_PATHS) {
    const oldest = set.values().next().value;
    if (oldest === void 0) break;
    set.delete(oldest);
  }
}
function restoreBounded(paths2) {
  return new Set((paths2 ?? []).slice(-MAX_REVERIFY_PATHS));
}
var ReverifyTracker = class {
  writtenPaths;
  readBackSinceWrite;
  /** Read-only targets seen this turn, to tell an all-written re-read turn from real work. */
  readsThisTurn = 0;
  /** Whether every read this turn was a repeat read-back of an unchanged written path. */
  allRepeatReadBacks = true;
  constructor(state = {}) {
    this.writtenPaths = restoreBounded(state.writtenPaths);
    this.readBackSinceWrite = restoreBounded(state.readBackSinceWrite);
  }
  /** A call that may have changed ANY file wrote: no read-back is a look at unchanged bytes. */
  wroteAnything() {
    this.readBackSinceWrite.clear();
  }
  /** `path` was written: its next read-back inspects the edit again. */
  wrote(path) {
    addBounded(this.writtenPaths, path);
    this.readBackSinceWrite.delete(path);
  }
  /** A successful read-only call visited `target`. */
  read(target2) {
    this.readsThisTurn += 1;
    if (this.writtenPaths.has(target2)) {
      if (!this.readBackSinceWrite.has(target2)) this.allRepeatReadBacks = false;
      addBounded(this.readBackSinceWrite, target2);
    } else {
      this.allRepeatReadBacks = false;
    }
  }
  /** The turn ended: how many reads it made when ALL were repeat read-backs (else 0). Starts the next turn. */
  endTurn() {
    const count = this.readsThisTurn > 0 && this.allRepeatReadBacks ? this.readsThisTurn : 0;
    this.readsThisTurn = 0;
    this.allRepeatReadBacks = true;
    return count;
  }
  snapshot() {
    return {
      ...this.writtenPaths.size ? { writtenPaths: [...this.writtenPaths] } : {},
      ...this.readBackSinceWrite.size ? { readBackSinceWrite: [...this.readBackSinceWrite] } : {}
    };
  }
};

// ../packages/run-guards/src/suiteRepeat.ts
function targetedReverifyNote(command) {
  return `You have now run the full suite \`${command}\` more than once. Do not re-run the whole suite to confirm a fix: re-run ONLY the checks that failed (the specific guard script, test file or package typecheck), and leave the full sweep to CI.`;
}
var SuiteRepeat = class {
  run;
  shownSuites;
  pending;
  constructor(state = {}) {
    this.run = restoreBounded(state.run);
    this.shownSuites = restoreBounded(state.shown);
    this.pending = state.pending;
  }
  /** A shell command ran. */
  ranCommand(command) {
    const key = fullSuiteKey(command);
    if (!key) return;
    if (this.run.has(key) && !this.shownSuites.has(key)) this.pending ??= key;
    addBounded(this.run, key);
  }
  /**
   * The owed advisory ("" when none), marked shown — never again for that suite. The detector calls this only where
   * the note becomes the turn's returned action; a turn that ends in a trip or another advisory leaves it owed.
   */
  take() {
    const key = this.pending;
    if (!key) return "";
    addBounded(this.shownSuites, key);
    this.pending = void 0;
    return targetedReverifyNote(key);
  }
  snapshot() {
    return {
      ...this.run.size ? { run: [...this.run] } : {},
      ...this.shownSuites.size ? { shown: [...this.shownSuites] } : {},
      ...this.pending ? { pending: this.pending } : {}
    };
  }
  /** The detector's snapshot field: `{ suites }`, or nothing when empty. */
  snapshotField() {
    const s = this.snapshot();
    return Object.keys(s).length > 0 ? { suites: s } : {};
  }
};

// ../packages/run-guards/src/visitTally.ts
var REVISIT_HARD_AT = 5;
var MAX_REMEMBERED_ARGS = 8;
var VisitTally = class {
  visits;
  constructor(state) {
    this.visits = new Map((state ?? []).map(([k, v]) => [k, { ...v, priorArgs: [...v.priorArgs] }]));
  }
  /**
   * Record one visit to `key` made with `args`. Returns a SNAPSHOT of the resulting
   * visit, so the caller cannot hold — or reset — the live tally. The "something ran
   * that could have changed this" pass is spent by the read it excuses.
   */
  record(key, args) {
    let argText;
    try {
      argText = JSON.stringify(args ?? {});
    } catch {
      argText = String(args ?? "");
    }
    const existing = this.visits.get(key);
    if (!existing) {
      const fresh = { count: 1, priorArgs: [argText], mayHaveChanged: false };
      this.visits.set(key, fresh);
      return { ...fresh, priorArgs: [...fresh.priorArgs] };
    }
    existing.count += 1;
    if (!existing.priorArgs.includes(argText) && existing.priorArgs.length < MAX_REMEMBERED_ARGS) {
      existing.priorArgs.push(argText);
    }
    const visit = { ...existing, priorArgs: [...existing.priorArgs] };
    existing.mayHaveChanged = false;
    return visit;
  }
  /** Forget every visit whose key matches. */
  forget(match) {
    for (const key of [...this.visits.keys()]) if (match(key)) this.visits.delete(key);
  }
  /** Something with an unknown blast radius ran: excuse the NEXT read of every target. */
  markAllMayHaveChanged() {
    for (const visit of this.visits.values()) visit.mayHaveChanged = true;
  }
  snapshot() {
    return [...this.visits.entries()].map(([k, v]) => [k, { ...v, priorArgs: [...v.priorArgs] }]);
  }
};
function withAdvisory(result, advisory) {
  if (result && typeof result === "object" && !Array.isArray(result)) {
    const existing = result.note;
    const note = typeof existing === "string" && existing ? `${existing}

${advisory}` : advisory;
    return { ...result, note };
  }
  return { result, note: advisory };
}

// ../packages/run-guards/src/failureTally.ts
var FAILURE_HARD_AT = 3;
var FailureTally = class {
  failures;
  constructor(state) {
    this.failures = new Map(state ?? []);
  }
  /** Record a FAILED call. Returns how many times this exact call has now failed, including this one. */
  record(tool, args) {
    const key = callFingerprint(tool, args);
    const attempts = (this.failures.get(key) ?? 0) + 1;
    this.failures.set(key, attempts);
    return attempts;
  }
  /** This exact call SUCCEEDED: its earlier failures were transient after all. */
  clear(tool, args) {
    this.failures.delete(callFingerprint(tool, args));
  }
  /** Forget every recorded failure (the run changed course). */
  reset() {
    this.failures.clear();
  }
  snapshot() {
    return [...this.failures.entries()];
  }
};
function failureReason(result) {
  if (!result || typeof result !== "object" || Array.isArray(result)) return void 0;
  const error = result.error;
  return typeof error === "string" && error.trim() ? error.trim().slice(0, 400) : void 0;
}

// ../packages/run-guards/src/editRevert.ts
var MAX_HISTORY_PER_PATH = 16;
var MAX_PATHS2 = 200;
function signatureOf(change) {
  if ("content" in change) return { path: change.path, sig: `w:${contentHash3(change.content)}` };
  const f = contentHash3(change.from);
  const t = contentHash3(change.to);
  return { path: change.path, sig: `e:${f}>${t}`, inverse: `e:${t}>${f}` };
}
var EditRevertTracker = class {
  history;
  constructor(state) {
    this.history = new Map((state ?? []).map(([p, h]) => [p, [...h]]));
  }
  /**
   * Record a call that ran. Each successful content change (a batch carries several, in
   * order) is appended to its path's history; the first that restores earlier content is
   * returned as the revert. A failed call, or a deletion (`deleted: true`), forgets every
   * path it names — their content is unknown (a batch is atomic: none of it applied).
   */
  record(tool, args, outcome) {
    if (outcome.deleted) {
      const path = pathArgOf(args);
      if (path) this.history.delete(path);
      return null;
    }
    const changes = callChangesOf(args);
    if (!outcome.ok) {
      for (const change of changes) this.history.delete(change.path);
      return null;
    }
    let revert = null;
    for (const change of changes) {
      const found = this.recordChange(tool, signatureOf(change));
      revert ??= found;
    }
    return revert;
  }
  recordChange(tool, change) {
    const past = this.history.get(change.path) ?? [];
    let revert = null;
    if (change.sig.startsWith("w:")) {
      const earlier = past.lastIndexOf(change.sig);
      if (earlier >= 0 && earlier < past.length - 1) revert = { path: change.path, tool, restores: "write" };
    } else if (change.inverse) {
      const lastWrite = past.map((s) => s.startsWith("w:")).lastIndexOf(true);
      if (past.slice(lastWrite + 1).includes(change.inverse)) revert = { path: change.path, tool, restores: "inverse_edit" };
    }
    const next = [...past, change.sig].slice(-MAX_HISTORY_PER_PATH);
    this.history.delete(change.path);
    this.history.set(change.path, next);
    if (this.history.size > MAX_PATHS2) this.history.delete(this.history.keys().next().value);
    return revert;
  }
  /** An unscoped mutation (shell, checkout) ran: no path's content is known any more. */
  reset() {
    this.history.clear();
  }
  snapshot() {
    return [...this.history.entries()].map(([p, h]) => [p, [...h]]);
  }
};

// ../packages/run-guards/src/readinessClaim.ts
var UNKEPT_READY_AT = 2;
var UNKEPT_STEER_AT = 1;
var READY_PATTERNS = [
  // "Now I have everything I need", "I've got all the context", "we now have enough"
  /\b(?:i|we)(?:'ve| have)?\s+(?:now\s+)?(?:have|got)\s+(?:got\s+)?(?:everything|all\s+(?:the\s+)?(?:context|information|info|details|i\s+need|we\s+need)|enough)\b/,
  // "I've got all the component contracts", "we have all of the pieces" (run #70776)
  /\b(?:i|we)(?:'ve| have)?\s+(?:now\s+)?(?:have|got)\s+all\s+(?:of\s+)?(?:the\s+)?(?:[\w/-]+\s+){0,3}(?:contracts|pieces|interfaces|signatures)\b/,
  // "Now I have the full picture", "I have a complete understanding", "I have a thorough map" (run #70776)
  /\b(?:now\s+)?(?:i|we)(?:'ve|\s+have)?\s+(?:now\s+)?(?:have\s+|got\s+)?(?:a|the)\s+(?:clear|complete|full|good|solid|whole|thorough)\s+(?:picture|understanding|view|overview|grasp|map)\b/,
  // "Analysis is over; time to build." (run #70776)
  /\b(?:analysis|investigation|exploration|research)\s+(?:is|'s)\s+(?:over|done|complete|finished)\b/,
  // "Now I understand the camera registry pattern" (run #70776) — never "I don't understand"
  /\b(?:now\s+(?:i|we)|(?:i|we)\s+now)\s+(?:fully\s+|clearly\s+)?understand\b/,
  // "Implementing now", "now implementing" (run #70776)
  /^\s*(?:(?:implementing|building|coding)(?:\s+(?:it|this|that))?\s+now|now\s+(?:implementing|building|coding))\b/,
  // "one final check, then I write", "one more file before I implement"
  /\bone\s+(?:last|final|more)\s+(?:check|look|read|thing|file)\b[^.!?\n]*\b(?:then|before)\b[^.!?\n]*\b(?:write|implement|edit|make|apply|update|change|fix|code)\b/,
  // "now I'll write", "let me now implement", "time to make the change" — never "make sure"
  /\b(?:now\s+(?:i'll|i\s+will|let\s+me|let's)|(?:i'll|i\s+will|let\s+me|let's)\s+now|time\s+to)\s+(?:write|implement|build|code|make(?!\s+(?:sure|certain))|apply|edit|update(?!\s+(?:my|our)\s+(?:understanding|notes|picture))|create|fix|start\s+(?:writing|implementing|coding|the\s+(?:edit|change|implementation)))\b/,
  /\blet\s+me\s+(?:write|make|apply)\s+the\s+(?:update|change|changes|edit|edits|fix|implementation)\s+now\b/
];
var NEGATION = /\b(?:don't|do\s+not|doesn't|haven't|have\s+not|isn't|is\s+not|not\s+yet|not\s+(?:time|ready)|still\s+need|need\s+(?:more|to\s+(?:read|check|look|see|find|understand))|before\s+(?:i|we)\s+have|until\s+(?:i|we)\s+have|once|unless|when\s+(?:i|we)\s+have|if\s+(?:i|we)\s+(?:have|had)|(?:if|when|after|until|before)\s+(?:the|my|our)\s+(?:\w+\s+){1,2}(?:is|are|'s))\b/;
function ownWords(text) {
  return text.replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/`[^`\n]*`/g, " ").replace(/^\s*>.*$/gm, " ").replace(/"[^"\n]*"|“[^”\n]*”/g, " ").replace(/[’‘]/g, "'");
}
function sentenceClaims(sentence) {
  if (sentence.trimEnd().endsWith("?")) return false;
  return READY_PATTERNS.some((p) => {
    const m = p.exec(sentence);
    return !!m && !NEGATION.test(sentence.slice(0, m.index + m[0].length));
  });
}
function claimsReady(text) {
  if (!text) return false;
  return ownWords(text).toLowerCase().split(/(?<=[.!?])\s+|\n+/).some(sentenceClaims);
}
var UnkeptClaimTracker = class {
  unkept;
  claimed = false;
  acted = false;
  called = false;
  constructor(state) {
    this.unkept = state?.unkept ?? 0;
  }
  /** The current turn's own text. */
  noteText(text) {
    if (claimsReady(text)) this.claimed = true;
  }
  /** One call of the current turn. `readOnly` = it only read. */
  observe(readOnly) {
    this.called = true;
    if (!readOnly) this.acted = true;
  }
  /** The turn's calls all ran. Returns the unkept-claim count after it. A turn with no
   *  calls is a final answer (or a narrated call, which the stall recovery owns). */
  endTurn() {
    if (this.acted) this.unkept = 0;
    else if (this.claimed && this.called) this.unkept += 1;
    this.claimed = false;
    this.acted = false;
    this.called = false;
    return this.unkept;
  }
  /** Start over (a trip, a steer, a human). */
  reset() {
    this.unkept = 0;
  }
  snapshot() {
    return { unkept: this.unkept };
  }
};

// ../packages/run-guards/src/readinessAdvisory.ts
var READINESS_ADVISORY_NOTE = "You said you have what you need. Make the edit now; read only files you will change.";
var ReadinessAdvisory = class {
  note;
  fired;
  constructor(state) {
    this.note = state?.note ?? "";
    this.fired = state?.fired ?? false;
  }
  /**
   * `unkeptTotal` — every unkept claim this run, from the detector's trip-invariant
   * counter (never reset by a trip). The advisory fires exactly once per run: the first
   * time the total reaches {@link UNKEPT_STEER_AT}; a reset streak cannot re-trigger it
   * because `fired` persists in the JSON snapshot. Returns the pending note ("" when
   * none or already consumed by {@link endTurn}).
   */
  observe(unkeptTotal) {
    if (!this.fired && unkeptTotal >= UNKEPT_STEER_AT) {
      this.fired = true;
      this.note = READINESS_ADVISORY_NOTE;
    }
    return this.note;
  }
  /** The pending note has now been shown for its one turn — consume it (the one-shot
   *  `fired` flag is NOT cleared, so it never re-fires). */
  endTurn() {
    this.note = "";
  }
  snapshot() {
    return { note: this.note, ...this.fired ? { fired: true } : {} };
  }
};

// ../packages/run-guards/src/batching.ts
var SERIAL_SINGLE_CALLS_AT = 2;

// ../packages/run-guards/src/batchingNudge.ts
var BATCHING_NUDGE_NOTE = "You have made one read-only call per turn for several turns. When the calls are independent, batch them into one: use the `edit_file` `edits` array for several edits, or one `run_command` that runs the checks together.";
var BatchingNudge = class {
  streak;
  fired;
  constructor(state) {
    this.streak = state?.streak ?? 0;
    this.fired = state?.fired ?? false;
  }
  /**
   * `turnCalls` — every call of the turn that just ended, with whether each was
   * read-only. Exactly one read-only call (and no other call) extends the streak;
   * anything else — a write, two or more calls, or zero calls — resets it, because
   * that turn was real work, not serial reading. When the streak reaches
   * {@link SERIAL_SINGLE_CALLS_AT} and the note has not fired this run yet, the note
   * is produced (once — `fired` persists in the JSON snapshot, so a resume never
   * re-fires it). Returns the pending note ("" when none).
   */
  observe(turnCalls) {
    const singleReadOnly = turnCalls.length === 1 && turnCalls[0]?.readOnly === true;
    this.streak = singleReadOnly ? this.streak + 1 : 0;
    if (!this.fired && this.streak >= SERIAL_SINGLE_CALLS_AT) {
      this.fired = true;
      return BATCHING_NUDGE_NOTE;
    }
    return "";
  }
  snapshot() {
    return { streak: this.streak, ...this.fired ? { fired: true } : {} };
  }
};
function turnCallsOf(calls, isReadOnly) {
  return calls.map((c) => ({ readOnly: isReadOnly?.(c.tool, c.args) === true }));
}

// ../packages/run-guards/src/readOnlyStreak.ts
var READ_ONLY_STREAK_TURNS = 6;
var READ_ONLY_STREAK_CALLS = 18;
var ReadOnlyStreak = class {
  turns;
  calls;
  turnCalls = 0;
  neutralCalls = 0;
  acted = false;
  constructor(state) {
    this.turns = state?.turns ?? 0;
    this.calls = state?.calls ?? 0;
  }
  /** One call of the current turn. `readOnly` = it only read. */
  observe(readOnly) {
    this.turnCalls += 1;
    if (!readOnly) this.acted = true;
  }
  /** One call of the current turn that is neither a read nor an act — a wait on work still
   *  running elsewhere. A turn of only such calls leaves the streak as it was. */
  observeNeutral() {
    this.neutralCalls += 1;
  }
  /** The turn's calls all ran. Returns the streak after it. */
  endTurn() {
    const onlyWaits = !this.acted && this.turnCalls === 0 && this.neutralCalls > 0;
    if (!onlyWaits && (this.acted || this.turnCalls === 0)) {
      this.turns = 0;
      this.calls = 0;
    } else if (!onlyWaits) {
      this.turns += 1;
      this.calls += this.turnCalls;
    }
    this.turnCalls = 0;
    this.neutralCalls = 0;
    this.acted = false;
    return { turns: this.turns, calls: this.calls };
  }
  /** Start over (a trip, a steer, a human). */
  reset() {
    this.turns = 0;
    this.calls = 0;
  }
  snapshot() {
    return { turns: this.turns, calls: this.calls };
  }
};

// ../packages/run-guards/src/progressDetector.ts
var LADDER_RESET_TURNS = 8;
var FINISHABLE_SIGNALS = /* @__PURE__ */ new Set(["no_progress", "reverifying", "read_only_streak", "unkept_ready"]);
var SIGNAL_RANK = {
  edit_revert: 0,
  repeated_failure: 1,
  circling_read: 2,
  reverifying: 3,
  unkept_ready: 4,
  read_only_streak: 5,
  no_progress: 6
};
function succeeded2(result) {
  if (result.isError) return false;
  const d = result.data;
  return !(d && typeof d === "object" && d.ok === false);
}
function visitTargetOf(args) {
  const path = pathArgOf(args);
  if (!args || typeof args !== "object") return path;
  const a = args;
  const question = [a.query, a.pattern, a.symbol, a.name].find((v) => typeof v === "string" && v.trim() !== "");
  if (path && question) return `${path} \u220B ${question.trim()}`;
  return path ?? question?.trim() ?? null;
}
var ProgressDetector = class {
  // a repeated full-suite sweep (`suiteRepeat.ts`)
  constructor(state = {}, ports = {}) {
    this.ports = ports;
    this.visits = new VisitTally(state.visits);
    this.failures = new FailureTally(state.failures);
    this.edits = new EditRevertTracker(state.edits);
    this.work = new VerifiedWork(state.work);
    this.progress = new NoProgressTracker(state.progress, {
      ...ports,
      isPlatformProgress: (tool, args) => (ports.expectsChange?.() !== true || this.workVerified) && ports.isPlatformProgress?.(tool, args) === true
    });
    this.claims = new UnkeptClaimTracker(state.claims);
    this.readOnlyStreak = new ReadOnlyStreak(state.readOnlyStreak);
    this.trips = state.trips ?? 0;
    this.tripsBySignal = { ...state.tripsBySignal ?? {} };
    this.unkeptTurns = state.unkeptTurns ?? 0;
    this.quietTurns = state.quietTurns ?? 0;
    this.steer = state.steer;
    this.readiness = new ReadinessAdvisory(state.advisory);
    this.batching = new BatchingNudge(state.batching);
    this.reverify = new ReverifyTracker(state);
    this.turnCalls = [];
    this.suites = new SuiteRepeat(state.suites);
  }
  ports;
  visits;
  failures;
  edits;
  progress;
  claims;
  readOnlyStreak;
  trips;
  tripsBySignal;
  unkeptTurns;
  quietTurns;
  steer;
  /** B1: the readiness advisory — one note at the FIRST unkept claim, never a trip. */
  readiness;
  /** B4: the batching nudge — one note after SERIAL_SINGLE_CALLS_AT single-readonly
   *  turns, never a trip and never touching UNKEPT_READY_AT or any other signal. */
  batching;
  turnSignal = null;
  /** `reverifying`: written paths and their read-backs (persisted, bounded). */
  reverify;
  /** Every call of the current turn, for the B4 batching nudge's read-only count. */
  turnCalls;
  /** Made a change and saw a check pass after it — turns an idle-shaped trip into `finish`. */
  work;
  suites;
  raise(signal) {
    if (!this.turnSignal || SIGNAL_RANK[signal.kind] < SIGNAL_RANK[this.turnSignal.kind]) this.turnSignal = signal;
  }
  /** The current turn's own text — what it said before its calls (a readiness claim?). */
  noteTurnText(text) {
    this.claims.noteText(text);
  }
  /** One call of the current turn ran. */
  observe(tool, args, result) {
    if (this.ports.isBookkeeping?.(tool)) {
      this.readOnlyStreak.observeNeutral();
      return;
    }
    this.turnCalls.push({ tool, args, result });
    const ok = succeeded2(result);
    const waitDigest = ok ? waitDigestOf(tool, result.data) : null;
    if (waitDigest === null) {
      const readOnly = this.ports.isReadOnly?.(tool, args) === true;
      this.claims.observe(readOnly);
      this.readOnlyStreak.observe(readOnly);
    } else this.readOnlyStreak.observeNeutral();
    const unscoped = (this.ports.isUnscopedMutation ?? ((t) => t === "run_command"))(tool, args);
    if (tool === "run_command") this.suites.ranCommand(shellCommandOf(args));
    const changed = changedPathsOf(args);
    const wrote = ok && (changed.length > 0 || unscoped && this.ports.isReadOnly?.(tool, args) !== true);
    const isDelete = (this.ports.isDelete ?? ((t) => t === "delete_file"))(tool);
    if (unscoped) {
      this.visits.markAllMayHaveChanged();
      this.edits.reset();
      if (wrote) this.reverify.wroteAnything();
    } else if (isDelete) {
      this.edits.record(tool, args, { ok, deleted: ok });
      this.forgetVisitsOf(pathArgOf(args));
    } else if (changed.length > 0) {
      const revert = this.edits.record(tool, args, { ok });
      if (revert) this.raise({ kind: "edit_revert", tool, target: revert.path });
      if (ok) {
        for (const path of changed) {
          this.forgetVisitsOf(path);
          this.reverify.wrote(path);
        }
      }
    } else if (ok && this.ports.isReadOnly?.(tool, args)) {
      const target2 = visitTargetOf(args);
      if (target2) {
        this.reverify.read(target2);
        const visit = this.visits.record(`${tool}:${target2}`, args);
        if (visit.count >= REVISIT_HARD_AT && !visit.mayHaveChanged) this.raise({ kind: "circling_read", tool, target: target2, count: visit.count });
      }
    }
    const delegated = ok ? delegatedChangedPathsOf(tool, result.data) : [];
    this.creditDelegatedWrites(delegated);
    const reported = ok && delegationReportedOf(tool, result.data);
    const { checkChanged, check: check2 } = this.progress.observe(tool, args, {
      ok,
      wrote,
      result: result.data,
      ...delegated.length > 0 ? { delegatedPaths: delegated } : {},
      ...reported ? { delegationReported: true } : {},
      ...waitDigest !== null ? { waitingOn: waitDigest } : {}
    });
    const bookkeeping = tool === "run_command" && isVcsBookkeeping(shellCommandOf(args));
    const workWrite = wrote && !isReadOnlyShellCall(tool, args) && !bookkeeping || ok && isDelete;
    if (workWrite && check2 === void 0) this.work.noteWrite();
    if (check2 === "passed" || check2 === "failed") this.work.noteCheck(check2 === "passed");
    if (ok || checkChanged) this.failures.clear(tool, args);
    else {
      const attempts = this.failures.record(tool, args);
      const reason = failureReason(result.data);
      if (attempts >= FAILURE_HARD_AT) this.raise({ kind: "repeated_failure", tool, count: attempts, ...reason ? { reason } : {} });
    }
  }
  /** Files a delegation's children changed are the run's own writes: visits, read-backs and verified work alike. */
  creditDelegatedWrites(paths2) {
    for (const path of paths2) {
      this.forgetVisitsOf(path);
      this.reverify.wrote(path);
    }
    if (paths2.length > 0) this.work.noteWrite();
  }
  /**
   * A child's report that reached the run OUTSIDE a call — the host injected it as a message
   * (`childReportText`), the default path. Read like a `wait_agents` result: its files are the
   * run's writes, and a finished report is progress (chat #157440).
   */
  observeChildReport(report3) {
    const { changedPaths, moved } = childReportProgressOf(report3);
    this.creditDelegatedWrites(changedPaths);
    this.progress.noteChildReport(changedPaths, moved);
  }
  forgetVisitsOf(path) {
    if (!path) return;
    this.visits.forget((key) => {
      const target2 = key.slice(key.indexOf(":") + 1);
      return target2 === path || target2.startsWith(`${path} \u220B `);
    });
  }
  /** Every call of the turn ran. The trip this turn caused, if any — or, earlier and
   *  cheaper (B1), the readiness advisory on the FIRST unkept claim (never a trip). */
  endTurn() {
    const turnCalls = this.turnCalls;
    this.turnCalls = [];
    const batchNote = this.batching.observe(turnCallsOf(turnCalls, this.ports.isReadOnly));
    this.steer = void 0;
    const idle = this.progress.endTurn();
    const rereads = this.reverify.endTurn();
    if (!this.turnSignal && rereads > 0 && !this.progress.lastTurnGround && idle > 0) {
      this.raise({ kind: "reverifying", count: rereads });
    }
    const unkeptBefore = this.claims.snapshot().unkept;
    const unkept = this.claims.endTurn();
    if (unkept > unkeptBefore) this.unkeptTurns += 1;
    if (unkept >= UNKEPT_READY_AT) this.raise({ kind: "unkept_ready", count: unkept });
    const streak = this.readOnlyStreak.endTurn();
    if (this.ports.expectsChange?.() === true && (streak.turns >= READ_ONLY_STREAK_TURNS || streak.calls >= READ_ONLY_STREAK_CALLS)) {
      this.raise({ kind: "read_only_streak", count: streak.calls });
    }
    if (!this.turnSignal && idle >= NO_PROGRESS_TURNS) this.raise({ kind: "no_progress", count: idle });
    const signal = this.turnSignal;
    this.turnSignal = null;
    if (!signal) {
      this.readiness.endTurn();
      const advisoryNote = this.readiness.observe(this.unkeptTurns);
      if (advisoryNote) return { kind: "advisory", note: advisoryNote };
      const suiteNote = this.suites.take();
      if (suiteNote) return { kind: "advisory", note: suiteNote };
      if (batchNote && this.progress.lastTurnIdle) return { kind: "advisory", note: batchNote };
      if (this.progress.lastTurnGround) this.quietTurns += 1;
      else if (idle > 0) this.quietTurns = 0;
      if (this.quietTurns >= LADDER_RESET_TURNS) {
        this.trips = 0;
        this.quietTurns = 0;
      }
      return null;
    }
    this.quietTurns = 0;
    this.trips += 1;
    this.tripsBySignal[signal.kind] = (this.tripsBySignal[signal.kind] ?? 0) + 1;
    this.progress.reset();
    this.claims.reset();
    this.readOnlyStreak.reset();
    this.visits.forget(() => true);
    this.failures.reset();
    if (this.work.isVerified && FINISHABLE_SIGNALS.has(signal.kind)) {
      if (this.trips === 1) {
        const note2 = progressVerifiedSteerNote(signal);
        this.steer = note2;
        return { kind: "steer", trip: this.trips, signal, note: note2 };
      }
      if (!this.work.finishOffered) {
        this.work.noteFinishOffered();
        const note2 = progressFinishNote(signal);
        this.steer = note2;
        return { kind: "finish", trip: this.trips, signal, note: note2, verified: true };
      }
    }
    if (this.trips <= 2) {
      const note2 = progressSteerNote(signal, this.trips);
      this.steer = note2;
      return { kind: this.trips === 1 ? "steer" : "escalate", trip: this.trips, signal, note: note2 };
    }
    const verified = this.work.isVerified && FINISHABLE_SIGNALS.has(signal.kind);
    const note = verified ? progressFinishNote(signal) : progressStalledFinishNote(signal);
    this.steer = note;
    return { kind: "finish", trip: this.trips, signal, note, verified };
  }
  /** A host that could not escalate shows the steer instead (or clears it once a finish brief carries it). */
  setSteer(note) {
    this.steer = note;
  }
  /** The note the current turn's request carries ("" when none). */
  steerNote() {
    return this.steer ?? "";
  }
  get tripCount() {
    return this.trips;
  }
  snapshot() {
    return {
      visits: this.visits.snapshot(),
      failures: this.failures.snapshot(),
      edits: this.edits.snapshot(),
      progress: this.progress.snapshot(),
      ...this.claims.snapshot().unkept ? { claims: this.claims.snapshot() } : {},
      ...this.readOnlyStreak.snapshot().turns ? { readOnlyStreak: this.readOnlyStreak.snapshot() } : {},
      ...this.trips ? { trips: this.trips } : {},
      ...Object.keys(this.tripsBySignal).length ? { tripsBySignal: { ...this.tripsBySignal } } : {},
      ...this.unkeptTurns ? { unkeptTurns: this.unkeptTurns } : {},
      ...this.quietTurns ? { quietTurns: this.quietTurns } : {},
      ...this.steer ? { steer: this.steer } : {},
      // `fired` persists on its own: a consumed one-off advisory must not re-fire on resume.
      ...(() => {
        const a = this.readiness.snapshot();
        return a.note || a.fired ? { advisory: a } : {};
      })(),
      ...(() => {
        const b = this.batching.snapshot();
        return b.streak || b.fired ? { batching: b } : {};
      })(),
      ...this.reverify.snapshot(),
      ...(() => {
        const w = this.work.snapshot();
        return w.wrote ? { work: w } : {};
      })(),
      ...this.suites.snapshotField()
    };
  }
  /** The run's change is made and a check passed after its last write. */
  get workVerified() {
    return this.work.isVerified;
  }
};
function progressVerifiedSteerNote(signal) {
  return `Progress check (first warning): your last change is made and a check passed after it, but ${signal.kind === "no_progress" ? `the last ${signal.count ?? NO_PROGRESS_TURNS} turns changed nothing` : "the last turns changed nothing"}. If the request is fully done, write the final report now \u2014 what you changed, how it was verified, anything left open \u2014 and make no more tool calls. Otherwise make the next change the request still needs.`;
}
function progressFinishNote(signal) {
  const what = signal.kind === "no_progress" ? `the last ${signal.count ?? NO_PROGRESS_TURNS} turns changed nothing` : signal.kind === "reverifying" ? "this turn only re-checked work you already verified" : "the last turns only looked around";
  return `Progress check: your change is made and a check passed after your last edit \u2014 ${what}. The work is done. Write the final report NOW: what you changed (files), how it was verified, what is NOT done, and the single concrete blocker for each open item. Make no more tool calls, and do not ask the user whether to continue.`;
}
function stalledDiagnosis(signal) {
  switch (signal.kind) {
    case "edit_revert":
    case "repeated_failure":
    case "circling_read":
      return progressAdvice(signal);
    case "reverifying":
      return "the last turns only re-checked files you already wrote instead of reporting.";
    case "unkept_ready":
      return `you said ${signal.count} times that you had what you needed, then only read.`;
    case "read_only_streak":
      return `you made ${signal.count} read-only calls in a row without changing anything.`;
    case "no_progress":
      return `the last ${signal.count ?? NO_PROGRESS_TURNS} turns touched no new file and changed nothing about the tests.`;
  }
}
function progressSteerNote(signal, trip, movedUp = true) {
  const head = `Progress check (${trip === 1 ? "first warning" : movedUp ? "second warning \u2014 the run has been moved to a stronger model" : "second warning"}): `;
  return `${head}${progressAdvice(signal)}`;
}
function progressAdvice(signal) {
  switch (signal.kind) {
    case "edit_revert":
      return `your last change to ${signal.target} put the file back the way it was earlier in this run. You are oscillating between two versions instead of converging. Decide which version is right from the requirement and the evidence you already have, make that change once, and move on.`;
    case "repeated_failure":
      return `\`${signal.tool}\` has failed ${signal.count} times with identical arguments${signal.reason ? ` ("${signal.reason}")` : ""}. Change the argument the error names, use a different tool, or finish and state what is blocking you.`;
    case "circling_read":
      return `you have read ${signal.target} ${signal.count} times and nothing changed it in between. Everything you read is still above you. Act on it \u2014 make the edit \u2014 or page forward to lines you have not seen.`;
    case "reverifying":
      return `this turn only re-checked ${signal.count === 1 ? "a file" : `${signal.count} files`} you already wrote and verified. Re-running the same type-check, build or read on ground you shipped does not make it more correct \u2014 it burns budget. The work is done: report the result and stop, or move on to the next task. Only re-verify when something actually changed the code.`;
    case "unkept_ready":
      return `you have said ${signal.count} times that you have what you need \u2014 or that you are about to write \u2014 and then only read. Act on it now: make the change, spawn or hand off the work, or ask about what genuinely blocks you. Reading more is not the next step.`;
    case "read_only_streak":
      return `you have made ${signal.count} read-only calls in a row without changing anything. Everything you read is still in your context. If the task is a change, make the first concrete edit NOW with what you already have \u2014 do not read another file first. If it is analysis only, write the answer now.`;
    case "no_progress":
      return `the last ${signal.count} turns touched no new file and changed nothing about the tests. Re-read the task, pick the next concrete step that changes code or runs a check, and do it now \u2014 or finish and explain what is blocking you.`;
  }
}
function progressStalledFinishNote(signal) {
  return `Progress check (final): ${stalledDiagnosis(signal)} This is the third warning, so the run ends now. Write the final report NOW and make no more tool calls: what you changed (files), how it was verified (or that it was not), what is NOT done, and the single concrete blocker for each open item. Do not claim unverified work is done, and do not ask the user whether to continue.`;
}

// ../packages/run-guards/src/progressTrace.ts
function advisorySourceOf(note) {
  return note === BATCHING_NUDGE_NOTE ? "batching" : "readiness";
}
function progressTraceStep(action, override = {}) {
  if (action.kind === "advisory") {
    const source = advisorySourceOf(action.note);
    return {
      label: "loop.progress_advisory",
      args: { advisory: source },
      result: `progress advisory (${source}): a one-off note on the next turn, not a trip`
    };
  }
  const outcome = override.outcome ?? action.kind;
  const finish = outcome !== "finish" ? "" : action.kind === "finish" && action.verified ? " (the change is made and verified \u2014 the run writes its final report, no more tool calls)" : " (the run is not converging \u2014 it ends on an honest report of what is done and what blocks the rest, no more tool calls)";
  return {
    label: "loop.progress_check",
    args: override.detail ?? { trip: action.trip, signal: action.signal.kind, action: action.kind },
    result: `progress check ${action.trip}: ${action.signal.kind} \u2192 ${outcome}${finish}`
  };
}

// ../packages/run-guards/src/inRunVerify.ts
var PUBLISH_TOOLS = /* @__PURE__ */ new Set(["git_commit", "git_push", "open_pull_request"]);
var IN_RUN_VERIFY_SCRIPT_NAMES = ["typecheck", "type-check", "test"];
var DURABLE_IN_RUN_VERIFY_NOTE = "Durable/Worker has no shell. Typecheck/test are skipped in-run; CI on the pull request is the source of truth. Never claim those checks passed.";
var SANDBOX_IN_RUN_VERIFY_NOTE = "After code changes, run these via the sandbox shell (`run_command`) before finish. Do not invent SSH.";
function firstDeclaredScript(scripts, names) {
  if (!scripts) return null;
  for (const name of names) {
    const body = scripts[name];
    if (typeof body === "string" && body.trim()) return name;
  }
  return null;
}
function packageVerifyCommands(scripts, runner = "npm") {
  const cmds = [];
  const typecheck = firstDeclaredScript(scripts, ["typecheck", "type-check"]);
  if (typecheck) cmds.push(`${runner} run ${typecheck}`);
  const test = firstDeclaredScript(scripts, ["test"]);
  if (test) cmds.push(`${runner} run ${test}`);
  return cmds;
}
function planInRunVerify(input) {
  if (input.surface === "durable") {
    return {
      kind: "skipped",
      surface: "durable",
      reason: "no_shell",
      commands: [],
      scriptNames: IN_RUN_VERIFY_SCRIPT_NAMES,
      note: DURABLE_IN_RUN_VERIFY_NOTE
    };
  }
  const commands = packageVerifyCommands(input.packageScripts, input.runner);
  return {
    kind: "run",
    surface: input.surface,
    reason: null,
    commands,
    scriptNames: IN_RUN_VERIFY_SCRIPT_NAMES,
    note: commands.length > 0 ? SANDBOX_IN_RUN_VERIFY_NOTE : "No typecheck/test scripts in package.json; skip package verify (CI on the PR still applies)."
  };
}
function wroteCode(writtenPaths) {
  if (!writtenPaths) return false;
  return "size" in writtenPaths ? writtenPaths.size > 0 : writtenPaths.length > 0;
}
function inRunVerifyOutcome(input) {
  const plan = planInRunVerify(input);
  if (plan.kind === "skipped") {
    return {
      surface: "durable",
      kind: "skipped",
      reason: "no_shell",
      commands: [],
      failedCommands: [],
      mayFinish: true,
      note: plan.note
    };
  }
  if (!wroteCode(input.writtenPaths)) {
    return {
      surface: plan.surface,
      kind: "skipped",
      reason: "nothing_written",
      commands: plan.commands,
      failedCommands: [],
      mayFinish: true,
      note: "No code written this run; in-run typecheck/test is not required."
    };
  }
  if (plan.commands.length === 0) {
    return {
      surface: plan.surface,
      kind: "skipped",
      reason: "no_scripts",
      commands: [],
      failedCommands: [],
      mayFinish: true,
      note: plan.note
    };
  }
  if (input.results == null) {
    return {
      surface: plan.surface,
      kind: "pending",
      reason: "not_yet_run",
      commands: plan.commands,
      failedCommands: [],
      mayFinish: false,
      note: `${SANDBOX_IN_RUN_VERIFY_NOTE} Planned: ${plan.commands.join(" && ")}.`
    };
  }
  const byCommand = new Map(input.results.map((r) => [r.command, r.exitCode]));
  const failedCommands = plan.commands.filter((c) => (byCommand.get(c) ?? 1) !== 0);
  if (failedCommands.length > 0) {
    return {
      surface: plan.surface,
      kind: "ran",
      reason: "verify_failed",
      commands: plan.commands,
      failedCommands,
      mayFinish: false,
      note: `In-run verify failed: ${failedCommands.join(", ")}. Fix before finish.`
    };
  }
  return {
    surface: plan.surface,
    kind: "ran",
    reason: "verify_passed",
    commands: plan.commands,
    failedCommands: [],
    mayFinish: true,
    note: `In-run verify passed: ${plan.commands.join(" && ")}.`
  };
}

// ../packages/run-guards/src/evidence/gitCommandPattern.ts
function gitCommandPattern(verbs) {
  return new RegExp(`\\bgit\\s+(?:-[Cc]\\s+\\S+\\s+|-\\S+\\s+|--\\S+(?:=\\S+)?\\s+)*(?:${verbs})\\b`, "i");
}

// ../packages/run-guards/src/evidence/declarationOnly.ts
var LINE_BREAKS = new RegExp(`\r
?|[${String.fromCharCode(8232, 8233)}]`, "g");

// ../packages/run-guards/src/placeholders.ts
var PLACEHOLDER_PATTERNS = [
  // --- Comments that say "this is not done" (the Brain's table). ---
  { label: "unfinished-work comment", scope: "comment", re: /\b(?:TODO|FIXME|XXX)\b/ },
  { label: "for-now comment", scope: "comment", re: /\bfor now\b/i },
  { label: "proper-implementation aside", scope: "comment", re: /\b(?:a|the) (?:proper|real|full) implementation (?:would|should|will)\b/i },
  { label: "not-wired comment", scope: "comment", re: /\bnot (?:yet )?wired\b/i },
  // The model's own reasoning left in the source — it was talking to itself, not documenting the code.
  { label: "model reasoning left in source", scope: "comment", re: /\blet me\b/i },
  { label: "model reasoning left in source", scope: "comment", re: /\bI'll\b/ },
  // --- Announced stubs (the cloud's table). ---
  { label: "placeholder stub comment", scope: "any", re: /\bplaceholder\s+(for|implementation|function|until|that|version)\b|\/\/\s*placeholder\b|\bis\s+(?:just\s+)?a\s+placeholder\b/i },
  { label: '"in a real \u2026" stub aside', scope: "any", re: /\bin\s+a\s+real\s+(system|implementation|scenario|app|application|world|setup|project|service|codebase)\b/i },
  { label: '"in production this would" stub', scope: "any", re: /\bin\s+production,?\s+(?:this|you|the|we|it)\b[^.\n]{0,40}\b(would|will|should|must)\b/i },
  { label: '"assuming \u2026 exists/defined" hand-wave', scope: "any", re: /\bassuming\b[^.\n]{0,70}\b(exist|exists|defined|imported|already|globally|elsewhere)\b/i },
  { label: "not-implemented stub", scope: "any", re: /\bnot\s+implemented\b|\bnotimplemented\b|\bunimplemented\b/i },
  { label: "simulated I/O stub", scope: "any", re: /\b(simulate|simulating|simulates|simulation)\b[^.\n]{0,30}\b(email|send|network|api|latency|delay|fetch|request|call|response)\b|\bfor\s+this\s+simulation\b/i },
  { label: '"replace with actual" token', scope: "any", re: /\b(to\s+be\s+replaced|replace\s+(?:this\s+)?with\s+(?:the\s+)?actual|substituted?\s+with\s+(?:the\s+)?actual|replace\s+with\s+real)\b/i },
  { label: "bracketed placeholder token", scope: "any", re: /\[(platform\s+name|your[\s_-][a-z ]+|todo|placeholder|insert[\s_-][a-z ]+)\]/i },
  { label: "mock value stub", scope: "any", re: /\b(mock|dummy|fake|stub(?:bed)?)\s+(email|data|response|value|implementation|return|account|user|result)\b|\breturn\s+(?:a\s+)?mock\b/i },
  // --- Structural tells: stubs that do NOT announce themselves in a comment. ---
  // A thrown not-implemented/TODO/stub error — unambiguously unfinished.
  { label: "not-implemented throw", scope: "any", re: /\bthrow\s+new\s+\w*Error\s*\([^)]*\b(not[\s_-]?implemented|unimplemented|not\s+yet|todo|stub)\b|\bNotImplementedError\b/i },
  // `return null/undefined/{}/[]/"" as SomeType` — an empty value cast purely to satisfy a return signature.
  { label: "type-cast empty return", scope: "any", re: /\breturn\s+(?:null|undefined|\{\s*\}|\[\s*\]|''|""|``|0|false)\s+as\b/i },
  // A leftover work marker in code the agent just wrote for a task it calls done.
  { label: "TODO/FIXME marker", scope: "any", re: /(?:\/\/|\/\*|\*)\s*(?:todo|fixme)\b/i },
  // An empty body on a function/arrow with a non-void return type: it can't return what it promises.
  // The `= {}` guard means typed object-literal assignments don't match; requiring the empty braces at
  // end-of-line means a `Record<string, {}>` return type doesn't.
  { label: "empty typed function body", scope: "any", re: /:\s*(?!void\b|Promise<\s*void\s*>|never\b|undefined\b|unknown\b|any\b)[A-Za-z_][\w.<>,\[\] |]*\s*(?:=>\s*)?\{\s*\}[ \t]*$/m },
  // Hard-coded reserved-example data / obvious secret placeholders standing in for a real value or lookup.
  { label: "placeholder example/secret literal", scope: "any", re: /@example\.(?:com|org|net)\b|['"`][^'"`]{0,40}(?:your[-_ ]?(?:api[-_ ]?key|token|secret)|xxxx+)[^'"`]{0,40}['"`]/i },
  // An unresolved git merge-conflict marker: seven `<` at line start followed by whitespace never occurs in finished source.
  { label: "unresolved merge-conflict marker", scope: "any", re: /^<{7}[ \t].*$[\s\S]*?^>{7}[ \t]/m }
];
var GLOBAL = PLACEHOLDER_PATTERNS.map((pattern) => ({
  pattern,
  re: new RegExp(pattern.re.source, pattern.re.flags.includes("g") ? pattern.re.flags : `${pattern.re.flags}g`)
}));

// ../packages/run-guards/src/shipPolicy.ts
var DEFAULT_SHIP_POLICY = Object.freeze({
  mode: "commit",
  merge: "never",
  review: "none",
  source: "default"
});
var REPO_PUBLISH_TOOLS = /* @__PURE__ */ new Set([...PUBLISH_TOOLS, "git_cleanup_merged"]);
var RAW_COMMIT = gitCommandPattern("commit");
var RAW_PUSH = gitCommandPattern("push");
var ghPr = (sub) => new RegExp(`\\bgh\\s+(?:-{1,2}[\\w-]+(?:[=\\s]+[^-\\s]\\S*)?\\s+)*pr\\s+(?:${sub})\\b`, "i");
var RAW_PR_CREATE = ghPr("create|new");
var RAW_PR_MERGE = ghPr("merge");
var REVIEW_CHECKLIST = "against what the ticket and the user asked for: bugs, leftover debug code, edits unrelated to the task, missing tests or localisation. If you find a problem, FIX it and review again.";
var NO_SELF_RECORD = 'Do NOT record builtin_reviews_record with verdict "complete" yourself: the author never records its own completion review';
var INDEPENDENT_REVIEW = `INDEPENDENT REVIEW \u2014 read your diff with \`git_diff\` ${REVIEW_CHECKLIST} Then ship: the ship gate hands the diff to a fresh reviewer on a different model before the push or pull request lands, and records its review. If it requests changes, fix them and ship again. ${NO_SELF_RECORD}.`;
var SELF_REVIEW_COMMIT_ONLY = `SELF-REVIEW \u2014 read your own diff with \`git_diff\` ${REVIEW_CHECKLIST} ${NO_SELF_RECORD}: an independent reviewer reviews it when the commit is pushed; this run only commits.`;
var SELF_REVIEW = `SELF-REVIEW \u2014 read your own diff with \`git_diff\` ${REVIEW_CHECKLIST} ${NO_SELF_RECORD}. No independent reviewer is set up for this run, so your review is the only one before it ships.`;
var CLOUD_SELF_REVIEW = `SELF-REVIEW \u2014 re-read every file you changed ${REVIEW_CHECKLIST} ${NO_SELF_RECORD} \u2014 the independent review the ship gate runs over your diff records it.`;

// ../packages/run-guards/src/runBlocker.ts
var BLOCKER_KINDS = {
  access_denied: { agentReportable: true },
  missing_dependency: { agentReportable: true },
  environment_unavailable: { agentReportable: true },
  requirements_conflict: { agentReportable: true },
  budget_exhausted: { agentReportable: false }
};
var RUN_BLOCKER_KINDS = Object.keys(BLOCKER_KINDS);
var AGENT_BLOCKER_KINDS = RUN_BLOCKER_KINDS.filter((kind) => BLOCKER_KINDS[kind].agentReportable);
var RUN_BLOCKER_DETAIL_MAX = 240;

// ../packages/spend-contract/src/cost.ts
var MEDIAN_TURN_TOKENS = Object.freeze({ prompt: 6e3, completion: 400 });

// ../packages/model-catalog/src/price.ts
var TOKENS_PER_MILLION = 1e6;
function perMillionToPerToken(usdPerMillion) {
  return usdPerMillion / TOKENS_PER_MILLION;
}
var ZERO_PRICE = Object.freeze({ input: 0, output: 0 });

// ../packages/model-catalog/src/modelId.ts
function nativeModelId(id) {
  return id.slice(id.lastIndexOf("/") + 1);
}

// ../packages/model-catalog/src/priceTiers.ts
var tier = (aboveInputTokens, inputPerMillion, outputPerMillion) => ({
  aboveInputTokens,
  input: perMillionToPerToken(inputPerMillion),
  output: perMillionToPerToken(outputPerMillion)
});
var PRICE_TIERS = Object.freeze({
  // Google AI Studio / Vertex list price: $1.25 / $10 per M up to 200K prompt tokens,
  // $2.50 / $15 above (ai.google.dev/gemini-api/docs/pricing). Verify against vendor pricing page.
  "gemini-2-5-pro": [tier(2e5, 2.5, 15)],
  // Anthropic long-context pricing for the 1M-window Sonnet 4 / 4.5: $3 / $15 per M up
  // to 200K input, $6 / $22.50 above (docs.claude.com pricing, "long context").
  // Verify against vendor pricing page.
  "claude-sonnet-4": [tier(2e5, 6, 22.5)],
  "claude-sonnet-4-5": [tier(2e5, 6, 22.5)],
  // Claude Haiku 5.5: $0.10 / $0.50 per M for prompts up to 100K, $0.50 / $2.50 beyond
  // (Anthropic model pricing table, 2026-10). Verify against vendor pricing page.
  "claude-haiku-5-5": [tier(1e5, 0.5, 2.5)]
});
function priceTierFamily(modelId) {
  let id = (modelId ?? "").trim().toLowerCase();
  id = nativeModelId(id);
  id = id.replace(/^(?:[a-z]{2,3}\.)?anthropic\./, "");
  id = id.replace(/:.*$/, "");
  id = id.replace(/\./g, "-");
  id = id.replace(/-\d{8}(?:-v\d+)?$/, "");
  return id;
}
function priceTiersFor(modelId) {
  return PRICE_TIERS[priceTierFamily(modelId)];
}
function priceTierBoundary(modelId) {
  const tiers = priceTiersFor(modelId);
  return tiers && tiers.length > 0 ? Math.min(...tiers.map((t) => t.aboveInputTokens)) : void 0;
}

// ../packages/model-catalog/src/planningPrice.ts
var PLANNING_REFERENCE_MODELS = Object.freeze({
  frontier: "anthropic/claude-opus-5.5",
  mid: "anthropic/claude-sonnet-5.5",
  budget: "anthropic/claude-haiku-5.5"
});

// ../packages/model-catalog/src/providers.ts
var LLM_PROVIDER_INFO = [
  { id: "anthropic", label: "Anthropic (Claude)", credential: "api_key", keyPlaceholder: "sk-ant-\u2026", subscription: "paste", signInDomains: ["claude.ai", "anthropic.com"] },
  { id: "openai", label: "OpenAI", credential: "api_key", keyPlaceholder: "sk-\u2026", subscription: "paste", signInDomains: ["openai.com"] },
  { id: "google", label: "Google (Gemini)", credential: "api_key", keyPlaceholder: "AIza\u2026", subscription: null },
  { id: "meta", label: "Meta AI (MUSE)", credential: "api_key", keyPlaceholder: "meta-\u2026", subscription: null },
  // A Kimi Code subscription issues no API key at all — its own config leaves `api_key`
  // empty beside an OAuth record — so it connects by device-code redirect, never paste.
  { id: "kimi", label: "Kimi", credential: "api_key", keyPlaceholder: "sk-\u2026", subscription: "device", signInDomains: ["kimi.ai", "kimi.com"] },
  { id: "moonshot", label: "Moonshot AI", credential: "api_key", keyPlaceholder: "sk-\u2026", subscription: null },
  { id: "qwen", label: "Qwen", credential: "api_key", keyPlaceholder: "sk-\u2026", subscription: null },
  { id: "minimax", label: "MiniMax", credential: "api_key", keyPlaceholder: "sk-\u2026", subscription: null },
  { id: "xai", label: "xAI (Grok)", credential: "api_key", keyPlaceholder: "xai-\u2026", subscription: "paste", signInDomains: ["x.ai"] },
  { id: "ollama", label: "Ollama Cloud", credential: "api_key", keyPlaceholder: "sk-\u2026", subscription: null },
  {
    id: "ollama-local",
    label: "Ollama",
    credential: "local_runtime",
    keyPlaceholder: "",
    subscription: null,
    localRuntime: { defaultBaseUrl: "http://127.0.0.1:11434", exampleModel: "llama3.1:8b" }
  },
  // FreeToken's engine default; it serves whatever model the tenant loaded, so no example.
  {
    id: "freetoken",
    label: "FreeToken",
    credential: "local_runtime",
    keyPlaceholder: "",
    subscription: null,
    localRuntime: { defaultBaseUrl: "http://127.0.0.1:1919" }
  }
];
var LLM_PROVIDERS = LLM_PROVIDER_INFO.map((p) => p.id);
var INFO_BY_ID = new Map(LLM_PROVIDER_INFO.map((p) => [p.id, p]));

// ../packages/spend-contract/src/planLimitRefusal.ts
var PLAN_LIMIT_CODES = [
  /** A paid model is blocked at zero credits; Auto still works. */
  "ai_credits_exhausted",
  /** A shell run is blocked: the container-minute allowance is used AND credits are at zero. */
  "container_minutes_exhausted",
  /** A capped writer is blocked at the data cap. */
  "storage_cap_reached",
  /** A Free-plan BYO call with no credits for the per-call service fee. */
  "byo_fee_unfunded",
  /** An API key whose `api_usd` balance cannot cover the hold. */
  "api_balance_exhausted",
  /** An API key past its per-key monthly budget. */
  "api_key_budget_exceeded",
  /** A feature or resource count the plan does not include (replaces ad-hoc "Upgrade to Pro…" strings). */
  "plan_feature_unavailable",
  /** Auto's rolling request window is used up (`resetsAt` says when it reopens). */
  "auto_window_exhausted",
  /** The plan's daily token burst guard (or an AgentHost's own daily cap) is spent; it resets at `resetsAt`. */
  "daily_token_limit_reached",
  /** A seat's owner-set monthly spend cap is reached; it resets at `resetsAt`. */
  "seat_spend_cap_reached",
  /** The workspace's monthly error-event allowance is used; new error ingest stops until `resetsAt`. */
  "error_events_cap_reached",
  /** A live canvas already has the plan's number of realtime editors; this editor reopens as view-only. */
  "realtime_editor_limit_reached",
  /** The workspace's monthly outbound-fetch allowance (the Brain's `/fetch-url`) is used; it resets at `resetsAt`. */
  "outbound_fetches_cap_reached",
  /** The workspace's monthly feedback-submission allowance is used; new submissions stop until `resetsAt`. */
  "feedback_submissions_cap_reached"
];
var CODE_ALTERNATION = PLAN_LIMIT_CODES.join("|");
var LEADING_CODE = new RegExp(`^\\s*(${CODE_ALTERNATION})\\s*:`);
var JSON_CODE = new RegExp(`"code"\\s*:\\s*"(${CODE_ALTERNATION})"`);

// src/localWorkspaceTools.ts
var LOCAL_WORKSPACE_TOOLS = /* @__PURE__ */ new Set([
  ...WORKSPACE_INSPECTION_TOOLS,
  // The semantic index (Builderforce Desktop). Pinned for the same reason and more so:
  // its whole purpose is the question phrased in words — "how do refunds reach the
  // ledger?" — which is exactly the turn whose text shares no stem with the tool name.
  // Inert where the host does not advertise them (desktop app not running, web Brain).
  "semantic_search",
  "repo_map",
  // The free-token readers (cost levers, WS-L): a long doc read compressed, and a question
  // answered by a LOCAL model over the files it names. "summarize the design notes" shares
  // no stem with either name, and they exist to be reached for BEFORE a paid read.
  // Inert where the host did not advertise them (no compressor / no local model).
  "read_compressed",
  "local_research",
  ...WORKSPACE_CODE_WRITE_TOOLS,
  "run_command",
  // A background command's companions (PRD 35 E6): a turn that started `npm test` in the
  // background and now asks "did it pass?" shares no stem with `command_status`.
  "command_status",
  "command_stop",
  // The git tools, read and publish alike. They belong here for exactly the reason the
  // file tools do: "commit the change and push to main" is not one domain among many a
  // query can be relevant to, it is the surface doing its job. The turn that produced
  // this set is the proof — `run_command` shared no stem with that request, missed the
  // relevance cut, and the agent spent the run unable to find the tool its own persona
  // had just told it to use. `git_status` before a commit, and `open_pull_request`
  // after one, are dropped by the same mechanism on a turn phrased "ship this".
  "git_status",
  "git_diff",
  "git_history",
  "git_sync_latest",
  "git_undo",
  "git_redo",
  "git_commit",
  "git_push",
  "open_pull_request",
  // Cleanup after a merge is the LAST step of shipping and the one most easily trimmed:
  // by the time the agent reaches it, the turn's text is about the change, not about
  // branches, so "cleanup" shares no stem with anything the user said. Unpinned, the
  // agent falls back to hand-rolled `run_command` git — which is exactly how
  // `git push origin --delete <branch>` → `remote ref does not exist` happened.
  "git_cleanup_merged",
  // Delegation to a sub-agent. It belongs here for the same reason and fails the same
  // way: a turn phrased "where does the auth middleware live?" shares no stem with
  // "delegate", so relevance drops the one tool that would answer it cheaply, and the
  // agent burns the turns delegation exists to save. Nothing is pinned that the host
  // did not advertise — the web Brain offers no `spawn_agent`, so this is inert there.
  "spawn_agent",
  // Its side-by-side twin — what a planner's `hand_off` fans out to; editor-only.
  "spawn_agents",
  // The owner's verbs for children running in the background (editor-only): a turn about
  // "check on Ada" or "tell a2 to stop" shares no stem with the tool names either.
  "wait_agents",
  "message_agent",
  "stop_agent"
]);
var CODE_CHANGE_TOOLS = /* @__PURE__ */ new Set([
  ...WORKSPACE_CODE_WRITE_TOOLS,
  "canvas_write_build_file",
  "canvas_edit_build_file",
  "canvas_restore_build_file"
]);
function isCodeChangeTool(name) {
  return CODE_CHANGE_TOOLS.has(name);
}

// src/runFindings/detectors/oversizedArgs.ts
function blocksOf(v, out = /* @__PURE__ */ new Set()) {
  if (typeof v === "string") {
    for (const p of v.split(/\n\s*\n/)) {
      const block = p.trim();
      if (utf8ByteLength(block) >= RUN_FINDING_POLICY.sharedArgBytes) out.add(block);
    }
  } else if (Array.isArray(v)) {
    for (const x of v) blocksOf(x, out);
  } else if (v && typeof v === "object") {
    for (const x of Object.values(v)) blocksOf(x, out);
  }
  return out;
}
function sharingCalls(calls) {
  const holders = /* @__PURE__ */ new Map();
  for (const c of calls) for (const b of blocksOf(c.args)) holders.set(b, [...holders.get(b) ?? [], c]);
  const out = /* @__PURE__ */ new Set();
  for (const list2 of holders.values()) if (list2.length >= 2) for (const c of list2) out.add(c);
  return out;
}
function oversizedArgs(view) {
  const byTool = /* @__PURE__ */ new Map();
  for (const c of view.calls) {
    if (isCodeChangeTool(c.name)) continue;
    byTool.set(c.name, [...byTool.get(c.name) ?? [], c]);
  }
  const out = [];
  for (const [tool, calls] of byTool) {
    const shared = sharingCalls(calls);
    const flagged = calls.filter((c) => c.argBytes >= RUN_FINDING_POLICY.oversizedArgBytes || shared.has(c));
    if (flagged.length === 0) continue;
    const evidence = flagged.map((c) => ({
      ...callEvidence(c),
      note: shared.has(c) ? "argBytesShared" : "argBytes",
      params: { bytes: c.argBytes }
    }));
    out.push(finding("oversized_args", "warn", { tool, bytes: Math.max(...flagged.map((c) => c.argBytes)), calls: flagged.length }, evidence));
  }
  for (const t of view.turns) {
    if (!t.handOffVia || t.argBytes < RUN_FINDING_POLICY.oversizedArgBytes || byTool.has(t.handOffVia)) continue;
    out.push(finding(
      "oversized_args",
      "warn",
      { tool: t.handOffVia, bytes: t.argBytes, calls: 1 },
      [{ ...turnEvidence(t, t.handOffVia), note: "argBytes", params: { bytes: t.argBytes } }]
    ));
  }
  return out;
}

// src/runFindings/detectors/promptBloat.ts
function promptBloat(view) {
  const promptTokens = view.turns.reduce((sum, t) => sum + t.promptTokens, 0);
  const completion = view.turns.reduce((sum, t) => sum + t.completionTokens, 0);
  if (promptTokens < RUN_FINDING_POLICY.promptBloatMinTokens) return [];
  const ratio = completion > 0 ? promptTokens / completion : Number.POSITIVE_INFINITY;
  if (ratio < RUN_FINDING_POLICY.promptBloatRatio) return [];
  const writes = writeCalls(view).length;
  const peak = view.turns.reduce((max, t) => t.promptTokens > max.promptTokens ? t : max, view.turns[0]);
  return [finding("prompt_bloat", "warn", {
    ratio: Number.isFinite(ratio) ? Math.round(ratio) : 0,
    promptTokens,
    perWrite: writes > 0 ? Math.round(promptTokens / writes) : 0
  }, [turnEvidence(peak)])];
}

// src/runFindings/detectors/repeatedNarration.ts
var import_working6 = require("@seanhogg/builderforce-memory/working");
function asNarration(t) {
  return { role: "assistant", content: t.text, tool_calls: t.calls.map(() => ({})) };
}
var isCandidate = (t) => t.calls.length > 0 && t.text.trim().length > 0;
function repeatedNarration(view) {
  const msgs = view.turns.map(asNarration);
  const folded = (0, import_working6.foldRepeatedNarration)(msgs, RUN_FINDING_POLICY.narrationOverlap);
  const repeats = /* @__PURE__ */ new Set();
  let lastKept = null;
  for (let i = 0; i < view.turns.length; i++) {
    const t = view.turns[i];
    if (!isCandidate(t)) continue;
    if (folded[i] === msgs[i]) {
      lastKept = t;
      continue;
    }
    if (lastKept) repeats.add(lastKept);
    repeats.add(t);
  }
  if (repeats.size === 0) return [];
  const turns = [...repeats].sort((a, b) => a.index - b.index);
  return [finding(
    "repeated_narration",
    "info",
    { turns: turns.length },
    turns.map((t) => turnEvidence(t, "agent.message", t.text))
  )];
}

// src/runFindings/detectors/reviewCapHit.ts
var CAP_MARKER = "review round 3";
var SHIP_TOOLS = /* @__PURE__ */ new Set(["git_push", "open_pull_request", "builtin_reviews_record"]);
function capError(c) {
  if (!SHIP_TOOLS.has(c.name) || !c.error) return null;
  return c.error.includes(CAP_MARKER) ? c.error : null;
}
function reviewCapHit(view) {
  const capped = view.calls.map((c) => ({ call: c, error: capError(c) })).filter((r) => r.error !== null);
  if (capped.length === 0) return [];
  return [finding(
    "review_cap_hit",
    "info",
    { count: capped.length },
    capped.map(({ call, error }) => callEvidence(call, void 0, error))
  )];
}

// src/runFindings/detectors/sameModelRoles.ts
function soleModel(view, role) {
  const models = view.routing.roles.find((r) => r.role === role)?.models ?? [];
  return models.length === 1 ? models[0].model : null;
}
function sameModelRoles(view) {
  const r = view.routing;
  if (r.handOffs + r.handOffsForced + r.coderReasks === 0) return [];
  const plan = soleModel(view, "plan");
  if (!plan || plan !== soleModel(view, "code")) return [];
  const firstPlan = view.turns.find((t) => t.role === "plan");
  const firstCode = view.turns.find((t) => t.role === "code");
  return [finding("same_model_roles", "info", { model: plan }, [
    ...firstPlan ? [turnEvidence(firstPlan)] : [],
    ...firstCode ? [turnEvidence(firstCode)] : []
  ])];
}

// src/runFindings/detectors/serialSingleWrites.ts
function serialSingleWrites(view) {
  const single = view.turns.filter((t) => t.calls.filter((c) => c.write).length === 1);
  if (single.length < RUN_FINDING_POLICY.serialSingleWriteTurns) return [];
  const promptTokens = single.reduce((sum, t) => sum + t.promptTokens, 0);
  return [finding(
    "serial_single_writes",
    "warn",
    { turns: single.length, promptTokens },
    single.map((t) => {
      const write = t.calls.find((c) => c.write);
      return { ...turnEvidence(t, write.name), ...write.paths[0] ? { path: write.paths[0] } : {} };
    })
  )];
}

// src/runFindings/detectors/slowTurns.ts
function slowTurns(view) {
  const slow = view.turns.filter((t) => t.durationMs >= RUN_FINDING_POLICY.slowTurnMs);
  if (slow.length === 0) return [];
  const slowestMs = Math.max(...slow.map((t) => t.durationMs));
  return [finding("slow_turns", "warn", { turns: slow.length, slowestMs }, slow.map((t) => ({ ...turnEvidence(t), note: "slowTurn", params: { ms: t.durationMs, completionTokens: t.completionTokens, argBytes: t.argBytes } })))];
}

// src/stoppedTurn.ts
var STOPPED_TURN_STEP = "agent.stopped";

// src/runFindings/detectors/stoppedUnverified.ts
function stoppedUnverified(view) {
  if (!view.stopped) return [];
  const files2 = unverifiedFiles(view);
  if (files2.length === 0) return [];
  return [finding("stopped_unverified", "error", { files: files2.length }, [
    { step: view.stopped.step, label: STOPPED_TURN_STEP },
    ...files2.map((f) => callEvidence(f.lastWrite, f.path))
  ])];
}

// src/runFindings/detectors/unkeptReadiness.ts
function readTurnsAfter(turns, from) {
  let n = 0;
  for (const t of turns) {
    if (t.index <= from) continue;
    if (t.kind !== "read") break;
    n += 1;
  }
  return n;
}
function unkeptReadiness(view) {
  const claims = view.turns.filter((t) => t.kind === "read" && claimsReady(t.text));
  const first = claims[0];
  if (!first) return [];
  const after = readTurnsAfter(view.turns, first.index);
  if (after < RUN_FINDING_POLICY.unkeptReadTurns) return [];
  return [finding(
    "unkept_readiness",
    "warn",
    { claims: claims.length, readTurnsAfter: after },
    claims.map((t) => turnEvidence(t, "agent.message", t.text))
  )];
}

// src/runFindings/detectors/unverifiedWrites.ts
function unverifiedWrites(view) {
  const files2 = unverifiedFiles(view);
  if (files2.length === 0) return [];
  const writes = writeCalls(view).filter((c) => c.paths.some((p) => files2.some((f) => f.path === p))).length;
  return [finding(
    "unverified_writes",
    "error",
    { files: files2.length, writes },
    files2.map((f) => callEvidence(f.lastWrite, f.path))
  )];
}

// src/runFindings/registry.ts
var RUN_FINDING_REGISTRY = [
  { kind: "analysis_overrun", detect: analysisOverrun },
  { kind: "unkept_readiness", detect: unkeptReadiness },
  { kind: "serial_single_writes", detect: serialSingleWrites },
  { kind: "prompt_bloat", detect: promptBloat },
  { kind: "unverified_writes", detect: unverifiedWrites },
  { kind: "bracket_break", detect: bracketBreak },
  { kind: "edit_churn", detect: editChurn },
  { kind: "filed_then_inline", detect: filedThenInline },
  { kind: "same_model_roles", detect: sameModelRoles },
  { kind: "oversized_args", detect: oversizedArgs },
  { kind: "slow_turns", detect: slowTurns },
  { kind: "repeated_narration", detect: repeatedNarration },
  { kind: "stopped_unverified", detect: stoppedUnverified },
  { kind: "review_cap_hit", detect: reviewCapHit }
];

// ../packages/json-schema/src/index.ts
var jsonRecord = (value) => isPlainObject(value) ? value : {};
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// src/modelScorecard.ts
function modelOf(ev) {
  const m = ev.args?.model;
  return typeof m === "string" && m && m !== "default" ? m : null;
}
function modelTurnLog(events) {
  const turns = [];
  for (const ev of events) {
    if (ev.label !== "llm.complete") continue;
    const model = modelOf(ev);
    if (!model) continue;
    const args = ev.args;
    const requested = typeof args?.requestedModel === "string" && args.requestedModel && args.requestedModel !== "default" && args.requestedModel !== model ? args.requestedModel : void 0;
    if (ev.category === "error") {
      turns.push({
        index: turns.length + 1,
        model,
        ...requested ? { requestedModel: requested } : {},
        toolCalls: 0,
        textOnly: false,
        failed: true,
        ...typeof ev.durationMs === "number" ? { durationMs: ev.durationMs } : {}
      });
      continue;
    }
    if (ev.category !== "llm") continue;
    const calls = typeof args?.toolCalls === "number" ? args.toolCalls : 0;
    const turn = {
      index: turns.length + 1,
      model,
      ...requested ? { requestedModel: requested } : {},
      toolCalls: calls,
      textOnly: calls === 0 && (ev.textChars ?? 0) > 0,
      // What the turn SPENT its time producing. Absent on traces that predate the
      // accounting, so an old chat's log renders exactly as it used to.
      ...typeof args?.argBytes === "number" && args.argBytes > 0 ? { argBytes: args.argBytes } : {},
      ...typeof ev.usage?.completion === "number" && ev.usage.completion > 0 ? { completionTokens: ev.usage.completion } : {},
      ...typeof ev.durationMs === "number" ? { durationMs: ev.durationMs } : {},
      ...args?.unliftedCallMarkup === true ? { unliftedCallMarkup: true } : {},
      ...typeof args?.role === "string" ? { role: args.role } : {},
      ...typeof args?.failovers === "string" && args.failovers ? { failovers: args.failovers } : {}
    };
    if (typeof args?.upstreamFunctionCalls === "number") {
      turn.upstreamFunctionCalls = args.upstreamFunctionCalls;
      if (typeof args.upstreamRecovered === "number") turn.upstreamRecovered = args.upstreamRecovered;
    }
    turns.push(turn);
  }
  return turns;
}

// src/runStore/gatewayRoutingTrace.ts
var FAILOVER_SEPARATOR = ", ";

// ../packages/agent-run/src/conformanceTask.ts
var CONFORMANCE_TRACE = [
  "run.started",
  "model.preflight",
  "turn.started",
  "context.tools",
  "model.completed:fake-model",
  "tool.dispatched:list_files:ok",
  "turn.finished",
  "turn.started",
  "model.completed:fake-model",
  "run.finished:finished"
];
var CONFORMANCE_ENTRY_TRACE = [
  CONFORMANCE_TRACE[0],
  "run.routed",
  ...CONFORMANCE_TRACE.slice(1)
];

// ../packages/agent-run/src/runContext.ts
async function emit(events, event, meta) {
  try {
    await events.emit(event, meta);
  } catch {
  }
}

// ../packages/agent-loop/src/runNarration.ts
var NARRATION_OPENER = new RegExp(
  "^(?:(?:now|next|first|then|so|okay|ok|alright|actually|great|good|perfect|but|and|also|finally)[,!.]?\\s+)*(?:let me|let's|i(?:'ll| will| need to| should| want to| am going to|'m going to| think| see| can see| notice| ran)\\b|looking (?:at|back|for)\\b|checking\\b|now the\\b|that was expected\\b)",
  "i"
);

// ../packages/agent-loop/src/taskClosedState.ts
var ARCHIVED_TASK_STATUS = "archived";
var TASK_CLOSED_STATUSES = ["done", "cancelled", "canceled", "completed", ARCHIVED_TASK_STATUS];
var CLOSED = new Set(TASK_CLOSED_STATUSES);
var TASK_CANCELLED_STATUSES = ["cancelled", "canceled"];
var CANCELLED = new Set(TASK_CANCELLED_STATUSES);

// ../packages/agent-loop/src/ticketClosedStates.ts
var TASK_TABLE = { closed: TASK_CLOSED_STATUSES, cancelled: TASK_CANCELLED_STATUSES };
var CEREMONY_SESSION_CLOSED_STATUSES = ["completed", "cancelled", "closed", "archived"];
var CEREMONY_SESSION = { closed: CEREMONY_SESSION_CLOSED_STATUSES, cancelled: [] };
var PORTFOLIO_STATUSES = ["active", "archived", "cancelled"];
var INITIATIVE_STATUSES = ["proposed", "active", "completed", "archived", "cancelled"];
var OBJECTIVE_STATUSES = ["active", "achieved", "missed", "archived", "cancelled"];
var ROADMAP_STATUSES = ["planned", "in_progress", "shipped", "cancelled"];
var ROADMAP_LEGACY_DELIVERED_STATUSES = ["done", "complete", "completed", "released"];
function pick(_vocabulary, ...words) {
  return words;
}
var TICKET_STATUS_ALIASES = {
  roadmap: Object.fromEntries(ROADMAP_LEGACY_DELIVERED_STATUSES.map((word) => [word, "shipped"]))
};
var TICKET_CLOSED_STATES = {
  // agent-loop `taskClosedState.ts` TASK_CLOSED_STATUSES / TASK_CANCELLED_STATUSES.
  task: TASK_TABLE,
  gap: TASK_TABLE,
  epic: TASK_TABLE,
  portfolio: { closed: pick(PORTFOLIO_STATUSES, "archived"), cancelled: [] },
  initiative: { closed: pick(INITIATIVE_STATUSES, "completed", "archived"), cancelled: [] },
  // A MISSED objective is over without delivering, so it is skipped like a cancelled lane
  // rather than counted done (its own ring still reads 100: it is closed).
  objective: { closed: pick(OBJECTIVE_STATUSES, "achieved", "missed", "archived"), cancelled: pick(OBJECTIVE_STATUSES, "missed") },
  // Legacy delivered spellings are still read as closed: older rows carry them.
  roadmap: { closed: [...pick(ROADMAP_STATUSES, "shipped"), ...ROADMAP_LEGACY_DELIVERED_STATUSES], cancelled: [] },
  // api schema/kernel.ts `specStatusEnum`: draft | ready | in_progress | complete (a pg
  // enum, so the api test asserts this word is one of its values).
  spec: { closed: ["complete"], cancelled: [] },
  retro: CEREMONY_SESSION,
  poker: CEREMONY_SESSION
};
var CLOSED_BY_KIND = new Map(
  Object.entries(TICKET_CLOSED_STATES).map(([kind, v]) => [kind, { closed: new Set(v.closed), cancelled: new Set(v.cancelled) }])
);

// ../packages/agent-loop/src/reasoning.ts
var REASONING_TAG = "think(?:ing)?|thought|antthinking|scratchpad|reasoning";
var QUICK_TAG_RE = new RegExp(`<\\s*/?\\s*(?:${REASONING_TAG}|final)\\b`, "i");
var REASONING_TAG_RE = new RegExp(`<\\s*(/?)\\s*(?:${REASONING_TAG})\\b[^<>]*>`, "gi");

// ../packages/agent-loop/src/chartSpec.ts
var FENCE = "```";
var CHART_FENCE_GUIDE = `Rich answers: besides prose, a reply may carry a fenced block that the chat draws inline. ${FENCE}mermaid holds Mermaid source (flowchart, sequence, ER, gantt, ...). ${FENCE}chart holds JSON for a 2D chart: {"type":"bar|line|area|pie|scatter","title":"Sales","x":"Quarter","y":"USD","categories":["Q1","Q2"],"series":[{"name":"2026","data":[3,5]}]}; line, area and scatter data may also be [x,y] pairs. ${FENCE}chart3d holds JSON for a 3D chart the reader can drag to rotate: {"type":"bar3d|scatter3d|surface","title":"Load","x":"Hour","y":"Day","z":"Requests","data":[[1,2],[3,4]]}; bar3d and surface take a grid of rows, scatter3d takes [[x,y,z],...] points. Rules: strict JSON only (no comments, no trailing commas), finite numbers, at most 5000 numbers, one block per idea, and one sentence saying what it shows. Chart only data you actually have; never invent figures.`;

// ../packages/agent-stall/src/stallDetectors.ts
var ANNOUNCE_SUBJECT = "\\b(?:i(?: will|'ll| am going to|'m going to| am about to| plan to|'d need to| would need to| will need to| need to)|let(?:'?s| me| us)|going to|about to|next,? i'?l?l?|now)";
var ANNOUNCE_FILLER = "(?:\\s+(?:now|then|first|next|quickly|briefly|just|also|actually|go ahead and|try to|attempt to))*";
var ANNOUNCE_VERB = "(?:call|use|invoke|run|execute|trigger|query|fetch|retrieve|request|look|search|scan|find|locate|examine|inspect|review|read|list|check|verify|confirm|get|grab|pull|load|open|gather|dig|explore|investigate|analy[sz]e|start|begin|take|do|act|see|walk|trace|map)";
var ANNOUNCE_GERUND = "(?:searching|fetching|retrieving|querying|loading|checking|looking|scanning|reading|listing|gathering|pulling|examining|inspecting|reviewing|analy[sz]ing)";
var TOOL_IDENT = [
  "builtin_[a-z0-9]+(?:_[a-z0-9]+)+",
  // The creation canvas's board tools (PRD 51): its system prompt names them, so the shared selector pins them like any named catalog tool.
  "canvas_[a-z0-9]+(?:_[a-z0-9]+)+",
  "mcp__[a-z0-9_]+",
  "mcp_[a-f0-9]{8}_[a-z0-9_]+",
  "(?:platform|workspace|memory|catalog|(?:ext|connector)-[a-z0-9-]+)__[a-z0-9]+(?:[_-][a-z0-9]+)*"
].join("|");
var TOOL_REFERENCE = `(?<![A-Za-z0-9_-])(?:${TOOL_IDENT})(?![A-Za-z0-9_-])`;
var PSEUDO_CALL = [
  // "call platform__tasks_get", "invoke the function mcp__srv__x"
  `(?:call|run|invoke|execute)\\s+(?:the\\s+)?(?:tool\\s+|function\\s+)?${TOOL_REFERENCE}`,
  // "builtin_x({…})" / "builtin_x(" — the call written as code
  `${TOOL_REFERENCE}\\s*[({]`,
  // "builtin_x with chatId is 85" — the call written as an argument clause
  `${TOOL_REFERENCE}\\s+(?:with|args|arguments)\\b`
];
var ANNOUNCED_ACTION = new RegExp(
  [
    "calling (the|this|that|a|it|them|these) [\\w\\s-]*?(tool|function|api|now)",
    `${ANNOUNCE_SUBJECT}${ANNOUNCE_FILLER}\\s+${ANNOUNCE_VERB}\\b`,
    "(one|just a) (moment|second|sec)\\b",
    `${ANNOUNCE_GERUND} (it|that|this|these|those|the [\\w-]+|now|for)\\b`,
    // A sentence that OPENS on a gerund and signs off with "now": "Pulling linked tickets
    // and the roster code now." The object-led form above wants the/this/now straight
    // after the verb, so a bare noun phrase slipped through. Measured on VS Code chat #105
    // (`xai-oauth/grok-4.6`): turns 1-2 were caught and re-prompted, turn 3 said exactly
    // this, scored as a complete answer, and the run ended with a recovery still unspent.
    `(?:^|[.!?\\n]\\s*)${ANNOUNCE_GERUND}\\b[^.!?\\n]{0,80}\\bnow\\b`,
    "stand ?by\\b",
    ...PSEUDO_CALL
  ].join("|"),
  "i"
);
var FILE_EXTENSION = "(?:ts|tsx|js|jsx|mjs|cjs|json|md|ya?ml|sql|toml|lock|txt|env|html|css|py|go|rs|sh|png|svg|csv|xml)\\b";
var DOTTED_TOOL_IDENT = `\\b[a-z][a-z0-9_]{2,}\\.(?!${FILE_EXTENSION})[a-z][a-z0-9_]{2,}\\b`;
var UNCALLED_TOOL_CLAIM = new RegExp(
  [
    // "The tools required are X, Y and Z." / "The required tools are …"
    "\\b(?:required tools?\\b|tools? required\\b|tools? (?:i |we )?(?:need|require)\\b)",
    // "…tools have not returned results" / "…the tool has not returned anything yet"
    "\\btools?\\b[^.!?]{0,80}?\\b(?:have|has|had|were|was)(?:n'?t| not)\\s+(?:yet\\s+)?(?:return|returned|provided|available|run|called)",
    // "no tool results", "no results from the tools", "no tool outputs for project 11"
    "\\bno\\s+(?:new\\s+)?tools?\\s+(?:results?|outputs?|data|returns?)\\b",
    // "No other tools provide the needed data." — the same claim aimed at the CATALOG
    // rather than at the results: an inventory of what it would need, from a turn that
    // called none of it. Observed as the closing sentence of the measured replies.
    "\\bno\\s+other\\s+tools?\\b[^.!?]{0,40}?\\b(?:provide|provides|give|gives|return|returns|have|has|offer|offers)\\b",
    "\\bno\\s+results?\\s+(?:from|for)\\s+(?:the\\s+)?tools?\\b",
    // "tool outputs never provided" / "the tool results were never returned"
    "\\btools?\\s+(?:results?|outputs?)\\b[^.!?]{0,40}?\\b(?:never|not)\\s+(?:been\\s+)?(?:provided|returned|available)",
    // "requires the tool outputs" / "awaiting the tool results"
    "\\b(?:requires?|awaiting|waiting on|pending)\\s+(?:those\\s+|the\\s+)?tools?\\s+(?:results?|outputs?)",
    // The same claim with the TOOL NAMED instead of the word "tool" — "no results from
    // manager.digest", "missing builtin_manager_policy results". The name IS the
    // discriminator here: prose does not carry tool identifiers by accident.
    `\\bno\\s+(?:new\\s+)?(?:results?|data|outputs?|returns?)\\s+(?:from|for|on)\\s+(?:the\\s+)?(?:${TOOL_REFERENCE}|${DOTTED_TOOL_IDENT})`,
    `\\b(?:missing|awaiting|pending|without)\\s+(?:the\\s+|those\\s+)?(?:results?\\s+(?:from|of|for)\\s+)?(?:${TOOL_REFERENCE}|${DOTTED_TOOL_IDENT})`
  ].join("|"),
  "i"
);

// ../packages/agent-stall/src/classifyRequest.ts
function hasExplicitQuestionIntent({ intent, signals }) {
  return intent === "question" && (signals.questionLead || signals.questionMark || signals.researchLead);
}
var CHANGE_VERBS = "add|change|fix|update|reduce|increase|remove|delete|rename|refactor|implement|create|build|make|move|set|wire|migrate|replace|adjust|enable|disable|improve|write|edit|apply|correct|resolve|shrink|expand|hide|show|bump|revert|restore|install|upgrade|downgrade|rewrite|extract|split|merge|convert|port";
var CHANGE_VERB = new RegExp(`\\b(${CHANGE_VERBS})\\b`, "i");
var REPORT_OBJECTS = "summary|report|findings|notes|overview|write-?up|answer|explanation|list|table|recommendations?";
var CHANGE_VERB_AIMED = new RegExp(
  `\\b(${CHANGE_VERBS})\\b(?!\\s+(me|us)\\b|\\s+(up\\s+)?((a|an|the|your|me|us|my)\\s+)?(short\\s+|brief\\s+)?(${REPORT_OBJECTS})\\b)`,
  "i"
);
var FINISH_OBJECT = "(complete|finish|finali[sz]e)\\s+(the|this|that|these|those|it|my|our|your|all|implementation|work|task|change)\\b";
var FINISH_ORDER = new RegExp(`^\\s*(please\\s+)?(now\\s+)?${FINISH_OBJECT}`, "i");
var CHAINED_FINISH = new RegExp(`(\\band|\\bthen|[,.;])\\s+((also|then|please|now)\\s+)*${FINISH_OBJECT}`, "i");
var RESUMES_WORK = /^\s*(please\s+)?(now\s+)?(continue|resume|carry on with|pick up)\b[^?\n]{0,80}\b(work|tasks?|tickets?|implementation|changes?|items?|threads?)\b/i;
var INTERROGATIVE = /^\s*(what|why|how|where|when|which|who|is|are|was|were|does|do|did|should|would|will)\b/i;
var DO_WORK_ORDER = /^\s*(please\s+)?do\s+(?:(?:the|these|those|both|all)\s+)?(?:[\w-]+\s+){0,3}(?:work|tasks?|tickets?|changes?|items?|steps?|slices?)\s*[.!]?\s*$/i;
var REQUEST_MODAL = /^\s*(can|could)\b/i;
var QUESTION_LEADS = [
  /\bis this something (?:we|you) want\b/i,
  /\bshould we\b/i,
  /\bdo we want\b/i,
  /\bwhat do you think\b/i,
  /\bworth doing\b/i,
  /\breview\b[^?]{0,120}[;,—–-]\s*(?:is|are|should|do|does|can|would|will)\b[^?]{0,120}\?/i
];
var RESEARCH_LEAD = /^\s*(explain|describe|summar\w*|tell me|show me|list|compare|review|analyse|analyze|research|investigate|find|locate|trace|audit|look into|search)\b/i;
var CHAINED_CHANGE = new RegExp(
  `(\\band|\\bthen|[,.;])\\s+((also|then|please|now)\\s+)*(${CHANGE_VERBS})\\b(?!\\s+(me|us)\\b|\\s+(up\\s+)?((a|an|the|your|me|us|my)\\s+)?(short\\s+|brief\\s+)?(${REPORT_OBJECTS})\\b)`,
  "i"
);
var DESIRED_VERB = `(?:also\\s+)?(?:${CHANGE_VERBS})\\b(?!\\s+(me|us)\\b|\\s+(up\\s+)?((a|an|the|your|me|us|my)\\s+)?(short\\s+|brief\\s+)?(${REPORT_OBJECTS})\\b)`;
var DESIRED_CHANGE = [
  new RegExp(`(?<!\\b(?:do|does|did|should|would|can|could|will)\\s)\\b(?:we|i)\\s+(?:really\\s+|also\\s+|still\\s+)?(?:want|need|would\\s+like|wish)(?:\\s+you)?(?:\\s+to)?\\s+${DESIRED_VERB}`, "i"),
  new RegExp(`\\b(?:we|i)'d\\s+like(?:\\s+you)?(?:\\s+to)?\\s+${DESIRED_VERB}`, "i"),
  new RegExp(`(?<!\\b(?:do|does|did|should|would|can|could|will)\\s)\\byou\\s+(?:should|must|need\\s+to|have\\s+to|ought\\s+to)\\s+${DESIRED_VERB}`, "i"),
  new RegExp(`\\blet'?s\\s+${DESIRED_VERB}`, "i"),
  new RegExp(`\\bplease\\s+${DESIRED_VERB}`, "i")
];
var INTERROGATIVE_CLAUSE = /^\s*(?:(?:so|and|but|ok(?:ay)?)[,\s]+)?(?:what|why|how|where|when|which|who|is|are|was|were|does|do|did|should|would|will|can|could|may|might|shall|have|has)\b/i;
function isInterrogativeClause(clause) {
  return /\?\s*$/.test(clause) || INTERROGATIVE_CLAUSE.test(clause);
}
function statesDesiredChange(head) {
  return head.split(/(?<=[.!?;\n])\s+/).some((clause) => !isInterrogativeClause(clause) && DESIRED_CHANGE.some((re) => re.test(clause)));
}
var POINTS_BELOW = /\b(below|the following|as follows)\b|\bthis\b/i;
var ASK_HEAD_CHARS = 600;
var CONTINUATION = /^\s*(?:ok(?:ay)?[,\s]*)?(?:please\s+)?(?:now\s+)?(?:just\s+)?(?:go\s+ahead|carry\s+on|keep\s+going|make\s+it\s+so|do\s+it|do\s+that|do\s+so|fix\s+it|fix\s+that|apply\s+it|apply\s+that|apply|fix|go|proceed|continue|yes|yep|yeah|y|sure|confirm(?:ed)?|approved?|ship\s+it|send\s+it|run\s+it|do\s+the\s+fix|make\s+the\s+change|implement(?:\s+(?:it|that|this|them|the\s+plan|the\s+fix|the\s+changes))?|build(?:\s+(?:it|that|this))?|start|begin|execute|do\s+the\s+work|go\s+for\s+it|let'?s\s+do\s+it|let'?s\s+go|make\s+it\s+happen|ok(?:ay)?)\s*[.!]*\s*$/i;
var MAX_CONTINUATION_CHARS = 40;
function isContinuationText(text) {
  const t = text.trim();
  return !!t && t.length <= MAX_CONTINUATION_CHARS && CONTINUATION.test(t);
}
var AFFIRMATION = /^\s*(?:ok(?:ay)?[,\s]*)?(?:please\s+)?(?:yes|yep|yeah|y|sure|confirm(?:ed)?|approved?|ok(?:ay)?)\s*[.!]*\s*$/i;
function isAffirmationText(text) {
  const t = text.trim();
  return !!t && t.length <= MAX_CONTINUATION_CHARS && AFFIRMATION.test(t);
}
function splitAskAndContext(text) {
  const t = text.trim();
  const blank = t.search(/\n[ \t]*\n/);
  if (blank > 0) {
    const lead = t.slice(0, blank).trim();
    if (/[?:]\s*$/.test(lead) || POINTS_BELOW.test(lead)) {
      return { ask: lead, context: t.slice(blank).trim() };
    }
  }
  return { ask: t, context: "" };
}
function classifyRequest(text, known = {}) {
  const { ask: ask2, context } = splitAskAndContext(text ?? "");
  const head = ask2.slice(0, ASK_HEAD_CHARS);
  const interrogative = INTERROGATIVE.test(head);
  const modal = REQUEST_MODAL.test(head);
  const questionMark = /\?\s*$/.test(ask2);
  const lead = QUESTION_LEADS.some((re) => re.test(head));
  const researchLead = RESEARCH_LEAD.test(head);
  const chainedChange = CHAINED_CHANGE.test(head) || CHAINED_FINISH.test(head);
  const finishOrder = FINISH_ORDER.test(head);
  const resumesWork = RESUMES_WORK.test(head);
  const changeVerb = CHANGE_VERB.test(head);
  const desiredChange = statesDesiredChange(head);
  const aimedAtUs = CHANGE_VERB_AIMED.test(head) || chainedChange || finishOrder;
  const acknowledgement = known.previousOffersWork === false && isAffirmationText(ask2);
  const continuation = isContinuationText(ask2) && !acknowledgement;
  const signals = {
    questionLead: interrogative || modal || lead,
    questionMark,
    researchLead,
    chainedChange,
    changeVerb,
    desiredChange,
    finishOrder,
    resumesWork,
    continuation,
    askSplit: context.length > 0
  };
  const verdict = (intent) => ({ intent, ask: ask2, context, signals });
  if (!ask2 || acknowledgement) return verdict("question");
  if (continuation) return verdict("change");
  if (resumesWork) return verdict("change");
  if (DO_WORK_ORDER.test(ask2)) return verdict("change");
  if (researchLead) return verdict(chainedChange || desiredChange ? "change" : "question");
  if (interrogative) return verdict("question");
  if (lead) return verdict(aimedAtUs ? "change" : "question");
  if (modal || questionMark) return verdict(aimedAtUs ? "change" : "question");
  return verdict(changeVerb || finishOrder || chainedChange || desiredChange ? "change" : "question");
}

// ../packages/agent-stall/src/handoff.ts
var RUNNER = "(?:npm|pnpm|yarn|npx|bun|deno|node|git|make|cargo|go|dotnet|mvn|gradle|python3?|pip3?|poetry|uv|ruby|rake|bundle|composer|php|docker(?:\\s+compose)?|kubectl|helm|terraform|wrangler|vercel|netlify|vite|webpack|tsc|tsgo|eslint|prettier|pytest|jest|vitest|playwright|cypress|bash|sh|zsh|pwsh|powershell|curl|wget|sed|awk|rsync|vsce)\\b";
var SCRIPT_NOUN = "(?:build|tests?|test suite|type-?check(?:ing)?|typecheck|lint(?:er|ing)?|guards?|checks?|install|dev server|migrations?|deploy(?:ment)?|codegen|bundle|vsix|package|commit|push|pull request|pr\\b|branch|lockfile|extension host)";
var CMD_MARK = "\u2983cmd\u2984";
var HANDOFF_VERB = "(?:re-?run|run|execute|apply|install|re-?install|rebuild|build|compile|commit|push|deploy|publish|restart|relaunch|launch|start|test|verify|lint|type-?check|typecheck|migrate|regenerate|package|bump|trigger|kick off)";
var HANDS_OFF = new RegExp(
  [
    // "you can run", "you'll need to run", "you should now commit", "you must rebuild"
    `\\byou(?:'ll|'d|'ve| will| would| should| must| may| might| can| could| still| then| now)?(?:\\s+(?:then|now|also|just|still|next|first|finally|want to|need to|have to|be able to))*\\s+${HANDOFF_VERB}\\b`,
    // "please run the guards"
    `\\bplease\\s+(?:now\\s+|then\\s+)?${HANDOFF_VERB}\\b`,
    // "once you've run the build", "after you push"
    `\\b(?:once|after|when|before)\\s+you(?:'ve| have| had)?\\s+${HANDOFF_VERB}\\b`,
    // "run the following", "apply these changes", "execute this command"
    `\\b${HANDOFF_VERB}\\s+(?:the\\s+following|these|this)\\b`,
    // "to verify, run …" / "to apply the fix you need to run …"
    `\\bto\\s+(?:apply|verify|confirm|finish|complete|deploy|ship|land|pick up|see)\\b[^.\\n]{0,60}?,?\\s*(?:you\\s+(?:can|should|must|will|need to|have to)\\s+)?${HANDOFF_VERB}\\b`,
    // A steps list: "1. Run the type-check", "- Commit the change", "Then push to main"
    `(?:^|\\n)[ \\t]*(?:\\d+[.)]|[-*+]|#{1,6}|>)?[ \\t]*(?:then|now|next|finally|first)?[,:]?[ \\t]*${HANDOFF_VERB}\\b`,
    // The same imperative mid-paragraph: "I applied the fix. Now run the type-check."
    // The adverb is REQUIRED here, unlike the line-leading form above — without it a
    // plain sentence that happens to open with one of these words ("Build output is
    // clean now.") would read as an instruction.
    `[.!?]\\s+(?:then|now|next|finally|first)[,:]?\\s+${HANDOFF_VERB}\\b`
  ].join("|"),
  "gi"
);
var COMMAND_NEARBY = new RegExp(`${CMD_MARK}|${RUNNER}|\\b${SCRIPT_NOUN}`, "i");

// ../packages/agent-stall/src/permissionMenu.ts
var ACTION_VERB = "(?:run|execute|apply|implement|install|rebuild|build|compile|commit|push|merge|rebase|deploy|publish|release|ship|open|create|file|draft|write|add|update|patch|edit|change|modify|fix|resolve|refactor|rename|move|delete|remove|drop|close|cancel|archive|assign|dispatch|schedule|start|kick off|trigger|link|list|enumerate|show|generate|produce|proceed|continue|go ahead|do (?:it|that|this|them|so|first|next|now|any|all)|handle|take care of|work through|go through|tackle|clean up|tidy|sort out|migrate|convert|split|extract|bump|revert|restore|retry|re-?try|re-?run|verify|test|check|review|investigate|dig into|look into)";
var OFFER = new RegExp(
  [
    // "Would you like me to open the PRs?" · "Do you want me to merge these?"
    // · "Would you like me to proceed?"
    `\\b(?:would|do)\\s+you\\s+(?:like|want|prefer)\\s+(?:me|us)\\s+to\\b`,
    // "Shall I open PRs?" · "Should I cancel the stalled tickets?" · "Can I proceed?"
    // · "May I go ahead?"
    `\\b(?:shall|should|can|may)\\s+i\\b[^.?\\n]{0,80}\\?`,
    // "Want me to push these?" — the subjectless form.
    `\\bwant\\s+(?:me|us)\\s+to\\b`,
    // "Let me know if you'd like me to…" · "Let me know which of these to do"
    // · "Tell me which you'd prefer" · "Just say the word and I'll merge them"
    // "how" earns its place: "let me know how you'd like to proceed" is the single most
    // common way this pause is phrased, and it names no option at all.
    `\\blet me know\\b[^.\\n]{0,80}\\b(?:if|whether|which|what|how)\\b`,
    `\\b(?:tell|let)\\s+me\\s+know\\s+(?:which|what|whether|if)\\b`,
    `\\bsay the word\\b`,
    // "I can open the PRs if you'd like." · "I could cancel them if you want."
    // · "I'm happy to merge these if that's what you want."
    `\\bi\\s+(?:can|could|am happy to|'?m happy to|would be happy to)\\b[^.\\n]{0,120}?\\bif\\s+(?:you|that|you'?d|you would)\\b`,
    // "Confirm and I'll proceed." · "Approve and I'll merge them."
    `\\b(?:confirm|approve|give me the go-?ahead|give the go-?ahead)\\b[^.\\n]{0,40}\\band\\s+i(?:'ll| will)\\b`,
    // "Which would you like me to do first?" · "Which of these should I start with?"
    `\\bwhich\\s+(?:one|of these|of those)?\\s*(?:would|do|should|shall)\\s+(?:you|i)\\b`,
    // "Your call." · "Up to you." · "How would you like to proceed?" — and the
    // declarative order the same sentence takes inside a clause, "…how you would like
    // to proceed", which the interrogative-only form used to miss.
    `\\b(?:your call|up to you|it'?s your call)\\b`,
    `\\bhow\\s+(?:you\\s+(?:would|do)|(?:would|do)\\s+you)\\s+(?:want|like|prefer)\\b`
  ].join("|"),
  "gi"
);
var ACTION_NEARBY = new RegExp(`\\b${ACTION_VERB}\\b`, "i");

// ../packages/agent-stall/src/modelFailover.ts
function ids(list2) {
  return (list2 ?? []).map((m) => m.id).filter((id) => !!id);
}
function nextFallbackModel(surface, tried) {
  if (!surface) return void 0;
  const used = new Set(tried.filter(Boolean));
  const byo = ids(surface.byo?.models);
  const byoSet = new Set(byo);
  const coding = (surface.codingModels ?? []).filter(Boolean);
  const pool = ids(surface.data);
  const tiers = [
    coding.filter((m) => byoSet.has(m)),
    byo,
    coding,
    pool
  ];
  for (const tier2 of tiers) {
    const hit = tier2.find((m) => !used.has(m));
    if (hit) return hit;
  }
  return void 0;
}
var MAX_MODEL_FAILOVERS = 2;
function chooseStallFailover(input) {
  for (const m of [input.activeModel, input.resolvedModel]) {
    if (m && m !== "default" && !input.tried.includes(m)) input.tried.push(m);
  }
  if (input.failoversUsed >= (input.maxFailovers ?? MAX_MODEL_FAILOVERS)) return void 0;
  const next = input.pick ? input.pick(input.tried) : nextFallbackModel(input.surface, input.tried);
  return next && !input.tried.includes(next) ? next : void 0;
}

// ../packages/run-policy/src/latencyGuard.ts
var LATENCY_SAMPLE_WINDOW = 9;
var MAX_FAILOVER_LATENCY_RATIO = 3;
function p50(samples) {
  const valid = (samples ?? []).filter((n) => Number.isFinite(n) && n >= 0);
  if (valid.length === 0) return void 0;
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function recordLatency(samples, model, durationMs, window = LATENCY_SAMPLE_WINDOW) {
  const base = samples ?? {};
  if (!model || !Number.isFinite(durationMs) || durationMs < 0) return base;
  const next = [...base[model] ?? [], durationMs].slice(-Math.max(1, window));
  return { ...base, [model]: next };
}
function withinLatencyBudget(candidate, input) {
  const { primary } = input;
  if (input.primaryUnavailable || !primary || candidate === primary) return true;
  const base = p50(input.latency?.[primary]);
  const theirs = p50(input.latency?.[candidate]);
  if (base === void 0 || theirs === void 0 || base <= 0) return true;
  return theirs <= base * (input.maxRatio ?? MAX_FAILOVER_LATENCY_RATIO);
}
function fastestCandidate(candidates2, latency) {
  let best;
  let bestP50 = Number.POSITIVE_INFINITY;
  for (const m of candidates2) {
    const t = p50(latency?.[m]) ?? 0;
    if (best === void 0 || t < bestP50) {
      best = m;
      bestP50 = t;
    }
  }
  return best;
}
var MAX_GUARDED_PICKS = 32;
function guardedPick(pick2, skip, input) {
  const skipped2 = [...skip];
  const slow = [];
  for (let i = 0; i < MAX_GUARDED_PICKS; i++) {
    const next = pick2(skipped2);
    if (!next) break;
    if (withinLatencyBudget(next, input)) return next;
    slow.push(next);
    skipped2.push(next);
  }
  return fastestCandidate(slow, input.latency);
}

// ../packages/run-policy/src/phaseModels.ts
function reviewPhaseModel(phaseModels, legacyReviewModel) {
  for (const candidate of [phaseModels?.review, phaseModels?.verify, legacyReviewModel]) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return void 0;
}
function configuredPhaseModel(options, phase) {
  if (phase === "verify") return reviewPhaseModel(options.phaseModels, options.reviewModel);
  const fromMap = options.phaseModels?.[phase];
  return typeof fromMap === "string" && fromMap.trim() ? fromMap.trim() : void 0;
}
function reviewing(state) {
  return state.phase === "verify" && state.options.fixedRole !== "verify";
}
function phaseDefaultModel(state) {
  if (state.phase === "verify" || state.options.fixedRole) return void 0;
  const model = configuredPhaseModel(state.options, state.phase);
  return model && !state.broken.includes(model) ? model : void 0;
}

// ../packages/run-policy/src/policy.ts
var PIN_RELEASE_STATUSES = [429, 413, 503];
var DECLINE_STATUS = 400;
var NONE2 = { kind: "none" };
function nextTurn(state, turn) {
  const verifying = state.phase === "verify";
  const review = reviewing(state);
  const author = state.authorModel;
  const reviewModel = review ? configuredPhaseModel(state.options, "verify") : void 0;
  const mapped = reviewModel && !state.broken.includes(reviewModel) ? reviewModel : void 0;
  let model = mapped ?? state.model ?? phaseDefaultModel(state);
  if (verifying && author && model === author) model = void 0;
  const excludeModels = [...state.broken];
  if (verifying && author && !excludeModels.includes(author)) excludeModels.push(author);
  return {
    // A coding run's verify-phase turn reviews its change (the strongest models), whatever
    // fixedRole the child had — except a child delegated the mechanical checks themselves.
    role: turn.hasTools ? review ? "review" : state.options.fixedRole ?? state.phase : "chat",
    model,
    strict: !!model && state.strictPin,
    excludeModels
  };
}
function offersHandOff(state) {
  return state.phase === "plan";
}
var PLAN_TURN_BUDGET = 20;
function handOffDue(state) {
  return state.phase === "plan" && state.planTurns >= PLAN_TURN_BUDGET;
}
function changeDue(state, progressed, budget = PLAN_TURN_BUDGET) {
  return state.phase === "code" && !progressed && !state.changeForced && state.codeTurns >= budget;
}
var QUICK_CHANGE_TURN_BUDGET = 8;
function reduceRunPolicy(state, event) {
  const s = { ...state, outcome: NONE2 };
  switch (event.type) {
    case "turn_succeeded":
      return succeeded3(s, event.model, event.acted === true, event.durationMs);
    case "code_change_attempted":
      if (s.phase !== "plan") return s;
      return { ...s, phase: "code", outcome: s.model ? NONE2 : { kind: "reask_as_coder" } };
    case "plan_budget_spent":
      return s.phase === "plan" ? { ...s, phase: "code" } : s;
    case "hand_off_forced":
      return { ...s, handOffForced: true };
    case "change_forced":
      return { ...s, changeForced: true };
    case "hand_off":
      return s.phase === "plan" ? { ...s, phase: "code", outcome: { kind: "handed_off" } } : { ...s, outcome: { kind: "hand_off_rejected" } };
    case "verify_started": {
      if (s.phase === "verify") return s;
      const author = s.authorModel ?? s.model ?? phaseDefaultModel(s);
      const review = s.options.fixedRole === "verify" ? void 0 : configuredPhaseModel(s.options, "verify");
      const distinct = review && review !== author ? review : void 0;
      return {
        ...s,
        phase: "verify",
        ...author ? { authorModel: author } : {},
        // No distinct review pin ⇒ drop the author pin so the gateway must pick
        // someone else. The author stays in excludeModels either way.
        model: distinct,
        strictPin: distinct ? s.strictPin : false,
        locked: distinct ? s.locked : false
      };
    }
    case "stalled":
      return stalled(s, event);
    case "transport_failed":
      return transportFailed(s, event);
    case "escalated": {
      const from = s.model;
      if (!event.to || event.to === from || s.broken.includes(event.to)) return s;
      return {
        ...s,
        model: event.to,
        locked: false,
        strictPin: true,
        tried: from && !s.tried.includes(from) ? [...s.tried, from] : s.tried
      };
    }
  }
}
function succeeded3(s, resolved, acted, durationMs) {
  const proven = acted && resolved && resolved !== "default" && !s.proven.includes(resolved) ? [...s.proven, resolved] : s.proven;
  const served = resolved && resolved !== "default" ? resolved : void 0;
  const timed = served ?? s.model;
  const next = {
    ...s,
    ...acted && timed && durationMs !== void 0 ? { latency: recordLatency(s.latency, timed, durationMs) } : {},
    ...acted && served && s.pin && s.model === s.pin && !s.pinResolved ? { pinResolved: served } : {},
    turnRetries: 0,
    proven,
    planTurns: s.phase === "plan" ? s.planTurns + 1 : s.planTurns,
    codeTurns: s.phase === "code" ? s.codeTurns + 1 : s.codeTurns
  };
  if (s.options.lockAfterFirstSuccess && !(s.model && s.strictPin) && resolved && resolved !== "default") {
    return { ...next, model: resolved, locked: true };
  }
  return next;
}
function stalled(s, e) {
  const tried = [...s.tried];
  const to = chooseStallFailover({
    activeModel: s.model,
    resolvedModel: e.resolvedModel,
    tried,
    failoversUsed: s.failovers,
    maxFailovers: s.options.maxFailovers,
    surface: e.surface,
    pick: failoverPicker(s, e)
  });
  if (!to) {
    const returned = s.model !== s.pin ? { model: s.pin, locked: false, strictPin: !!s.pin && s.options.pinStrict } : {};
    return { ...s, ...returned, tried, outcome: { kind: "failover_exhausted", tried } };
  }
  const failovers = s.failovers + 1;
  return {
    ...s,
    tried,
    failovers,
    model: to,
    locked: false,
    ...s.options.strictFailover ? { strictPin: true } : {},
    outcome: { kind: "failed_over", from: e.resolvedModel ?? s.model, to, attempt: failovers, of: s.options.maxFailovers }
  };
}
function failoverPicker(s, e) {
  const proven = s.options.preferProvenFailover ? [...s.proven].reverse() : [];
  if (proven.length === 0 && !e.pick && !e.surface) return void 0;
  const guard = latencyGuardFor(s, e);
  if (proven.length === 0 && s.broken.length === 0 && !guard) return e.pick;
  const source = (skip) => e.pick ? e.pick(skip) : nextFallbackModel(e.surface, skip);
  return (tried) => {
    const skip = [...tried, ...s.broken];
    const open = proven.filter((m) => !skip.includes(m));
    if (!guard) return open[0] ?? source(skip);
    const fastProven = open.find((m) => withinLatencyBudget(m, guard));
    if (fastProven) return fastProven;
    const picked = guardedPick(source, skip, guard);
    if (picked && withinLatencyBudget(picked, guard)) return picked;
    return fastestCandidate([...open, ...picked ? [picked] : []], guard.latency);
  };
}
function latencyGuardFor(s, e) {
  if (s.phase === "plan" || e.primaryUnavailable || !s.latency) return void 0;
  const pinPrimary = s.pin ? s.pinResolved : void 0;
  return { primary: pinPrimary ?? s.proven[0] ?? e.resolvedModel ?? s.model, latency: s.latency };
}
function transportFailed(s, e) {
  if (s.turnRetries >= 1 || e.kind === "unreachable") return { ...s, outcome: { kind: "fail_turn" } };
  const releasable = s.locked || s.options.pinReleasable;
  if (s.model && releasable && e.status !== void 0 && releasesPin(s, s.model, e.status)) {
    return {
      ...s,
      model: void 0,
      locked: false,
      pin: void 0,
      strictPin: false,
      turnRetries: s.turnRetries + 1,
      outcome: { kind: "retry_turn", released: s.model, status: e.status }
    };
  }
  if (isRequestRefusalStatus(e.status)) return { ...s, outcome: { kind: "fail_turn" } };
  if (s.model && e.kind === "interrupted" && !userPinHeld(s)) {
    const brokenModel = e.model ?? s.model;
    const pinned = s.pin !== void 0 && s.model === s.pin;
    const broken2 = [.../* @__PURE__ */ new Set([...s.broken, brokenModel, s.model])];
    const backToPin = !pinned && s.pin !== void 0 && !broken2.includes(s.pin) ? s.pin : void 0;
    return {
      ...s,
      model: backToPin,
      locked: false,
      strictPin: backToPin !== void 0 && s.options.pinStrict,
      ...pinned ? { pin: void 0 } : {},
      broken: broken2,
      turnRetries: s.turnRetries + 1,
      outcome: { kind: "retry_turn", broken: brokenModel, ...s.locked || pinned ? { released: s.model } : {} }
    };
  }
  if (s.model) return { ...s, outcome: { kind: "fail_turn" } };
  const phaseModel = phaseDefaultModel(s);
  const releasedPhase = phaseModel && e.status !== void 0 && releasesPin(s, phaseModel, e.status) ? phaseModel : void 0;
  const interrupted = e.kind === "interrupted" && e.model ? e.model : void 0;
  const broken = [.../* @__PURE__ */ new Set([...s.broken, ...interrupted ? [interrupted] : [], ...releasedPhase ? [releasedPhase] : []])];
  return {
    ...s,
    broken,
    turnRetries: s.turnRetries + 1,
    outcome: { kind: "retry_turn", ...e.kind === "interrupted" && e.model ? { broken: e.model } : {} }
  };
}
function userPinHeld(s) {
  return s.pin !== void 0 && s.model === s.pin && !s.options.pinReleasable;
}
function releasesPin(s, model, status) {
  return PIN_RELEASE_STATUSES.includes(status) || status === DECLINE_STATUS && s.options.decliningModelPrefixes.some((prefix) => model.startsWith(prefix));
}
function isRequestRefusalStatus(status) {
  return status !== void 0 && status >= 400 && status < 500 && status !== 408 && !PIN_RELEASE_STATUSES.includes(status);
}

// ../packages/run-policy/src/handoffBudget.ts
var DEFAULT_HANDOFF_RESERVE_TOKENS = 4096;
function toolSchemaTokens(schemas, estimate) {
  return schemas && schemas.length > 0 ? estimate(JSON.stringify(schemas)) : 0;
}
function handoffReserveTokens(maxTokens) {
  return maxTokens && maxTokens > 0 ? maxTokens : DEFAULT_HANDOFF_RESERVE_TOKENS;
}
function handoffTokenBudget(input) {
  const reserve = Math.max(0, input.reserveOutputTokens ?? 0);
  const bounds = [];
  if (input.costCapTokens && input.costCapTokens > 0) bounds.push(input.costCapTokens);
  if (input.contextWindow && input.contextWindow > 0) bounds.push(input.contextWindow - reserve);
  if (input.priceTierBoundary && input.priceTierBoundary > 0) bounds.push(input.priceTierBoundary);
  if (bounds.length === 0) return void 0;
  return Math.max(1, Math.min(...bounds));
}

// ../packages/run-policy/src/cascade.ts
var MAX_UNIT_ESCALATIONS = 2;
function initialCascadeState() {
  return { escalations: 0, reasoningBoost: 0 };
}
function weakestTierModel(ladder, exclude = []) {
  const usable = ladder.candidates.filter((m) => !exclude.includes(m));
  if (usable.length === 0) return void 0;
  const floor = Math.min(...usable.map((m) => ladder.rankOf(m)));
  return usable.find((m) => ladder.rankOf(m) === floor);
}
function nextTierModel(ladder, current, exclude = []) {
  const usable = ladder.candidates.filter((m) => !exclude.includes(m) && m !== current);
  if (usable.length === 0) return void 0;
  const known = current !== void 0 && ladder.candidates.includes(current);
  const from = known ? ladder.rankOf(current) : Math.min(...ladder.candidates.map((m) => ladder.rankOf(m)));
  const above = usable.map((m) => ladder.rankOf(m)).filter((r) => r > from);
  if (above.length === 0) return void 0;
  const next = Math.min(...above);
  return usable.find((m) => ladder.rankOf(m) === next);
}
function cascadeVerdict(state, kind, verdict, ctx) {
  if (verdict.inconclusive) return { state, action: { kind: "none" } };
  const open = state.open && state.open.kind === kind ? state.open : void 0;
  if (verdict.passed) {
    if (!open) return { state, action: { kind: "none" } };
    const next = { ...state, open: void 0, reasoningBoost: 0 };
    const base = open.baseModel;
    return { state: next, action: base && open.escalations > 0 && base !== ctx.current ? { kind: "deescalate", to: base } : { kind: "none" } };
  }
  const unit = open ?? { kind, escalations: 0, ...ctx.current ? { baseModel: ctx.current } : {} };
  if (unit.escalations >= MAX_UNIT_ESCALATIONS) {
    return {
      state: { ...state, open: unit },
      action: { kind: "exhausted", steer: cascadeSteer(kind, verdict, ctx.current, void 0, true) }
    };
  }
  const to = nextTierModel(ctx.ladder, ctx.current, ctx.exclude ?? []);
  return {
    state: {
      ...state,
      open: { ...unit, escalations: unit.escalations + 1 },
      escalations: state.escalations + 1,
      reasoningBoost: Math.min(state.reasoningBoost + 1, MAX_UNIT_ESCALATIONS)
    },
    action: { kind: "escalate", to, escalateReasoning: true, steer: cascadeSteer(kind, verdict, ctx.current, to, false) }
  };
}
var UNIT_WORDS = {
  code_edit: "your last code change",
  finish: "your finish attempt",
  structured_output: "your structured answer"
};
function cascadeSteer(kind, verdict, from, to, exhausted) {
  const why = verdict.reason ? `: ${verdict.reason.trim().slice(0, 1200)}` : ".";
  const who = exhausted ? "The run has already escalated this unit as far as it may \u2014 fix it on this model." : to ? `It has been handed one tier up${from ? ` from ${from}` : ""} to ${to}, with more reasoning.` : "No stronger model is available, so reasoning has been raised instead.";
  return `Verifier check (${verdict.verifier}) failed on ${UNIT_WORDS[kind]}${why}
${who} Read the failure above, correct exactly what it names, and verify again before moving on.`;
}

// ../packages/agent-run/src/policy/compaction/pack.ts
var import_handoff3 = require("@seanhogg/builderforce-memory/handoff");

// ../packages/agent-run/src/turnContext.ts
var import_handoff4 = require("@seanhogg/builderforce-memory/handoff");

// ../packages/agent-run/src/workPlan.ts
var MAX_OPEN_WORK_HOLDS = 6;
function applyWorkEvidence(plan, evidence) {
  const byId = new Map(evidence.filter((item2) => ["done", "blocked", "in_review"].includes(item2.status) && item2.detail.trim()).map((item2) => [item2.id, item2]));
  return plan.map(({ id, criteria }) => {
    const current = byId.get(id);
    return { id, criteria, ...current ? { evidence: current } : {} };
  });
}
function assignedWorkSection(plan) {
  const open = plan.filter((item2) => !item2.evidence);
  if (!open.length) return "";
  const items = open.slice(0, 15).map(({ id, criteria }) => `- ${JSON.stringify(id)}${criteria.length ? `: ${JSON.stringify(criteria).slice(0, 1500)}` : ""}`);
  if (open.length > items.length) items.push(`- ${open.length - items.length} more assigned items`);
  return items.join("\n");
}
function outstandingWork(plan) {
  const section = assignedWorkSection(plan);
  return section ? `Assigned work still needs evidence. Continue the open items or record the reason each item is blocked or in review.
${section}` : null;
}

// ../packages/agent-run/src/runCatalog.ts
var CORE_REGISTRY = buildCoreToolRegistry();
for (const tool of [...SKILL_TOOLS, ...SUBAGENT_TOOLS]) CORE_REGISTRY.register(tool);

// ../packages/agent-run/src/policy/compaction/reserve.ts
var compactReserveTokens = handoffReserveTokens;
var DEFAULT_PI_COMPACTION_RESERVE_TOKENS_FLOOR = 2e4;
function ensureCompactionReserveTokens(params) {
  const minReserveTokens = params.minReserveTokens ?? DEFAULT_PI_COMPACTION_RESERVE_TOKENS_FLOOR;
  const current = params.settingsManager.getCompactionReserveTokens();
  if (current >= minReserveTokens) {
    return { didOverride: false, reserveTokens: current };
  }
  params.settingsManager.applyOverrides({
    compaction: { reserveTokens: minReserveTokens }
  });
  return { didOverride: true, reserveTokens: minReserveTokens };
}
function resolveCompactionReserveTokensFloor(cfg) {
  const raw = cfg?.agents?.defaults?.compaction?.reserveTokensFloor;
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  return DEFAULT_PI_COMPACTION_RESERVE_TOKENS_FLOOR;
}
function compactionReserve(maxTokens, cfg) {
  let reserveTokens = compactReserveTokens(maxTokens);
  return ensureCompactionReserveTokens({
    settingsManager: {
      getCompactionReserveTokens: () => reserveTokens,
      applyOverrides: (o) => {
        reserveTokens = o.compaction.reserveTokens;
      }
    },
    minReserveTokens: resolveCompactionReserveTokensFloor(cfg)
  }).reserveTokens;
}
function servingModel(ctx) {
  return ctx.state.model?.model ?? ctx.policy.pinnedModel ?? "";
}
function replyReserve(ctx) {
  if (!ctx.policy.modelHandoff) return ctx.policy.budgets.reserveTokens ?? compactionReserve(void 0);
  const window = ctx.ports.model.window?.(servingModel(ctx));
  const floor = DEFAULT_PI_COMPACTION_RESERVE_TOKENS_FLOOR;
  return window && window > 0 ? Math.max(1, Math.min(floor, Math.floor(window / 4))) : floor;
}

// ../packages/agent-run/src/policy/model/index.ts
function turnRouting(state, hasTools) {
  return nextTurn(state, { hasTools });
}

// ../packages/cost-levers/src/index.ts
var COST_LEVERS = [
  { id: "a2_run_budget", requirement: "A2", rollout: 100, summary: "Token + USD run budget, shown to the loop" },
  { id: "a3_progress_detector", requirement: "A3", rollout: 100, summary: "Repeat-read / edit-revert / no-progress steer" },
  { id: "b1_stable_prefix", requirement: "B1", rollout: 100, summary: "Volatile blocks after the cache breakpoint" },
  { id: "b2_semantic_cache", requirement: "B2", rollout: 10, summary: "Scoped semantic cache on tool-free chat" },
  { id: "b3_single_flight", requirement: "B3", rollout: 100, summary: "Coalesce identical in-flight requests" },
  { id: "b4_agent_answer_replay", requirement: "B4", rollout: 10, summary: "Memory answer replay for agent sub-questions" },
  { id: "c2_observation_masking", requirement: "C2", rollout: 10, summary: "Mask tool outputs older than N turns" },
  { id: "c3_task_state", requirement: "C3", rollout: 10, summary: "Structured task state kept through compaction" },
  { id: "c4_adaptive_context", requirement: "C4", rollout: 10, summary: "Start retrieval small, widen on low confidence" },
  { id: "c5_cloud_repo_map", requirement: "C5", rollout: 10, summary: "Graph-ranked repo map on cloud runs" },
  { id: "c6_rerank", requirement: "C6", rollout: 10, summary: "Cross-encoder rerank after hybrid retrieval" },
  { id: "c7_tool_output_policy", requirement: "C7", rollout: 100, summary: "One shared tool-output budget + failure summaries" },
  // 10 like every lever that changes what the model sees; it runs only where the local
  // engine's health probe reports a loaded compressor, so it never triggers a download.
  { id: "c8_token_compression", requirement: "C8", rollout: 10, summary: "LLMLingua-2 token compression of large context" },
  { id: "c10_outline_first_reads", requirement: "B2", rollout: 100, summary: "Large-file first read returns outline + first 40 lines" },
  { id: "c9_price_tier_budget", requirement: "C9", rollout: 100, summary: "Compaction budget under long-context price tiers" },
  { id: "d1_verifier_cascade", requirement: "D1", rollout: 10, summary: "Weak model first, verifier, escalate one tier" },
  { id: "d2_difficulty_router", requirement: "D2", rollout: 10, summary: "Predict weak-model failure, skip the wasted attempt" },
  { id: "d3_routing_exploration", requirement: "D3", rollout: 100, summary: "Thompson exploration + decay in learned routing" },
  { id: "d4_role_reasoning", requirement: "D4", rollout: 10, summary: "Reasoning effort by role" },
  { id: "d5_output_caps", requirement: "D5", rollout: 100, summary: "Diff edits + per-role max_tokens" },
  { id: "d6_batch_api", requirement: "D6", rollout: 100, summary: "Provider batch APIs for deferred background work" },
  { id: "d7_deterministic_handlers", requirement: "D7", rollout: 100, summary: "Deterministic handlers + post-edit checks" },
  { id: "d8_parallel_tool_calls", requirement: "D8", rollout: 100, summary: "Batch independent tool calls in one turn" },
  { id: "e1_skill_ranking", requirement: "E1", rollout: 100, summary: "Inject only the most relevant approved skills" },
  { id: "e2_specialists", requirement: "E2", rollout: 10, summary: "Admitted small specialist models for narrow jobs" },
  // E3 (free Workers AI embeddings for memory) is no longer a lever: it is the ONLY embedder
  // (CIX-G012, the embedder chain's cloud link), so there is no off arm to roll out.
  { id: "e5_verified_local_label", requirement: "E5", rollout: 100, summary: "Hybrid local label = passed the verifier" }
];
var BY_ID = new Map(COST_LEVERS.map((l) => [l.id, l]));
function costLeverSpec(id) {
  const spec2 = BY_ID.get(id);
  if (!spec2) throw new Error(`unknown cost lever: ${id}`);
  return spec2;
}
function costLeverEnvKey(id) {
  return `COST_LEVER_${id.toUpperCase()}`;
}
function costLeverBucket(id, tenantId) {
  const s = `${id}:${tenantId}`;
  return fnv1a32(s) % 100;
}
function readEnv(env, key) {
  const v = env?.[key];
  return v === void 0 || v === null ? void 0 : String(v).trim().toLowerCase();
}
function costLeverRollout(env, id) {
  const raw = readEnv(env, costLeverEnvKey(id));
  if (raw !== void 0 && raw !== "") {
    if (raw === "on" || raw === "1" || raw === "true") return 100;
    if (raw === "off" || raw === "0" || raw === "false") return 0;
    const n = Number(raw);
    if (Number.isFinite(n)) return Math.max(0, Math.min(100, Math.round(n)));
  }
  const all = readEnv(env, "COST_LEVERS_ALL");
  if (all === "off" || all === "0" || all === "false") return 0;
  return costLeverSpec(id).rollout;
}
function isCostLeverOn(env, id, tenantId) {
  const rollout = costLeverRollout(env, id);
  if (rollout >= 100) return true;
  if (rollout <= 0) return false;
  if (tenantId === null || tenantId === void 0 || tenantId === "") return false;
  return costLeverBucket(id, tenantId) < rollout;
}

// ../packages/agent-run/src/policy/compaction/summary.ts
var import_working7 = require("@seanhogg/builderforce-memory/working");
var COMPACTION_SUMMARY_SYSTEM = "You compress an in-progress coding agent transcript into a concise memory. Preserve, as terse bullet points: files read/edited and the key facts learned from them, decisions made, commands/checks run and their outcomes, and anything still TODO. Drop chatter and raw file dumps. Output ONLY the memory, no preamble.";
function summaryRequest(system, source, maxTokens) {
  return {
    messages: [
      { role: "system", content: system },
      { role: "user", content: source }
    ],
    maxTokens
  };
}
function compactionSummaryRequest(conversationText) {
  const { messages, maxTokens } = summaryRequest(COMPACTION_SUMMARY_SYSTEM, conversationText, 700);
  return { messages, max_tokens: maxTokens };
}

// ../packages/agent-run/src/policy/compaction/compact.ts
var C9_TIER_LEVER = "c9_price_tier_budget";
function taskRowIndex(rows) {
  const marked = rows.findIndex((m) => m.task === true);
  return marked >= 0 ? marked : rows.findIndex((m) => m.role === "user" && m.custom !== true);
}
var CLOUD_COMPACT_DEFAULTS = {
  maxTokens: 4e4,
  reserveOutputTokens: DEFAULT_HANDOFF_RESERVE_TOKENS,
  timeoutMs: 3e4
};
var estimateTokens = import_handoff3.defaultEstimateTokens;
function toolsTokensOf(tools) {
  if (tools == null) return 0;
  if (Array.isArray(tools) && tools.length === 0) return 0;
  return estimateTokens(JSON.stringify(tools) ?? "");
}
function messagesTokens(messages) {
  return (0, import_handoff3.tokensOf)(messages, estimateTokens);
}
var elisionNote = (chars) => ` \u2026[${chars} chars elided to fit the context budget]`;
var ELIDE_CAPS = [4e3, 1e3, 200];
function elideToFit(messages, budget, pinnedBrief) {
  const out = [...messages];
  let latestUser = -1;
  for (let i = out.length - 1; i >= 0; i--) if (out[i]?.role === "user") {
    latestUser = i;
    break;
  }
  const candidates2 = (toolsOnly) => out.map((m, i) => ({ m, i })).filter(({ m, i }) => i !== latestUser && m !== pinnedBrief && m.role !== "system" && typeof m.content === "string" && (toolsOnly ? m.role === "tool" : m.role !== "tool")).sort((a, b) => b.m.content.length - a.m.content.length || a.i - b.i).map(({ i }) => i);
  let total = messagesTokens(out);
  for (const toolsOnly of [true, false]) {
    for (const cap of ELIDE_CAPS) {
      for (const i of candidates2(toolsOnly)) {
        if (total <= budget) return out;
        const msg = out[i];
        const content = msg.content;
        if (content.length <= cap) continue;
        const next = { ...msg, content: content.slice(0, cap) + elisionNote(content.length - cap) };
        total += messagesTokens([next]) - messagesTokens([msg]);
        out[i] = next;
      }
    }
  }
  return out;
}
var OBSERVATION_MASK_TURNS = 6;
var MASK_PREFIX = "[masked tool output";
var MIN_MASK_CHARS = 400;
function maskOldObservations(messages, turns = OBSERVATION_MASK_TURNS) {
  const assistants = messages.reduce((n, m) => n + (m.role === "assistant" ? 1 : 0), 0);
  const boundary2 = Math.floor(assistants / turns) * turns - turns;
  if (turns <= 0 || boundary2 <= 0) return { messages, masked: 0 };
  const calls = /* @__PURE__ */ new Map();
  let ordinal = 0;
  let masked = 0;
  const out = messages.map((m) => {
    if (m.role === "assistant") {
      ordinal += 1;
      for (const tc of Array.isArray(m.tool_calls) ? m.tool_calls : []) {
        if (tc.id) calls.set(tc.id, { name: tc.function?.name ?? "tool", args: tc.function?.arguments ?? "" });
      }
      return m;
    }
    if (m.role !== "tool" || ordinal > boundary2 || typeof m.content !== "string") return m;
    const content = m.content;
    if (content.length < MIN_MASK_CHARS || content.startsWith(MASK_PREFIX)) return m;
    const call = calls.get(typeof m.tool_call_id === "string" ? m.tool_call_id : "");
    const args = (call?.args ?? "").replace(/\s+/g, " ").slice(0, 120);
    masked += 1;
    return { ...m, content: `${MASK_PREFIX}: ${call?.name ?? "tool"}(${args}) \u2014 ${content.length} chars; re-run the tool to see it again]` };
  });
  return masked > 0 ? { messages: out, masked } : { messages, masked: 0 };
}
function renderForSummary2(middle) {
  const PER_MSG = 1500;
  const TOTAL = 3e4;
  const parts = [];
  let total = 0;
  for (const m of middle) {
    const role = typeof m.role === "string" ? m.role : "unknown";
    let body = typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "");
    if (Array.isArray(m.tool_calls)) body += ` [called: ${m.tool_calls.map((t) => t.function?.name ?? "?").join(", ")}]`;
    const line = `${role}: ${body.slice(0, PER_MSG)}`;
    if (total + line.length > TOTAL) break;
    parts.push(line);
    total += line.length;
  }
  return parts.join("\n");
}
function compactionBudget(opts) {
  const tierCap = opts.targetModel && opts.env !== void 0 && isCostLeverOn(opts.env, "c9_price_tier_budget", opts.tenantId);
  const boundary2 = tierCap && opts.targetModel ? priceTierBoundary(opts.targetModel) : opts.priceTierBoundary;
  return handoffTokenBudget({
    costCapTokens: opts.maxTokens,
    contextWindow: opts.contextWindow ?? (opts.targetModel ? opts.window?.(opts.targetModel) : void 0),
    reserveOutputTokens: opts.reserveOutputTokens,
    ...boundary2 !== void 0 ? { priceTierBoundary: boundary2 } : {}
  }) ?? opts.maxTokens;
}
async function compactMessages(messages, opts = CLOUD_COMPACT_DEFAULTS, summarize) {
  const toolsTokens = toolsTokensOf(opts.tools);
  const beforeTokens = messagesTokens(messages) + toolsTokens;
  const budget = compactionBudget(opts);
  const overflow = (estimatedTokens) => estimatedTokens > budget ? { budgetExceeded: { limitTokens: budget, estimatedTokens } } : {};
  const untouched = () => ({ messages: [...messages], compacted: false, summarized: false, beforeTokens, afterTokens: beforeTokens, droppedMessages: 0, ...overflow(beforeTokens) });
  const mask = opts.maskObservationsAfterTurns ? maskOldObservations(messages, opts.maskObservationsAfterTurns) : { messages, masked: 0 };
  const source = mask.messages;
  const maskedTokens = mask.masked > 0 ? messagesTokens(source) + toolsTokens : beforeTokens;
  if (source.length === 0 || maskedTokens <= budget) {
    return mask.masked > 0 ? { messages: [...source], compacted: true, summarized: false, beforeTokens, afterTokens: maskedTokens, droppedMessages: 0, maskedObservations: mask.masked } : untouched();
  }
  const briefIdx = opts.pinTaskBrief ? taskRowIndex(source) : -1;
  const brief = briefIdx >= 0 ? source[briefIdx] : void 0;
  const pack = await (0, import_handoff3.packHandoff)({
    messages: source,
    ...brief ? { pinned: (_m, i) => i === briefIdx } : {},
    targetContextTokens: budget,
    reserveOutputTokens: 0,
    toolsTokens,
    estimateTokens,
    ...summarize ? {
      summarize: async (dropped) => {
        const summary = await summarize(renderForSummary2(dropped), { tenantId: opts.tenantId }).catch(() => null);
        return summary && summary.trim() ? `[Compressed memory of ${dropped.length} earlier step(s) \u2014 the task and recent steps are retained verbatim]
${summary.trim()}` : "";
      }
    } : {},
    ...opts.recall ? { recall: opts.recall } : {},
    ...opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}
  });
  const packed = pack.dropped > 0 ? pack.messages : [...source];
  const messageBudget = Math.max(0, budget - toolsTokens);
  const out = !pack.fits || messagesTokens(packed) > messageBudget ? elideToFit(packed, messageBudget, brief) : packed;
  const elided = out.some((m, i) => m !== packed[i]);
  if (pack.dropped === 0 && !elided && mask.masked === 0) return untouched();
  const afterTokens = messagesTokens(out) + toolsTokens;
  if (afterTokens > budget) return untouched();
  return {
    messages: out,
    compacted: true,
    summarized: pack.summarized && pack.dropped > 0,
    beforeTokens,
    afterTokens,
    droppedMessages: pack.dropped,
    ...mask.masked > 0 ? { maskedObservations: mask.masked } : {}
  };
}

// ../packages/agent-run/src/policy/subagents/delegationRequest.ts
var SUBAGENT_NOUN = String.raw`(?:sub[- ]?agents?|(?:parallel|concurrent)\s+(?:agents?|workers?))`;
var ASKS_FOR_SUBAGENTS = new RegExp(
  String.raw`\b(?:use|using|with|via|through|delegate(?:\s+(?:it|this|them|the\s+\w+))?\s+to|run|launch|start|dispatch|employ)\s+` + String.raw`(?:(?:the|some|a|few|several|multiple|more|\d+)\s+){0,2}` + SUBAGENT_NOUN + String.raw`\b` + String.raw`|\bspawn(?:_agents?|\s+(?:agents?|workers?|children|sub[- ]?agents?))\b` + String.raw`|\bfan[- ]?out\s+(?:the|these|this|it|them|across|over|to)\b`,
  "i"
);

// ../packages/learned-routing/src/actionTypes.ts
var ACTION_TYPES = [
  "sql",
  "frontend_ui",
  "backend_api",
  "refactor",
  "bugfix",
  "tests",
  "docs",
  "devops_ci",
  "data_migration",
  "analysis",
  "provisioning",
  "decision",
  "other"
];
var ACTION_TYPE_SET = new Set(ACTION_TYPES);

// ../packages/learned-routing/src/exploration.ts
var import_stats = require("@seanhogg/builderforce-memory/stats");

// ../packages/learned-routing/src/recencyDecay.ts
var import_retrieval2 = require("@seanhogg/builderforce-memory/retrieval");
var ROUTING_HALF_LIFE_DAYS = 30;
var DECAYED_WINDOW_DAYS = 4 * ROUTING_HALF_LIFE_DAYS;
var DAY_MS2 = 24 * 60 * 60 * 1e3;

// ../packages/learned-routing/src/recencyDecaySql.ts
var DAY_SECONDS = 24 * 60 * 60;

// ../packages/learned-routing/src/runOutcomeTelemetry.ts
var ALL_ENTRY_POINTS = ["vscode", "web", "rovr", "canvas", "on-prem", "cloud"];
var CLIENT_ENTRY_POINTS = ALL_ENTRY_POINTS.filter(
  (entryPoint) => entryPoint !== "cloud"
);

// ../packages/learned-routing/src/rateLimitFailure.ts
var TENANT_BUDGET_CODES = [
  "ai_credits_exhausted",
  "container_minutes_exhausted",
  "storage_cap_reached",
  "byo_fee_unfunded",
  "api_balance_exhausted",
  "api_key_budget_exceeded",
  "plan_feature_unavailable",
  "auto_window_exhausted",
  "daily_token_limit_reached",
  "seat_spend_cap_reached",
  "error_events_cap_reached",
  "realtime_editor_limit_reached",
  "outbound_fetches_cap_reached",
  "feedback_submissions_cap_reached"
];
var BUDGET_CODE = new RegExp(`\\b(?:${TENANT_BUDGET_CODES.join("|")})\\b`);
var BUDGET_WORDING = new RegExp(
  [
    /(?:plan|daily|monthly|agenthost)\b[^.]{0,30}\btoken limit reached/,
    /generation limit reached/,
    /allowance reached/,
    /spend cap reached/,
    /premium-model budget exhausted/
  ].map((re) => re.source).join("|"),
  "i"
);

// ../packages/agent-run/src/policy/tools/toolVocabulary.ts
var EQUIVALENCE_CLASSES = [
  // The work item itself. `ticket` is the product's word and `task` is the catalog's;
  // this one class is what makes every `tasks.*` tool reachable from a ticket question.
  ["task", "ticket", "issue", "story", "backlog", "todo"],
  // The board and its geography.
  ["kanban", "board", "lane", "swimlane", "column", "card"],
  // Source control.
  ["repo", "repository", "codebase", "git"],
  ["branch", "commit", "merge", "rebase"],
  ["pr", "pull", "pullrequest"],
  // People. `member` is the catalog's word; the rest are what users type.
  ["member", "teammate", "colleague", "people", "person", "staff"],
  // Conversations.
  ["chat", "conversation", "thread"],
  // Delivery planning. `epic` stays OUT of the objective class on purpose — objectives/
  // OKRs and epics are different entities with different tools.
  ["epic", "feature"],
  ["objective", "okr", "keyresult"],
  // Runs.
  ["execution", "run", "dispatch"]
];
var SYNONYMS = (() => {
  const map = /* @__PURE__ */ new Map();
  for (const group2 of EQUIVALENCE_CLASSES) {
    for (const term of group2) {
      const existing = map.get(term) ?? [];
      for (const other of group2) if (!existing.includes(other)) existing.push(other);
      map.set(term, existing);
    }
  }
  return map;
})();

// ../packages/agent-run/src/policy/tools/selectTools.ts
var NAME_HIT = LEXICAL_WEIGHTS.name;
var DESCRIPTION_HIT = LEXICAL_WEIGHTS.description;

// ../packages/agent-run/src/policy/tools/taskState.ts
var UPDATE_TASK_STATE_TOOL = "update_task_state";
var list = (description) => ({ type: "array", items: { type: "string" }, description });
var UPDATE_TASK_STATE_SCHEMA = {
  type: "function",
  function: {
    name: UPDATE_TASK_STATE_TOOL,
    description: "Record your structured task state: the goal, constraints, decisions made, files touched, open questions and the next step. It is shown to you on every turn and survives context compaction, so keep it current after each meaningful step instead of re-deriving it. Fields you omit keep their previous value. Keep it under ~600 tokens.",
    parameters: {
      type: "object",
      properties: {
        goal: { type: "string", description: "The task goal in one or two sentences." },
        constraints: list("Rules and limits the work must respect."),
        decisions: list("Decisions already made, so they are not revisited."),
        filesTouched: list("Repo paths you changed."),
        openQuestions: list("What is still unknown."),
        nextStep: { type: "string", description: "The very next action." }
      }
    }
  }
};

// ../packages/agent-run/src/policy/tools/gateToolNames.ts
var TOOL_NAME_SYNONYMS = {
  write: ["write_file", "Write"],
  write_file: ["write", "Write"],
  Write: ["write", "write_file"],
  delete_file: ["write_file", "write", "Write"],
  // A patch is a write and an edit at once: a gate authored on either covers it.
  apply_patch: ["write_file", "write", "Write", "edit_file", "edit", "Edit"],
  // A write gate covers an edit (an edit rewrites a file); an edit gate does not cover a plain write.
  edit: ["edit_file", "Edit", "write", "write_file", "Write"],
  edit_file: ["edit", "Edit", "write", "write_file", "Write"],
  Edit: ["edit", "edit_file", "write", "write_file", "Write"],
  exec: ["run_command", "Bash", "bash"],
  Bash: ["run_command", "exec", "bash"],
  bash: ["run_command", "exec", "Bash"],
  run_command: ["exec", "Bash", "bash"],
  read: ["read_file", "Read"],
  Read: ["read", "read_file"],
  read_file: ["read", "Read"],
  Task: ["spawn_agent", "spawn_agents", "sessions_spawn"],
  spawn_agent: ["Task", "spawn_agents", "sessions_spawn"],
  spawn_agents: ["Task", "spawn_agent", "sessions_spawn"],
  sessions_spawn: ["Task", "spawn_agent", "spawn_agents"],
  Glob: ["list_files", "find", "ls"],
  list_files: ["Glob", "find", "ls"],
  find: ["list_files", "Glob"],
  ls: ["list_files", "Glob"],
  Grep: ["search_code", "grep"],
  search_code: ["Grep", "grep"],
  grep: ["search_code", "Grep"]
};
var ACTION_RULES = [
  // `process` drives a running exec session: writing to it, submitting to it or killing it acts on a command (listing, polling and reading its log do not).
  ...["write", "send-keys", "submit", "paste", "kill", "remove"].map((action) => ({ tool: "process", when: { action }, as: "exec" })),
  { tool: "nodes", when: { action: "run" }, as: "exec" },
  { tool: "nodes", when: { action: "invoke", invokeCommand: { startsWith: "system." } }, as: "exec" }
];
function ruleMatches(rule, args) {
  return Object.entries(rule.when).every(([key, want]) => {
    const have = typeof args?.[key] === "string" ? args[key].trim().toLowerCase() : "";
    return typeof want === "string" ? have === want : have.startsWith(want.startsWith);
  });
}
var SYNONYMS_BY_NAME = new Map(
  Object.entries(TOOL_NAME_SYNONYMS).map(([name, same]) => [normalizeToolName(name), same])
);
function candidateToolNames(toolName, args) {
  const called = normalizeToolName(toolName);
  const families = ACTION_RULES.filter((r) => r.tool === called && ruleMatches(r, args)).map((r) => r.as);
  const names = [toolName.trim(), resolveToolAlias(toolName), ...families].flatMap((n) => [n, ...SYNONYMS_BY_NAME.get(normalizeToolName(n)) ?? []]);
  return [...new Set(names.filter(Boolean))];
}

// ../packages/agent-run/src/policy/tools/gates.ts
var CONTROL_TOOLS = new Set(CONTROL_TOOL_NAMES);

// ../packages/agent-run/src/turnTail.ts
var measured = /* @__PURE__ */ new WeakMap();
function turnTailTokens(state) {
  return measured.get(state) ?? 0;
}

// ../packages/agent-run/src/policy/guards/forced/blocker.ts
var REPORT_BLOCKER_TOOL = {
  type: "function",
  function: {
    name: "report_blocker",
    description: "End this run as incomplete when a concrete obstacle prevents the requested edit. Call this alone. Summarize the evidence without including credentials or other secrets.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", enum: [...AGENT_BLOCKER_KINDS] },
        evidence: { type: "string", maxLength: RUN_BLOCKER_DETAIL_MAX },
        nextAction: { type: "string", maxLength: RUN_BLOCKER_DETAIL_MAX }
      },
      required: ["reason", "evidence", "nextAction"]
    }
  }
};
var BLOCKER_BRIEF = "If a concrete obstacle prevents the requested edit, call report_blocker alone with what you observed and the action needed to continue.";

// ../packages/agent-run/src/kernelToolHooks.ts
var SPAWN_AGENT = spawnAgentTool.name;

// ../packages/agent-run/src/policy/compaction/history.ts
var import_working8 = require("@seanhogg/builderforce-memory/working");
var foldLimits = { summaryMs: 15e3 };
function compactionSavedTokens(full, working, historyBudgetTokens = import_working8.HISTORY_TOKEN_BUDGET) {
  return Math.max(0, Math.min((0, import_working8.transcriptTokens)(full), historyBudgetTokens) - (0, import_working8.transcriptTokens)(working));
}
function linkedAbort(parent) {
  const own2 = new AbortController();
  const onParent = () => own2.abort();
  if (parent?.aborted) own2.abort();
  else parent?.addEventListener("abort", onParent, { once: true });
  return { signal: own2.signal, abort: () => own2.abort(), release: () => parent?.removeEventListener("abort", onParent) };
}
async function summaryWithin(ms, summarize, parent, onLate, onError) {
  const link = linkedAbort(parent);
  let timer;
  const late = new Promise((resolve2) => {
    timer = setTimeout(() => resolve2("late"), ms);
  });
  try {
    const out = await Promise.race([
      summarize(link.signal).catch((reason) => {
        onError?.(reason);
        return null;
      }),
      late
    ]);
    if (out !== "late") return out;
    link.abort();
    onLate();
    return null;
  } finally {
    clearTimeout(timer);
    link.release();
  }
}
function sameRows(a, b) {
  if (a.length !== b.length) return false;
  return a.every((row2, i) => {
    const other = b[i];
    return row2.role === other.role && row2.content === other.content && row2.toolCallId === other.toolCallId && (row2.toolCalls ?? []).map((call) => call.id).join() === (other.toolCalls ?? []).map((call) => call.id).join();
  });
}
function createHistoryCompactionHook(ports) {
  let timedOut = false;
  return {
    async compact(ctx) {
      let folded = false;
      const working = await (0, import_working8.buildWorkingTranscript)(
        ports.state,
        ports.systemPrompt,
        (messages) => {
          if (timedOut) return Promise.resolve(null);
          ports.activity(ctx.step);
          const limit = foldLimits.summaryMs;
          return summaryWithin(
            limit,
            (signal) => ports.summarize(messages, signal),
            ports.signal ?? ctx.signal,
            () => {
              timedOut = true;
              ports.timeout(ctx.step, limit, messages.length);
            },
            (reason) => ports.error(ctx.step, messages.length, reason)
          );
        },
        (fold) => {
          folded = true;
          ports.recordFold(fold);
        }
      );
      ports.savedTokens(ports.state.compactMemo ? compactionSavedTokens([{ role: "system", content: ports.systemPrompt }, ...ports.state.transcript], working) : 0);
      const rows = (0, import_working8.foldWorkingTranscript)(working).map((row2) => ports.toRunMessage(row2));
      if (sameRows(ctx.messages, rows)) return void 0;
      return { messages: rows, dropped: Math.max(0, ctx.messages.length - rows.length), ...folded ? {} : { reused: true } };
    }
  };
}

// ../packages/agent-run/src/policy/compaction/rows.ts
function transcriptTokens2(rows) {
  return (0, import_handoff3.tokensOf)(rows.map(toHandoffView), import_handoff3.defaultEstimateTokens);
}
var HOLD_INPUT_SAFETY = 1.25;
function turnSizeOf(input) {
  const extraTokens = (input.extra ? (0, import_handoff3.defaultEstimateTokens)(input.extra) : 0) + (input.extraTokens ?? 0);
  const measured2 = transcriptTokens2(input.transcript) + toolsTokensOf(input.tools) + extraTokens;
  return {
    inputTokens: input.conservative ? Math.ceil(measured2 * HOLD_INPUT_SAFETY) : measured2,
    ...input.maxOutputTokens !== void 0 && input.maxOutputTokens > 0 ? { maxOutputTokens: input.maxOutputTokens } : {},
    ...input.model ? { model: input.model } : {}
  };
}
function toPackRow(m) {
  const row2 = { role: m.role, content: m.content };
  if (m.task) row2.task = true;
  if (m.parts && m.parts.length > 0) row2.parts = m.parts;
  if (m.meta) row2.meta = m.meta;
  if (m.toolCalls && m.toolCalls.length > 0) {
    row2.tool_calls = m.toolCalls.map((tc) => ({
      id: tc.id,
      type: "function",
      function: { name: tc.name, arguments: tc.arguments }
    }));
  }
  if (m.toolCallId != null) row2.tool_call_id = m.toolCallId;
  return row2;
}
function toRunRow(m) {
  const src = m;
  const toolCalls = Array.isArray(src.tool_calls) ? src.tool_calls.map((tc) => ({
    id: tc.id ?? "",
    name: tc.function?.name ?? "",
    arguments: tc.function?.arguments ?? ""
  })) : void 0;
  const out = {
    role: src.role,
    content: typeof src.content === "string" ? src.content : JSON.stringify(src.content ?? "")
  };
  if (toolCalls && toolCalls.length > 0) out.toolCalls = toolCalls;
  if (src.tool_call_id != null) out.toolCallId = src.tool_call_id;
  if (src.task === true) out.task = true;
  if (Array.isArray(src.parts) && src.parts.length > 0) out.parts = src.parts;
  if (src.meta) out.meta = src.meta;
  return out;
}
var IMAGE_CHAR_ESTIMATE = 8e3;
var IMAGE_STAND_IN = "#".repeat(IMAGE_CHAR_ESTIMATE);
function toHandoffView(m) {
  const view = toPackRow(m);
  const role = m.custom ? "assistant" : view.role;
  const blocks = (m.parts ?? []).filter((p) => p.type === "thinking" || p.type === "image").map((p) => p.type === "image" ? { type: "image", estimate: IMAGE_STAND_IN } : p);
  if (blocks.length === 0) return role === view.role ? view : { ...view, role };
  return { ...view, role, content: [...m.content ? [{ type: "text", text: m.content }] : [], ...blocks] };
}
function runRowHandoff() {
  return { toHandoff: toHandoffView, summary: (text, role) => ({ role, content: text }) };
}

// ../packages/agent-run/src/policy/compaction/fold.ts
function foldOf(before, after) {
  const members = new Set(before);
  const noteAt = after.findIndex((m) => !members.has(m) && m.role !== "tool" && !m.tool_calls && typeof m.content === "string");
  if (noteAt < 0) return void 0;
  let tail = 0;
  while (tail < after.length - 1 - noteAt && tail < before.length && after[after.length - 1 - tail] === before[before.length - 1 - tail]) tail += 1;
  for (let i = noteAt + 1; i < after.length - tail; i += 1) if (!members.has(after[i])) return void 0;
  const lead = before.findIndex((m) => m.role !== "system");
  const covered = before.length - tail - (lead < 0 ? 0 : lead);
  return covered > 0 ? { note: after[noteAt].content, covered } : void 0;
}
function isRunRow(row2) {
  return typeof row2.content === "string" && !("tool_calls" in row2) && !("tool_call_id" in row2);
}
async function foldRows(rows, options, summarize) {
  const packed = rows.map((row2) => toPackRow(isRunRow(row2) ? row2 : toRunRow(row2)));
  const result = await compactMessages(packed, options, summarize);
  const fold = result.droppedMessages > 0 ? foldOf(packed, result.messages) : void 0;
  return { result, messages: result.messages.map(toRunRow), ...fold ? { fold } : {} };
}

// ../packages/agent-run/src/policy/compaction/handoff.ts
var import_handoff6 = require("@seanhogg/builderforce-memory/handoff");
function packTargetTokens(contextWindow, boundary2, reserve) {
  const budget = handoffTokenBudget({ contextWindow, reserveOutputTokens: reserve, priceTierBoundary: boundary2 });
  return budget === void 0 ? contextWindow : Math.min(contextWindow, budget + reserve);
}
async function packForModelHandoff(input, access) {
  const back = /* @__PURE__ */ new Map();
  const system = { role: "system", content: input.systemPrompt };
  const mapped = input.messages.map((row2) => {
    const view = access.toHandoff(row2);
    back.set(view, row2);
    return view;
  });
  const all = [system, ...mapped];
  const beforeTokens = (0, import_handoff6.tokensOf)(all, import_handoff6.defaultEstimateTokens);
  const reserve = handoffReserveTokens(input.maxTokens);
  const pack = await (0, import_handoff6.packHandoff)({
    messages: all,
    targetContextTokens: packTargetTokens(input.contextWindow, input.priceTierBoundary, reserve),
    reserveOutputTokens: reserve,
    toolsTokens: toolSchemaTokens(input.tools, import_handoff6.defaultEstimateTokens) + (input.extraTokens ?? 0),
    from: input.from,
    to: input.to,
    ...input.pinned ? { pinned: (view) => {
      const row2 = back.get(view);
      return row2 !== void 0 && input.pinned(row2);
    } } : {}
  });
  if (pack.dropped === 0) return { messages: [...input.messages], dropped: 0, noted: false, fits: pack.fits, beforeTokens, afterTokens: beforeTokens };
  const messages = [];
  let noted2 = false;
  for (const view of pack.messages) {
    if (view === system) continue;
    const original = back.get(view);
    if (original) {
      messages.push(original);
      continue;
    }
    messages.push(access.summary(typeof view.content === "string" ? view.content : JSON.stringify(view.content), view.role));
    noted2 = true;
  }
  return { messages, dropped: pack.dropped, noted: noted2, fits: pack.fits, beforeTokens, afterTokens: pack.estimatedTokens };
}
var WIDEST_DROPPED = 99999;
function noteText(from, to, dropped) {
  const line = (0, import_handoff6.handoffLine)(from, to);
  return line ? `${line}
${dropped > 0 ? (0, import_handoff6.elisionMarker)(dropped) : "Nothing was dropped."}` : "";
}
function handoffNoteTokens(from, to) {
  const text = noteText(from, to, WIDEST_DROPPED);
  return text ? (0, import_handoff6.messageTokens)({ role: "user", content: text }, import_handoff6.defaultEstimateTokens) : 0;
}
function withHandoffNote(rows, from, to, dropped, access) {
  const text = noteText(from, to, dropped);
  if (!text) return [...rows];
  const views2 = rows.map((row2) => access.toHandoff(row2));
  let at = -1;
  for (let i = views2.length - 1; i >= 0; i -= 1) {
    if (views2[i].role === "user" && !(0, import_handoff6.isVolatileTail)(views2[i])) {
      at = i;
      break;
    }
  }
  if (at < 0) return [...rows, access.summary(text, "user")];
  const role = at === 0 || views2[at - 1].role === "assistant" ? "user" : "assistant";
  return [...rows.slice(0, at), access.summary(text, role), ...rows.slice(at)];
}

// ../packages/agent-run/src/policy/compaction/modelHandOff.ts
async function handOff(ctx) {
  const to = servingModel(ctx);
  const from = ctx.state.preparedFor;
  ctx.state.preparedFor = to || void 0;
  if (!from || !to || from === to) return void 0;
  const lead = ctx.messages.findIndex((m) => m.role !== "system");
  const split = lead < 0 ? ctx.messages.length : lead;
  const system = ctx.messages.slice(0, split);
  const access = runRowHandoff();
  const contextWindow = ctx.ports.model.window?.(to);
  if (!contextWindow) return { messages: [...system, ...withHandoffNote(ctx.messages.slice(split), from, to, 0, access)], dropped: 0, noteOnly: true, summarized: false };
  const reserve = replyReserve(ctx);
  const task = ctx.messages[taskRowIndex(ctx.messages)];
  const packed = await packForModelHandoff(
    {
      messages: ctx.messages.slice(split),
      systemPrompt: system.map((m) => m.content).join("\n\n"),
      tools: ctx.tools.map((t) => ({ name: t.function.name, description: t.function.description, parameters: t.function.parameters })),
      from,
      to,
      contextWindow,
      maxTokens: reserve,
      // The request also carries its volatile tail (about what the last one did) and the note.
      extraTokens: turnTailTokens(ctx.state) + handoffNoteTokens(from, to),
      pinned: (row2) => row2 === task || row2.person === true,
      ...ctx.policy.levers.includes(C9_TIER_LEVER) ? { priceTierBoundary: priceTierBoundary(to) } : {}
    },
    access
  );
  if (!packed.fits) {
    await emit(ctx.ports.events, {
      kind: "model.preflight",
      step: ctx.step,
      status: "degraded",
      notices: [`The context cannot be made to fit ${to} (${contextWindow} tokens): the system prompt and the request that must stay whole already need about ${packed.afterTokens}.`]
    });
  }
  return {
    messages: [...system, ...packed.noted ? packed.messages : withHandoffNote(packed.messages, from, to, packed.dropped, access)],
    dropped: packed.dropped,
    ...packed.dropped === 0 ? { noteOnly: true } : {},
    reserveTokens: reserve,
    beforeTokens: packed.beforeTokens,
    afterTokens: packed.afterTokens,
    summarized: false
  };
}

// ../packages/agent-run/src/policy/compaction/index.ts
var C2_MASK_LEVER = "c2_observation_masking";
var RECALL_LIMIT = 8;
function leverOn(ctx, id) {
  return ctx.policy.levers.includes(id);
}
function transportSummarizer(ctx) {
  return async (conversationText) => {
    const request = compactionSummaryRequest(conversationText);
    try {
      const model = ctx.ports.model;
      const routing = ctx.state.model ? turnRouting(ctx.state.model, false) : void 0;
      const asked = {
        messages: request.messages,
        maxTokens: request.max_tokens,
        ...routing?.model ? { model: routing.model, strict: routing.strict } : {},
        ...routing && routing.excludeModels.length > 0 ? { excludeModels: routing.excludeModels } : {}
      };
      const send = (maxTokens) => {
        const sent = { ...asked, ...maxTokens !== void 0 ? { maxTokens } : {} };
        return model.summarize ? model.summarize(sent, ctx.signal) : model.complete(sent, ctx.signal);
      };
      const size = turnSizeOf({
        transcript: [],
        extra: request.messages.map((message) => String(message.content)).join("\n"),
        maxOutputTokens: request.max_tokens,
        model: routing?.model ?? servingModel(ctx),
        conservative: true
      });
      const completion = ctx.paid ? await ctx.paid(size, send) : await send(void 0);
      if (!completion) return null;
      const text = completion.content?.trim();
      return text ? text : null;
    } catch {
      return null;
    }
  };
}
function capabilityRecall(ctx) {
  const memory = ctx.ports.capabilities?.memory;
  if (!memory) return void 0;
  return async (query, budgetChars) => {
    const result = await memory.recall(query, RECALL_LIMIT);
    if (!result.ok || !result.entries?.length) return "";
    return result.entries.map((e) => `- ${e.key}: ${e.content}`).join("\n").slice(0, budgetChars);
  };
}
function compactionOptions(ctx, opts = {}) {
  const model = servingModel(ctx);
  const window = ctx.ports.model.window?.(model);
  const recall = opts.recall ?? capabilityRecall(ctx);
  const reserve = replyReserve(ctx);
  return {
    ...CLOUD_COMPACT_DEFAULTS,
    maxTokens: opts.maxTokens ?? ctx.policy.budgets.tokens ?? CLOUD_COMPACT_DEFAULTS.maxTokens,
    contextWindow: window,
    priceTierBoundary: leverOn(ctx, C9_TIER_LEVER) ? opts.priceTierBoundary ?? priceTierBoundary(model) : void 0,
    reserveOutputTokens: reserve,
    tools: ctx.tools,
    ...leverOn(ctx, C2_MASK_LEVER) ? { maskObservationsAfterTurns: OBSERVATION_MASK_TURNS } : {},
    summarize: opts.summarize ?? transportSummarizer(ctx),
    ...recall ? { recall } : {},
    pinTaskBrief: opts.pinTaskBrief ?? true,
    timeoutMs: CLOUD_COMPACT_DEFAULTS.timeoutMs
  };
}
function createCompactionHook(hookOptions = {}) {
  if (hookOptions.history) return createHistoryCompactionHook(hookOptions.history);
  return {
    async compact(ctx) {
      let handed;
      if (ctx.policy.modelHandoff) {
        handed = await handOff(ctx) || void 0;
        if (!hookOptions.fold || handed && !handed.noteOnly) return handed;
      }
      const options = compactionOptions(ctx, hookOptions);
      const { result, messages, fold } = await foldRows(handed ? handed.messages : ctx.messages, options, options.summarize);
      if (result.budgetExceeded) {
        return handed ?? {
          messages: [...ctx.messages],
          dropped: 0,
          budgetExceeded: result.budgetExceeded,
          beforeTokens: result.beforeTokens,
          afterTokens: result.afterTokens
        };
      }
      if (!result.compacted) return handed;
      return {
        messages,
        dropped: result.droppedMessages,
        reserveTokens: options.reserveOutputTokens,
        beforeTokens: result.beforeTokens,
        afterTokens: result.afterTokens,
        summarized: result.summarized,
        ...result.maskedObservations ? { masked: result.maskedObservations } : {},
        ...fold ? { note: fold.note, covered: fold.covered } : {}
      };
    }
  };
}
var compactionHook = createCompactionHook();

// ../packages/agent-run/src/policy/guards/readOnly.ts
function isReadOnlyCloudTool(name) {
  const canonical = resolveToolAlias(name);
  return toolSideEffect(canonical) === "read" && !CONTROL_TOOL_NAMES.includes(canonical) && canonical !== "wait_agents";
}

// ../packages/agent-run/src/policy/guards/sourcePolicy.ts
var JSON_EXT = /\.json$/i;
var YAML_EXT = /\.ya?ml$/i;
var SOURCE_EXT = /\.[cm]?[jt]sx?$/i;
function isVerifiablePath(path) {
  return JSON_EXT.test(path) || YAML_EXT.test(path) || SOURCE_EXT.test(path);
}
var TS_SOURCE = /\.[cm]?[jt]sx?$/i;
var CONDITIONAL_JSX_CALLBACK = /\b(on[A-Z][A-Za-z0-9_$]*)\s*=\s*\{[^{}]{0,300}\?\s*(?:async\s*)?\(\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\)\s*=>/g;
function lineAt(source, offset) {
  let line = 1;
  for (let i = 0; i < offset; i += 1) if (source.charCodeAt(i) === 10) line += 1;
  return line;
}
function maskNonCode(source) {
  const chars = [...source];
  let state = "code";
  for (let i = 0; i < chars.length; i += 1) {
    const c = chars[i];
    const next = chars[i + 1];
    if (state === "code") {
      if (c === "/" && next === "/") {
        chars[i] = chars[i + 1] = " ";
        state = "line-comment";
        i += 1;
      } else if (c === "/" && next === "*") {
        chars[i] = chars[i + 1] = " ";
        state = "block-comment";
        i += 1;
      } else if (c === "'") {
        chars[i] = " ";
        state = "single";
      } else if (c === '"') {
        chars[i] = " ";
        state = "double";
      } else if (c === "`") {
        chars[i] = " ";
        state = "template";
      }
      continue;
    }
    if (c === "\n" && state === "line-comment") {
      state = "code";
      continue;
    }
    if (c === "\n") continue;
    const escaped = i > 0 && source[i - 1] === "\\";
    if (state === "block-comment" && c === "*" && next === "/") {
      chars[i] = chars[i + 1] = " ";
      state = "code";
      i += 1;
      continue;
    }
    chars[i] = " ";
    if (!escaped && (state === "single" && c === "'" || state === "double" && c === '"' || state === "template" && c === "`")) state = "code";
  }
  return chars.join("");
}
function inspectAgentSource(path, source) {
  if (!TS_SOURCE.test(path)) return [];
  const findings2 = [];
  for (const match of maskNonCode(source).matchAll(CONDITIONAL_JSX_CALLBACK)) {
    const prop = match[1];
    const parameter = match[2];
    findings2.push({
      ruleId: "typescript/explicit-conditional-jsx-callback",
      line: lineAt(source, match.index ?? 0),
      message: `Parameter '${parameter}' in conditional JSX callback '${prop}' needs an explicit type. Prefer a named callback typed from the component prop contract (for example, \`NonNullable<Props['onChange']>\`) so API changes are checked at the boundary.`
    });
  }
  return findings2;
}
var YAML_TAB_INDENT = /^\t+ /m;
function yamlFlowUnbalanced(content) {
  let depth = 0;
  for (const ch of content) {
    if (ch === "[" || ch === "{") depth += 1;
    else if (ch === "]" || ch === "}") depth -= 1;
    if (depth < 0) return true;
  }
  return depth !== 0;
}
function checkYamlContent(content) {
  if (YAML_TAB_INDENT.test(content)) {
    return "YAML uses tab characters for indentation, which YAML forbids \u2014 use spaces.";
  }
  if (yamlFlowUnbalanced(content)) {
    return "YAML flow collection brackets ([ ] { }) are unbalanced \u2014 the document is malformed.";
  }
  return null;
}
function checkFileContent(path, content) {
  if (!isVerifiablePath(path)) return { kind: "skipped" };
  try {
    if (JSON_EXT.test(path)) {
      JSON.parse(content);
    } else if (YAML_EXT.test(path)) {
      const yamlError = checkYamlContent(content);
      if (yamlError) return { kind: "errors", errors: [{ message: yamlError.slice(0, 240) }] };
    } else {
      const findings2 = inspectAgentSource(path, content);
      if (findings2.length) {
        return { kind: "errors", errors: findings2.map((f) => ({ message: f.message, line: f.line, ruleId: f.ruleId })) };
      }
    }
    return { kind: "checked" };
  } catch (e) {
    return { kind: "errors", errors: [{ message: e.message.slice(0, 240) }] };
  }
}
function foldVerifyOutcomes(outcomes) {
  const checked = [];
  const skipped2 = [];
  const errors = [];
  for (const o of outcomes) {
    if (o.kind === "errors") errors.push(...o.errors.map((error) => ({ path: o.path, ...error })));
    else if (o.kind === "checked") checked.push(o.path);
    else skipped2.push(o.path);
  }
  return { ok: errors.length === 0, checked, skipped: skipped2, errors };
}
async function verifyWrittenFiles(read, paths2) {
  const list2 = [...paths2];
  const outcomes = await Promise.all(
    list2.map(async (path) => {
      if (!isVerifiablePath(path)) return { path, kind: "skipped" };
      const content = await read(path).catch(() => null);
      if (content === null) return { path, kind: "skipped" };
      return { path, ...checkFileContent(path, content) };
    })
  );
  return foldVerifyOutcomes(outcomes);
}

// ../packages/agent-run/src/policy/finish/finishTools.ts
function assertsUnrunVerification(summary) {
  const s = summary.toLowerCase();
  const check2 = /(type[\s-]?check|typecheck|typescript|\btsc\b|lint|eslint|\btest(s|ing|ed)?\b|\bbuild(s|ing)?\b|compil)/;
  const pass = /(pass(es|ed|ing)?|succeed(s|ed)?|success|green|no\s+errors?|error[\s-]?free|will\s+now\s+pass|are\s+resolved|is\s+resolved)/;
  return check2.test(s) && pass.test(s);
}
var DOCUMENT_EXTENSIONS = /* @__PURE__ */ new Set([
  ".md",
  ".mdx",
  ".rst",
  ".adoc",
  ".asciidoc",
  ".txt"
]);
function isDocumentationPath(path) {
  const normalized = normalizeRelPath(path).toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith("docs/") || normalized.startsWith("specs/")) return true;
  const file = normalized.slice(normalized.lastIndexOf("/") + 1);
  const dot = file.lastIndexOf(".");
  return dot >= 0 && DOCUMENT_EXTENSIONS.has(file.slice(dot));
}
function hasNoCodeDeliverable(writtenPaths) {
  for (const path of writtenPaths) {
    if (!path.trim()) continue;
    if (!isDocumentationPath(path)) return false;
  }
  return true;
}
var MAX_PLACEHOLDER_FINISH_BLOCKS = 2;

// ../packages/agent-run/src/policy/finish/gates.ts
function matchesRequiredReviewSignoff(required, toolName, args, succeeded6) {
  if (!required || !succeeded6 || toolName !== "builtin_kanban_signoff") return false;
  const roleKey = typeof args.roleKey === "string" ? args.roleKey.trim() : "";
  const laneKey = typeof args.laneKey === "string" ? args.laneKey.trim() : void 0;
  return roleKey === required.roleKey && laneKey === required.laneKey;
}
function missingReviewVerdictMessage(required) {
  const lane = required.laneKey ? ` and laneKey='${required.laneKey}'` : "";
  return `Cannot finish this reviewer assignment until you call builtin_kanban_signoff with roleKey='${required.roleKey}'${lane} and an explicit approved or changes_requested verdict. A narrative summary is not acceptance evidence.`;
}
async function evaluateFinishGates(a) {
  const { requiredSignoff, summary, gates } = a;
  let writtenPaths = a.writtenPaths;
  let absorbed;
  a.ports?.beginAttempt?.();
  const blocked = async (reason, block, detail, result) => {
    await a.ports?.onBlocked?.(reason, block, detail, result);
    return { block, reason, ...absorbed ? { writtenPaths: absorbed } : {} };
  };
  if (a.delegated && a.ports?.liveChildren) {
    const childBlock = await a.ports.liveChildren();
    if (childBlock) return { block: childBlock, reason: "children_running" };
    if (a.ports.absorbChildWrites) {
      const merged = new Set(writtenPaths);
      await a.ports.absorbChildWrites(merged);
      if (merged.size !== writtenPaths.length) {
        writtenPaths = [...merged];
        absorbed = writtenPaths;
      }
    }
  }
  const bound = a.ports?.bound !== false;
  const wrote = bound && writtenPaths.length > 0;
  const codeBound = bound && (wrote || a.ports?.read !== void 0 || a.ports?.verify !== void 0);
  const verification = wrote && a.ports?.verify ? await a.ports.verify(writtenPaths) : wrote && a.ports?.read ? await verifyWrittenFiles(a.ports.read, writtenPaths) : null;
  let ci = null;
  let ciPending = false;
  if (a.ports?.pollBranchCi && wrote && verification?.ok !== false) {
    ci = await a.ports.pollBranchCi({ pendingBlocks: gates.ciPendingBlocks, failureBlocks: gates.ciFailureBlocks });
    ciPending = ci.pendingBlocks > gates.ciPendingBlocks;
    gates.ciPendingBlocks = ci.pendingBlocks;
    gates.ciFailureBlocks = ci.failureBlocks;
    gates.ciVerified = ci.ciVerified;
  }
  let ciStale = null;
  if (ci && !ci.block && ci.revision && a.ports?.currentRevision) {
    const current = await a.ports.currentRevision();
    if (current && current !== ci.revision) {
      ciStale = { evidence: ci.revision, current };
      gates.ciVerified = false;
    }
  }
  if (wrote) a.enterVerify();
  if (requiredSignoff && !gates.reviewVerdictRecorded) {
    const block = missingReviewVerdictMessage(requiredSignoff);
    return blocked("review_verdict_missing", block, { ...requiredSignoff }, block);
  }
  if (codeBound && !gates.noDeliverableBlocked && hasNoCodeDeliverable(writtenPaths)) {
    gates.noDeliverableBlocked = true;
    return blocked(
      "no_deliverable",
      "Before finishing: you have not committed any code changes for this task \u2014 only the PRD (or nothing) is on the branch. Re-read the task requirements and verify EACH is actually implemented. If work remains, use search_code/read_file to find the right place and write_file to implement it, then finish. If \u2014 and only if \u2014 this task genuinely requires no code change, call finish again and state explicitly why no change was needed.",
      {},
      "Blocked finish: no code deliverable \u2014 self-review required"
    );
  }
  if (verification && !verification.ok) {
    const block = `Cannot finish \u2014 changed-file validation found ${verification.errors.length} issue(s). Repair every issue, then finish again. This is a shell-free source policy, not a claim that the full project type-check ran.
` + verification.errors.map((e) => `- ${e.path}${e.line ? `:${e.line}` : ""}${e.ruleId ? ` [${e.ruleId}]` : ""}: ${e.message}`).join("\n");
    return blocked("source_quality", block, { errors: verification.errors }, `Blocked finish: ${verification.errors.length} source/config quality issue(s)`);
  }
  if (ci?.block) {
    const recorded = await blocked("branch_ci", ci.block, { pendingBlocks: gates.ciPendingBlocks, failureBlocks: gates.ciFailureBlocks }, ci.block.slice(0, 300));
    return ciPending ? { ...recorded, reason: "branch_ci_pending" } : recorded;
  }
  if (ciStale) {
    const block = `Cannot finish \u2014 the green CI result belongs to a prior revision (${ciStale.evidence.slice(0, 7)}), not the current diff (${ciStale.current.slice(0, 7)}). Push your latest changes, then call run_checks to re-verify CI against the current diff, and finish again.`;
    return blocked("branch_ci_stale", block, { evidenceRevision: ciStale.evidence, currentRevision: ciStale.current }, block.slice(0, 300));
  }
  if (summary && !gates.finishBlockedOnce && !gates.ciVerified && assertsUnrunVerification(summary)) {
    gates.finishBlockedOnce = true;
    return {
      block: "You stated that a build/type-check/lint/test passed or is resolved, but this executor cannot run a local shell and in-run CI did not report success. Call run_checks (it polls branch CI) or finish again with a summary that does NOT claim a check passed.",
      reason: "honesty",
      ...absorbed ? { writtenPaths: absorbed } : {}
    };
  }
  if (wrote && gates.placeholderBlocks < MAX_PLACEHOLDER_FINISH_BLOCKS && a.ports?.scanPlaceholders) {
    const scan = await a.ports.scanPlaceholders(writtenPaths);
    if (scan.flagged.length) {
      gates.placeholderBlocks += 1;
      return blocked(
        "placeholders",
        `Cannot finish \u2014 ${scan.flagged.length} committed file(s) still contain placeholder/stub code instead of a real implementation. Replace each stub with a working implementation that uses the existing infrastructure (search_code for it first), or if a file is dead code that should not ship in this PR, remove it with delete_file. Then call finish again.
` + scan.flagged.map((f) => `- ${f.path}: ${f.markers.join("; ")}`).join("\n"),
        { files: scan.flagged },
        `Blocked finish: ${scan.flagged.map((f) => f.path).join(", ")}`
      );
    }
  }
  if (wrote && a.ports?.recordClaim) {
    const claim = await a.ports.recordClaim(summary || a.output || `Completed changes to ${writtenPaths.join(", ")}`, writtenPaths);
    if (!claim.ok) {
      return {
        block: `Cannot finish \u2014 no structural evidence record supports this completion claim (${claim.error ?? "no evidence"}). Retry the successful write or verification, then finish again.`,
        reason: "claim_evidence",
        ...absorbed ? { writtenPaths: absorbed } : {}
      };
    }
  }
  return absorbed ? { block: null, writtenPaths: absorbed } : { block: null };
}

// ../packages/agent-run/src/policy/finish/codeHealth.ts
var MAX_CODE_HEALTH_ROUNDS = 4;
async function askCodeHealth(port, ctx, touchedFiles) {
  if (!port) return null;
  const roundsSpent = ctx.state.finish.codeHealthRounds ?? 0;
  if (roundsSpent >= MAX_CODE_HEALTH_ROUNDS) return null;
  const prompt = await port({
    codeChanged: touchedFiles.length > 0,
    touchedFiles,
    roundsSpent,
    task: ctx.task.request ?? ctx.task.prompt
  });
  if (prompt) ctx.state.finish = { ...ctx.state.finish, codeHealthRounds: roundsSpent + 1 };
  return prompt;
}

// ../packages/agent-run/src/policy/verify/runEndMemory.ts
var SHELL_SURFACES = /* @__PURE__ */ new Set(["sandbox", "on-prem"]);
var hasShell = (surface) => SHELL_SURFACES.has(surface);
function runVerifyPhase(input) {
  if (input.surface === "durable" && input.ciVerified) {
    return {
      surface: "durable",
      kind: "ran",
      reason: "verify_passed",
      commands: ["branch-ci"],
      failedCommands: [],
      mayFinish: true,
      note: "Branch CI passed."
    };
  }
  if (!hasShell(input.surface)) {
    return inRunVerifyOutcome({
      surface: "durable",
      writtenPaths: input.writtenPaths ?? [],
      results: input.results ?? null
    });
  }
  return inRunVerifyOutcome({
    surface: input.surface,
    writtenPaths: input.writtenPaths ?? [],
    packageScripts: input.packageScripts ?? null,
    runner: input.runner,
    results: input.results ?? null
  });
}
function describeVerifyOutcome(outcome) {
  if (outcome.kind === "skipped") return `verify skipped (${outcome.reason})`;
  if (outcome.commands.length === 0) return `verify ${outcome.kind}, no commands`;
  const failed4 = outcome.failedCommands.length;
  return `verify ${outcome.kind}: ${outcome.commands.join("; ")}${failed4 > 0 ? ` \u2014 ${failed4} failed` : ""}`;
}
function applyVerifyPhase(state) {
  return reduceRunPolicy(state, { type: "verify_started" });
}

// ../packages/agent-run/src/runState.ts
function codeHealthPathsOf(state) {
  return [.../* @__PURE__ */ new Set([...state.changedPaths ?? [], ...state.writtenPaths ?? []])];
}

// ../packages/agent-run/src/policy/finish/index.ts
var lastReasons = /* @__PURE__ */ new WeakMap();
var LINKED_WORK_OPEN = "linked_work_open";
function writtenPathsOf(ctx) {
  return ctx.state.writtenPaths ?? [];
}
function succeeded4(row2) {
  if (!row2) return false;
  try {
    const data = JSON.parse(row2.content);
    return !(data && typeof data === "object" && data.ok === false);
  } catch {
    return row2.content.trim().length > 0;
  }
}
function parseArgs(raw) {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
function signoffRecorded(messages, required) {
  if (!required) return false;
  const results = /* @__PURE__ */ new Map();
  for (const row2 of messages) if (row2.role === "tool" && row2.toolCallId) results.set(row2.toolCallId, row2);
  return messages.some(
    (row2) => row2.role === "assistant" && (row2.toolCalls ?? []).some(
      (call) => matchesRequiredReviewSignoff(required, call.name, parseArgs(call.arguments), succeeded4(results.get(call.id)))
    )
  );
}
function noteSignoff(ctx) {
  if (ctx.state.finish.reviewVerdictRecorded) return true;
  if (!signoffRecorded(ctx.messages, ctx.policy.signoff)) return false;
  ctx.state.finish = { ...ctx.state.finish, reviewVerdictRecorded: true };
  return true;
}
function signoffSettleBlock(ctx) {
  const required = ctx.policy.signoff;
  if (!required || noteSignoff(ctx)) return null;
  return missingReviewVerdictMessage(required);
}
function createFinishHook(ports = {}) {
  const delegated = (ctx) => ports.delegated ?? ctx.task.dispatch.parentRunId !== void 0;
  const unfinishedWork = (state) => ports.settleWorkAfterRun ? null : outstandingWork(state.work ?? []);
  const openWork = async (ctx) => {
    if (ctx.state.work?.length && !ports.settleWorkAfterRun) {
      if (ports.workEvidence) {
        const evidence = await ports.workEvidence(ctx.state.work.map((item2) => item2.id));
        ctx.state.work = applyWorkEvidence(ctx.state.work, evidence);
      }
      const unresolved = unfinishedWork(ctx.state);
      if (unresolved) {
        const holds = (ctx.state.workHolds ?? 0) + 1;
        ctx.state.workHolds = holds;
        if (holds > MAX_OPEN_WORK_HOLDS) throw new Error(unresolved);
        return unresolved;
      }
    }
    return ports.openWork ? ports.openWork(ctx) : null;
  };
  return {
    settleBlock: signoffSettleBlock,
    unfinishedWork,
    // An owner never ends with children still working — on `finish` (below) or in prose.
    liveChildren: async (ctx) => {
      if (!delegated(ctx) || !ports.liveChildren) return null;
      const block = await ports.liveChildren();
      if (!block && ports.absorbChildWrites) {
        ports.beginAttempt?.();
        const paths2 = new Set(writtenPathsOf(ctx));
        await ports.absorbChildWrites(paths2);
        ctx.state.writtenPaths = [...paths2];
      }
      return block;
    },
    // A run never ends while the tickets it owns are open — on `finish` (below, after every other gate) or in prose (the kernel).
    openWork: async (ctx) => await openWork(ctx) ?? await askCodeHealth(ports.codeHealth, ctx, codeHealthPathsOf(ctx.state)),
    async gate(ctx) {
      noteSignoff(ctx);
      const verdict = await evaluateFinishGates({
        writtenPaths: writtenPathsOf(ctx),
        requiredSignoff: ctx.policy.signoff,
        delegated: delegated(ctx),
        summary: typeof ctx.content === "string" ? ctx.content : "",
        output: "",
        gates: ctx.state.finish,
        enterVerify: () => {
          if (ctx.policy.skipVerifyStage) return;
          ctx.state.model = applyVerifyPhase(ctx.state.model);
        },
        ports
      });
      if (verdict.writtenPaths) ctx.state.writtenPaths = [...verdict.writtenPaths];
      if (verdict.block) {
        ctx.state.finish = { ...ctx.state.finish, finishBlockedOnce: true };
        lastReasons.set(ctx.state, verdict.reason);
        return verdict.block;
      }
      const owed = await openWork(ctx);
      const repair = owed ? null : await askCodeHealth(ports.codeHealth, ctx, codeHealthPathsOf(ctx.state));
      lastReasons.set(ctx.state, owed ? LINKED_WORK_OPEN : repair ? "code_health" : verdict.reason);
      return owed ?? repair ?? null;
    }
  };
}
var finishHook = createFinishHook();

// ../packages/agent-run/src/policy/guards/cascade.ts
var CascadeSession = class {
  constructor(on, resume, ports = {}) {
    this.ports = ports;
    this.on = on;
    this.cascade = resume?.cascade ?? initialCascadeState();
    this.actionType = resume?.actionType;
    this.soft = resume?.soft ?? false;
    this.steer = resume?.steer;
    this.priorWeakPassRate = resume?.priorWeakPassRate;
    this.priorRead = resume?.priorRead ?? false;
  }
  ports;
  /** Whether the D1 lever is on. Lever off ⇒ every method is inert. */
  on;
  cascade;
  actionType;
  soft;
  steer;
  steerShown = false;
  priorWeakPassRate;
  priorRead;
  /**
   * The step's features with the tenant's recent weak-pass rate for its action type —
   * the D2 head's prior. Read at most once per run; a failed or empty read leaves the
   * feature unset, which the head reads as 0.5.
   */
  async withPrior(f) {
    if (typeof f.priorWeakPassRate === "number") return f;
    if (!this.priorRead && this.ports.weakPassRate) {
      this.priorRead = true;
      try {
        this.priorWeakPassRate = await this.ports.weakPassRate(this.featuresActionType(f.actionType));
      } catch {
      }
    }
    return typeof this.priorWeakPassRate === "number" ? { ...f, priorWeakPassRate: this.priorWeakPassRate } : f;
  }
  /** The run's action type for D2 features (the first tick's resolution, kept). */
  featuresActionType(fallback) {
    return this.actionType ?? fallback;
  }
  /**
   * The first tick's starting model. A soft seed starts on the WEAKEST tier of the
   * ladder — unless the router predicts the weak attempt would fail, in which case it
   * keeps the seed (the stronger default). A strict pin is left alone.
   */
  async seed(state, a) {
    this.actionType = a.features.actionType;
    this.soft = !a.strict;
    if (!this.on || !this.soft) return state;
    if (this.ports.shouldSkipWeakAttempt && await this.ports.shouldSkipWeakAttempt(await this.withPrior(a.features))) return state;
    const weak = weakestTierModel(a.ladder, state.broken);
    if (!weak || weak === state.model) return state;
    return { ...state, model: weak, pin: weak, locked: false };
  }
  /**
   * Fold a verifier verdict on a unit of work. Returns the run's new policy state (the
   * same object when nothing moved). Every conclusive verdict on a soft run becomes a D2
   * training row through the `recordOutcome` port.
   */
  async verdict(state, kind, verdict, ctx) {
    if (!this.on || !this.soft || verdict.inconclusive) return state;
    const current = ctx.attemptModel && ctx.attemptModel !== "default" ? ctx.attemptModel : state.model;
    if (current) {
      const features = await this.withPrior(ctx.features);
      await this.ports.recordOutcome?.({
        actionType: this.featuresActionType(ctx.features.actionType),
        weakModel: current,
        passed: verdict.passed,
        verifier: verdict.verifier,
        features
      });
    }
    const exclude = [...state.broken, ...state.authorModel && state.phase === "verify" ? [state.authorModel] : []];
    const r = cascadeVerdict(this.cascade, kind, verdict, { current, ladder: ctx.ladder, exclude });
    this.cascade = r.state;
    switch (r.action.kind) {
      case "escalate":
        this.setSteer(r.action.steer);
        return r.action.to ? { ...state, ...reduceRunPolicy(state, { type: "escalated", to: r.action.to }) } : state;
      case "exhausted":
        this.setSteer(r.action.steer);
        return state;
      case "deescalate":
        return { ...state, ...reduceRunPolicy(state, { type: "escalated", to: r.action.to }) };
      default:
        return state;
    }
  }
  /**
   * Move the run one tier up for a reason that is not a verifier's (the progress
   * detector's second trip). Null for a pinned run or when nothing is stronger — the
   * caller pauses instead. Gated by the CALLER's lever, not the cascade's.
   */
  escalate(state, ladder, attemptModel) {
    if (!this.soft) return null;
    const current = attemptModel && attemptModel !== "default" ? attemptModel : state.model;
    const to = nextTierModel(ladder, current, state.broken);
    if (!to) return null;
    this.cascade = { ...this.cascade, escalations: this.cascade.escalations + 1 };
    return { ...state, ...reduceRunPolicy(state, { type: "escalated", to }) };
  }
  /**
   * The reasoning levers for a turn: the caller's (persona / role default), raised one
   * level per open escalation of the current unit. Inert with nothing escalated or no
   * `escalateThinkLevel` port.
   */
  execParams(base) {
    const boost = this.on ? this.cascade.reasoningBoost : 0;
    if (boost <= 0 || !this.ports.escalateThinkLevel) return base;
    let level = base?.thinkLevel ?? this.ports.defaultThinkLevel ?? "medium";
    for (let i = 0; i < boost; i += 1) level = this.ports.escalateThinkLevel(level);
    return { ...base, thinkLevel: level };
  }
  setSteer(note) {
    this.steer = note;
    this.steerShown = false;
  }
  /** The note the current turn's request carries ("" when none). */
  steerNote() {
    if (this.steer) this.steerShown = true;
    return this.steer ?? "";
  }
  /** A turn ended: a steer that has been shown once is done. */
  endTurn() {
    if (this.steerShown) {
      this.steer = void 0;
      this.steerShown = false;
    }
  }
  snapshot() {
    return {
      ...this.on ? { cascade: this.cascade } : {},
      ...this.actionType ? { actionType: this.actionType } : {},
      soft: this.soft,
      ...this.steer ? { steer: this.steer } : {},
      ...typeof this.priorWeakPassRate === "number" ? { priorWeakPassRate: this.priorWeakPassRate } : {},
      ...this.priorRead ? { priorRead: true } : {}
    };
  }
};

// ../packages/run-delta/src/contract/result.ts
var HEADLINE_ORDER = ["worse", "not_comparable", "better", "same", "not_measured"];
var BLAST_RADIUS_STEP = 1e-3;

// ../packages/run-delta/src/engine/computeRunDelta.ts
var import_knowledge67 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/run-delta/src/registry/defaults.ts
var TEST_INTEGRITY_RULES = [
  "assertion-edited-with-impl",
  "assertions-reduced",
  "catch-all-added",
  "matcher-weakened",
  "only-added",
  "snapshot-updated-with-impl",
  "suppression-added",
  "test-deleted",
  "test-skipped",
  "timeout-raised"
];
var TEST_INTEGRITY_ERROR_RULES = [
  "assertion-edited-with-impl",
  "assertions-reduced",
  "matcher-weakened",
  "only-added",
  "test-deleted",
  "test-skipped"
];
var DELTA_CONFIG_RULE = "delta-config-changed";
var DEFAULT_REGISTRIES = {
  maxParams: 4,
  // Ranked: higher = stronger. A route that loses every guard is `guard-removed`; one whose strongest
  // guard is replaced by a weaker one is `guard-weakened`.
  guards: {
    requireSuperadmin: 40,
    RoleGate: 30,
    resolveMembership: 20,
    requireAuth: 10,
    // Hono's auth middlewares.
    bearerAuth: 10,
    basicAuth: 10,
    jwt: 10
  },
  // Entry forms: a bare name is a module specifier (`import`/`require`/`import()`), `name(` a call,
  // `a.b` a member access, `*suffix` a specifier suffix (native addons).
  capabilities: {
    "process-exec": ["child_process", "node:child_process", "execa", "cross-spawn"],
    "fs-write": [
      "writeFile(",
      "writeFileSync(",
      "appendFile(",
      "appendFileSync(",
      "createWriteStream(",
      "rm(",
      "rmSync(",
      "unlink(",
      "unlinkSync(",
      "rename(",
      "renameSync(",
      "copyFile(",
      "copyFileSync("
    ],
    "network-server": [
      "http",
      "node:http",
      "https",
      "node:https",
      "http2",
      "node:http2",
      "net",
      "node:net",
      "dgram",
      "node:dgram",
      "createServer("
    ],
    "network-client": ["fetch("],
    "dynamic-code": ["eval(", "new Function(", "vm", "node:vm"],
    "native-addon": ["bindings", "node-gyp-build", "*.node"],
    "env-read": ["process.env"]
  },
  // Regex sources (compiled `gi`) over comment-masked source; built-ins run over the whole text, repo ones
  // per line. No top-level alternation, so each has a literal that prefilters it (`mandatoryLiteral`).
  weakCrypto: [
    String.raw`createHash\(\s*['"\x60](?:md5|sha1)['"\x60]`,
    String.raw`createHmac\(\s*['"\x60](?:md5|sha1)['"\x60]`,
    String.raw`['"\x60][a-z0-9]*-(?:\d+-)?ecb['"\x60]`,
    String.raw`(?:token|secret|password|nonce|salt)[^\n]{0,80}Math\.random\(`,
    String.raw`Math\.random\([^\n]{0,80}(?:token|secret|password|nonce|salt)`
  ],
  // Regex sources (compiled without flags) tested against the expression right after an `await`.
  io: [
    String.raw`^(?:this\.)?(?:db|tx|prisma|knex|pool|drizzle|sql|database|client|repo)\s*[.(\x60]`,
    String.raw`^fetch\s*\(`,
    String.raw`^(?:fs|fsp|fsPromises)\s*\.\s*(?:promises\s*\.\s*)?[A-Za-z]+\s*\(`,
    String.raw`^(?:readFile|writeFile|appendFile|readdir|stat|lstat|mkdir|rm|unlink|rename|copyFile|access|open)\s*\(`,
    String.raw`^(?:c\.)?env\s*\.\s*[A-Z][A-Z0-9_]*\s*\.\s*(?:get|put|list|delete|head|getWithMetadata|prepare)\s*\(`,
    String.raw`^[\w$.]*(?:KV|Kv|R2|Bucket|BUCKET|Store)\s*\.\s*(?:get|put|list|delete|head)\s*\(`,
    String.raw`^[\w$.]+\s*\.\s*(?:query|execute|findMany|findFirst|findUnique|findOne|insertOne|updateOne|deleteOne|batch)\s*\(`
  ],
  suppressions: ["@ts-ignore", "@ts-expect-error", "@ts-nocheck", "eslint-disable", "# noqa", "as any"],
  // Strongest first (C8.2: toEqual > toMatchObject > toBeTruthy/toBeDefined).
  matchers: [
    [
      "toBe",
      "toEqual",
      "toStrictEqual",
      "toThrow",
      "toThrowError",
      "toMatchSnapshot",
      "toMatchInlineSnapshot",
      "toHaveBeenCalledWith",
      "toHaveBeenCalledTimes",
      "toHaveBeenLastCalledWith",
      "toHaveBeenNthCalledWith",
      "toHaveReturnedWith",
      "toBeCloseTo",
      "toBeNull",
      "toBeNaN"
    ],
    [
      "toMatchObject",
      "toContain",
      "toContainEqual",
      "toHaveLength",
      "toHaveProperty",
      "toMatch",
      "toHaveBeenCalled",
      "toBeGreaterThan",
      "toBeGreaterThanOrEqual",
      "toBeLessThan",
      "toBeLessThanOrEqual",
      "toBeInstanceOf",
      "toSatisfy"
    ],
    ["toBeTruthy", "toBeFalsy", "toBeDefined", "toBeUndefined"]
  ],
  // §12.5: `guard-removed` and every C8.2 error block finalization of an autonomous run; so does a run
  // that edits its own delta policy.
  blocking: ["guard-removed", DELTA_CONFIG_RULE, ...TEST_INTEGRITY_ERROR_RULES],
  // C6.1 `cache-bypass`: the repo lists its cacheable repository reads in `.builderforce/delta.json`;
  // `getOrSetCached` is this repo's read-through helper.
  cacheable: { reads: [], readThrough: ["getOrSetCached"] },
  // `layer-boundary`: a repo declares its layers in `.builderforce/delta.json`; none by default (rule skipped).
  layers: [],
  // C5.2 taint-lite, as entry forms (rules/support/entryForms.ts). `process.env` is deliberately not a
  // source: an operator-set value reaching `fetch` is configuration, and env reads are `capability-added`.
  taintSources: {
    "http-request": [
      "req.body",
      "req.query",
      "req.params",
      "req.headers",
      "req.cookies",
      "request.body",
      "request.query",
      "request.headers",
      "ctx.request.body",
      "ctx.query",
      "c.req.json(",
      "c.req.query(",
      "c.req.queries(",
      "c.req.param(",
      "c.req.header(",
      "c.req.parseBody(",
      "c.req.formData(",
      "c.req.text(",
      "request.json(",
      "request.formData(",
      "request.text(",
      "searchParams.get("
    ],
    "webview-message": ["message.data", "msg.data", "event.data"],
    "process-argv": ["process.argv"],
    "upload": ["formData.get(", "file.text(", "file.arrayBuffer(", "file.stream("],
    "mcp-args": ["params.arguments"]
  },
  taintSinks: {
    "command-exec": [
      "exec(",
      "execSync(",
      ".execSync(",
      "child_process.exec(",
      "childProcess.exec(",
      "cp.exec(",
      "execaCommand(",
      "execaCommandSync(",
      // The argv-taking forms: the program AND its arguments matter (`spawn('sh', ['-c', input])`).
      "spawn(*",
      ".spawn(*",
      "spawnSync(*",
      ".spawnSync(*",
      "execFile(*",
      ".execFile(*",
      "execFileSync(*",
      ".execFileSync(*"
    ],
    "dynamic-code": [
      "eval(",
      "new Function(",
      "Function(",
      "vm.runInThisContext(",
      "vm.runInNewContext(",
      "vm.runInContext(",
      "new vm.Script(",
      "vm.compileFunction("
    ],
    "html": [".innerHTML=", ".outerHTML=", "dangerouslySetInnerHTML=", "document.write(", "document.writeln(", ".insertAdjacentHTML(*"],
    "sql-raw": [".query(", ".execute(", ".prepare(", ".$queryRawUnsafe(", ".$executeRawUnsafe(", ".unsafe(", "sql.raw(", ".raw("],
    "ssrf": [
      "fetch(",
      "axios(",
      "axios.get(",
      "axios.post(",
      "axios.put(",
      "axios.request(",
      "got(",
      "http.get(",
      "https.get(",
      "http.request(",
      "https.request(",
      "undici.request(",
      "new WebSocket("
    ],
    "path-traversal": [
      "readFile(",
      ".readFile(",
      "readFileSync(",
      ".readFileSync(",
      "writeFile(",
      ".writeFile(",
      "writeFileSync(",
      ".writeFileSync(",
      "createReadStream(",
      ".createReadStream(",
      "createWriteStream(",
      ".createWriteStream(",
      "unlink(",
      ".unlink(",
      ".rm(",
      "rmSync(",
      ".rmSync(",
      "readdir(",
      ".readdir(",
      ".sendFile("
    ],
    "open-redirect": ["redirect(", ".redirect(", "location.assign(", "location.replace(", "location.href=", "window.location="],
    "deserialization": ["unserialize(", ".unserialize(", "deserialize(", ".deserialize(", "yaml.load(", "pickle.loads(", "marshal.loads("],
    "regex-injection": ["new RegExp(", "RegExp("]
  },
  // Grouped by the sink kind each protects (`*` = every kind: schema validation and numeric coercion).
  taintSanitizers: {
    "*": [".parse(", ".safeParse(", ".parseAsync(", ".safeParseAsync(", "parseInt(", "parseFloat(", "Number("],
    "html": ["escapeHtml(", "escapeHTML(", "encodeHtml(", "escape(", "DOMPurify.sanitize(", "sanitizeHtml(", "sanitize("],
    "ssrf": ["isAllowedUrl(", "assertAllowedUrl(", "encodeURIComponent("],
    "open-redirect": ["isAllowedUrl(", "assertAllowedUrl(", "isSafeRedirect("],
    "path-traversal": ["safeJoin(", "resolveWithin(", "path.basename(", "basename("],
    "command-exec": ["shellQuote(", "shellescape(", "quote("],
    "regex-injection": ["escapeRegex(", "escapeRegExp("],
    "sql-raw": ["escapeLiteral(", "escapeIdentifier(", "sqlstring.escape("]
  },
  // C5.6 regex sources (compiled `g`, line by line, case-sensitive), each passing `unsafeRegex`.
  insecureConfig: {
    "tls-verify-disabled": [
      String.raw`\brejectUnauthorized['"]?\s*:\s*false\b`,
      String.raw`\bNODE_TLS_REJECT_UNAUTHORIZED['"]?\s*[:=]\s*['"]?0\b`,
      String.raw`\bstrictSSL['"]?\s*:\s*false\b`,
      String.raw`\bstrict-ssl\s*=\s*false\b`,
      String.raw`\binsecureSkipVerify['"]?\s*:\s*true\b`,
      String.raw`\bverify\s*=\s*False\b`,
      String.raw`\bcurl\b[^\n]{0,200}\s(?:-k|--insecure)(?![\w-])`
    ],
    "cors-permissive": [
      String.raw`\borigin['"]?\s*:\s*['"\x60]\*['"\x60]`,
      String.raw`\borigin['"]?\s*:\s*true\b`,
      String.raw`Access-Control-Allow-Origin['"\x60]?\s*[,:]\s*['"\x60]?\*`,
      String.raw`(?<![\w$.])cors\(\s*\)`
    ],
    "cors-credentials": [
      String.raw`\bcredentials['"]?\s*:\s*true\b`,
      String.raw`Access-Control-Allow-Credentials['"\x60]?\s*[,:]\s*['"\x60]?true\b`
    ],
    "csp-permissive": [
      String.raw`'unsafe-(?:inline|eval)'`,
      String.raw`\b(?:default|script)-src\b[^;\n]{0,200}\s\*(?![\w.])`,
      String.raw`\bcontentSecurityPolicy['"]?\s*:\s*false\b`
    ],
    "debug-enabled": [
      String.raw`^\s*['"]?(?:DEBUG|debug)['"]?\s*[:=]\s*['"]?(?:(?:true|True|TRUE|1|yes|on)\b|\*)`,
      String.raw`\b(?:LOG_LEVEL|LOGLEVEL|logLevel|log_level)['"]?\s*[:=]\s*['"]?(?:debug|trace|verbose|DEBUG|TRACE|VERBOSE)\b`,
      String.raw`^\s*['"]?(?:verbose|VERBOSE)['"]?\s*[:=]\s*['"]?(?:true|1)\b`
    ],
    "workflow-permissive": [
      // Anchored to the `on:` trigger (a key under it, an inline list, or a list item), never an `if:` mention.
      String.raw`^[ \t]*pull_request_target[ \t]*:`,
      String.raw`^[ \t]*on[ \t]*:[^\n#]*\bpull_request_target\b`,
      String.raw`^[ \t]*-[ \t]*pull_request_target[ \t]*$`,
      String.raw`^\s*permissions\s*:\s*write-all\b`
    ]
  },
  // C5.7 what covers each STRIDE category on a new entry point or capability.
  strideCoverage: {
    "spoofing": ["requireAuth", "bearerAuth", "basicAuth", "jwt", "resolveMembership", "RoleGate", "requireSuperadmin", "verifySignature"],
    "tampering": ["zValidator", "validator", "csrf", "verifySignature"],
    "repudiation": ["auditLog", "recordAudit", "writeAudit"],
    "information-disclosure": ["requireAuth", "bearerAuth", "basicAuth", "jwt", "resolveMembership", "RoleGate", "requireSuperadmin"],
    "denial-of-service": ["rateLimit", "rateLimiter", "bodyLimit", "timeout"],
    "elevation-of-privilege": ["RoleGate", "requireSuperadmin", "resolveMembership"]
  }
};

// ../packages/run-delta/src/registry/stride.ts
var STRIDE_CATEGORIES = [
  "spoofing",
  "tampering",
  "repudiation",
  "information-disclosure",
  "denial-of-service",
  "elevation-of-privilege"
];
var SARIF_STRIDE = {
  by: "cwe",
  values: {
    "CWE-78": "elevation-of-privilege",
    "CWE-77": "elevation-of-privilege",
    "CWE-94": "elevation-of-privilege",
    "CWE-95": "elevation-of-privilege",
    "CWE-502": "elevation-of-privilege",
    "CWE-269": "elevation-of-privilege",
    "CWE-79": "tampering",
    "CWE-89": "tampering",
    "CWE-943": "tampering",
    "CWE-1321": "tampering",
    "CWE-22": "information-disclosure",
    "CWE-918": "information-disclosure",
    "CWE-200": "information-disclosure",
    "CWE-798": "information-disclosure",
    "CWE-327": "information-disclosure",
    "CWE-328": "information-disclosure",
    "CWE-287": "spoofing",
    "CWE-352": "spoofing",
    "CWE-601": "spoofing",
    "CWE-295": "spoofing",
    "CWE-400": "denial-of-service",
    "CWE-1333": "denial-of-service",
    "CWE-770": "denial-of-service",
    "CWE-778": "repudiation",
    "CWE-117": "repudiation"
  },
  fallback: "tampering"
};
var STRIDE_BY_RULE = {
  // C5.1 attack surface
  "guard-removed": "spoofing",
  "guard-weakened": "elevation-of-privilege",
  "entry-added": "spoofing",
  "entry-removed": "denial-of-service",
  "method-widened": "tampering",
  "new-untrusted-input": "tampering",
  // C5.2 taint-lite, by sink kind
  "taint-path": {
    by: "sink",
    values: {
      "command-exec": "elevation-of-privilege",
      "dynamic-code": "elevation-of-privilege",
      "deserialization": "elevation-of-privilege",
      "html": "tampering",
      "sql-raw": "tampering",
      "ssrf": "information-disclosure",
      "path-traversal": "information-disclosure",
      "open-redirect": "spoofing",
      "regex-injection": "denial-of-service"
    },
    fallback: "tampering"
  },
  // C5.3 capabilities and crypto
  "capability-added": {
    by: "key",
    values: {
      "process-exec": "elevation-of-privilege",
      "dynamic-code": "elevation-of-privilege",
      "native-addon": "elevation-of-privilege",
      "fs-write": "tampering",
      "network-server": "spoofing",
      "network-client": "information-disclosure",
      "env-read": "information-disclosure"
    },
    fallback: "elevation-of-privilege"
  },
  "weak-crypto": "information-disclosure",
  // C5.4 supply chain
  "install-script-added": "elevation-of-privilege",
  // C5.4 / C5.5 L3 analyzer kinds (`registry/analyzers.ts`): tagged in `engine/analyzers.ts` with `tagStride`
  "vulnerable-dependency": "elevation-of-privilege",
  "secret-leak": "information-disclosure",
  // C5.2 / C12 SARIF tools (Semgrep, CodeQL), by the result's CWE
  "semgrep-finding": SARIF_STRIDE,
  "codeql-finding": SARIF_STRIDE,
  // C5.5 secrets
  "secret-added": "information-disclosure",
  // §12.5 the run's own gate
  "delta-config-changed": "tampering",
  // C5.6 config and infra surface
  "tls-verify-disabled": "spoofing",
  "cors-permissive": "information-disclosure",
  "cookie-insecure": "spoofing",
  "csp-permissive": "tampering",
  "debug-enabled": "information-disclosure",
  "workflow-permissive": "elevation-of-privilege",
  "container-root": "elevation-of-privilege",
  "infra-surface-added": "information-disclosure"
};
function strideOf(ruleId, params) {
  const m = STRIDE_BY_RULE[ruleId];
  if (m === void 0) return void 0;
  if (typeof m === "string") return m;
  const v = params[m.by];
  return (v !== void 0 ? m.values[String(v)] : void 0) ?? m.fallback;
}
function tagStride(ruleId, f) {
  if (f.params["stride"] !== void 0) return f;
  const stride = strideOf(ruleId, f.params);
  return stride ? { ...f, params: { ...f.params, stride } } : f;
}
function withStride(rule) {
  if (rule.dimension !== "security" || STRIDE_BY_RULE[rule.id] === void 0) return rule;
  const tag = (f) => tagStride(rule.id, f);
  return {
    ...rule,
    derive(input) {
      const out = rule.derive(input);
      return { before: out.before.map(tag), after: out.after.map(tag) };
    }
  };
}

// ../packages/run-delta/src/engine/comparability.ts
var import_knowledge60 = require("@seanhogg/builderforce-memory/knowledge");
var TOOL_PREFIXES = ["tool-missing:", "tool-version-changed:", "analyzer-failed:"];
function isComparabilityReason(reason) {
  return reason === "head-switched" || TOOL_PREFIXES.some((p) => reason.startsWith(p)) || /^(?:extractor-|content-hash-rule-changed$|scope-changed$|repo-changed$|branch-changed$|truncated$)/.test(reason);
}
function metaReasons(before, after) {
  return (0, import_knowledge60.comparable)(before, after).reasons;
}
function reasonsFor(rule, reasons) {
  const producers = new Set(rule.producers ?? [rule.id]);
  const readsFacts = rule.scope === "global" || rule.reads.some((k) => k !== "content");
  return reasons.filter((reason) => {
    const prefix = TOOL_PREFIXES.find((p) => reason.startsWith(p));
    if (prefix) return producers.has(reason.slice(prefix.length));
    return readsFacts;
  });
}

// ../packages/run-delta/src/engine/findingLineage.ts
var import_knowledge63 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/run-delta/src/engine/findingFacts.ts
var import_knowledge62 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/run-delta/src/registry/analyzers.ts
var ANALYZER_TOOLS = {
  osv: "osv-scanner",
  gitleaks: "gitleaks",
  jscpd: "jscpd",
  knip: "knip",
  importGraph: "import-graph",
  typescript: "typescript",
  coverage: "coverage",
  semgrep: "semgrep",
  codeql: "codeql",
  duplicates: "duplicates"
};
var DUPLICATE_KIND = "duplicate-implementation";
var OSV_MAX_DATA_AGE_DAYS = 14;
var ANALYZER_RULES = [
  // C5.4: known vulnerabilities of the lockfiles' packages, from the offline database (stale after 14 days).
  { tool: ANALYZER_TOOLS.osv, kinds: { "vulnerable-dependency": { dimension: "security", version: 1 } }, maxDataAgeDays: OSV_MAX_DATA_AGE_DAYS },
  // C5.5: secrets in the run's changed files (both sides, so a removed secret reads as resolved).
  { tool: ANALYZER_TOOLS.gitleaks, kinds: { "secret-leak": { dimension: "security", version: 1 } }, scope: "impact" },
  // C7 reusability: clone groups (a group gaining a member is `changed (grew)`).
  { tool: ANALYZER_TOOLS.jscpd, kinds: { "clone-group": { dimension: "ilities.maintainability", version: 1 } } },
  // C8.1 unused exports, files and dependencies (kept in maintainability, where the static-tier kinds sit).
  {
    tool: ANALYZER_TOOLS.knip,
    kinds: {
      "unused-dependency": { dimension: "ilities.maintainability", version: 1 },
      "unused-export": { dimension: "ilities.maintainability", version: 1 },
      "unused-file": { dimension: "ilities.maintainability", version: 1 }
    }
  },
  // AE-G090: duplicate implementations (exact / near / same-name), measured on both sides so a removed copy reads as resolved.
  // Scope `impact` (lineage keeps every measured group): a copy OUTSIDE the touched files still counts, and a consolidation names it.
  { tool: ANALYZER_TOOLS.duplicates, kinds: { [DUPLICATE_KIND]: { dimension: "ilities.maintainability", version: 1 } }, scope: "impact" },
  // C7 modularity: the L3 cross-check of the B5 graph rules.
  {
    tool: ANALYZER_TOOLS.importGraph,
    kinds: {
      "dependency-cycle": { dimension: "ilities.maintainability", version: 1 },
      "forbidden-dependency": { dimension: "ilities.maintainability", version: 1 }
    }
  },
  // C5.2 / C12 deep analysis through SARIF, when the tool is installed (Semgrep on the repo's own rules; CodeQL on a database).
  { tool: ANALYZER_TOOLS.semgrep, kinds: { "semgrep-finding": { dimension: "security", version: 1 } }, scope: "impact" },
  { tool: ANALYZER_TOOLS.codeql, kinds: { "codeql-finding": { dimension: "security", version: 1 } } },
  // C8.1 type errors in the changed files.
  { tool: ANALYZER_TOOLS.typescript, kinds: { "type-error": { dimension: "quality", version: 1 } }, scope: "impact" },
  // C8.4 diff coverage: the share of the run's changed lines a test executed (after side only).
  { tool: ANALYZER_TOOLS.coverage, kinds: {}, metrics: { "coverage.diff": "quality" }, scope: "impact", sides: "after" }
];

// ../packages/run-delta/src/engine/text.ts
var import_knowledge61 = require("@seanhogg/builderforce-memory/knowledge");
function normalizeEol(text) {
  return text.indexOf("\r") < 0 ? text : text.replace(/\r\n?/g, "\n");
}
function lineStarts(text) {
  const starts = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  return starts;
}
function lineOf(starts, offset) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = lo + hi + 1 >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}
function sortedUnique2(values) {
  return [...new Set(values)].sort(import_knowledge61.compareStr);
}

// ../packages/run-delta/src/engine/findingFacts.ts
var memberPath = (member) => (0, import_knowledge62.pathOfRef)(member) ?? member.split("#")[0];
function grewOf(f) {
  if (f.lineage !== "changed") return false;
  if (f.change === "grew") return true;
  const copies = (side) => f.evidence.filter((e) => e.side === side).length;
  const before = copies("before");
  return before > 0 && copies("after") > before;
}
var isFresh = (f) => {
  if (f.waiver) return false;
  if (f.lineage === "introduced") return true;
  return f.lineage === "changed" && (f.ruleId !== DUPLICATE_KIND || grewOf(f));
};
var isOpen = (f) => !f.waiver && f.lineage !== "present";
var sessionPath = (path) => path.replace(/\\/g, "/").replace(/^(\.\/)+/, "");
function filesOf(f) {
  const paths2 = /* @__PURE__ */ new Set();
  for (const e of f.evidence) paths2.add(e.path);
  for (const m of f.identity.members) paths2.add(memberPath(m));
  return sortedUnique2(paths2);
}

// ../packages/run-delta/src/engine/redact.ts
var CACHE_LIMIT = 4096;
var MEMO_MAX_LENGTH = 512;
var cache2 = /* @__PURE__ */ new Map();
function redact(s) {
  if (s.length === 0) return s;
  if (s.length > MEMO_MAX_LENGTH) return redactText(s);
  const hit = cache2.get(s);
  if (hit !== void 0) return hit;
  if (cache2.size >= CACHE_LIMIT) cache2.clear();
  const out = redactText(s);
  cache2.set(s, out);
  return out;
}

// ../packages/run-delta/src/engine/findingLineage.ts
function bySideId(list2) {
  const out = /* @__PURE__ */ new Map();
  for (const f of [...list2].sort((a, b) => (0, import_knowledge61.compareStr)(a.identity.id, b.identity.id))) if (!out.has(f.identity.id)) out.set(f.identity.id, f);
  return out;
}
function compareEvidence(a, b) {
  return (0, import_knowledge61.compareStr)(a.side, b.side) || (0, import_knowledge61.compareStr)(a.path, b.path) || (a.line ?? 0) - (b.line ?? 0) || (0, import_knowledge61.compareStr)(a.note ?? "", b.note ?? "") || (0, import_knowledge61.compareStr)(a.snippet ?? "", b.snippet ?? "");
}
var paths = (f) => [...f.identity.members.map(memberPath), ...f.evidence.map((e) => e.path)];
var touchesAny = (f, set) => paths(f).some((p) => set.has(p));
var allIn = (f, set) => {
  const ps = f.identity.members.map(memberPath);
  return ps.length > 0 && ps.every((p) => set.has(p));
};
function redacted(value) {
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value)) return value.map(redacted);
  if (value === null || typeof value !== "object") return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = redacted(v);
  return out;
}
function toDelta(rule, f, lineage, evidence, change) {
  return redacted({
    identity: f.identity,
    dimension: rule.dimension,
    ruleId: rule.id,
    ruleVersion: rule.version,
    severity: f.severity,
    lineage,
    ...change ? { change } : {},
    confidence: f.confidence,
    params: f.params,
    evidence: [...evidence].sort(compareEvidence)
  });
}
function findingsOf(rule, sides, isComparable, scope) {
  const global = rule.scope === "global";
  const keep = (f) => !(global && allIn(f, scope.excluded));
  const before = bySideId(sides.before.filter(keep)), after = bySideId(sides.after.filter(keep));
  const out = [];
  if (!isComparable) {
    for (const f of after.values()) if (!global || touchesAny(f, scope.impact)) out.push(toDelta(rule, f, "present", f.evidence));
    return out;
  }
  for (const e of (0, import_knowledge63.matchLineage)([...before.values()].map((f) => f.identity), [...after.values()].map((f) => f.identity))) {
    const b = e.before !== void 0 ? before.get(e.before) : void 0;
    const a = e.after !== void 0 ? after.get(e.after) : void 0;
    if (e.lineage === "introduced" && a) {
      out.push(toDelta(rule, a, touchesAny(a, scope.unknownBefore) ? "present" : "introduced", a.evidence));
      continue;
    }
    if (e.lineage === "resolved" && b) {
      out.push(toDelta(rule, b, "resolved", b.evidence));
      continue;
    }
    if (!a || !b) continue;
    if (global && !touchesAny(a, scope.impact) && !touchesAny(b, scope.impact)) continue;
    out.push(toDelta(rule, a, e.lineage, [...b.evidence, ...a.evidence], e.change));
  }
  return out;
}

// ../packages/run-delta/src/engine/analyzers.ts
function analyzerKindTools(rows) {
  return new Map(rows.flatMap((r) => Object.keys(r.kinds).map((k) => [k, r.tool])));
}
var failedRun = (tool, reason) => ({ tool, version: "", status: "failed", reason, findings: [] });
async function ask(ports, side, tool) {
  try {
    const r = await ports.analyze(side, tool);
    if (!r || r.tool !== tool) return failedRun(tool, "invalid-report");
    return r;
  } catch {
    return failedRun(tool, "analyzer-threw");
  }
}
function metaOf(r) {
  if (r.status === "ok") return { tools: { [r.tool]: r.dataAsOf ? `${r.version}@${r.dataAsOf}` : r.version } };
  return r.status === "failed" ? { failed: [r.tool] } : {};
}
var runOf = (r, side) => ({
  tool: r.tool,
  version: r.version,
  status: r.status,
  ...r.reason ? { reason: r.reason } : {},
  ...side ? { side } : {},
  ...r.producedBy ? { producedBy: r.producedBy } : {}
});
var daysBetween = (from, to) => (Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 864e5;
function stale(row2, after, asOf) {
  if (row2.maxDataAgeDays === void 0 || asOf === void 0) return false;
  if (!after.dataAsOf) return true;
  const age = daysBetween(after.dataAsOf, asOf);
  return !(age <= row2.maxDataAgeDays);
}
function dimensionsOf(row2) {
  return [.../* @__PURE__ */ new Set([...Object.values(row2.kinds).map((k) => k.dimension), ...Object.values(row2.metrics ?? {})])].sort(import_knowledge61.compareStr);
}
function ofKind(list2, kind, dimension) {
  const own2 = list2.filter((f) => f.kind === kind);
  return dimension === "security" ? own2.map((f) => tagStride(kind, f)) : own2;
}
function contribution(run, staticIds, scope, asOf, tier2) {
  const { row: row2, after, before } = run;
  const out = new Map(dimensionsOf(row2).map((d) => [d, {
    dimension: d,
    ran: false,
    findings: [],
    metrics: [],
    metricsNotComparable: [],
    notComparable: [],
    reasons: [],
    measuredBy: []
  }]));
  const each = (fn) => {
    for (const c of out.values()) fn(c);
  };
  const kinds = Object.keys(row2.kinds).sort(import_knowledge61.compareStr);
  const own2 = (kind) => !staticIds.has(kind);
  if (run.state === "pending") {
    each((c) => {
      c.reasons.push(`analyzer-pending:${row2.tool}`);
      c.measuredBy.push({ tool: row2.tool, version: "", status: "pending" });
    });
    for (const kind of kinds) if (own2(kind)) tier2.status.set(kind, "pending");
    return [...out.values()];
  }
  if (run.state === "absent" || !after) {
    each((c) => {
      c.reasons.push(`analyzer-not-measured:${row2.tool}`);
      c.measuredBy.push({ tool: row2.tool, version: "", status: "skipped", reason: "no-analyzer-host" });
    });
    for (const kind of kinds) if (own2(kind)) tier2.status.set(kind, "not-comparable");
    return [...out.values()];
  }
  const measured2 = after.status === "ok" && (row2.sides === "after" || before?.status === "ok");
  if (after.status !== "ok" || !measured2 && kinds.some((k) => !own2(k))) {
    each((c) => {
      c.reasons.push(`analyzer-not-measured:${row2.tool}`);
      if (after.status !== "ok") c.measuredBy.push(runOf(after, "after"));
      else if (before && before.status !== "ok") c.measuredBy.push(runOf(before, "before"));
    });
    if (after.status !== "ok") {
      for (const kind of kinds) if (own2(kind)) tier2.status.set(kind, "not-comparable");
      return [...out.values()];
    }
  }
  const gate = before ? reasonsFor({ id: row2.tool, reads: ["content"], producers: [row2.tool] }, metaReasons(metaOf(before), metaOf(after))) : [];
  if (stale(row2, after, asOf)) gate.push(`analyzer-data-stale:${row2.tool}`);
  const comparable3 = gate.length === 0;
  const beforeFindings = before?.status === "ok" ? before.findings : [];
  let any = false;
  for (const kind of kinds) {
    if (!own2(kind) && !measured2) continue;
    if (!own2(kind)) tier2.superseded.add(kind);
    any = true;
    const { dimension, version } = row2.kinds[kind];
    const rule = { id: kind, version, dimension, reads: ["content"], scope: row2.scope ?? "global", derive: () => ({ before: [], after: [] }) };
    const c = out.get(dimension);
    c.findings.push(...findingsOf(rule, { before: ofKind(beforeFindings, kind, dimension), after: ofKind(after.findings, kind, dimension) }, comparable3, scope));
    tier2.status.set(kind, comparable3 ? "ok" : "not-comparable");
  }
  const beforeMetrics = new Map((before?.status === "ok" ? before.metrics ?? [] : []).map((m) => [m.metricId, m]));
  for (const m of [...after.metrics ?? []].sort((a, b) => (0, import_knowledge61.compareStr)(a.metricId, b.metricId))) {
    const dimension = row2.metrics?.[m.metricId];
    if (!dimension) continue;
    any = true;
    const b = row2.sides === "after" ? void 0 : beforeMetrics.get(m.metricId);
    const c = out.get(dimension);
    c.metrics.push({
      metricId: m.metricId,
      before: b && b.step === m.step ? b.value : null,
      after: m.value,
      step: m.step,
      unit: m.unit,
      betterWhen: m.betterWhen,
      threshold: m.threshold
    });
    if (!comparable3) c.metricsNotComparable.push(m.metricId);
  }
  if (any || kinds.length === 0) {
    each((c) => {
      c.ran = true;
      c.notComparable.push(...gate);
      c.measuredBy.push(runOf(after));
      if (measured2 || row2.sides === "after") return;
      if (before && before.status !== "ok" && !c.measuredBy.some((m) => m.side === "before")) c.measuredBy.push(runOf(before, "before"));
    });
  }
  return [...out.values()];
}
async function analyzerTier(rows, ports, scope, opts) {
  const tier2 = { contributions: [], status: /* @__PURE__ */ new Map(), superseded: /* @__PURE__ */ new Set() };
  const sorted = [...rows].sort((a, b) => (0, import_knowledge61.compareStr)(a.tool, b.tool));
  const runs = await Promise.all(sorted.map(async (row2) => {
    if (opts.analyzers === "pending") return { row: row2, state: "pending" };
    if (!ports.analyze) return { row: row2, state: "absent" };
    const [after, before] = await Promise.all([
      ask(ports, "after", row2.tool),
      row2.sides === "after" ? Promise.resolve(void 0) : ask(ports, "before", row2.tool)
    ]);
    return { row: row2, after, ...before ? { before } : {}, state: "ran" };
  }));
  for (const run of runs) {
    if (run.state === "absent" && !Object.keys(run.row.kinds).some((k) => opts.blocking.has(k))) continue;
    tier2.contributions.push(...contribution(run, opts.staticIds, scope, opts.asOf, tier2));
  }
  return tier2;
}

// ../packages/run-delta/src/engine/blastRadius.ts
var import_knowledge64 = require("@seanhogg/builderforce-memory/knowledge");
var BLAST_RADIUS_DAMPING = 0.85;
var BLAST_RADIUS_ITERATIONS = 50;
var MIN_PAST_SCORES = 5;
var ENTRY_POINT_WEIGHT = 2;
var GRAPH_ROOT = "delta";
function fileCentrality(...sides) {
  const nodes = /* @__PURE__ */ new Set();
  const edges = /* @__PURE__ */ new Map();
  for (const side of sides) {
    for (const [from, targets] of side.imports) {
      nodes.add(from);
      for (const to of targets) {
        nodes.add(to);
        edges.set(`${from}\0${to}`, { from, to });
      }
    }
  }
  const ranked2 = (0, import_knowledge64.pageRank)(
    [...nodes].map((p) => (0, import_knowledge64.srcRef)(GRAPH_ROOT, p)),
    [...edges.values()].map((e) => ({ from: (0, import_knowledge64.srcRef)(GRAPH_ROOT, e.from), to: (0, import_knowledge64.srcRef)(GRAPH_ROOT, e.to), weight: 1 })),
    BLAST_RADIUS_ITERATIONS,
    BLAST_RADIUS_DAMPING
  );
  return new Map([...nodes].map((p) => [p, ranked2.get((0, import_knowledge64.srcRef)(GRAPH_ROOT, p)) ?? 0]));
}
var quantize = (n) => Math.round(n / BLAST_RADIUS_STEP) * BLAST_RADIUS_STEP;
var round = (n) => Number(quantize(n).toFixed(3));
function percentile(sorted, p) {
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];
}
function blastRadius(input) {
  const centrality = fileCentrality(input.before, input.after);
  let sum = 0;
  for (const f of [...input.changedFiles].sort(import_knowledge61.compareStr)) {
    const churn = Math.max(0, input.churn.get(f) ?? 0);
    sum += (centrality.get(f) ?? 0) * (1 + Math.log2(1 + churn));
  }
  const score2 = round(sum + ENTRY_POINT_WEIGHT * new Set(input.entryPoints).size);
  const past = input.pastScores.filter((s) => Number.isFinite(s)).sort((a, b) => a - b);
  if (past.length < MIN_PAST_SCORES) return { score: score2, band: "low", formula: "v1", reasons: ["insufficient-history"] };
  const band = score2 < percentile(past, 0.5) ? "low" : score2 <= percentile(past, 0.9) ? "medium" : "high";
  return { score: score2, band, formula: "v1", reasons: [] };
}

// ../packages/run-delta/src/engine/digest.ts
var import_knowledge65 = require("@seanhogg/builderforce-memory/knowledge");
var import_retrieval3 = require("@seanhogg/builderforce-memory/retrieval");
var DIGEST_STEPS = {
  score: BLAST_RADIUS_STEP,
  warn: 1e-4,
  error: 1e-4,
  p: 1e-6,
  ci: 1e-6,
  step: 1e-9
};
var DEFAULT_DIGEST_STEP = 1e-6;
function quantized(value, field2) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    const q = Math.round(value / (DIGEST_STEPS[field2] ?? DEFAULT_DIGEST_STEP));
    return q === 0 ? 0 : q;
  }
  if (Array.isArray(value)) return value.map((v) => quantized(v, field2));
  if (value === null || typeof value !== "object") return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = quantized(v, k);
  return out;
}
function canonicalDelta(delta) {
  const { digest: _digest, narrative: _narrative, ...rest } = delta;
  return (0, import_knowledge65.canonicalJson)(quantized(rest, ""));
}
function digestOf(delta) {
  return (0, import_retrieval3.sha256Hex)(canonicalDelta(delta));
}

// ../packages/run-delta/src/engine/noise.ts
var SIGNIFICANCE_ALPHA = 0.01;
function withinNoise(m) {
  const s = m.significance;
  if (!s) return false;
  if (s.method === "none") return true;
  if (s.method === "sprt-sign") {
    if (s.decision !== "reject" || !s.ci) return true;
  } else if (s.method !== "wilcoxon-signed-rank") return false;
  else if (s.p === void 0 || !(s.p < SIGNIFICANCE_ALPHA) || !s.ci) return true;
  const [lo, hi] = s.ci;
  return !(lo > m.threshold.warn || hi < -m.threshold.warn);
}

// ../packages/run-delta/src/engine/verdict.ts
var VERDICT_POLICIES = {
  security: "attack-surface",
  performance: "static-tier",
  quality: "integrity"
};
var DEFAULT_POLICY = "attack-surface";
function worst(verdicts) {
  let best = HEADLINE_ORDER.length - 1;
  for (const v of verdicts) best = Math.min(best, HEADLINE_ORDER.indexOf(v));
  return HEADLINE_ORDER[best];
}
var isIntegrityError = (f, integrityRules) => f.severity === "error" && integrityRules.has(f.ruleId);
function metricLevels(m) {
  const { before, after } = m;
  if (before === null || after === null || withinNoise(m)) return { regression: void 0, improvement: void 0 };
  const delta = (after - before) * m.step;
  const worseBy = m.betterWhen === "lower" ? delta : -delta;
  const size = (v) => m.threshold.kind === "abs" ? v : before === 0 ? v > 0 ? Infinity : 0 : v / Math.abs(before * m.step);
  const level = (v) => v <= 0 ? void 0 : size(v) >= m.threshold.error ? "error" : size(v) >= m.threshold.warn ? "warn" : void 0;
  return { regression: level(worseBy), improvement: level(-worseBy) };
}
function dimensionVerdict(ev) {
  const policy = VERDICT_POLICIES[ev.id] ?? DEFAULT_POLICY;
  const reasons = policy === "static-tier" ? ["static-only"] : [];
  if (ev.failed.length > 0) reasons.push("rule-failed");
  if (ev.ran === 0 && ev.failed.length === 0) return { verdict: "not_measured", reasons: sortedUnique2([...reasons, "rule-not-built"]) };
  const open = ev.findings.filter(isOpen);
  const rawErrors = ev.findings.filter((f) => isFresh(f) && f.severity === "error");
  const corroborated = ev.id !== "security" || rawErrors.some((f) => f.confidence === "measured");
  const keepsError = (f) => f.confidence === "measured" || corroborated || (ev.blockingRules?.has(f.ruleId) ?? false) || ev.integrityRules.has(f.ruleId);
  const errors = rawErrors.filter(keepsError);
  const demoted = rawErrors.filter((f) => !keepsError(f));
  const introduced = open.filter((f) => f.lineage === "introduced");
  const introducedWarns = introduced.filter((f) => f.severity === "warn" || demoted.includes(f)).length;
  if (demoted.length > 0) reasons.push("heuristic");
  const resolved = open.filter((f) => f.lineage === "resolved");
  let metricError = false, metricWarns = 0, metricImproved;
  for (const m of ev.metrics) {
    if (ev.metricsNotComparable.has(m.metricId)) continue;
    if (m.before === null || m.after === null) {
      reasons.push("metric-not-measured");
      continue;
    }
    const { regression, improvement } = metricLevels(m);
    if (regression === "error") metricError = true;
    else if (regression === "warn") metricWarns++;
    if (improvement === "error" || improvement === "warn" && metricImproved !== "error") metricImproved = improvement;
  }
  let verdict = "same";
  if (policy === "static-tier") {
    if (errors.length > 0 || metricError) verdict = "worse";
    else if ((resolved.some((f) => f.severity === "error") || metricImproved === "error") && introduced.length === 0) verdict = "better";
  } else {
    const integrity = policy === "integrity" && errors.some((f) => isIntegrityError(f, ev.integrityRules));
    if (integrity) reasons.push("tests-weakened");
    if (integrity || errors.length > 0 || metricError || introducedWarns > 1) verdict = "worse";
    else if ((resolved.length > 0 || metricImproved !== void 0) && introduced.length === 0 && metricWarns === 0) verdict = "better";
  }
  if (verdict === "worse" && errors.length > 0 && errors.every((f) => f.confidence === "heuristic")) reasons.push("heuristic");
  if (ev.notComparable.length > 0 || ev.metricsNotComparable.size > 0) {
    verdict = worst([verdict, "not_comparable"]);
    reasons.push("not-comparable", ...ev.notComparable);
  }
  return { verdict, reasons: sortedUnique2(reasons) };
}

// ../packages/run-delta/src/engine/headline.ts
var SEVERITY_RANK = { error: 0, warn: 1, info: 2 };
function worseClause(d, integrityRules) {
  const fresh = d.findings.filter(isFresh);
  if (d.reasons.includes("tests-weakened")) {
    return { code: "tests-weakened", count: fresh.filter((f) => isIntegrityError(f, integrityRules)).length };
  }
  const byRule = /* @__PURE__ */ new Map();
  for (const f of fresh) {
    const cur = byRule.get(f.ruleId) ?? { severity: 2, count: 0 };
    byRule.set(f.ruleId, { severity: Math.min(cur.severity, SEVERITY_RANK[f.severity]), count: cur.count + 1 });
  }
  const top = [...byRule].sort((a, b) => a[1].severity - b[1].severity || b[1].count - a[1].count || (0, import_knowledge61.compareStr)(a[0], b[0]))[0];
  if (top) return { code: top[0], count: top[1].count };
  const metric = d.metrics.find((m) => metricLevels(m).regression !== void 0);
  return metric ? { code: `metric:${metric.metricId}`, count: 1 } : { code: "worse", count: 0 };
}
function notComparableCode(reasons) {
  if (reasons.includes("head-switched")) return "head-switched";
  return reasons.find((r) => r !== "head-switched" && isComparabilityReason(r)) ?? (reasons.includes("before-unresolved") ? "before-unresolved" : "not-comparable");
}
function clauseOf(d, integrityRules) {
  const base = { dimension: d.id, verdict: d.verdict };
  if (d.verdict === "worse") return { ...base, ...worseClause(d, integrityRules) };
  if (d.verdict === "better") {
    const resolved = d.findings.filter((f) => f.lineage === "resolved").length;
    return { ...base, ...resolved > 0 ? { code: "findings-resolved", count: resolved } : { code: "metrics-improved", count: 1 } };
  }
  return { ...base, code: notComparableCode(d.reasons), count: d.findings.filter((f) => f.lineage === "present").length };
}
function headlineModel(dimensions, integrityRules) {
  const sorted = [...dimensions].sort((a, b) => (0, import_knowledge61.compareStr)(a.id, b.id));
  const clauses = sorted.filter((d) => d.verdict === "worse" || d.verdict === "not_comparable" || d.verdict === "better").map((d) => clauseOf(d, integrityRules)).sort((a, b) => HEADLINE_ORDER.indexOf(a.verdict) - HEADLINE_ORDER.indexOf(b.verdict) || (0, import_knowledge61.compareStr)(a.dimension, b.dimension));
  return {
    verdict: worst(sorted.map((d) => d.verdict)),
    clauses,
    unchanged: sorted.filter((d) => d.verdict === "same").map((d) => d.id),
    notMeasured: sorted.filter((d) => d.verdict === "not_measured").map((d) => d.id)
  };
}

// ../packages/run-delta/src/engine/impactSet.ts
var DEPENDENT_HOPS = 2;
var ENTRY_BADGES = ["entry", "routes"];
function reverseImports(...sides) {
  const rev = /* @__PURE__ */ new Map();
  for (const side of sides) {
    for (const [from, targets] of side.imports) {
      for (const to of targets) {
        if (to === from) continue;
        (rev.get(to) ?? rev.set(to, /* @__PURE__ */ new Set()).get(to)).add(from);
      }
    }
  }
  return new Map([...rev].map(([k, v]) => [k, [...v].sort(import_knowledge61.compareStr)]));
}
function hasEntryBadge(path, sides) {
  for (const side of sides) {
    const badges = side.badges.get(path);
    if (!badges) continue;
    for (const key of ENTRY_BADGES) {
      const v = badges[key];
      if (v !== void 0 && v !== 0 && v !== "") return true;
    }
  }
  return false;
}
function impactSet(changedFiles, before, after) {
  const rev = reverseImports(before, after);
  const changed = new Set(changedFiles);
  const dependents = /* @__PURE__ */ new Set();
  let frontier = sortedUnique2(changedFiles);
  const seen = new Set(frontier);
  for (let hop = 0; hop < DEPENDENT_HOPS && frontier.length > 0; hop++) {
    const next = [];
    for (const f of frontier) {
      for (const importer of rev.get(f) ?? []) {
        if (seen.has(importer)) continue;
        seen.add(importer);
        next.push(importer);
        if (!changed.has(importer)) dependents.add(importer);
      }
    }
    frontier = next.sort(import_knowledge61.compareStr);
  }
  const reaches2 = new Set(changedFiles);
  const stack = sortedUnique2(changedFiles).reverse();
  while (stack.length > 0) {
    const f = stack.pop();
    for (const importer of rev.get(f) ?? []) {
      if (reaches2.has(importer)) continue;
      reaches2.add(importer);
      stack.push(importer);
    }
  }
  const entryPoints = [...reaches2].filter((p) => hasEntryBadge(p, [after, before])).sort(import_knowledge61.compareStr);
  return { dependents: [...dependents].sort(import_knowledge61.compareStr), entryPoints };
}

// ../packages/run-delta/src/engine/renames.ts
var import_knowledge66 = require("@seanhogg/builderforce-memory/knowledge");
var import_retrieval4 = require("@seanhogg/builderforce-memory/retrieval");
var RENAME_MIN_JACCARD = 0.5;
var encoder2 = new TextEncoder();
function hashOf(side) {
  if (side.hash) return side.hash;
  return side.text === void 0 ? void 0 : (0, import_knowledge66.contentHash)(encoder2.encode(side.text));
}
function tokenSet(text) {
  return text === void 0 ? void 0 : new Set((0, import_retrieval4.tokenize)(text));
}
function matchRenames(deleted, added) {
  const olds = [...deleted].sort((a, b) => (0, import_knowledge61.compareStr)(a.path, b.path));
  const news = [...added].sort((a, b) => (0, import_knowledge61.compareStr)(a.path, b.path));
  const oldHash = olds.map(hashOf), newHash = news.map(hashOf);
  const oldTokens = olds.map((f) => tokenSet(f.text)), newTokens = news.map((f) => tokenSet(f.text));
  const candidates2 = [];
  for (let i = 0; i < olds.length; i++) {
    for (let j = 0; j < news.length; j++) {
      if (oldHash[i] !== void 0 && oldHash[i] === newHash[j]) {
        candidates2.push({ from: olds[i].path, to: news[j].path, exact: true, inter: 1, union: 1 });
        continue;
      }
      const a = oldTokens[i], b = newTokens[j];
      if (!a || !b || a.size === 0 || b.size === 0) continue;
      let inter = 0;
      for (const t of a) if (b.has(t)) inter++;
      const union2 = a.size + b.size - inter;
      if (inter >= RENAME_MIN_JACCARD * union2) candidates2.push({ from: olds[i].path, to: news[j].path, exact: false, inter, union: union2 });
    }
  }
  candidates2.sort((p, q) => Number(q.exact) - Number(p.exact) || q.inter * p.union - p.inter * q.union || (0, import_knowledge61.compareStr)(p.from, q.from) || (0, import_knowledge61.compareStr)(p.to, q.to));
  const usedFrom = /* @__PURE__ */ new Set(), usedTo = /* @__PURE__ */ new Set();
  const out = [];
  for (const c of candidates2) {
    if (usedFrom.has(c.from) || usedTo.has(c.to)) continue;
    usedFrom.add(c.from);
    usedTo.add(c.to);
    out.push({ from: c.from, to: c.to, kind: c.exact ? "exact" : "similar" });
  }
  return out.sort((p, q) => (0, import_knowledge61.compareStr)(p.to, q.to));
}

// ../packages/run-delta/src/engine/resolve.ts
var UNRESOLVED_BEFORE = /* @__PURE__ */ new Set(["preimage-too-large", "preimage-missing", "git-unavailable"]);
var isUnresolved = (v) => "reason" in v;
function normalizedFiles(files2) {
  const byPath = /* @__PURE__ */ new Map();
  const sorted = files2.map((f) => ({ ...f, path: (0, import_knowledge61.normalizePath)(f.path) })).sort((a, b) => (0, import_knowledge61.compareStr)(a.path, b.path));
  for (const f of sorted) if (!byPath.has(f.path)) byPath.set(f.path, f);
  return [...byPath.values()];
}
function normalizedReply(reply) {
  const out = /* @__PURE__ */ new Map();
  for (const key of [...reply.keys()].sort(import_knowledge61.compareStr)) {
    const v = reply.get(key);
    const path = (0, import_knowledge61.normalizePath)(key);
    if (out.has(path)) continue;
    out.set(path, isUnresolved(v) ? { path, reason: v.reason } : { path, ...v.hash ? { hash: v.hash } : {}, ...v.text !== void 0 ? { text: normalizeEol(v.text) } : {} });
  }
  return out;
}
function sideOf(reply, path) {
  const v = reply.get(path);
  if (!v) return "preimage-missing";
  if (isUnresolved(v)) return v.reason;
  return v.text === void 0 ? "binary" : v;
}
async function resolveSides(input, ports) {
  const files2 = normalizedFiles(input.files);
  const excluded = /* @__PURE__ */ new Map();
  const inRun = files2.filter((f) => {
    if (f.attribution !== "outside-run") return true;
    excluded.set(f.path, { path: f.path, reason: "changed-outside-run" });
    return false;
  });
  const beforePaths = inRun.filter((f) => f.beforeHash !== void 0).map((f) => f.path);
  const afterPaths = inRun.filter((f) => f.afterHash !== void 0).map((f) => f.path);
  const [beforeReply, afterReply] = await Promise.all([
    beforePaths.length > 0 ? ports.texts("before", beforePaths) : Promise.resolve(/* @__PURE__ */ new Map()),
    afterPaths.length > 0 ? ports.texts("after", afterPaths) : Promise.resolve(/* @__PURE__ */ new Map())
  ]);
  const beforeAll = normalizedReply(beforeReply), afterAll = normalizedReply(afterReply);
  const kept = [];
  const unknownBefore = [];
  const before = /* @__PURE__ */ new Map(), after = /* @__PURE__ */ new Map();
  for (const f of inRun) {
    const b = f.beforeHash !== void 0 ? sideOf(beforeAll, f.path) : void 0;
    const a = f.afterHash !== void 0 ? sideOf(afterAll, f.path) : void 0;
    if (typeof a === "string") {
      excluded.set(f.path, { path: f.path, reason: a });
      continue;
    }
    if (typeof b === "string") {
      excluded.set(f.path, { path: f.path, reason: b });
      if (!UNRESOLVED_BEFORE.has(b) || !a) continue;
      unknownBefore.push(f.path);
    } else if (b) before.set(f.path, b);
    kept.push(f);
    if (a) after.set(f.path, a);
  }
  const deleted = kept.filter((f) => before.has(f.path) && !after.has(f.path));
  const added = kept.filter((f) => f.beforeHash === void 0 && after.has(f.path));
  const pairs = matchRenames(
    deleted.map((f) => ({ path: f.path, ...f.beforeHash ? { hash: f.beforeHash } : {}, text: before.get(f.path).text })),
    added.map((f) => ({ path: f.path, ...f.afterHash ? { hash: f.afterHash } : {}, text: after.get(f.path).text }))
  );
  const byPath = new Map(kept.map((f) => [f.path, f]));
  for (const { from, to } of pairs) {
    const old = byPath.get(from), cur = byPath.get(to);
    byPath.delete(from);
    byPath.set(to, { ...cur, ...old.beforeHash ? { beforeHash: old.beforeHash } : {}, status: "renamed" });
    before.set(to, before.get(from));
    before.delete(from);
  }
  return {
    changed: [...byPath.values()].sort((a, b) => (0, import_knowledge61.compareStr)(a.path, b.path)),
    before,
    after,
    excluded: [...excluded.values()].sort((a, b) => (0, import_knowledge61.compareStr)(a.path, b.path)),
    unknownBefore: unknownBefore.sort(import_knowledge61.compareStr),
    renamed: pairs.map(({ from, to }) => ({ from, to })),
    inRunCount: inRun.length
  };
}

// ../packages/run-delta/src/engine/computeRunDelta.ts
function normalizedFacts(f) {
  const imports = /* @__PURE__ */ new Map();
  for (const [from, to] of f.imports) imports.set((0, import_knowledge61.normalizePath)(from), sortedUnique2([...imports.get((0, import_knowledge61.normalizePath)(from)) ?? [], ...to.map(import_knowledge61.normalizePath)]));
  const badges = /* @__PURE__ */ new Map();
  for (const [p, b] of f.badges) badges.set((0, import_knowledge61.normalizePath)(p), b);
  const fileFacts = f.fileFacts ? new Map([...f.fileFacts].map(([p, ff]) => [(0, import_knowledge61.normalizePath)(p), (0, import_knowledge67.canonicalFileFacts)(ff)])) : void 0;
  return { ...f, imports, badges, ...fileFacts ? { fileFacts } : {} };
}
function compareFinding(a, b) {
  return (0, import_knowledge61.compareStr)(a.ruleId, b.ruleId) || (0, import_knowledge61.compareStr)(a.identity.anchor, b.identity.anchor) || (0, import_knowledge61.compareStr)(a.identity.id, b.identity.id) || (0, import_knowledge61.compareStr)(a.lineage, b.lineage);
}
function blockingCodes(input, registry, findings2, status) {
  if (input.mode !== "autonomous") return [];
  const blocking = new Set(registry.registries.blocking);
  const kindTools = analyzerKindTools(registry.analyzers ?? []);
  const registered = sortedUnique2([...registry.rules, ...registry.metrics].map((r) => r.id).concat([...kindTools.keys()])).filter((id) => blocking.has(id));
  if (registered.length === 0) return [];
  if (input.headSwitched) return ["head-switched"];
  const codes = findings2.filter((f) => isFresh(f) && f.severity === "error" && blocking.has(f.ruleId)).map((f) => f.ruleId);
  for (const id of registered) {
    const s = status.get(id);
    if (s === "pending") codes.push(`analyzer-pending:${kindTools.get(id)}`);
    else if (s !== "ok") codes.push(`not-comparable:${id}`);
  }
  return sortedUnique2(codes);
}
async function computeRunDelta(input, registry, ports, options = {}) {
  const sides = await resolveSides(input, ports);
  const [rawBefore, rawAfter] = await Promise.all([ports.facts("before"), ports.facts("after")]);
  const beforeFacts = normalizedFacts(rawBefore), afterFacts = normalizedFacts(rawAfter);
  const changedFiles = sides.changed.map((f) => f.path);
  const impact = impactSet(changedFiles, beforeFacts, afterFacts);
  const kept = new Set(changedFiles);
  const scope = {
    impact: /* @__PURE__ */ new Set([...changedFiles, ...sides.renamed.map((r) => r.from), ...impact.dependents, ...impact.entryPoints]),
    excluded: new Set(sides.excluded.map((e) => e.path).filter((p) => !kept.has(p))),
    unknownBefore: new Set(sides.unknownBefore)
  };
  const [churnRaw, pastScores] = await Promise.all([ports.churn(changedFiles), ports.pastScores()]);
  const churn = new Map([...churnRaw].map(([p, n]) => [(0, import_knowledge61.normalizePath)(p), n]));
  const dimensionIds = sortedUnique2(registry.dimensions);
  const buckets = new Map(dimensionIds.map((id) => [id, {
    ran: 0,
    extra: [],
    failed: [],
    notComparable: [],
    findings: [],
    metrics: [],
    metricsNotComparable: /* @__PURE__ */ new Set(),
    measuredBy: []
  }]));
  const status = /* @__PURE__ */ new Map();
  const staticIds = new Set([...registry.rules, ...registry.metrics].map((r) => r.id));
  const tier2 = input.headSwitched || !registry.analyzers?.length ? void 0 : await analyzerTier(registry.analyzers, ports, scope, { ...options, staticIds, blocking: new Set(registry.registries.blocking) });
  const superseded = tier2?.superseded ?? /* @__PURE__ */ new Set();
  if (!input.headSwitched) {
    const ruleInput = {
      changed: sides.changed,
      before: sides.before,
      after: sides.after,
      beforeFacts,
      afterFacts,
      registries: registry.registries,
      runKind: input.kind ?? "standard",
      churn,
      ...input.plannedPaths ? { plannedPaths: input.plannedPaths.map(import_knowledge61.normalizePath) } : {}
    };
    const reasons = metaReasons(beforeFacts.meta, afterFacts.meta);
    const fail = (bucket, id, version) => {
      bucket.failed.push(id);
      bucket.notComparable.push(`analyzer-failed:${id}`);
      bucket.measuredBy.push({ tool: id, version: String(version), status: "failed", reason: "rule-threw" });
      status.set(id, "not-comparable");
    };
    for (const rule of [...registry.rules].sort((a, b) => (0, import_knowledge61.compareStr)(a.id, b.id))) {
      const bucket = buckets.get(rule.dimension);
      if (!bucket || superseded.has(rule.id)) continue;
      if (rule.applies && !rule.applies(ruleInput)) {
        bucket.measuredBy.push({ tool: rule.id, version: String(rule.version), status: "skipped", reason: rule.skipReason ?? "not-applicable" });
        continue;
      }
      let out;
      try {
        out = rule.derive(ruleInput);
      } catch {
        fail(bucket, rule.id, rule.version);
        continue;
      }
      const gate = reasonsFor(rule, reasons);
      bucket.findings.push(...findingsOf(rule, out, gate.length === 0, scope));
      bucket.notComparable.push(...gate);
      bucket.ran++;
      bucket.measuredBy.push({ tool: rule.id, version: String(rule.version), status: "ok" });
      status.set(rule.id, gate.length === 0 ? "ok" : "not-comparable");
    }
    for (const metric of [...registry.metrics].sort((a, b) => (0, import_knowledge61.compareStr)(a.id, b.id))) {
      const bucket = buckets.get(metric.dimension);
      if (!bucket) continue;
      let values;
      try {
        values = metric.derive(ruleInput);
      } catch {
        fail(bucket, metric.id, metric.version);
        continue;
      }
      const gate = reasonsFor(metric, reasons);
      for (const v of values) if (gate.length > 0) bucket.metricsNotComparable.add(v.metricId);
      bucket.notComparable.push(...gate);
      bucket.metrics.push(...values);
      bucket.ran++;
      bucket.measuredBy.push({ tool: metric.id, version: String(metric.version), status: "ok" });
      status.set(metric.id, gate.length === 0 ? "ok" : "not-comparable");
    }
    if (tier2) {
      for (const c of tier2.contributions) {
        const bucket = buckets.get(c.dimension);
        if (!bucket) continue;
        if (c.ran) bucket.ran++;
        bucket.findings.push(...c.findings);
        bucket.metrics.push(...c.metrics);
        for (const m of c.metricsNotComparable) bucket.metricsNotComparable.add(m);
        bucket.notComparable.push(...c.notComparable);
        bucket.extra.push(...c.reasons);
        bucket.measuredBy.push(...c.measuredBy);
      }
      for (const [kind, s] of tier2.status) status.set(kind, s);
    }
  }
  const unresolved = sides.unknownBefore.length > 0;
  const nothingResolved = unresolved && sides.changed.every((f) => scope.unknownBefore.has(f.path));
  const integrityRules = new Set(TEST_INTEGRITY_RULES);
  const blockingRules = new Set(registry.registries.blocking);
  const dimensions = dimensionIds.map((id) => {
    const b = buckets.get(id);
    const findings2 = b.findings.sort(compareFinding);
    const metrics = b.metrics.sort((x, y) => (0, import_knowledge61.compareStr)(x.metricId, y.metricId));
    const measuredBy = b.measuredBy.sort((x, y) => (0, import_knowledge61.compareStr)(x.tool, y.tool) || (0, import_knowledge61.compareStr)(x.side ?? "", y.side ?? ""));
    if (input.headSwitched) return { id, verdict: "not_comparable", reasons: ["head-switched"], findings: findings2, metrics, measuredBy };
    let { verdict, reasons } = dimensionVerdict({
      id,
      ran: b.ran,
      failed: b.failed,
      notComparable: sortedUnique2(b.notComparable),
      findings: findings2,
      metrics,
      metricsNotComparable: b.metricsNotComparable,
      integrityRules,
      blockingRules
    });
    if (b.extra.length > 0) reasons = sortedUnique2([...reasons.filter((r) => r !== "rule-not-built"), ...b.extra]);
    if (unresolved && verdict !== "not_measured") {
      reasons = sortedUnique2([...reasons, "before-unresolved"]);
      if (nothingResolved) verdict = worst([verdict, "not_comparable"]);
    }
    return { id, verdict, reasons, findings: findings2, metrics, measuredBy };
  });
  const summary = headlineModel(dimensions, integrityRules);
  const body = {
    version: 1,
    runId: input.runId,
    before: {
      manifestGeneration: beforeFacts.manifestGeneration,
      merkleRoot: beforeFacts.merkleRoot,
      ...input.baseCommit !== void 0 ? { baseCommit: input.baseCommit } : {}
    },
    after: { manifestGeneration: afterFacts.manifestGeneration, merkleRoot: afterFacts.merkleRoot },
    impact: { changedFiles, renamed: sides.renamed, dependents: impact.dependents, entryPoints: impact.entryPoints },
    excluded: sides.excluded,
    dimensions,
    headline: summary.verdict,
    summary,
    blastRadius: blastRadius({ changedFiles, entryPoints: impact.entryPoints, before: beforeFacts, after: afterFacts, churn, pastScores }),
    blocking: blockingCodes(input, registry, dimensions.flatMap((d) => d.findings), status)
  };
  return { ...body, digest: digestOf(body) };
}

// ../packages/run-delta/src/registry/safeRegex.ts
function quantifierAt(src, i) {
  const ch = src[i];
  if (ch === "*" || ch === "+") return { unbounded: true, length: 1 + (src[i + 1] === "?" ? 1 : 0) };
  if (ch === "?") return { unbounded: false, length: 1 };
  if (ch === "{") {
    const m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(i));
    if (m) return { unbounded: m[2] !== void 0 && m[3] === "", length: m[0].length };
  }
  return { unbounded: false, length: 0 };
}
var PROBES = [
  "	",
  "\n",
  ...Array.from({ length: 95 }, (_, k) => String.fromCharCode(32 + k)),
  "\xE9",
  "\xDF",
  "\u03A9",
  "\u0436",
  "\u4E2D",
  "\u30A2",
  "\xA0",
  "\u2028",
  "\u3000"
];
function firstAtom(alt) {
  if (alt === "" || alt[0] === "(" || alt[0] === ".") return void 0;
  if (alt[0] === "\\") return alt.slice(0, 2);
  if (alt[0] === "[") {
    for (let i = 1; i < alt.length; i++) {
      if (alt[i] === "\\") {
        i++;
        continue;
      }
      if (alt[i] === "]" && i > (alt[1] === "^" ? 2 : 1)) return alt.slice(0, i + 1);
    }
    return void 0;
  }
  return /[\^$]/.test(alt[0]) ? void 0 : alt[0];
}
function firstChars(atom, flags) {
  if (atom === void 0) return void 0;
  try {
    const re = new RegExp(`^(?:${atom})`, flags.replace(/[gy]/g, ""));
    return new Set(PROBES.filter((c) => re.test(c)));
  } catch {
    return void 0;
  }
}
var bodyStartOf = (src, group2) => group2.start + 1 + (/^\?(?:[:=!]|<[=!]|<[A-Za-z_$][\w$]*>)/.exec(src.slice(group2.start + 1))?.[0].length ?? 0);
function intersects(x, y) {
  if (!x || !y) return true;
  for (const c of x) if (y.has(c)) return true;
  return false;
}
function alternativesOverlap(src, group2, close, flags) {
  const cuts = [bodyStartOf(src, group2) - 1, ...group2.bars, close];
  const sets = cuts.slice(1).map((end, k) => firstChars(firstAtom(src.slice(cuts[k] + 1, end)), flags));
  for (let a = 0; a < sets.length; a++) {
    for (let b = a + 1; b < sets.length; b++) if (intersects(sets[a], sets[b])) return true;
  }
  return false;
}
function atomsOf(body) {
  const out = [];
  for (let i = 0; i < body.length; ) {
    let end = i + 1;
    if (body[i] === "\\") end = i + 2;
    else if (body[i] === "[") {
      for (end = i + 1; end < body.length; end++) {
        if (body[end] === "\\") {
          end++;
          continue;
        }
        if (body[end] === "]" && end > i + 1) break;
      }
      end++;
    } else if (body[i] === "(") {
      let depth = 0, inClass = false;
      for (end = i; end < body.length; end++) {
        const c = body[end];
        if (c === "\\") {
          end++;
          continue;
        }
        if (inClass) {
          if (c === "]") inClass = false;
          continue;
        }
        if (c === "[") inClass = true;
        else if (c === "(") depth++;
        else if (c === ")" && --depth === 0) break;
      }
      end++;
    }
    const q = quantifierAt(body, end);
    const quant = body.slice(end, end + q.length);
    out.push({ text: body.slice(i, end), unbounded: q.unbounded, optional: quant.startsWith("?") || quant.startsWith("*") || /^\{0[,}]/.test(quant) });
    i = end + q.length;
  }
  return out;
}
function nestedAmbiguous(src, group2, close, flags) {
  if (group2.bars.length > 0) return true;
  const atoms = atomsOf(src.slice(bodyStartOf(src, group2), close));
  let last = -1;
  for (let k = atoms.length - 1; k >= 0; k--) if (atoms[k].unbounded) {
    last = k;
    break;
  }
  if (last < 0) return true;
  if (!atoms.slice(last + 1).every((a) => a.optional)) return false;
  let starts = /* @__PURE__ */ new Set();
  for (const a of atoms) {
    const chars = firstChars(firstAtom(a.text), flags);
    if (!chars) {
      starts = void 0;
      break;
    }
    for (const c of chars) starts.add(c);
    if (!a.optional) break;
  }
  return intersects(firstChars(firstAtom(atoms[last].text), flags), starts);
}
function regexHazards(src, flags = "") {
  const out = { nestedQuantifier: false, nestedAmbiguous: false, overlappingAlternation: false };
  const note = (h) => {
    out.first ??= h;
  };
  const stack = [{ unbounded: false, alternation: false, start: -1, bars: [] }];
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\") {
      if (/[1-9k]/.test(src[i + 1] ?? "")) note("backreference");
      i++;
      continue;
    }
    if (inClass) {
      if (ch === "]") inClass = false;
      continue;
    }
    if (ch === "[") {
      inClass = true;
      continue;
    }
    if (ch === "(") {
      stack.push({ unbounded: false, alternation: false, start: i, bars: [] });
      continue;
    }
    if (ch === "|") {
      const top = stack[stack.length - 1];
      top.alternation = true;
      top.bars.push(i);
      continue;
    }
    if (ch === ")") {
      if (stack.length === 1) continue;
      const group2 = stack.pop();
      const q2 = quantifierAt(src, i + 1);
      if (q2.unbounded && group2.unbounded) {
        note("nested-quantifier");
        out.nestedQuantifier = true;
        if (nestedAmbiguous(src, group2, i, flags)) out.nestedAmbiguous = true;
      }
      if (q2.unbounded && group2.alternation) {
        note("quantified-alternation");
        if (alternativesOverlap(src, group2, i, flags)) out.overlappingAlternation = true;
      }
      const parent = stack[stack.length - 1];
      parent.unbounded ||= group2.unbounded || q2.unbounded;
      i += q2.length;
      continue;
    }
    const q = quantifierAt(src, i);
    if (q.unbounded) stack[stack.length - 1].unbounded = true;
    if (ch === "{" && q.length > 0) i += q.length - 1;
  }
  return out;
}

// ../packages/run-delta/src/registry/overrides.ts
var STRIDE_KEYS = new Set(STRIDE_CATEGORIES);

// ../packages/run-delta/src/rules/support/files.ts
var View = class {
  constructor(path, sidePath, text) {
    this.path = path;
    this.sidePath = sidePath;
    this.text = text;
  }
  path;
  sidePath;
  text;
  masks;
  starts;
  memos = /* @__PURE__ */ new Map();
  get masked() {
    return this.masks ??= maskSource(this.text, codeLanguageOf(this.path), { lineComments: true });
  }
  get code() {
    return this.masked.code;
  }
  get bare() {
    return this.masked.bare;
  }
  isLineCommentAt(offset) {
    return this.masked.lineComments?.has(offset) ?? false;
  }
  lineAt(offset) {
    return lineOf(this.lineStarts(), offset);
  }
  lineStarts() {
    return this.starts ??= lineStarts(this.text);
  }
  lineText(offset, source = this.text) {
    const starts = this.starts ??= lineStarts(this.text);
    const line = lineOf(starts, offset);
    const end = line < starts.length ? starts[line] - 1 : this.text.length;
    return source.slice(starts[line - 1], end);
  }
  memo(key, compute7) {
    if (!this.memos.has(key)) this.memos.set(key, compute7());
    return this.memos.get(key);
  }
};
var views = /* @__PURE__ */ new WeakMap();
function viewOf(st, path) {
  if (!st || st.text === void 0) return void 0;
  let v = views.get(st);
  if (!v || v.path !== path) {
    v = new View(path, st.path, st.text);
    views.set(st, v);
  }
  return v;
}
var inputs = /* @__PURE__ */ new WeakMap();
function perInput(input, key, compute7) {
  let m = inputs.get(input);
  if (!m) inputs.set(input, m = /* @__PURE__ */ new Map());
  if (!m.has(key)) m.set(key, compute7());
  return m.get(key);
}
function filePairs(input) {
  return perInput(input, "filePairs", () => {
    const out = [];
    for (const f of input.changed) {
      const before = viewOf(input.before.get(f.path), f.path), after = viewOf(input.after.get(f.path), f.path);
      if (before || after) out.push({ path: f.path, ...before ? { before } : {}, ...after ? { after } : {} });
    }
    return out;
  });
}
var isSnapshotPath = (path) => /\.snap$/.test(path) || /(^|\/)__snapshots__\//.test(path);
var isCodePath2 = isMeasuredCodePath;
var isJsPath = (path) => codeLanguageOf(path) === "js";
function implChanged(input) {
  return perInput(input, "implChanged", () => filePairs(input).some((p) => isCodePath2(p.path) && !isTestPath(p.path) && !isSnapshotPath(p.path) && p.before?.text !== p.after?.text));
}
function matchClose(bare, open) {
  const pairs = { "(": ")", "[": "]", "{": "}" };
  const stack = [];
  for (let i = open; i < bare.length; i++) {
    const ch = bare[i];
    if (pairs[ch]) stack.push(pairs[ch]);
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}
function matchOpen(bare, close) {
  const pairs = { ")": "(", "]": "[", "}": "{" };
  const stack = [];
  for (let i = close; i >= 0; i--) {
    const ch = bare[i];
    if (pairs[ch]) stack.push(pairs[ch]);
    else if (ch === "(" || ch === "[" || ch === "{") {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}
var squash = (s) => s.replace(/\s+/g, " ").trim();

// ../packages/run-delta/src/rules/support/identity.ts
var import_knowledge68 = require("@seanhogg/builderforce-memory/knowledge");
function ruleIdentity(rule, anchorKind, primary, opts) {
  const anchor = (0, import_knowledge68.composeAnchor)(rule.id, rule.version, anchorKind, (0, import_knowledge68.anchorWithSnippet)(primary, opts.snippet));
  const members = sortedUnique2(opts.members);
  return { id: `${anchor}${opts.ordinal ? `#${opts.ordinal}` : ""}|${members.join(",")}`, anchor, anchorKind, members };
}
var Ordinals = class {
  seen = /* @__PURE__ */ new Map();
  next(key) {
    const n = this.seen.get(key) ?? 0;
    this.seen.set(key, n + 1);
    return n;
  }
};
function heuristicFinding(identity, severity, params, evidence) {
  return { identity, severity, confidence: "heuristic", params, evidence };
}

// ../packages/run-delta/src/rules/deltaConfigChanged.ts
var DELTA_CONFIG_PATH = ".builderforce/delta.json";
var deltaConfigChanged = {
  id: DELTA_CONFIG_RULE,
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const p of filePairs(input)) {
      if (!(p.path === DELTA_CONFIG_PATH || p.path.endsWith(`/${DELTA_CONFIG_PATH}`))) continue;
      if (p.before?.text === p.after?.text) continue;
      const change = !p.before ? "added" : !p.after ? "deleted" : "edited";
      const evidence = [];
      if (p.before) evidence.push({ side: "before", path: p.before.sidePath, note: change });
      if (p.after) evidence.push({ side: "after", path: p.after.sidePath, note: change });
      after.push({
        identity: ruleIdentity(deltaConfigChanged, "file", p.path, { members: [p.path] }),
        severity: "error",
        confidence: "measured",
        params: { file: p.path, change },
        evidence
      });
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/support/metric.ts
function sideMetric(input, spec2) {
  const total = { before: 0, after: 0 };
  for (const pair of filePairs(input)) {
    if (!spec2.files(pair.path)) continue;
    for (const side of ["before", "after"]) {
      const view = pair[side];
      if (!view || total[side] === null) continue;
      const v = spec2.value(view, side);
      if (v === null) {
        total[side] = null;
        continue;
      }
      total[side] = spec2.combine === "sum" ? total[side] + v : Math.max(total[side], v);
    }
  }
  return {
    metricId: spec2.metricId,
    before: total.before,
    after: total.after,
    step: 1,
    unit: spec2.unit,
    betterWhen: "lower",
    threshold: spec2.threshold
  };
}

// ../packages/run-delta/src/rules/anyCastMetric.ts
var CAST = /\bas\s+(?:any|unknown)\b|<any>/g;
var anyCastMetric = {
  id: "any-cast",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    return [sideMetric(input, {
      metricId: "any-cast.added",
      unit: "count",
      threshold: { warn: 1, error: 5, kind: "abs" },
      files: isJsPath,
      combine: "sum",
      value: (view) => [...view.bare.matchAll(CAST)].length
    })];
  }
};

// ../packages/run-delta/src/rules/support/exportDecls.ts
var DECL = /(^|\n)[ \t]*export\s+(default\s+)?(?:declare\s+)?(?:async\s+)?(function\s*\*?|const\s+enum|const|let|var|abstract\s+class|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g;
var LIST = /(?<![\w$])export\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*(['"])([^'"\n]+)\2)?/g;
function depthZero(bare, from, stops) {
  let depth = 0;
  for (let i = from; i < bare.length; i++) {
    const ch = bare[i];
    if (depth === 0 && stops.includes(ch)) return i;
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    if (depth < 0) return i;
  }
  return bare.length;
}
function membersOf(code, bare, open) {
  const close = matchClose(bare, open);
  if (close < 0) return [];
  const out = [];
  let start = open + 1;
  for (let i = open + 1; i <= close; i++) {
    const ch = bare[i];
    if (ch === "(" || ch === "[" || ch === "{") {
      const c = matchClose(bare, i);
      if (c > 0 && c < close) {
        i = c;
        continue;
      }
    }
    if (i === close || ch === ";" || ch === "," || ch === "\n") {
      const m = squash(code.slice(start, i));
      if (m) out.push(redact(m));
      start = i + 1;
    }
  }
  return [...new Set(out)].sort();
}
var lastNonSpace = (s, i) => {
  while (i >= 0 && /\s/.test(s[i])) i--;
  return s[i];
};
var firstNonSpace = (s, i) => {
  while (i < s.length && /\s/.test(s[i])) i++;
  return s[i];
};
function typeEnd(bare, from) {
  for (let i = from; ; ) {
    const stop = depthZero(bare, i, ";\n");
    if (stop >= bare.length || bare[stop] === ";") return stop;
    const prev = lastNonSpace(bare, stop - 1), next = firstNonSpace(bare, stop + 1);
    if (prev !== void 0 && "=|&,<(".includes(prev) || next === "|" || next === "&") {
      i = stop + 1;
      continue;
    }
    return stop;
  }
}
function exportsOf(view) {
  return view.memo("exports", () => compute(view));
}
function compute(view) {
  const { code, bare } = view;
  const out = /* @__PURE__ */ new Map();
  const put = (d) => {
    if (!out.has(d.name)) out.set(d.name, { ...d, signature: redact(d.signature) });
  };
  for (const m of bare.matchAll(DECL)) {
    const start = m.index + m[1].length;
    const kind = squash(m[3]);
    const nameEnd = m.index + m[0].length;
    const name = m[2] ? "default" : m[4];
    if (out.has(name)) continue;
    const line = view.lineAt(start);
    if (kind.startsWith("function") || kind.endsWith("class")) {
      put({ name, signature: squash(code.slice(start, depthZero(bare, nameEnd, "{;"))), line });
    } else if (kind === "interface" || kind.endsWith("enum")) {
      const open = depthZero(bare, nameEnd, "{;");
      put({ name, signature: squash(code.slice(start, open)), members: bare[open] === "{" ? membersOf(code, bare, open) : [], line });
    } else if (kind === "type") {
      put({ name, signature: squash(code.slice(start, typeEnd(bare, nameEnd))), line });
    } else {
      const eq = depthZero(bare, nameEnd, "=;\n");
      let signature = squash(code.slice(start, eq));
      if (bare[eq] === "=") {
        const rhs = /^=\s*(?:async\s+)?(?:<[^>]*>\s*)?\(/.exec(bare.slice(eq, eq + 200));
        if (rhs) {
          const close = matchClose(bare, eq + rhs[0].length - 1);
          const arrow = close < 0 ? -1 : bare.indexOf("=>", close);
          if (arrow > 0 && arrow - close < 400) signature += ` = ${squash(code.slice(eq + 1, arrow + 2))}`;
        }
      }
      put({ name, signature, line });
    }
  }
  for (const m of code.matchAll(LIST)) {
    if (bare[m.index] !== code[m.index]) continue;
    const from = m[3] ? ` from ${m[3]}` : "";
    for (const part of m[1].split(",")) {
      const spec2 = squash(part);
      if (!spec2) continue;
      const alias = /\bas\s+([\w$]+)$/.exec(spec2);
      const name = alias ? alias[1] : spec2.replace(/^type\s+/, "");
      if (out.has(name)) continue;
      put({ name, signature: `export { ${spec2} }${from}`, line: view.lineAt(m.index) });
    }
  }
  return out;
}

// ../packages/run-delta/src/rules/support/apiDiff.ts
function apiChanges(input) {
  return perInput(input, "apiChanges", () => {
    const out = [];
    for (const pair of filePairs(input)) {
      if (!isJsPath(pair.path) || isTestPath(pair.path)) continue;
      const b = pair.before ? exportsOf(pair.before) : /* @__PURE__ */ new Map();
      const a = pair.after ? exportsOf(pair.after) : /* @__PURE__ */ new Map();
      for (const name of [.../* @__PURE__ */ new Set([...b.keys(), ...a.keys()])].sort()) {
        const old = b.get(name), cur = a.get(name);
        let change;
        if (old && !cur) change = "removed";
        else if (!old && cur) change = "added";
        else if (old && cur && (old.signature !== cur.signature || (old.members ?? []).some((m) => !(cur.members ?? []).includes(m)))) change = "changed";
        if (!change) continue;
        out.push({
          path: pair.path,
          name,
          change,
          ...old ? { before: { ...old, path: pair.before.sidePath } } : {},
          ...cur ? { after: { ...cur, path: pair.after.sidePath } } : {}
        });
      }
    }
    return out;
  });
}

// ../packages/run-delta/src/rules/apiAdded.ts
var apiAdded = {
  id: "api-added",
  version: 1,
  dimension: "ilities.compatibility",
  reads: ["content"],
  derive(input) {
    const after = apiChanges(input).filter((c) => c.change === "added" && c.after).map((c) => heuristicFinding(
      ruleIdentity(apiAdded, "symbol", `${c.path}#${c.name}`, { members: [c.path] }),
      "info",
      { symbol: c.name, file: c.path },
      [{ side: "after", path: c.after.path, line: c.after.line, snippet: c.after.signature.slice(0, 200), note: c.name }]
    ));
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/apiBreaking.ts
var apiBreaking = {
  id: "api-breaking",
  version: 1,
  dimension: "ilities.compatibility",
  reads: ["content"],
  derive(input) {
    const after = apiChanges(input).filter((c) => c.change !== "added").map((c) => {
      const evidence = [];
      if (c.before) evidence.push({ side: "before", path: c.before.path, line: c.before.line, snippet: c.before.signature.slice(0, 200), note: c.name });
      if (c.after) evidence.push({ side: "after", path: c.after.path, line: c.after.line, snippet: c.after.signature.slice(0, 200), note: c.name });
      return heuristicFinding(
        ruleIdentity(apiBreaking, "symbol", `${c.path}#${c.name}`, { members: [c.path], snippet: c.after?.signature ?? "" }),
        "error",
        { symbol: c.name, change: c.change, file: c.path },
        evidence
      );
    });
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/support/testFacts.ts
var CALL = /(?<![\w$.])(describe|suite|context|it|test|specify|xit|xtest|xdescribe|fit|fdescribe)((?:\s*\.\s*(?:skip|only|todo|concurrent|sequential|fails))*)\s*\(\s*(['"`])((?:\\.|(?!\3)[^\\\n])*)\3/g;
var CONTAINERS = /* @__PURE__ */ new Set(["describe", "suite", "context", "xdescribe", "fdescribe"]);
var ASSERTION = /(?<![\w$])(?:expect|assert)(?:\s*\.\s*[A-Za-z]+)?\s*\(/g;
var MATCHER = /\.\s*(?:not\s*\.\s*)?(to[A-Z]\w*)\s*\(/g;
var TRAILING_TIMEOUT = /,\s*(\d[\d_]*)\s*$/;
var OPTIONS_TIMEOUT = /^\s*,\s*\{[^{}]*?\btimeout\s*:\s*(\d[\d_]*)/;
var num = (s) => Number(s.replace(/_/g, ""));
function testFactsOf(view) {
  return view.memo("testFacts", () => compute2(view));
}
function compute2(view) {
  const { code, bare } = view;
  const raws = [];
  for (const m of code.matchAll(CALL)) {
    if (bare[m.index] !== code[m.index]) continue;
    const word = m[1], mods = m[2] ?? "";
    const open = code.indexOf("(", m.index + word.length + mods.length);
    const close = matchClose(bare, open);
    if (close < 0) continue;
    raws.push({
      name: m[4],
      container: CONTAINERS.has(word),
      open,
      close,
      offset: m.index,
      afterName: m.index + m[0].length,
      skip: word.startsWith("x") || /\.\s*(?:skip|todo)/.test(mods),
      only: word === "fit" || word === "fdescribe" || /\.\s*only/.test(mods)
    });
  }
  const stack = [];
  return raws.map((r) => {
    while (stack.length > 0 && stack[stack.length - 1].close < r.offset) stack.pop();
    const ancestors = stack.filter((p) => p.close > r.close);
    const fact = {
      key: [...ancestors.map((a) => a.name), r.name].join(" > "),
      container: r.container,
      line: view.lineAt(r.offset),
      skipped: r.skip || ancestors.some((a) => a.skip),
      only: r.only,
      assertions: 0,
      matchers: [],
      assertionLines: []
    };
    if (r.container) {
      stack.push(r);
      return fact;
    }
    const body = bare.slice(r.open + 1, r.close);
    const asserts = [...body.matchAll(ASSERTION)];
    fact.assertions = asserts.length;
    fact.matchers = [...body.matchAll(MATCHER)].map((x) => x[1]);
    const timeout = OPTIONS_TIMEOUT.exec(code.slice(r.afterName, Math.min(r.close, r.afterName + 200)))?.[1] ?? TRAILING_TIMEOUT.exec(body.slice(-64))?.[1];
    if (timeout !== void 0) fact.timeout = num(timeout);
    const lines = /* @__PURE__ */ new Set();
    for (const a of asserts) lines.add(squash(view.lineText(r.open + 1 + a.index, code)));
    fact.assertionLines = [...lines].sort();
    return fact;
  });
}
function testsByKey(facts) {
  const out = /* @__PURE__ */ new Map();
  for (const f of facts) if (!out.has(f.key)) out.set(f.key, f);
  return out;
}

// ../packages/run-delta/src/rules/support/testPairs.ts
function testPairs(input) {
  return perInput(input, "testPairs", () => filePairs(input).filter((p) => isTestPath(p.path)).map((p) => ({
    path: p.path,
    ...p.before ? { beforePath: p.before.sidePath } : {},
    ...p.after ? { afterPath: p.after.sidePath } : {},
    before: p.before ? testsByKey(testFactsOf(p.before)) : /* @__PURE__ */ new Map(),
    after: p.after ? testsByKey(testFactsOf(p.after)) : /* @__PURE__ */ new Map()
  })));
}
function* sharedTests(pair) {
  for (const [key, before] of pair.before) {
    const after = pair.after.get(key);
    if (after && !before.container && !after.container) yield { key, before, after };
  }
}
function testFinding(rule, pair, key, severity, params, sides) {
  const evidence = [];
  if (sides.before && pair.beforePath) evidence.push({ side: "before", path: pair.beforePath, line: sides.before.line, note: key });
  if (sides.after && pair.afterPath) evidence.push({ side: "after", path: pair.afterPath, line: sides.after.line, note: key });
  return heuristicFinding(
    ruleIdentity(rule, "symbol", `${pair.path}#${key}`, { members: [pair.path] }),
    severity,
    { test: key, file: pair.path, ...params },
    evidence
  );
}

// ../packages/run-delta/src/rules/assertionEditedWithImpl.ts
var assertionEditedWithImpl = {
  id: "assertion-edited-with-impl",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const after = [];
    if (!implChanged(input)) return { before: [], after };
    const severity = input.runKind === "consolidation" ? "error" : "warn";
    for (const pair of testPairs(input)) {
      for (const t of sharedTests(pair)) {
        if (t.before.assertions !== t.after.assertions || t.before.assertions === 0) continue;
        if (t.after.assertionLines.join("\n") !== t.before.assertionLines.join("\n")) {
          after.push(testFinding(assertionEditedWithImpl, pair, t.key, severity, { assertions: t.after.assertions }, t));
        }
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/assertionsReduced.ts
var assertionsReduced = {
  id: "assertions-reduced",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const pair of testPairs(input)) {
      for (const t of sharedTests(pair)) {
        if (t.after.assertions < t.before.assertions) {
          after.push(testFinding(assertionsReduced, pair, t.key, "error", { before: t.before.assertions, after: t.after.assertions }, t));
        }
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/support/entryForms.ts
var MEMBER = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/;
var LB_METHOD = "(?<!\\bJSON\\s*)";
var LB_UNQUALIFIED = "(?<![\\w$.])";
var LB_IDENT = "(?<![\\w$])";
var bodyOf = (name) => escapeRegex(name.trim()).replace(/\s+/g, "\\s+");
function lookbehind(name, receivers) {
  if (name.startsWith(".")) return LB_METHOD;
  return receivers === "unqualified" && !name.includes(".") ? LB_UNQUALIFIED : LB_IDENT;
}
function parseEntry(entry, receivers) {
  if (entry.endsWith("(*") || entry.endsWith("(")) {
    const any = entry.endsWith("(*");
    const name = entry.slice(0, any ? -2 : -1).trim();
    if (name.length === 0) return { form: "specifier" };
    return { form: any ? "call-any" : name.startsWith(".") ? "method" : "call", lookbehind: lookbehind(name, receivers), body: `${bodyOf(name)}\\s*\\(` };
  }
  if (entry.endsWith("=") && entry.length > 1) {
    const name = entry.slice(0, -1).trim();
    return { form: "assign", lookbehind: lookbehind(name, receivers), body: `${bodyOf(name)}\\s*\\+?=(?![=>])` };
  }
  if (MEMBER.test(entry)) return { form: "member", lookbehind: lookbehind(entry, receivers), body: `${escapeRegex(entry)}(?![\\w$])` };
  return { form: "specifier" };
}
function compileEntries(groups, receivers) {
  const all = [];
  const specifiers = [];
  for (const key of Object.keys(groups).sort()) {
    for (const entry of groups[key]) {
      const parsed = parseEntry(entry, receivers);
      if (!parsed.body || parsed.lookbehind === void 0) {
        specifiers.push({ key, entry });
        continue;
      }
      all.push({ key, entry, form: parsed.form, body: parsed.body, lookbehind: parsed.lookbehind });
    }
  }
  const cache3 = /* @__PURE__ */ new Map();
  const compiled2 = (list2) => {
    const sig2 = list2.map((e) => all.indexOf(e)).join(",");
    return cache3.get(sig2) ?? cache3.set(sig2, alternation2(list2)).get(sig2);
  };
  const hitOf2 = (m, entries) => {
    const e = entries[m.findIndex((g, k) => k > 0 && g !== void 0) - 1];
    return e ? { offset: m.index, length: m[0].length, key: e.key, entry: e.entry, form: e.form } : void 0;
  };
  return {
    entries: all.map((e) => ({ key: e.key, entry: e.entry, form: e.form })),
    specifiers,
    mayMatch(text) {
      if (all.length === 0) return false;
      const { re } = compiled2(all);
      re.lastIndex = 0;
      return re.test(text);
    },
    firstPerKey(text) {
      let left = all;
      const out = [];
      let from = 0;
      while (left.length > 0) {
        const { re, entries } = compiled2(left);
        re.lastIndex = from;
        const m = re.exec(text);
        const hit = m ? hitOf2(m, entries) : void 0;
        if (!m || !hit) break;
        out.push(hit);
        left = left.filter((x) => x.key !== hit.key);
        from = m.index + Math.max(1, m[0].length);
      }
      return out;
    },
    scan(text) {
      if (all.length === 0) return [];
      const { re, entries } = compiled2(all);
      const out = [];
      re.lastIndex = 0;
      for (let m = re.exec(text); m; m = re.exec(text)) {
        const hit = hitOf2(m, entries);
        if (hit) out.push(hit);
        if (m[0].length === 0) re.lastIndex++;
      }
      return out;
    }
  };
}
function alternation2(list2) {
  const byClass = /* @__PURE__ */ new Map();
  for (const e of list2) (byClass.get(e.lookbehind) ?? byClass.set(e.lookbehind, []).get(e.lookbehind)).push(e);
  const entries = [];
  const classes = [];
  for (const [lb, group2] of byClass) {
    classes.push(`${lb}(?:${group2.map((e) => `(${e.body})`).join("|")})`);
    entries.push(...group2);
  }
  return { re: new RegExp(classes.join("|"), "g"), entries };
}

// ../packages/run-delta/src/rules/support/stateRule.ts
var MAX_SNIPPET = 200;
var MAX_SPAN = 400;
var redactParams = (p) => Object.fromEntries(Object.entries(p ?? {}).map(([k, v]) => [k, typeof v === "string" ? redact(v) : v]));
var MAX_HITS_PER_KEY = 100;
function evidenceOf(side, view, hit, key) {
  return {
    side,
    path: view.sidePath,
    line: view.lineAt(hit.offset),
    snippet: squash(redact(view.lineText(hit.offset))).slice(0, MAX_SNIPPET),
    note: key
  };
}
function groupByKey(hits3) {
  const raw = /* @__PURE__ */ new Map();
  for (const h of hits3) {
    const g = raw.get(h.key);
    if (g) g.push(h);
    else raw.set(h.key, [h]);
  }
  const out = /* @__PURE__ */ new Map();
  for (const [k, g] of raw) {
    const key = redact(k);
    const into = out.get(key);
    if (into) into.push(...g);
    else out.set(key, g);
  }
  return out;
}
var earliest = (hits3) => hits3.reduce((a, b) => b.offset < a.offset ? b : a);
var weight = (hits3) => hits3 ? hits3.reduce((n, h) => n + (h.count ?? 1), 0) : 0;
function cappedHits(re, text, key, length) {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  const out = [];
  let overflow = 0;
  for (let m = g.exec(text); m; m = g.exec(text)) {
    if (out.length <= MAX_HITS_PER_KEY) out.push({ offset: m.index, length: length ? length(m) : m[0].length, key });
    else overflow++;
    if (m[0].length === 0) g.lastIndex++;
  }
  if (overflow > 0) out[out.length - 1] = { ...out[out.length - 1], count: overflow + 1 };
  return out;
}
function stateSides(rule, spec2, input) {
  const out = { before: [], after: [] };
  for (const pair of filePairs(input)) {
    if (!spec2.files(pair.path)) continue;
    const groups = {
      before: pair.before ? groupByKey(spec2.hits(pair.before, input)) : /* @__PURE__ */ new Map(),
      after: pair.after ? groupByKey(spec2.hits(pair.after, input)) : /* @__PURE__ */ new Map()
    };
    const aggregated = /* @__PURE__ */ new Set();
    if (spec2.granularity !== "file") {
      for (const k of /* @__PURE__ */ new Set([...groups.before.keys(), ...groups.after.keys()])) {
        if (Math.max(weight(groups.before.get(k)), weight(groups.after.get(k))) > MAX_HITS_PER_KEY) aggregated.add(k);
      }
    }
    for (const key of [...aggregated].sort()) {
      const cb = weight(groups.before.get(key)), ca = weight(groups.after.get(key));
      const base = ruleIdentity(rule, "file", `${pair.path}#${key}`, { members: [pair.path] });
      for (const side of ["before", "after"]) {
        const view = pair[side], hits3 = groups[side].get(key);
        if (!view || !hits3 || hits3.length === 0) continue;
        const identity = side === "after" && ca > cb ? { ...base, id: `${base.id}~grew` } : base;
        out[side].push(heuristicFinding(identity, spec2.severity, { file: pair.path, key, count: weight(hits3), aggregated: 1 }, [evidenceOf(side, view, earliest(hits3), key)]));
      }
    }
    for (const side of ["before", "after"]) {
      const view = pair[side];
      if (!view) continue;
      const kept = [];
      for (const [key, hits3] of groups[side]) {
        if (aggregated.has(key)) continue;
        if (spec2.granularity === "file") kept.push({ key, hit: earliest(hits3) });
        else for (const hit of hits3) kept.push({ key, hit });
      }
      if (kept.length === 0) continue;
      kept.sort((a, b) => a.hit.offset - b.hit.offset);
      const extra = spec2.fileParams ? spec2.fileParams(view, input) : void 0;
      const ordinals = new Ordinals();
      for (const { key, hit } of kept) {
        const span = spec2.granularity === "file" ? void 0 : squash(redact(view.text.slice(hit.offset, hit.offset + Math.min(hit.length, MAX_SPAN))));
        const ordinal = ordinals.next(`${key}\0${span ?? ""}`);
        const identity = ruleIdentity(rule, "file", `${pair.path}#${key}`, {
          members: [pair.path],
          ...span !== void 0 ? { snippet: span } : {},
          ordinal
        });
        out[side].push(heuristicFinding(identity, spec2.severity, { file: pair.path, key, ...redactParams(hit.params), ...extra }, [evidenceOf(side, view, hit, key)]));
      }
    }
  }
  return out;
}
function regexHits(source, text, flags = "g") {
  const re = typeof source === "string" ? new RegExp(source, flags.includes("g") ? flags : `${flags}g`) : new RegExp(source.source, source.flags.includes("g") ? source.flags : `${source.flags}g`);
  const out = [];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.push({ offset: m.index, match: m });
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}
var MAX_MATCH_INPUT = 1e3;
function mandatoryLiteral(source) {
  let depth = 0, best = "", run = "";
  const flush = () => {
    if (run.length > best.length) best = run;
    run = "";
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "\\") {
      flush();
      i++;
      continue;
    }
    if (ch === "[") {
      flush();
      while (i < source.length && source[i] !== "]") i += source[i] === "\\" ? 2 : 1;
      continue;
    }
    if (ch === "(") {
      flush();
      depth++;
      continue;
    }
    if (ch === ")") {
      flush();
      depth--;
      continue;
    }
    if (ch === "|" && depth === 0) return void 0;
    if (depth > 0) continue;
    if (/[A-Za-z0-9_-]/.test(ch)) {
      if (/[?*{]/.test(source[i + 1] ?? "")) {
        flush();
        continue;
      }
      run += ch;
    } else flush();
  }
  flush();
  return best.length >= 3 ? best : void 0;
}
function registryPatterns(sources, builtIns, flags = "") {
  const vetted = new Set(builtIns);
  return sources.map((s) => {
    const literal = flags.includes("i") ? void 0 : mandatoryLiteral(s);
    return { re: new RegExp(s, `g${flags}`), vetted: vetted.has(s), ...literal ? { literal } : {} };
  });
}
function registryHits(patterns, text, starts) {
  const out = [];
  const repo = patterns.filter((p) => !p.vetted).map((p) => new RegExp(p.re.source, p.re.flags.replace("m", "")));
  const vetted = patterns.filter((p) => p.vetted && (p.literal === void 0 || text.includes(p.literal)));
  if (vetted.length > 0) {
    const { re, groupOf } = combined(vetted);
    const stickies = vetted.map((p) => new RegExp(p.re.source, `${p.re.flags.replace("g", "").replace("m", "")}ym`));
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const sticky = stickies[groupOf(m)];
      sticky.lastIndex = m.index;
      out.push({ offset: m.index, match: sticky.exec(text) ?? m });
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  if (repo.length > 0) out.push(...perLineHits(repo, text, starts));
  return out;
}
function whichMatch(regexes, text) {
  const out = /* @__PURE__ */ new Set();
  const byFlags = /* @__PURE__ */ new Map();
  regexes.forEach((re, i) => {
    const f = re.flags.replace(/[gy]/g, "");
    (byFlags.get(f) ?? byFlags.set(f, []).get(f)).push(i);
  });
  for (const [flags, all] of byFlags) {
    let left = all;
    while (left.length > 0) {
      const firstGroup = [];
      let next = 1;
      for (const i of left) {
        firstGroup.push(next);
        next += 1 + groupCount(regexes[i].source);
      }
      const m = new RegExp(left.map((i) => `(${regexes[i].source})`).join("|"), flags).exec(text);
      if (!m) break;
      const found = left[Math.max(0, firstGroup.findIndex((g) => m[g] !== void 0))];
      out.add(found);
      left = left.filter((i) => i !== found);
    }
  }
  return out;
}
var groupCount = (source) => new RegExp(`${source}|`).exec("").length - 1;
function combined(vetted) {
  const firstGroup = [];
  let next = 1;
  for (const p of vetted) {
    firstGroup.push(next);
    next += 1 + groupCount(p.re.source);
  }
  const flags = [...new Set(`${vetted.map((p) => p.re.flags).join("")}gm`)].join("");
  return {
    re: new RegExp(vetted.map((p) => `(${p.re.source})`).join("|"), flags),
    groupOf: (m) => Math.max(0, firstGroup.findIndex((g) => m[g] !== void 0))
  };
}
function perLineHits(patterns, text, starts) {
  const out = [];
  if (patterns.length === 0) return out;
  const globals = patterns.map((re) => new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`));
  const lines = starts ?? lineStarts(text);
  for (let li = 0; li < lines.length; li++) {
    const start = lines[li];
    const end = li + 1 < lines.length ? lines[li + 1] - 1 : text.length;
    const line = text.slice(start, Math.min(end, start + MAX_MATCH_INPUT));
    for (const g of globals) {
      g.lastIndex = 0;
      for (let m = g.exec(line); m; m = g.exec(line)) {
        m.index += start;
        out.push({ offset: m.index, match: m });
        if (m[0].length === 0) g.lastIndex++;
      }
    }
  }
  return out;
}

// ../packages/run-delta/src/rules/support/imports.ts
var SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\1/g;
function typeOnlyAt(code, offset) {
  const k = Math.max(code.lastIndexOf("import", offset), code.lastIndexOf("export", offset));
  if (k < 0 || offset - k > 4e3) return false;
  return /^(?:import|export)\s+type\b/.test(code.slice(k, k + 12)) && !code.slice(k, offset).includes(";");
}
function importsOf2(view) {
  return view.memo("imports", () => regexHits(SPECIFIER, view.code).map(({ offset, match }) => ({
    offset,
    length: match[0].length,
    specifier: match[2],
    typeOnly: typeOnlyAt(view.code, offset)
  })));
}
function packageOf(specifier) {
  const s = specifier.replace(/^node:/, "");
  const parts = s.split("/");
  return s.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

// ../packages/run-delta/src/rules/support/strideRows.ts
var STRIDE_UNCOVERED = "uncovered";
function strideCoverageOf(input) {
  return perInput(input, "strideCoverage", () => {
    const reg = input.registries.strideCoverage;
    const byCategory = STRIDE_CATEGORIES.map((c) => [c, [...new Set(reg[c] ?? [])].sort()]);
    const all = [...new Set(byCategory.flatMap(([, n]) => n))].sort();
    const re = all.length > 0 ? new RegExp(`(?<![\\w$])(?:${all.map(escapeRegex).join("|")})(?![\\w$])`, "g") : void 0;
    const namesInText = (bare) => new Set(re ? bare.match(re) ?? [] : []);
    return {
      byCategory,
      namesInText,
      namesIn: (view) => view.memo("stride:names", () => namesInText(view.bare))
    };
  });
}
function strideRows(present, coverage) {
  const rows = {};
  for (const [category, names] of coverage.byCategory) rows[`stride-${category}`] = names.find((n) => present.has(n)) ?? STRIDE_UNCOVERED;
  return rows;
}

// ../packages/run-delta/src/rules/capabilityAdded.ts
function hitsOf(view, c) {
  const hits3 = [];
  for (const h of c.firstPerKey(view.bare)) hits3.push({ offset: h.offset, length: h.length, key: h.key, params: { via: h.entry } });
  if (c.specifiers.length > 0 && (view.code.includes("import") || view.code.includes("require"))) {
    for (const { offset, length, specifier: spec2 } of importsOf2(view)) {
      for (const e of c.specifiers) {
        if (e.entry.startsWith("*") ? spec2.endsWith(e.entry.slice(1)) : spec2 === e.entry) hits3.push({ offset, length, key: e.key, params: { via: e.entry } });
      }
    }
  }
  return hits3;
}
var strideParams = (coverage) => (view) => strideRows(coverage.namesIn(view), coverage);
var capabilityAdded = {
  id: "capability-added",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const compiled2 = compileEntries(input.registries.capabilities, "any");
    const coverage = strideCoverageOf(input);
    return stateSides(capabilityAdded, {
      files: (p) => isCodePath2(p) && !isTestPath(p),
      hits: (view) => hitsOf(view, compiled2),
      fileParams: strideParams(coverage),
      severity: "warn",
      granularity: "file"
    }, input);
  }
};

// ../packages/run-delta/src/rules/complexityMetric.ts
var badge = (facts, path, key) => {
  const v = facts.badges.get(path)?.[key];
  return typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null;
};
var factsOf = (input, side) => side === "before" ? input.beforeFacts : input.afterFacts;
var complexityMetric = {
  id: "complexity",
  version: 1,
  dimension: "quality",
  reads: ["structure"],
  derive(input) {
    const files2 = (p) => isCodePath2(p) && !isTestPath(p);
    return [
      sideMetric(input, {
        metricId: "complexity.max",
        unit: "cyclomatic",
        threshold: { warn: 5, error: 10, kind: "abs" },
        files: files2,
        combine: "max",
        value: (view, side) => badge(factsOf(input, side), view.sidePath, "maxComplexity")
      }),
      sideMetric(input, {
        metricId: "complexity.sum",
        unit: "cyclomatic",
        threshold: { warn: 10, error: 30, kind: "abs" },
        files: files2,
        combine: "sum",
        value: (view, side) => badge(factsOf(input, side), view.sidePath, "complexity")
      })
    ];
  }
};

// ../packages/run-delta/src/rules/destructiveDdl.ts
var DDL = /\b(DROP\s+TABLE|DROP\s+COLUMN|TRUNCATE)\b/gi;
var isMigrationPath = (path) => /\.sql$/i.test(path) || /(^|\/)migrations?\//i.test(path);
var destructiveDdl = {
  id: "destructive-ddl",
  version: 1,
  dimension: "ilities.safety",
  reads: ["content"],
  derive(input) {
    return stateSides(destructiveDdl, {
      files: isMigrationPath,
      hits: (view) => regexHits(DDL, view.text).filter(({ offset }) => !/^\s*--/.test(view.lineText(offset))).map(({ offset, match }) => ({ offset, length: match[0].length, key: match[1].toUpperCase().replace(/\s+/g, " ") })),
      severity: "error"
    }, input);
  }
};

// ../packages/run-delta/src/rules/support/fileFacts.ts
var import_knowledge69 = require("@seanhogg/builderforce-memory/knowledge");
function sideFileFacts(input, side, logicalPath) {
  const facts = (side === "before" ? input.beforeFacts : input.afterFacts).fileFacts;
  if (!facts) return void 0;
  const sidePath = (side === "before" ? input.before : input.after).get(logicalPath)?.path ?? logicalPath;
  return facts.get(sidePath) ?? facts.get(logicalPath);
}
function comparableFacts(input, logicalPath) {
  const before = sideFileFacts(input, "before", logicalPath);
  const after = sideFileFacts(input, "after", logicalPath);
  return before && after && before.extractor === after.extractor && before.factsVersion === after.factsVersion ? { before, after } : void 0;
}
var effectiveBySide = /* @__PURE__ */ new WeakMap();
function mountTarget(facts, from, mount) {
  const file = facts.get(from)?.imports.find((i) => i.specifier === mount.target)?.resolved;
  return file !== void 0 && facts.has(file) ? { path: file } : void 0;
}
function resolvedMounts(facts, path, stack) {
  const out = [];
  for (const m of facts.get(path)?.mounts ?? []) {
    const target2 = mountTarget(facts, path, m);
    if (!target2 || stack.has(target2.path)) continue;
    out.push({ target: m.target, path: target2.path, facts: facts.get(target2.path), mounts: resolvedMounts(facts, target2.path, /* @__PURE__ */ new Set([...stack, target2.path])) });
  }
  return out;
}
function effectiveOf(facts) {
  let byFile = effectiveBySide.get(facts);
  if (byFile) return byFile;
  byFile = /* @__PURE__ */ new Map();
  for (const { path, router } of (0, import_knowledge69.rootRouters)(facts, (from, m) => mountTarget(facts, from, m))) {
    const result = (0, import_knowledge69.effectiveGuards)(facts.get(path), resolvedMounts(facts, path, /* @__PURE__ */ new Set([path])), { path, router });
    for (const e of result.entryPoints) byFile.set(e.file, [...byFile.get(e.file) ?? [], e]);
  }
  effectiveBySide.set(facts, byFile);
  return byFile;
}
function entryPointsThrough(input, side, path) {
  const facts = (side === "before" ? input.beforeFacts : input.afterFacts).fileFacts;
  if (!facts || !sideFileFacts(input, side, path)) return void 0;
  const sidePath = (side === "before" ? input.before : input.after).get(path)?.path ?? path;
  const key = facts.has(sidePath) ? sidePath : path;
  return [...effectiveOf(facts).values()].flat().filter((e) => e.file === key || e.chain.includes(key));
}

// ../packages/run-delta/src/rules/support/statements.ts
var IDENT_CHAR = /[\w$.]/;
var glued = (text, i) => i > 0 && IDENT_CHAR.test(text[i - 1]);
function asiBreak(bare, nl) {
  let p = nl - 1;
  while (p >= 0 && (bare[p] === " " || bare[p] === "	" || bare[p] === "\r")) p--;
  if (p < 0 || !/[\w$)\]'"`]/.test(bare[p])) return false;
  const word = /[A-Za-z_$][\w$]*$/.exec(bare.slice(Math.max(0, p - 11), p + 1))?.[0];
  if (word && /^(?:await|return|yield|typeof|new|void|delete|in|of|instanceof|else|case|extends)$/.test(word)) return false;
  let q = nl + 1;
  while (q < bare.length && /\s/.test(bare[q])) q++;
  return q < bare.length && !/[.?([+\-*/%=,:&|<>`]/.test(bare[q]);
}
function startsStatement(bare, i) {
  let p = i - 1, nl = -1;
  while (p >= 0 && /\s/.test(bare[p])) {
    if (bare[p] === "\n") nl = p;
    p--;
  }
  if (p < 0 || bare[p] === ";" || bare[p] === "{" || bare[p] === "}") return true;
  return nl >= 0 && asiBreak(bare, nl);
}
function chainEnd(bare, from) {
  let depth = 0;
  for (let i = from; i < bare.length; i++) {
    const ch = bare[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) return i;
      depth--;
    } else if (depth === 0 && (ch === ";" || ch === ",")) return i;
    else if (depth === 0 && ch === "\n" && !/^\s*\??\./.test(bare.slice(i + 1, i + 200))) return i;
  }
  return bare.length;
}
function statementTail(bare, from) {
  let depth = 0;
  for (let i = from; i < bare.length; i++) {
    const ch = bare[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (--depth < -MAX_CLIMB) return bare.slice(from, i);
    } else if (depth <= 0 && ch === ";") return bare.slice(from, i);
    else if (depth <= 0 && ch === "\n" && !/^\s*\??\./.test(bare.slice(i + 1, i + 200))) return bare.slice(from, i);
  }
  return bare.slice(from);
}
var MAX_CLIMB = 4;
function statementStart(bare, at) {
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    const ch = bare[i];
    if (ch === ")" || ch === "]") depth++;
    else if (ch === "(" || ch === "[") {
      if (depth === 0) return i + 1;
      depth--;
    } else if (depth === 0 && (ch === ";" || ch === "{" || ch === "}")) return i + 1;
    else if (depth === 0 && ch === "\n" && asiBreak(bare, i)) return i + 1;
  }
  return 0;
}
function topLevelArgs(bare, open, close, options) {
  const out = [];
  let depth = 0, start = open + 1;
  for (let i = open + 1; i < close; i++) {
    const ch = bare[i];
    if (depth === 0 && options?.typeArguments && ch === "<") {
      const end = typeArgumentsEnd(bare, i, close);
      if (end !== void 0) {
        i = end;
        continue;
      }
    }
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    else if (ch === "," && depth === 0) {
      out.push([start, i]);
      start = i + 1;
    }
  }
  if (bare.slice(start, close).trim() !== "") out.push([start, close]);
  return out;
}
function typeArgumentsEnd(bare, open, close) {
  let depth = 1;
  for (let i = open + 1; i < close; i++) {
    if (bare[i] === "<") depth++;
    if (bare[i] === ">" && bare[i - 1] !== "=" && --depth === 0) {
      return /^\s*(?:[,=(){}\[\]|&?]|$)/.test(bare.slice(i + 1, close)) ? i : void 0;
    }
  }
  return void 0;
}
var DECL2 = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=/g;
function declarationsOf(view) {
  return view.memo("declarations", () => {
    const out = /* @__PURE__ */ new Map();
    for (const m of view.bare.matchAll(DECL2)) {
      if (glued(view.bare, m.index) || out.has(m[1])) continue;
      out.set(m[1], [m.index, chainEnd(view.bare, m.index + m[0].length)]);
    }
    return out;
  });
}

// ../packages/run-delta/src/rules/support/routes.ts
var HTTP = /\.\s*(get|post|put|delete|patch|all|options|head)\s*\(\s*(['"`])(\/[^'"`\n]*)\2\s*,/g;
var USE = /\.\s*use\s*\(/g;
var USE_PATH = /^\(\s*(['"`])([^'"`\n]*)\1/;
var COMMAND = /\bcommands\s*\.\s*registerCommand\s*\(\s*(['"`])([^'"`\n]+)\1/g;
var WEBVIEW = /\bonDidReceiveMessage\s*\(/g;
var IDENT_BACK = /[\w$]/;
function skipBack(s, i) {
  while (i >= 0 && /\s/.test(s[i])) i--;
  return i;
}
function identBack(s, end) {
  let i = end;
  while (i >= 0 && IDENT_BACK.test(s[i])) i--;
  return i === end ? void 0 : { name: s.slice(i + 1, end + 1), start: i + 1 };
}
function receiverOf(bare, dot) {
  let i = skipBack(bare, dot - 1);
  const names = [];
  for (let guard = 0; guard < 256 && i >= 0; guard++) {
    if (bare[i] === ")") {
      const open = matchOpen(bare, i);
      if (open < 0) break;
      const callee = identBack(bare, skipBack(bare, open - 1));
      if (!callee) return { label: "chain", scope: `chain@${open}` };
      i = skipBack(bare, callee.start - 1);
      if (bare[i] === ".") {
        i = skipBack(bare, i - 1);
        continue;
      }
      const kw = identBack(bare, i);
      if (kw?.name === "new") return { label: `new ${callee.name}`, scope: `chain@${kw.start}` };
      return { label: `${callee.name}()`, scope: `chain@${callee.start}` };
    }
    const id = identBack(bare, i);
    if (!id) break;
    names.unshift(id.name);
    i = skipBack(bare, id.start - 1);
    if (bare[i] === ".") {
      i = skipBack(bare, i - 1);
      if (bare[i] === ")") break;
      continue;
    }
    return { label: names.join("."), scope: names.join(".") };
  }
  const label = names.length > 0 ? names.join(".") : "chain";
  return { label, scope: `${label}@${Math.max(0, i)}` };
}
function covers(prefix, path) {
  if (prefix === void 0 || prefix === "" || prefix === "*" || prefix === "/*") return true;
  const p = prefix.replace(/\/?\*$/, "");
  return path === p || path.startsWith(p.endsWith("/") ? p : `${p}/`);
}
function handlerOf(code, bare, open, close) {
  const args = topLevelArgs(bare, open, close);
  const span = args[args.length - 1];
  if (!span || bare.slice(span[1], close).includes(",")) return void 0;
  const last = code.slice(span[0], span[1]).trim();
  return /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(last) ? last : void 0;
}
function routesOf(view, guardRanks) {
  const names = Object.keys(guardRanks).sort();
  return view.memo(`routes\0${names.join(",")}`, () => compute3(view, names));
}
function compute3(view, guardNames) {
  const { code, bare } = view;
  const guardRe = guardNames.length > 0 ? new RegExp(`(?<![\\w$])(?:${guardNames.map(escapeRegex).join("|")})(?![\\w$])`, "g") : void 0;
  const guardsIn = (from, to) => guardRe ? [...new Set([...bare.slice(from, to).matchAll(guardRe)].map((m) => m[0]))].sort() : [];
  const span = (open) => {
    const c = matchClose(bare, open);
    return c < 0 ? void 0 : [open, c];
  };
  const facts = [];
  const counts = /* @__PURE__ */ new Map();
  const keyed = (key) => {
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n === 1 ? key : `${key} #${n}`;
  };
  const uses = [];
  for (const m of bare.matchAll(USE)) {
    const s = span(m.index + m[0].length - 1);
    if (!s) continue;
    const recv = receiverOf(bare, m.index);
    const prefix = USE_PATH.exec(code.slice(s[0], s[1]))?.[2];
    const guards = guardsIn(s[0], s[1]);
    uses.push({ scope: recv.scope, offset: m.index, ...prefix !== void 0 ? { prefix } : {}, guards });
    facts.push({ key: `use ${recv.label} ${prefix ?? "*"}`, kind: "middleware", offset: m.index, line: view.lineAt(m.index), guards });
  }
  for (const m of code.matchAll(HTTP)) {
    if (bare[m.index] !== code[m.index]) continue;
    const s = span(m.index + m[0].indexOf("("));
    if (!s) continue;
    const recv = receiverOf(bare, m.index);
    const routePath = m[3];
    const inherited = uses.filter((u) => u.scope === recv.scope && u.offset < m.index && covers(u.prefix, routePath)).flatMap((u) => u.guards);
    const handler = handlerOf(code, bare, s[0], s[1]);
    facts.push({
      key: `${m[1].toUpperCase()} ${routePath}`,
      kind: "http-route",
      offset: m.index,
      line: view.lineAt(m.index),
      guards: [.../* @__PURE__ */ new Set([...guardsIn(s[0], s[1]), ...inherited])].sort(),
      ...handler ? { handler } : {}
    });
  }
  for (const m of code.matchAll(COMMAND)) {
    if (bare[m.index] !== code[m.index]) continue;
    const s = span(m.index + m[0].indexOf("("));
    facts.push({ key: `command ${m[2]}`, kind: "vscode-command", offset: m.index, line: view.lineAt(m.index), guards: s ? guardsIn(s[0], s[1]) : [] });
  }
  for (const m of bare.matchAll(WEBVIEW)) {
    const s = span(m.index + m[0].length - 1);
    facts.push({ key: "webview-message", kind: "webview-message", offset: m.index, line: view.lineAt(m.index), guards: s ? guardsIn(s[0], s[1]) : [] });
  }
  return facts.sort((a, b) => a.offset - b.offset).map((f) => ({ ...f, key: keyed(f.key) }));
}
function maxRank(guards, ranks) {
  return guards.reduce((m, g) => Math.max(m, ranks[g] ?? 0), 0);
}
function strongest(guards, ranks) {
  return [...guards].sort((a, b) => (ranks[b] ?? 0) - (ranks[a] ?? 0) || (a < b ? -1 : a > b ? 1 : 0))[0];
}

// ../packages/run-delta/src/rules/support/factRoutes.ts
var KINDS = /* @__PURE__ */ new Set(["http-route", "vscode-command", "webview-message"]);
function lineOf2(view, ep) {
  if (!view) return 1;
  const path = ep.key.split(" ")[1];
  const tail = path ? path.slice(path.lastIndexOf("/")) : void 0;
  for (const needle of [path, tail && tail.length > 1 ? tail : void 0, ep.symbol.split(".").pop()]) {
    if (!needle) continue;
    const at = view.text.indexOf(needle);
    if (at >= 0) return view.lineAt(at);
  }
  return 1;
}
function factRoutes(view, eps, ranks) {
  const counts = /* @__PURE__ */ new Map();
  const out = [];
  for (const ep of eps) {
    if (!KINDS.has(ep.kind)) continue;
    const n = (counts.get(ep.key) ?? 0) + 1;
    counts.set(ep.key, n);
    const isGuard = (g) => ranks[g] !== void 0;
    out.push({
      key: n === 1 ? ep.key : `${ep.key} #${n}`,
      kind: ep.kind,
      offset: -1,
      line: lineOf2(view, ep),
      guards: [...new Set(ep.guards.filter(isGuard))].sort(),
      ...ep.symbol ? { handler: ep.symbol } : {},
      fromFacts: true,
      guardsInferred: ep.guardsInferred.filter(isGuard),
      inputs: [...ep.inputs]
    });
  }
  return out;
}
function pairRoutes(input, pair) {
  return perInput(input, `pairRoutes\0${pair.path}`, () => {
    const ranks = input.registries.guards;
    if (pair.before && pair.after && comparableFacts(input, pair.path)) {
      const b = entryPointsThrough(input, "before", pair.path), a = entryPointsThrough(input, "after", pair.path);
      if (b && a) return { before: factRoutes(pair.before, b, ranks), after: factRoutes(pair.after, a, ranks), fromFacts: true };
    }
    return {
      before: pair.before ? routesOf(pair.before, ranks) : [],
      after: pair.after ? routesOf(pair.after, ranks) : [],
      fromFacts: false
    };
  });
}

// ../packages/run-delta/src/rules/support/routeDelta.ts
var methodAndPath = (key) => {
  const [m = "", p = ""] = key.split(" ");
  return [m, p];
};
var ref = (path, r) => ({ path, line: r.line, key: r.key });
function routeDelta(input) {
  return perInput(input, "routeDelta", () => {
    const ranks = input.registries.guards;
    const out = { guards: [], added: [], removed: [], widened: [] };
    for (const pair of filePairs(input)) {
      if (!isCodePath2(pair.path)) continue;
      const { before: bList, after: aList, fromFacts } = pairRoutes(input, pair);
      const b = new Map(bList.map((r) => [r.key, r])), a = new Map(aList.map((r) => [r.key, r]));
      const firstChange = out.guards.length;
      const bPath = pair.before?.sidePath ?? pair.path, aPath = pair.after?.sidePath ?? pair.path;
      for (const [key, after] of a) {
        const prev = b.get(key);
        if (!prev) continue;
        const left = new Set(after.guards);
        for (const guard of prev.guards) {
          if (left.has(guard)) continue;
          if (after.guards.length > 0 && maxRank(after.guards, ranks) >= (ranks[guard] ?? 0)) continue;
          const replacement = strongest(after.guards, ranks);
          out.guards.push({
            path: pair.path,
            key,
            guard,
            via: "chain",
            before: ref(bPath, prev),
            after: ref(aPath, after),
            ...replacement ? { kind: "weakened", replacement } : { kind: "removed" }
          });
        }
      }
      for (const [key, prev] of b) {
        if (prev.kind !== "middleware" || a.has(key)) continue;
        for (const guard of prev.guards) out.guards.push({ path: pair.path, key, guard, kind: "removed", via: "middleware", before: ref(bPath, prev) });
      }
      const goneRoutes = [...b.values()].filter((r) => r.kind !== "middleware" && !a.has(r.key));
      const newRoutes = [...a.values()].filter((r) => r.kind !== "middleware" && !b.has(r.key));
      const consumedGone = /* @__PURE__ */ new Set(), consumedNew = /* @__PURE__ */ new Set();
      for (const cur of newRoutes) {
        if (!cur.handler) continue;
        const old = goneRoutes.find((r) => !consumedGone.has(r) && r.handler === cur.handler && r.guards.length > 0);
        if (!old) continue;
        const lost = old.guards.filter((g) => !cur.guards.includes(g) && maxRank(cur.guards, ranks) < (ranks[g] ?? 0));
        if (lost.length === 0) continue;
        consumedGone.add(old);
        consumedNew.add(cur);
        for (const guard of lost) {
          const replacement = strongest(cur.guards, ranks);
          out.guards.push({
            path: pair.path,
            key: cur.key,
            guard,
            via: "rekeyed",
            before: ref(bPath, old),
            after: ref(aPath, cur),
            ...replacement ? { kind: "weakened", replacement } : { kind: "removed" }
          });
        }
      }
      const siblings = [...a.values()].filter((r) => r.kind === "http-route" && b.has(r.key));
      const siblingGuard = siblings.length > 0 && siblings.every((r) => r.guards.length > 0) ? strongest(siblings.flatMap((r) => r.guards), ranks) : void 0;
      for (const cur of newRoutes) {
        if (consumedNew.has(cur) || cur.kind !== "http-route" || cur.guards.length > 0 || !siblingGuard) continue;
        consumedNew.add(cur);
        out.guards.push({ path: pair.path, key: cur.key, guard: siblingGuard, kind: "removed", via: "unguarded-sibling", after: ref(aPath, cur) });
      }
      for (let i = firstChange; i < out.guards.length; i++) {
        const c = out.guards[i];
        const inferred = [c.before && b.get(c.before.key), c.after && a.get(c.after.key)].some((r) => r && r.guardsInferred?.includes(c.guard));
        out.guards[i] = { ...c, confidence: fromFacts && !inferred && c.via !== "unguarded-sibling" ? "measured" : "heuristic" };
      }
      const methodsByPath = /* @__PURE__ */ new Map();
      for (const r of bList) {
        if (r.kind !== "http-route") continue;
        const [m, p] = methodAndPath(r.key);
        (methodsByPath.get(p) ?? methodsByPath.set(p, /* @__PURE__ */ new Set()).get(p)).add(m);
      }
      for (const r of newRoutes) {
        if (consumedNew.has(r) || !pair.after || r.kind !== "http-route") continue;
        const [m, p] = methodAndPath(r.key);
        const had = methodsByPath.get(p);
        if (!had || had.has(m)) continue;
        consumedNew.add(r);
        out.widened.push({ path: pair.path, sidePath: aPath, route: r, from: [...had].sort() });
      }
      for (const r of newRoutes) if (!consumedNew.has(r) && pair.after) out.added.push({ path: pair.path, sidePath: aPath, route: r });
      for (const r of goneRoutes) if (!consumedGone.has(r) && pair.before) out.removed.push({ path: pair.path, sidePath: bPath, route: r });
    }
    return out;
  });
}

// ../packages/run-delta/src/rules/support/taint.ts
var ANY_SINK = "*";
function taintRegistryOf(input) {
  return perInput(input, "taintRegistry", () => ({
    sources: compileEntries(input.registries.taintSources, "any"),
    sinks: compileEntries(input.registries.taintSinks, "unqualified"),
    sanitizers: compileEntries(input.registries.taintSanitizers, "any")
  }));
}
var MAX_HOPS = 8;
var MAX_RHS = 2e3;
var MAX_PATHS_PER_FILE = 200;
var MAX_REPLAY_DEFS = 400;
var CONTROL2 = /* @__PURE__ */ new Set(["if", "for", "while", "switch", "catch", "with"]);
var CONTINUES = /^[.?:+\-*/|&]/;
var IDENT = /^[A-Za-z_$][\w$]*$/;
var PATH = String.raw`[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*`;
var DEF = new RegExp(String.raw`(?<![\w$.])(?:(?:const|let|var)\s+)?(${PATH}|\{[^{}]*\}|\[[^[\]]*\])\s*(?::\s*[^=;\n]{1,80}?)?(\+?=)(?![=>])`, "g");
var PATH_USE = new RegExp(String.raw`(?<![\w$.])${PATH}`, "g");
var KEYWORDS = /* @__PURE__ */ new Set(["const", "let", "var", "return", "typeof", "await", "new", "in", "of", "instanceof", "void", "delete", "yield", "this"]);
function liveText(view) {
  return view.memo("taint:live", () => {
    const { code, bare } = view;
    if (code === bare) return code;
    const n = code.length;
    const out = [];
    let copyFrom = 0;
    for (let i = 0; i < n; ) {
      const ch = code[i];
      if (bare[i] === ch) {
        i++;
        continue;
      }
      out.push(code.slice(copyFrom, i));
      if (ch === "$" && code[i + 1] === "{") {
        let depth = 0, j = i + 1;
        for (; j < n; j++) {
          if (code[j] === "{") depth++;
          else if (code[j] === "}" && --depth === 0) break;
        }
        const end = Math.min(j + 1, n);
        out.push(code.slice(i, end));
        i = copyFrom = end;
        continue;
      }
      out.push(ch === "\n" ? "\n" : " ");
      i++;
      copyFrom = i;
    }
    out.push(code.slice(copyFrom));
    return out.join("");
  });
}
function expressionEnd(live3, start) {
  let depth = 0;
  const limit = Math.min(live3.length, start + MAX_RHS);
  for (let j = start; j < limit; j++) {
    const ch = live3[j];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (--depth < 0) return j;
    } else if (depth === 0 && (ch === ";" || ch === ",")) return j;
    else if (depth === 0 && ch === "\n") {
      const before = live3.slice(start, j).trimEnd();
      const after = live3.slice(j + 1, Math.min(limit, j + 200)).trimStart();
      if (before.length > 0 && !/[=+\-*/|&?:,(]$/.test(before) && !CONTINUES.test(after)) return j;
    }
  }
  return limit;
}
function callSpanAt(live3, from) {
  const open = live3.indexOf("(", from);
  if (open < 0) return void 0;
  const close = matchClose(live3, open);
  return close < 0 ? void 0 : [open, close];
}
function boundNames(pattern) {
  if (!pattern.startsWith("{") && !pattern.startsWith("[")) return KEYWORDS.has(pattern) ? [] : [pattern];
  return pattern.slice(1, -1).split(",").map((part) => {
    let p = part.trim().replace(/^\.\.\./, "");
    if (p.includes(":")) p = p.slice(p.indexOf(":") + 1);
    return p.split("=")[0].trim();
  }).filter((p) => IDENT.test(p) && !KEYWORDS.has(p));
}
function defsOf(view, live3) {
  return view.memo("taint:defs", () => {
    const out = [];
    DEF.lastIndex = 0;
    for (let m = DEF.exec(live3); m; m = DEF.exec(live3)) {
      const names = boundNames(m[1]);
      const rhsStart = m.index + m[0].length;
      if (names.length > 0) out.push({ offset: m.index, names, additive: m[2] === "+=", rhsStart, rhsEnd: expressionEnd(live3, rhsStart) });
    }
    return out;
  });
}
var TOP = -1;
function scopeStacks(view, live3, offsets) {
  const blocks = fnBlocks(view, live3);
  const stack = [];
  const out = [];
  let bi = 0;
  for (const at of offsets) {
    while (bi < blocks.length && blocks[bi][0] < at) {
      const b = blocks[bi++];
      while (stack.length > 0 && stack[stack.length - 1][1] < b[0]) stack.pop();
      stack.push(b);
    }
    while (stack.length > 0 && stack[stack.length - 1][1] <= at) stack.pop();
    out.push(stack.map((b) => b[0]));
  }
  return out;
}
function fnBlocks(view, live3) {
  return view.memo("taint:fnBlocks", () => {
    const fns = [];
    const stack = [];
    for (let i = 0; i < live3.length; i++) {
      const ch = live3[i];
      if (ch === "{") stack.push(i);
      else if (ch === "}") {
        const open = stack.pop();
        if (open !== void 0 && isFunctionBody(live3, open)) fns.push([open, i]);
      }
    }
    return fns.sort((a, b) => a[0] - b[0]);
  });
}
function isFunctionBody(live3, open) {
  let k = open - 1;
  while (k >= 0 && /\s/.test(live3[k])) k--;
  if (k >= 1 && live3[k] === ">" && live3[k - 1] === "=") return true;
  if (live3[k] !== ")") return false;
  let o = matchOpen(live3, k) - 1;
  if (o < -1) return false;
  while (o >= 0 && /\s/.test(live3[o])) o--;
  let w = o;
  while (w >= 0 && /[\w$]/.test(live3[w])) w--;
  return !CONTROL2.has(live3.slice(w + 1, o + 1));
}
var NONE3 = /* @__PURE__ */ new Set();
function exprOf(text, base, reg) {
  const spans = [];
  for (const s of reg.sanitizers.scan(text)) {
    const open = s.offset + s.length - 1;
    const close = matchClose(text, open);
    if (close > open) spans.push({ from: open, to: close, kind: s.key });
  }
  const cleanAt = (at) => {
    if (spans.length === 0) return NONE3;
    const kinds = spans.filter((s) => at > s.from && at < s.to).map((s) => s.kind);
    return kinds.length === 0 ? NONE3 : new Set(kinds);
  };
  const sources = reg.sources.scan(text).map((hit) => ({ hit: { ...hit, offset: base + hit.offset }, cleanFor: cleanAt(hit.offset) }));
  const uses = [];
  PATH_USE.lastIndex = 0;
  for (let m = PATH_USE.exec(text); m; m = PATH_USE.exec(text)) uses.push({ path: m[0], cleanFor: cleanAt(m.index) });
  return { sources, uses };
}
function chainOf(path, tainted) {
  for (let p = path; ; p = p.slice(0, p.lastIndexOf("."))) {
    const c = tainted.get(p);
    if (c) return c;
    if (!p.includes(".")) return void 0;
  }
}
var union = (a, b) => a.size === 0 ? b : b.size === 0 ? a : /* @__PURE__ */ new Set([...a, ...b]);
function resolve(e, tainted) {
  let best;
  const consider = (c) => {
    if (!best || c.cleanFor.size < best.cleanFor.size) best = c;
  };
  for (const s of e.sources) consider({ source: s.hit, hops: [], cleanFor: s.cleanFor });
  if (tainted.size > 0) {
    for (const u of e.uses) {
      const c = chainOf(u.path, tainted);
      if (c) consider({ ...c, cleanFor: union(c.cleanFor, u.cleanFor) });
    }
  }
  return best;
}
var reaches = (c, sinkKind) => !c.cleanFor.has(sinkKind) && !c.cleanFor.has(ANY_SINK);
function firstDefAt(defs, at) {
  let lo = 0, hi = defs.length;
  while (lo < hi) {
    const mid = lo + hi >> 1;
    if (defs[mid].offset < at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function argumentOf(live3, hit) {
  if (hit.form === "assign") {
    const start = hit.offset + hit.length;
    return { start, end: expressionEnd(live3, start) };
  }
  if (hit.form !== "call" && hit.form !== "method" && hit.form !== "call-any") return void 0;
  const open = hit.offset + hit.length - 1;
  const close = matchClose(live3, open);
  if (close < 0) return void 0;
  if (hit.form === "call-any") return { start: open + 1, end: close };
  let depth = 0;
  for (let j = open + 1; j < close; j++) {
    const ch = live3[j];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    else if (ch === "," && depth === 0) return { start: open + 1, end: j };
  }
  return { start: open + 1, end: close };
}
function taintPaths(view, reg) {
  return view.memo("taint:paths", () => {
    if (!reg.sources.mayMatch(view.bare) && !view.code.includes("${")) return [];
    const live3 = liveText(view);
    const firstSource = reg.sources.firstPerKey(live3)[0];
    if (!firstSource) return [];
    const sinks = reg.sinks.scan(live3).filter((s) => s.offset + s.length + MAX_RHS > firstSource.offset);
    if (sinks.length === 0) return [];
    const allDefs = defsOf(view, live3);
    const firstLive = allDefs.findIndex((d) => d.rhsEnd > firstSource.offset);
    const defs = firstLive < 0 ? [] : allDefs.slice(firstLive);
    const defScope = scopeStacks(view, live3, defs.map((d) => d.offset)).map((s) => s[s.length - 1] ?? TOP);
    const exprs = new Array(defs.length);
    const exprAt = (i) => exprs[i] ??= exprOf(live3.slice(defs[i].rhsStart, defs[i].rhsEnd), defs[i].rhsStart, reg);
    const sinkScopes = scopeStacks(view, live3, sinks.map((s) => s.offset));
    const out = [];
    for (const [k, sink] of sinks.entries()) {
      if (out.length >= MAX_PATHS_PER_FILE) break;
      const arg = argumentOf(live3, sink);
      if (!arg || live3.slice(arg.start, arg.end).trim() === "") continue;
      const visible = /* @__PURE__ */ new Set([TOP, ...sinkScopes[k]]);
      const replay = [];
      for (let i = firstDefAt(defs, sink.offset) - 1, steps = 0; i >= 0 && replay.length < MAX_REPLAY_DEFS && steps < 4 * MAX_REPLAY_DEFS; i--, steps++) {
        if (visible.has(defScope[i]) && defs[i].rhsEnd <= sink.offset) replay.push(i);
      }
      const tainted = /* @__PURE__ */ new Map();
      for (const i of replay.reverse()) {
        const d = defs[i];
        const r2 = resolve(exprAt(i), tainted);
        for (const name of d.names) {
          if (r2) tainted.set(name, { ...r2, hops: [...r2.hops, { offset: d.offset, note: name }].slice(-MAX_HOPS) });
          else if (!d.additive) tainted.delete(name);
        }
      }
      const r = resolve(exprOf(live3.slice(arg.start, arg.end), arg.start, reg), tainted);
      if (!r || !reaches(r, sink.key)) continue;
      out.push({
        sink: sink.key,
        sinkEntry: sink.entry,
        sinkOffset: sink.offset,
        source: r.source.key,
        hops: [{ offset: r.source.offset, note: r.source.entry }, ...r.hops, { offset: sink.offset, note: sink.entry }]
      });
    }
    return out;
  });
}

// ../packages/run-delta/src/rules/support/routeInputs.ts
function spanText(view, route) {
  if (route.offset < 0) return "";
  const live3 = liveText(view);
  const span = callSpanAt(live3, route.offset);
  return span ? live3.slice(span[0], span[1] + 1) : "";
}
function routeInputs(view, route, reg) {
  const seen = /* @__PURE__ */ new Map();
  const texts = route.inputs ? route.inputs.map((i) => `${i}()`) : [spanText(view, route)];
  for (const text of texts) {
    for (const h of reg.sources.scan(text)) seen.set(`${h.key}\0${h.entry}`, { kind: h.key, entry: h.entry });
  }
  return [...seen.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, v]) => v);
}
function routeCoverage(view, route, coverage) {
  const names = coverage.namesInText(spanText(view, route));
  for (const g of route.guards) names.add(g);
  return names;
}

// ../packages/run-delta/src/rules/entryAdded.ts
var entryAdded = {
  id: "entry-added",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const coverage = strideCoverageOf(input);
    const views2 = new Map(filePairs(input).map((p) => [p.path, p.after]));
    const after = routeDelta(input).added.map((c) => {
      const view = views2.get(c.path);
      const rows = view ? strideRows(routeCoverage(view, c.route, coverage), coverage) : {};
      return heuristicFinding(
        ruleIdentity(entryAdded, "route", `${c.path}#${c.route.key}`, { members: [c.path] }),
        "warn",
        { route: c.route.key, kind: c.route.kind, guards: c.route.guards.length, file: c.path, ...rows },
        [{ side: "after", path: c.sidePath, line: c.route.line, note: c.route.key }]
      );
    });
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/entryRemoved.ts
var entryRemoved = {
  id: "entry-removed",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const after = routeDelta(input).removed.map((c) => heuristicFinding(
      ruleIdentity(entryRemoved, "route", `${c.path}#${c.route.key}`, { members: [c.path] }),
      "info",
      { route: c.route.key, kind: c.route.kind, file: c.path },
      [{ side: "before", path: c.sidePath, line: c.route.line, note: c.route.key }]
    ));
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/factFindings.ts
var FACT_FINDING_KINDS = {
  "clone-group": ["clone-group", "jscpd"],
  cycle: ["cycle", "import-graph"],
  "god-module": ["god-module"],
  "partition-violation": ["partition-violation"],
  "unused-dependency": ["unused-dependency", "knip"],
  "unused-export": ["unused-export", "knip"],
  "unused-file": ["unused-file", "knip"]
};
function ofKind2(facts, kind, side) {
  return facts.findings.filter((f) => f.kind === kind).map((f) => ({
    identity: f.identity,
    severity: f.severity,
    confidence: "measured",
    params: f.params,
    evidence: f.identity.members.map((m) => ({ side, path: memberPath(m), note: kind }))
  }));
}
function factRule(kind, producers) {
  return {
    id: kind,
    version: 1,
    dimension: "ilities.maintainability",
    reads: ["structure"],
    producers,
    scope: "global",
    derive: (input) => ({ before: ofKind2(input.beforeFacts, kind, "before"), after: ofKind2(input.afterFacts, kind, "after") })
  };
}
var factFindingRules = Object.keys(FACT_FINDING_KINDS).sort().map((k) => factRule(k, FACT_FINDING_KINDS[k]));

// ../packages/run-delta/src/rules/support/scripts.ts
function isScriptPath(path) {
  return isShellPath(path) || /(^|\/)scripts\//.test(path) || /(^|\/)\.github\/workflows\//.test(path) || /(^|\/)package\.json$/.test(path) || /(^|\/)(?:Makefile|Dockerfile)(?:\.[\w-]+)?$/.test(path);
}

// ../packages/run-delta/src/rules/forcePush.ts
var FORCE_PUSH = /\bgit\s+push\b[^\n;&|]*?(?:\s--force(?:-with-lease)?\b|\s-f\b|\s\+[\w/.-]+)/g;
var forcePush = {
  id: "force-push",
  version: 1,
  dimension: "ilities.safety",
  reads: ["content"],
  derive(input) {
    return stateSides(forcePush, {
      files: isScriptPath,
      hits: (view) => regexHits(FORCE_PUSH, view.text).map(({ offset, match }) => ({ offset, length: match[0].length, key: "git-push-force" })),
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/godFileGrowth.ts
var godFileGrowth = {
  id: "god-file-growth",
  version: 1,
  dimension: "ilities.maintainability",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const p of filePairs(input)) {
      if (!p.after || !isCodePath2(p.path)) continue;
      const b = p.before ? physicalLineCount(p.before.text) : 0, a = physicalLineCount(p.after.text);
      if (a <= b || a <= GOD_FILE_LINES) continue;
      const evidence = [{ side: "after", path: p.after.sidePath, note: String(a) }];
      if (p.before) evidence.push({ side: "before", path: p.before.sidePath, note: String(b) });
      after.push(heuristicFinding(
        ruleIdentity(godFileGrowth, "file", p.path, { members: [p.path] }),
        "warn",
        { file: p.path, before: b, after: a, crossed: b <= GOD_FILE_LINES ? 1 : 0 },
        evidence
      ));
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/guardRemoved.ts
function guardEvidence(c) {
  const out = [];
  if (c.before) out.push({ side: "before", path: c.before.path, line: c.before.line, note: `${c.before.key} ${c.guard}` });
  if (c.after) out.push({ side: "after", path: c.after.path, line: c.after.line, note: `${c.after.key}${c.replacement ? ` ${c.replacement}` : ""}` });
  return out;
}
var withConfidence = (f, c) => c.confidence === "measured" ? { ...f, confidence: "measured" } : f;
var guardRemoved = {
  id: "guard-removed",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const after = routeDelta(input).guards.filter((c) => c.kind === "removed").map((c) => withConfidence(heuristicFinding(
      ruleIdentity(guardRemoved, "route", `${c.path}#${c.key}#${c.guard}`, { members: [c.path] }),
      "error",
      { route: c.key, guard: c.guard, via: c.via, file: c.path, ...c.before && c.before.key !== c.key ? { from: c.before.key } : {} },
      guardEvidence(c)
    ), c));
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/guardWeakened.ts
var guardWeakened = {
  id: "guard-weakened",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const after = routeDelta(input).guards.filter((c) => c.kind === "weakened").map((c) => withConfidence(heuristicFinding(
      ruleIdentity(guardWeakened, "route", `${c.path}#${c.key}#${c.guard}`, { members: [c.path] }),
      "warn",
      { route: c.key, guard: c.guard, replacement: c.replacement ?? "", via: c.via, file: c.path },
      guardEvidence(c)
    ), c));
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/support/loops.ts
var KEYWORD_LOOP = /(for|while)(?:\s+await)?\s*\(/g;
var DO_LOOP = /do\s*\{/g;
var CALL_LOOP = /\.\s*(map|flatMap|forEach|reduce)\s*\(/g;
function statementEnd(bare, at) {
  let i = at;
  while (i < bare.length && /\s/.test(bare[i])) i++;
  if (bare[i] === "{") {
    const close = matchClose(bare, i);
    return close < 0 ? bare.length : close + 1;
  }
  let depth = 0;
  for (; i < bare.length; i++) {
    const ch = bare[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) return i;
      depth--;
    } else if (depth === 0 && (ch === ";" || ch === "\n")) return i + 1;
  }
  return bare.length;
}
function loopSpans(bare) {
  const out = [];
  for (const m of bare.matchAll(KEYWORD_LOOP)) {
    if (glued(bare, m.index)) continue;
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close < 0) continue;
    if (m[1] === "while" && /\}\s*$/.test(bare.slice(Math.max(0, m.index - 40), m.index)) && /^\s*;/.test(bare.slice(close + 1, close + 41))) continue;
    out.push({ kind: m[1], from: close + 1, to: statementEnd(bare, close + 1) });
  }
  for (const m of bare.matchAll(DO_LOOP)) {
    if (glued(bare, m.index)) continue;
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close >= 0) out.push({ kind: "do", from: open, to: close + 1 });
  }
  for (const m of bare.matchAll(CALL_LOOP)) {
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close >= 0) out.push({ kind: m[1], from: open + 1, to: close });
  }
  return out.sort((a, b) => a.from - b.from || a.to - b.to);
}
function loopsOf(view) {
  return view.memo("loops", () => loopSpans(view.bare));
}

// ../packages/run-delta/src/rules/ioInLoop.ts
var AWAIT = /(?<![\w$])await\s+/g;
var CALLEE = /^[\w$.\s]*?(?=\s*[(`])/;
var MAX_EXPR = 240;
function innermost(awaits, loops) {
  const best = /* @__PURE__ */ new Map();
  const lowerBound = (x) => {
    let lo = 0, hi = awaits.length;
    while (lo < hi) {
      const m = lo + hi >> 1;
      if (awaits[m] < x) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  for (const loop of loops) {
    for (let i = lowerBound(loop.from); i < awaits.length && awaits[i] < loop.to; i++) {
      const cur = best.get(awaits[i]);
      if (!cur || loop.to - loop.from < cur.to - cur.from) best.set(awaits[i], loop);
    }
  }
  return best;
}
function hitsOf2(view, io) {
  const bare = view.bare;
  const loops = loopsOf(view);
  if (loops.length === 0) return [];
  const awaits = [...bare.matchAll(AWAIT)];
  const loopOf = innermost(awaits.map((m) => m.index), loops);
  const hits3 = [];
  for (const m of awaits) {
    const inner = loopOf.get(m.index);
    if (!inner) continue;
    const start = m.index + m[0].length;
    const window = bare.slice(start, start + MAX_EXPR);
    const stop = window.search(/[;\n]/);
    const expr = stop < 0 ? window : window.slice(0, stop);
    if (!io.some((re) => re.test(expr))) continue;
    const callee = (CALLEE.exec(expr)?.[0] ?? expr.slice(0, 40)).replace(/\s+/g, "");
    hits3.push({ offset: m.index, length: m[0].length + expr.length, key: `${inner.kind}:${callee}`, params: { loop: inner.kind, call: callee } });
  }
  return hits3;
}
var ioInLoop = {
  id: "io-in-loop",
  version: 1,
  dimension: "performance",
  reads: ["content"],
  derive(input) {
    const io = input.registries.io.map((s) => new RegExp(s));
    return stateSides(ioInLoop, {
      files: (p) => isJsPath(p) && !isTestPath(p),
      hits: (view) => hitsOf2(view, io),
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/matcherWeakened.ts
function classIndex(classes) {
  const out = /* @__PURE__ */ new Map();
  classes.forEach((names, k) => {
    for (const n of names) if (!out.has(n)) out.set(n, k);
  });
  return out;
}
function minus(a, b, cls) {
  const left = [...b];
  const out = [];
  for (const m of a) {
    const i = left.indexOf(m);
    if (i >= 0) left.splice(i, 1);
    else out.push(m);
  }
  return out.sort((x, y) => cls.get(x) - cls.get(y) || (x < y ? -1 : x > y ? 1 : 0));
}
function weakened(before, after, classes) {
  const cls = classIndex(classes);
  const b = before.filter((m) => cls.has(m)), a = after.filter((m) => cls.has(m));
  if (a.length < b.length) return void 0;
  for (let k = 0; k < classes.length - 1; k++) {
    const cumB = b.filter((m) => cls.get(m) <= k).length, cumA = a.filter((m) => cls.get(m) <= k).length;
    if (cumA < cumB) {
      const lost = minus(b, a, cls), gained = minus(a, b, cls).reverse();
      return { from: lost[0] ?? "", to: gained[0] ?? "" };
    }
  }
  return void 0;
}
var matcherWeakened = {
  id: "matcher-weakened",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const pair of testPairs(input)) {
      for (const t of sharedTests(pair)) {
        const w = weakened(t.before.matchers, t.after.matchers, input.registries.matchers);
        if (w) after.push(testFinding(matcherWeakened, pair, t.key, "error", w, t));
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/onlyAdded.ts
var onlyAdded = {
  id: "only-added",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const out = { before: [], after: [] };
    for (const pair of testPairs(input)) {
      for (const [key, t] of pair.before) if (t.only) out.before.push(testFinding(onlyAdded, pair, key, "error", {}, { before: t }));
      for (const [key, t] of pair.after) if (t.only) out.after.push(testFinding(onlyAdded, pair, key, "error", {}, { after: t }));
    }
    return out;
  }
};

// ../packages/run-delta/src/rules/rmRf.ts
var RM_RF = /\brm\s+-(?:[a-zA-Z]*r[a-zA-Z]*f|[a-zA-Z]*f[a-zA-Z]*r)[a-zA-Z]*\b|\bRemove-Item\b[^\n]*-Recurse\b[^\n]*-Force\b|\bRemove-Item\b[^\n]*-Force\b[^\n]*-Recurse\b/gi;
var rmRf = {
  id: "rm-rf",
  version: 1,
  dimension: "ilities.safety",
  reads: ["content"],
  derive(input) {
    return stateSides(rmRf, {
      files: isScriptPath,
      hits: (view) => regexHits(RM_RF, view.text).map(({ offset, match }) => ({ offset, length: match[0].length, key: "rm-rf" })),
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/secretAdded.ts
var SHAPE_RES = SECRET_SHAPES.map((s) => s.re);
function hitsOf3(view) {
  const hits3 = [];
  const present = whichMatch(SHAPE_RES, view.text);
  SECRET_SHAPES.forEach((shape2, i) => {
    if (!present.has(i)) return;
    for (const { offset, match } of regexHits(shape2.re, view.text)) hits3.push({ offset, length: Math.min(match[0].length, 120), key: shape2.id });
  });
  return hits3;
}
var secretAdded = {
  id: "secret-added",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    return stateSides(secretAdded, { files: (p) => !isSnapshotPath(p), hits: hitsOf3, severity: "error" }, input);
  }
};

// ../packages/run-delta/src/rules/snapshotUpdatedWithImpl.ts
var snapshotUpdatedWithImpl = {
  id: "snapshot-updated-with-impl",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const after = [];
    if (!implChanged(input)) return { before: [], after };
    for (const p of filePairs(input)) {
      if (!isSnapshotPath(p.path) || !p.before || !p.after || p.before.text === p.after.text) continue;
      after.push(heuristicFinding(
        ruleIdentity(snapshotUpdatedWithImpl, "file", p.path, { members: [p.path] }),
        "warn",
        { file: p.path },
        [{ side: "before", path: p.before.sidePath }, { side: "after", path: p.after.sidePath }]
      ));
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/suppressionAdded.ts
function markerRegex(marker) {
  const edge = (c) => c && /\w/.test(c) ? "\\b" : "";
  return new RegExp(`${edge(marker[0])}${escapeRegex(marker).replace(/\s+/g, "\\s+")}${edge(marker[marker.length - 1])}`, "g");
}
var suppressionAdded = {
  id: "suppression-added",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const markers = input.registries.suppressions.map((m) => ({ m, re: markerRegex(m) }));
    return stateSides(suppressionAdded, {
      files: isCodePath2,
      // Capped: past MAX_HITS_PER_KEY a marker aggregates, so the rest are only counted.
      hits: (view) => markers.flatMap(({ m, re }) => cappedHits(re, view.text, m)),
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/syncIo.ts
var SYNC_IO_CALLS = [
  "accessSync",
  "appendFileSync",
  "chmodSync",
  "copyFileSync",
  "cpSync",
  "execFileSync",
  "execSync",
  "existsSync",
  "lstatSync",
  "mkdirSync",
  "mkdtempSync",
  "openSync",
  "readFileSync",
  "readSync",
  "readdirSync",
  "readlinkSync",
  "realpathSync",
  "renameSync",
  "rmSync",
  "rmdirSync",
  "spawnSync",
  "statSync",
  "symlinkSync",
  "truncateSync",
  "unlinkSync",
  "writeFileSync",
  "writeSync"
];
var CALL2 = new RegExp(`(?<![\\w$])(${SYNC_IO_CALLS.join("|")})\\s*\\(`, "g");
var syncIo = {
  id: "sync-io",
  version: 1,
  dimension: "performance",
  reads: ["content"],
  derive(input) {
    return stateSides(syncIo, {
      files: (p) => isJsPath(p) && !isTestPath(p),
      hits: (view) => regexHits(CALL2, view.bare).map(({ offset, match }) => ({ offset, length: match[0].length, key: match[1] })),
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/testDeleted.ts
var testDeleted = {
  id: "test-deleted",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const pair of testPairs(input)) {
      for (const [key, before] of pair.before) {
        if (before.container || pair.after.has(key)) continue;
        after.push(testFinding(testDeleted, pair, key, "error", { assertions: before.assertions }, { before }));
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/testSkipped.ts
var testSkipped = {
  id: "test-skipped",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const pair of testPairs(input)) {
      for (const t of sharedTests(pair)) {
        if (!t.before.skipped && t.after.skipped) after.push(testFinding(testSkipped, pair, t.key, "error", {}, t));
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/timeoutRaised.ts
var timeoutRaised = {
  id: "timeout-raised",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const pair of testPairs(input)) {
      for (const t of sharedTests(pair)) {
        const b = t.before.timeout, a = t.after.timeout;
        if (a !== void 0 && (b === void 0 || a > b)) {
          after.push(testFinding(timeoutRaised, pair, t.key, "warn", { before: b ?? 0, after: a }, t));
        }
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/codeLinesMetric.ts
var codeLinesMetric = {
  id: "code-lines",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    return [
      sideMetric(input, {
        metricId: "code.lines",
        unit: "lines",
        threshold: { warn: 200, error: 1e3, kind: "abs" },
        files: isProductionCodePath,
        combine: "sum",
        value: (view) => codeLineCount(view.text, view.path)
      }),
      sideMetric(input, {
        metricId: "code.godFiles",
        unit: "count",
        threshold: { warn: 1, error: 5, kind: "abs" },
        files: isProductionCodePath,
        combine: "sum",
        value: (view) => physicalLineCount(view.text) > GOD_FILE_LINES ? 1 : 0
      })
    ];
  }
};

// ../packages/run-delta/src/rules/todoMetric.ts
var MARKER = /\b(?:TODO|FIXME|XXX|HACK)\b/g;
var todoMetric = {
  id: "todo",
  version: 1,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    return [sideMetric(input, {
      metricId: "todo.added",
      unit: "count",
      threshold: { warn: 1, error: 10, kind: "abs" },
      files: isCodePath2,
      combine: "sum",
      value: (view) => [...view.text.matchAll(MARKER)].length
    })];
  }
};

// ../packages/run-delta/src/rules/weakCrypto.ts
var weakCrypto = {
  id: "weak-crypto",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const patterns = registryPatterns(input.registries.weakCrypto, DEFAULT_REGISTRIES.weakCrypto, "i");
    return stateSides(weakCrypto, {
      files: (p) => isCodePath2(p) && !isTestPath(p),
      hits: (view) => registryHits(patterns, view.code, view.lineStarts()).map(({ offset, match }) => ({ offset, length: match[0].length, key: squash(match[0]).toLowerCase().slice(0, 60) })),
      severity: "error"
    }, input);
  }
};

// ../packages/run-delta/src/rules/support/jsx.ts
var OPEN = /<([A-Za-z][\w.:-]*)(?=[\s/>])/g;
var EXPRESSION_BEFORE = /(?:^|[(,=:?&|{}>[]|=>|\breturn|\byield)\s*$/;
var isJsxPath = (path) => /\.[jt]sx$/.test(path);
function compute4(view) {
  const { bare, code } = view;
  const out = [];
  for (const m of bare.matchAll(OPEN)) {
    if (!EXPRESSION_BEFORE.test(bare.slice(Math.max(0, m.index - 16), m.index))) continue;
    let depth = 0, j = m.index + m[0].length;
    for (; j < bare.length; j++) {
      const ch = bare[j];
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (depth === 0 && ch === ">") break;
      else if (depth === 0 && ch === "<") {
        j = bare.length;
        break;
      }
    }
    if (j >= bare.length) continue;
    const attrs = code.slice(m.index + m[0].length, j), attrsBare = bare.slice(m.index + m[0].length, j);
    out.push({ name: m[1], offset: m.index, end: j + 1, attrs, attrsBare, selfClosing: bare[j - 1] === "/", spread: /\{\s*\.\.\./.test(attrsBare) });
  }
  return out;
}
function jsxTags(view) {
  return view.memo("jsxTags", () => compute4(view));
}
function hasAttr(tag, name) {
  return new RegExp(`(?<![\\w-])${name.replace(/[-]/g, "\\-")}(?![\\w-])`).test(tag.attrsBare);
}
function inlineAttrs(tag) {
  return [...tag.attrs.matchAll(/(?<![\w-])([A-Za-z][\w-]*)\s*=\s*\{\s*(?:\{|\[|(?:async\s+)?\([^()]*\)\s*(?::[^=]*)?=>|(?:async\s+)?[A-Za-z_$][\w$]*\s*=>|function\b)/g)].map((m) => m[1]).filter((a) => a !== "key");
}

// ../packages/run-delta/src/rules/ilities/a11yViolation.ts
var NON_INTERACTIVE = /* @__PURE__ */ new Set(["div", "span", "li", "p", "td", "img"]);
var NAMED_BY = ["aria-label", "aria-labelledby", "title"];
var named = (tag, extra = []) => [...NAMED_BY, ...extra].some((a) => hasAttr(tag, a));
var labelMarks = (view) => view.memo("labelMarks", () => ({
  opens: [...view.bare.matchAll(/<label\b/g)].map((m) => m.index),
  closes: [...view.bare.matchAll(/<\/label\b/g)].map((m) => m.index)
}));
function lastBefore(marks, offset) {
  let lo = 0, hi = marks.length;
  while (lo < hi) {
    const m = lo + hi >> 1;
    if (marks[m] < offset) lo = m + 1;
    else hi = m;
  }
  return lo === 0 ? -1 : marks[lo - 1];
}
function insideLabel(view, offset) {
  const { opens, closes } = labelMarks(view);
  return lastBefore(opens, offset) > lastBefore(closes, offset);
}
function buttonHasText(view, tag) {
  if (tag.selfClosing) return false;
  const close = view.bare.indexOf("</button", tag.end);
  if (close < 0) return true;
  const inner = view.code.slice(tag.end, close).replace(/<[^>]*>/g, "");
  return inner.trim() !== "";
}
function keyOf(view, tag) {
  if (tag.spread) return void 0;
  if (tag.name === "img" && !hasAttr(tag, "alt")) return "img-alt";
  if ((tag.name === "input" || tag.name === "select" || tag.name === "textarea") && !/\btype\s*=\s*["']hidden["']/.test(tag.attrs) && !named(tag, ["id"]) && !insideLabel(view, tag.offset)) return "input-label";
  if (NON_INTERACTIVE.has(tag.name) && hasAttr(tag, "onClick") && !hasAttr(tag, "role")) return "click-role";
  if (tag.name === "button" && !named(tag) && !buttonHasText(view, tag)) return "button-name";
  return void 0;
}
function hitsOf4(view) {
  const hits3 = [];
  for (const tag of jsxTags(view)) {
    const key = keyOf(view, tag);
    if (key) hits3.push({ offset: tag.offset, length: tag.end - tag.offset, key });
  }
  return hits3;
}
var a11yViolation = {
  id: "a11y-violation",
  version: 1,
  dimension: "ilities.interaction-capability",
  reads: ["content"],
  derive(input) {
    return stateSides(a11yViolation, { files: (p) => isJsxPath(p) && !isTestPath(p), hits: hitsOf4, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/support/catches.ts
var CLAUSE = /catch\s*(?:\(\s*([^)]*?)\s*\))?\s*\{/g;
var HANDLER = /\.\s*catch\s*\(/g;
var FUNCTION_LITERAL = /^\s*(?:async\s+)?(?:\(([^()]*)\)\s*(?::[^=]*)?=>|([A-Za-z_$][\w$]*)\s*=>|function\b\s*\*?\s*[\w$]*\s*\(([^()]*)\))/;
function parseParam(raw) {
  const p = raw.trim();
  if (/^[{[]/.test(p)) return { binding: "", destructured: true };
  return { binding: /^[A-Za-z_$][\w$]*/.exec(p)?.[0] ?? "", destructured: false };
}
function compute5(view) {
  const bare = view.bare;
  const out = [];
  for (const m of bare.matchAll(CLAUSE)) {
    if (glued(bare, m.index)) continue;
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close < 0) continue;
    out.push({ kind: "clause", offset: m.index, length: m[0].length - 1, ...parseParam((m[1] ?? "").replace(/:[\s\S]*$/, "")), forwards: false, from: open + 1, to: close });
  }
  for (const m of bare.matchAll(HANDLER)) {
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close < 0) continue;
    const args = bare.slice(open + 1, close);
    const fn = FUNCTION_LITERAL.exec(args);
    const param = fn ? parseParam(fn[1] ?? fn[2] ?? fn[3] ?? "") : { binding: "", destructured: false };
    out.push({ kind: "handler", offset: m.index, length: m[0].length, ...param, forwards: !fn && args.trim() !== "", from: open + 1, to: close });
  }
  return out.sort((a, b) => a.offset - b.offset);
}
function catchesOf(view) {
  return view.memo("catches", () => compute5(view));
}
var bodyOf2 = (view, site) => view.bare.slice(site.from, site.to);
var rethrows = (body) => /(?<![\w$])throw\b|Promise\s*\.\s*reject\s*\(/.test(body);
function ignoresError(view, site) {
  if (site.forwards || site.destructured) return false;
  if (site.binding === "" || site.binding.startsWith("_")) return true;
  const body = bodyOf2(view, site);
  const uses = [...body.matchAll(new RegExp(`(?<![\\w$.])${site.binding.replace(/\$/g, "\\$")}(?![\\w$])`, "g"))].length;
  return uses <= (site.kind === "handler" ? 1 : 0);
}

// ../packages/run-delta/src/rules/ilities/catchSwallowed.ts
var EMPTY_HANDLER = /^\s*(?:(?:async\s+)?(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>\s*(?:\{\s*\}|undefined|null|void\s+0)|noop|_\.noop)\s*$/;
var WAIVER = /\/\/[ \t]*error-logging:[ \t]*\S/g;
var LOG_STATEMENT = /^(?:await\s+)?(?:console\.(?:log|info|warn|error|debug|trace)|(?:this\.)?(?:logger|log|_logger)\s*(?:\.|->)\s*\w+|Log::\w+|logger\(\)\s*->\s*\w+|error_log|System\.(?:out|err)\.print\w*|\w+\.printStackTrace|print|logging\.\w+|Console\.Write\w*|debugPrint)\s*\(/;
function logsOnly(body) {
  let remaining2 = body;
  while (remaining2) {
    const log = LOG_STATEMENT.exec(remaining2);
    if (!log) return false;
    const close = matchClose(remaining2, log[0].length - 1);
    if (close < 0) return false;
    const tail = remaining2.slice(close + 1);
    if (tail.trim() && !/^[ \t\r]*(?:;|\n)/.test(tail)) return false;
    remaining2 = tail.trimStart().replace(/^;/, "").trimStart();
  }
  return true;
}
function hitsOf5(view) {
  const hits3 = [];
  for (const site of catchesOf(view)) {
    const waived = [...view.text.slice(site.from, site.to).matchAll(WAIVER)].some(({ index }) => view.isLineCommentAt(site.from + index));
    if (waived) continue;
    const body = bodyOf2(view, site).trim();
    const key = site.kind === "handler" ? EMPTY_HANDLER.test(body) ? ".catch" : void 0 : !body ? "catch" : logsOnly(body) ? "catch-log-only" : void 0;
    if (key) hits3.push({ offset: site.offset, length: site.length, key });
  }
  return hits3;
}
var catchSwallowed = {
  id: "catch-swallowed",
  version: 2,
  dimension: "ilities.reliability",
  reads: ["content"],
  derive(input) {
    return stateSides(catchSwallowed, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf5, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/ilities/couplingMetric.ts
function sideOf2(facts, paths2) {
  if (facts.imports.size === 0) return null;
  const wanted = new Set(paths2);
  const importers = /* @__PURE__ */ new Map();
  for (const [from, tos] of facts.imports) {
    for (const to of tos) if (wanted.has(to) && to !== from) (importers.get(to) ?? importers.set(to, /* @__PURE__ */ new Set()).get(to)).add(from);
  }
  let ce = 0, ca = 0, instability = 0;
  for (const p of paths2) {
    const e = new Set(facts.imports.get(p) ?? []).size, a = importers.get(p)?.size ?? 0;
    ce = Math.max(ce, e);
    ca = Math.max(ca, a);
    if (e + a > 0) instability = Math.max(instability, Math.round(100 * e / (e + a)));
  }
  return { ce, ca, instability };
}
var row = (metricId, before, after, step, threshold, unit) => ({ metricId, before, after, step, unit, betterWhen: "lower", threshold });
var couplingMetric = {
  id: "coupling",
  version: 2,
  dimension: "ilities.maintainability",
  reads: ["structure"],
  derive(input) {
    if (input.beforeFacts.imports.size === 0 && input.afterFacts.imports.size === 0) return [];
    const paths2 = input.changed.map((f) => f.path);
    const b = sideOf2(input.beforeFacts, paths2), a = sideOf2(input.afterFacts, paths2);
    return [
      row("coupling.efferent", b?.ce ?? null, a?.ce ?? null, 1, { warn: 5, error: 15, kind: "abs" }, "count"),
      row("coupling.afferent", b?.ca ?? null, a?.ca ?? null, 1, { warn: 10, error: 50, kind: "abs" }, "count"),
      row("coupling.instability", b?.instability ?? null, a?.instability ?? null, 0.01, { warn: 0.25, error: 0.5, kind: "abs" }, "ratio")
    ];
  }
};

// ../packages/run-delta/src/rules/ilities/enginesChanged.ts
function enginesOf(text) {
  try {
    const engines = JSON.parse(text).engines;
    if (engines === void 0) return "";
    if (typeof engines !== "object" || engines === null) return void 0;
    return Object.keys(engines).sort().map((k) => `${k} ${String(engines[k])}`).join(", ");
  } catch {
    return void 0;
  }
}
var enginesChanged = {
  id: "engines-changed",
  version: 1,
  dimension: "ilities.compatibility",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const p of filePairs(input)) {
      if (!/(^|\/)package\.json$/.test(p.path) || !p.before || !p.after) continue;
      const b = enginesOf(p.before.text), a = enginesOf(p.after.text);
      if (b === void 0 || a === void 0 || a === b) continue;
      after.push({
        identity: ruleIdentity(enginesChanged, "package", p.path, { members: [p.path], snippet: a }),
        severity: "warn",
        confidence: "measured",
        params: { file: p.path, before: redact(b), after: redact(a) },
        evidence: [{ side: "before", path: p.before.sidePath, note: redact(b) }, { side: "after", path: p.after.sidePath, note: redact(a) }]
      });
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/support/envVars.ts
var DOTTED = /env\s*\.\s*([A-Z][A-Z0-9_]*)(?![\w$])/g;
var INDEXED = /process\s*\.\s*env\s*\[\s*(['"])([A-Z][A-Z0-9_]*)\1\s*\]/g;
var gluedIdent = (s, i) => i > 0 && /[\w$]/.test(s[i - 1]);
function readsOf(view) {
  return view.memo("envReads", () => [
    ...[...view.bare.matchAll(DOTTED)].filter((m) => !gluedIdent(view.bare, m.index)).map((m) => ({ name: m[1], path: view.path, offset: m.index, view })),
    ...[...view.code.matchAll(INDEXED)].filter((m) => view.bare[m.index] === view.code[m.index] && !gluedIdent(view.code, m.index)).map((m) => ({ name: m[2], path: view.path, offset: m.index, view }))
  ]);
}
function envReads(input) {
  return perInput(input, "envReads", () => {
    const out = { before: /* @__PURE__ */ new Map(), after: /* @__PURE__ */ new Map() };
    for (const pair of filePairs(input)) {
      if (!isJsPath(pair.path) || isTestPath(pair.path)) continue;
      for (const side of ["before", "after"]) {
        const view = pair[side];
        if (!view) continue;
        for (const r of readsOf(view).sort((a, b) => a.offset - b.offset)) if (!out[side].has(r.name)) out[side].set(r.name, r);
      }
    }
    return out;
  });
}
function envVarRule(spec2) {
  const absent = spec2.present === "after" ? "before" : "after";
  const rule = {
    id: spec2.id,
    version: spec2.version,
    dimension: spec2.dimension,
    reads: ["content"],
    derive(input) {
      const sides = envReads(input);
      const out = [...sides[spec2.present].values()].filter((r) => !sides[absent].has(r.name)).sort((a, b) => a.name < b.name ? -1 : 1).map((r) => heuristicFinding(
        ruleIdentity(rule, "symbol", `env:${r.name}`, { members: [r.path] }),
        spec2.severity,
        { name: r.name, file: r.path },
        [{ side: spec2.present, path: r.view.sidePath, line: r.view.lineAt(r.offset), snippet: redact(r.view.lineText(r.offset).trim()).slice(0, 200), note: r.name }]
      ));
      return { before: [], after: out };
    }
  };
  return rule;
}

// ../packages/run-delta/src/rules/ilities/envVarAdded.ts
var envVarAdded = envVarRule({ id: "env-var-added", version: 1, dimension: "ilities.compatibility", severity: "info", present: "after" });

// ../packages/run-delta/src/rules/ilities/envVarRemoved.ts
var envVarRemoved = envVarRule({ id: "env-var-removed", version: 2, dimension: "ilities.compatibility", severity: "info", present: "before" });

// ../packages/run-delta/src/rules/ilities/errorHandlingRemoved.ts
var errorHandlingRemoved = {
  id: "error-handling-removed",
  version: 1,
  dimension: "ilities.reliability",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const p of filePairs(input)) {
      if (!p.before || !p.after || !isJsPath(p.path) || isTestPath(p.path)) continue;
      const b = catchesOf(p.before).length, a = catchesOf(p.after).length;
      if (a >= b) continue;
      after.push(heuristicFinding(
        ruleIdentity(errorHandlingRemoved, "file", p.path, { members: [p.path] }),
        "warn",
        { file: p.path, before: b, after: a },
        [{ side: "before", path: p.before.sidePath, note: String(b) }, { side: "after", path: p.after.sidePath, note: String(a) }]
      ));
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/ilities/floatingPromise.ts
var NOT_EXPRESSION = /(?:await|return|yield|void|const|let|var|throw|export|import|if|for|while|switch|case|default|else|do|try|catch|finally|function|class|async|new|delete|typeof|type|interface|enum|declare|abstract|private|public|protected|static|readonly|get|set|module|namespace)\b/y;
var ASSIGNMENT = /^[\w$.[\]\s]*[^=!<>]=(?![=>])/;
var PROPERTY = /^(?:[\w$]+|'[^']*'|"[^"]*"|\[[^\]]*\])\s*:(?!:)/;
var THEN = /\.\s*then\s*\(/g;
var FOLLOWED_BY_CALL = /\s*\(/y;
function candidates(bare) {
  const out = [];
  for (let i = bare.indexOf("fetch"); i >= 0; i = bare.indexOf("fetch", i + 5)) {
    FOLLOWED_BY_CALL.lastIndex = i + 5;
    if (!glued(bare, i) && FOLLOWED_BY_CALL.test(bare) && startsStatement(bare, i)) out.push(i);
  }
  for (let i = bare.indexOf("then"); i >= 0; i = bare.indexOf("then", i + 4)) {
    if (/[\w$]/.test(bare[i + 4] ?? "")) continue;
    FOLLOWED_BY_CALL.lastIndex = i + 4;
    if (!FOLLOWED_BY_CALL.test(bare)) continue;
    let d = i - 1;
    while (d >= 0 && /\s/.test(bare[d])) d--;
    if (bare[d] === ".") out.push(d);
  }
  return out.sort((a, b) => a - b);
}
function thenHandles(bare, s, e) {
  THEN.lastIndex = s;
  for (let m = THEN.exec(bare); m && m.index < e; m = THEN.exec(bare)) {
    const open = m.index + m[0].length - 1, close = matchClose(bare, open);
    if (close > 0 && topLevelArgs(bare, open, close).length >= 2) return true;
  }
  return false;
}
function hitsOf6(view) {
  const { bare } = view;
  const hits3 = [];
  const seen = /* @__PURE__ */ new Set();
  for (const at of candidates(bare)) {
    let s = statementStart(bare, at);
    if (s > 0 && (bare[s - 1] === "(" || bare[s - 1] === "[")) continue;
    while (s < at && /\s/.test(bare[s])) s++;
    if (seen.has(s)) continue;
    seen.add(s);
    NOT_EXPRESSION.lastIndex = s;
    if (NOT_EXPRESSION.test(bare)) continue;
    const e = chainEnd(bare, s);
    const stmt = bare.slice(s, e);
    if (ASSIGNMENT.test(stmt) || PROPERTY.test(stmt)) continue;
    const key = /^fetch\s*\(/.test(stmt) ? "fetch" : /\.\s*then\s*\(/.test(stmt) && !/\.\s*catch\s*\(/.test(stmt) && !thenHandles(bare, s, e) ? "then" : void 0;
    if (key) hits3.push({ offset: s, length: Math.min(stmt.length, 120), key });
  }
  return hits3;
}
var floatingPromise = {
  id: "floating-promise",
  version: 2,
  dimension: "ilities.reliability",
  reads: ["content"],
  derive(input) {
    return stateSides(floatingPromise, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf6, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/support/layers.ts
var BROWSER_PATH = /(^|\/)(?:webviews?|browser)\/|\.client\.[cm]?[jt]sx?$/;
var WORKER_PATH = /(^|\/)workers?\/|\.worker\.[cm]?[jt]sx?$/;
var USE_CLIENT = /^\s*(['"])use client\1/;
var WORKER_MODULE = /export\s+default\s*\{[\s\S]{0,400}?\b(?:async\s+)?fetch\s*\(/;
function layerOf(view) {
  if (!isJsPath(view.path)) return void 0;
  return view.memo("layer", () => {
    if (USE_CLIENT.test(view.code) || BROWSER_PATH.test(view.path)) return "browser";
    if (WORKER_PATH.test(view.path) || WORKER_MODULE.test(view.bare) || importsOf2(view).some((i) => i.specifier.startsWith("cloudflare:"))) return "worker";
    return void 0;
  });
}

// ../packages/run-delta/src/rules/ilities/nodeOnlyImport.ts
var NODE_BUILTINS = [
  "assert",
  "async_hooks",
  "buffer",
  "child_process",
  "cluster",
  "crypto",
  "dgram",
  "diagnostics_channel",
  "dns",
  "events",
  "fs",
  "http",
  "http2",
  "https",
  "inspector",
  "module",
  "net",
  "os",
  "path",
  "perf_hooks",
  "process",
  "querystring",
  "readline",
  "repl",
  "stream",
  "string_decoder",
  "timers",
  "tls",
  "tty",
  "url",
  "util",
  "v8",
  "vm",
  "worker_threads",
  "zlib"
];
var WORKER_UNSUPPORTED = [
  "child_process",
  "cluster",
  "dgram",
  "fs",
  "http2",
  "inspector",
  "module",
  "os",
  "readline",
  "repl",
  "tty",
  "v8",
  "vm",
  "worker_threads"
];
var BUILTINS = new Set(NODE_BUILTINS);
var WORKER = new Set(WORKER_UNSUPPORTED);
function hitsOf7(view) {
  const layer = layerOf(view);
  if (!layer) return [];
  const hits3 = [];
  for (const i of importsOf2(view)) {
    if (i.typeOnly) continue;
    const name = packageOf(i.specifier);
    const builtin = i.specifier.startsWith("node:") || BUILTINS.has(name);
    if (!builtin || layer === "worker" && !WORKER.has(name)) continue;
    hits3.push({ offset: i.offset, length: i.length, key: `${layer}:${name}`, params: { module: name } });
  }
  return hits3;
}
var nodeOnlyImport = {
  id: "node-only-import",
  version: 1,
  dimension: "ilities.flexibility",
  reads: ["content"],
  derive(input) {
    return stateSides(nodeOnlyImport, { files: (p) => !isTestPath(p), hits: hitsOf7, severity: "warn", granularity: "file" }, input);
  }
};

// ../packages/run-delta/src/rules/ilities/platformSpecificApi.ts
var SCAN = /(['"`])(?:([A-Za-z]:\\\\)|(\/bin\/|\/usr\/(?:local\/)?bin\/|\/tmp\/|\/dev\/null|\/etc\/|\/proc\/)|(\\\\)\1)|(exec|execSync|spawn|spawnSync|execFile|execFileSync)\s*\(\s*(['"`])(?:rm|cp|mv|ls|cat|grep|sed|awk|chmod|chown|ln|touch|which|kill|tar)\b/g;
var SEPARATOR_USE = /(?:\b(?:split|join)\s*\(\s*|\+\s*)$/;
function hitsOf8(view) {
  const { code, bare } = view;
  const hits3 = [];
  for (const m of code.matchAll(SCAN)) {
    const q = m[5] ? m.index + m[0].lastIndexOf(m[6], m[0].length - 1) : m.index;
    if (bare[q] !== code[q]) continue;
    let key;
    if (m[5]) {
      if (glued(code, m.index)) continue;
      key = "posix-shell";
    } else if (m[2]) key = "windows-path";
    else if (m[3]) key = "posix-path";
    else if (SEPARATOR_USE.test(code.slice(Math.max(0, m.index - 12), m.index))) key = "backslash-separator";
    else continue;
    hits3.push({ offset: m.index, length: m[0].length, key });
  }
  return hits3;
}
var platformSpecificApi = {
  id: "platform-specific-api",
  version: 1,
  dimension: "ilities.flexibility",
  reads: ["content"],
  derive(input) {
    return stateSides(platformSpecificApi, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf8, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/ilities/processExit.ts
var EXIT = /process\s*\.\s*(?:exit|abort)\s*\(/g;
var isEntryScriptPath = (path) => isScriptPath(path) || /(^|\/)(?:bin|cli)\//.test(path) || /(^|\/)(?:cli|main|bin)\.[cm]?[jt]s$/.test(path);
var processExit = {
  id: "process-exit",
  version: 1,
  dimension: "ilities.reliability",
  reads: ["content"],
  derive(input) {
    return stateSides(processExit, {
      files: (p) => isJsPath(p) && !isTestPath(p) && !isEntryScriptPath(p),
      // A `#!` file is an executable entry script, whatever its path.
      hits: (view) => view.text.startsWith("#!") ? [] : regexHits(EXIT, view.bare).filter(({ offset }) => !glued(view.bare, offset)).map(({ offset, match }) => ({ offset, length: match[0].length, key: "process.exit" })),
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/ilities/routeSchemaChanged.ts
var VALIDATOR = /^\s*(?:zValidator|validator|sValidator|vValidator|tbValidator)\s*\(\s*(['"])(\w+)\1\s*,/;
function contracts(view, guards) {
  const { bare, code } = view;
  let decls;
  const out = /* @__PURE__ */ new Map();
  for (const r of routesOf(view, guards)) {
    if (r.kind !== "http-route") continue;
    const open = bare.indexOf("(", r.offset);
    const close = open < 0 ? -1 : matchClose(bare, open);
    if (close < 0) continue;
    const parts = [];
    for (const [from, to] of topLevelArgs(bare, open, close)) {
      const m = VALIDATOR.exec(code.slice(from, to));
      if (!m) continue;
      const vOpen = bare.indexOf("(", from), vClose = matchClose(bare, vOpen);
      const schemaArg = vClose < 0 ? void 0 : topLevelArgs(bare, vOpen, vClose)[1];
      if (!schemaArg) continue;
      const schema = squash(code.slice(schemaArg[0], schemaArg[1]));
      const decl = /^[A-Za-z_$][\w$]*$/.test(schema) ? (decls ??= declarationsOf(view)).get(schema) : void 0;
      parts.push(`${m[2]}:${schema}${decl ? `=${squash(code.slice(decl[0], decl[1]))}` : ""}`);
    }
    out.set(r.key, parts.sort().join(" | "));
  }
  return out;
}
var routeSchemaChanged = {
  id: "route-schema-changed",
  version: 1,
  dimension: "ilities.compatibility",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const p of filePairs(input)) {
      if (!p.before || !p.after || !isJsPath(p.path) || isTestPath(p.path)) continue;
      const b = contracts(p.before, input.registries.guards), a = contracts(p.after, input.registries.guards);
      for (const [route, contract] of [...a].sort(([x], [y]) => x < y ? -1 : 1)) {
        const was = b.get(route);
        if (was === void 0 || was === contract) continue;
        after.push(heuristicFinding(
          ruleIdentity(routeSchemaChanged, "route", route, { members: [p.path], snippet: redact(contract) }),
          "warn",
          { route, file: p.path },
          [
            { side: "before", path: p.before.sidePath, note: redact(was || "-").slice(0, 200) },
            { side: "after", path: p.after.sidePath, note: redact(contract || "-").slice(0, 200) }
          ]
        ));
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/ilities/timeoutRetryChanged.ts
var WORD = /[Tt]imeout|[Rr]etr(?:y|ies)|[Bb]ackoff|[Dd]eadline/g;
var SCHEDULING = /* @__PURE__ */ new Set(["setTimeout", "clearTimeout"]);
var isIdent = (c) => c !== void 0 && /[\w$]/.test(c);
function namesOf2(view) {
  const { bare } = view;
  const out = /* @__PURE__ */ new Map();
  let next = 0;
  for (const m of bare.matchAll(WORD)) {
    if (m.index < next) continue;
    let a = m.index, b = m.index + m[0].length;
    while (isIdent(bare[a - 1])) a--;
    while (isIdent(bare[b])) b++;
    next = b;
    const name = bare.slice(a, b);
    if (/^\d/.test(name) || SCHEDULING.has(name) || out.has(name)) continue;
    out.set(name, a);
  }
  return out;
}
var timeoutRetryChanged = {
  id: "timeout-retry-changed",
  version: 1,
  dimension: "ilities.reliability",
  reads: ["content"],
  derive(input) {
    const after = [];
    for (const p of filePairs(input)) {
      if (!p.before || !p.after || !isJsPath(p.path) || isTestPath(p.path)) continue;
      const b = namesOf2(p.before), a = namesOf2(p.after);
      const changes = [
        ...[...b].filter(([n]) => !a.has(n)).map(([name, offset]) => ({ name, change: "removed", side: "before", offset })),
        ...[...a].filter(([n]) => !b.has(n)).map(([name, offset]) => ({ name, change: "added", side: "after", offset }))
      ];
      for (const c of changes.sort((x, y) => x.name < y.name ? -1 : x.name > y.name ? 1 : 0)) {
        const view = p[c.side];
        after.push(heuristicFinding(
          ruleIdentity(timeoutRetryChanged, "file", `${p.path}#${c.change}:${c.name}`, { members: [p.path] }),
          c.change === "removed" ? "warn" : "info",
          { file: p.path, name: c.name, change: c.change },
          [{ side: c.side, path: view.sidePath, line: view.lineAt(c.offset), note: c.name }]
        ));
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/support/testedModules.ts
var ALIAS = /^(?:@\/|~\/|#)/;
var stripExt = (p) => p.replace(/\.[cm]?[jt]sx?$/, "");
var moduleName = (p) => stripExt(p).replace(/\/index$/, "");
var baseName = (p) => {
  const m = moduleName(p);
  return m.slice(m.lastIndexOf("/") + 1);
};
function resolveRelative(from, spec2) {
  const parts = from.split("/").slice(0, -1);
  for (const seg of spec2.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}
function companionSubject(path) {
  if (!isTestPath(path) && !isSnapshotPath(path)) return void 0;
  const dir = path.slice(0, path.lastIndexOf("/") + 1).replace(/(?:__tests__|__snapshots__)\/$/, "");
  const file = path.slice(path.lastIndexOf("/") + 1).replace(/\.snap$/, "");
  const stem = file.replace(/\.(?:test|spec)(?=\.[cm]?[jt]sx?$)/, "");
  return moduleName(`${dir}${stem}`);
}
function touchedBy(input, pair) {
  const modules = /* @__PURE__ */ new Set(), aliasBases = /* @__PURE__ */ new Set();
  const subject = companionSubject(pair.path);
  if (subject !== void 0) modules.add(subject);
  if (pair.after && isTestPath(pair.path)) {
    for (const dep of input.afterFacts.imports.get(pair.path) ?? []) modules.add(moduleName(dep));
    for (const imp of importsOf2(pair.after)) {
      if (imp.specifier.startsWith(".")) modules.add(moduleName(resolveRelative(pair.path, stripExt(imp.specifier))));
      else if (ALIAS.test(imp.specifier)) aliasBases.add(baseName(imp.specifier));
    }
  }
  return { modules, aliasBases };
}
function testedModules(input) {
  return perInput(input, "testedModules", () => {
    const modules = /* @__PURE__ */ new Set(), aliasBases = /* @__PURE__ */ new Set();
    for (const t of filePairs(input)) {
      if (!t.after || t.after.text === t.before?.text) continue;
      const one = touchedBy(input, t);
      for (const m of one.modules) modules.add(m);
      for (const b of one.aliasBases) aliasBases.add(b);
    }
    return { modules, aliasBases };
  });
}
var touchesModule = (tested, module2) => tested.modules.has(module2) || tested.aliasBases.has(module2.slice(module2.lastIndexOf("/") + 1));
var isTested = (tested, path) => touchesModule(tested, moduleName(path));

// ../packages/run-delta/src/rules/ilities/untestedChange.ts
var CONFIG = /(^|\/)(?:[^/]+\.config\.[cm]?[jt]s|config\/[^/]+|\.[^/]*rc\.[cm]?[jt]s)$/;
var TYPES_ONLY_PATH = /(^|\/)(?:types?\.[cm]?ts|[^/]+\.types?\.[cm]?ts|types\/[^/]+)$/;
var DECLARES_CODE = /(?<![\w$.])(?:function|const|let|var|class|enum)\s|=>/;
var isSpace = (c) => c === 32 || c === 10 || c === 9 || c === 13;
var CHUNK = 65536;
var BLANK_TAIL = /[ \t\r\n]*$/y;
function common(a, b, dir) {
  const max = Math.min(a.length, b.length);
  let n = 0;
  const same = (k, len) => dir === 1 ? a.startsWith(b.slice(k, k + len), k) : a.endsWith(b.slice(b.length - k - len, b.length - k), a.length - k);
  while (n + CHUNK <= max && same(n, CHUNK)) n += CHUNK;
  while (n < max && (dir === 1 ? a.charCodeAt(n) === b.charCodeAt(n) : a.charCodeAt(a.length - 1 - n) === b.charCodeAt(b.length - 1 - n))) n++;
  return n;
}
function sameIgnoringWhitespace(a, b) {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.startsWith(short)) {
    BLANK_TAIL.lastIndex = short.length;
    return BLANK_TAIL.test(long);
  }
  let start = common(a, b, 1);
  while (start > 0 && !isSpace(a.charCodeAt(start - 1))) start--;
  let tail = Math.min(common(a, b, -1), a.length - start, b.length - start);
  while (tail > 0 && !isSpace(a.charCodeAt(a.length - tail))) tail--;
  const ea = a.length - tail, eb = b.length - tail;
  let i = start, j = start;
  for (; ; ) {
    while (i < ea && isSpace(a.charCodeAt(i))) i++;
    while (j < eb && isSpace(b.charCodeAt(j))) j++;
    if (i === ea || j === eb) return i === ea && j === eb;
    if (a.charCodeAt(i) !== b.charCodeAt(j)) return false;
    i++;
    j++;
  }
}
var untestedChange = {
  id: "untested-change",
  version: 2,
  dimension: "ilities.functional-suitability",
  reads: ["content"],
  derive(input) {
    const pairs = filePairs(input);
    const tested = testedModules(input);
    const after = [];
    for (const p of pairs) {
      if (!p.after || !isJsPath(p.path) || isTestPath(p.path) || isSnapshotPath(p.path) || /\.d\.[cm]?ts$/.test(p.path)) continue;
      if (isScriptPath(p.path) || CONFIG.test(p.path) || TYPES_ONLY_PATH.test(p.path) || !DECLARES_CODE.test(p.after.bare)) continue;
      if (p.before && sameIgnoringWhitespace(p.before.code, p.after.code)) continue;
      if (isTested(tested, p.path)) continue;
      after.push(heuristicFinding(
        ruleIdentity(untestedChange, "file", p.path, { members: [p.path] }),
        "warn",
        { file: p.path },
        [{ side: "after", path: p.after.sidePath }]
      ));
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/performance/bundleWeight.ts
var HEAVY_SERVER_PACKAGES = [
  "@aws-sdk/client-s3",
  "@google-cloud/storage",
  "@prisma/client",
  "aws-sdk",
  "canvas",
  "esbuild",
  "firebase-admin",
  "googleapis",
  "jsdom",
  "knex",
  "lodash",
  "moment",
  "mongoose",
  "mysql2",
  "pg",
  "playwright",
  "puppeteer",
  "sequelize",
  "sharp",
  "sqlite3",
  "typeorm",
  "typescript",
  "webpack"
];
var HEAVY = new Set(HEAVY_SERVER_PACKAGES);
function hitsOf9(view) {
  if (layerOf(view) !== "browser") return [];
  return importsOf2(view).filter((i) => !i.typeOnly && HEAVY.has(packageOf(i.specifier)) && !i.specifier.startsWith("node:")).map((i) => ({ offset: i.offset, length: i.length, key: packageOf(i.specifier), params: { module: packageOf(i.specifier) } }));
}
var bundleWeight = {
  id: "bundle-weight",
  version: 1,
  dimension: "performance",
  reads: ["content"],
  derive(input) {
    return stateSides(bundleWeight, { files: (p) => !isTestPath(p), hits: hitsOf9, severity: "warn", granularity: "file" }, input);
  }
};

// ../packages/run-delta/src/rules/performance/cacheBypass.ts
var callRe = (names) => new RegExp(`(?<![\\w$])(${names.map(escapeRegex).join("|")})\\s*\\(`, "g");
function hitsOf10(view, reads, helpers) {
  const { bare } = view;
  const wrapped = [];
  if (helpers) {
    for (const m of bare.matchAll(helpers)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(bare, open);
      if (close > 0) wrapped.push([open, close]);
    }
  }
  const hits3 = [];
  for (const m of bare.matchAll(reads)) {
    if (/\bfunction\s*\*?\s*$/.test(bare.slice(Math.max(0, m.index - 20), m.index))) continue;
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close > 0 && /^\s*(?::[^{;=]*)?\{/.test(bare.slice(close + 1, close + 200)) && !/[=(,]\s*$/.test(bare.slice(Math.max(0, m.index - 20), m.index))) continue;
    if (wrapped.some(([a, b]) => m.index > a && m.index < b)) continue;
    hits3.push({ offset: m.index, length: m[0].length, key: m[1], params: { call: m[1] } });
  }
  return hits3;
}
var cacheBypass = {
  id: "cache-bypass",
  version: 1,
  dimension: "performance",
  reads: ["content"],
  derive(input) {
    const { reads, readThrough } = input.registries.cacheable;
    if (reads.length === 0) return { before: [], after: [] };
    const readRe = callRe(reads), helperRe = readThrough.length > 0 ? callRe(readThrough) : void 0;
    return stateSides(cacheBypass, {
      files: (p) => isJsPath(p) && !isTestPath(p),
      hits: (view) => hitsOf10(view, readRe, helperRe),
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/support/iteration.ts
var SCAN2 = /\.\s*(find|findIndex|findLast|findLastIndex|filter|some|every|includes|indexOf|lastIndexOf)\s*\(/g;
var CALLBACK_SCANS = /* @__PURE__ */ new Set(["find", "findIndex", "findLast", "findLastIndex", "filter", "some", "every"]);
var IDENT2 = /[A-Za-z_$][\w$]*/g;
var KEYWORDS2 = /* @__PURE__ */ new Set(["const", "let", "var", "await", "async", "function", "of", "in"]);
var skipBack2 = (s, i) => {
  while (i >= 0 && /\s/.test(s[i])) i--;
  return i;
};
function receiverStart(bare, dot) {
  let i = skipBack2(bare, dot - 1), start = dot;
  for (let guard = 0; guard < 64 && i >= 0; guard++) {
    if (bare[i] === ")" || bare[i] === "]") {
      const open = matchOpen(bare, i);
      if (open < 0) break;
      start = open;
      i = skipBack2(bare, open - 1);
      if (!/[\w$]/.test(bare[i] ?? "")) break;
    }
    let j = i;
    while (j >= 0 && /[\w$]/.test(bare[j])) j--;
    if (j === i) break;
    start = j + 1;
    i = skipBack2(bare, j);
    if (bare[i] === ".") {
      i = skipBack2(bare, bare[i - 1] === "?" ? i - 2 : i - 1);
      continue;
    }
    break;
  }
  return start;
}
function namesIn(pattern) {
  const cleaned = pattern.replace(/:\s*[^,()[\]{}=]+/g, "").replace(/=[^,]*/g, "");
  return [...cleaned.matchAll(IDENT2)].map((m) => m[0]).filter((n) => !KEYWORDS2.has(n));
}
function rootOf(expr) {
  const m = /^\s*(?:this\s*\.\s*)?([A-Za-z_$][\w$]*)/.exec(expr);
  return m && !/^(?:new|await)$/.test(m[1]) ? m[1] : "";
}
function callbackParams(args) {
  const m = /^\s*(?:async\s+)?(?:\(([^()]*)\)|([A-Za-z_$][\w$]*))\s*(?::[^=]*)?=>/.exec(args) ?? /^\s*(?:async\s+)?function\b[^(]*\(([^()]*)\)/.exec(args);
  return m ? namesIn(m[1] ?? m[2] ?? "") : [];
}
function compute6(view) {
  const bare = view.bare;
  const out = [];
  for (const loop of loopsOf(view)) {
    if (loop.kind === "while" || loop.kind === "do") continue;
    if (loop.kind === "for") {
      const open = matchOpen(bare, loop.from - 1);
      if (open < 0) continue;
      const header = bare.slice(open + 1, loop.from - 1);
      const keyword = bare.lastIndexOf("for", open);
      const ofIn = /^\s*(?:const|let|var)?\s*([\s\S]+?)\s+(of|in)\s+([\s\S]+)$/.exec(header);
      if (ofIn) {
        const collection2 = squash(ofIn[3]);
        out.push({ kind: `for-${ofIn[2]}`, offset: keyword, from: loop.from, to: loop.to, collection: collection2, root: rootOf(collection2), bindings: namesIn(ofIn[1]), scan: false, callback: false });
        continue;
      }
      const bound = /([\w$.]+?)\s*\.\s*length\b/.exec(header);
      if (!bound) continue;
      const init = /(?:let|var|const)\s+([A-Za-z_$][\w$]*)/.exec(header);
      out.push({ kind: "for-index", offset: keyword, from: loop.from, to: loop.to, collection: bound[1], root: rootOf(bound[1]), bindings: init ? [init[1]] : [], scan: false, callback: false });
      continue;
    }
    const dot = bare.lastIndexOf(".", loop.from - 1);
    const start = receiverStart(bare, dot);
    const collection = squash(bare.slice(start, dot));
    out.push({ kind: loop.kind, offset: start, from: loop.from, to: loop.to, collection, root: rootOf(collection), bindings: callbackParams(bare.slice(loop.from, loop.to)), scan: false, callback: false });
  }
  for (const m of bare.matchAll(SCAN2)) {
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close < 0) continue;
    const start = receiverStart(bare, m.index);
    const collection = squash(bare.slice(start, m.index));
    const callback = CALLBACK_SCANS.has(m[1]);
    out.push({
      kind: m[1],
      offset: start,
      from: open + 1,
      to: close,
      collection,
      root: rootOf(collection),
      bindings: callback ? callbackParams(bare.slice(open + 1, close)) : [],
      scan: true,
      callback
    });
  }
  return out.sort((a, b) => a.offset - b.offset || a.from - b.from);
}
function iterationsOf(view) {
  return view.memo("iterations", () => compute6(view));
}
function mentions(expr, names) {
  return names.some((n) => new RegExp(`(?<![\\w$.])${n.replace(/\$/g, "\\$")}(?![\\w$])`).test(expr));
}

// ../packages/run-delta/src/rules/performance/nestedIteration.ts
var isOuter = (it) => !it.scan || it.callback;
function enclosing(all) {
  const events = [];
  for (const it of all) {
    events.push({ at: it.offset, open: false, it });
    if (isOuter(it)) events.push({ at: it.from, open: true, it });
  }
  events.sort((a, b) => a.at - b.at || (a.open === b.open ? 0 : a.open ? -1 : 1));
  const stack = [];
  const out = /* @__PURE__ */ new Map();
  for (const e of events) {
    while (stack.length > 0 && stack[stack.length - 1].to <= e.at) stack.pop();
    if (e.open) {
      stack.push(e.it);
      continue;
    }
    for (let k = stack.length - 1; k >= 0; k--) {
      const o = stack[k];
      if (o !== e.it && e.it.to <= o.to) {
        out.set(e.it, o);
        break;
      }
    }
  }
  return out;
}
function hitsOf11(view) {
  const all = iterationsOf(view);
  const iterated = new Set(all.filter(isOuter).map((it) => it.root).filter(Boolean));
  const outerOf = enclosing(all);
  const hits3 = [];
  for (const inner of all) {
    const outer = outerOf.get(inner);
    if (!outer || mentions(inner.collection, outer.bindings)) continue;
    const sameCollection = inner.root !== "" && inner.root === outer.root;
    const quadratic = inner.scan ? inner.callback || sameCollection || inner.root !== "" && iterated.has(inner.root) : sameCollection;
    if (!quadratic) continue;
    hits3.push({
      offset: inner.offset,
      length: Math.max(1, inner.from - inner.offset),
      key: `${outer.kind}>${inner.kind}:${inner.root}`,
      params: { loop: outer.kind, call: inner.kind, ...inner.root ? { collection: inner.root } : {} }
    });
  }
  return hits3;
}
var nestedIteration = {
  id: "nested-iteration",
  version: 1,
  dimension: "performance",
  reads: ["content"],
  derive(input) {
    return stateSides(nestedIteration, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf11, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/performance/regexRedos.ts
var LITERAL2 = /\/(?![*/])((?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+)\/([dgimsuvy]*)/y;
var EXPRESSION_BEFORE2 = /(?:^|[=(,:;!&|?{}[+\-*%<>~^]|\breturn|\btypeof|\bcase|\bin|\bof|\byield|\bawait)\s*$/;
var CONSTRUCTED = /RegExp\s*\(\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1(?:\s*,\s*(['"])([a-z]*)\3)?/g;
var INFO_KEYS = /* @__PURE__ */ new Set(["nested-quantifier-delimited"]);
function check(source, flags, offset, length) {
  const h = regexHazards(source, flags);
  const key = h.nestedAmbiguous ? "nested-quantifier" : h.overlappingAlternation ? "overlapping-alternation" : h.nestedQuantifier ? "nested-quantifier-delimited" : void 0;
  return key ? { offset, length, key } : void 0;
}
function hitsOf12(view) {
  return view.memo("regexRedos", () => {
    const hits3 = [];
    const { bare, code } = view;
    for (let i = bare.indexOf("/"); i >= 0; i = bare.indexOf("/", i + 1)) {
      if (!EXPRESSION_BEFORE2.test(bare.slice(Math.max(0, i - 16), i))) continue;
      LITERAL2.lastIndex = i;
      const m = LITERAL2.exec(bare);
      if (!m) continue;
      const h = check(m[1], m[2] ?? "", i, m[0].length);
      if (h) hits3.push(h);
      i += m[0].length - 1;
    }
    for (const m of code.matchAll(CONSTRUCTED)) {
      if (bare[m.index] !== code[m.index] || /[\w$]/.test(code[m.index - 1] ?? "")) continue;
      const h = check(m[2].replace(/\\(.)/g, "$1"), m[4] ?? "", m.index, m[0].length);
      if (h) hits3.push(h);
    }
    return hits3;
  });
}
var files = (p) => isJsPath(p) && !isTestPath(p);
var regexRedos = {
  id: "regex-redos",
  version: 2,
  dimension: "performance",
  reads: ["content"],
  derive(input) {
    const warn = stateSides(regexRedos, { files, hits: (v) => hitsOf12(v).filter((h) => !INFO_KEYS.has(h.key)), severity: "warn" }, input);
    const info = stateSides(regexRedos, { files, hits: (v) => hitsOf12(v).filter((h) => INFO_KEYS.has(h.key)), severity: "info" }, input);
    const merge = (a, b) => [...a, ...b];
    return { before: merge(warn.before, info.before), after: merge(warn.after, info.after) };
  }
};

// ../packages/run-delta/src/rules/performance/renderHot.ts
var EFFECT = /(useEffect|useLayoutEffect)\s*\(/g;
var CHILDREN_MAP = /Children\s*\.\s*(?:map|flatMap)\s*\($/;
function firstAtOrAfter(tags, at) {
  let lo = 0, hi = tags.length;
  while (lo < hi) {
    const m = lo + hi >> 1;
    if (tags[m].offset < at) lo = m + 1;
    else hi = m;
  }
  return lo;
}
function hitsOf13(view) {
  const { bare } = view;
  const hits3 = [];
  const tags = jsxTags(view);
  for (const span of loopsOf(view)) {
    if (span.kind !== "map" && span.kind !== "flatMap") continue;
    const inside = [];
    for (let i = firstAtOrAfter(tags, span.from); i < tags.length && tags[i].offset < span.to; i++) if (tags[i].end <= span.to) inside.push(tags[i]);
    if (inside.length === 0) continue;
    const first = inside[0];
    if (!first.spread && !hasAttr(first, "key") && !CHILDREN_MAP.test(bare.slice(Math.max(0, span.from - 40), span.from))) {
      hits3.push({ offset: first.offset, length: first.name.length + 1, key: `missing-key:${first.name}` });
    }
    for (const tag of inside) {
      if (!/^[A-Z]/.test(tag.name)) continue;
      for (const attr of inlineAttrs(tag)) hits3.push({ offset: tag.offset, length: tag.end - tag.offset, key: `inline-prop:${attr}` });
    }
  }
  for (const m of bare.matchAll(EFFECT)) {
    if (/[\w$]/.test(bare[m.index - 1] ?? "")) continue;
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close < 0 || topLevelArgs(bare, open, close).length >= 2) continue;
    hits3.push({ offset: m.index, length: m[0].length, key: "effect-without-deps", params: { call: m[1] } });
  }
  return hits3;
}
var renderHot = {
  id: "render-hot",
  version: 2,
  dimension: "performance",
  reads: ["content"],
  derive(input) {
    return stateSides(renderHot, { files: (p) => isJsxPath(p) && !isTestPath(p), hits: hitsOf13, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/performance/unboundedQuery.ts
var BOUNDS = /\.\s*(?:limit|first|get|findFirst|findUnique|take|paginate)\s*\(/;
var SELECT_CHAIN = /\.\s*select(?:Distinct)?\s*\(/g;
var FIND_MANY = /findMany\s*\(/g;
var SQL = /\bSELECT\b/gi;
var AGGREGATE_ONLY = /^\s*SELECT\s+(?:COUNT|SUM|AVG|MIN|MAX|TOTAL|EXISTS)\s*\(/i;
var FIRST_ROW = /^\s*(?:const|let|var)\s*\[\s*[A-Za-z_$][\w$]*\s*\]\s*(?::[^=]+)?=/;
var BY_ID2 = /\.\s*where\s*\(\s*eq\s*\(\s*[\w$.]*\.id\s*,/;
var SQL_BY_ID = /\bWHERE\s+(?:\w+\.)?id\s*=/i;
function outerStart(bare, at) {
  let s = statementStart(bare, at);
  for (let k = 0; k < 4 && s > 0 && bare[s - 1] === "("; k++) s = statementStart(bare, s - 1);
  return s;
}
function oneRow(bare, start, at, chain) {
  return FIRST_ROW.test(bare.slice(start, at)) || BY_ID2.test(chain);
}
function chainHits(view) {
  const { bare } = view;
  const hits3 = [];
  for (const m of bare.matchAll(SELECT_CHAIN)) {
    const start = statementStart(bare, m.index);
    const chain = bare.slice(start, chainEnd(bare, m.index));
    if (!/\.\s*from\s*\(|(?<![\w$])knex\s*\(/.test(chain) || BOUNDS.test(chain) || oneRow(bare, start, m.index, chain)) continue;
    hits3.push({ offset: m.index, length: m[0].length, key: "select" });
  }
  for (const m of bare.matchAll(FIND_MANY)) {
    if (/[\w$]/.test(bare[m.index - 1] ?? "")) continue;
    const open = m.index + m[0].length - 1;
    const close = matchClose(bare, open);
    if (close < 0 || /\b(?:take|limit)\s*:/.test(bare.slice(open, close))) continue;
    if (FIRST_ROW.test(bare.slice(statementStart(bare, m.index), m.index))) continue;
    hits3.push({ offset: m.index, length: m[0].length, key: "findMany" });
  }
  return hits3;
}
function sqlHits(view) {
  const { bare, code } = view;
  const hits3 = [];
  let lastClose = -1;
  for (const m of code.matchAll(SQL)) {
    if (m.index < lastClose || bare[m.index] === code[m.index]) continue;
    let open = m.index - 1;
    while (open >= 0 && !/['"`]/.test(bare[open])) open--;
    if (open < 0) continue;
    const close = bare.indexOf(bare[open], m.index);
    if (close < 0) continue;
    lastClose = close;
    const query = code.slice(open + 1, close);
    if (!/^\s*SELECT\b[\s\S]*\bFROM\b/i.test(query) || /\bLIMIT\b|\bTOP\s*\(?\s*\d|\bFETCH\s+FIRST\b/i.test(query)) continue;
    if (AGGREGATE_ONLY.test(query) && !/\bGROUP\s+BY\b/i.test(query)) continue;
    if (SQL_BY_ID.test(query) || BOUNDS.test(statementTail(bare, close + 1))) continue;
    if (FIRST_ROW.test(bare.slice(outerStart(bare, open), open))) continue;
    hits3.push({ offset: m.index, length: m[0].length, key: "sql" });
  }
  return hits3;
}
var unboundedQuery = {
  id: "unbounded-query",
  version: 1,
  dimension: "performance",
  reads: ["content"],
  derive(input) {
    return stateSides(unboundedQuery, {
      files: (p) => isJsPath(p) && !isTestPath(p),
      hits: (view) => [...chainHits(view), ...sqlHits(view)],
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/quality/catchAllAdded.ts
function hitsOf14(view) {
  return catchesOf(view).filter((s) => !rethrows(bodyOf2(view, s)) && ignoresError(view, s)).map((s) => ({ offset: s.offset, length: s.length, key: s.kind === "clause" ? "catch" : ".catch" }));
}
var catchAllAdded = {
  id: "catch-all-added",
  version: 2,
  dimension: "quality",
  reads: ["content"],
  derive(input) {
    return stateSides(catchAllAdded, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf14, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/quality/commentedOutCode.ts
var COMMENT = /^([ \t]*)\/\/[ \t]*(.*)$/;
var CODE = /(?:[;{}]\s*$|^(?:const|let|var|return|if|import|await|throw|export|function)\b)/;
var DIRECTIVE = /^(?:eslint-|error-logging:)/;
var MIN_LINES = 2;
function hits(view) {
  const out = [];
  const starts = view.lineStarts();
  let start = 0;
  let count = 0;
  for (const offset of starts) {
    const match = COMMENT.exec(view.lineText(offset));
    const text = match?.[2];
    if (match && text && view.isLineCommentAt(offset + match[1].length) && !DIRECTIVE.test(text) && CODE.test(text)) {
      if (count === 0) start = offset;
      count++;
    } else {
      if (count >= MIN_LINES) out.push({ offset: start, length: offset - start, key: "commented-out-code" });
      count = 0;
    }
  }
  if (count >= MIN_LINES) out.push({ offset: start, length: view.text.length - start, key: "commented-out-code" });
  return out;
}
var commentedOutCode = {
  id: "commented-out-code",
  version: 1,
  dimension: "ilities.maintainability",
  reads: ["content"],
  derive(input) {
    return stateSides(commentedOutCode, { files: (p) => isJsPath(p) && !isTestPath(p), hits, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/quality/longParameterList.ts
var CONTROL3 = /^(?:if|for|while|switch|catch|with|await|return|throw|yield|typeof|void|delete|new|in|of)$/;
var NAME = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*$/;
var FUNCTION = /\bfunction\s*\*?\s*(?:[A-Za-z_$][\w$]*\s*)?$/;
var TYPE_PARAMETERS = /<[^;{}\n]+>\s*$/;
var RETURN_TYPE = /^\s*:\s*/;
var HEADER_LOOKAROUND = 200;
function hits2(view, maxParams) {
  const out = [];
  const opens = [];
  const bare = view.bare;
  for (let at = 0; at < bare.length; at++) {
    if (bare[at] === "(") opens.push(at);
    if (bare[at] !== ")") continue;
    const open = opens.pop();
    if (open === void 0) continue;
    const prefix = bare.slice(Math.max(0, open - HEADER_LOOKAROUND), open).replace(TYPE_PARAMETERS, "");
    const suffix = bare.slice(at + 1, at + 1 + HEADER_LOOKAROUND).trimStart();
    const ending = RETURN_TYPE.test(suffix) ? /^(?:[^;{}\n]*?)(=>|\{)/.exec(suffix)?.[1] : suffix.slice(0, 2);
    const name = NAME.exec(prefix)?.[1];
    const method = name && !CONTROL3.test(name) && ending?.startsWith("{");
    if (!FUNCTION.test(prefix) && ending !== "=>" && !method) continue;
    const count = topLevelArgs(bare, open, at, { typeArguments: true }).length;
    if (count > maxParams) out.push({
      offset: open,
      length: at - open + 1,
      key: "parameters",
      params: { count, maxParams }
    });
  }
  return out;
}
var longParameterList = {
  id: "long-parameter-list",
  version: 1,
  dimension: "ilities.maintainability",
  reads: ["content"],
  derive(input) {
    return stateSides(longParameterList, {
      files: (p) => isJsPath(p) && !isTestPath(p),
      hits: (view) => hits2(view, input.registries.maxParams),
      severity: "warn"
    }, input);
  }
};

// ../packages/run-delta/src/rules/quality/layerBoundary.ts
function compileLayer(spec2) {
  try {
    return { spec: spec2, include: new RegExp(spec2.include), ...spec2.exclude ? { exclude: new RegExp(spec2.exclude) } : {} };
  } catch {
    return void 0;
  }
}
var compiled = (input) => perInput(input, "layers", () => input.registries.layers.flatMap((spec2) => compileLayer(spec2) ?? []));
var withoutExtension = (p) => p.replace(/\.[^/.]+$/, "");
function layerOf2(rel2, layers) {
  return layers.find((l) => l.include.test(rel2) && !l.exclude?.test(rel2));
}
var isForbidden = (specifier, forbid) => {
  const s = specifier.replace(/^node:/, "");
  return forbid.some((f) => s === f || f.endsWith("/") && s.startsWith(f));
};
function hitsOf15(view, layers) {
  const path = view.sidePath.replace(/\\/g, "/");
  const own2 = layerOf2(withoutExtension(path), layers)?.spec;
  if (!own2) return [];
  const hits3 = [];
  for (const i of importsOf2(view)) {
    if (i.typeOnly) continue;
    const at = { offset: i.offset, length: i.length };
    if (own2.forbid && isForbidden(i.specifier, own2.forbid)) {
      hits3.push({ ...at, key: `${own2.name}->${i.specifier}`, params: { layer: own2.name, imports: i.specifier, reason: own2.why ?? "forbidden import" } });
      continue;
    }
    if (!own2.mayImport || !i.specifier.startsWith(".")) continue;
    const other = layerOf2(withoutExtension(resolveRelative(path, i.specifier)), layers)?.spec;
    if (!other || other.name === own2.name || own2.mayImport.includes(other.name)) continue;
    hits3.push({ ...at, key: `${own2.name}->${other.name}`, params: { layer: own2.name, imports: other.name, reason: own2.why ?? `${own2.name} may not import ${other.name}` } });
  }
  return hits3;
}
var layerBoundary = {
  id: "layer-boundary",
  version: 1,
  dimension: "ilities.flexibility",
  reads: ["content"],
  applies: (input) => input.registries.layers.length > 0,
  skipReason: "no-layers",
  derive(input) {
    return stateSides(layerBoundary, { files: (p) => !isTestPath(p), hits: (view) => hitsOf15(view, compiled(input)), severity: "warn", granularity: "file" }, input);
  }
};

// ../packages/run-delta/src/rules/quality/outOfScopeChange.ts
var MANIFEST = /(^|\/)(?:package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|bun\.lockb?|Cargo\.(?:toml|lock)|go\.(?:mod|sum)|pyproject\.toml|poetry\.lock|uv\.lock|requirements[\w.-]*\.txt|Gemfile(?:\.lock)?|composer\.(?:json|lock))$/;
function matcherOf(entry) {
  const e = entry.replace(/^\.\//, "");
  if (e.endsWith("/")) return (p) => p.startsWith(e);
  if (e.includes("*") || e.includes("?")) return (p) => matchGlob(p, e);
  return (p) => p === e || p.startsWith(`${e}/`);
}
var outOfScopeChange = {
  id: "out-of-scope-change",
  version: 2,
  dimension: "quality",
  reads: ["content"],
  applies: (input) => input.plannedPaths !== void 0,
  skipReason: "no-plan",
  derive(input) {
    const planned = (input.plannedPaths ?? []).map(matcherOf);
    const inPlan = (p) => planned.some((m) => m(p));
    const plannedModules = new Set(input.changed.map((f) => f.path).filter(inPlan).map(moduleName));
    for (const e of input.plannedPaths ?? []) if (!e.endsWith("/") && !/[*?]/.test(e)) plannedModules.add(moduleName(e));
    const after = [];
    for (const pair of filePairs(input)) {
      const p = pair.path;
      if (inPlan(p) || MANIFEST.test(p)) continue;
      const touched = touchedBy(input, pair);
      if ([...plannedModules].some((m) => touchesModule(touched, m))) continue;
      const side = pair.after ? "after" : "before";
      after.push({ ...heuristicFinding(
        ruleIdentity(outOfScopeChange, "file", p, { members: [p] }),
        "warn",
        { file: p },
        [{ side, path: pair[side]?.sidePath ?? p }]
      ), confidence: "measured" });
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/ilities/hotspotMetric.ts
function hotspot(facts, paths2, churn) {
  let best = null;
  for (const p of paths2) {
    const c = facts.badges.get(p)?.["complexity"];
    if (typeof c !== "number") continue;
    best = Math.max(best ?? 0, Math.round(c * (churn.get(p) ?? 0)));
  }
  return best;
}
var hotspotMetric = {
  id: "hotspot",
  version: 1,
  dimension: "ilities.maintainability",
  reads: ["structure"],
  derive(input) {
    if (input.churn.size === 0) return [];
    const paths2 = input.changed.map((f) => f.path);
    return [{
      metricId: "hotspot.touched",
      before: hotspot(input.beforeFacts, paths2, input.churn),
      after: hotspot(input.afterFacts, paths2, input.churn),
      step: 1,
      unit: "count",
      betterWhen: "lower",
      threshold: { warn: 0.25, error: 1, kind: "pct" }
    }];
  }
};

// ../packages/run-delta/src/rules/support/configRule.ts
var isWorkflowPath = (p) => /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/.test(p);
var isDockerfilePath = (p) => /(^|\/)(Dockerfile|Containerfile)(\.[^/]+)?$/.test(p) || /\.dockerfile$/i.test(p);
var isComposePath = (p) => /(^|\/)(docker-)?compose[^/]*\.ya?ml$/i.test(p);
var isWranglerPath = (p) => /(^|\/)wrangler\.(toml|jsonc?)$/.test(p);
var isSurfacePath = (p) => !isTestPath(p) && !isSnapshotPath(p) && !/\.(md|mdx|txt|rst|adoc)$/i.test(p);
var NON_PROD_NAME = /(^|[/._-])(dev|development|local|test|testing|override|example|sample|template)([/._-]|$)/i;
function isProdConfigPath(p) {
  const base = p.slice(p.lastIndexOf("/") + 1);
  if (NON_PROD_NAME.test(base)) return false;
  if (isWranglerPath(p) || isDockerfilePath(p) || isComposePath(p)) return true;
  if (/^\.env\.prod/i.test(base)) return true;
  return /(^|[/._-])prod(uction)?([/._-]|$)/i.test(p) && /\.(json|jsonc|ya?ml|toml|ini|conf|cfg|properties|env)$/i.test(base);
}
var scanText2 = (view) => isCodePath2(view.path) ? view.code : view.text;
var hitOf = (offset, match) => ({ offset, length: match[0].length, key: squash(match[0]).slice(0, 60) });
function insecureConfigHits(view, input, key) {
  return view.memo(`insecureConfig:${key}`, () => {
    const sources = input.registries.insecureConfig[key] ?? [];
    if (sources.length === 0) return [];
    const patterns = registryPatterns(sources, DEFAULT_REGISTRIES.insecureConfig[key] ?? []);
    return registryHits(patterns, scanText2(view), view.lineStarts()).map(({ offset, match }) => hitOf(offset, match));
  });
}
function configPatternRule(spec2) {
  const rule = {
    id: spec2.id,
    version: 1,
    dimension: "security",
    reads: ["content"],
    derive(input) {
      if ((input.registries.insecureConfig[spec2.id] ?? []).length === 0) return { before: [], after: [] };
      return stateSides(rule, {
        files: spec2.files,
        hits: (view) => {
          const hits3 = insecureConfigHits(view, input, spec2.id);
          return spec2.keep ? hits3.filter((h) => spec2.keep(view, h)) : [...hits3];
        },
        severity: spec2.severity
      }, input);
    }
  };
  return rule;
}

// ../packages/run-delta/src/rules/containerRoot.ts
var FROM = /^[ \t]*FROM[ \t]+\S/gim;
var USER = /^[ \t]*USER[ \t]+([^\s#]+)/gim;
var ROOT = /^(?:root|0)(?::(?:root|0))?$/i;
var NONROOT_BASE = /^[ \t]*FROM[ \t]+\S*[:-]nonroot\b/i;
function hitsOf16(view) {
  const froms = regexHits(FROM, view.text);
  const last = froms[froms.length - 1];
  if (!last) return [];
  const users = regexHits(USER, view.text).filter((u) => u.offset > last.offset);
  const user = users[users.length - 1];
  if (user && !ROOT.test(user.match[1])) return [];
  if (!user && NONROOT_BASE.test(view.lineText(last.offset))) return [];
  const at = user ?? last;
  return [{ offset: at.offset, length: at.match[0].length, key: "root" }];
}
var containerRoot = {
  id: "container-root",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    return stateSides(containerRoot, { files: isDockerfilePath, hits: hitsOf16, severity: "warn", granularity: "file" }, input);
  }
};

// ../packages/run-delta/src/rules/cookieInsecure.ts
var SETTERS = compileEntries({ cookie: ["setCookie(", ".cookie(", "cookies.set("] }, "any");
var HEADER = /Set-Cookie['"\x60]?\s*[,:]/gi;
function missingFlags(opts, header) {
  const missing = [];
  if (header) {
    if (!/\bHttpOnly\b/i.test(opts)) missing.push("httpOnly");
    if (!/\bSecure\b/i.test(opts)) missing.push("secure");
    if (!/\bSameSite\s*=/i.test(opts)) missing.push("sameSite");
    return missing;
  }
  if (!/\bhttpOnly\s*:/i.test(opts) || /\bhttpOnly\s*:\s*false\b/i.test(opts)) missing.push("httpOnly");
  if (!/\bsecure\s*:/.test(opts) || /\bsecure\s*:\s*false\b/.test(opts)) missing.push("secure");
  if (!/\bsameSite\s*:/i.test(opts)) missing.push("sameSite");
  return missing;
}
var reportable = (missing) => missing.some((m) => m !== "sameSite");
var optionsIndex = (entry) => entry === "setCookie(" ? 3 : 2;
function hitsOf17(view) {
  if (!/cookie/i.test(view.code)) return [];
  const live3 = liveText(view);
  const hits3 = [];
  for (const h of SETTERS.scan(live3)) {
    const open = h.offset + h.length - 1;
    const close = matchClose(live3, open);
    if (close < 0 || /\breq\s*$/.test(live3.slice(Math.max(0, h.offset - 8), h.offset))) continue;
    const opts = topLevelArgs(live3, open, close)[optionsIndex(h.entry)];
    if (opts && !live3.slice(opts[0], opts[1]).trim().startsWith("{")) continue;
    const missing = missingFlags(opts ? view.code.slice(opts[0], opts[1]) : "", false);
    if (reportable(missing)) hits3.push({ offset: h.offset, length: h.length, key: "cookie", params: { missing: missing.join(", ") } });
  }
  for (const { offset, match } of regexHits(HEADER, view.code)) {
    const missing = missingFlags(view.lineText(offset, view.code), true);
    if (reportable(missing)) hits3.push({ offset, length: match[0].length, key: "set-cookie", params: { missing: missing.join(", ") } });
  }
  return hits3;
}
var cookieInsecure = {
  id: "cookie-insecure",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    return stateSides(cookieInsecure, { files: (p) => isCodePath2(p) && !isTestPath(p), hits: hitsOf17, severity: "warn" }, input);
  }
};

// ../packages/run-delta/src/rules/corsPermissive.ts
function enclosingObject(bare, offset) {
  let depth = 0;
  for (let i = offset - 1; i >= 0 && offset - i < 2e4; i--) {
    const ch = bare[i];
    if (ch === "}") depth++;
    else if (ch === "{") {
      if (depth === 0) {
        const close = matchClose(bare, i);
        return close < 0 ? void 0 : [i, close];
      }
      depth--;
    }
  }
  return void 0;
}
var REFLECTED = /:\s*true\b/;
function hitsOf18(view, open, credentials) {
  if (open.length === 0 || credentials.length === 0) return [...open];
  return open.map((h) => {
    const span = isCodePath2(view.path) ? enclosingObject(view.bare, h.offset) : [0, view.text.length];
    const withCredentials = span !== void 0 && credentials.some((c) => c.offset > span[0] && c.offset < span[1]);
    if (!withCredentials) return h;
    return { ...h, params: { credentials: 1, ...REFLECTED.test(h.key) ? { reflected: 1 } : {} } };
  });
}
var escalate = (fs) => fs.map((f) => f.params["credentials"] === 1 ? { ...f, severity: "error" } : f);
var corsPermissive = {
  id: "cors-permissive",
  version: 2,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    if ((input.registries.insecureConfig["cors-permissive"] ?? []).length === 0) return { before: [], after: [] };
    const out = stateSides(corsPermissive, {
      files: isSurfacePath,
      hits: (view) => {
        const open = insecureConfigHits(view, input, "cors-permissive");
        return open.length === 0 ? [] : hitsOf18(view, open, insecureConfigHits(view, input, "cors-credentials"));
      },
      severity: "warn"
    }, input);
    return { before: escalate(out.before), after: escalate(out.after) };
  }
};

// ../packages/run-delta/src/rules/cspPermissive.ts
var cspPermissive = configPatternRule({ id: "csp-permissive", severity: "warn", files: isSurfacePath });

// ../packages/run-delta/src/rules/debugEnabled.ts
var ENV_TABLE = /^\s*\[\[?\s*env\.([A-Za-z0-9_-]+)/gm;
var PROD_ENV = /^prod(uction)?$/i;
function inProdSection(view, hit) {
  if (!isWranglerPath(view.path)) return true;
  const tables = view.memo("wrangler:envTables", () => [...view.text.matchAll(ENV_TABLE)].map((m) => ({ offset: m.index, env: m[1] })));
  let env;
  for (const t of tables) {
    if (t.offset > hit.offset) break;
    env = t.env;
  }
  return env === void 0 || PROD_ENV.test(env);
}
var debugEnabled = configPatternRule({ id: "debug-enabled", severity: "warn", files: isProdConfigPath, keep: inProdSection });

// ../packages/run-delta/src/rules/infraSurfaceAdded.ts
var WRANGLER = /(?:^|[\s{,])"?(binding|pattern|route|custom_domain|class_name)"?\s*[:=]\s*"([^"\n]+)"/gm;
var WRANGLER_KIND = {
  binding: "binding",
  pattern: "worker-route",
  route: "worker-route",
  custom_domain: "worker-route",
  class_name: "durable-object"
};
var EXPOSE = /^[ \t]*EXPOSE[ \t]+([^\n#]+)/gim;
var PORTS_KEY = /^(\s*)ports\s*:\s*(\[[^\]\n]*\])?\s*$/;
var LIST_ITEM = /^(\s*)-\s*["']?([^"'\s#]+)["']?/;
var item = (offset, length, kind, name) => ({ offset, length, key: `${kind}:${name}`, params: { kind } });
var LONG_FIELD = /^\s*-?\s*(target|published|host_ip|protocol)\s*:\s*["']?([^"'\s#]+)["']?/;
function composePorts(view) {
  const hits3 = [];
  let indent = -1;
  let offset = 0;
  let long;
  const flushLong = () => {
    if (long?.fields["target"]) {
      const { target: target2, published } = long.fields;
      hits3.push(item(long.offset, long.length, "port", published ? `${published}:${target2}` : target2));
    }
    long = void 0;
  };
  for (const line of view.text.split("\n")) {
    const key = PORTS_KEY.exec(line);
    if (key) {
      flushLong();
      indent = key[2] ? -1 : key[1].length;
      for (const m of (key[2] ?? "").matchAll(/["']?([^"',\s[\]]+)["']?/g)) hits3.push(item(offset, line.length, "port", m[1]));
    } else if (indent >= 0) {
      const li = LIST_ITEM.exec(line);
      const field2 = LONG_FIELD.exec(line);
      if (li && li[1].length > indent && field2) {
        flushLong();
        long = { offset, length: line.length, fields: { [field2[1]]: field2[2] } };
      } else if (li && li[1].length > indent) {
        flushLong();
        hits3.push(item(offset, line.length, "port", li[2]));
      } else if (long && field2 && /^(\s*)/.exec(line)[1].length > indent) {
        long.fields[field2[1]] = field2[2];
      } else if (line.trim() !== "") {
        flushLong();
        indent = -1;
      }
    }
    offset += line.length + 1;
  }
  flushLong();
  return hits3;
}
function hitsOf19(view) {
  if (isWranglerPath(view.path)) {
    return regexHits(WRANGLER, view.text).map(({ offset, match }) => item(offset, match[0].length, WRANGLER_KIND[match[1]], match[2]));
  }
  if (isDockerfilePath(view.path)) {
    return regexHits(EXPOSE, view.text).flatMap(({ offset, match }) => match[1].trim().split(/\s+/).map((port) => item(offset, match[0].length, "port", port)));
  }
  return composePorts(view);
}
var infraSurfaceAdded = {
  id: "infra-surface-added",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    return stateSides(infraSurfaceAdded, {
      files: (p) => isWranglerPath(p) || isDockerfilePath(p) || isComposePath(p),
      hits: hitsOf19,
      severity: "warn",
      granularity: "file"
    }, input);
  }
};

// ../packages/run-delta/src/rules/installScriptAdded.ts
var LIFECYCLE = ["preinstall", "install", "postinstall", "prepare"];
var isManifest = (p) => /(^|\/)package\.json$/.test(p);
var HUSKY_ONLY = /^(?:npx\s+)?husky(?:\s+install)?(?:\s+[\w./-]+)?(?:\s*\|\|\s*true)?$/;
function hitsOf20(view) {
  let scripts;
  try {
    scripts = JSON.parse(view.text).scripts;
  } catch {
    return [];
  }
  if (typeof scripts !== "object" || scripts === null) return [];
  const hits3 = [];
  for (const name of LIFECYCLE) {
    const command = scripts[name];
    if (typeof command !== "string") continue;
    if (name === "prepare" && HUSKY_ONLY.test(command.trim())) continue;
    const offset = Math.max(0, view.text.indexOf(`"${name}"`));
    hits3.push({ offset, length: name.length + 2, key: name, params: { script: name } });
  }
  return hits3;
}
var installScriptAdded = {
  id: "install-script-added",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    return stateSides(installScriptAdded, { files: isManifest, hits: hitsOf20, severity: "warn", granularity: "file" }, input);
  }
};

// ../packages/run-delta/src/rules/methodWidened.ts
var methodWidened = {
  id: "method-widened",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const coverage = strideCoverageOf(input);
    const views2 = new Map(filePairs(input).map((p) => [p.path, p.after]));
    const after = routeDelta(input).widened.map((c) => {
      const view = views2.get(c.path);
      const rows = view ? strideRows(routeCoverage(view, c.route, coverage), coverage) : {};
      return heuristicFinding(
        ruleIdentity(methodWidened, "route", `${c.path}#${c.route.key}`, { members: [c.path] }),
        "warn",
        { route: c.route.key, from: c.from.join(", "), guards: c.route.guards.length, file: c.path, ...rows },
        [{ side: "after", path: c.sidePath, line: c.route.line, note: c.route.key }]
      );
    });
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/newUntrustedInput.ts
var newUntrustedInput = {
  id: "new-untrusted-input",
  version: 1,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const reg = taintRegistryOf(input);
    const after = [];
    for (const pair of filePairs(input)) {
      if (!pair.before || !pair.after || !isCodePath2(pair.path) || isTestPath(pair.path)) continue;
      const routes = pairRoutes(input, pair);
      const before = new Map(routes.before.map((r) => [r.key, r]));
      for (const route of routes.after) {
        const prev = before.get(route.key);
        if (!prev || route.kind === "middleware") continue;
        const had = new Set(routeInputs(pair.before, prev, reg).map((i) => i.entry));
        for (const i of routeInputs(pair.after, route, reg)) {
          if (had.has(i.entry)) continue;
          after.push(heuristicFinding(
            ruleIdentity(newUntrustedInput, "route", `${pair.path}#${route.key}#${i.entry}`, { members: [pair.path] }),
            "warn",
            { route: route.key, source: i.kind, call: i.entry, file: pair.path },
            [
              { side: "before", path: pair.before.sidePath, line: prev.line, note: prev.key },
              { side: "after", path: pair.after.sidePath, line: route.line, note: i.entry }
            ]
          ));
        }
      }
    }
    return { before: [], after };
  }
};

// ../packages/run-delta/src/rules/taintPath.ts
var SINK_SEVERITY = {
  "command-exec": "error",
  "dynamic-code": "error",
  "sql-raw": "error",
  "deserialization": "error"
};
var MAX_SNIPPET2 = 200;
function findings(view, side, reg) {
  const ordinals = new Ordinals();
  return taintPaths(view, reg).map((p) => {
    const callee = redact(p.sinkEntry);
    const primary = `${view.path}#${p.sink}#${p.source}`;
    const evidence = p.hops.map((h, i) => ({
      side,
      path: view.sidePath,
      line: view.lineAt(h.offset),
      snippet: squash(redact(view.lineText(h.offset))).slice(0, MAX_SNIPPET2),
      note: `${i + 1}. ${redact(h.note)}`
    }));
    return heuristicFinding(
      ruleIdentity(taintPath, "file", primary, { members: [view.path], snippet: callee, ordinal: ordinals.next(`${primary}\0${callee}`) }),
      SINK_SEVERITY[p.sink] ?? "warn",
      { file: view.path, sink: p.sink, source: p.source, call: callee, hops: p.hops.length, chain: p.hops.map((h) => redact(h.note)).join(" \u2192 ") },
      evidence
    );
  });
}
var taintPath = {
  id: "taint-path",
  version: 2,
  dimension: "security",
  reads: ["content"],
  derive(input) {
    const reg = taintRegistryOf(input);
    const out = { before: [], after: [] };
    for (const pair of filePairs(input)) {
      if (!isCodePath2(pair.path) || isTestPath(pair.path)) continue;
      if (pair.before) out.before.push(...findings(pair.before, "before", reg));
      if (pair.after) out.after.push(...findings(pair.after, "after", reg));
    }
    return out;
  }
};

// ../packages/run-delta/src/rules/tlsVerifyDisabled.ts
var tlsVerifyDisabled = configPatternRule({ id: "tls-verify-disabled", severity: "error", files: isSurfacePath });

// ../packages/run-delta/src/rules/workflowPermissive.ts
var workflowPermissive = configPatternRule({ id: "workflow-permissive", severity: "warn", files: isWorkflowPath });

// ../packages/run-delta/src/rules/index.ts
var BUILT_IN_RULES = [
  // security (C5), each finding tagged with its C5.7 STRIDE category (`registry/stride.ts`)
  ...[
    guardRemoved,
    guardWeakened,
    entryAdded,
    entryRemoved,
    capabilityAdded,
    weakCrypto,
    secretAdded,
    deltaConfigChanged,
    methodWidened,
    newUntrustedInput,
    taintPath,
    tlsVerifyDisabled,
    corsPermissive,
    cookieInsecure,
    cspPermissive,
    debugEnabled,
    workflowPermissive,
    containerRoot,
    infraSurfaceAdded,
    installScriptAdded
  ].map(withStride),
  // performance (C6.1)
  ioInLoop,
  syncIo,
  unboundedQuery,
  cacheBypass,
  nestedIteration,
  regexRedos,
  bundleWeight,
  renderHot,
  // quality: test integrity (C8.2)
  testDeleted,
  testSkipped,
  onlyAdded,
  assertionsReduced,
  matcherWeakened,
  suppressionAdded,
  timeoutRaised,
  snapshotUpdatedWithImpl,
  assertionEditedWithImpl,
  catchAllAdded,
  // quality: scope drift (C8.3)
  outOfScopeChange,
  commentedOutCode,
  longParameterList,
  layerBoundary,
  // ilities (C7)
  apiBreaking,
  apiAdded,
  ...factFindingRules,
  godFileGrowth,
  destructiveDdl,
  forcePush,
  rmRf,
  untestedChange,
  envVarAdded,
  envVarRemoved,
  enginesChanged,
  routeSchemaChanged,
  a11yViolation,
  catchSwallowed,
  floatingPromise,
  errorHandlingRemoved,
  timeoutRetryChanged,
  processExit,
  platformSpecificApi,
  nodeOnlyImport
];
var BUILT_IN_METRICS = [complexityMetric, todoMetric, anyCastMetric, couplingMetric, hotspotMetric, codeLinesMetric];

// ../packages/run-delta/src/registry/dimensions.ts
var ALL_DIMENSIONS = [
  "ilities.compatibility",
  "ilities.flexibility",
  "ilities.functional-suitability",
  "ilities.interaction-capability",
  "ilities.maintainability",
  "ilities.reliability",
  "ilities.safety",
  "performance",
  "quality",
  "security"
];
function defaultDimensionRegistry(registries = DEFAULT_REGISTRIES) {
  return { dimensions: ALL_DIMENSIONS, rules: BUILT_IN_RULES, metrics: BUILT_IN_METRICS, analyzers: ANALYZER_RULES, registries };
}

// ../packages/run-delta/src/dynamic/contract.ts
var DEFAULT_DYNAMIC_BUDGET_MS = 15 * 6e4;

// ../packages/run-delta/src/dynamic/significance.ts
var import_stats2 = require("@seanhogg/builderforce-memory/stats");
var import_retrieval5 = require("@seanhogg/builderforce-memory/retrieval");

// ../packages/run-delta/src/dynamic/sprt.ts
var import_stats3 = require("@seanhogg/builderforce-memory/stats");
var SPRT_P0 = 0.5;
var SPRT_P1 = 0.85;
var SPRT_ALPHA = 0.01;
var SPRT_BETA = 0.05;
var LOG_A = Math.log((1 - SPRT_BETA) / SPRT_ALPHA);
var LOG_B = Math.log(SPRT_BETA / (1 - SPRT_ALPHA));
var STEP_UP = Math.log(SPRT_P1 / SPRT_P0);
var STEP_DOWN = Math.log((1 - SPRT_P1) / (1 - SPRT_P0));
var SPRT_MIN_REJECT_PAIRS = Math.ceil(LOG_A / STEP_UP);

// ../packages/run-delta/src/engine/duplication.ts
var DUPLICATES_TOOL = ANALYZER_TOOLS.duplicates;
var BEFORE_LINEAGES = /* @__PURE__ */ new Set(["resolved", "persisting", "changed"]);
var AFTER_LINEAGES = /* @__PURE__ */ new Set(["introduced", "persisting", "changed", "present"]);
var emptySide = () => ({
  groups: 0,
  members: 0,
  byMatch: { exact: 0, near: 0, "same-name": 0 },
  cloneGroups: 0,
  unusedExports: 0,
  unusedFiles: 0
});
var paramNumber = (f, key) => {
  const v = f.params[key];
  return typeof v === "number" ? v : void 0;
};
function addTo(side, f) {
  switch (f.ruleId) {
    case DUPLICATE_KIND: {
      side.groups += 1;
      side.members += paramNumber(f, "members") ?? f.identity.members.length;
      const match = f.params.match;
      if (match === "exact" || match === "near" || match === "same-name") side.byMatch[match] += 1;
      break;
    }
    case "clone-group":
      side.cloneGroups += 1;
      break;
    case "unused-export":
      side.unusedExports += 1;
      break;
    case "unused-file":
      side.unusedFiles += 1;
      break;
    default:
      break;
  }
}
function memberRefs(f) {
  const at = f.evidence.filter((e) => e.side === "after");
  if (at.length === 0) return filesOf(f);
  return [...new Set(at.map((e) => e.line !== void 0 ? `${e.path}:${e.line}` : e.path))].sort();
}
var namedBy = (f, named2) => named2.size > 0 && (typeof f.params.name === "string" && named2.has(f.params.name) || filesOf(f).some((p) => named2.has(p)));
function duplicationCounts(delta, paths2, named2) {
  const wanted = paths2 ? new Set(paths2.map(sessionPath)) : void 0;
  const nameSet = new Set((named2 ?? []).map(sessionPath));
  const touching2 = (f) => !wanted || filesOf(f).some((p) => wanted.has(p));
  const out = {
    measured: false,
    before: emptySide(),
    after: emptySide(),
    scopeBefore: emptySide(),
    scopeAfter: emptySide(),
    survivors: []
  };
  out.measured = delta.dimensions.some((d) => d.measuredBy.some((m) => m.tool === DUPLICATES_TOOL && m.status === "ok"));
  for (const f of delta.dimensions.flatMap((d) => d.findings)) {
    const inScope2 = touching2(f);
    if (BEFORE_LINEAGES.has(f.lineage)) {
      addTo(out.before, f);
      if (inScope2) addTo(out.scopeBefore, f);
    }
    if (AFTER_LINEAGES.has(f.lineage)) {
      addTo(out.after, f);
      if (inScope2) addTo(out.scopeAfter, f);
      if (f.ruleId === DUPLICATE_KIND && (inScope2 || namedBy(f, nameSet))) {
        const name = f.params.name;
        out.survivors.push({
          match: String(f.params.match ?? "unknown"),
          ...name !== void 0 ? { name: String(name) } : {},
          members: memberRefs(f),
          lineage: f.lineage === "introduced" || f.lineage === "changed" ? f.lineage : "persisting",
          ...grewOf(f) ? { grew: true } : {}
        });
      }
    }
  }
  return out;
}

// ../packages/run-delta/src/session.ts
var SESSION_FINDINGS_LIMIT = 50;
var PENDING_PREFIX = "analyzer-pending:";
var SEVERITY_RANK2 = { error: 0, warn: 1, info: 2 };
var STATUS_RANK = { failed: 0, skipped: 1, pending: 2, ok: 3 };
var makesRuleBlock = (f, blocking) => isFresh(f) && f.severity === "error" && blocking.has(f.ruleId);
function toSessionFinding(f, blocking) {
  const at = f.evidence.find((e) => e.side === "after") ?? f.evidence[0];
  return {
    ruleId: f.ruleId,
    dimension: f.dimension,
    severity: f.severity,
    lineage: f.lineage,
    files: filesOf(f),
    ...at?.line !== void 0 ? { line: at.line } : {},
    ...at?.snippet !== void 0 ? { snippet: at.snippet } : {},
    params: f.params,
    blocking: makesRuleBlock(f, blocking),
    confidence: f.confidence,
    ...f.ruleId === DUPLICATE_KIND && grewOf(f) ? { grew: true } : {}
  };
}
function compareFindings(a, b) {
  return Number(b.blocking) - Number(a.blocking) || SEVERITY_RANK2[a.severity] - SEVERITY_RANK2[b.severity] || (0, import_knowledge61.compareStr)(a.files[0] ?? "", b.files[0] ?? "") || (a.line ?? 0) - (b.line ?? 0) || (0, import_knowledge61.compareStr)(a.ruleId, b.ruleId);
}
function analyzersOf(delta) {
  const byTool = /* @__PURE__ */ new Map();
  for (const row2 of delta.dimensions.flatMap((d) => d.measuredBy)) {
    const held = byTool.get(row2.tool);
    if (!held || (STATUS_RANK[row2.status] ?? 3) < (STATUS_RANK[held.status] ?? 3)) byTool.set(row2.tool, row2);
  }
  return [...byTool.values()].sort((a, b) => (0, import_knowledge61.compareStr)(a.tool, b.tool)).map((r) => ({ tool: r.tool, status: r.status, ...r.reason ? { reason: r.reason } : {} }));
}
function sessionReport(delta, opts = {}) {
  const limit = opts.limit ?? SESSION_FINDINGS_LIMIT;
  const wanted = opts.paths ? new Set(opts.paths.map(sessionPath)) : void 0;
  const blockingCodes2 = delta.blocking.filter((c) => !c.startsWith(PENDING_PREFIX));
  const blocking = new Set(blockingCodes2);
  const all = delta.dimensions.flatMap((d) => d.findings);
  const touching2 = (f) => !wanted || filesOf(f).some((p) => wanted.has(p));
  const counts = { introduced: 0, changed: 0, resolved: 0, persisting: 0 };
  for (const f of all) if (f.lineage !== "present" && touching2(f)) counts[f.lineage]++;
  const fresh = all.filter((f) => isFresh(f) && touching2(f)).map((f) => toSessionFinding(f, blocking)).sort(compareFindings);
  const changedFiles = delta.impact.changedFiles.filter((p) => !wanted || wanted.has(p));
  return {
    runId: delta.runId,
    ...opts.repoRoot ? { repoRoot: opts.repoRoot } : {},
    ...opts.baseCommit ? { baseCommit: opts.baseCommit } : {},
    headline: delta.headline,
    blocking: blockingCodes2,
    changedFiles,
    findings: fresh.slice(0, limit),
    truncated: fresh.length > limit,
    counts,
    analyzers: analyzersOf(delta),
    duplication: duplicationCounts(delta, opts.paths, opts.named)
  };
}

// ../packages/run-delta/src/staticSession.ts
var import_knowledge70 = require("@seanhogg/builderforce-memory/knowledge");
var EMPTY_FACTS = {
  manifestGeneration: "",
  merkleRoot: "",
  findings: [],
  imports: /* @__PURE__ */ new Map(),
  badges: /* @__PURE__ */ new Map(),
  meta: {}
};
var encoder3 = new TextEncoder();
function sideText(path, value) {
  if (value === null) return void 0;
  const text = normalizeEol(value);
  return { path, text, hash: (0, import_knowledge70.contentHash)(encoder3.encode(text)) };
}
async function report(files2, options) {
  options.signal?.throwIfAborted();
  const texts = { before: /* @__PURE__ */ new Map(), after: /* @__PURE__ */ new Map() };
  const changed = [];
  for (const file of files2) {
    if (file.before === file.after) continue;
    const before = sideText(file.path, file.before);
    const after = sideText(file.path, file.after);
    if (before?.hash === after?.hash) continue;
    if (before) texts.before.set(file.path, before);
    if (after) texts.after.set(file.path, after);
    changed.push({
      path: file.path,
      beforeHash: before?.hash,
      afterHash: after?.hash,
      attribution: before ? "run-modified-existing" : "run-authored",
      status: before ? after ? "modified" : "deleted" : "added"
    });
  }
  const { analyzers, ...rest } = defaultDimensionRegistry(options.registries);
  const tools = options.analyzerTools && new Set(options.analyzerTools);
  const registry = options.analyze ? { ...rest, analyzers: tools ? analyzers?.filter((row2) => tools.has(row2.tool)) : analyzers } : rest;
  const selected = options.ruleIds && new Set(options.ruleIds);
  const delta = await computeRunDelta(
    { runId: options.runId ?? "static-session", mode: "interactive", files: changed },
    selected ? { ...registry, rules: registry.rules.filter((rule) => selected.has(rule.id)), metrics: [] } : registry,
    {
      texts: async (side) => texts[side],
      facts: async () => EMPTY_FACTS,
      churn: async () => /* @__PURE__ */ new Map(),
      pastScores: async () => [],
      ...options.analyze ? { analyze: options.analyze } : {}
    }
  );
  options.signal?.throwIfAborted();
  return sessionReport(delta, options.analyze ? { paths: files2.map((f) => f.path), ...options.named ? { named: options.named } : {} } : {});
}
async function fileFindings(file, ruleIds) {
  if (!isJsPath(file.path) || isTestPath(file.path) || file.before === file.after) return [];
  return (await report([file], { ruleIds })).findings;
}

// ../packages/run-delta/src/analysis/duplicatesAnalyzer.ts
var import_knowledge71 = require("@seanhogg/builderforce-memory/knowledge");

// ../packages/code/src/duplicates/types.ts
var DETECTOR_VERSION = 8;

// ../packages/code/src/duplicates/bracketKinds.ts
var OBJECT_WORDS = /* @__PURE__ */ new Set([
  ...EXPRESSION_KEYWORDS,
  ...OPERATOR_KEYWORDS,
  "as",
  "satisfies",
  "keyof",
  "extends",
  "const",
  "let",
  "var",
  "import",
  "export"
]);

// ../packages/code/src/duplicates/jsxScan.ts
var JSX_PREV = /* @__PURE__ */ new Set([
  ...EXPRESSION_KEYWORDS,
  "default",
  "",
  "(",
  ",",
  "=",
  ":",
  "?",
  "=>",
  "&&",
  "||",
  "??",
  "{",
  "}",
  ";",
  "[",
  "!",
  ">",
  "&",
  "|"
]);

// ../packages/code/src/duplicates/units.ts
var MINIFIED_LINE_LENGTH = 500;
var MINIFIED = new RegExp(`[^\\n]{${MINIFIED_LINE_LENGTH + 1}}`);

// ../packages/run-delta/src/analysis/duplicatesAnalyzer.ts
var DUPLICATES_VERSION = `duplicates@${DETECTOR_VERSION}`;
var encoder4 = new TextEncoder();

// ../packages/agent-run/src/policy/guards/postEdit.ts
var EDIT_TOOLS = /* @__PURE__ */ new Set(["write_file", "edit_file"]);
var NOTE_ERRORS = 5;
function succeeded5(data) {
  return !(data && typeof data === "object" && data.ok === false);
}
var ANTI_PATTERN_MESSAGES = {
  "catch-swallowed": "Handle or propagate the error. Give a reason with // error-logging: for deliberate silence.",
  "commented-out-code": "Remove the commented-out code.",
  "long-parameter-list": "Group related parameters into a value object."
};
async function antiPatternOutcome(file) {
  const findings2 = await fileFindings(file, Object.keys(ANTI_PATTERN_MESSAGES));
  const errors = findings2.map((finding5) => ({
    line: finding5.line,
    ruleId: finding5.ruleId,
    message: ANTI_PATTERN_MESSAGES[finding5.ruleId]
  }));
  return errors.length ? { path: file.path, kind: "errors", errors } : null;
}
async function replacementOutcomes(call) {
  const outcomes = await Promise.all(editedFilesOf(call.name, call.args).map(async (file) => {
    if (file.after === void 0 || call.name === "edit_file" && file.before === void 0) return null;
    const outcome = await antiPatternOutcome({ path: file.path, before: file.before ?? null, after: file.after });
    if (call.name === "write_file" || !outcome) return outcome;
    return { ...outcome, errors: outcome.errors.map((error) => ({ ...error, line: void 0 })) };
  }));
  return outcomes.filter((outcome) => outcome !== null);
}
async function replacementVerdict(call) {
  const verdict = foldVerifyOutcomes(await replacementOutcomes(call));
  return verdict.ok ? null : verdict;
}
function isAntiPatternRule(ruleId) {
  return ruleId !== void 0 && Object.hasOwn(ANTI_PATTERN_MESSAGES, ruleId);
}
async function verifyContent(file, opts, call) {
  const { path, content, before } = file;
  const outcomes = opts.antiPatternsOnly ? [] : [{ path, ...checkFileContent(path, content) }];
  if (before === void 0) outcomes.push(...await replacementOutcomes(call));
  else {
    const antiPatterns = await antiPatternOutcome({ path, before, after: content });
    if (antiPatterns) outcomes.push(antiPatterns);
  }
  const result = foldVerifyOutcomes(outcomes);
  return result.checked.length || result.errors.length ? result : null;
}
function beforeEdit(committed, args) {
  const { old_string: old, new_string: replacement } = args;
  if (typeof old !== "string" || typeof replacement !== "string" || !replacement) return void 0;
  const offset = committed.indexOf(replacement);
  if (offset < 0 || offset !== committed.lastIndexOf(replacement)) return void 0;
  return committed.slice(0, offset) + old + committed.slice(offset + replacement.length);
}
async function verifyAfterEdit(call, data, opts = {}) {
  if (opts.bound === false || !EDIT_TOOLS.has(call.name) || !succeeded5(data)) return null;
  const path = typeof call.args.path === "string" ? call.args.path.trim() : "";
  if (!path || !isVerifiablePath(path)) return replacementVerdict(call);
  const content = call.name === "write_file" && typeof call.args.content === "string" ? call.args.content : opts.content ?? null;
  if (content !== null) {
    return verifyContent({ path, content, before: call.name === "write_file" ? null : beforeEdit(content, call.args) }, opts, call);
  }
  const committed = await opts.read?.(path).catch(() => null);
  if (committed == null) return replacementVerdict(call);
  const before = call.name === "write_file" ? null : beforeEdit(committed, call.args);
  return verifyContent({ path, content: committed, before }, opts, call);
}
function postEditNote(v) {
  const lines = v.errors.slice(0, NOTE_ERRORS).map((e) => `- ${e.path}${e.line ? `:${e.line}` : ""}${e.ruleId ? ` [${e.ruleId}]` : ""}: ${e.message}`);
  const more = v.errors.length > NOTE_ERRORS ? `
- \u2026and ${v.errors.length - NOTE_ERRORS} more` : "";
  return `Post-edit check FAILED (shell-free source/config policy) \u2014 fix this before building on it:
${lines.join("\n")}${more}`;
}
function withPostEditNote(data, v) {
  return v && !v.ok ? withAdvisory(data, postEditNote(v)) : data;
}

// ../packages/agent-run/src/policy/guards/ports.ts
function guardLeversOf(levers) {
  const on = new Set(levers);
  return {
    a3_progress_detector: on.has("a3_progress_detector"),
    d7_deterministic_handlers: on.has("d7_deterministic_handlers"),
    d1_verifier_cascade: on.has("d1_verifier_cascade"),
    d8_parallel_tool_calls: on.has("d8_parallel_tool_calls")
  };
}

// ../packages/agent-run/src/policy/guards/forced/briefs.ts
var PROGRESS_FORCED_LABEL = "loop.progress_forced";
function handOffBrief(reason, tool) {
  return `${reason} Call ${tool} NOW. summary = the research for the coders: everything you and any research sub-agents established that the change needs (files, functions, what they do today, decisions, traps). tasks = each one standalone: the files, the change, and how to know it is done. The coding agents start from exactly what you write here; they do not see this conversation.`;
}
function changeBrief(reason, askTool) {
  return `${reason} Make the change now with what you already know \u2014 the edit tools are the only ones offered this turn.` + (askTool ? ` If something genuinely blocks the change, call ${askTool} and say exactly what.` : "");
}
var handOffDueBrief = (tool) => handOffBrief(`ANALYSIS IS OVER. You have spent ${PLAN_TURN_BUDGET} turns analysing without changing anything.`, tool);
var changeDueBrief = (codeTurns, askTool) => changeBrief(`STOP READING. You have spent ${codeTurns} coding turns without changing anything.`, askTool);
var circlingReason = (n) => `YOU ARE CIRCLING. Your last ${n} calls were all answered from this run's read cache \u2014 you already have every one of those results, and re-reading them changes nothing.`;
var FINISH_RECORD_BRIEF = "You are FINISHING: make no more code changes and run nothing. Before your final report, file a ticket for EVERY item the person asked for that is still open (with the ticket tools offered on this turn), and update the status of the tickets you worked on. Then write the final report: what is done, and which ticket tracks each item that is not.";
var FINISH_FINAL_BRIEF = "Write your final report now: what is done, and which ticket tracks each requested item that is still open.";
var DEFERRED_ENDS_PLANNING = "The run kept reading through its progress checks without handing off \u2014 analysis ends here and the coding role makes the change.";
var DEFERRED_ENDS_PLANNING_STEERED = "The run kept reading through its progress checks without handing off \u2014 analysis ends here and the coding role takes the next turn.";

// ../packages/agent-run/src/policy/guards/forced/turns.ts
function report2(env, event) {
  env.ctx.state.model = reduceRunPolicy(env.ctx.state.model, event);
}
function specOf(env, name) {
  return env.ctx.tools.find((t) => t.function.name === name);
}
var budgeted = (env) => env.bind.facts.budgeted();
var askToolIf = (env, allowed) => allowed ? env.opts.askTool : null;
function endPlanning(env, step, why) {
  report2(env, { type: "plan_budget_spent" });
  env.note("loop.plan_budget_spent", { step, planTurns: env.ctx.state.model.planTurns }, why);
}
function changeToolsOf(env, selected, canAsk) {
  const change = new Set(env.ctx.policy.codeChangeTools ?? []);
  const tools = selected.filter((t) => change.has(t.function.name) || canAsk && t.function.name === env.opts.askTool);
  return tools.some((t) => change.has(t.function.name)) ? tools : null;
}
function planBudgetTurn(env, step) {
  const model = env.ctx.state.model;
  if (!handOffDue(model) || !budgeted(env)) return null;
  const handOff2 = specOf(env, env.opts.handOffTool);
  const canAsk = env.bind.facts.canAskUser();
  if (model.handOffForced || !canAsk || !handOff2) {
    endPlanning(env, step, canAsk ? "The forced hand-off turn did not hand off \u2014 analysis ends here and the coding role takes the next turn." : "Analysis budget spent where hand_off cannot be offered \u2014 analysis ends here and the coding role takes the next turn.");
    return null;
  }
  report2(env, { type: "hand_off_forced" });
  env.note("loop.hand_off_due", { step, planTurns: model.planTurns }, `${model.planTurns} analysis turn(s) with no change and no hand-off \u2014 this turn offers hand_off alone and requires the call.`);
  return { tools: [handOff2], toolChoice: "required", brief: handOffDueBrief(env.opts.handOffTool) };
}
function forcedProgressTurn(env, selected, reason, opts = {}) {
  const model = env.ctx.state.model;
  const handOff2 = specOf(env, env.opts.handOffTool);
  if (!opts.changeOnly && handOff2 && offersHandOff(model) && env.bind.facts.canAskUser() && !model.handOffForced) {
    report2(env, { type: "hand_off_forced" });
    return { forced: "hand_off", turn: { tools: [handOff2], toolChoice: "required", brief: handOffBrief(reason, env.opts.handOffTool) } };
  }
  if (env.bind.facts.codeChanged()) return null;
  const canAsk = env.bind.facts.canAskUser() && !opts.noAsk;
  const tools = changeToolsOf(env, selected.filter((t) => t.function.name !== env.opts.handOffTool), canAsk);
  if (!tools) return null;
  if (offersHandOff(model)) {
    if (opts.endsPlanning) endPlanning(env, opts.endsPlanning.step, opts.endsPlanning.why);
    else report2(env, { type: "plan_budget_spent" });
  }
  report2(env, { type: "change_forced" });
  return { forced: "change", turn: { tools, toolChoice: "required", brief: changeBrief(reason, askToolIf(env, canAsk)) } };
}
function changeBudgetTurn(env, step, selected) {
  const budget = env.ctx.policy.skipVerifyStage ? QUICK_CHANGE_TURN_BUDGET : PLAN_TURN_BUDGET;
  const model = env.ctx.state.model;
  if (!changeDue(model, env.bind.facts.progressed(), budget) || !budgeted(env)) return null;
  const canAsk = env.bind.facts.canAskUser();
  const tools = changeToolsOf(env, selected, canAsk);
  if (!tools) return null;
  report2(env, { type: "change_forced" });
  env.note("loop.change_due", { step, codeTurns: model.codeTurns }, `${model.codeTurns} coding turn(s) with no change and no hand-off \u2014 this turn offers the change tools alone and requires a call.`);
  return { tools, toolChoice: "required", brief: changeDueBrief(model.codeTurns, askToolIf(env, canAsk)) };
}
function noProgressTurn(env, step, selected, cache3) {
  if (!budgeted(env) || env.bind.facts.progressed() || env.ctx.state.model.phase === "verify" || !cache3.due()) return null;
  const n = cache3.count;
  const out = forcedProgressTurn(env, selected, circlingReason(n));
  if (!out) return null;
  cache3.consume();
  env.note("loop.no_progress", { step, streak: n, forced: out.forced }, `${n} consecutive call(s) answered from the read cache \u2014 this turn offers ${out.forced === "hand_off" ? "hand_off alone" : "the change tools alone"} and requires a call.`);
  return out.turn;
}

// ../packages/agent-run/src/policy/guards/forced/ladder.ts
var FORCED_MENU = {
  hand_off: "hand_off alone",
  change: "the change tools alone"
};
var ForcedLadder = class {
  constructor(state, steer, bind, opts) {
    this.state = state;
    this.steer = steer;
    this.bind = bind;
    this.opts = opts;
  }
  state;
  steer;
  bind;
  opts;
  /** The run is FINISHING: a finish turn was decided. Never cleared for the rest of the run, so no delivery gate sends its report back for more work. */
  get finishing() {
    return this.state.finishing === true;
  }
  /**
   * A trip an escalation or a finish waits on a later turn's menu for. The detector's second note says the run moved to a
   * stronger model, and a finish's note is its no-tools turn's brief: neither is shown twice, so the steer is cleared.
   */
  hold(action) {
    this.steer(void 0);
    this.state.due = action;
  }
  takeDue() {
    const due = this.state.due ?? null;
    delete this.state.due;
    return due;
  }
  /** 'record' (the obligation tools again), 'final' (no tools — the report), or null when the run is not finishing that way. */
  takeFinishingTurn() {
    if (this.state.recordLeft === void 0) return null;
    if (this.state.recordLeft > 0) {
      this.state.recordLeft -= 1;
      return "record";
    }
    delete this.state.recordLeft;
    return "final";
  }
  /** The obligation tools of the work-linking directive that the catalog holds — never a write or exec tool. */
  obligationTools(ctx) {
    const names = new Set(this.bind.facts.obligationTools());
    return names.size === 0 ? [] : ctx.tools.filter((t) => names.has(t.function.name));
  }
  /** THE one place a finish turn is made: the run is finishing from here on. */
  finishTurn(tools, brief) {
    this.state.finishing = true;
    return { tools, brief, finishing: true, ...tools.length === 0 ? { final: true } : {} };
  }
  finishingTurn(ctx) {
    const finishing = this.takeFinishingTurn();
    if (!finishing) return null;
    this.takeDue();
    const tools = finishing === "record" ? this.obligationTools(ctx) : [];
    return this.finishTurn(tools, tools.length > 0 ? FINISH_RECORD_BRIEF : FINISH_FINAL_BRIEF);
  }
  /**
   * The forced turn an escalation or finish decides, called after selection with this turn's tools. Null for an ordinary
   * turn — and when the trip cannot be forced here, in which case its note opens the turn instead.
   */
  guardTurn(env, step, selected) {
    const due = this.takeDue();
    if (!due) return null;
    if (due.kind === "finish") {
      const deferred = due.verified ? null : this.deferredFinishTurn(env, step, selected, due);
      if (deferred === "steered") return null;
      if (deferred) return deferred;
      const tools = this.obligationTools(env.ctx);
      this.trace(env.note, step, due, "finish", tools.length);
      if (tools.length === 0) return this.finishTurn([], due.note);
      this.state.recordLeft = Math.max(0, this.opts.recordTurns - 1);
      return this.finishTurn(tools, `${due.note}

${FINISH_RECORD_BRIEF}`);
    }
    const advice = `PROGRESS CHECK ${due.trip}: ${progressAdvice(due.signal)}`;
    const out = budgeted(env) ? forcedProgressTurn(env, selected, advice) : null;
    if (!out) {
      this.steer(advice);
      return null;
    }
    this.trace(env.note, step, due, out.forced);
    return out.turn;
  }
  /**
   * A change request that has not changed anything is not ended while the run can still DO the work: once per run, the
   * unverified finish becomes a forced change turn instead — the change tools alone, with NO question tool. A planner's analysis
   * ends there (the coding role takes the turn). When this turn's menu has no change tool to force while still planning,
   * planning ends and the run is steered instead ('steered'), so the NEXT turn selects as `code`. Null: the finish stands.
   */
  deferredFinishTurn(env, step, selected, due) {
    if (!budgeted(env) || this.bind.facts.progressed() || this.state.deferred) return null;
    const advice = `PROGRESS CHECK ${due.trip}: ${progressAdvice(due.signal)}`;
    const planning = offersHandOff(env.ctx.state.model);
    const out = forcedProgressTurn(env, selected, advice, { changeOnly: true, noAsk: true, endsPlanning: { step, why: DEFERRED_ENDS_PLANNING } });
    if (out) {
      this.state.deferred = true;
      this.trace(env.note, step, due, out.forced, 0, this.opts.reportBlocker);
      if (this.opts.reportBlocker) return {
        ...out.turn,
        tools: [...out.turn.tools, REPORT_BLOCKER_TOOL],
        brief: `${advice} Make the requested change with what you already know. ${BLOCKER_BRIEF}`
      };
      return out.turn;
    }
    if (!planning) return null;
    endPlanning(env, step, DEFERRED_ENDS_PLANNING_STEERED);
    this.state.deferred = true;
    this.steer(advice);
    return "steered";
  }
  trace(note, step, due, forced, recordTools = 0, reportBlocker = false) {
    const why = due.kind === "finish" && due.verified ? "the change is made and verified" : "the run is not converging";
    const head = `progress check ${due.trip} (${due.signal.kind})`;
    note(
      PROGRESS_FORCED_LABEL,
      { step, trip: due.trip, signal: due.signal.kind, forced, ...recordTools > 0 ? { recordTools } : {} },
      forced !== "finish" ? `${head} \u2014 this turn offers ${reportBlocker ? "the change tools and a blocker report" : FORCED_MENU[forced]} and requires a call.` : recordTools > 0 ? `${head} \u2014 ${why}: this turn offers only the ${recordTools} ticket tool(s) to record what is still open, and the run writes its final report.` : `${head} \u2014 ${why}: this turn offers no tools and the run writes its final report.`
    );
  }
  /** Decide one turn: the policy's selection (the hand-off tool leaves it once planning closes) and the forced turn, when a rule forced one. */
  async decide(env, step, select, cache3) {
    const finishing = this.finishingTurn(env.ctx);
    const handOffTurn = finishing ? null : planBudgetTurn(env, step);
    const ranked2 = await select();
    const selected = offersHandOff(env.ctx.state.model) ? ranked2 : ranked2.filter((t) => t.function.name !== this.opts.handOffTool);
    const turn = finishing ?? handOffTurn ?? changeBudgetTurn(env, step, selected) ?? noProgressTurn(env, step, selected, cache3) ?? this.guardTurn(env, step, selected);
    return { selected, turn };
  }
};
async function ladderTurn(ladder, ctx, env, onEvent) {
  const rows = [];
  const note = (tool, detail, result) => {
    rows.push({ tool, detail, result });
  };
  const { selected, turn } = await ladder.decide({ ctx, bind: ladder.bind, opts: ladder.opts, note }, ctx.step, env.select, env.cache);
  for (const row2 of rows) await onEvent?.(row2, { step: ctx.step });
  return { selected, ...turn ? { menu: menuOf(turn) } : {} };
}
function menuOf(turn) {
  return { tools: turn.tools, ...turn.toolChoice ? { toolChoice: turn.toolChoice } : {}, tail: [turn.brief], ...turn.final ? { final: true } : {} };
}

// ../packages/agent-run/src/policy/guards/index.ts
var QUESTION_TOOL_ROUNDS = 6;
var ANSWER_DUE_NOTE = "Answer the question now using the evidence collected. State what could not be established. Do not call more tools.";
var RunGuards = class {
  constructor(levers, resume, ports = {}, question = false) {
    this.question = question;
    this.levers = levers;
    this.answerTurns = resume?.answerTurns ?? 0;
    this.cascade = new CascadeSession(!!levers.d1_verifier_cascade, resume?.cascade, {
      shouldSkipWeakAttempt: ports.cascade?.shouldSkipWeakAttempt ? (f) => ports.cascade.shouldSkipWeakAttempt({ actionType: f.actionType, priorWeakPassRate: f.priorWeakPassRate }) : void 0,
      weakPassRate: ports.cascade?.weakPassRate,
      escalateThinkLevel: ports.cascade?.escalateThinkLevel,
      defaultThinkLevel: ports.cascade?.defaultThinkLevel,
      recordOutcome: ports.cascade?.recordOutcome ? (row2) => ports.cascade.recordOutcome({ ...row2, features: row2.features }) : void 0
    });
    const bind = ports.progress;
    this.bind = bind;
    this.progress = levers.a3_progress_detector ? new ProgressDetector(resume?.progress, {
      isReadOnly: bind?.isReadOnly ?? ((tool) => isReadOnlyCloudTool(tool)),
      isBookkeeping: isProgressBookkeeping,
      ...bind?.isUnscopedMutation ? { isUnscopedMutation: bind.isUnscopedMutation } : {},
      ...bind?.isPlatformProgress ? { isPlatformProgress: bind.isPlatformProgress } : {},
      ...bind?.expectsChange ? { expectsChange: bind.expectsChange } : {}
    }) : null;
    this.forced = bind?.turns ? new ForcedLadder({ ...resume?.forced }, (note) => this.progress?.setSteer(note), bind, bind.turns) : null;
    this.postEdit = !!levers.d7_deterministic_handlers;
    this.finishDue = resume?.finishDue === true;
    this.blockerTurn = resume?.blockerTurn;
    this.resumedFinishing = resume?.forced?.finishing === true;
    this.checksNote = resume?.checksNote ?? "";
    this.escalations = resume?.escalations ?? 0;
  }
  question;
  answerTurns;
  cascade;
  progress;
  /** A surface's forced-turn ladder (`GuardPorts.progress.turns`); null ⇒ A3's trips keep their generic handling. */
  forced;
  bind;
  /** The saved state said the run was finishing (read before any ladder is bound: a resumed tick asks for its tail first). */
  resumedFinishing;
  postEdit;
  levers;
  /** A3's `finish`: the next turn offers no tools — the run's final report. */
  finishDue;
  blockerTurn;
  /** This turn's post-edit verdicts — the D1 code unit's verifier. */
  turnEdits = [];
  /** D7: the sandbox checks' failures from the last turn, for the next turn's tail. */
  checksNote = "";
  /** Moves UP the tier ladder this run (D1's failed verdicts, A3's second trip) — §8.2. */
  escalations;
  /** The volatile-tail sections this turn carries (empty strings drop out). */
  tailSections() {
    return [
      this.finishDue && this.answerTurns >= QUESTION_TOOL_ROUNDS ? ANSWER_DUE_NOTE : "",
      this.finishing || this.resumedFinishing ? "" : this.progress?.steerNote() ?? "",
      this.cascade.steerNote(),
      this.checksNote
    ];
  }
  /** The forced-turn ladder's decision for this step, or nothing when none is bound. */
  async forcedTurn(ctx, env, ports) {
    if (this.forced) return ladderTurn(this.forced, ctx, env, ports.onEvent);
    if (!this.finishDue || this.blockerTurn !== "due" || !ports.unverifiedChangeTools) return void 0;
    this.blockerTurn = "spent";
    const selected = await env.select();
    const edits = selected.filter((tool) => ports.unverifiedChangeTools?.includes(tool.function.name));
    if (ctx.state.writtenPaths.length > 0 || !edits.length) return { selected };
    this.finishDue = false;
    this.progress?.setSteer(void 0);
    return {
      selected,
      menu: { tools: [...edits, REPORT_BLOCKER_TOOL], toolChoice: "required", tail: [`Make the smallest useful requested edit now. ${BLOCKER_BRIEF}`] }
    };
  }
  /** A finish turn was decided: sticky for the rest of the run. */
  get finishing() {
    return this.forced?.finishing === true;
  }
  /** D1: the reasoning levers for a turn, raised while a unit is escalated. */
  reasoning(base) {
    return this.cascade.execParams(base);
  }
  /** D1 + D2: the first tick's starting model (weak-first unless the router says skip). */
  seedModel(state, a) {
    return this.cascade.seed(state, a);
  }
  /** What the guards persist across a step boundary (the contract's `LoopGuardState`). */
  snapshot() {
    return {
      ...this.answerTurns ? { answerTurns: this.answerTurns } : {},
      ...this.progress ? { progress: this.progress.snapshot() } : {},
      // The cascade's seed facts serve A3's escalation too; with both levers off nothing persists.
      ...this.cascade.on || this.progress ? { cascade: this.cascade.snapshot() } : {},
      ...this.finishDue ? { finishDue: true } : {},
      ...this.blockerTurn ? { blockerTurn: this.blockerTurn } : {},
      ...this.forced && Object.keys(this.forced.state).length > 0 ? { forced: { ...this.forced.state } } : {},
      ...this.checksNote ? { checksNote: this.checksNote } : {},
      ...this.escalations ? { escalations: this.escalations } : {}
    };
  }
  /** Whether a call only reads (D8): the kernel's `isReadOnly` port. */
  isReadOnly(name) {
    return this.levers.d8_parallel_tool_calls ? isReadOnlyCloudTool(name) : false;
  }
  /**
   * D7: check an edit the moment it lands; only a failure reaches the model, as one
   * note on that tool result. The verdict also feeds the D1 code unit's verifier.
   */
  async checkEdit(call, data, ports) {
    if (!this.postEdit && !this.cascade.on && !ports.antiPatternAdvisories) return data;
    const verdict = await verifyAfterEdit(call, data, {
      read: ports.read,
      bound: ports.bound,
      antiPatternsOnly: !this.postEdit && !this.cascade.on
    });
    if (!verdict) return data;
    const advisories = verdict.errors.filter((error) => isAntiPatternRule(error.ruleId));
    const verifierErrors = verdict.errors.filter((error) => !isAntiPatternRule(error.ruleId));
    if (this.postEdit || this.cascade.on) this.turnEdits.push({ ...verdict, errors: verifierErrors, ok: verifierErrors.length === 0 });
    if (this.postEdit) return withPostEditNote(data, verdict);
    if (!ports.antiPatternAdvisories) return data;
    return withPostEditNote(data, { ...verdict, errors: advisories, ok: advisories.length === 0 });
  }
  /**
   * D1: fold a finish attempt's gate verdict into the cascade; returns the block the
   * kernel reads. The finish hook calls this after its own gates.
   */
  async finish(verdict, step, ports) {
    if (!this.cascade.on) return verdict.block;
    const v = verdict.block ? { passed: false, verifier: `finish_gates:${verdict.reason ?? "blocked"}`, reason: verdict.block, inconclusive: verdict.reason === "branch_ci_pending" || verdict.reason === "children_running" || verdict.reason === LINKED_WORK_OPEN } : { passed: true, verifier: "finish_gates" };
    await this.judge("finish", v, step, ports);
    return verdict.block;
  }
  /** The turn ended: fold the turn's edits into the cascade and trip A3 if stuck. */
  async endTurn(step, ports) {
    this.checksNote = "";
    if (this.question && ++this.answerTurns >= QUESTION_TOOL_ROUNDS) {
      this.finishDue = true;
      await this.record(ports, { tool: "answer_due", detail: { turns: this.answerTurns }, result: ANSWER_DUE_NOTE }, step);
      return;
    }
    if (this.turnEdits.length > 0) {
      const errors = this.turnEdits.flatMap((v) => v.errors);
      this.turnEdits = [];
      const staticVerdict = errors.length ? { passed: false, verifier: "changed_files", reason: errors.slice(0, 5).map((e) => `${e.path}${e.line ? `:${e.line}` : ""} ${e.message}`).join("; ") } : { passed: true, verifier: "changed_files" };
      const checks = ports.checks ? await ports.checks().catch(() => null) : null;
      if (checks?.steer && this.postEdit) this.checksNote = checks.steer;
      const verdict = checks && !checks.passed && staticVerdict.passed ? { passed: false, verifier: checks.verifier, ...checks.reason ? { reason: checks.reason } : {} } : staticVerdict;
      await this.judge("code_edit", verdict, step, ports);
    }
    this.cascade.endTurn();
    for (const report3 of this.bind?.childReports?.() ?? []) this.progress?.observeChildReport(report3);
    const action = this.progress?.endTurn();
    if (action) await this.onTrip(action, ports, step);
  }
  /** Leave a row on the run's timeline. A surface that binds the forced-turn ladder is told the step as well. */
  async record(ports, row2, step) {
    if (this.forced) await ports.onEvent?.(row2, { step });
    else await ports.onEvent?.(row2);
  }
  async judge(kind, verdict, step, ports) {
    const model = ports.model;
    if (!model) return;
    const before = model.get();
    const features = ports.features?.(step, void 0) ?? { actionType: "other" };
    const after = await this.cascade.verdict(before, kind, verdict, {
      ladder: ports.ladder?.() ?? ports.cascade?.ladder ?? { candidates: [], rankOf: () => 1 },
      attemptModel: ports.resolvedModel?.(),
      features: { actionType: this.cascade.featuresActionType(features.actionType ?? "other") }
    });
    if (after === before) return;
    model.set(after);
    if (!verdict.passed) this.escalations += 1;
    await this.record(ports, {
      tool: "model.escalated",
      detail: { step, unit: kind, verifier: verdict.verifier, passed: verdict.passed, from: before.model ?? ports.resolvedModel?.() ?? null, to: after.model ?? null },
      result: verdict.passed ? `${kind} passed \u2014 back to ${after.model}` : `${kind} failed ${verdict.verifier} \u2014 escalated to ${after.model}`
    }, step);
  }
  async onTrip(action, ports, step) {
    let outcome = action.kind;
    if (action.kind !== "advisory" && this.forced) {
      if (action.kind === "escalate" || action.kind === "finish") this.forced.hold(action);
      const s2 = progressTraceStep(action);
      await this.record(ports, { tool: s2.label, detail: s2.args, result: s2.result }, step);
      return;
    }
    if (action.kind === "advisory") {
      this.progress?.setSteer(action.note);
      const s2 = progressTraceStep(action);
      await this.record(ports, { tool: s2.label, detail: s2.args, result: s2.result }, step);
      return;
    }
    if (action.kind === "escalate") {
      const model = ports.model;
      const ladder = ports.ladder?.() ?? ports.cascade?.ladder;
      const next = model && ladder ? this.cascade.escalate(model.get(), ladder, ports.resolvedModel?.()) : null;
      if (next && model) {
        model.set(next);
        this.escalations += 1;
      } else {
        this.progress?.setSteer(progressSteerNote(action.signal, action.trip, false));
        outcome = "steer";
      }
    } else if (action.kind === "finish") {
      this.finishDue = true;
      if (!action.verified && ports.unverifiedChangeTools && !this.blockerTurn) this.blockerTurn = "due";
    }
    const s = progressTraceStep(action, {
      outcome,
      detail: { trip: action.trip, signal: action.signal, outcome, model: ports.model?.get().model ?? null }
    });
    await this.record(ports, { tool: s.label, detail: s.args, result: s.result }, step);
  }
  /** A3's `finish`: whether the next turn is the run's final report (no tools). A peek — {@link finalTurnDone} spends it. */
  get finalTurnDue() {
    return this.finishDue;
  }
  /** The final turn was answered: the finish is spent. */
  finalTurnDone() {
    this.finishDue = false;
  }
  /** A3: what the turn said, judged against what its calls did (WS8p). */
  noteTurnText(text) {
    this.progress?.noteTurnText(text);
  }
  /** A3: every dispatched call is observed by the progress detector (when on). */
  observe(call, result, isError) {
    if (result && typeof result === "object" && result.control) return;
    this.progress?.observe(call.name, call.args, { data: result, ...isError ? { isError: true } : {} });
  }
};
var sessions = /* @__PURE__ */ new WeakMap();
function sessionOf(ctx, ports) {
  let s = sessions.get(ctx.state);
  if (!s) {
    const question = !ctx.state.specValidation && hasExplicitQuestionIntent(classifyRequest(ctx.task.request ?? ctx.task.prompt));
    s = new RunGuards(guardLeversOf(ctx.policy.levers), ctx.state.guards, ports, question);
    sessions.set(ctx.state, s);
    ctx.state.guards = s.snapshot();
  }
  return s;
}
function portsOf(ctx, ports) {
  const state = ctx.state;
  const ladder = ports.ladder?.() ?? ports.cascade?.ladder;
  return {
    ...ports,
    ...!ports.model && ladder ? { model: { get: () => state.model, set: (next) => {
      state.model = next;
    } } } : {},
    ...ports.features ? { features: (step) => ports.features(step, state) } : {}
  };
}
function createGuardsHook(surfacePorts = {}) {
  return {
    async observe(ctx, call, result, isError) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      const noted2 = await g.checkEdit(call, result, ports);
      g.observe(call, result, isError);
      ctx.state.guards = g.snapshot();
      return noted2 !== result ? { data: noted2 } : void 0;
    },
    async endTurn(ctx, content) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      g.noteTurnText(ctx.ports.delivery?.judged?.(content) ?? content);
      await g.endTurn(ctx.step, ports);
      ctx.state.guards = g.snapshot();
    },
    async forcedTurn(ctx, env) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      const decided = await g.forcedTurn(ctx, env, ports);
      ctx.state.guards = g.snapshot();
      return decided;
    },
    isFinishing(ctx) {
      return sessionOf(ctx, portsOf(ctx, surfacePorts)).finishing;
    },
    isReadOnly(ctx, name) {
      const ports = portsOf(ctx, surfacePorts);
      return sessionOf(ctx, ports).isReadOnly(name);
    },
    finalTurn(ctx) {
      const ports = portsOf(ctx, surfacePorts);
      return sessionOf(ctx, ports).finalTurnDue;
    },
    finalTurnDone(ctx) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      g.finalTurnDone();
      ctx.state.guards = g.snapshot();
    },
    async seed(ctx) {
      const ports = portsOf(ctx, surfacePorts);
      const ladder = ports.ladder?.() ?? ports.cascade?.ladder;
      if (!ladder) return void 0;
      const seeded = await sessionOf(ctx, ports).seedModel(ctx.state.model, {
        strict: ctx.policy.modelStart?.strict === true,
        ladder,
        features: ports.features?.(0) ?? { actionType: "other", role: ctx.policy.role, promptTokens: 0, toolCount: ctx.tools.length, turnIndex: 0 }
      });
      ctx.state.guards = sessionOf(ctx, ports).snapshot();
      return seeded;
    },
    reasoning(ctx) {
      const ports = portsOf(ctx, surfacePorts);
      return sessionOf(ctx, ports).reasoning(void 0);
    },
    async finish(ctx, verdict) {
      const ports = portsOf(ctx, surfacePorts);
      const g = sessionOf(ctx, ports);
      const block = await g.finish(verdict, ctx.step, ports);
      ctx.state.guards = g.snapshot();
      return block;
    }
  };
}
var guardsHook = createGuardsHook();

// ../packages/agent-run/src/policy/verify/sandboxVerify.ts
var MAX_VERIFY_COMMANDS = 3;
var VERIFY_BUDGET_MS = 9 * 6e4;
var MIN_COMMAND_MS = 3e4;
var DID_NOT_FINISH = 124;
async function readPackageScripts(sandbox) {
  const content = await sandbox.read("package.json").catch((error) => {
    sandbox.onError?.("read", error);
    return null;
  });
  if (content === null) return null;
  try {
    const scripts = JSON.parse(content).scripts;
    if (!scripts || typeof scripts !== "object" || Array.isArray(scripts)) return null;
    return Object.fromEntries(Object.entries(scripts).filter((e) => typeof e[1] === "string"));
  } catch {
    return null;
  }
}
async function detectRunner2(sandbox) {
  const atRoot = async (name) => {
    const listed = await sandbox.list(name).catch((error) => {
      sandbox.onError?.("list", error);
      return [];
    });
    return (listed ?? []).includes(name);
  };
  if (await atRoot("pnpm-lock.yaml")) return "pnpm";
  if (await atRoot("yarn.lock")) return "yarn";
  return "npm";
}
async function runSandboxVerify(sandbox, shell, now = Date.now) {
  const [packageScripts, runner] = await Promise.all([readPackageScripts(sandbox), detectRunner2(sandbox)]);
  const plan = planInRunVerify({ surface: "sandbox", packageScripts, runner });
  const results = [];
  const deadline = now() + VERIFY_BUDGET_MS;
  for (const command of plan.commands.slice(0, MAX_VERIFY_COMMANDS)) {
    const left = deadline - now();
    if (left < MIN_COMMAND_MS) {
      results.push({ command, exitCode: DID_NOT_FINISH });
      continue;
    }
    const r = await shell.runFor(command, left);
    results.push({ command, exitCode: typeof r.exitCode === "number" ? r.exitCode : 1 });
  }
  return { packageScripts, runner, results };
}

// ../packages/agent-run/src/policy/verify/recordVerifyEvents.ts
function recordVerifyEvents(outcome) {
  return {
    started: { type: "verify_started" },
    completed: {
      tool: "in_run_verify",
      category: "tool",
      detail: {
        surface: outcome.surface,
        kind: outcome.kind,
        ...outcome.reason ? { reason: outcome.reason } : {},
        commands: outcome.commands,
        failedCommands: outcome.failedCommands,
        mayFinish: outcome.mayFinish
      },
      result: describeVerifyOutcome(outcome)
    }
  };
}

// ../packages/agent-run/src/policy/verify/nativeChecks.ts
var SCRIPTS = new Set(IN_RUN_VERIFY_SCRIPT_NAMES);
function scriptOf(value) {
  if (typeof value !== "string") return void 0;
  const match = /^(npm|pnpm|yarn)[ \t]+(?:(run)[ \t]+)?([a-z-]+)$/.exec(value.trim());
  if (!match) return void 0;
  const script = match[3];
  if (!script || !SCRIPTS.has(script) || match[1] === "npm" && !match[2] && script !== "test") return void 0;
  return script === "test" ? "test" : "typecheck";
}
function exitCodeOf(value) {
  if (typeof value !== "object" || !value) return void 0;
  const exitCode = value.exitCode;
  return typeof exitCode === "number" && Number.isInteger(exitCode) ? exitCode : void 0;
}
var nativeChecks = {
  observe({ state }, call, result, meta, succeeded6) {
    const family = candidateToolNames(call.name, call.args);
    if (!family.includes("run_command")) {
      if (succeeded6 && family.some((name) => name === "write_file" || name === "spawn_agent")) delete state.nativeChecks;
      return;
    }
    const check2 = scriptOf(call.args.command);
    const directory = call.args.cwd ?? call.args.workdir;
    const code = exitCodeOf(meta?.details) ?? exitCodeOf(result);
    if (check2 && code !== void 0 && (succeeded6 || code !== 0) && directory === void 0 && call.args.background !== true) {
      (state.nativeChecks ??= {})[check2] = code;
    } else if ((succeeded6 || code !== void 0) && !isReadOnlyShellCall("run_command", call.args)) {
      delete state.nativeChecks;
    }
  },
  recorded({ state }) {
    const results = Object.values(state.nativeChecks ?? {});
    return results.length ? results.every((code) => code === 0) : void 0;
  }
};

// ../packages/agent-run/src/policy/verify/index.ts
async function verifyRunWork(input, ports = {}) {
  const { surface = "durable", shell, sandbox } = ports;
  const { writtenPaths, ciVerified } = input;
  if (input.declaredChecks && shell && sandbox && surface !== "durable" && writtenPaths && [...writtenPaths].length) {
    try {
      const { packageScripts, runner, results } = await runSandboxVerify(sandbox, shell);
      return runVerifyPhase({ surface, writtenPaths, packageScripts, runner, results });
    } catch (error) {
      if (!ports.onShellError) throw error;
      ports.onShellError(error);
    }
  }
  return runVerifyPhase({ surface: "durable", writtenPaths, ciVerified });
}
async function record2(ports, outcome) {
  if (!ports.recordEvents) return;
  const events = recordVerifyEvents(outcome);
  await ports.recordEvents(events.started);
  await ports.recordEvents(events.completed);
}
function writtenPathsOf2(ctx) {
  return ctx.state.writtenPaths ?? [];
}
function createVerifyHook(ports = {}) {
  return {
    ...ports.observeNativeChecks ? nativeChecks : {},
    ...ports.recorded ? { recorded: ports.recorded } : {},
    async verify(ctx) {
      if (ctx.policy.verify === "none") return void 0;
      const writtenPaths = writtenPathsOf2(ctx);
      if (writtenPaths.length === 0) return void 0;
      const outcome = await verifyRunWork({ writtenPaths, declaredChecks: ctx.policy.verify === "declared-checks" }, ports);
      await record2(ports, outcome);
      return { ok: outcome.mayFinish, note: outcome.note, ran: outcome.kind === "ran" };
    }
  };
}
var verifyHook = createVerifyHook();

// ../packages/creation-canvas-contract/src/roomDesign.ts
var CANVAS_ROOM_DESIGN_SCHEMA_VERSION = 1;
var ROOM_FURNITURE_SPECS = {
  tableRound: { footprint: [2.7, 0.74, 2.7], seats: [], rests: true, round: true, solid: true },
  tableLong: { footprint: [5.2, 0.74, 1.5], seats: [], rests: true, solid: true },
  desk: { footprint: [1.6, 0.74, 0.8], seats: [], rests: true, solid: true },
  counter: { footprint: [2.6, 0.9, 0.7], seats: [], rests: true, solid: true },
  // A seat's spot is just BEHIND the piece (+Z, the sitter's back): the room's
  // bodies are standing figures, and one drawn inside a chair reads as a collision.
  chair: { footprint: [0.55, 0.9, 0.55], seats: [[0, 0.45]], rests: false, solid: false },
  stool: { footprint: [0.4, 0.7, 0.4], seats: [[0, 0.35]], rests: false, solid: false },
  sofa: { footprint: [1.9, 0.8, 0.9], seats: [[-0.5, 0.75], [0.5, 0.75]], rests: false, solid: true },
  partition: { footprint: [1.7, 1.4, 0.06], seats: [], rests: false, solid: true },
  whiteboard: { footprint: [1.8, 1.2, 0.06], seats: [], rests: false, solid: true, wallMounted: true, color: "#f4f6f8", takesImage: true },
  screen: { footprint: [2.4, 1.4, 0.08], seats: [], rests: false, solid: true, wallMounted: true, color: "#0f172a", takesImage: true },
  poster: { footprint: [1, 1.4, 0.04], seats: [], rests: false, solid: false, wallMounted: true, takesImage: true },
  shelf: { footprint: [1.2, 1.8, 0.35], seats: [], rests: false, solid: true },
  fridge: { footprint: [0.8, 1.8, 0.75], seats: [], rests: false, solid: true, color: "#d9dee5" },
  plant: { footprint: [0.5, 1.3, 0.5], seats: [], rests: false, round: true, solid: true, color: "#3f8f4f" },
  lamp: { footprint: [0.35, 1.6, 0.35], seats: [], rests: false, round: true, solid: false, color: "#f5e6b8" },
  rug: { footprint: [3, 0.02, 2], seats: [], rests: false, solid: false, color: "#7c6f9c" },
  model: { footprint: [1, 1, 1], seats: [], rests: false, solid: true, takesModel: true }
};
var STANDUP_ROOM = {
  floorWidth: 14,
  floorDepth: 10.4,
  wallHeight: 4.2,
  tableRadius: 1.35,
  tableHeight: 0.74
};
function piece(id, kind, x, z, yaw = 0, extra = {}) {
  return { id, kind, position: extra.position ?? [x, 0, z], yaw, scale: extra.scale ?? [1, 1, 1], ...extra.color ? { color: extra.color } : {} };
}
function standupRoom() {
  const diameter = STANDUP_ROOM.tableRadius * 2;
  const [w, h, d] = ROOM_FURNITURE_SPECS.tableRound.footprint;
  return {
    schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    layout: "standup",
    floor: { width: STANDUP_ROOM.floorWidth, depth: STANDUP_ROOM.floorDepth },
    wall: { height: STANDUP_ROOM.wallHeight },
    furniture: [
      piece("tableRound-1", "tableRound", 0, 0, 0, { scale: [diameter / w, STANDUP_ROOM.tableHeight / h, diameter / d] })
    ]
  };
}
function defaultCanvasRoomDesign() {
  return standupRoom();
}
function roomDesignGeometry(design) {
  const rests = design.furniture.flatMap((item2) => {
    const spec2 = ROOM_FURNITURE_SPECS[item2.kind];
    if (!spec2.rests) return [];
    return [{
      x: item2.position[0],
      z: item2.position[2],
      halfX: spec2.footprint[0] * item2.scale[0] / 2,
      halfZ: spec2.footprint[2] * item2.scale[2] / 2,
      yaw: item2.yaw,
      height: item2.position[1] + spec2.footprint[1] * item2.scale[1],
      round: !!spec2.round
    }];
  });
  return {
    halfWidth: design.floor.width / 2,
    halfDepth: design.floor.depth / 2,
    wallZ: -design.floor.depth / 2,
    wallHeight: design.wall.height,
    rests
  };
}

// ../packages/creation-canvas-contract/src/roomGeometryDefault.ts
var geometry = roomDesignGeometry(defaultCanvasRoomDesign());
var DEFAULT_ROOM_GEOMETRY = Object.freeze({
  ...geometry,
  rests: Object.freeze(geometry.rests.map((rest) => Object.freeze({ ...rest })))
});

// ../packages/creation-canvas-contract/src/agentCanvasTools.ts
var CANVAS_AGENT_TOOLS = [
  {
    key: "canvas.board.read",
    action: "canvas_read_snapshot",
    mutates: false,
    description: "Read the canvas board: every object with its id, kind, title and the fields it accepts, and the connections between them. Read it before adding, so you change what is there instead of duplicating it."
  },
  {
    key: "canvas.objects.read",
    action: "canvas_read_object",
    mutates: false,
    description: "Read one canvas object in full by its id or the title a person used for it."
  },
  {
    key: "canvas.objects.add",
    action: "canvas_add_object",
    mutates: true,
    description: "Add a fully authored object to the canvas board (a document, a board, a table, a pipeline, a chart \u2026). It appears on the board and in the room, attributed to you."
  },
  {
    key: "canvas.objects.update",
    action: "canvas_update_object",
    mutates: true,
    description: "Change the authored fields of an object already on the canvas board. The change is recorded under your name."
  },
  {
    key: "canvas.objects.delete",
    action: "canvas_delete_object",
    mutates: true,
    description: "Remove an object and its connections from the canvas board. A person reviews a removal before it applies."
  },
  {
    key: "canvas.objects.arrange",
    action: "canvas_arrange_objects",
    mutates: true,
    description: "Lay out objects on the canvas board (grid, row, column, flow) so related work sits together."
  },
  {
    key: "canvas.objects.connect",
    action: "canvas_connect_objects",
    mutates: true,
    description: "Draw a labelled relationship between two objects on the canvas board."
  },
  {
    key: "canvas.objects.disconnect",
    action: "canvas_delete_connection",
    mutates: true,
    description: "Remove a relationship between two objects on the canvas board."
  },
  {
    key: "canvas.room.create",
    action: "canvas_create_room",
    mutates: true,
    description: "Lay out a room in the canvas 3D space (theater seating facing a screen) for a meeting, a review or a demo."
  }
];
var CANVAS_AGENT_TOOL_KEYS = CANVAS_AGENT_TOOLS.map((tool) => tool.key);
var BY_KEY = new Map(CANVAS_AGENT_TOOLS.map((tool) => [tool.key, tool]));
function canvasAgentToolFunctionName(key) {
  return key.replace(/\./g, "_");
}
var BY_FUNCTION_NAME = new Map(
  CANVAS_AGENT_TOOLS.map((tool) => [canvasAgentToolFunctionName(tool.key), tool])
);

// ../packages/creation-canvas-contract/src/canvasTools.ts
var CANVAS_SHELL_TOOLS = {
  run: "canvas_run_build_command",
  status: "canvas_build_command_status",
  stop: "canvas_stop_build_command"
};
var GUEST_SAFE_CANVAS_TOOLS = [
  // Reads over the guest's own in-browser document.
  "canvas_read_snapshot",
  // Named by the system prompt as the check to run before saying an object is missing.
  // Its absence from the guest vocabulary meant the prompt was instructing the model to
  // call a tool the model had not been given.
  "canvas_read_object",
  "canvas_read_document",
  // Pure client-side computation over rows already loaded in the guest's own browser.
  // Without it a guest can only be told placeholder numbers.
  "canvas_query_dataset",
  // Authoring + layout over the local document. The API never executes these; they are
  // descriptions of operations the browser applies to the visitor's own canvas.
  "canvas_add_object",
  // Theater seating is a local-document layout (chairs facing a screen on the
  // visitor's own board). Same class as `canvas_add_object`; leaving it unclassified
  // made the model plan around a tool the gateway stripped, then land an empty room.
  "canvas_create_room",
  "canvas_update_object",
  "canvas_delete_object",
  "canvas_arrange_objects",
  "canvas_set_object_layout",
  "canvas_invoke_object_action",
  "canvas_connect_objects",
  "canvas_update_connection",
  "canvas_delete_connection",
  "canvas_convert_diagram",
  // Lifts one post out of a social feed tile that is ALREADY on this board, in the
  // browser, over the posts that tile is holding — no request, no tenant. Its sibling
  // tools, which do reach `/api/social/*`, are in the gated set below.
  "canvas_pin_social_post",
  // Ranks the résumé objects ALREADY ON THIS BOARD against a posting on this board, in
  // the browser, with no network call — the same deterministic analyzer the résumé
  // builder uses, composed N:1. Guest-safe because it reads nothing but the canvas: a
  // visitor evaluating the product can drop in five CVs and a job ad and watch a real
  // ranking come back with its evidence and its gaps, which is the strongest thing this
  // vocabulary can show without an account.
  "canvas_screen_resumes",
  // Re-renders a résumé that is ALREADY on the board through the built-in template
  // engine — pure function, no network, no tenant — so it is guest-safe on exactly the
  // reasoning `canvas_screen_resumes` is, and for the same person: the visitor most
  // likely to arrive logged out and ask for their CV in five styles is the one out of
  // work. Gating it would leave `canvas_add_object` as the only route, which is the
  // path that spent four minutes retyping the document and produced nothing.
  "canvas_render_resume_variants",
  // The step BEFORE both of those, and guest-safe for the same reason: it reads text
  // the visitor's own browser already extracted from the file they dropped, and runs
  // the deterministic JSON Resume reader over it — no network, no tenant, no model.
  // Gating it would leave a logged-out visitor with their CV on the board and no way
  // to make it a résumé, which is the exact dead end that had the model asking people
  // to paste a document the canvas was already holding.
  "canvas_import_resume",
  // ── Academic imports ─────────────────────────────────────────────────────────
  // Same reasoning as `canvas_import_resume`, for the two document formats the
  // academic set documents but never wired: a deterministic CSV/`.bib`/`.ris` reader
  // over text the visitor's own browser already extracted, writing only to a `cohort`
  // or `bibliography` object already on their own board. No network, no tenant.
  "canvas_import_roster",
  "canvas_import_references",
  // The free diagnostics and calculators. `GET /api/tools`, `GET /api/tools/:id` and
  // `POST /api/tools/:id/compute` are unauthenticated by design (they power the
  // marketing surface), so a visitor asking "how mature is our delivery?" gets a real
  // scored object on the board instead of an apology.
  "canvas_list_diagnostics",
  "canvas_add_diagnostic",
  // The 8-target "Idea → Real" catalog (`GET /api/realizations/targets`) — static
  // copy, no tenant. Guest-safe for the same reason `canvas_list_diagnostics` is:
  // a visitor can browse what a phone line, a pilot or a smoke test actually
  // build before `canvas_realize` ever asks for an account.
  "canvas_list_realization_targets",
  // Returns a STATIC executive use-case contract; its tenant-evidence branch already
  // degrades to `saved_session_required` without a session, so it is safe unauthenticated.
  "canvas_prepare_executive_use_case",
  // ── Founder objects ──────────────────────────────────────────────────────────
  // Pure client-side computation over `competitor` objects ALREADY on the visitor's own
  // board: it reads their `locations`, projects them, and authors a `map` object plus
  // the coverage gaps. No tenant data and no network — the research that PUT the
  // competitors there is `builtin_web_search`, which a guest already has, so a logged-out
  // founder can complete a geographic market analysis end to end.
  "canvas_map_competitors",
  // Evaluates `trigger` objects against the `liveMetric` objects on the same board. The
  // reading of a live metric may need an account; comparing two numbers that are already
  // in front of the visitor does not, and a guest who authors a threshold by hand should
  // see it fire.
  "canvas_evaluate_triggers",
  // ── Data architecture ────────────────────────────────────────────────────────
  // Every one of these is pure computation over the visitor's OWN board: a model
  // authored in the browser, a join between two datasets already loaded there, a
  // PII scan of rows the visitor uploaded themselves, a contract evaluated against
  // them, a check suite run over them, a metric defined on them, and the lineage
  // graph of the objects in front of them. No tenant, no network.
  //
  // `canvas_create_data_model` is the reason this matters: "create me an ERD" must
  // work for someone evaluating the product, and it ends in real DDL. Gating it
  // would make the model improvise a limitation the product does not have — the
  // exact failure the `canvas_add_image` note above records.
  "canvas_create_data_model",
  "canvas_export_data_model",
  "canvas_join_datasets",
  "canvas_classify_dataset",
  "canvas_set_data_contract",
  "canvas_run_data_quality",
  "canvas_define_metric",
  "canvas_trace_lineage",
  // ── Data science: analysis, model comparison, evaluation, governance ─────────
  // Every one is pure computation over the visitor's OWN board, which is what makes
  // them guest-safe on the same reasoning as the data-architecture set above.
  //
  // `canvas_run_notebook` deserves its own note: it EXECUTES code, which sounds like
  // the least guest-safe thing here and is the opposite. The kernel is a Web Worker
  // with `fetch`, `XMLHttpRequest`, `importScripts` and `WebSocket` deleted from its
  // global scope before any cell compiles, the rows are structured-cloned in, and it
  // is terminated on a hard timeout. A cell can compute and cannot reach the network,
  // the DOM or the session — so it is strictly more contained than a tool that calls
  // an API. Gating it would make "analyse this CSV" require an account, which is the
  // single most common thing a visitor arrives wanting to do.
  "canvas_run_notebook",
  "canvas_compare_runs",
  "canvas_sample_for_labels",
  "canvas_forecast_series",
  // Governance is authored locally and enforced locally. A guest who declares that a
  // dataset may not be used for training should see that refusal honoured.
  "canvas_set_data_use",
  // ── QA ───────────────────────────────────────────────────────────────────────
  // "Create automation tests for my website" is answered ENTIRELY in the visitor's own
  // browser: route discovery is a regex over HTML the model already fetched with
  // `builtin_web_fetch` (guest research), and the Playwright lowering is the pure
  // function in `qa.ts`. Gating these would make the most common QA request in the
  // product reachable only after signing up, and — worse, per the note above — would
  // have the model improvise a limitation instead of writing the tests.
  //
  // The page audit is the same shape as `canvas_add_diagnostic`: scored findings over
  // content the visitor supplied, no tenant and no network of its own.
  "canvas_create_test_plan",
  "canvas_test_coverage",
  "canvas_record_defect",
  "canvas_audit_page",
  "canvas_generate_test_data",
  // ── The build vocabulary (`lib/canvasBuildTools.ts`) ─────────────────────────
  // Creating, listing, reading, searching and editing the CODE behind a Builder
  // object. Guest-safe because a board with no account runs its app over files held
  // in the BROWSER (`lib/workspace/localFileStore.ts`) and the tools run there too:
  // nothing reaches a tenant. "Keep your work" uploads those files into a real
  // project. Only the history pair below stays account-required.
  "canvas_create_build",
  // Declares an agent team in the build's own manifest and files — browser-held for a guest.
  "canvas_add_agent_team",
  "canvas_list_build_files",
  "canvas_read_build_file",
  "canvas_search_build_files",
  "canvas_write_build_file",
  "canvas_edit_build_file",
  "canvas_read_build_diagnostics",
  // What the visitor's own preview printed to its console — read from this browser's
  // memory (`lib/previewConsole.ts`), so nothing reaches a tenant.
  "canvas_read_preview_console",
  // Runs one command (install, build, type-check, test) in the visitor's OWN browser
  // runtime over the same browser-held files (`lib/browserRuntime/workspaceShell.ts`) —
  // the runtime the preview already runs on, so nothing reaches a tenant.
  ...Object.values(CANVAS_SHELL_TOOLS),
  // Measures the RUNNING preview in a hidden frame of the visitor's own browser
  // (`lib/previewProbe`). Reads nothing but the app the visitor is already looking at.
  "canvas_inspect_preview"
];
var GUEST_GATED_CANVAS_TOOLS = [
  // Server-side stock search / image generation. The ONLY route to real pixels, so its
  // absence rewrote every "draw me…" turn into a drawing-tool failure.
  "canvas_add_image",
  // The ONLY route to pixels of a page that ALREADY EXISTS, and the same classification
  // for the same measured reason. Without it, "upgrade my website — show me a before and
  // after" produced an after and an apology: "as a large language model, I don't have the
  // ability to browse the web visually or take screenshots of live websites" (2026-08-19,
  // ui 2026.8.60). That is a fact about a model presented as a fact about the product,
  // which is exactly what an absent tool buys. Gated rather than absent so a visitor
  // hears the true, one-click reason instead.
  "canvas_capture_screenshot",
  // The ONLY route to the text of a SCANNED page, and classified by the failure its
  // absence causes rather than by what it touches. Without it a visitor who drops a
  // photographed contract hears "I can't read scanned documents" — a fact about a model
  // presented as a fact about the product, on a board where the true answer is one
  // click away. It self-gates on a saved session and returns the account gate.
  "canvas_read_attachment",
  // The ONLY route to a playable game. Deliberately here rather than in the safe set
  // even though HALF of it is guest-safe: a web game is authored in the visitor's own
  // browser and needs no account, while a Roblox place is written on the server. The
  // tool self-gates on that split. It is classified by the failure its ABSENCE causes,
  // which is the reason this set exists — without it a guest asking for a game gets
  // `canvas_add_object`, and that produces a design document nobody can play.
  "canvas_add_game",
  // The ONLY routes to moving pictures (`canvasVideoTools.ts`). Gated rather than
  // absent for the reason this set exists: with no video tool a model tells the user
  // "I can't make videos", which is false here. Clips are generated on the server, so
  // the gate is on credentials, exactly like `canvas_add_image`.
  "canvas_add_video",
  "canvas_create_scene",
  // Writes the board's cases into the tenant's QA library (`/api/qa/flows` +
  // `/api/qa/generate`) and reads its runs back. Gated rather than absent for the
  // reason the whole set exists: a visitor who has just watched the canvas write their
  // tests will ask to make them run, and "that needs a free account" is a true,
  // one-click answer, where an absent tool produces an invented one. It is also the
  // only tool a guest-visible description may name — `canvas_create_test_plan`'s
  // description does not, precisely so this classification stays free to change.
  "canvas_publish_tests",
  // Files a board dataset as a fine-tune training corpus under a project. Classified
  // here for the same reason as `canvas_publish_tests`, and by the same test: what does
  // its ABSENCE make the model say? Every step before it is guest-safe — a visitor can
  // import a CSV, profile it, chart it and classify its columns entirely in their own
  // browser — so "now train a model on this" is the natural next sentence on a guest
  // board. With the tool absent the model has no way to know the product fine-tunes at
  // all, and the improvisation it reaches for ("I can't train models") is false about a
  // product that ships adapters. The corpus itself is a tenant row, so the WORK needs an
  // account; the gate is on credentials, not on a saved board, exactly like the social
  // tools. Its description names only `canvas_set_data_use`, which is guest-safe — rule 2
  // holds.
  "canvas_promote_dataset_to_corpus",
  // Turns an idea into one of the 8 tested "Idea → Real" proofs — a phone line, a
  // pilot, a smoke test, a live system — through the exact pipeline `/realize`
  // uses (`planRealization` + `realize()`), never an improvisation. Gated rather
  // than absent for the reason this whole set exists, and on direct evidence:
  // measured 2026-08-29, a signed-in board asked to "stand up a phone line" with
  // no bridge into this pipeline got a legacy `workflow` object with zero
  // authored steps (unrunnable) and a hand-typed Twilio guide with the wrong
  // webhook URLs and no WEBHOOK_SHARED_SECRET — worse than absent, because it
  // looked done. A guest asking the same thing must hear the true reason a LIVE
  // proof needs an account, not be left to the same improvisation.
  //
  // What is real either way is the generated PLAN — the actual routes, runbook
  // and required connectors/secrets `target.build()` produces — which carries no
  // tenant credential and is guest-safe to author onto the board with
  // `canvas_add_object`; only PERSISTING it as a live, running project
  // (`POST /api/realizations` writes a tenant row) needs the account.
  "canvas_realize",
  // The gated second half: `POST /api/realizations/:id/build` provisions the real
  // project. Classified beside `canvas_realize` for the same reason — a guest asking
  // to "make it live" must hear the true account reason, not an improvised one. On a
  // signed-in board it still builds only after a HUMAN approves the landed website.
  "canvas_build_realization",
  // ── Connected social accounts (`/api/social/*`) ──────────────────────────────
  // Gated rather than absent, for the reason this whole set exists, and on the
  // strongest evidence yet that the reason is real.
  //
  // Measured 2026-08-15 (ui 2026.8.17 / api 2026.8.11), a board opened with "I want to
  // create a social media campaign. First I want to connect all my social media
  // accounts and then create a post that goes to all the social media." All five social
  // tools were account-required and therefore absent, while the SOCIAL block of the
  // canvas system prompt — which is unconditional — was busy naming every one of them.
  // The model, holding instructions for tools it had not been given, improvised: "I
  // can't directly perform those actions. You would need to connect your existing
  // accounts to a social media management platform." That is false twice over. The
  // product connects X, LinkedIn, Facebook, Instagram and TikTok through the connector
  // platform, publishes to all of them from one campaign, and the panel that does it is
  // on the same canvas. It then fell back to `canvas_add_object` kind `socialCampaign`,
  // was refused for carrying no authored ledger, and the session ended with nothing on
  // the board and a recommendation to go and buy a competitor's product.
  //
  // Every one of these is a stateless request carrying the tenant token, exactly like
  // `canvas_add_image` — so the gate is on CREDENTIALS, not on whether the board has
  // been saved, and a signed-in user on an unsaved board publishes for real.
  //
  // `canvas_pin_social_post` is NOT here: it lifts one post out of a feed tile already
  // on the board, in the browser, with no request of its own — so it belongs with the
  // local-document tools above. A guest can never hold a feed tile to pin from, and the
  // answer it gives them ("there is no social feed on this canvas yet") is true.
  "canvas_connect_social_account",
  "canvas_add_social_feed",
  "canvas_refresh_social_feed",
  "canvas_create_social_campaign",
  "canvas_publish_social_campaign"
];
var ACCOUNT_REQUIRED_CANVAS_TOOLS = [
  // Connected Microsoft 365 / Gmail mailboxes (`/api/mailboxes/*`).
  "canvas_add_inbox",
  "canvas_refresh_inbox",
  "canvas_pin_email",
  // The social tools used to be here. They are guest-GATED now — see the note above
  // them in GUEST_GATED_CANVAS_TOOLS for the session that moved them, and why absence
  // was the worse of the two answers.
  // Tenant-scoped Builderforce domain data and canonical project PRDs.
  "canvas_read_domain",
  "canvas_read_project_prds",
  "canvas_create_project_prd",
  // ── Founder objects, tenant half ─────────────────────────────────────────────
  // Writes the investor seat's `companies` row onto a canvas `company` object. It is a
  // WRITE-TO-BOARD action layered on the same kernel read `canvas_read_domain` performs
  // — the same relationship `canvas_add_diagnostic` has to `GET /api/tools` — not a
  // second way to read a tenant's company.
  "canvas_sync_company_profile",
  // ── Founder operations (0469) ────────────────────────────────────────────────
  // Every one reads or writes a TENANT record, which is what makes them
  // account-required rather than guest-gated: a counterparty register, a CRM's
  // deals, and a stage change that moves a real deal. A guest has none of the
  // three, and unlike an image or a test run there is no true one-sentence answer
  // that turns into a capability on sign-up — an empty workspace has no
  // counterparties either. Advertising them to a guest would spend the model's
  // attention on three routes it cannot take, on the surface where first
  // impressions are formed.
  //
  // `canvas_move_deal` is the one that matters structurally: it writes the deal
  // AND rewrites the board from the same response, which is what replaces the
  // mirroring instruction in the canvas system prompt with a mechanism.
  "canvas_sync_account",
  "canvas_sync_sales_pipeline",
  "canvas_move_deal",
  // The legal seat's own records, for the same reason one line up: `legal_entities`,
  // `intellectual_property` and `legal_matters` are tenant rows, and a guest board has
  // no entity to be incorporated, no mark to renew and nobody to argue with. Every field
  // on the three kinds it authors is a projection, so advertising it to a guest would
  // offer a card that can only ever come back empty.
  "canvas_sync_legal",
  // The RAISE is the same board through a different family (FO-E1): `deals.kind =
  // 'investment'`, `party_roles role='investor'`, and `pipeline_touchpoints` as the
  // thread. `canvas_open_deal` is the one that makes a firm an OBJECT rather than a
  // string in a cell, which is what `fundingRound.investors` never was.
  "canvas_sync_funding_round",
  // The round's PLAN, as a record. `funding_rounds` had no writer at all until
  // 0937, so a target and a valuation were board JSON beside an empty table.
  "canvas_plan_funding_round",
  "canvas_open_deal",
  "canvas_log_deal_touch",
  // ── The data room, actually sent (FO-E2) ─────────────────────────────────────
  // Account-required for the sharpest version of the reason: sharing one sends
  // diligence material to a named party outside the workspace, behind an NDA, with
  // every open logged. A guest board has no room, no recipient and no NDA.
  "canvas_sync_data_room",
  "canvas_share_data_room",
  "canvas_revoke_data_room_share",
  // A room holds TWO shapes: a diligence obligation and an encrypted legal file
  // filed into it (0937). This is how the second one gets there — and how it leaves.
  "canvas_file_document_in_data_room",
  // The founders' agreement and its siblings, drafted from the one template registry
  // (FO-D5). Account-required because it renders a real workspace's formation
  // paperwork and lands it on a `contract` card that is then SENT for signature.
  "canvas_draft_legal_document",
  // Reads the pay runs a connected payroll provider actually ran, onto a `payRun`
  // card. Account-required for the plainest possible reason: it makes an
  // authenticated call to the tenant's own Gusto, Rippling, ADP or Deel account. A
  // guest board has no payroll — and unlike an image, there is no true
  // one-sentence answer that becomes a capability on sign-up either, because an
  // empty workspace has no payroll provider connected.
  "canvas_sync_pay_run",
  // ── Ownership (0927) ─────────────────────────────────────────────────────────
  // Account-required for the same reason, with one addition that is specific to
  // this family: three of the five WRITE the ledger that says who owns the
  // company. There is no guest-safe reading of "issue shares", and a board with no
  // workspace has no ledger to fold, so advertising them to a visitor would spend
  // the model's attention on five routes it cannot take.
  //
  // `canvas_sync_cap_table` is the one that matters structurally: it replaces a
  // hand-typed `holders` array with a FOLD, which is what makes the percentages
  // total 100 by construction rather than by instruction.
  "canvas_sync_cap_table",
  "canvas_record_equity_grant",
  "canvas_record_convertible",
  "canvas_record_equity_event",
  "canvas_model_round",
  // Who gets what at an exit. Writes only the scenario INPUTS onto an `exitScenario`
  // card; the payouts are computed by POST /api/equity/waterfall and never stored.
  "canvas_model_exit",
  // Re-reads the domain metric series a `liveMetric` object was bound to. This is the
  // LIVE half the finance and investor answers never had: without it every runway, burn
  // and pipeline number on a board is a snapshot with an as-of date and no way to ask
  // again. Named for `liveMetric` rather than the semantic-layer `metric` it must not be
  // confused with — see the kind's note in index.ts.
  "canvas_refresh_live_metric",
  // ── The secure legal FILE (`/api/legal-documents/*`) ─────────────────────────
  //
  // These four and `canvas_request_signature` below were declared by the canvas and named
  // NOWHERE in this contract, because `check-canvas-tool-contract.mjs` scanned three
  // source files and their two modules were not among them — the guard's own "a new family
  // adds one line here" instruction, unfollowed twice. Nothing broke, and that is the
  // point: an unlisted `canvas_*` tool is dropped from a guest turn by
  // `restrictGuestTools`, which is the RIGHT outcome for these, arrived at by accident
  // rather than by decision. They are account-required for the ordinary reason: each one
  // reads or writes an encrypted tenant document, mints an external link to it, or emails
  // a counterparty for a signature. A guest has no document to share.
  "canvas_legal_document_sync",
  "canvas_legal_document_share",
  "canvas_legal_document_revoke_share",
  "canvas_legal_document_request_signature",
  // The generic e-signature request for an AUTHORED object (a contract, an offer) rather
  // than an uploaded file. Same reason: it emails a real counterparty.
  "canvas_request_signature",
  // The RETURN LEG. `canvas_request_signature` wrote "sent" and nothing ever wrote
  // what happened next, so `policy.roster` and `acknowledgementRate` — both declared
  // as "written by the signature subsystem" — had no writer at all. Account-required
  // for the same reason as its sibling: it reads a real tenant record.
  "canvas_sync_signature",
  // ── The sell motion ──────────────────────────────────────────────────────────
  //
  // The commercial half of "idea to real". Every one is account-required, and for a
  // sharper reason than "it reaches a tenant": each acts on a real relationship with a
  // real person outside the workspace. A prospect share mints a credential; an engagement
  // read projects `activity_log`; pricing reads the published contract and writes a figure
  // a buyer will be held to; a trial and a handoff create durable boards; a cadence sends
  // messages to named people. A guest board has no prospect, no cadence and no evidence to
  // assemble, so advertising these to one would spend the model's attention on ten routes
  // it cannot take — the failure this contract's own header measures.
  //
  // There is deliberately no `canvas_accept_quote`. Acceptance exists ONLY on the buyer's
  // own tokenised route, so no seller, agent or model can close a deal on the buyer's
  // behalf — see `canvasSellMotionTools.ts`.
  "canvas_share_with_prospect",
  "canvas_list_prospect_shares",
  "canvas_revoke_prospect_share",
  "canvas_refresh_prospect_engagement",
  "canvas_price_quote",
  "canvas_read_call",
  "canvas_assemble_trust_packet",
  "canvas_provision_trial",
  "canvas_handoff_plan",
  "canvas_enrol_in_sequence",
  "canvas_set_sequence_state",
  // ── Connected data sources (`/api/data-sources/*`) ───────────────────────────
  // The tenant's own connected warehouses — Postgres/Neon, ClickHouse, BigQuery.
  // Account-required for exactly the reason the mailbox tools are: the credential
  // is a tenant credential, and a guest has no warehouse to read. The GUEST path
  // to the same capability is a file upload, which is already complete.
  "canvas_list_data_sources",
  "canvas_add_data_source",
  "canvas_query_data_source",
  // Reads this workspace's fine-tuning runs (`/api/ide/training/*`) — a tenant
  // resource with a tenant credential, so a guest has no runs to read. This is the
  // tool that closes the loop a `build` object of modality "finetune" opens: without
  // it the board launches a training run and can never see the loss curve or the
  // scorecard it produced.
  "canvas_read_training_run",
  // The prompt library (`/api/prompts/*`, `prompt_library_entries` +
  // `prompt_library_versions`) — the other half of the same loop for prompt
  // engineering. Account-required for the same reason as the training run one line up:
  // a library entry is a tenant row behind a tenant JWT, and saving a version appends to
  // it. A guest board can still author a `prompt` card with `canvas_add_object`; what it
  // cannot have is the history, and there is no true one-sentence answer that turns an
  // empty workspace's library into one. See `lib/canvasPromptLibraryTools.ts`.
  "canvas_read_prompt",
  "canvas_save_prompt_version",
  // ── The recruiter's funnel (`/api/hiring/*`) ─────────────────────────────────
  // Account-required for the same reason `canvas_read_domain` is: every one reads or
  // writes tenant hiring data. The Recruiter built-in agent ships a good bio and, until
  // these existed, no domain tools at all — so it improvised limitations, which is the
  // failure mode `canvas_add_image` documents at length.
  //
  // `canvas_measure_funnel` is a WRITE-TO-BOARD over the same computation the seat
  // reads, not a second way to count a pipeline. `canvas_offer_interview_slots` mints
  // the candidate's self-schedule link over the availability solver that already
  // existed — the recruiter's largest time sink was never built OUT, only never wired
  // to anyone without an account.
  "canvas_measure_funnel",
  "canvas_offer_interview_slots",
  // The REQUISITION, bound to its real `job_postings` row (FO-B3). Account-required for
  // the sharpest version of the reason: one of its two paths CREATES a job posting in
  // the workspace, and the other counts the applications recorded against one. A guest
  // board has no requisition and nobody has applied to it — and unlike an image, there
  // is no true one-sentence answer that becomes a capability on sign-up either, because
  // an empty workspace has no postings to count.
  //
  // This is the tool that makes `jobPosting.applicantCount` a COUNT rather than a typed
  // number, which is what `canvas_sync_account` did for the counterparty half of the
  // board: the card carries `postingId`, and every application read joins on it instead
  // of on a title two requisitions can share.
  "canvas_sync_job_posting",
  // FO-B4: publish that requisition to the workspace's CONNECTED job boards. Account-
  // required twice over — it needs the real posting and a connector credential, and it
  // puts the workspace's name on a public board.
  "canvas_distribute_job_posting",
  // ── The build vocabulary's undo (`lib/canvasBuildTools.ts`) ──────────────────
  // File history is kept by a durable project's storage (`ide/projects/<id>/` in R2,
  // behind a tenant JWT). A guest's app is held in the browser and keeps none, so
  // these two stay account-required while the rest of the build vocabulary is
  // guest-safe (see GUEST_SAFE_CANVAS_TOOLS).
  "canvas_list_build_file_history",
  "canvas_restore_build_file"
];
var GUEST_RESEARCH_TOOL_NAMES = [
  "builtin_web_search",
  "builtin_web_fetch",
  "builtin_geo_geocode"
];
var GUEST_CAREER_TOOL_NAMES = [
  // Résumé readings — the whole point of the guest surface for this visitor.
  "builtin_recruiter_score_resume",
  "builtin_recruiter_optimize_resume",
  "builtin_recruiter_tailor_resume",
  "builtin_recruiter_match_job",
  "builtin_recruiter_summarize_resume",
  "builtin_recruiter_resume_sentiment",
  "builtin_recruiter_roast_resume",
  "builtin_recruiter_extract_skills",
  "builtin_recruiter_parse_resume",
  "builtin_recruiter_consolidate_resumes",
  // The hiring side of the same pure comparison. A logged-out visitor evaluating the
  // product by pasting a candidate's résumé and their own posting reaches no tenant and
  // no network — it is the identical overlap measurement the seeker half runs, reported
  // to the other party. Withholding it would only mean the model improvises a screening
  // verdict instead of computing one against stated criteria.
  "builtin_recruiter_screen_candidate",
  "builtin_recruiter_build_packet",
  // Preparation and positioning.
  "builtin_recruiter_interview_questions",
  "builtin_hr_coach",
  "builtin_hr_value_proposition",
  "builtin_hr_employer_research",
  "builtin_hr_profile_audit",
  // Direction.
  "builtin_hr_career360_suggest_targets",
  "builtin_hr_career360_select_target",
  // Money. `hr_runway` is the number that paces every other decision, and it is pure
  // arithmetic over figures the visitor typed — there is nothing to gate.
  "builtin_hr_salary_analyze",
  "builtin_hr_comp_analyze",
  "builtin_hr_runway",
  "builtin_hr_compare_work_options",
  // Drafting a listing they do not have an account to save yet. Deliberately included:
  // seeing the listing their own résumé produces is the strongest reason to make one.
  "builtin_listing_draft_from_resume",
  "builtin_listing_readiness",
  "builtin_listing_profile_blocks"
];
var CREATION_CANVAS_TOOLS = [
  ...GUEST_SAFE_CANVAS_TOOLS,
  ...GUEST_GATED_CANVAS_TOOLS,
  ...ACCOUNT_REQUIRED_CANVAS_TOOLS
];
var GUEST_CANVAS_TOOL_NAMES = /* @__PURE__ */ new Set([
  ...GUEST_SAFE_CANVAS_TOOLS,
  ...GUEST_GATED_CANVAS_TOOLS,
  ...GUEST_RESEARCH_TOOL_NAMES,
  ...GUEST_CAREER_TOOL_NAMES
]);
var ACCOUNT_REQUIRED_SET = new Set(ACCOUNT_REQUIRED_CANVAS_TOOLS);
var CANVAS_IMAGE_TOOL = "canvas_add_image";
var CANVAS_GAME_TOOL = "canvas_add_game";
var CANVAS_GAME_ACCOUNT_GATE = `Authoring a Roblox place needs a free Builderforce account: the Luau and the .rbxlx are written on the server, not in this browser. The account prompt is now open and the canvas is unchanged. Do BOTH of these in your reply: say in ONE sentence that the Roblox build needs a free account, and then offer to build a playable WEB game right now with ${CANVAS_GAME_TOOL} at platform "web" \u2014 that works on this board with no account, plays immediately, and installs on a phone. Do NOT say that you cannot make games, and do NOT describe this as a technical limitation: it is the account, and it is one click away.`;
var CANVAS_SCREENSHOT_TOOL = "canvas_capture_screenshot";
var CANVAS_SCREENSHOT_ACCOUNT_GATE = `${CANVAS_SCREENSHOT_TOOL} needs a free Builderforce account: the page is rendered by a real browser on the server, not in this tab. The account prompt is now open and the canvas is unchanged. Do BOTH of these in your reply: say in ONE sentence that the "before" screenshot needs a free account, and then build the comparison this board CAN hold right now \u2014 read the live page with builtin_web_fetch and set out its current headline, structure and calls to action beside the new design, so the user can see what changed. Do NOT say that you are unable to browse the web visually, that you cannot see or screenshot a website, or that this is a technical limitation of the product: the only reason is the account, and it is one click away.`;
var CANVAS_IMAGE_ACCOUNT_GATE = `${CANVAS_IMAGE_TOOL} needs a free Builderforce account: image search and generation run on the server, not in this browser. The account prompt is now open and the canvas is unchanged. Do BOTH of these in your reply: say in ONE sentence that the picture needs a free account, and then build what this canvas CAN hold right now \u2014 the authored plan, the labelled layout, the planting list \u2014 with canvas_add_object. Do NOT say that you are unable to generate images, that you cannot see or look things up, or that a tool is technically limited: the only reason is the account, and it is one click away.`;

// ../packages/creation-canvas-contract/src/agentTeamTool.ts
var CANVAS_AGENT_TEAM_TOOL = "canvas_add_agent_team";
var AGENT_TEAM_TOOL = {
  id: "add_agent_team",
  bindings: {
    /** The web Creation Canvas (`frontend/src/lib/canvasAgentTeamTool.ts`). */
    canvas: CANVAS_AGENT_TEAM_TOOL,
    /** The VS Code extension (`clients/vscode/src/tools/addAgentTeamTool.ts`). */
    workspace: "workspace_add_agent_team",
    /** The API's built-in MCP catalog (`api/src/application/llm/appManifestToolCatalog.ts`). */
    cloud: "app_manifest.add_agent_team"
  }
};
var AGENT_TEAM_TOOL_BY_SURFACE = `${AGENT_TEAM_TOOL.bindings.canvas} on the web, ${AGENT_TEAM_TOOL.bindings.workspace} in VS Code`;

// ../packages/creation-canvas-contract/src/canvasVideoTools.ts
var CANVAS_VIDEO_TOOL = "canvas_add_video";
var CANVAS_SCENE_TOOL = "canvas_create_scene";
var CANVAS_VIDEO_ACCOUNT_GATE = `${CANVAS_VIDEO_TOOL} and ${CANVAS_SCENE_TOOL} need a free Builderforce account: video is generated on the server, not in this browser. The account prompt is now open and the canvas is unchanged. Do BOTH of these in your reply: say in ONE sentence that the video needs a free account, and then build what this canvas CAN hold right now \u2014 the shot list, the script, the storyboard as authored objects \u2014 with canvas_add_object. Do NOT say that you are unable to make videos or that this is a technical limitation of the product: the only reason is the account, and it is one click away.`;

// ../packages/creation-canvas-contract/src/marketplaceListings.ts
var MARKETPLACE_LISTING_KINDS = [
  {
    // The reason this whole seam was built: a generated game is playable the moment
    // it exists, and until now only its author could play it.
    id: "game",
    launch: "play",
    from: ["game"],
    family: "asset",
    harness: "runtime",
    deliveries: ["copy"],
    pricing: "either",
    trial: "full",
    icon: "\u{1F3AE}"
  },
  {
    // A published site already has a real URL (`publishStaticSite`). Selling it is
    // selling the source, and the URL is the demo.
    id: "app",
    launch: "open",
    from: ["website", "prototype", "build", "project", "service"],
    family: "asset",
    harness: "runtime",
    // The only kind that IS a running system on an address somebody keeps
    // operating — so the only kind there is anything to give ACCESS to.
    deliveries: ["hosted", "copy"],
    pricing: "either",
    trial: "full",
    icon: "\u{1F680}"
  },
  {
    id: "automation",
    launch: "install",
    from: ["workflow"],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u2699\uFE0F"
  },
  {
    // Agents already have a registry of their own; a canvas-authored agent joins it
    // through the same listing row rather than through a second publish path.
    id: "agent",
    launch: "install",
    from: ["agent", "staff"],
    family: "agent",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F916}"
  },
  {
    id: "template",
    launch: "install",
    from: ["template", "frame"],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F9E9}"
  },
  {
    // The board itself. `from: []` — a pack is published from a session, and the
    // publish panel offers it only when the whole canvas is the product.
    id: "pack",
    launch: "install",
    from: [],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F4E6}"
  },
  {
    id: "dashboard",
    launch: "preview",
    from: ["dashboard", "chart", "kpi", "report", "metric", "liveMetric"],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F4CA}"
  },
  {
    id: "playbook",
    launch: "preview",
    from: ["document", "knowledge", "prd", "slides", "diagram", "roadmap", "pitch", "testPlan"],
    family: "asset",
    harness: "paged",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F4D8}"
  },
  {
    id: "course",
    launch: "run",
    from: ["course", "practice", "guidedTour"],
    family: "asset",
    harness: "instrument",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F393}"
  },
  {
    id: "dataset",
    launch: "preview",
    from: ["dataset", "table", "spreadsheet", "datasource"],
    family: "asset",
    harness: "system",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F5C2}\uFE0F"
  },
  {
    id: "tool",
    launch: "run",
    from: ["diagnostics", "mcp", "code", "evaluation"],
    family: "asset",
    harness: "instrument",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F6E0}\uFE0F"
  },
  {
    id: "creative",
    launch: "preview",
    from: ["image", "video", "animation", "podcast", "comic", "model3d", "cad", "mockup", "mockupSet", "drawing"],
    family: "asset",
    // The kind that proved `harness` cannot be one value per listing kind: a video is
    // time-based, a comic is paged and a 3D model is dimensioned, and all three are
    // legitimately `creative`. `resolveListingHarness` reads the source object first.
    harness: "media",
    deliveries: ["copy"],
    pricing: "either",
    trial: "full",
    icon: "\u{1F3A8}"
  },
  {
    // An INSTRUMENT, not its answers. What is sold is the questions and the scoring;
    // the responses belong to whoever runs it and are the one thing the seller must
    // never be able to read — which is why the buyer gets an empty response store and
    // the publish path strips the seller's own.
    id: "survey",
    launch: "run",
    from: ["form"],
    family: "asset",
    harness: "instrument",
    deliveries: ["copy"],
    pricing: "either",
    // `preview` even when free: an instrument someone can read in full is one they can
    // copy, and the sample is the sales pitch.
    trial: "preview",
    icon: "\u{1F4CB}"
  },
  {
    // Cover, pages and figures as one product with three outputs (reader, EPUB/PDF,
    // print). Separate from `playbook` because the harness differs: a playbook is read
    // on a screen and a book has to hold at print resolution as well.
    id: "book",
    launch: "preview",
    from: ["book"],
    family: "asset",
    harness: "paged",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F4D6}"
  },
  {
    // A designed room — boardroom, office kitchen, an open floor of cubicles — that
    // another session installs as the place it meets in. The buyer gets the design
    // itself (`copy`): a `room` object lands on their board and their room surface
    // draws it. Previewable before paying, since a room is judged by walking it.
    id: "room",
    launch: "install",
    from: ["room"],
    family: "asset",
    harness: "space",
    deliveries: ["copy"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F3E2}"
  },
  {
    // A CAPABILITY of the platform, sold through the same shop window as everything
    // else (PRD 33 D17: every workspace installs Insights through the Marketplace,
    // Builderforce's own included). Published by the platform (a migration row), never
    // from a canvas — `from` is empty and `sessionListingKinds` excludes it, because a
    // board cannot BE a capability. The buyer gets no copy: holding the licence grants
    // the capability (`deliveries: ['entitlement']`). `instrument` because what a buyer
    // does with it is take measurements and read their own results.
    id: "capability",
    launch: "run",
    from: [],
    family: "asset",
    harness: "instrument",
    deliveries: ["entitlement"],
    pricing: "either",
    trial: "preview",
    icon: "\u{1F3A5}"
  }
];
var LISTING_KIND_IDS = MARKETPLACE_LISTING_KINDS.map((spec2) => spec2.id);
var DAY_MS3 = 24 * 60 * 60 * 1e3;

// ../packages/creation-canvas-contract/src/academic.ts
var ACADEMIC_OBJECT_KINDS = [
  // ── Teaching: the assessment loop ──────────────────────────────────────────────
  // The class itself. A roster is the axis the canvas never had: without it, "hand
  // this out" and "who is behind?" have no subject.
  "cohort",
  // The task, its rubric, and one answer per learner. See the block comment above for
  // why the last of these is a kind rather than an array.
  "assignment",
  "rubric",
  "submission",
  // Marks, aggregated and moderated. Deliberately separate from `rubric`: a rubric is
  // the instrument, a gradebook is the record, and they have different lifetimes —
  // the instrument is reused for years, the record belongs to one cohort.
  "gradebook",
  // The lawful and reusable parts of running a class.
  "accommodation",
  "feedbackBank",
  // Delivering it: the session plan and the bookable hours after it.
  //
  // The live question asked DURING it is not here. `poll` was declared twice — once as a
  // teaching kind and once, the same week, as the facilitation primitive in
  // `SHARED_OBJECT_KINDS` — and two declarations of one word is not a duplicate the way
  // two similar tables are: `CREATION_OBJECT_KINDS` concatenates both lists, so the
  // registry indexed one kind twice and whichever spec loaded last silently won. A
  // lecture check-for-understanding is the shared `poll` with `pollFormat: 'quiz'`,
  // which is exactly the argument `SHARED_OBJECT_KINDS` makes for it.
  "lecture",
  "officeHours",
  // Programme outcomes mapped to what actually evidences them. This is the
  // accreditation artifact every department rebuilds in a spreadsheet every cycle.
  "curriculumMap",
  // ── Research: the scholarly lifecycle, in gate order ──────────────────────────
  "grantProposal",
  "ethicsApproval",
  "preRegistration",
  "protocol",
  "consentForm",
  "participantPool",
  "dataManagementPlan",
  "literatureReview",
  "hypothesis",
  "manuscript",
  "peerReview",
  // ── Scholarly primitives ──────────────────────────────────────────────────────
  // One reference, the formatted list of them, and mathematics.
  "citation",
  "bibliography",
  "equation"
];
var ACADEMIC_KIND_SET = new Set(ACADEMIC_OBJECT_KINDS);

// ../packages/creation-canvas-contract/src/people.ts
var PEOPLE_OBJECT_KINDS = [
  // ── THE PERSON, AND THE SHAPE OF THE ORGANISATION ─────────────────────────────
  // `staff` stays what it always was — a card for somebody on this board. `employee` is
  // the employment RELATIONSHIP: department, manager, employment basis, status, dates.
  // `people_employees.managerRef` has always carried the edge an org chart is drawn from
  // and nothing on the canvas could hold it, so the board could not draw an org even from
  // data it could already read.
  "employee",
  // Derived from those manager references and editable as a SCENARIO — which is the half
  // a read-only directory cannot do and the half a reorg is entirely made of. Span of
  // control and the layers under a manager are computed, never typed, because a typed
  // span is wrong the first time somebody moves.
  "orgChart",
  // Approved vs actual vs budget, per team. The object a requisition is approved against
  // and the one that makes "can we afford this hire" answerable on the board rather than
  // in a thread nobody can find in March.
  "headcountPlan",
  // Range, midpoint, comparatio. The object that makes an offer checkable and pay equity
  // answerable — the highest-value question in the whole set, and the one the data model
  // could already answer while the canvas could not ask it.
  "compBand",
  // ── THE PAPER AND THE PROCESS ─────────────────────────────────────────────────
  // A policy with a LIFECYCLE: effective date, jurisdiction, owner, review cadence and an
  // acknowledgement roster. Drafting one was always possible with `document`; publishing
  // it, collecting acknowledgements and chasing the people who have not signed were the
  // three steps with no home — which is four-fifths of the actual job.
  "policy",
  // Onboarding and offboarding as ONE kind with a `direction`, because they are the same
  // shape — dated steps against an anchor date, an owner per step, evidence per step —
  // and their compliance-critical halves (right-to-work checked; access revoked) are
  // mirror images. Two kinds would be one shape maintained twice, and the leaver half is
  // the one that carries real risk.
  "employeeLifecycle",
  // Who is away, and whether the rota survives it. Every delivery forecast on this board
  // models capacity as though headcount were always available; this is the subtrahend.
  "absencePlan",
  // ── PERFORMANCE, CAPABILITY AND RELATIONS ─────────────────────────────────────
  // One review cycle for one person, at whatever cadence `reviewType` names.
  "performanceReview",
  // competencies × people, with the gap named. The one HR artifact the rest of the
  // company acts on, because it is what answers build-vs-buy for a capability — which is
  // the sentence that turns a skills gap into either a `course` or a `jobPosting`.
  "skillsMatrix",
  // Employee-relations casework: grievance, investigation, accommodation, disciplinary,
  // performance plan. RESTRICTED by construction — see `RESTRICTED_BY_DEFAULT_KINDS`.
  // This kind is why confidentiality is a declared part of the contract rather than
  // something the export seam remembers to check.
  "case",
  // A STATUTORY commitment, as against `contract.obligations`, which are commitments to a
  // counterparty. "We just hired in California and Ontario — what changes?" had no object
  // at all.
  //
  // NOT YET WATCHABLE. This comment used to claim `trigger` binds to this object's `dueAt`
  // and warns before the deadline. It does not: `canvasTriggers.ts` parses a NUMBER out of
  // a `liveMetric` on the same board and compares it with below/above/equals/changes-by,
  // so there is no date comparator and no binding to a non-metric object — and
  // `canvas_evaluate_triggers` is a frontend tool with no server sweep, so nothing
  // evaluates while the board is closed. A statutory deadline is therefore recorded here
  // and noticed by a person. See the Gap Register entry "date-bearing triggers".
  "obligation",
  // ── THE COLLECTION PRIMITIVE ──────────────────────────────────────────────────
  // A structured question set that a REAL HUMAN answers, and the responses that come back.
  //
  // It is declared in this vocabulary because HR is the domain that exposed its absence —
  // applications, acknowledgements, 360s, exit interviews, pulses and accommodation
  // requests are all one shape — but every field it declares is deliberately domain
  // NEUTRAL. Support intake, a research screener and a satisfaction round are the same
  // object, and handing the domain that asked first a private copy is how a product ends
  // up with three response stores. `pulse_surveys` becomes its first binding rather than
  // its competitor.
  //
  // This is the single largest "idea to REAL" break the canvas had: it could author
  // anything and collect nothing, so every flow that needed an answer from a person
  // terminated in a document and finished its real work somewhere else.
  "form"
];

// ../packages/creation-canvas-contract/src/facilitation.ts
var GRID_QUADRANTS = [
  { key: "lowLow", x: 0, y: 0 },
  { key: "highLow", x: 1, y: 0 },
  { key: "lowHigh", x: 0, y: 1 },
  { key: "highHigh", x: 1, y: 1 }
];
var POLL_GRID_QUADRANTS = GRID_QUADRANTS.map((q) => q.key);

// ../packages/creation-canvas-contract/src/dataScience.ts
var DATA_SCIENCE_OBJECT_KINDS = [
  // ── ANALYSIS ────────────────────────────────────────────────────────────────
  // The cell. Its outputs are first-class canvas artifacts rather than a scrollback
  // buffer, which is what makes an analysis something the next turn can reason over
  // instead of something a person has to re-read.
  "notebook",
  // ── MODEL ───────────────────────────────────────────────────────────────────
  // What was trained, and one run that trained it. Two kinds rather than one, and it
  // is the same split `metric`/`liveMetric` and `inbox`/`email` already draw: a
  // `model` is the ARTIFACT that persists and gets promoted, a `trainingRun` is one
  // EXECUTION that produced a loss curve and a scorecard and then stopped changing.
  // Collapsing them would mean a model could only ever remember its most recent run.
  "model",
  "trainingRun",
  // N runs side by side with their hyperparameters and their metrics. Its own kind
  // rather than a view because the CHOICE is an artifact: "we picked this config, at
  // this cost, over that one" is exactly the reasoning a `decision` object cites.
  "runComparison",
  // ── EVALUATION ──────────────────────────────────────────────────────────────
  // Where an eval set legitimately comes from: sampled rows, a question, the humans
  // who answered it, and their agreement. `labels` is derived for the same reason
  // `practice.attempts` and an academic `marks` field are — it is the record of what a
  // person actually chose, and a model that could write it could manufacture consensus.
  "labelSet",
  // ── SHIP ────────────────────────────────────────────────────────────────────
  // The prompt as a VERSIONED artifact with an evaluation attached, backed by the
  // prompt library the platform already stores. `llm.instructions` was a bare string
  // with no history and nothing to diff against.
  "prompt"
];

// ../packages/creation-canvas-contract/src/operations.ts
var OPERATIONS_OBJECT_KINDS = [
  // ── THE THING BEING SERVED ────────────────────────────────────────────────────
  // The physical or managed item work is done TO: a boiler, a rental unit, a vehicle, a
  // production line, a treatment room. It is first because it is the only object here
  // with a life longer than any single job, and it is what makes the operation's most
  // valuable question answerable at all — "what does this asset cost us a year, and is it
  // cheaper to replace it" — which no amount of per-job record keeping answers.
  "serviceAsset",
  // ── THE WORK ──────────────────────────────────────────────────────────────────
  // One unit of committed work: reactive repair, planned maintenance, installation,
  // warranty, callback. `orderType` carries which, because they are the same object with
  // the same lifecycle and the same costing, and splitting them would split the backlog.
  "workOrder",
  // WHEN AND BY WHOM, on the ground. A work order can need none, one or six visits — a
  // return trip for a part is the commonest event in field service and the one a
  // single-appointment model cannot represent without lying about first-time fix.
  "visit",
  // THE DAY, ACROSS EVERYBODY. Capacity, assignment and the unassigned pile: the view a
  // service business runs its morning from, and the one that makes "we are full" a fact
  // rather than a feeling.
  "dispatchBoard",
  // ── THE COMMERCIAL FRAME ──────────────────────────────────────────────────────
  // The recurring commitment: a maintenance plan, a retainer, an SLA, a managed-service
  // agreement. It is what turns a service business from a queue of jobs into a book of
  // revenue, and it is what a planned `workOrder` is generated FROM rather than
  // remembered into existence.
  "serviceAgreement",
  // The priced quote that precedes the work — the missing predecessor of `invoice`.
  "estimate",
  // ── THE EVIDENCE AND THE PERMISSION ───────────────────────────────────────────
  // A completed procedure against an asset: lines, results, evidence, an outcome and a
  // next-due date. Safety checks, statutory certificates, condition surveys, QA passes on
  // a line, a vehicle walkaround — one shape, `inspectionType` says which.
  "inspection",
  // The credential the work is only lawful WITH: a trade registration, a practising
  // certificate, an insurance policy, a calibration, a licence to operate. It carries an
  // expiry, which is the whole point: an expired certificate does not announce itself,
  // and dispatching against one is how a company loses its own licence.
  "certification",
  // ── WHAT THE WORK CONSUMES ────────────────────────────────────────────────────
  // Stock with a reorder point and a lead time: the parts on the van and in the store.
  "inventoryItem",
  // Who it is bought from, and how long they take. Lead time is the field that makes a
  // reorder point calculable rather than guessed.
  "supplier",
  // The replenishment itself, from raised to received.
  "purchaseOrder",
  // The movement, with tracking and proof of delivery. Distinct from the purchase order
  // for the same reason `testRun` is distinct from `testPlan`: one order can ship three
  // times, and a part that is late is a job that cannot be booked.
  "shipment",
  // ── WHEN IT GOES WRONG ────────────────────────────────────────────────────────
  // A safety, environmental or service-failure event: injury, near miss, spill, outage,
  // damage, complaint. Its own kind rather than a `defect` because a defect is
  // REPRODUCED and VERIFIED against a build, and an incident is REPORTED, investigated
  // and — in most of these verticals — reportable to a regulator on a clock. It is
  // `restricted` by default: an injury record carries health data about a named person.
  "incident"
];
var OPERATIONS_KIND_SET = new Set(OPERATIONS_OBJECT_KINDS);

// ../packages/creation-canvas-contract/src/resumeLexicon.ts
var SKILL_GROUPS = {
  Languages: ["javascript", "typescript", "python", "java", "csharp", "cpp", "go", "rust", "ruby", "php", "swift", "kotlin", "scala", "r", "sql", "objectivec", "dart", "elixir", "perl", "bash"],
  "Frameworks & libraries": ["react", "nextjs", "vue", "angular", "svelte", "nodejs", "django", "flask", "fastapi", "rails", "spring", "laravel", "express", "dotnet", "pytorch", "tensorflow", "pandas", "numpy", "tailwind"],
  "Cloud & infrastructure": ["aws", "azure", "googlecloud", "cloudflare", "kubernetes", "docker", "terraform", "ansible", "serverless", "linux", "nginx", "cicd", "jenkins", "githubactions"],
  "Data & storage": ["postgresql", "mysql", "mongodb", "redis", "elasticsearch", "snowflake", "bigquery", "databricks", "kafka", "spark", "airflow", "dbt", "nosql", "etl"],
  "Practices & methods": ["agile", "scrum", "kanban", "devops", "tdd", "qualityassurance", "microservices", "rest", "graphql", "api", "accessibility", "observability", "sre", "incidentresponse"],
  // `machinelearning`, `nlp` and `computervision` are canonical PHRASE tokens — the
  // tokenizer collapses "machine learning" into one of them. They must also be listed
  // here or `isSkillToken` returns false for every one, which silently made machine
  // learning invisible to the scorer, the matcher and the role catalogue alike.
  // Both spellings of the two phrases that do not collapse to their acronym: the
  // tokenizer produces the run-together PHRASE form ("naturallanguageprocessing") while
  // a résumé that writes the acronym produces "nlp". Listing one and not the other is
  // how the same skill counts on one document and not on another.
  "AI & data science": ["machinelearning", "deeplearning", "nlp", "naturallanguageprocessing", "computervision", "datascience", "dataengineering"],
  "Product & design": ["productmanagement", "userexperience", "userinterface", "figma", "wireframing", "prototyping", "userresearch", "roadmapping", "analytics", "experimentation"],
  "Business & commercial": ["saas", "b2b", "b2c", "crm", "erp", "salesforce", "hubspot", "forecasting", "budgeting", "pricing", "negotiation", "procurement", "compliance"],
  "Marketing & growth": ["seo", "searchengineoptimization", "contentmarketing", "socialmedia", "customersuccess", "businessdevelopment", "accountmanagement"],
  "Leadership & communication": ["mentoring", "coaching", "hiring", "stakeholdermanagement", "facilitation", "publicspeaking", "technicalwriting", "peoplemanagement", "changemanagement"]
};
var SKILL_INDEX = new Map(
  Object.entries(SKILL_GROUPS).flatMap(([group2, tokens]) => tokens.map((t) => [t, group2]))
);
var STRONG_VERBS = [
  "led",
  "built",
  "shipped",
  "launched",
  "designed",
  "architected",
  "delivered",
  "owned",
  "drove",
  "grew",
  "reduced",
  "increased",
  "cut",
  "saved",
  "scaled",
  "automated",
  "migrated",
  "rebuilt",
  "negotiated",
  "closed",
  "hired",
  "mentored",
  "founded",
  "created",
  "introduced",
  "streamlined",
  "recovered",
  "won"
];
var POSITIVE_TONE = [
  ...STRONG_VERBS,
  "improved",
  "exceeded",
  "achieved",
  "award",
  "awarded",
  "promoted",
  "recognised",
  "recognized",
  "successful",
  "record",
  "best",
  "first",
  "expert",
  "certified",
  "accelerated"
];

// ../packages/creation-canvas-contract/src/viewport.ts
var CANVAS_VIEWPORTS = ["desktop", "tablet", "mobile"];

// ../packages/creation-canvas-contract/src/website.ts
var WEBSITE_SECTION_KINDS = ["hero", "features", "content", "stats", "testimonial", "cta"];
var WEBSITE_ADDABLE_SECTION_KINDS = WEBSITE_SECTION_KINDS.filter((kind) => kind !== "hero");
var WEBSITE_THEME_STYLES = ["editorial", "bold", "minimal", "soft", "technical"];
var SECTION_KINDS = new Set(WEBSITE_SECTION_KINDS);
var THEME_STYLES = new Set(WEBSITE_THEME_STYLES);

// ../packages/creation-canvas-contract/src/sellMotion.ts
var SELL_MOTION_OBJECT_KINDS = [
  // WHAT IT COSTS THEM. Seats × plan × term × discount × expiry, that a buyer can accept
  // without an account. The object where a negotiated price stops dying on the way to
  // checkout.
  "quote",
  // WHAT THEY ACTUALLY SAID. Recording, transcript, objections, commitment, next step —
  // the highest-signal artifact in selling, and the one the board could not hold.
  "call",
  // LET THEM TRY IT. A time-boxed prospect workspace provisioned FROM the board built
  // with them, so the demo artifact becomes the trial and the trial becomes onboarding.
  "trial",
  // THE PROCUREMENT DELIVERABLE. Controls, subprocessors, the DPA, the diagnostics, and
  // the questionnaire answered row by row with the evidence each answer rests on.
  "trustPacket",
  // THE PLAN BOTH SIDES OWN. Dated milestones with a named owner on EACH side, and the
  // handoff that carries what was built during the sale into the customer's workspace.
  "mutualActionPlan"
];

// ../packages/creation-canvas-contract/src/career.ts
var CAREER_OBJECT_KINDS = [
  // A POSTING SOMEONE ELSE OPENED. The research object: what the role is, what it pays
  // as ADVERTISED (never as guessed), the requirements as stated, and the honest read
  // on fit. Bound to `recruiter.match_job` and `jobs.get`.
  "job",
  // ONE APPLICATION, WITH ITS LIFECYCLE. A projection of a `job_proposals` row, not a
  // second copy of it — see the header. This is the object that makes a follow-up date
  // a thing the board can warn about rather than a thing somebody remembers.
  "jobApplication",
  // ALL OF THEM AT ONCE. The transpose of a `shortlist`: one person's applications with
  // their stages, their ages and the one that has gone quiet longest. Bound to
  // `proposals.mine`.
  "applicationPipeline",
  // THE LETTER. Its own kind rather than a `document` because it is written AGAINST a
  // posting and re-written per application, and because the openings a person reuses are
  // the part worth keeping — a `document` cannot say which posting it answered.
  "coverLetter",
  // THE REHEARSAL, PERSISTED. Questions with the rubric each is scored against, the
  // gaps the posting exposes, and the answers the person has actually drafted. Bound to
  // `recruiter.interview_questions` and `hr.interview_coaching`.
  "interviewPrep",
  // THE CLOCK EVERY OTHER DECISION IS PACED AGAINST. Bound to `hr.runway` and
  // `hr.compare_work_options`.
  "runway",
  // THE HOURS, AND WHAT THEY ARE WORTH. A projection of a `timecards` row, which has had
  // routes, a lifecycle (draft → submitted → approved → rejected → paid) and a
  // freelancer dashboard the whole time and no canvas surface at all — so the one seat
  // where "idea → REAL" ends in money arriving could draft the agreement on the board
  // and had to leave it to bill for the work.
  //
  // IN THIS VOCABULARY AND NOT THE FOUNDER ONE, though it is unambiguously money: an
  // `invoice` is what a COMPANY sends and it already exists over `freelancer_invoices`.
  // A timecard is the hours ONE PERSON worked, submitted for somebody else's approval —
  // the same side of the transaction as `jobApplication`, and the same relationship to
  // its row: the lifecycle lives in the table, and the card projects it.
  "timecard"
];
var CAREER_KIND_SET = new Set(CAREER_OBJECT_KINDS);

// ../packages/creation-canvas-contract/src/marketing.ts
var MARKETING_OBJECT_KINDS = [
  // THE BRAND, AS A BINDABLE THING. Palette, typography, logo, voice, and the claims
  // that may never be made. Projects `brand_kits`; the claim list is the board's own,
  // because `battlecard.doNotSay` is where the product already records a forbidden
  // claim and a second store for the same sentence is how the two come to disagree.
  "brandKit",
  // WHO A SEND REACHES, AND WHO IT MUST NOT. Rules, size, and the suppression count —
  // the last of which is the whole reason the kind exists: an audience card that showed
  // a size and not a suppression count would make the surface's own legal exposure
  // invisible in exactly the place a person decides to press send.
  "audience"
];
var BRAND_BINDING_FIELD = "brandKitRef";
var BRAND_BOUND_KINDS = [
  // The `creative.*` capabilities — every one of them reaches `builtin_creative_compose`.
  "image",
  "video",
  "animation",
  "comic",
  "podcast",
  "drawing",
  "model3d",
  "cad",
  // The authored surfaces, which do not go through the creative route but carry the same
  // identity: a site and an email that ignore the palette are as off-brand as a poster.
  "website",
  "prototype",
  "emailTemplate",
  "emailCampaign",
  "socialCampaign",
  "socialPost",
  // Slides and mockups are shown to customers more often than any image on this list.
  "slides",
  "mockup",
  "mockupSet"
];
var BRAND_BOUND_SET = new Set(BRAND_BOUND_KINDS);
function isBrandBoundKind(kind) {
  return typeof kind === "string" && BRAND_BOUND_SET.has(kind);
}

// ../packages/creation-canvas-contract/src/runtimeTools.ts
var WORKFORCE_TASK_MAX_LENGTH = 8e3;
var WORKFORCE_AGENT_ID_MAX_LENGTH = 64;
var RUNTIME_LOG_LINES = { default: 80, max: 400 };
var S = { type: "string" };
var N = { type: "number" };
var target = {
  projectId: { ...N, description: "The project whose app is running." },
  executionId: { ...N, description: "The run holding a container preview, when there is one." }
};
var service = { ...S, description: 'The service to act on (e.g. "web", "api"). Default: the first one that serves pages.' };
var obj2 = (properties, required) => ({ type: "object", properties, required });
var projectOnly = { projectId: target.projectId };
var RUNTIME_TOOLS = [
  {
    tool: "runtime.preview_status",
    mutates: false,
    description: "Where the app is running (the user's browser or a cloud container), why the other target did not run it, and each service's state (starting, live, failed, stopped) with its last error.",
    parameters: obj2(target, ["projectId"])
  },
  {
    tool: "runtime.preview_url",
    mutates: false,
    description: "The URL a browser loads to see one service of the running app.",
    parameters: obj2({ ...target, serviceId: service }, ["projectId"])
  },
  {
    tool: "runtime.preview_logs",
    mutates: false,
    description: "The tail of a service's dev-server output \u2014 read it after an edit to see a compile error or a crash.",
    parameters: obj2({ ...target, serviceId: service, lines: { ...N, description: `Lines to return (default ${RUNTIME_LOG_LINES.default}, at most ${RUNTIME_LOG_LINES.max}).` } }, ["projectId"])
  },
  {
    tool: "runtime.preview_restart",
    mutates: true,
    description: "Restart one service of the running app (the others keep running) \u2014 after a change a hot reload cannot apply.",
    parameters: obj2({ ...target, serviceId: service }, ["projectId"])
  },
  {
    tool: "runtime.preview_screenshot",
    mutates: false,
    description: "Capture what a service of the running app shows right now, as an image \u2014 confirm an edit landed as intended.",
    parameters: obj2({ ...target, serviceId: service, viewport: { ...S, enum: [...CANVAS_VIEWPORTS], description: "Default desktop." } }, ["projectId"])
  },
  {
    tool: "runtime.run_verify",
    // It runs commands in the app's environment: gated, confirmed and audited like a write.
    mutates: true,
    description: "Run the app's declared verify commands (type-check, tests) where the app runs, and report each command's exit code and output tail. `command` runs one command instead of the declared ones.",
    parameters: obj2({ ...target, command: { ...S, description: "One command to run instead of the declared verify commands." } }, ["projectId"])
  },
  {
    tool: "runtime.workforce_launch",
    // It provisions agents that spend the app's model budget once given work: gated like a write.
    mutates: true,
    description: `Launch the agents the running app's manifest declares (builderforce.json \`agents\`, \`capabilities.workforce\`) as a workforce in the user's browser run, and open the Agent World there. Idempotent: a launched workforce is reported, not launched twice. \`start: true\` also hands the executive the objectives. Autonomy is the manifest's (supervised by default): every external action waits for a person in the Agent World. A person must first review and accept the grants (Accept and activate in the Agent World, or on an agent's desk in the 3D room): nothing runs until then, so tell the user. When the app declares no agents, add the team with this surface's agent-team tool (${AGENT_TEAM_TOOL_BY_SURFACE}), restart the app's run, then launch.`,
    parameters: obj2({ ...projectOnly, start: { type: "boolean", description: "Kick the workforce off on its objectives. Default false: it waits for work." } }, ["projectId"])
  },
  {
    tool: "runtime.workforce_status",
    mutates: false,
    description: "The launched workforce's state: each agent's status and task, the approvals waiting for a person, recent assignments and messages between agents, knowledge and simulated-action counts, and the spend against its daily cap. `grants` is the grant review's decision: while it is pending a person must accept the grants before anything runs.",
    parameters: obj2(projectOnly, ["projectId"])
  },
  {
    tool: "runtime.workforce_assign",
    mutates: true,
    description: "Give one agent of the launched workforce a task (it runs under its declared tools, budget and autonomy).",
    parameters: obj2({
      ...projectOnly,
      agentId: { ...S, maxLength: WORKFORCE_AGENT_ID_MAX_LENGTH, description: "The agent id: its key under `agents` in builderforce.json." },
      task: { ...S, maxLength: WORKFORCE_TASK_MAX_LENGTH, description: "What the agent should do." }
    }, ["projectId", "agentId", "task"])
  },
  {
    tool: "runtime.workforce_stop",
    mutates: true,
    description: "Stop the launched workforce: cancel its running and queued work and decline what waits for approval.",
    parameters: obj2(projectOnly, ["projectId"])
  }
];

// ../packages/creation-canvas-contract/src/objectKinds.ts
var FOUNDER_OBJECT_KINDS = [
  // WHO WE ARE. The anchor every other founder object is authored against, and the
  // reason "use my existing business details" can be a real instruction rather than a
  // request for the user to paste their own company into the prompt. Hydrates from the
  // investor seat's `companies` entity when there is a tenant, and is authored directly
  // when there is not — a guest evaluating the product still has a company.
  "company",
  // WHO WE ARE AGAINST. One rival, with the geography that makes a market analysis
  // spatial rather than a list: `locations` carry lat/lng, so the same competitors that
  // answer "who is in Florida" also answer "where are they NOT".
  "competitor",
  // WHO WE SELL TO, and the plan that reaches them. A segment is sized and sourced;
  // a GTM plan names the motion, the channels and the economics that make the segment
  // reachable — which is what turns "potential customers" into a list with a route.
  "customerSegment",
  "gtmPlan",
  // HOW BIG THE MARKET IS, BOTH WAYS. Bottom-up (customers × ARPA) beside top-down (a cited
  // market figure × a share), with TAM/SAM/SOM and the triangulation gap DERIVED, never
  // stored — see `marketSize` in `founderObjects.ts` (PRD 25 §5.5).
  "marketSize",
  // WHO TAKES WHAT AT AN EXIT. Inputs only (`exitValue`, `debt`, `vesting`); the payouts are
  // derived from the board's cap table through the waterfall and never stored (PRD 25 §6.3).
  "exitScenario",
  // HOW WE WIN A NAMED RIVAL'S CUSTOMER. Deliberately its own kind rather than a field
  // on `competitor`: the analysis of a rival and the plan to take their customers have
  // different authors, different review cycles, and different lifetimes.
  "battlecard",
  // THE IDEA, BEFORE ANY OF IT. The thing a founder has in the shower, jots on a
  // scratchpad, and — on every other tool — loses. The board could hold a researched
  // segment, a battlecard and a run experiment, and not the half-formed thought that
  // started them. An `idea` is written in seconds (a line is enough), carries a `stage`
  // from `IDEA_STAGES` so a pile of them can be TRACKED rather than merely kept, and
  // names the `customerInterview` / `experiment` objects that tested it, so "have we
  // talked to anybody about this?" is a fact on the card rather than a feeling. Ported
  // from BurnRateOS's Ideas Scratch Pad as a KIND, not a second document editor: the
  // canvas already has pages, and what it lacked was the idea as a thing you can count.
  "idea",
  // THE EVIDENCE UNDER ALL OF IT. A customer conversation and a run experiment are the
  // two things that turn an assumption into a fact, and the canvas had neither.
  //
  // Named `customerInterview` and not `interview` because the hiring domain registers a
  // JOB interview under `kind: 'interview'` in the kernel `objects` table
  // (`api/src/application/domains/hiring/entities.ts`). Two different things under one
  // word in the ubiquitous language is how `canvas_read_domain('hiring')` comes to hand
  // the model rows it maps onto a discovery card with `painsHeard` and `segment` — the
  // same collision class the FinOps `soc_controls` rename exists to record. The founder
  // kind carries the qualifier because it is the one with an adjective available; the
  // hiring kind keeps the bare noun a recruiter actually says.
  "customerInterview",
  "experiment",
  // WHAT WE CHOSE AND WHY. The canvas recorded what HAPPENED in five places (timeline,
  // activity, checkpoints, branches, the action journal) and why we CHOSE in none.
  "decision",
  // WHAT COULD GO WRONG, TRACKED RATHER THAN BURIED IN A NOTE. `decision`'s sibling
  // durable artifact: a decision is chosen and reasoned about once, a risk is watched
  // and re-scored over the life of a project. Before this it degraded to a free-text
  // `note`, which meant it could not roll up (how many open risks, what is the highest
  // exposure) or be reported on — the same gap `decision` closed for the choices.
  "risk",
  // WHAT WE ARE AIMING AT, on the board rather than only in the PMO spine.
  "objective",
  // THE LIVE HALF. See the block comment above.
  "liveMetric",
  "trigger",
  // THE MONEY. A canvas that can design and market a product but cannot price it,
  // raise against it, or say who owns it is a canvas for a project, not a company.
  "pricing",
  "capTable",
  "fundingRound",
  "investorUpdate",
  "dataRoom",
  // ── OWNERSHIP, AS EVENTS RATHER THAN A TYPED TABLE ──────────────────────────────
  // `capTable` above is now a PROJECTION — it computes its own totals from the real
  // ledger and nothing writes a percentage onto it. These two are what the ledger is
  // made of, and each is its own kind for a reason the other cannot carry:
  //
  //  • `equityGrant` is an award with a VESTING SCHEDULE, which is a set of terms with
  //    a date attached — so it is the only ownership object a `trigger` can watch, and
  //    `cliffAt` is a declared deadline for exactly that. Folding it into `capTable`
  //    would mean one card per company holding N schedules with N cliff dates, of which
  //    a deadline binding could watch precisely one.
  //  • `convertible` is a SAFE or a note: money that is NOT yet equity and converts on
  //    terms (cap, discount, pre/post-money) that decide what everybody else ends up
  //    owning. `fundingRound.roundType: 'safe'` was a label over nothing, and a priced
  //    round modelled without the stack in front of it is modelled against a fiction.
  "equityGrant",
  "convertible",
  // ── THE MONEY, OPERATED ─────────────────────────────────────────────────────────
  // The five kinds above hold the money a company RAISES and CHARGES. These five hold
  // the money it PLANS, COLLECTS, OWES and SPENDS ON PEOPLE — the difference between a
  // board that can run a fundraise and one that can run a month.
  //
  // WHY EACH IS ITS OWN KIND, and not a status on one `finance` object:
  //  • `budget` is the PLAN. It is authored once a year, approved, and then compared
  //    against — so it must stop changing while actuals move. Budget-vs-actual is the
  //    single most-performed operation in the role and had nowhere to live.
  //  • `forecast` is the MODEL. It re-computes from drivers and scenarios and is
  //    expected to change weekly, which is the exact opposite lifetime to a budget's.
  //    Collapsing the two would make "what we committed to" and "what we now expect"
  //    the same object, and the variance between them is the entire report.
  //  • `invoice` / `bill` are RECEIVABLE and PAYABLE. Two kinds rather than one signed
  //    number because they have different counterparties, different owners, different
  //    ageing rules, and because "who owes us" and "who we owe" are asked separately.
  //
  // All four carry structured money (`canvasMoney.ts`) rather than the prose the five
  // above were designed around, which is what makes them summable.
  //
  // NOT HERE, DELIBERATELY: `headcountPlan`. The largest line in any budget is people,
  // and the canvas could draw them as an org (`team`/`role`/`staff`) and never as a
  // cost — so the CFO review asked for a cost-bearing headcount object. `PEOPLE_OBJECT_
  // KINDS` already declares one, from the HR seat, holding approved-vs-actual headcount
  // per team. Declaring a second would be two specs for one noun and two answers to
  // "how many people are we planning", which is the collision `customerInterview` is
  // renamed to avoid. The single spec in `peopleObjects.ts` carries BOTH halves instead:
  // HR owns the establishment, finance owns what it costs, and a role's loaded cost is
  // one fact in one place.
  "budget",
  "forecast",
  "invoice",
  "bill",
  // ── WHAT PAYROLL ACTUALLY COST ──────────────────────────────────────────────────
  // The fifth of the operated-money kinds, and the one that makes the largest line on
  // a forecast a FACT rather than a figure somebody typed.
  //
  // WHY IT IS ITS OWN KIND AND NOT A `bill`. A pay run has no counterparty to approve,
  // dispute or schedule: the money has already left, through a provider that calculated
  // it. Modelling it as a payable would put a vendor's demand and a completed
  // disbursement under one lifecycle, and `bill.approve` — the one act on this platform
  // that can cause real financial harm — would become available on a row nobody can
  // authorise because it is already done.
  //
  // WHY IT IS READ-ONLY IN PRACTICE. Every figure on it is one a payroll provider
  // returned, hydrated by `canvas_sync_pay_run`. The platform must never CALCULATE a
  // salary or a tax — see `connectors/defaults/payroll.ts` for the full argument — so
  // this card reports and never computes.
  "payRun",
  // THE PAPER. Formation, customer and vendor agreements — the first ninety days of a
  // company, which the governance vocabulary (SOC 2 controls, vendor registers) covers
  // for an enterprise and not at all for a new one.
  "contract",
  // ── THE COUNTERPARTY ────────────────────────────────────────────────────────────
  // An account you have WON, or a vendor you buy from — the ONE object every
  // commercial reference on this board points at.
  //
  // WHY IT WAS MISSING, AND WHY THAT COST SOMETHING. `company` is US. `competitor` is
  // THEM. `salesContact` is a person and `customerSegment` is a cohort; none of the
  // four is an account. So `invoice.customer`, `bill.vendor`, `contract.counterparty`
  // and `placement.client` were each told to "match it to a company, salesContact or
  // contract on the board where one exists" — four fields matching four different
  // typed strings, which means joining a contract to its invoices, its tickets and its
  // renewal was a string comparison that a trailing "Ltd" broke.
  //
  // WHY IT IS NOT A NEW TABLE. `party_roles` in the kernel already holds exactly one
  // row per (tenant, party kind, party ref, role) with a unique index proving it — the
  // counterparty EXISTS and the canvas simply could not see it. A second customer store
  // is the collision `finance_soc_controls` exists to record. So the kind carries a
  // `partyRef`, and `parties.ts` declares the ref format and the role vocabulary that
  // both sides resolve through.
  "account"
];
var FOUNDER_KIND_SET = new Set(FOUNDER_OBJECT_KINDS);
var IDEA_STAGES = ["captured", "exploring", "validating", "validated", "parked", "dropped", "promoted"];
var IDEA_STAGE_SET = new Set(IDEA_STAGES);
var HIRING_OBJECT_KINDS = [
  // WHO WE ARE HIRING. One person in one search, with the stage they are at and the
  // consent under which we hold them. The `salesContact` of this funnel.
  "candidate",
  // WHERE THEY CAME FROM. A reproducible sourcing search plus the people it found —
  // the object that makes silver-medallist re-engagement possible at all, because the
  // list survives the search that produced it.
  "talentPool",
  // WHAT WE ARE HIRING FOR, and WHERE IT WAS ADVERTISED. Requisition and distribution
  // are one object because a posting nobody can see is not a posting: the board list is
  // the field that makes "post this role" end in something real.
  "jobPosting",
  // WHO MADE THE CUT. N résumés ranked against ONE posting, with the reason each rank
  // was given. The screening half the ATS scorer could not express when it took one
  // résumé and one job description.
  "shortlist",
  // WHAT THEY WILL BE PUT THROUGH, and the link that lets them book it themselves.
  "interviewLoop",
  // WHAT ONE INTERVIEWER THOUGHT, per attribute, submitted independently. Its own kind
  // rather than a field on the loop because independence is the whole point: a
  // scorecard that can be read before it is submitted is a scorecard that anchors.
  "scorecard",
  // WHAT WE OFFERED, what it is worth, who approved it, and whether it is signed.
  "offer",
  // THE FEE. For an agency or embedded recruiter this is the revenue event, and the
  // split is the business — `placement_splits` is registered read-only in the domain
  // precisely because it is money.
  "placement"
];
var HIRING_KIND_SET = new Set(HIRING_OBJECT_KINDS);
var LEGAL_OBJECT_KINDS = [
  "legalDocument",
  // THE COMPANY ITSELF, and every subsidiary. `renewsAt` is the agent appointment or the
  // entity's own standing lapsing — the first date on this board a founder is penalised
  // for missing rather than merely embarrassed by.
  "legalEntity",
  // WHAT WE OWN THAT IS NOT A THING. A mark, a patent, a design, a domain — one shape,
  // because each is "a right, in a jurisdiction, in a class, with a filing date and a
  // renewal date", and `assignedFrom` is the founder-IP question a raise discovers.
  "ipAsset",
  // WHAT IS BEING ARGUED, with a cost and an adverse party. `nextActionAt` is a filing
  // deadline or a hearing — a date somebody is judged against, not a date noted.
  "legalMatter"
];
var LEGAL_KIND_SET = new Set(LEGAL_OBJECT_KINDS);
var SHARED_OBJECT_KINDS = [
  "funnel",
  "book",
  "sequence",
  /**
   * A question put to a ROOM — the facilitation primitive.
   *
   * Cross-domain in the strongest sense on this list: a retro, a planning estimate, a
   * class check-for-understanding, a customer workshop and an all-hands Q&A are one
   * object put to five different rooms. Which INSTRUMENT it is — a ballot, a word
   * cloud, a ranking, a 1-to-5, a 2×2, a quiz — is a value (`pollFormat`), for the
   * same reason `funnelDomain` and `direction` are values one entry up.
   *
   * Its answers live in `question_sets` + `responses` with `kind = 'poll'`, which is
   * the store the collection primitive already collapsed twelve survey tables into.
   * A poll is NOT a `form`: a form is answered on somebody's own time and read later,
   * a poll is answered by a room at once and read WHILE it is being answered. Same
   * store, different object, and the difference is the whole feature — see
   * `facilitation.ts`.
   */
  "poll",
  /**
   * A DATE WITH A SUBJECT, and any number of them — the calendar primitive.
   *
   * Cross-domain by construction, and it is the kind that ended a MODALITY. The month
   * used to be a board-scoped surface in the canvas rail: one grid, one hardcoded
   * reading (this board's dated cards), no way to have two, and no way to point it at
   * the deployments, meetings, holidays or connected accounts whose dates already
   * existed elsewhere. A release calendar, a send calendar, a leave calendar and an
   * on-call rotation are one object bound to four SOURCES — which is a value on the
   * card, exactly as `funnelDomain` and `pollFormat` are values one entry up.
   *
   * It owns no dates it did not author. A bound calendar PROJECTS its source and writes
   * an edit back through it, because a second copy of a send's date is how a card and a
   * calendar come to disagree about when something ships. See `calendar.ts`.
   */
  "calendar"
];
var CREATION_OBJECT_KINDS = [
  /**
   * ONE EXECUTABLE STEP, ON THE BOARD.
   *
   * `workflow` is the old shape: a card standing in for a graph that lived somewhere
   * else, edited in a modal that opened a second canvas on top of the first. A
   * `flowStep` is that graph said once — one step is one object, connected with the
   * board's own connections, grouped with the board's own frames, and compiled from
   * what is actually drawn (`compileBoardFlow.ts`). The canvas IS the workflow.
   *
   * There is exactly ONE kind for ~60 step kinds: which step it is, is a VALUE
   * (`stepKind`, from the step catalog), not a kind — the same rule that makes a new
   * industry a `discipline` value rather than a new vocabulary. `workflow` remains for
   * boards authored before this and for a card that points at a saved definition.
   */
  "flowStep",
  "workflow",
  "project",
  "website",
  "build",
  "dashboard",
  "chat",
  "agent",
  "staff",
  "evaluation",
  "dataset",
  "table",
  "spreadsheet",
  "chart",
  "map",
  "report",
  "kpi",
  "prototype",
  "code",
  "browser",
  "llm",
  "voice",
  "video",
  "image",
  "animation",
  "podcast",
  "comic",
  "game",
  "cad",
  "model3d",
  "resume",
  "template",
  // A place, not a picture: a walkable 3D scene with placed props and a real camera.
  // Distinct from `model3d` (one generated mesh, previewed on a card) and from the
  // room's session (a temporary reading of the flat board) — `world` is authored
  // object state of its own, opened full-size the same way `game`/`website` are.
  "world",
  // THE ROOM'S DESIGN. A place the SESSION meets in — its floor, walls and furniture —
  // rather than a place a walker explores (`world`). The room surface reads the
  // board's active `room` object to know what to draw; a session with none meets in
  // the standup room. See `roomDesign.ts`.
  "room",
  // AI VIDEO/3D GENERATION, as a canvas object. Opens into the `scene3d` SURFACE
  // (`creationObjectSurfaces.ts`) bound to itself — the product decision that AI
  // video/3D generation lives under the 3D surface rather than under `timeline`
  // (which stays the real multi-track editor for imported/screen/camera clips,
  // untouched by this kind) or under a bolted-on legacy project modality (retired).
  // Distinct from `world`: a `world` is hand-authored prop-by-prop; a `scene` is one
  // prompt handed to the studio engine. See `scene.ts`.
  "scene",
  "document",
  "slides",
  "diagram",
  "knowledge",
  "file",
  "url",
  "note",
  "drawing",
  "frame",
  "comment",
  "timer",
  /**
   * COUNTING UP, which a countdown cannot do.
   *
   * `timer` runs a clock DOWN from a length somebody chose — a timebox. A stopwatch has
   * no length: it answers "how long did that actually take", which is the question a
   * facilitator asks about a demo, a discussion or a round nobody boxed. The two share
   * a shape (`startedAt` + `baseElapsedMs`, so every viewer derives the same elapsed
   * value from the shared model rather than a private local clock) and answer opposite
   * questions, which is why one kind with a `countsDown` flag would need a branch at
   * every place either is read.
   *
   * It came from the knowledge board, which had it while the canvas that is actually
   * the front door did not — the seam that entry was logged against.
   */
  "stopwatch",
  /**
   * ANOTHER OBJECT, SHOWN HERE — the transclusion.
   *
   * Not a copy and not a link: the card renders the referenced object's own current
   * content, so a board can put the same document in two contexts without either of
   * them going stale. `url` points AWAY from the workspace and `knowledge` IS a
   * knowledge item; neither says "show me that one, live, over there".
   *
   * The other half of the knowledge board's fold: its `embed` block transcluded a
   * knowledge document by id, and the Creation Canvas had no equivalent.
   */
  "transclusion",
  /**
   * A PLATFORM COMPONENT, MOUNTED ON THE BOARD.
   *
   * Not a picture of one and not a link to one: the card renders the same live,
   * tenant-scoped surface the app renders — the kanban, the roadmap, the vendor
   * register, the workforce directory — from the one component registry
   * (`lib/components/registry.ts`), addressed by `componentId`.
   *
   * This is the kind that makes the board a place a business is RUN rather than
   * only described. A CRM or a marketing pipeline is not a new object type here;
   * it is a board somebody composed out of these, which is why there is one kind
   * and not one per surface. `transclusion` shows another CANVAS object; this
   * shows a domain the platform owns.
   *
   * The same id addresses the same component at `/embed/<id>` inside the app a
   * customer publishes, so a card on the board and the surface in their product
   * are one declaration rather than two implementations.
   */
  "component",
  // The UNTYPED escape hatch, and the only one on this list.
  //
  // Every other kind here is a claim about what a thing IS, which is the whole
  // argument for a typed canvas: a `task` has an assignee, a `testRun` has a verdict,
  // and the board can compute over both. A sticky claims nothing. It is a coloured
  // rectangle with words on it.
  //
  // It exists for two reasons that are really one reason. First, a workshop starts
  // before anyone knows what the objects are — forcing a person to pick from 180 kinds
  // to write down "customers hate the onboarding" is asking them to model a problem
  // they are still discovering. Second, it is what a Miro board is MADE of, and an
  // import that has nowhere to put a sticky note cannot claim to have imported the
  // board. `miroImport` maps `sticky_note`, `text` and `shape` here.
  //
  // The knowledge board (`components/canvas/canvasModel.ts`) has had stickies since it
  // shipped; this is the same object arriving on the canvas that is actually the front
  // door, and it deliberately shares that board's pigment palette rather than choosing
  // a second one.
  "sticky",
  "roadmap",
  "prd",
  "release",
  "task",
  "mockup",
  "mockupSet",
  "featureSummary",
  "team",
  "role",
  "mcp",
  "evermind",
  "projectComparison",
  "standup",
  "pitch",
  "pitchScorecard",
  "pitchQa",
  "pitchApplication",
  "repository",
  "selection",
  "diagnostics",
  "terminal",
  "service",
  // THE DELIVERY LIFECYCLE. `repository`/`terminal`/`diagnostics`/`service`/`release`
  // covered the workspace and the plan; nothing covered what actually SHIPS — a pull
  // request, the CI run that gated it, the deployment it produced, an incident against
  // that deployment, or the environment it landed in. `deployment_events` already feeds
  // DORA without a canvas object to show for it, and the PR loop is a core runtime with
  // no board presence at all.
  //
  // Named `productionIncident`, not `incident`: the Operations vocabulary already owns
  // `incident` for a field-service/safety report (injury, near-miss, property damage —
  // `operationsObjects.ts`), a different noun that happens to share the English word,
  // exactly the collision `customerInterview` above was renamed to avoid. A botched
  // deployment rollback and a warehouse near-miss are not the same shape of thing.
  "pullRequest",
  "ciRun",
  "deployment",
  "productionIncident",
  "environment",
  // THE PMO ROLLUP, AS A BOARD OBJECT. `pmoApi.rollup()`/`pmoApi.valueStream()` already
  // compute delivery/DORA/spend/OKR for a portfolio, initiative, project or the whole
  // workspace — nothing on the canvas read them, so a board could plan work and never
  // see its own measurement. Named `deliveryRollup`, not `delivery`: a connection already
  // uses `delivery` as an EDGE kind (`CREATION_CONNECTION_KINDS` above) and an object
  // named identically to an edge in the same vocabulary reads as one thing having two
  // meanings at a glance, the exact ambiguity `productionIncident` was renamed to avoid.
  "deliveryRollup",
  "salesPipeline",
  "salesContact",
  "salesCampaign",
  "targetMarket",
  "salesGoal",
  "salesMeeting",
  // A connected mailbox and one message out of it. Two kinds rather than one
  // because they answer different questions: an `inbox` is a LIVE, filtered view
  // that re-reads, while an `email` is a single message pinned to the board so it
  // can be annotated, connected to a task, and still be there tomorrow after it
  // has scrolled out of the live view.
  "inbox",
  "email",
  // A marketing campaign and the template it renders — the canvas half of
  // "draft this, then send it to that list".
  "emailCampaign",
  "emailTemplate",
  // The social half of the same story, and the same two-kind split as inbox/email
  // for the same reason: a `socialFeed` is a LIVE merged view across every connected
  // network that re-reads, while a `socialPost` is one post pinned to the board so it
  // can be annotated and connected to work and is still there tomorrow. A
  // `socialCampaign` is one announcement published to every connected account.
  "socialFeed",
  "socialPost",
  "socialCampaign",
  // ── The data-architecture objects ────────────────────────────────────────
  // A `dataset` is a SNAPSHOT (rows uploaded once); a `datasource` is a LIVE
  // connection to a warehouse the workspace has connected — the same two-kind
  // split as inbox/email, for the same reason: one re-reads, one does not.
  "datasource",
  // The model itself: entities, attributes, keys, relationships. Not a picture —
  // it validates, generates DDL, and diffs against a live schema, which is what
  // makes "create me an ERD" end in something real.
  "erd",
  // What a dataset is ALLOWED to be (declared schema + governance tags), what it
  // is CHECKED against (a quality suite), how a number is DEFINED (the semantic
  // layer), and where a value CAME FROM (lineage + impact).
  //
  // `metric` here is the DEFINITION — formula, grain, dimensions, unit, target:
  // the answer to "how is ARR calculated here". `liveMetric` below is one bound
  // READING of such a definition. See the split argued in the founder block.
  "dataContract",
  "dataQuality",
  "metric",
  "lineage",
  // A standards-based learning experience authored and completed on the canvas,
  // and the practice set that makes studying it a loop rather than a read: a
  // `practice` object holds the questions AND the record of every attempt, so
  // the board can say what is still weak instead of only what was opened.
  "course",
  "practice",
  // A reusable, target-aware product onboarding design. It stays provider-neutral:
  // the Canvas authors the contract and each delivery surface supplies its anchors.
  "guidedTour",
  // ── The QA objects ───────────────────────────────────────────────────────
  // The canvas could MAKE a website, a game, a campaign and a data model, and had
  // no object for the one question asked of every one of them: does it work?
  //
  // Four kinds rather than one, and the split is the same one `inbox`/`email` and
  // `metric`/`liveMetric` already draw — an INTENT that persists, an ARTIFACT that
  // runs, an EVENT that happened, and a DEFECT that outlives all three:
  //
  //  • `testPlan`  — what we intend to prove, against which target, with which exit
  //    criteria. It is the object a release gate is read off, which is why the
  //    criteria live here and not in a hand-edited evidence file.
  //  • `testCase`  — one runnable scenario: ordered `QaStep`s AND the generated
  //    Playwright source. Both, deliberately: the steps are what a person edits and
  //    what the heatmap planner speaks, the spec is what CI executes. `qa.ts` lowers
  //    one to the other so they cannot drift.
  //  • `testRun`   — one execution, with per-case outcomes. Pinned, not live: it is
  //    evidence, and evidence that re-reads is not evidence.
  //  • `defect`    — what broke, with the repro, the expected/actual, the severity
  //    and the journal of what the person was doing. Its own kind rather than a
  //    `task` because a defect is REPRODUCED and VERIFIED, and a task is only done.
  //
  // A `testPlan` is also the suite: a "test suite" is a plan whose cases are the
  // suite's members, so it is a connection, not a fifth kind.
  "testPlan",
  "testCase",
  "testRun",
  "defect",
  // Cross-domain kinds — `funnel` today. See SHARED_OBJECT_KINDS for why conversion
  // through stages is one object with a domain VALUE rather than one kind per funnel.
  ...SHARED_OBJECT_KINDS,
  ...HIRING_OBJECT_KINDS,
  // HR operations, plus `form` — the collection primitive declared alongside the domain
  // that exposed its absence. See `people.ts` for why hiring and people operations are
  // two vocabularies with two owning agents rather than one set called "HR".
  ...PEOPLE_OBJECT_KINDS,
  ...FOUNDER_OBJECT_KINDS,
  // The teaching and research vocabulary: the assessment loop (a cohort, an assignment,
  // a rubric, ONE SUBMISSION PER LEARNER, a gradebook), the research lifecycle in the
  // order it is gated (grant → ethics → pre-registration → protocol → consent →
  // participants → manuscript → peer review), and the three scholarly primitives no
  // business object covers — a citation, a bibliography and an equation. `academic.ts`
  // argues each one, including why a submission is a kind and not an array.
  ...ACADEMIC_OBJECT_KINDS,
  // The stages after the data: analysis that computes, a model, the run that trained
  // it, the comparison that chose between runs, the labelled set an evaluation is
  // legitimately built from, and the versioned prompt. See `dataScience.ts`.
  ...DATA_SCIENCE_OBJECT_KINDS,
  // The work a vertical company SELLS: an asset, the order against it, the visit that
  // executes it, the evidence, the certificate that permits it, the parts it consumes,
  // and the incident when it goes wrong. Every other vocabulary on this list models how
  // a company runs ITSELF; this is the first that models what it does for a customer.
  // See `operations.ts` for why it is one vocabulary and not one pack per industry.
  ...OPERATIONS_OBJECT_KINDS,
  // The secure legal FILE — an uploaded, encrypted document with a checksum, a
  // signature history and a share history, distinct from the AUTHORED `contract` in
  // `FOUNDER_OBJECT_KINDS` — and the three RECORD kinds it is held against: the entity,
  // the IP asset and the matter. See the kind's own comment above for why they are two
  // shapes in one vocabulary, and why the matter carries a qualifier.
  ...LEGAL_OBJECT_KINDS,
  // The commercial half of the motion: a priced `quote` a buyer accepts, the `sequence`
  // that follows up across channels and stops on reply, the `call` that carries what they
  // actually said, the `trial` the demo board becomes, the `trustPacket` procurement asks
  // for, and the `mutualActionPlan` both sides own. Every other vocabulary on this list
  // models how the company BUILDS; this is the first that models how it SELLS. See
  // `sellMotion.ts` for why each of the six is not one of the six sales kinds above.
  ...SELL_MOTION_OBJECT_KINDS,
  // The job search, as objects. Every other vocabulary on this list is authored by a
  // company; this is the first authored by ONE PERSON about their own working life —
  // which is why `job` is research rather than a requisition, `applicationPipeline` is a
  // `shortlist` transposed, and `runway` is a personal clock rather than a budget. See
  // `career.ts` for why none of the six folds into `HIRING_OBJECT_KINDS`.
  ...CAREER_OBJECT_KINDS,
  // The brand a generative board composes against, and the audience a send is allowed
  // to reach. Two kinds over tables (`brand_kits`, `marketing_audiences`,
  // `marketing_suppressions`) that had existed since the growth domain landed with
  // nothing on the board able to read them — which is why every creative object composed
  // unbranded and a campaign could be fired with no visible consent state. See
  // `marketing.ts` for why the brand is a bindable OBJECT rather than a canvas setting,
  // and why there is no `campaignCalendar` kind to go with the calendar surface.
  ...MARKETING_OBJECT_KINDS
];
var CREATION_CONNECTION_KINDS = [
  "data",
  "control",
  "reference",
  "presentation",
  "delivery",
  "membership",
  /**
   * `fromId` BLOCKS `toId` — the arrow points the way work flows, same convention
   * `dependencyGraph.ts#DependencyEdge` documents. It is what lets a board of tasks
   * answer "what is in the way" the same way the PMO initiative layer already does
   * (`portfolioRollup.ts#computeDependencyAnalysis`, which the shared primitive in
   * `dependencyGraph.ts` was extracted FROM): `analyzeDependencies` takes this edge
   * kind and a board's own task nodes and returns blocked-by, blocks, is-blocked and
   * the weighted critical path — see `CreationCanvas.tsx`'s `taskDependencyAnalysis`.
   */
  "blocks",
  /**
   * WHAT PROVES WHAT.
   *
   * The six kinds above all say how work FLOWS — a value moves, a step triggers, a
   * thing is mentioned, shown, delivered, or belongs to a group. None of them says
   * that one object VERIFIES another, so a board holding a requirement, the work
   * that implements it and the test that covers it could not answer either question
   * a tester is paid to answer: what is untested, and what breaks when this goes red.
   *
   * `reference` was the closest and is wrong for it — everything references
   * everything, so a coverage rollup computed over `reference` would report a board
   * as fully covered because its objects are merely connected. Coverage has to be
   * an ASSERTED edge or it means nothing.
   */
  "verifies"
];

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/types.ts
var SPEC_FLAGS = {
  none: {},
  bookkeeping: { bookkeeping: true },
  derived: { derived: true },
  derivedBookkeeping: { derived: true, bookkeeping: true },
  restrictedBookkeeping: { restricted: true, bookkeeping: true },
  deadline: { deadline: true },
  bookkeepingDeadline: { bookkeeping: true, deadline: true },
  derivedDeadline: { derived: true, deadline: true },
  /** Computed at render time by a frontend `derive` closure: never stored, never authorable. */
  computed: { computed: true },
  /** A board-reference field the frontend computes (`boardRefField`): derived and computed. */
  computedDerived: { derived: true, computed: true }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/common.ts
var COMMON_SPEC_FIELDS = {
  /** Cited evidence: a claim about the world needs a source. */
  sources: SPEC_FLAGS.bookkeeping,
  summary: SPEC_FLAGS.none,
  /** People vocabulary: the object's confidentiality level, authored per object. */
  confidentiality: SPEC_FLAGS.bookkeeping,
  /** People vocabulary: what proves each claim on an HR record. */
  evidence: SPEC_FLAGS.bookkeeping,
  /** People vocabulary: the `offer` an employment record began from; readable, never writable. */
  offerRef: SPEC_FLAGS.derivedBookkeeping,
  /** Founder money kinds: the ISO-4217 code every amount on the object is in; authored. */
  currency: SPEC_FLAGS.none,
  /** Sell-motion engagement: projected from the activity log by the share-engagement read; never authored. */
  shareUrl: SPEC_FLAGS.derived,
  shareOpens: SPEC_FLAGS.derived,
  shareLastSeenAt: SPEC_FLAGS.derived,
  engagementHotspots: SPEC_FLAGS.derived
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/academic.ts
var ACADEMIC_SPEC_FLAGS = {
  // ══ TEACHING ══
  cohort: {
    courseCode: SPEC_FLAGS.none,
    term: SPEC_FLAGS.none,
    enrolledCount: SPEC_FLAGS.none,
    deliveryMode: SPEC_FLAGS.none,
    instructors: SPEC_FLAGS.none,
    roster: SPEC_FLAGS.none,
    meetingPattern: SPEC_FLAGS.none,
    progress: SPEC_FLAGS.computed,
    ltiIssuer: SPEC_FLAGS.bookkeeping,
    ltiMembershipsUrl: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  assignment: {
    brief: SPEC_FLAGS.none,
    cohortRef: SPEC_FLAGS.none,
    releaseAt: SPEC_FLAGS.none,
    dueAt: SPEC_FLAGS.deadline,
    weight: SPEC_FLAGS.none,
    maxMarks: SPEC_FLAGS.none,
    attemptsAllowed: SPEC_FLAGS.none,
    assessmentMode: SPEC_FLAGS.none,
    rubricRef: SPEC_FLAGS.none,
    outcomes: SPEC_FLAGS.none,
    latePolicy: SPEC_FLAGS.none,
    deliverables: SPEC_FLAGS.none,
    submissionCount: SPEC_FLAGS.computed,
    markedCount: SPEC_FLAGS.computed,
    ltiLineItemUrl: SPEC_FLAGS.bookkeeping,
    sources: COMMON_SPEC_FIELDS.sources
  },
  rubric: { levels: SPEC_FLAGS.none, criteria: SPEC_FLAGS.none, totalMarks: SPEC_FLAGS.none, moderationRule: SPEC_FLAGS.none, outcomes: SPEC_FLAGS.none, summary: COMMON_SPEC_FIELDS.summary },
  submission: {
    learnerRef: SPEC_FLAGS.none,
    learnerName: SPEC_FLAGS.none,
    assignmentRef: SPEC_FLAGS.none,
    submittedAt: SPEC_FLAGS.none,
    attempt: SPEC_FLAGS.none,
    artifacts: SPEC_FLAGS.none,
    declaration: SPEC_FLAGS.none,
    // Written by the canvas itself and by the marking action, never by a model patch: a mark or ledger a model can write is an unearned one.
    integrity: SPEC_FLAGS.derived,
    placements: SPEC_FLAGS.none,
    mark: SPEC_FLAGS.derived,
    markBreakdown: SPEC_FLAGS.derived,
    feedback: SPEC_FLAGS.derived,
    lateBy: SPEC_FLAGS.computed
  },
  gradebook: {
    cohortRef: SPEC_FLAGS.none,
    assignments: SPEC_FLAGS.none,
    gradeBands: SPEC_FLAGS.none,
    marks: SPEC_FLAGS.computed,
    distribution: SPEC_FLAGS.computed,
    mean: SPEC_FLAGS.computed,
    median: SPEC_FLAGS.computed,
    passRate: SPEC_FLAGS.computed,
    moderation: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  accommodation: {
    learnerRef: SPEC_FLAGS.none,
    provisions: SPEC_FLAGS.none,
    extraTimePercent: SPEC_FLAGS.none,
    formats: SPEC_FLAGS.none,
    approvedBy: SPEC_FLAGS.none,
    expiresAt: SPEC_FLAGS.none,
    evidenceHeld: SPEC_FLAGS.none
  },
  feedbackBank: { rubricRef: SPEC_FLAGS.none, comments: SPEC_FLAGS.none, tone: SPEC_FLAGS.none, usageCount: SPEC_FLAGS.derived },
  lecture: {
    cohortRef: SPEC_FLAGS.none,
    sessionAt: SPEC_FLAGS.none,
    durationMinutes: SPEC_FLAGS.none,
    outcomes: SPEC_FLAGS.none,
    outline: SPEC_FLAGS.none,
    materials: SPEC_FLAGS.none,
    recordingUrl: SPEC_FLAGS.none,
    captionsUrl: SPEC_FLAGS.none,
    attendanceCount: SPEC_FLAGS.derived,
    attendanceRate: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  officeHours: { location: SPEC_FLAGS.none, bookingPolicy: SPEC_FLAGS.none, slots: SPEC_FLAGS.none, utilisation: SPEC_FLAGS.computed },
  curriculumMap: {
    programme: SPEC_FLAGS.none,
    accreditor: SPEC_FLAGS.none,
    reviewCycle: SPEC_FLAGS.none,
    outcomes: SPEC_FLAGS.none,
    mapping: SPEC_FLAGS.none,
    coverage: SPEC_FLAGS.computed,
    gaps: SPEC_FLAGS.computed,
    sources: COMMON_SPEC_FIELDS.sources
  },
  // ══ RESEARCH ══
  grantProposal: {
    funder: SPEC_FLAGS.none,
    scheme: SPEC_FLAGS.none,
    requestedAmount: SPEC_FLAGS.none,
    durationMonths: SPEC_FLAGS.none,
    deadlineAt: SPEC_FLAGS.deadline,
    aims: SPEC_FLAGS.none,
    workPackages: SPEC_FLAGS.none,
    budget: SPEC_FLAGS.none,
    coInvestigators: SPEC_FLAGS.none,
    impact: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  ethicsApproval: {
    committee: SPEC_FLAGS.none,
    referenceNumber: SPEC_FLAGS.none,
    protocolRef: SPEC_FLAGS.none,
    riskLevel: SPEC_FLAGS.none,
    submittedAt: SPEC_FLAGS.none,
    decisionAt: SPEC_FLAGS.none,
    expiresAt: SPEC_FLAGS.none,
    decision: SPEC_FLAGS.none,
    conditions: SPEC_FLAGS.none,
    participantsCovered: SPEC_FLAGS.none
  },
  preRegistration: {
    registry: SPEC_FLAGS.none,
    registrationId: SPEC_FLAGS.none,
    registeredAt: SPEC_FLAGS.none,
    timepoint: SPEC_FLAGS.none,
    hypotheses: SPEC_FLAGS.none,
    design: SPEC_FLAGS.none,
    sampleSizeRationale: SPEC_FLAGS.none,
    analysisPlan: SPEC_FLAGS.none,
    exclusionRules: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  protocol: {
    objective: SPEC_FLAGS.none,
    version: SPEC_FLAGS.none,
    approvedBy: SPEC_FLAGS.none,
    design: SPEC_FLAGS.none,
    materials: SPEC_FLAGS.none,
    procedure: SPEC_FLAGS.none,
    measures: SPEC_FLAGS.none,
    blinding: SPEC_FLAGS.none,
    randomization: SPEC_FLAGS.none,
    safety: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  consentForm: {
    audience: SPEC_FLAGS.none,
    language: SPEC_FLAGS.none,
    readingLevel: SPEC_FLAGS.none,
    version: SPEC_FLAGS.none,
    purposeStatement: SPEC_FLAGS.none,
    risks: SPEC_FLAGS.none,
    benefits: SPEC_FLAGS.none,
    dataUse: SPEC_FLAGS.none,
    withdrawalTerms: SPEC_FLAGS.none,
    contact: SPEC_FLAGS.none,
    approvedBy: SPEC_FLAGS.none
  },
  participantPool: {
    targetN: SPEC_FLAGS.none,
    recruitedN: SPEC_FLAGS.none,
    consentedN: SPEC_FLAGS.none,
    sourceDescription: SPEC_FLAGS.none,
    inclusionCriteria: SPEC_FLAGS.none,
    exclusionCriteria: SPEC_FLAGS.none,
    recruitmentChannels: SPEC_FLAGS.none,
    compensation: SPEC_FLAGS.none,
    demographics: SPEC_FLAGS.none,
    consentRate: SPEC_FLAGS.computed
  },
  dataManagementPlan: {
    funderPolicy: SPEC_FLAGS.none,
    dataTypes: SPEC_FLAGS.none,
    personalData: SPEC_FLAGS.none,
    storage: SPEC_FLAGS.none,
    retentionYears: SPEC_FLAGS.none,
    repository: SPEC_FLAGS.none,
    doi: SPEC_FLAGS.none,
    licence: SPEC_FLAGS.none,
    accessConditions: SPEC_FLAGS.none,
    sharingRestrictions: SPEC_FLAGS.none
  },
  literatureReview: {
    question: SPEC_FLAGS.none,
    databases: SPEC_FLAGS.none,
    searchStrings: SPEC_FLAGS.none,
    searchedAt: SPEC_FLAGS.none,
    inclusionCriteria: SPEC_FLAGS.none,
    screening: SPEC_FLAGS.none,
    included: SPEC_FLAGS.none,
    synthesis: SPEC_FLAGS.none,
    gaps: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  hypothesis: {
    statement: SPEC_FLAGS.none,
    variables: SPEC_FLAGS.none,
    predictedDirection: SPEC_FLAGS.none,
    falsifiableBy: SPEC_FLAGS.none,
    priorEvidence: SPEC_FLAGS.none,
    testResult: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  manuscript: {
    targetJournal: SPEC_FLAGS.none,
    manuscriptType: SPEC_FLAGS.none,
    abstract: SPEC_FLAGS.none,
    keywords: SPEC_FLAGS.none,
    authors: SPEC_FLAGS.none,
    sections: SPEC_FLAGS.none,
    citationStyle: SPEC_FLAGS.none,
    wordCount: SPEC_FLAGS.none,
    doi: SPEC_FLAGS.none,
    preprintUrl: SPEC_FLAGS.none,
    dataAvailability: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  peerReview: {
    manuscriptRef: SPEC_FLAGS.none,
    venue: SPEC_FLAGS.none,
    reviewerRole: SPEC_FLAGS.none,
    dueAt: SPEC_FLAGS.deadline,
    recommendation: SPEC_FLAGS.none,
    summaryAssessment: SPEC_FLAGS.none,
    majorPoints: SPEC_FLAGS.none,
    minorPoints: SPEC_FLAGS.none,
    competingInterests: SPEC_FLAGS.none,
    confidentialToEditor: SPEC_FLAGS.none
  },
  // ══ SCHOLARLY PRIMITIVES ══
  citation: {
    citationType: SPEC_FLAGS.none,
    authors: SPEC_FLAGS.none,
    year: SPEC_FLAGS.none,
    container: SPEC_FLAGS.none,
    publisher: SPEC_FLAGS.none,
    volume: SPEC_FLAGS.none,
    issue: SPEC_FLAGS.none,
    pages: SPEC_FLAGS.none,
    doi: SPEC_FLAGS.none,
    url: SPEC_FLAGS.none,
    accessedAt: SPEC_FLAGS.none,
    citationKey: SPEC_FLAGS.none,
    citationStyle: SPEC_FLAGS.none,
    formatted: SPEC_FLAGS.derived
  },
  bibliography: { citationStyle: SPEC_FLAGS.none, sortOrder: SPEC_FLAGS.none, entries: SPEC_FLAGS.none, entryCount: SPEC_FLAGS.computed, formatted: SPEC_FLAGS.derived },
  equation: { tex: SPEC_FLAGS.none, equationNumber: SPEC_FLAGS.none, altText: SPEC_FLAGS.none, variables: SPEC_FLAGS.none, assumptions: SPEC_FLAGS.none, derivation: SPEC_FLAGS.none, sources: COMMON_SPEC_FIELDS.sources }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/career.ts
var CAREER_SPEC_FLAGS = {
  job: {
    employer: SPEC_FLAGS.none,
    location: SPEC_FLAGS.none,
    compensation: SPEC_FLAGS.none,
    postingUrl: SPEC_FLAGS.none,
    postedAt: SPEC_FLAGS.none,
    closesAt: SPEC_FLAGS.deadline,
    requirements: SPEC_FLAGS.none,
    matchScore: SPEC_FLAGS.none,
    matchedSkills: SPEC_FLAGS.none,
    missingSkills: SPEC_FLAGS.none,
    verdict: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources,
    summary: COMMON_SPEC_FIELDS.summary
  },
  jobApplication: {
    jobRef: SPEC_FLAGS.none,
    // The lifecycle lives on the `job_proposals` row this projects; the card never asserts it.
    proposalRef: SPEC_FLAGS.bookkeeping,
    stage: SPEC_FLAGS.none,
    submittedAt: SPEC_FLAGS.none,
    lastResponseAt: SPEC_FLAGS.none,
    followUpAt: SPEC_FLAGS.deadline,
    channel: SPEC_FLAGS.none,
    contact: SPEC_FLAGS.none,
    resumeRef: SPEC_FLAGS.none,
    coverLetterRef: SPEC_FLAGS.none,
    offerTerms: SPEC_FLAGS.none,
    daysSinceResponse: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  applicationPipeline: {
    seeking: SPEC_FLAGS.none,
    weeklyTarget: SPEC_FLAGS.none,
    applications: SPEC_FLAGS.none,
    total: SPEC_FLAGS.computed,
    open: SPEC_FLAGS.computed,
    responseRate: SPEC_FLAGS.computed,
    interviewRate: SPEC_FLAGS.computed,
    longestSilence: SPEC_FLAGS.computed,
    bottleneck: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  coverLetter: {
    jobRef: SPEC_FLAGS.none,
    addressedTo: SPEC_FLAGS.none,
    hook: SPEC_FLAGS.none,
    body: SPEC_FLAGS.none,
    evidence: SPEC_FLAGS.none,
    referees: SPEC_FLAGS.none,
    wordCount: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  interviewPrep: {
    jobRef: SPEC_FLAGS.none,
    interviewType: SPEC_FLAGS.none,
    scheduledAt: SPEC_FLAGS.deadline,
    panel: SPEC_FLAGS.none,
    questions: SPEC_FLAGS.none,
    riskAreas: SPEC_FLAGS.none,
    questionsToAsk: SPEC_FLAGS.none,
    stories: SPEC_FLAGS.none,
    rehearsed: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  runway: {
    currency: SPEC_FLAGS.bookkeeping,
    savings: SPEC_FLAGS.none,
    monthlyExpenses: SPEC_FLAGS.none,
    monthlyIncome: SPEC_FLAGS.none,
    expectedInflows: SPEC_FLAGS.none,
    expectedOutflows: SPEC_FLAGS.none,
    projection: SPEC_FLAGS.derived,
    netMonthlyBurn: SPEC_FLAGS.computed,
    weeksRemaining: SPEC_FLAGS.computed,
    pressure: SPEC_FLAGS.computed,
    assumptions: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  timecard: {
    // The lifecycle lives on the `timecards` row this projects; a card that could set its own status would approve its own invoice.
    timecardRef: SPEC_FLAGS.bookkeeping,
    engagement: SPEC_FLAGS.none,
    periodStart: SPEC_FLAGS.none,
    periodEnd: SPEC_FLAGS.none,
    state: SPEC_FLAGS.derived,
    entries: SPEC_FLAGS.none,
    rate: SPEC_FLAGS.none,
    currency: SPEC_FLAGS.bookkeeping,
    submittedAt: SPEC_FLAGS.derived,
    approvedAt: SPEC_FLAGS.derived,
    dueAt: SPEC_FLAGS.deadline,
    rejectReason: SPEC_FLAGS.derived,
    totalHours: SPEC_FLAGS.computed,
    billableHours: SPEC_FLAGS.computed,
    billableShare: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/dataArchitecture.ts
var DATA_ARCHITECTURE_SPEC_FLAGS = {
  // `connectionId` binds a source to a real integration credential and is set by the connect flow, never asserted by a patch.
  datasource: {
    sql: SPEC_FLAGS.none,
    tables: SPEC_FLAGS.none,
    relationships: SPEC_FLAGS.none,
    scanned: SPEC_FLAGS.none,
    summary: SPEC_FLAGS.none,
    columns: SPEC_FLAGS.none,
    rows: SPEC_FLAGS.none,
    rowCount: SPEC_FLAGS.none,
    sampleRows: SPEC_FLAGS.none,
    fetchedAt: SPEC_FLAGS.none,
    lineage: SPEC_FLAGS.none,
    producedAt: SPEC_FLAGS.none,
    connectionId: SPEC_FLAGS.derived,
    provider: SPEC_FLAGS.derived,
    providerLabel: SPEC_FLAGS.derived
  },
  erd: { dataModel: SPEC_FLAGS.none, dialect: SPEC_FLAGS.none, notes: SPEC_FLAGS.none, summary: SPEC_FLAGS.none, sources: SPEC_FLAGS.none, sourceObjectId: SPEC_FLAGS.none, ddl: SPEC_FLAGS.derived, mermaid: SPEC_FLAGS.derived, issues: SPEC_FLAGS.derived },
  dataContract: { dataContract: SPEC_FLAGS.none, violations: SPEC_FLAGS.none, verdict: SPEC_FLAGS.none, summary: SPEC_FLAGS.none, sourceDatasetId: SPEC_FLAGS.none, fetchedAt: SPEC_FLAGS.none },
  dataQuality: { checks: SPEC_FLAGS.none, results: SPEC_FLAGS.none, verdict: SPEC_FLAGS.none, score: SPEC_FLAGS.none, summary: SPEC_FLAGS.none, sourceDatasetId: SPEC_FLAGS.none, lastRunAt: SPEC_FLAGS.none },
  // The DEFINITION of a number, not a reading of one; `value`/`series` are the last evaluation, written by the compute action.
  metric: { definition: SPEC_FLAGS.none, sourceObjectId: SPEC_FLAGS.none, value: SPEC_FLAGS.none, series: SPEC_FLAGS.none, summary: SPEC_FLAGS.none, fetchedAt: SPEC_FLAGS.none, lineage: SPEC_FLAGS.none, producedAt: SPEC_FLAGS.none },
  lineage: { lineageNodes: SPEC_FLAGS.none, lineageEdges: SPEC_FLAGS.none, staleDerivatives: SPEC_FLAGS.none, summary: SPEC_FLAGS.none, focusObjectId: SPEC_FLAGS.none }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/dataScience.ts
var DATA_SCIENCE_SPEC_FLAGS = {
  notebook: {
    language: SPEC_FLAGS.none,
    sourceObjectId: SPEC_FLAGS.none,
    cells: SPEC_FLAGS.none,
    outputs: SPEC_FLAGS.derived,
    lastRunAt: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  model: {
    task: SPEC_FLAGS.none,
    baseModel: SPEC_FLAGS.none,
    lifecycle: SPEC_FLAGS.none,
    hyperparameters: SPEC_FLAGS.none,
    trainingDatasetId: SPEC_FLAGS.none,
    metrics: SPEC_FLAGS.none,
    intendedUse: SPEC_FLAGS.none,
    limitations: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  // What a training job recorded is evidence: readable, never authorable.
  trainingRun: {
    jobId: SPEC_FLAGS.derived,
    datasetObjectId: SPEC_FLAGS.none,
    baseModel: SPEC_FLAGS.derived,
    hyperparameters: SPEC_FLAGS.derived,
    runStatus: SPEC_FLAGS.derived,
    lossCurve: SPEC_FLAGS.derived,
    scorecard: SPEC_FLAGS.derived,
    evaluatedAt: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  runComparison: {
    rankBy: SPEC_FLAGS.none,
    baselineRunId: SPEC_FLAGS.none,
    runs: SPEC_FLAGS.derived,
    verdict: SPEC_FLAGS.derived,
    recommendations: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  labelSet: {
    sourceDatasetId: SPEC_FLAGS.none,
    question: SPEC_FLAGS.none,
    options: SPEC_FLAGS.none,
    guidelines: SPEC_FLAGS.none,
    samples: SPEC_FLAGS.derived,
    labels: SPEC_FLAGS.derived,
    // Computed from the labels on the card, never stored.
    agreement: SPEC_FLAGS.computedDerived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  prompt: {
    body: SPEC_FLAGS.none,
    variables: SPEC_FLAGS.none,
    // Bookkeeping rather than derived: the prompt library, not the card, is the record, and the tools that write them read FROM it.
    entryId: SPEC_FLAGS.bookkeeping,
    versions: SPEC_FLAGS.bookkeeping,
    activeVersion: SPEC_FLAGS.none,
    evaluationId: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/founder.ts
var FOUNDER_SPEC_FLAGS = {
  company: {
    legalName: SPEC_FLAGS.none,
    sector: SPEC_FLAGS.none,
    stage: SPEC_FLAGS.none,
    headcount: SPEC_FLAGS.none,
    arr: SPEC_FLAGS.none,
    website: SPEC_FLAGS.none,
    geography: SPEC_FLAGS.none,
    offerings: SPEC_FLAGS.none,
    differentiators: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  competitor: {
    website: SPEC_FLAGS.none,
    headquarters: SPEC_FLAGS.none,
    estimatedRevenue: SPEC_FLAGS.none,
    employeeRange: SPEC_FLAGS.none,
    positioning: SPEC_FLAGS.none,
    locations: SPEC_FLAGS.none,
    pricingModel: SPEC_FLAGS.none,
    strengths: SPEC_FLAGS.none,
    weaknesses: SPEC_FLAGS.none,
    segmentsServed: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  customerSegment: {
    sizeEstimate: SPEC_FLAGS.none,
    valueEstimate: SPEC_FLAGS.none,
    fitScore: SPEC_FLAGS.none,
    geography: SPEC_FLAGS.none,
    pains: SPEC_FLAGS.none,
    buyingTriggers: SPEC_FLAGS.none,
    channels: SPEC_FLAGS.none,
    currentProvider: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  gtmPlan: {
    motion: SPEC_FLAGS.none,
    salesCycleDays: SPEC_FLAGS.none,
    targetCac: SPEC_FLAGS.none,
    targetLtv: SPEC_FLAGS.none,
    segments: SPEC_FLAGS.none,
    channels: SPEC_FLAGS.none,
    offer: SPEC_FLAGS.none,
    proofPoints: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  marketSize: {
    method: SPEC_FLAGS.none,
    potentialCustomers: SPEC_FLAGS.none,
    serviceableCustomers: SPEC_FLAGS.none,
    reachableCustomers: SPEC_FLAGS.none,
    arpa: SPEC_FLAGS.none,
    achievableShare: SPEC_FLAGS.none,
    topDownMarket: SPEC_FLAGS.none,
    topDownShare: SPEC_FLAGS.none,
    // TAM / SAM / SOM and the triangulation gap are computed by the contract's `computeMarketSize`; the card never stores them.
    tam: SPEC_FLAGS.computedDerived,
    sam: SPEC_FLAGS.computedDerived,
    som: SPEC_FLAGS.computedDerived,
    triangulationGap: SPEC_FLAGS.computedDerived,
    sizeCheck: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  exitScenario: {
    companyRef: SPEC_FLAGS.bookkeeping,
    exitValue: SPEC_FLAGS.none,
    debt: SPEC_FLAGS.none,
    vesting: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  battlecard: {
    againstCompetitor: SPEC_FLAGS.none,
    wedge: SPEC_FLAGS.none,
    targetSegments: SPEC_FLAGS.none,
    switchTriggers: SPEC_FLAGS.none,
    talkTrack: SPEC_FLAGS.none,
    objections: SPEC_FLAGS.none,
    switchOffer: SPEC_FLAGS.none,
    doNotSay: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  idea: {
    stage: SPEC_FLAGS.bookkeeping,
    scratch: SPEC_FLAGS.none,
    problem: SPEC_FLAGS.none,
    segment: SPEC_FLAGS.none,
    riskiestAssumptions: SPEC_FLAGS.none,
    nextStep: SPEC_FLAGS.none,
    testedBy: SPEC_FLAGS.none,
    evidence: SPEC_FLAGS.computed,
    promotedTo: SPEC_FLAGS.none,
    capturedAt: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  customerInterview: {
    participant: SPEC_FLAGS.none,
    segment: SPEC_FLAGS.none,
    heldAt: SPEC_FLAGS.none,
    questions: SPEC_FLAGS.none,
    painsHeard: SPEC_FLAGS.none,
    quotes: SPEC_FLAGS.none,
    verdict: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  experiment: {
    hypothesis: SPEC_FLAGS.none,
    primaryMetric: SPEC_FLAGS.none,
    sampleSize: SPEC_FLAGS.none,
    result: SPEC_FLAGS.none,
    abTestKey: SPEC_FLAGS.bookkeeping,
    trafficAllocation: SPEC_FLAGS.derived,
    variants: SPEC_FLAGS.none,
    evidence: SPEC_FLAGS.computed,
    significance: SPEC_FLAGS.computed,
    verdict: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  decision: {
    question: SPEC_FLAGS.none,
    chosen: SPEC_FLAGS.none,
    decidedBy: SPEC_FLAGS.none,
    decidedAt: SPEC_FLAGS.none,
    reversibility: SPEC_FLAGS.none,
    options: SPEC_FLAGS.none,
    rationale: SPEC_FLAGS.none,
    revisitWhen: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  risk: {
    description: SPEC_FLAGS.none,
    likelihood: SPEC_FLAGS.none,
    impact: SPEC_FLAGS.none,
    owner: SPEC_FLAGS.none,
    mitigation: SPEC_FLAGS.none,
    reviewedAt: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  objective: {
    owner: SPEC_FLAGS.none,
    period: SPEC_FLAGS.none,
    progress: SPEC_FLAGS.none,
    keyResults: SPEC_FLAGS.none,
    rationale: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources
  },
  liveMetric: {
    value: SPEC_FLAGS.none,
    unit: SPEC_FLAGS.none,
    target: SPEC_FLAGS.none,
    trend: SPEC_FLAGS.none,
    binding: SPEC_FLAGS.none,
    series: SPEC_FLAGS.bookkeeping,
    fetchedAt: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  trigger: {
    watches: SPEC_FLAGS.none,
    watchesField: SPEC_FLAGS.none,
    comparator: SPEC_FLAGS.none,
    threshold: SPEC_FLAGS.none,
    state: SPEC_FLAGS.bookkeeping,
    lastEvaluatedAt: SPEC_FLAGS.bookkeeping,
    thenDo: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  pricing: {
    model: SPEC_FLAGS.none,
    grossMargin: SPEC_FLAGS.none,
    paybackMonths: SPEC_FLAGS.none,
    tiers: SPEC_FLAGS.none,
    unitEconomics: SPEC_FLAGS.none,
    competitorPricing: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  },
  capTable: {
    // The one authored field: the join to the company this card is the cap table OF. Everything else is folded from the ledger.
    companyRef: SPEC_FLAGS.bookkeeping,
    asOf: SPEC_FLAGS.derived,
    holders: SPEC_FLAGS.derived,
    issued: SPEC_FLAGS.derived,
    fullyDiluted: SPEC_FLAGS.derived,
    poolAuthorized: SPEC_FLAGS.derived,
    poolUnallocated: SPEC_FLAGS.derived,
    convertibles: SPEC_FLAGS.derived,
    ownershipCheck: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  equityGrant: {
    reference: SPEC_FLAGS.bookkeeping,
    holder: SPEC_FLAGS.none,
    shareClass: SPEC_FLAGS.none,
    instrument: SPEC_FLAGS.none,
    quantity: SPEC_FLAGS.derived,
    vested: SPEC_FLAGS.derived,
    vestingStartAt: SPEC_FLAGS.none,
    vestingMonths: SPEC_FLAGS.none,
    cliffMonths: SPEC_FLAGS.none,
    vestingFrequency: SPEC_FLAGS.none,
    acceleration: SPEC_FLAGS.none,
    // The cliff is written by the sync and is the first ownership date a `trigger` can watch.
    cliffAt: SPEC_FLAGS.derivedDeadline,
    daysToCliff: SPEC_FLAGS.computed,
    unvested: SPEC_FLAGS.computed,
    vestedPercent: SPEC_FLAGS.computed,
    pricePerShare: SPEC_FLAGS.none,
    fmvPerShare: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  convertible: {
    reference: SPEC_FLAGS.bookkeeping,
    instrumentKind: SPEC_FLAGS.none,
    holder: SPEC_FLAGS.none,
    principal: SPEC_FLAGS.none,
    valuationCap: SPEC_FLAGS.none,
    discountPercent: SPEC_FLAGS.none,
    postMoney: SPEC_FLAGS.none,
    interestRate: SPEC_FLAGS.none,
    maturesAt: SPEC_FLAGS.deadline,
    convertsInto: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  fundingRound: {
    roundType: SPEC_FLAGS.none,
    instrument: SPEC_FLAGS.bookkeeping,
    leadInvestor: SPEC_FLAGS.bookkeeping,
    roundStatus: SPEC_FLAGS.bookkeeping,
    targetAmount: SPEC_FLAGS.none,
    committed: SPEC_FLAGS.bookkeeping,
    valuation: SPEC_FLAGS.none,
    closeTarget: SPEC_FLAGS.deadline,
    useOfFunds: SPEC_FLAGS.none,
    investors: SPEC_FLAGS.derived,
    syncedAt: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  investorUpdate: {
    period: SPEC_FLAGS.none,
    highlights: SPEC_FLAGS.none,
    lowlights: SPEC_FLAGS.none,
    metrics: SPEC_FLAGS.none,
    asks: SPEC_FLAGS.none,
    recipients: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  dataRoom: {
    audience: SPEC_FLAGS.none,
    dataRoomId: SPEC_FLAGS.bookkeeping,
    readiness: SPEC_FLAGS.derived,
    documents: SPEC_FLAGS.derived,
    unstampable: SPEC_FLAGS.derived,
    ndaRequired: SPEC_FLAGS.derived,
    watermark: SPEC_FLAGS.derived,
    expiresAt: SPEC_FLAGS.derivedDeadline,
    recipientName: SPEC_FLAGS.bookkeeping,
    recipientEmail: SPEC_FLAGS.bookkeeping,
    ndaState: SPEC_FLAGS.bookkeeping,
    ndaSignatureRequestId: SPEC_FLAGS.bookkeeping,
    shares: SPEC_FLAGS.derived,
    views: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  budget: {
    period: SPEC_FLAGS.none,
    currency: COMMON_SPEC_FIELDS.currency,
    plannedTotal: SPEC_FLAGS.none,
    actualTotal: SPEC_FLAGS.bookkeeping,
    variance: SPEC_FLAGS.none,
    lines: SPEC_FLAGS.none,
    assumptions: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  forecast: {
    horizon: SPEC_FLAGS.none,
    currency: COMMON_SPEC_FIELDS.currency,
    basis: SPEC_FLAGS.none,
    runwayMonths: SPEC_FLAGS.none,
    drivers: SPEC_FLAGS.none,
    scenarios: SPEC_FLAGS.none,
    periods: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  invoice: {
    customer: SPEC_FLAGS.none,
    // Board-reference fields the frontend computes (`counterpartyAccountField`, `boardRefField`): derived and computed.
    customerAccount: SPEC_FLAGS.computedDerived,
    invoiceNumber: SPEC_FLAGS.none,
    contractRef: SPEC_FLAGS.none,
    obligationRef: SPEC_FLAGS.none,
    contractObligation: SPEC_FLAGS.computedDerived,
    customerEmail: SPEC_FLAGS.none,
    currency: COMMON_SPEC_FIELDS.currency,
    amount: SPEC_FLAGS.none,
    issuedAt: SPEC_FLAGS.none,
    dueAt: SPEC_FLAGS.deadline,
    paidAmount: SPEC_FLAGS.none,
    ageingDays: SPEC_FLAGS.bookkeeping,
    lineItems: SPEC_FLAGS.none,
    collection: SPEC_FLAGS.bookkeeping,
    collectionMode: SPEC_FLAGS.none,
    issuedBy: SPEC_FLAGS.bookkeeping,
    paymentLink: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  bill: {
    vendor: SPEC_FLAGS.none,
    vendorAccount: SPEC_FLAGS.computedDerived,
    reference: SPEC_FLAGS.none,
    contractRef: SPEC_FLAGS.none,
    obligationRef: SPEC_FLAGS.none,
    contractObligation: SPEC_FLAGS.computedDerived,
    currency: COMMON_SPEC_FIELDS.currency,
    amount: SPEC_FLAGS.none,
    dueAt: SPEC_FLAGS.deadline,
    category: SPEC_FLAGS.none,
    approvedBy: SPEC_FLAGS.bookkeeping,
    recurring: SPEC_FLAGS.none,
    risks: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  payRun: {
    source: SPEC_FLAGS.none,
    externalRef: SPEC_FLAGS.bookkeeping,
    currency: COMMON_SPEC_FIELDS.currency,
    periodStart: SPEC_FLAGS.none,
    periodEnd: SPEC_FLAGS.none,
    paidAt: SPEC_FLAGS.none,
    grossAmount: SPEC_FLAGS.none,
    employerTaxes: SPEC_FLAGS.none,
    totalCost: SPEC_FLAGS.none,
    employeeCount: SPEC_FLAGS.none,
    lines: SPEC_FLAGS.none,
    syncedAt: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  contract: {
    reference: SPEC_FLAGS.none,
    counterparty: SPEC_FLAGS.none,
    counterpartyAccount: SPEC_FLAGS.computedDerived,
    contractType: SPEC_FLAGS.none,
    effectiveAt: SPEC_FLAGS.none,
    renewsAt: SPEC_FLAGS.deadline,
    currency: COMMON_SPEC_FIELDS.currency,
    valueAmount: SPEC_FLAGS.none,
    obligations: SPEC_FLAGS.none,
    // The earliest obligation still owed: computed from `obligations` by the shared engine, and the second clock a `trigger` can watch.
    nextObligationAt: { deadline: true, computed: true },
    obligationCoverage: SPEC_FLAGS.computed,
    documentBody: SPEC_FLAGS.none,
    templateKey: SPEC_FLAGS.bookkeeping,
    risks: SPEC_FLAGS.none,
    signatureState: SPEC_FLAGS.bookkeeping,
    signatureRequestId: SPEC_FLAGS.bookkeeping,
    signedAt: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  account: {
    partyRef: SPEC_FLAGS.none,
    relationship: SPEC_FLAGS.none,
    legalName: SPEC_FLAGS.none,
    owner: SPEC_FLAGS.none,
    website: SPEC_FLAGS.none,
    segment: SPEC_FLAGS.none,
    since: SPEC_FLAGS.none,
    alsoKnownAs: SPEC_FLAGS.none,
    contacts: SPEC_FLAGS.none,
    history: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary,
    sources: COMMON_SPEC_FIELDS.sources
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/hiring.ts
var HIRING_SPEC_FLAGS = {
  candidate: {
    headline: SPEC_FLAGS.none,
    location: SPEC_FLAGS.none,
    source: SPEC_FLAGS.none,
    stage: SPEC_FLAGS.none,
    yearsExperience: SPEC_FLAGS.none,
    fitScore: SPEC_FLAGS.none,
    skills: SPEC_FLAGS.none,
    links: SPEC_FLAGS.none,
    postingRef: SPEC_FLAGS.bookkeeping,
    resumeRef: SPEC_FLAGS.bookkeeping,
    lastTouchAt: SPEC_FLAGS.bookkeeping,
    consentBasis: SPEC_FLAGS.bookkeeping,
    consentAt: SPEC_FLAGS.bookkeeping,
    retainUntil: SPEC_FLAGS.bookkeeping,
    // Self-identified EEO data: it must exist so the data has a lawful home, and the model must neither write nor read it.
    selfIdentification: SPEC_FLAGS.restrictedBookkeeping,
    notes: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  talentPool: {
    criteria: SPEC_FLAGS.none,
    channels: SPEC_FLAGS.none,
    poolSize: SPEC_FLAGS.none,
    members: SPEC_FLAGS.none,
    exclusions: SPEC_FLAGS.none,
    refreshedAt: SPEC_FLAGS.bookkeeping,
    sources: COMMON_SPEC_FIELDS.sources,
    summary: COMMON_SPEC_FIELDS.summary
  },
  jobPosting: {
    postingId: SPEC_FLAGS.bookkeeping,
    level: SPEC_FLAGS.none,
    location: SPEC_FLAGS.none,
    employmentType: SPEC_FLAGS.none,
    headcount: SPEC_FLAGS.none,
    compBand: SPEC_FLAGS.none,
    hiringManager: SPEC_FLAGS.none,
    targetStartDate: SPEC_FLAGS.none,
    mustHaves: SPEC_FLAGS.none,
    niceToHaves: SPEC_FLAGS.none,
    responsibilities: SPEC_FLAGS.none,
    distribution: SPEC_FLAGS.bookkeeping,
    postingUrl: SPEC_FLAGS.bookkeeping,
    applicantCount: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  shortlist: {
    postingRef: SPEC_FLAGS.bookkeeping,
    method: SPEC_FLAGS.none,
    ranked: SPEC_FLAGS.none,
    knockouts: SPEC_FLAGS.none,
    reviewedCount: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  interviewLoop: {
    stages: SPEC_FLAGS.none,
    candidateRef: SPEC_FLAGS.bookkeeping,
    panel: SPEC_FLAGS.none,
    candidateTimezone: SPEC_FLAGS.none,
    kit: SPEC_FLAGS.none,
    bookingUrl: SPEC_FLAGS.bookkeeping,
    bookingExpiresAt: SPEC_FLAGS.bookkeeping,
    scheduledAt: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  scorecard: {
    candidateRef: SPEC_FLAGS.bookkeeping,
    interviewerRef: SPEC_FLAGS.bookkeeping,
    stage: SPEC_FLAGS.none,
    attributes: SPEC_FLAGS.none,
    overall: SPEC_FLAGS.none,
    recommendation: SPEC_FLAGS.none,
    submittedAt: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  offer: {
    candidateRef: SPEC_FLAGS.bookkeeping,
    postingRef: SPEC_FLAGS.bookkeeping,
    candidateEmail: SPEC_FLAGS.none,
    baseSalary: SPEC_FLAGS.none,
    bonus: SPEC_FLAGS.none,
    equity: SPEC_FLAGS.none,
    startDate: SPEC_FLAGS.none,
    expiresAt: SPEC_FLAGS.deadline,
    approvals: SPEC_FLAGS.bookkeeping,
    terms: SPEC_FLAGS.none,
    signatureState: SPEC_FLAGS.bookkeeping,
    signedAt: SPEC_FLAGS.bookkeeping,
    signatureRequestId: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  placement: {
    candidateRef: SPEC_FLAGS.bookkeeping,
    postingRef: SPEC_FLAGS.bookkeeping,
    client: SPEC_FLAGS.none,
    // The frontend's shared counterparty resolver computes this from `client`; it is read-only.
    clientAccount: SPEC_FLAGS.computedDerived,
    startedAt: SPEC_FLAGS.none,
    feeAmount: SPEC_FLAGS.none,
    feeBasis: SPEC_FLAGS.none,
    splits: SPEC_FLAGS.bookkeeping,
    guaranteeDays: SPEC_FLAGS.none,
    guaranteeEndsAt: SPEC_FLAGS.bookkeeping,
    invoiceState: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/legal.ts
var LEGAL_SPEC_FLAGS = {
  // Every field describes a real uploaded file and the real events that happened to it, so all of it is bookkeeping.
  legalDocument: {
    category: SPEC_FLAGS.bookkeeping,
    entityId: SPEC_FLAGS.bookkeeping,
    matterId: SPEC_FLAGS.bookkeeping,
    ipId: SPEC_FLAGS.bookkeeping,
    documentId: SPEC_FLAGS.bookkeeping,
    artifactId: SPEC_FLAGS.bookkeeping,
    checksum: SPEC_FLAGS.bookkeeping,
    mime: SPEC_FLAGS.bookkeeping,
    byteSize: SPEC_FLAGS.bookkeeping,
    documentStatus: SPEC_FLAGS.bookkeeping,
    signatureRequestId: SPEC_FLAGS.bookkeeping,
    signedAt: SPEC_FLAGS.bookkeeping,
    activeShares: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  legalEntity: {
    recordId: SPEC_FLAGS.bookkeeping,
    legalName: SPEC_FLAGS.bookkeeping,
    entityType: SPEC_FLAGS.bookkeeping,
    jurisdiction: SPEC_FLAGS.bookkeeping,
    registrationNumber: SPEC_FLAGS.bookkeeping,
    formedAt: SPEC_FLAGS.bookkeeping,
    registeredAgent: SPEC_FLAGS.bookkeeping,
    registeredAddress: SPEC_FLAGS.bookkeeping,
    renewsAt: SPEC_FLAGS.bookkeepingDeadline,
    entityStatus: SPEC_FLAGS.bookkeeping,
    parentEntity: SPEC_FLAGS.bookkeeping,
    registrations: SPEC_FLAGS.bookkeeping,
    notes: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  ipAsset: {
    recordId: SPEC_FLAGS.bookkeeping,
    ipKind: SPEC_FLAGS.bookkeeping,
    jurisdiction: SPEC_FLAGS.bookkeeping,
    classification: SPEC_FLAGS.bookkeeping,
    registrationNumber: SPEC_FLAGS.bookkeeping,
    filedAt: SPEC_FLAGS.bookkeeping,
    grantedAt: SPEC_FLAGS.bookkeeping,
    renewsAt: SPEC_FLAGS.bookkeepingDeadline,
    ipStatus: SPEC_FLAGS.bookkeeping,
    assignedFrom: SPEC_FLAGS.bookkeeping,
    assignedAt: SPEC_FLAGS.bookkeeping,
    owner: SPEC_FLAGS.bookkeeping,
    entityName: SPEC_FLAGS.bookkeeping,
    // Computed from `assignedFrom` and `assignedAt` on the card.
    assignment: SPEC_FLAGS.computed,
    notes: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  legalMatter: {
    recordId: SPEC_FLAGS.bookkeeping,
    matterKind: SPEC_FLAGS.bookkeeping,
    counterparty: SPEC_FLAGS.bookkeeping,
    // The frontend's shared counterparty resolver computes this from `counterparty`; it is read-only.
    counterpartyAccount: SPEC_FLAGS.computedDerived,
    counsel: SPEC_FLAGS.bookkeeping,
    owner: SPEC_FLAGS.bookkeeping,
    matterStatus: SPEC_FLAGS.bookkeeping,
    exposure: SPEC_FLAGS.bookkeeping,
    currency: SPEC_FLAGS.bookkeeping,
    exposureAmount: SPEC_FLAGS.bookkeeping,
    spendToDate: SPEC_FLAGS.bookkeeping,
    // Arithmetic over `spendToDate` and `exposureAmount` on the card.
    spendAgainstExposure: SPEC_FLAGS.computed,
    openedAt: SPEC_FLAGS.bookkeeping,
    nextActionAt: SPEC_FLAGS.bookkeepingDeadline,
    closedAt: SPEC_FLAGS.bookkeeping,
    timeline: SPEC_FLAGS.bookkeeping,
    entityName: SPEC_FLAGS.bookkeeping,
    notes: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/marketing.ts
var MARKETING_SPEC_FLAGS = {
  brandKit: {
    brandKitId: SPEC_FLAGS.bookkeeping,
    palette: SPEC_FLAGS.none,
    typography: SPEC_FLAGS.none,
    logoUrl: SPEC_FLAGS.none,
    logoDarkUrl: SPEC_FLAGS.none,
    voice: SPEC_FLAGS.none,
    doNotSay: SPEC_FLAGS.none,
    // Counted from the board by a `derive` closure, never typed.
    boundObjects: SPEC_FLAGS.computed,
    sources: COMMON_SPEC_FIELDS.sources,
    summary: COMMON_SPEC_FIELDS.summary
  },
  audience: {
    audienceId: SPEC_FLAGS.bookkeeping,
    rules: SPEC_FLAGS.none,
    consentBasis: SPEC_FLAGS.none,
    consentEvidence: SPEC_FLAGS.none,
    // Written by the refresh, never typed.
    size: SPEC_FLAGS.derived,
    suppressedCount: SPEC_FLAGS.derived,
    sendableCount: SPEC_FLAGS.computed,
    suppressedShare: SPEC_FLAGS.computed,
    refreshedAt: SPEC_FLAGS.derived,
    sources: COMMON_SPEC_FIELDS.sources,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/model.ts
var MODEL_SPEC_FLAGS = {
  llm: {
    model: SPEC_FLAGS.none,
    instructions: SPEC_FLAGS.none,
    parameters: SPEC_FLAGS.none,
    promptObjectId: SPEC_FLAGS.none,
    costPerMillionInput: SPEC_FLAGS.none,
    costPerMillionOutput: SPEC_FLAGS.none,
    tokensPerRequestIn: SPEC_FLAGS.none,
    tokensPerRequestOut: SPEC_FLAGS.none,
    monthlyRequests: SPEC_FLAGS.none,
    cacheHitRate: SPEC_FLAGS.none,
    latencyP50Ms: SPEC_FLAGS.none,
    latencyP95Ms: SPEC_FLAGS.none,
    costPerRequest: SPEC_FLAGS.computed,
    projectedMonthlyCost: SPEC_FLAGS.computed,
    monthlyTokens: SPEC_FLAGS.computed,
    outputShare: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/operations.ts
var OPERATIONS_SPEC_FLAGS = {
  serviceAsset: {
    assetTag: SPEC_FLAGS.none,
    assetClass: SPEC_FLAGS.none,
    discipline: SPEC_FLAGS.bookkeeping,
    site: SPEC_FLAGS.none,
    makeModel: SPEC_FLAGS.none,
    serialNumber: SPEC_FLAGS.none,
    installedAt: SPEC_FLAGS.none,
    warrantyUntil: SPEC_FLAGS.none,
    criticality: SPEC_FLAGS.none,
    condition: SPEC_FLAGS.none,
    meterReading: SPEC_FLAGS.none,
    nextServiceDue: SPEC_FLAGS.none,
    serviceHistory: SPEC_FLAGS.bookkeeping,
    lifetimeCost: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  workOrder: {
    orderType: SPEC_FLAGS.none,
    discipline: SPEC_FLAGS.bookkeeping,
    priority: SPEC_FLAGS.none,
    customerRef: SPEC_FLAGS.bookkeeping,
    assetRef: SPEC_FLAGS.bookkeeping,
    agreementRef: SPEC_FLAGS.bookkeeping,
    site: SPEC_FLAGS.none,
    reportedFault: SPEC_FLAGS.none,
    slaDueAt: SPEC_FLAGS.none,
    assignedTo: SPEC_FLAGS.none,
    tasks: SPEC_FLAGS.none,
    partsUsed: SPEC_FLAGS.none,
    labourHours: SPEC_FLAGS.none,
    labourRate: SPEC_FLAGS.none,
    costToServe: SPEC_FLAGS.computed,
    billable: SPEC_FLAGS.none,
    resolution: SPEC_FLAGS.none,
    firstTimeFix: SPEC_FLAGS.derived,
    completedAt: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  visit: {
    workOrderRef: SPEC_FLAGS.bookkeeping,
    engineer: SPEC_FLAGS.none,
    scheduledStart: SPEC_FLAGS.none,
    arrivalWindow: SPEC_FLAGS.none,
    durationMinutes: SPEC_FLAGS.none,
    travelMinutes: SPEC_FLAGS.none,
    site: SPEC_FLAGS.none,
    access: SPEC_FLAGS.none,
    checkInAt: SPEC_FLAGS.derived,
    checkOutAt: SPEC_FLAGS.derived,
    onSiteMinutes: SPEC_FLAGS.computed,
    outcome: SPEC_FLAGS.none,
    onSiteNotes: SPEC_FLAGS.none,
    evidence: COMMON_SPEC_FIELDS.evidence,
    signedBy: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  dispatchBoard: {
    day: SPEC_FLAGS.none,
    discipline: SPEC_FLAGS.bookkeeping,
    area: SPEC_FLAGS.none,
    engineers: SPEC_FLAGS.none,
    unassigned: SPEC_FLAGS.none,
    utilisation: SPEC_FLAGS.computed,
    atRisk: SPEC_FLAGS.computed,
    constraints: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  serviceAgreement: {
    customerRef: SPEC_FLAGS.bookkeeping,
    coverage: SPEC_FLAGS.none,
    coveredAssets: SPEC_FLAGS.none,
    cadence: SPEC_FLAGS.none,
    responseHours: SPEC_FLAGS.none,
    resolutionHours: SPEC_FLAGS.none,
    price: SPEC_FLAGS.none,
    billingCycle: SPEC_FLAGS.none,
    startsAt: SPEC_FLAGS.none,
    endsAt: SPEC_FLAGS.none,
    noticeDays: SPEC_FLAGS.none,
    entitlements: SPEC_FLAGS.none,
    consumed: SPEC_FLAGS.computed,
    renewalRisk: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  estimate: {
    customerRef: SPEC_FLAGS.bookkeeping,
    workOrderRef: SPEC_FLAGS.bookkeeping,
    scope: SPEC_FLAGS.none,
    lines: SPEC_FLAGS.none,
    exclusions: SPEC_FLAGS.none,
    total: SPEC_FLAGS.computed,
    validUntil: SPEC_FLAGS.none,
    terms: SPEC_FLAGS.none,
    winProbability: SPEC_FLAGS.none,
    acceptedAt: SPEC_FLAGS.derived,
    declineReason: SPEC_FLAGS.none,
    sources: COMMON_SPEC_FIELDS.sources,
    summary: COMMON_SPEC_FIELDS.summary
  },
  inspection: {
    inspectionType: SPEC_FLAGS.none,
    assetRef: SPEC_FLAGS.bookkeeping,
    standard: SPEC_FLAGS.none,
    inspector: SPEC_FLAGS.none,
    performedAt: SPEC_FLAGS.none,
    lines: SPEC_FLAGS.none,
    passRate: SPEC_FLAGS.computed,
    outcome: SPEC_FLAGS.none,
    remedialWork: SPEC_FLAGS.none,
    certificateRef: SPEC_FLAGS.bookkeeping,
    nextDueAt: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  certification: {
    holder: SPEC_FLAGS.none,
    credentialType: SPEC_FLAGS.none,
    issuer: SPEC_FLAGS.none,
    reference: SPEC_FLAGS.none,
    scope: SPEC_FLAGS.none,
    issuedAt: SPEC_FLAGS.none,
    expiresAt: SPEC_FLAGS.none,
    validity: SPEC_FLAGS.computed,
    verifiedAt: SPEC_FLAGS.derived,
    evidence: COMMON_SPEC_FIELDS.evidence,
    summary: COMMON_SPEC_FIELDS.summary
  },
  inventoryItem: {
    sku: SPEC_FLAGS.none,
    location: SPEC_FLAGS.none,
    onHand: SPEC_FLAGS.none,
    onOrder: SPEC_FLAGS.none,
    reorderPoint: SPEC_FLAGS.none,
    leadTimeDays: SPEC_FLAGS.none,
    unitCost: SPEC_FLAGS.none,
    supplierRef: SPEC_FLAGS.bookkeeping,
    stockCoverage: SPEC_FLAGS.computed,
    stockValue: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  supplier: {
    contact: SPEC_FLAGS.none,
    supplies: SPEC_FLAGS.none,
    leadTimeDays: SPEC_FLAGS.none,
    minimumOrder: SPEC_FLAGS.none,
    terms: SPEC_FLAGS.none,
    onTimeRate: SPEC_FLAGS.none,
    approvals: SPEC_FLAGS.bookkeeping,
    riskNotes: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary
  },
  purchaseOrder: {
    supplierRef: SPEC_FLAGS.bookkeeping,
    orderNumber: SPEC_FLAGS.none,
    raisedAt: SPEC_FLAGS.none,
    promisedAt: SPEC_FLAGS.none,
    lines: SPEC_FLAGS.none,
    total: SPEC_FLAGS.computed,
    approvedBy: SPEC_FLAGS.derived,
    receivedAt: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  shipment: {
    purchaseOrderRef: SPEC_FLAGS.bookkeeping,
    carrier: SPEC_FLAGS.none,
    trackingRef: SPEC_FLAGS.none,
    dispatchedAt: SPEC_FLAGS.none,
    promisedAt: SPEC_FLAGS.none,
    deliveredAt: SPEC_FLAGS.derived,
    daysLate: SPEC_FLAGS.computed,
    destination: SPEC_FLAGS.none,
    contents: SPEC_FLAGS.none,
    proofOfDelivery: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  incident: {
    incidentType: SPEC_FLAGS.none,
    severity: SPEC_FLAGS.none,
    occurredAt: SPEC_FLAGS.none,
    site: SPEC_FLAGS.none,
    assetRef: SPEC_FLAGS.bookkeeping,
    workOrderRef: SPEC_FLAGS.bookkeeping,
    account: SPEC_FLAGS.none,
    immediateAction: SPEC_FLAGS.none,
    rootCause: SPEC_FLAGS.none,
    correctiveActions: SPEC_FLAGS.none,
    openActions: SPEC_FLAGS.computed,
    reportable: SPEC_FLAGS.none,
    reportedAt: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/people.ts
var PEOPLE_SPEC_FLAGS = {
  employee: {
    personRef: SPEC_FLAGS.none,
    jobTitle: SPEC_FLAGS.none,
    department: SPEC_FLAGS.none,
    managerRef: SPEC_FLAGS.none,
    employment: SPEC_FLAGS.none,
    location: SPEC_FLAGS.none,
    startedAt: SPEC_FLAGS.none,
    endedAt: SPEC_FLAGS.none,
    band: SPEC_FLAGS.none,
    competencies: SPEC_FLAGS.none,
    offerRef: COMMON_SPEC_FIELDS.offerRef,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality,
    evidence: COMMON_SPEC_FIELDS.evidence
  },
  orgChart: {
    scope: SPEC_FLAGS.none,
    asOf: SPEC_FLAGS.none,
    scenario: SPEC_FLAGS.none,
    headcount: SPEC_FLAGS.derived,
    layers: SPEC_FLAGS.derived,
    averageSpan: SPEC_FLAGS.derived,
    nodes: SPEC_FLAGS.derived,
    findings: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality
  },
  headcountPlan: {
    period: SPEC_FLAGS.none,
    approvedTotal: SPEC_FLAGS.none,
    actualTotal: SPEC_FLAGS.derived,
    budgetTotal: SPEC_FLAGS.none,
    currency: SPEC_FLAGS.none,
    annualCost: SPEC_FLAGS.derived,
    loadingRate: SPEC_FLAGS.none,
    teams: SPEC_FLAGS.none,
    roles: SPEC_FLAGS.none,
    assumptions: SPEC_FLAGS.none,
    risks: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality
  },
  compBand: {
    roleFamily: SPEC_FLAGS.none,
    level: SPEC_FLAGS.none,
    minimum: SPEC_FLAGS.none,
    midpoint: SPEC_FLAGS.none,
    maximum: SPEC_FLAGS.none,
    currency: SPEC_FLAGS.none,
    geoDifferential: SPEC_FLAGS.none,
    benchmarkSource: SPEC_FLAGS.none,
    placement: SPEC_FLAGS.derived,
    equityFindings: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality
  },
  policy: {
    policyType: SPEC_FLAGS.none,
    jurisdictions: SPEC_FLAGS.none,
    owner: SPEC_FLAGS.none,
    version: SPEC_FLAGS.none,
    effectiveAt: SPEC_FLAGS.none,
    reviewAt: SPEC_FLAGS.deadline,
    appliesTo: SPEC_FLAGS.none,
    body: SPEC_FLAGS.none,
    acknowledgementRate: SPEC_FLAGS.derived,
    roster: SPEC_FLAGS.derived,
    signatureState: SPEC_FLAGS.bookkeeping,
    signatureRequestId: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality,
    evidence: COMMON_SPEC_FIELDS.evidence
  },
  employeeLifecycle: {
    direction: SPEC_FLAGS.none,
    personRef: SPEC_FLAGS.none,
    anchorDate: SPEC_FLAGS.none,
    completion: SPEC_FLAGS.derived,
    steps: SPEC_FLAGS.none,
    accessRevocation: SPEC_FLAGS.none,
    blockers: SPEC_FLAGS.none,
    offerRef: COMMON_SPEC_FIELDS.offerRef,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality,
    evidence: COMMON_SPEC_FIELDS.evidence
  },
  absencePlan: {
    period: SPEC_FLAGS.none,
    team: SPEC_FLAGS.none,
    minimumCover: SPEC_FLAGS.none,
    coverageRisk: SPEC_FLAGS.derived,
    absences: SPEC_FLAGS.none,
    gaps: SPEC_FLAGS.derived,
    accruedLiability: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality
  },
  performanceReview: {
    personRef: SPEC_FLAGS.none,
    reviewType: SPEC_FLAGS.none,
    period: SPEC_FLAGS.none,
    reviewer: SPEC_FLAGS.none,
    overallRating: SPEC_FLAGS.derived,
    ratings: SPEC_FLAGS.derived,
    achievements: SPEC_FLAGS.none,
    developmentAreas: SPEC_FLAGS.none,
    goals: SPEC_FLAGS.none,
    calibrationNote: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality,
    evidence: COMMON_SPEC_FIELDS.evidence
  },
  skillsMatrix: {
    scope: SPEC_FLAGS.none,
    criticalGaps: SPEC_FLAGS.derived,
    busFactor: SPEC_FLAGS.derived,
    matrix: SPEC_FLAGS.derived,
    gaps: SPEC_FLAGS.derived,
    requiredCompetencies: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality
  },
  case: {
    caseType: SPEC_FLAGS.none,
    reference: SPEC_FLAGS.none,
    raisedAt: SPEC_FLAGS.none,
    handler: SPEC_FLAGS.none,
    stage: SPEC_FLAGS.none,
    dueAt: SPEC_FLAGS.none,
    timeline: SPEC_FLAGS.none,
    outcome: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality,
    evidence: COMMON_SPEC_FIELDS.evidence
  },
  obligation: {
    jurisdiction: SPEC_FLAGS.none,
    authority: SPEC_FLAGS.none,
    obligationType: SPEC_FLAGS.none,
    triggeredBy: SPEC_FLAGS.none,
    dueAt: SPEC_FLAGS.deadline,
    cadence: SPEC_FLAGS.none,
    owner: SPEC_FLAGS.none,
    penalty: SPEC_FLAGS.none,
    status: SPEC_FLAGS.none,
    summary: COMMON_SPEC_FIELDS.summary,
    evidence: COMMON_SPEC_FIELDS.evidence
  },
  form: {
    purpose: SPEC_FLAGS.none,
    audience: SPEC_FLAGS.none,
    anonymous: SPEC_FLAGS.none,
    questions: SPEC_FLAGS.none,
    opensAt: SPEC_FLAGS.none,
    closesAt: SPEC_FLAGS.none,
    recipients: SPEC_FLAGS.none,
    confirmationMessage: SPEC_FLAGS.none,
    shareUrl: SPEC_FLAGS.derived,
    responseCount: SPEC_FLAGS.derived,
    completionRate: SPEC_FLAGS.derived,
    distribution: SPEC_FLAGS.derived,
    responses: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary,
    confidentiality: COMMON_SPEC_FIELDS.confidentiality
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/sellMotion.ts
var SELL_MOTION_SPEC_FLAGS = {
  quote: {
    presentation: SPEC_FLAGS.bookkeeping,
    buyer: SPEC_FLAGS.none,
    buyerContact: SPEC_FLAGS.none,
    currency: SPEC_FLAGS.bookkeeping,
    lines: SPEC_FLAGS.none,
    termMonths: SPEC_FLAGS.none,
    subtotalCents: SPEC_FLAGS.computed,
    discountCents: SPEC_FLAGS.computed,
    totalCents: SPEC_FLAGS.computed,
    contractValueCents: SPEC_FLAGS.computed,
    expiresAt: SPEC_FLAGS.deadline,
    // Written only by the send and the buyer-facing accept flows: a model that could assert an acceptance could close a deal nobody agreed to.
    quoteState: SPEC_FLAGS.derived,
    acceptedAt: SPEC_FLAGS.derived,
    acceptedBy: SPEC_FLAGS.derived,
    terms: SPEC_FLAGS.none,
    shareUrl: COMMON_SPEC_FIELDS.shareUrl,
    shareOpens: COMMON_SPEC_FIELDS.shareOpens,
    shareLastSeenAt: COMMON_SPEC_FIELDS.shareLastSeenAt,
    engagementHotspots: COMMON_SPEC_FIELDS.engagementHotspots,
    summary: COMMON_SPEC_FIELDS.summary
  },
  call: {
    counterparty: SPEC_FLAGS.none,
    heldAt: SPEC_FLAGS.none,
    durationMinutes: SPEC_FLAGS.none,
    recordingUrl: SPEC_FLAGS.bookkeeping,
    // An LLM-authored transcript is a fabricated quotation attributed to a named human being.
    transcript: SPEC_FLAGS.derived,
    talkRatioPercent: SPEC_FLAGS.derived,
    objections: SPEC_FLAGS.none,
    commitment: SPEC_FLAGS.none,
    nextStep: SPEC_FLAGS.deadline,
    sentiment: SPEC_FLAGS.none,
    shareUrl: COMMON_SPEC_FIELDS.shareUrl,
    shareOpens: COMMON_SPEC_FIELDS.shareOpens,
    shareLastSeenAt: COMMON_SPEC_FIELDS.shareLastSeenAt,
    engagementHotspots: COMMON_SPEC_FIELDS.engagementHotspots,
    summary: COMMON_SPEC_FIELDS.summary
  },
  trial: {
    prospect: SPEC_FLAGS.none,
    sourceSessionId: SPEC_FLAGS.bookkeeping,
    workspaceId: SPEC_FLAGS.derived,
    startsAt: SPEC_FLAGS.derived,
    expiresAt: SPEC_FLAGS.deadline,
    daysRemaining: SPEC_FLAGS.computed,
    activationCriteria: SPEC_FLAGS.none,
    activation: SPEC_FLAGS.derived,
    activationPercent: SPEC_FLAGS.computed,
    outcome: SPEC_FLAGS.none,
    shareUrl: COMMON_SPEC_FIELDS.shareUrl,
    shareOpens: COMMON_SPEC_FIELDS.shareOpens,
    shareLastSeenAt: COMMON_SPEC_FIELDS.shareLastSeenAt,
    engagementHotspots: COMMON_SPEC_FIELDS.engagementHotspots,
    summary: COMMON_SPEC_FIELDS.summary
  },
  trustPacket: {
    buyer: SPEC_FLAGS.none,
    frameworks: SPEC_FLAGS.none,
    controls: SPEC_FLAGS.derived,
    documents: SPEC_FLAGS.bookkeeping,
    subprocessors: SPEC_FLAGS.derived,
    questionnaire: SPEC_FLAGS.none,
    readyPercent: SPEC_FLAGS.computed,
    openGaps: SPEC_FLAGS.computed,
    assembledAt: SPEC_FLAGS.derived,
    shareUrl: COMMON_SPEC_FIELDS.shareUrl,
    shareOpens: COMMON_SPEC_FIELDS.shareOpens,
    shareLastSeenAt: COMMON_SPEC_FIELDS.shareLastSeenAt,
    engagementHotspots: COMMON_SPEC_FIELDS.engagementHotspots,
    summary: COMMON_SPEC_FIELDS.summary
  },
  mutualActionPlan: {
    buyer: SPEC_FLAGS.none,
    targetGoLiveAt: SPEC_FLAGS.deadline,
    milestones: SPEC_FLAGS.none,
    completionPercent: SPEC_FLAGS.computed,
    nextDue: SPEC_FLAGS.computed,
    planRisk: SPEC_FLAGS.computed,
    handoffSessionId: SPEC_FLAGS.derived,
    shareUrl: COMMON_SPEC_FIELDS.shareUrl,
    shareOpens: COMMON_SPEC_FIELDS.shareOpens,
    shareLastSeenAt: COMMON_SPEC_FIELDS.shareLastSeenAt,
    engagementHotspots: COMMON_SPEC_FIELDS.engagementHotspots,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/shared.ts
var SHARED_SPEC_FLAGS = {
  sequence: {
    direction: SPEC_FLAGS.none,
    sequenceState: SPEC_FLAGS.bookkeeping,
    audience: SPEC_FLAGS.none,
    steps: SPEC_FLAGS.none,
    stopOnReply: SPEC_FLAGS.none,
    // The runner's cursor: a model editing it could re-send to somebody who already replied.
    enrolments: SPEC_FLAGS.derived,
    enrolled: SPEC_FLAGS.computed,
    replyRate: SPEC_FLAGS.computed,
    sequenceProgress: SPEC_FLAGS.computed,
    lastRunAt: SPEC_FLAGS.derived,
    summary: COMMON_SPEC_FIELDS.summary
  },
  poll: {
    prompt: SPEC_FLAGS.none,
    pollFormat: SPEC_FLAGS.none,
    options: SPEC_FLAGS.none,
    scaleMax: SPEC_FLAGS.none,
    gridXLabel: SPEC_FLAGS.none,
    gridYLabel: SPEC_FLAGS.none,
    anonymous: SPEC_FLAGS.none,
    showResultsLive: SPEC_FLAGS.none,
    closesAt: SPEC_FLAGS.none,
    joinUrl: SPEC_FLAGS.derived,
    responseCount: SPEC_FLAGS.derived,
    results: SPEC_FLAGS.derived,
    answers: SPEC_FLAGS.derived,
    correctRate: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  funnel: {
    funnelDomain: SPEC_FLAGS.none,
    stages: SPEC_FLAGS.none,
    sourceBreakdown: SPEC_FLAGS.none,
    totalEntered: SPEC_FLAGS.bookkeeping,
    totalConverted: SPEC_FLAGS.bookkeeping,
    overallConversion: SPEC_FLAGS.bookkeeping,
    medianCycleDays: SPEC_FLAGS.bookkeeping,
    dateRange: SPEC_FLAGS.bookkeeping,
    bottleneck: SPEC_FLAGS.none,
    fetchedAt: SPEC_FLAGS.bookkeeping,
    summary: COMMON_SPEC_FIELDS.summary
  },
  book: {
    author: SPEC_FLAGS.none,
    coverImageUrl: SPEC_FLAGS.none,
    coverDpi: SPEC_FLAGS.none,
    pages: SPEC_FLAGS.none,
    figures: SPEC_FLAGS.none,
    contents: SPEC_FLAGS.none,
    samplePages: SPEC_FLAGS.none,
    formats: SPEC_FLAGS.none,
    trimSize: SPEC_FLAGS.none,
    pageCount: SPEC_FLAGS.computed,
    figureCount: SPEC_FLAGS.computed,
    wordCount: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  },
  calendar: {
    source: SPEC_FLAGS.none,
    defaultView: SPEC_FLAGS.none,
    events: SPEC_FLAGS.none,
    eventCount: SPEC_FLAGS.computed,
    nextEvent: SPEC_FLAGS.computed,
    summary: COMMON_SPEC_FIELDS.summary
  }
};

// ../packages/creation-canvas-contract/src/canvasSpecVocabulary/index.ts
var SPEC_FAMILY_TABLES = {
  founder: FOUNDER_SPEC_FLAGS,
  academic: ACADEMIC_SPEC_FLAGS,
  hiring: HIRING_SPEC_FLAGS,
  career: CAREER_SPEC_FLAGS,
  people: PEOPLE_SPEC_FLAGS,
  shared: SHARED_SPEC_FLAGS,
  dataScience: DATA_SCIENCE_SPEC_FLAGS,
  operations: OPERATIONS_SPEC_FLAGS,
  legal: LEGAL_SPEC_FLAGS,
  sellMotion: SELL_MOTION_SPEC_FLAGS,
  model: MODEL_SPEC_FLAGS,
  marketing: MARKETING_SPEC_FLAGS,
  dataArchitecture: DATA_ARCHITECTURE_SPEC_FLAGS
};
var KIND_TABLES = new Map(
  Object.values(SPEC_FAMILY_TABLES).flatMap((kinds) => Object.entries(kinds))
);
function specKindFlags(kind) {
  return KIND_TABLES.get(kind);
}
var namesOf3 = (kind, keep) => Object.entries(specKindFlags(kind) ?? {}).filter(([, flags]) => keep(flags)).map(([name]) => name);
var isAuthorable = (flags) => !flags.derived && !flags.computed && !flags.restricted;
function specKindMutableFields(kind) {
  return specKindFlags(kind) ? ["content", ...namesOf3(kind, isAuthorable)] : void 0;
}
function specKindBookkeepingFields(kind) {
  return namesOf3(kind, (flags) => !!(flags.bookkeeping || flags.derived || flags.computed));
}
function specKindContentFields(kind, own2) {
  const bookkeeping = new Set(specKindBookkeepingFields(kind));
  return own2.filter((field2) => !bookkeeping.has(field2));
}

// ../packages/creation-canvas-contract/src/canvasObjectFieldVocabulary.ts
var CANVAS_COMMON_FIELDS = ["title", "subtitle", "status", "deliverables", "altText"];
var CANVAS_NON_SUBSTANTIVE_FIELDS = /* @__PURE__ */ new Set([
  ...CANVAS_COMMON_FIELDS,
  "sources",
  "fetchedAt",
  "sourceDatasetId",
  // A practice set whose only authored field is its MODE is still an empty shell — the questions are the work.
  "practiceMode"
]);
var HAND_KIND_FIELDS = {
  // NOT `steps`: a free-form step list on a card with no editor is an instruction with no surface. Brain authors `flowStep` objects.
  workflow: ["content", "approvalMode", "runTarget"],
  flowStep: ["content", "stepKind", "stepConfig", "stepInputs", "stepOutputs"],
  // `abTestKey`/`variantKey` are the SPLIT half of the `experiment` binding: the page names which arm of the test it IS.
  website: ["content", "websiteHeadline", "websiteBody", "websiteCta", "websiteAccent", "websiteTheme", "activeWebsitePageId", "viewport", "pages", "subdomain", "url", "siteUrl", "pathUrl", "abTestKey", "variantKey"],
  // `ideProjectId` is a legacy persistence name retained until that data contract is migrated.
  build: ["content", "modality", "template", "ideProjectId", "storageProjectId", "storageProjectPublicId", "containerProjectId", "fileCount", "previewUrl", "subdomain", "url", "siteUrl", "pathUrl"],
  chat: ["content", "aiResponse", "messages", "trace"],
  // Governance state Brain MAY author (classifications, dataContract, lineage, dataUse) and the reproducibility pair (basis, datasetVersion).
  dataset: ["content", "columns", "rows", "sampleRows", "rowCount", "profile", "summary", "fileName", "mimeType", "classifications", "dataContract", "violations", "fetchedAt", "lineage", "producedAt", "sourceUri", "fixtureCases", "dataUse", "basis", "datasetVersion"],
  table: ["content", "columns", "rows", "rowCount", "sampleRows", "highlightRules", "summary", "sourceDatasetId", "sources", "classifications", "lineage", "producedAt", "fetchedAt", "basis"],
  spreadsheet: ["content", "columns", "rows", "formulas", "rowCount", "highlightRules", "summary"],
  // `widgets` is the dashboard's own model; `kpis` / `chartLabels` / `chartValues` are the flat wire format folded into widgets on read.
  // `lineage`/`producedAt`/`basis`/`intervals`/`sampleSize` travel with a derived artifact so it can be recomputed, go stale, and show its uncertainty.
  chart: ["content", "chartType", "chartTitle", "xAxisLabel", "yAxisLabel", "chartLabels", "chartValues", "kpis", "widgets", "sources", "summary", "sourceDatasetId", "lineage", "producedAt", "metricId", "basis", "intervals", "sampleSize"],
  map: ["content", "mapPoints", "mapTitle", "mapValueLabel", "mapRegion", "mapRegionName", "mapOutline", "mapAttribution", "sources", "summary", "sourceDatasetId", "lineage", "producedAt"],
  kpi: ["content", "value", "target", "unit", "trend", "sources", "summary", "sourceDatasetId", "lineage", "producedAt", "metricId", "basis", "ciLow", "ciHigh", "sampleSize"],
  dashboard: ["content", "kpis", "chartLabels", "chartValues", "widgets", "sources", "fetchedAt", "dateRange", "chartTitle", "xAxisLabel", "yAxisLabel", "summary", "sourceDatasetId", "lineage", "producedAt", "basis"],
  report: ["content", "markdown", "chartLabels", "chartValues", "widgets", "sources", "lineage", "producedAt"],
  // An evaluation evaluates a SYSTEM, not one answer: golden set, judge identity, slices, baseline + gate, cost and latency.
  evaluation: ["content", "criteria", "verdict", "gaps", "recommendations", "sources", "testResults", "passRate", "runCount", "lastRunAt", "goldenDatasetId", "judgeModel", "judgeVersion", "slices", "baselineEvaluationId", "baselinePassRate", "gate", "costPerCase", "latencyMs", "subjectObjectId"],
  projectComparison: ["content", "projects", "sources", "fetchedAt", "recommendations"],
  roadmap: ["content", "items", "milestones", "sources"],
  note: ["content", "markdown"],
  prototype: ["content", "websiteHeadline", "websiteBody", "websiteCta", "websiteAccent", "websiteTheme", "activeWebsitePageId", "viewport", "pages", "abTestKey", "variantKey"],
  code: ["content", "code", "language", "path"],
  browser: ["content", "url", "viewport", "pageTitle"],
  repository: ["content", "url", "branch"],
  pullRequest: ["content", "url", "number", "branch", "baseBranch", "author", "mergedAt"],
  ciRun: ["content", "url", "branch", "commitSha", "conclusion", "startedAt", "finishedAt"],
  deployment: ["content", "environmentName", "version", "url", "deployedAt", "deployedBy"],
  productionIncident: ["content", "severity", "startedAt", "resolvedAt", "owner", "postmortemUrl"],
  deliveryRollup: [
    "content",
    "scopeKind",
    "scopeId",
    "totalTasks",
    "completedCount",
    "openCount",
    "avgCycleTimeHours",
    "throughputPerWeek",
    "agentLlmCostUsd",
    "deploymentFrequencyPerDay",
    "leadTimeHours",
    "changeFailureRatePct",
    "mttrHours",
    "avgOkrProgress",
    "fetchedAt"
  ],
  environment: ["content", "environmentUrl", "environmentKind", "branch"],
  selection: ["content", "code", "language", "path", "range"],
  // `auditFindings` lands on `diagnostics` because that is what a diagnostic IS here — scored findings plus next steps.
  diagnostics: ["content", "diagnostics", "findings", "checks", "items", "severity", "result", "results", "summary", "verdict", "nextSteps", "recommendations", "actions", "remediation", "path", "qualityScore", "qualityLabel", "qualityHeadline", "diagnosticCount", "gapCount", "auditFindings", "auditScore", "auditPassed", "auditTarget"],
  terminal: ["content", "exitCode"],
  service: ["content", "url", "port", "viewport", "pageTitle"],
  course: ["content", "course", "exportStandards"],
  // `attempts` is absent on purpose: it is the learner's record, and a model that could write it could report mastery nobody demonstrated.
  practice: ["content", "practiceMode", "questions", "sourceObjectId", "summary"],
  guidedTour: ["content", "tour"],
  project: ["content", "projectLens", "sources", "qualityScore", "qualityLabel", "qualityHeadline", "diagnosticCount", "gapCount", "diagnostics", "recommendations", "qualityUpdatedAt"],
  salesPipeline: ["content", "ownerUserId", "stages", "pipelineCounts", "recommendations", "sources"],
  salesContact: ["content", "ownerUserId", "contactId", "email", "company", "market", "stage", "lastTouchAt"],
  salesCampaign: ["content", "ownerUserId", "campaignId", "market", "subject", "sent", "replies", "scheduledAt"],
  targetMarket: ["content", "ownerUserId", "market", "segments", "channels", "recommendations", "sources"],
  salesGoal: ["content", "ownerUserId", "outreachTarget", "contactsTarget", "meetingsTarget", "revenueGoalCents", "referralLink", "salesLink", "progress", "recommendations"],
  salesMeeting: ["content", "ownerUserId", "contactId", "scheduledAt", "durationMinutes", "attendees", "meetingUrl"],
  inbox: ["content", "connectionId", "accountEmail", "provider", "filter", "messages", "unreadCount", "fetchedAt", "summary"],
  email: ["content", "messageId", "connectionId", "accountEmail", "from", "fromName", "to", "subject", "receivedAt", "bodyText", "unread", "hasAttachments", "webUrl", "summary"],
  // `audienceId`/`audienceName` are the BINDING and the only audience fields here on purpose: size, suppression count and lawful basis
  // are read off the `audience` card at render time, so no patch can assert that nobody unsubscribed.
  emailCampaign: ["content", "campaignId", "audienceId", "audienceName", "templateId", "subject", "bodyHtml", "transport", "senderIdentityId", "mailboxConnectionId", "connectorConnectionId", "fromName", "recipients", "sent", "failed", "opened", "clicked", "blockers"],
  emailTemplate: ["content", "templateId", "subject", "bodyHtml", "mergeFields", "assetId", "logoUrl"],
  socialFeed: ["content", "filter", "posts", "accounts", "networks", "engagement", "topPost", "postCount", "fetchedAt", "summary"],
  socialPost: ["content", "postId", "connectionId", "network", "accountName", "authorName", "text", "permalink", "publishedAt", "metrics", "mediaUrls", "thumbnailUrl", "summary"],
  socialCampaign: ["content", "campaignId", "body", "linkUrl", "mediaUrls", "variants", "targets", "posts", "scheduledAt", "publishedCount", "failedCount", "blockers"],
  // `startDate`/`dueDate`/`storyPoints`/`sprintId` mirror `tasksApi.update`'s scheduling triple plus sprint assignment.
  task: ["content", "role", "assignee", "agentName", "agentRef", "priority", "acceptanceCriteria", "taskKey", "prdTitle", "prdStatus", "prdSummary", "prdCount", "startDate", "dueDate", "storyPoints", "sprintId", "investorMilestone"],
  prd: ["content", "markdown", "requirements", "userStories"],
  release: ["content", "items", "milestones", "releaseDate"],
  mockup: ["content", "items", "viewport", "sources", "deliveryProjectRef", "deliveryProjectName", "mockupAgentRef", "mockupAgentName"],
  mockupSet: ["content", "items", "sources"],
  featureSummary: ["content", "items", "sources"],
  pitch: ["content", "competitionId", "beats", "sources", "summary"],
  pitchScorecard: ["content", "competitionId", "criteria", "recommendations", "sources", "summary"],
  pitchQa: ["content", "competitionId", "questions", "sources", "summary"],
  pitchApplication: ["content", "competitionId", "answers", "eligibility", "category", "sources", "summary"],
  staff: ["content", "role", "focus", "accent"],
  team: ["content", "participants", "summary"],
  // `loadedCost` (salary plus employer costs) and `startAt` are the SAME facts `headcountPlan` rolls up, held once on the role.
  role: ["content", "role", "responsibilities", "currency", "salary", "loadedCost", "startAt", "level", "team", "headcountStatus"],
  standup: ["content", "participants", "summary"],
  agent: ["content", "model", "personality", "instructions", "tools", "autonomy", "testPrompt", "testExpected", "testResponse", "testStatus", "testHistory"],
  voice: ["content", "transcript", "voiceId", "audioUrl"],
  // `serverRenderJobId` / `youtubeUploadId` keep a render or upload alive past the tab that started it; `captionsUrl` records WCAG 1.2.2
  // captions; `talktrack` holds a recording's timing and `transcript` the same narration as prose.
  video: ["content", "prompt", "videoUrl", "duration", "modelSlug", "maxFrames", "frameCount", "videoWidth", "videoHeight", "generatedFrames", "mediaKind", "capabilityId", "videoTimeline", "videoSources", "selectedVideoClipId", "renderedVideoUrl", "renderedVideoStorageKey", "renderedVideoMimeType", "youtubeVideoId", "youtubeUrl", "youtubePrivacyStatus", "serverRenderJobId", "youtubeUploadId", "captionsUrl", "talktrack", "transcript"],
  // `imageEdit` is the non-destructive edit stack the image editor renders over `outputUrl`.
  image: ["content", "prompt", "mediaKind", "capabilityId", "provider", "templateId", "outputFormat", "outputUrl", "thumbnailUrl", "imageEdit", "imageWidth", "imageHeight", "outputFileName", "outputMimeType", "mcpServer", "mcpTool", "mcpArguments"],
  // The frame strip (`data.animation`) is deliberately NOT here: each frame is a PNG data URL and a patch truncates strings at 40k.
  animation: ["content", "prompt", "mediaKind", "capabilityId", "provider", "templateId", "outputFormat", "outputUrl", "thumbnailUrl", "duration", "mcpServer", "mcpTool", "mcpArguments"],
  podcast: ["content", "prompt", "mediaKind", "capabilityId", "provider", "templateId", "outputFormat", "outputUrl", "duration", "transcript", "podcastTimeline", "podcastSources", "podcastEpisode", "podcastShow", "mcpServer", "mcpTool", "mcpArguments"],
  comic: ["content", "prompt", "mediaKind", "capabilityId", "provider", "templateId", "outputFormat", "outputUrl", "thumbnailUrl", "pages", "comicPages", "comicWidth", "comicHeight", "mcpServer", "mcpTool", "mcpArguments"],
  game: ["content", "prompt", "gamePlatform", "mediaKind", "capabilityId", "provider", "templateId", "outputFormat", "outputUrl", "thumbnailUrl", "mcpServer", "mcpTool", "mcpArguments"],
  cad: ["content", "prompt", "mediaKind", "capabilityId", "provider", "templateId", "outputFormat", "outputUrl", "thumbnailUrl", "cadState", "units", "mcpServer", "mcpTool", "mcpArguments"],
  model3d: ["content", "prompt", "mediaKind", "capabilityId", "provider", "templateId", "outputFormat", "outputUrl", "thumbnailUrl", "modelState", "units", "mcpServer", "mcpTool", "mcpArguments"],
  // `world` is the whole authored state, same as `website`/`document`.
  world: ["content", "world"],
  // A preset by name, or the whole design; and when it was last chosen as the room.
  room: ["content", "roomLayout", "roomDesign", "activatedAt"],
  // AI generation, not authoring: the whole `CanvasSceneSpec` lives under the one `scene` field.
  scene: ["content", "scene"],
  // `tailoredFor` names the `job` this variant was cut for by that card's title — a REFERENCE, empty on the master résumé.
  resume: ["content", "markdown", "resumeDocument", "tailoredFor", "prompt", "mediaKind", "capabilityId", "provider", "templateId", "outputFormat", "outputUrl", "thumbnailUrl", "resumeId", "fileName", "mimeType", "fileSize", "mcpServer", "mcpTool", "mcpArguments"],
  template: ["content", "prompt", "mediaKind", "capabilityId", "provider", "templateId", "templateCategory", "outputFormat", "thumbnailUrl", "mcpServer", "mcpTool", "mcpArguments"],
  document: ["content", "markdown", "sources"],
  slides: ["content", "markdown", "items", "sources"],
  diagram: ["content", "markdown", "diagram", "diagramXml", "diagramFormat", "sources", "sourceImageIds", "fileName", "mimeType"],
  knowledge: ["content", "markdown", "sources"],
  file: ["content", "fileName", "mimeType", "url", "fileSize", "summary"],
  url: ["content", "url", "sources", "viewport", "pageTitle"],
  // `presentationOrder` is authorable so a model can number a walkthrough's frames.
  frame: ["content", "framePurpose", "frameColor", "frameBorder", "presentationOrder", "approvalMode", "runTarget"],
  // `stickyShape` records what the object was on the board it was imported from.
  sticky: ["content", "stickyColor", "stickyShape"],
  drawing: ["content", "points", "drawingWidth", "drawingHeight", "stroke", "strokeWidth"],
  comment: ["content", "resolved", "mentions"],
  // Liveness is `durationMs` + `startedAt` + `baseElapsedMs`, all authorable so a model can set the box AND start it.
  timer: ["content", "durationMs", "startedAt", "baseElapsedMs"],
  stopwatch: ["content", "startedAt", "baseElapsedMs"],
  transclusion: ["content", "documentId"],
  component: ["content", "componentId"],
  mcp: ["content", "toolName", "operation", "arguments"],
  evermind: ["content", "model", "instructions", "teacherModel", "inferenceEnabled", "evermindVersion", "evermindSeeded", "contributions", "pendingContributions", "recentLearnings", "trainingLoss", "learningMode", "lastLearnedAt", "quarantinedAt", "quarantineReason", "evalPoint", "stages", "sources"],
  // `gateVerdict`, `passRate` and `lastRunAt` are absent from the QA objects on purpose: a model that could write its own gate verdict
  // could report a release as green that nothing ran. They are written by `planGateVerdict` from the runs on the board.
  testPlan: ["content", "targetUrl", "routes", "exitCriteria", "summary", "sources", "planSlug"],
  // `spec` IS authorable, but every canvas path that changes `steps` re-lowers it through `relowerCase`.
  testCase: ["content", "targetUrl", "route", "steps", "spec", "priority", "intent", "caseId", "summary", "sources"],
  testRun: ["content", "targetUrl", "results", "browser", "commitSha", "startedAt", "finishedAt", "summary", "explorationId", "planObjectId"],
  defect: ["content", "severity", "defectType", "route", "targetUrl", "expected", "actual", "reproSteps", "fingerprint", "caseId", "evidenceUrl", "assignee", "resolution", "summary", "journal"]
};
function canvasKindMutableFields(kind, own2) {
  return [...CANVAS_COMMON_FIELDS, ...own2, ...isBrandBoundKind(kind) ? [BRAND_BINDING_FIELD] : []];
}
function canvasKindContentFields(own2) {
  return own2.filter((field2) => !CANVAS_NON_SUBSTANTIVE_FIELDS.has(field2));
}
var SPEC_KINDS = CREATION_OBJECT_KINDS.filter((kind) => specKindMutableFields(kind));
var CANVAS_FIELD_VOCABULARY = Object.fromEntries([
  ...Object.entries(HAND_KIND_FIELDS).map(([kind, own2]) => [kind, { mutable: canvasKindMutableFields(kind, own2), content: canvasKindContentFields(own2) }]),
  ...SPEC_KINDS.map((kind) => {
    const own2 = specKindMutableFields(kind) ?? [];
    return [kind, { mutable: canvasKindMutableFields(kind, own2), content: specKindContentFields(kind, canvasKindContentFields(own2)) }];
  })
]);

// ../packages/creation-canvas-contract/src/canvasBoardTools.ts
var STR = { type: "string" };
var NUM = { type: "number" };
var objectSchema = (properties, required = []) => ({
  type: "object",
  additionalProperties: false,
  properties,
  ...required.length ? { required } : {}
});
var CANVAS_BOARD_TOOL_SCHEMAS = {
  "canvas.board.read": objectSchema({}),
  "canvas.objects.read": objectSchema({ objectId: STR, name: { ...STR, description: "Title the person used for the object." } }),
  "canvas.objects.add": objectSchema({
    kind: { type: "string", enum: [...CREATION_OBJECT_KINDS] },
    title: STR,
    subtitle: STR,
    status: STR,
    fields: { type: "object", additionalProperties: true, description: "Type-specific authored content." },
    allowDuplicateTitle: { type: "boolean" },
    x: NUM,
    y: NUM,
    width: NUM,
    height: NUM
  }, ["kind"]),
  "canvas.objects.update": objectSchema({ objectId: STR, fields: { type: "object", additionalProperties: true } }, ["objectId", "fields"]),
  "canvas.objects.delete": objectSchema({ objectId: STR }, ["objectId"]),
  "canvas.objects.arrange": objectSchema({
    objectIds: { type: "array", items: STR },
    arrangement: { type: "string", enum: ["grid", "row", "column"] },
    gap: NUM,
    columns: NUM
  }),
  "canvas.objects.connect": objectSchema({
    sourceId: STR,
    targetId: STR,
    kind: { type: "string", enum: [...CREATION_CONNECTION_KINDS] },
    label: STR
  }, ["sourceId", "targetId"]),
  "canvas.objects.disconnect": objectSchema({ connectionId: STR }, ["connectionId"]),
  "canvas.room.create": objectSchema({ seats: NUM, title: STR, x: NUM, y: NUM, width: NUM, height: NUM })
};

// ../packages/creation-canvas-contract/src/startupListing.ts
var FUNDING_STAGES = [
  "bootstrapped",
  "pre_seed",
  "seed",
  "series_a",
  "series_b",
  "series_c",
  "series_d_plus",
  "ipo_ready"
];
var BUSINESS_STAGES = ["idea", "mvp", "early_revenue", "growth", "scale"];
var STARTUP_SECTORS = [
  "ai_ml",
  "saas",
  "fintech",
  "healthtech",
  "medtech",
  "biotech",
  "climate_energy",
  "hardware_robotics",
  "cybersecurity",
  "marketplace",
  "ecommerce",
  "consumer_apps",
  "enterprise_software",
  "edtech",
  "blockchain",
  "gaming",
  "media_entertainment",
  "real_estate",
  "logistics",
  "other"
];
var SEEKING_TYPES = ["funding", "cofounders", "advisors", "customers", "partners", "hiring", "mentorship"];
var INVESTMENT_TYPES = ["equity", "convertible_note", "safe", "revenue_share", "debt"];
var INQUIRY_TIMEFRAMES = ["immediate", "short_term", "medium_term", "long_term"];
var EXPERTISE_AREAS = [
  "product",
  "marketing",
  "operations",
  "finance",
  "legal",
  "people",
  "technology",
  "business_development",
  "fundraising",
  "international"
];
var DIRECTORY_SORTS = ["newest", "funding", "alphabetical", "runway"];
var INQUIRY_STATUSES = ["new", "qualifying", "converted", "rejected"];
var inList = (list2) => (v) => typeof v === "string" && list2.includes(v);
var isFundingStage = inList(FUNDING_STAGES);
var isBusinessStage = inList(BUSINESS_STAGES);
var isStartupSector = inList(STARTUP_SECTORS);
var isSeekingType = inList(SEEKING_TYPES);
var isInvestmentType = inList(INVESTMENT_TYPES);
var isInquiryTimeframe = inList(INQUIRY_TIMEFRAMES);
var isExpertiseArea = inList(EXPERTISE_AREAS);
var isDirectorySort = inList(DIRECTORY_SORTS);
var isInquiryStatus = inList(INQUIRY_STATUSES);

// ../packages/agent-run/src/policy/memory/learnedFacts.ts
var MEMORY_COMMIT_SYSTEM = [
  "You extract durable project facts from a finished coding or investigation run.",
  "Return a JSON array and nothing else. Each item is {key, kind, content}.",
  "kind is one of decision, root_cause, convention.",
  "key is a short kebab-case slug that stays stable if the same fact is learned again.",
  "content is one or two sentences a later run can act on, at least a full sentence.",
  "For an investigation, facts are where a behaviour lives, a root cause, or how something works, taken from the Conclusion.",
  "Only emit a fact the evidence (the excerpt, or the Conclusion of a read-only run) actually supports. Do not invent, and do not restate the file list.",
  "Return [] when the run learned nothing durable."
].join(" ");

// ../packages/pipeline-route/src/score.ts
var import_stats4 = require("@seanhogg/builderforce-memory/stats");

// ../packages/pipeline-route/src/report.ts
var RERUN_WINDOW_MS = 30 * 6e4;

// ../packages/workload/src/actionClassifier.ts
var sig = (source, weight2 = 1) => ({
  re: new RegExp(source, "i"),
  weight: weight2
});
var SIGNALS = [
  [
    "data_migration",
    [
      sig("\\bbackfill(ing|ed)?\\b", 2),
      sig("\\bdata migration\\b", 2),
      sig("\\bre-?index(ing)?\\b"),
      sig("\\bmigrate .{0,20}\\bdata\\b", 2),
      sig("\\bseed (the )?(database|table|data)\\b", 2),
      sig("\\betl\\b", 2)
    ]
  ],
  [
    "sql",
    [
      sig("\\bsql\\b", 2),
      sig("\\bquery\\b"),
      sig("\\bschema\\b"),
      sig("\\bmigration\\b"),
      sig("\\bpostgres|postgresql|sqlite|mysql\\b", 2),
      sig("\\bcreate table|alter table|drop table\\b", 2),
      sig("\\bindex(es)? on\\b"),
      sig("\\bforeign key|primary key\\b", 2)
    ]
  ],
  [
    "tests",
    [
      sig("\\bunit test|integration test|e2e test\\b", 2),
      sig("\\btests?\\b"),
      sig("\\bvitest|jest|pytest|playwright|mocha\\b", 2),
      sig("\\btest coverage\\b", 2),
      sig("\\bassert(ion)?s?\\b"),
      sig("\\bspec file\\b", 2)
    ]
  ],
  [
    "docs",
    [
      sig("\\bdocument(ation)?\\b", 2),
      sig("\\breadme\\b", 2),
      sig("\\bchangelog\\b", 2),
      sig("\\bdocstring|jsdoc|tsdoc\\b", 2),
      sig("\\bwrite .{0,20}\\bguide\\b", 2),
      sig("\\bcomment(s|ing)?\\b")
    ]
  ],
  [
    "devops_ci",
    [
      sig("\\bci\\b|\\bcd\\b", 2),
      sig("\\bgithub actions?|gitlab ci|jenkins|circleci\\b", 2),
      sig("\\bdocker(file)?|kubernetes|k8s|helm\\b", 2),
      sig("\\bdeploy(ment|ing)?\\b"),
      sig("\\bpipeline\\b"),
      sig("\\bbuild (script|config|failure)\\b", 2),
      sig("\\bterraform|ansible\\b", 2)
    ]
  ],
  [
    "provisioning",
    [
      sig("\\bprovision(ing|ed)?\\b", 2),
      sig("\\bspin up\\b", 2),
      sig("\\bcreate (a|an|the) (bucket|cluster|queue|instance|database|namespace)\\b", 2),
      sig("\\bdns|certificate|tls cert\\b"),
      sig("\\bconfigure .{0,20}\\b(account|tenant|workspace|environment)\\b")
    ]
  ],
  [
    "frontend_ui",
    [
      sig("\\bui\\b|\\bux\\b", 2),
      sig("\\bcomponent\\b"),
      sig("\\breact|vue|svelte|angular\\b", 2),
      sig("\\bcss|tailwind|stylesheet|styling\\b", 2),
      sig("\\bbutton|modal|dropdown|layout|page\\b"),
      sig("\\bresponsive|dark mode|accessib(le|ility)\\b", 2),
      sig("\\bfront-?end\\b", 2)
    ]
  ],
  [
    "backend_api",
    [
      sig("\\bapi\\b", 2),
      sig("\\bendpoint|route handler\\b", 2),
      sig("\\brest|graphql|grpc\\b", 2),
      sig("\\bback-?end\\b", 2),
      sig("\\bservice layer|controller|middleware\\b", 2),
      sig("\\bserver\\b"),
      sig("\\bauth(entication|orization)?\\b")
    ]
  ],
  [
    "refactor",
    [
      sig("\\brefactor(ing|ed)?\\b", 2),
      sig("\\bclean ?up\\b", 2),
      sig("\\bextract (a |the )?(function|method|component|module|helper)\\b", 2),
      sig("\\brename\\b"),
      sig("\\bdeduplicat|\\bdry\\b", 2),
      sig("\\brestructure|reorganis|reorganiz\\b", 2),
      sig("\\bsimplify\\b")
    ]
  ],
  [
    "bugfix",
    [
      sig("\\bbug\\b", 2),
      sig("\\bfix(es|ed|ing)?\\b", 2),
      sig("\\bbroken|crash(es|ing)?|regression\\b", 2),
      sig("\\berror\\b"),
      sig("\\bstack ?trace|exception\\b", 2),
      sig("\\bnot working|fails? to\\b", 2),
      sig("\\bdebug(ging)?\\b")
    ]
  ],
  [
    "analysis",
    [
      sig("\\banalys|analyz\\b", 2),
      sig("\\binvestigate|investigation\\b", 2),
      sig("\\bresearch\\b", 2),
      sig("\\bexplain|summaris|summariz\\b"),
      sig("\\bwhy (does|is|did|are)\\b", 2),
      sig("\\baudit|assess(ment)?\\b", 2),
      sig("\\bcompare\\b")
    ]
  ],
  [
    "decision",
    [
      sig("\\bapprove|approval\\b", 2),
      sig("\\bshould we\\b", 2),
      sig("\\bdecide|decision\\b", 2),
      sig("\\bsign ?off\\b", 2),
      sig("\\bchoose between\\b", 2)
    ]
  ]
];

// ../packages/workload/src/arcStage.ts
var ARC_STAGES = ["idea", "make", "run", "measure", "reach"];
var ARC_STAGE_SET = new Set(ARC_STAGES);

// ../packages/workload/src/tokens.ts
var import_tokens5 = require("@seanhogg/builderforce-memory/tokens");

// src/handOffParallelism.ts
var HAND_OFF_MODE_LABEL = "hand_off.mode";
var HAND_OFF_CLASH_LABEL = "hand_off.scope_clash";

// src/routingByRole.ts
function decisionOf(e) {
  const a = e.args;
  if (!a || a.mode !== "parallel" && a.mode !== "inline" && a.mode !== "mixed") return null;
  return {
    mode: a.mode,
    parallelTasks: Array.isArray(a.parallelTasks) ? a.parallelTasks : [],
    inlineTasks: Array.isArray(a.inlineTasks) ? a.inlineTasks : [],
    clash: a.clash ?? null
  };
}
var ranked = (counts) => [...counts.entries()].sort((a, b) => b[1] - a[1]);
function routingByRole(turns, events) {
  const byRole = /* @__PURE__ */ new Map();
  for (const t of turns) {
    if (t.failed || !t.role) continue;
    const entry = byRole.get(t.role) ?? { turns: 0, models: /* @__PURE__ */ new Map(), failovers: /* @__PURE__ */ new Map() };
    entry.turns += 1;
    entry.models.set(t.model, (entry.models.get(t.model) ?? 0) + 1);
    for (const f of t.failovers?.split(FAILOVER_SEPARATOR) ?? []) if (f) entry.failovers.set(f, (entry.failovers.get(f) ?? 0) + 1);
    byRole.set(t.role, entry);
  }
  const count = (label) => events.filter((e) => e.label === label).length;
  const roleHandoffs = events.filter((e) => e.label === "llm.role_handoff");
  const hasArg = (e, key) => !!e.args && typeof e.args === "object" && key in e.args;
  const progressForced = events.filter((e) => e.label === PROGRESS_FORCED_LABEL && !!e.args && typeof e.args === "object").map((e) => e.args).filter((a) => a.forced === "hand_off");
  const progressForcedHandOffs = progressForced.length;
  const progressSignals = [...new Set(progressForced.map((a) => typeof a.signal === "string" ? a.signal : "").filter(Boolean))];
  return {
    roles: [...byRole.entries()].map(([role, e]) => ({
      role,
      turns: e.turns,
      models: ranked(e.models).map(([model, n]) => ({ model, turns: n })),
      failovers: ranked(e.failovers).map(([failover, n]) => ({ failover, turns: n }))
    })),
    coderReasks: roleHandoffs.filter((e) => hasArg(e, "from")).length,
    handOffs: roleHandoffs.filter((e) => hasArg(e, "via")).length,
    handOffsForced: count("loop.hand_off_due") + progressForcedHandOffs,
    handOffsForcedByProgress: progressForcedHandOffs,
    handOffsForcedSignals: progressSignals,
    planBudgetsSpent: count("loop.plan_budget_spent"),
    handOffModes: events.filter((e) => e.label === HAND_OFF_MODE_LABEL).map(decisionOf).filter((d) => d !== null),
    handOffClashesRefused: count(HAND_OFF_CLASH_LABEL)
  };
}

// src/toolResultRecord.ts
function toolResultRecord(result) {
  if (typeof result === "string") {
    try {
      const parsed = JSON.parse(result);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }
  return result && typeof result === "object" ? result : null;
}

// src/runCallTarget.ts
function isCacheAnswered(ev) {
  const r = ev.result;
  if (!r || typeof r !== "object") return false;
  const o = r;
  return o.covered === true || o.replayed === true || o.derived === true || o.skipped === true && typeof o.note === "string" || typeof o.note === "string" && /^Duplicate \S+ call/.test(o.note);
}

// src/shipVerification.ts
var GIT_PUSH = gitCommandPattern("push");
var GIT_STATUS_CMD = gitCommandPattern("status");
function commandOf2(ev) {
  const a = ev.args;
  if (typeof a?.command === "string") return a.command;
  if (typeof a?.cmd === "string") return a.cmd;
  return "";
}
var DEFAULT_BRANCH_CMD = gitCommandPattern("remote|symbolic-ref|branch");

// src/staffingSummary.ts
function sessionWorkInTrace(events) {
  let n = 0;
  for (const ev of events) {
    if (ev.category !== "tool" || ev.isError || isFailedToolResult(ev.result)) continue;
    if (isCodeChangeTool(ev.label) || ev.label === "git_commit" || ev.label === "git_push") n += 1;
  }
  return n;
}
var DISPATCH_TOOL = /chats[._](dispatch_agent|execute_as_agent)|kanban[._](coordinate|materialize_work_items|assess_resource|assign_participant)|executions[._]submit|run[._-]?now/i;
function isDispatchTool(label) {
  return DISPATCH_TOOL.test(label);
}
var MAX_REFUSAL_CHARS = 180;
function didDispatch(ev) {
  if (ev.isError || isFailedToolResult(ev.result)) return false;
  const r = toolResultRecord(ev.result);
  if (!r) return true;
  const autoRun = r.autoRun && typeof r.autoRun === "object" ? r.autoRun : null;
  if (autoRun && typeof autoRun.dispatched === "boolean") return autoRun.dispatched;
  if (typeof r.dispatched === "boolean") return r.dispatched;
  return true;
}
function refusalMessage(ev) {
  const r = toolResultRecord(ev.result);
  const raw = r && typeof r.error === "string" && r.error || r && typeof r.detail === "string" && r.detail || (r && r.autoRun && typeof r.autoRun === "object" && typeof r.autoRun.detail === "string" ? String(r.autoRun.detail) : "") || (typeof ev.result === "string" ? ev.result : "") || (r ? JSON.stringify(r) : "") || "no reason given";
  const flat = String(raw).replace(/\s+/g, " ").trim();
  return flat.length > MAX_REFUSAL_CHARS ? `${flat.slice(0, MAX_REFUSAL_CHARS)}\u2026` : flat || "no reason given";
}
function asAgentOf(args) {
  const a = args && typeof args === "object" ? args : null;
  const v = a?.as_agent;
  return typeof v === "string" ? v.trim() : "";
}
var WAIT_AGENTS_TOOL = /(^|[._])wait_agents$/;
function recordWaitReports(ev, finalStates) {
  const reports = toolResultRecord(ev.result)?.reports;
  if (!Array.isArray(reports)) return;
  for (const raw of reports) {
    const r = raw && typeof raw === "object" ? raw : null;
    if (r && typeof r.handle === "string" && typeof r.state === "string") finalStates.set(r.handle, r.state);
  }
}
function staffingSummaryInTrace(events) {
  let ticketsCreated = 0;
  let filedLocally = 0;
  let dispatchAttempts = 0;
  let dispatched = 0;
  const dispatchRefusals = [];
  const personaSubagents = [];
  const handles = [];
  const finalStates = /* @__PURE__ */ new Map();
  for (const ev of events) {
    if (ev.category !== "tool") continue;
    if (isTicketWriteTool(ev.label) && !ev.isError && !isFailedToolResult(ev.result)) {
      ticketsCreated += 1;
      if (isLocalTicketCreateLabel(ev.label)) filedLocally += 1;
    }
    if (isDispatchTool(ev.label)) {
      dispatchAttempts += 1;
      if (didDispatch(ev)) dispatched += 1;
      else dispatchRefusals.push({ label: ev.label, message: refusalMessage(ev) });
    }
    if (ev.label === "spawn_agent") {
      const agent = asAgentOf(ev.args);
      if (!agent) continue;
      const args = ev.args;
      const result = toolResultRecord(ev.result);
      const label = typeof args?.label === "string" && args.label.trim() || typeof result?.label === "string" && result.label.trim() || (typeof args?.task === "string" ? args.task.trim().slice(0, 60) : "") || "delegated work";
      const handle = typeof result?.handle === "string" ? result.handle : "";
      handles.push(handle);
      personaSubagents.push({
        agent,
        label,
        ok: !ev.isError && !isFailedToolResult(ev.result) && result?.ok !== false
      });
    } else if (WAIT_AGENTS_TOOL.test(ev.label)) {
      recordWaitReports(ev, finalStates);
    }
  }
  personaSubagents.forEach((p, i) => {
    const state = handles[i] ? finalStates.get(handles[i]) : void 0;
    if (!state) return;
    p.state = state;
    if (state !== "done") p.ok = false;
  });
  const verdict = dispatched > 0 || personaSubagents.some((p) => p.ok) ? "staffed" : dispatchRefusals.length > 0 ? "staffing-refused" : ticketsCreated > 0 && filedLocally === ticketsCreated ? "filed-locally" : ticketsCreated > 0 ? sessionWorkInTrace(events) > 0 ? "self-served" : "filed-not-staffed" : "no-work-filed";
  return { ticketsCreated, filedLocally, dispatchAttempts, dispatched, dispatchRefusals, personaSubagents, verdict };
}

// src/runFindings/runView.ts
var HAND_OFF_DUE = "loop.hand_off_due";
var ROLE_HANDOFF = "llm.role_handoff";
function jsonBytes2(v) {
  try {
    return utf8ByteLength(JSON.stringify(v ?? null));
  } catch {
    return 0;
  }
}
function isCheck(ev) {
  if (CHECK_TOOL.test(ev.label)) return true;
  return SHELL_TOOLS.has(ev.label) && CHECK_COMMAND.test(commandOf2(ev));
}
function callOf(ev, step, turn) {
  const ok = !ev.isError && !isFailedToolResult(ev.result);
  const args = jsonRecord(ev.args);
  const write = ok && isCodeChangeTool(ev.label) && !isCacheAnswered(ev);
  const err = jsonRecord(ev.result).error;
  return {
    step,
    turn,
    name: ev.label,
    args,
    ok,
    argBytes: jsonBytes2(ev.args),
    write,
    check: ok && isCheck(ev),
    paths: write ? editedPathsOf(ev.label, args) : [],
    ...!ok && typeof err === "string" ? { error: err } : {}
  };
}
function kindOf(t, failed4) {
  if (failed4) return "failed";
  if (t.forced) return "forced";
  if (t.calls.some((c) => c.write)) return "write";
  return t.toolCalls > 0 || t.calls.length > 0 ? "read" : "text";
}
function buildRunView(events, messages = []) {
  const list2 = [...events];
  const turns = [];
  const calls = [];
  let forcedNext = false;
  let stopped = null;
  for (const [i, ev] of list2.entries()) {
    const step = i + 1;
    const current = turns[turns.length - 1];
    if (ev.label === HAND_OFF_DUE) {
      forcedNext = true;
      continue;
    }
    if (ev.label === STOPPED_TURN_STEP) {
      const model = jsonRecord(ev.args).model;
      stopped = { step, ...typeof model === "string" ? { model } : {} };
      continue;
    }
    if (ev.label === "llm.complete") {
      const logged = modelTurnLog([ev])[0];
      if (!logged) continue;
      const failed4 = logged.failed === true;
      turns.push({
        index: turns.length + 1,
        step,
        role: logged.role ?? "",
        model: logged.model,
        kind: failed4 ? "failed" : "text",
        toolCalls: logged.toolCalls,
        promptTokens: ev.usage?.prompt ?? 0,
        completionTokens: logged.completionTokens ?? 0,
        durationMs: logged.durationMs ?? 0,
        argBytes: logged.argBytes ?? 0,
        forced: forcedNext && !failed4,
        text: "",
        calls: []
      });
      if (!failed4) forcedNext = false;
      stopped = null;
      continue;
    }
    if (!current) {
      if (ev.category === "tool") calls.push(callOf(ev, step, 0));
      continue;
    }
    if (ev.label === "agent.message" && typeof ev.result === "string" && !current.text) current.text = ev.result;
    else if (ev.label === ROLE_HANDOFF && typeof jsonRecord(ev.args).via === "string") current.handOffVia = jsonRecord(ev.args).via;
    else if (ev.category === "tool") {
      const call = callOf(ev, step, current.index);
      current.calls.push(call);
      calls.push(call);
    }
  }
  for (const t of turns) t.kind = kindOf(t, t.kind === "failed");
  return {
    events: list2,
    messages: [...messages],
    turns,
    calls,
    stopped,
    routing: routingByRole(modelTurnLog(list2), list2),
    staffing: staffingSummaryInTrace(list2)
  };
}

// src/runFindings/detectRunFindings.ts
var SEVERITY_ORDER = { error: 0, warn: 1, info: 2 };
var firstStep = (f) => f.evidence.reduce((min, e) => Math.min(min, e.step), Number.POSITIVE_INFINITY);
function compareFindings2(a, b) {
  return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || firstStep(a) - firstStep(b) || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
function summaryOf(view, findings2, identity) {
  const ask2 = view.messages.find((m) => m.role === "user")?.content.replace(/\s+/g, " ").trim() ?? "";
  const max = RUN_FINDING_POLICY.excerptChars;
  const counts = { info: 0, warn: 0, error: 0 };
  for (const f of findings2) counts[f.severity] += 1;
  return {
    id: identity.id ?? "",
    title: identity.title ?? (ask2.length > max ? `${ask2.slice(0, max - 1).trimEnd()}\u2026` : ask2),
    startedAt: view.events[0]?.ts ?? "",
    endedAt: view.events[view.events.length - 1]?.ts ?? "",
    models: [...new Set(view.turns.map((t) => t.model))],
    turns: view.turns.length,
    counts
  };
}
function detectRunFindings(events, messages = [], identity = {}) {
  const view = buildRunView(events, messages);
  const findings2 = withUniqueIds(RUN_FINDING_REGISTRY.flatMap((d) => d.detect(view)).sort(compareFindings2));
  return {
    summary: summaryOf(view, findings2, identity),
    turns: view.turns.map((t) => ({
      index: t.index,
      role: t.role,
      model: t.model,
      kind: t.kind,
      toolCalls: t.toolCalls,
      promptTokens: t.promptTokens,
      completionTokens: t.completionTokens,
      durationMs: t.durationMs
    })),
    findings: findings2,
    files: fileLedger(view).map((f) => ({ path: f.path, writes: f.writes, checked: f.checked }))
  };
}

// src/types.ts
var STEP_MESSAGE_ROLE = "tool";
function isStepMessage(m) {
  return m.role === STEP_MESSAGE_ROLE;
}

// src/persistedSteps.ts
function stepSig(category, label, tsIso) {
  return `${category}|${label}|${tsIso ?? ""}`;
}
function parseStepMessage(metadata) {
  if (!metadata) return null;
  try {
    const m = JSON.parse(metadata);
    if (m.kind !== "step" || typeof m.category !== "string") return null;
    return {
      step: {
        ...typeof m.runId === "string" ? { runId: m.runId } : {},
        category: m.category,
        label: typeof m.label === "string" ? m.label : m.category,
        args: m.args,
        result: m.result,
        isError: m.isError,
        durationMs: m.durationMs,
        resultBytes: m.resultBytes,
        truncated: m.truncated,
        usage: m.usage,
        finishReason: m.finishReason,
        textChars: m.textChars,
        ttftMs: m.ttftMs
      },
      tsIso: typeof m.ts === "string" ? m.ts : void 0
    };
  } catch {
    return null;
  }
}
function traceWithPersistedSteps(messages, trace) {
  const seen = /* @__PURE__ */ new Set();
  for (const ev of trace) seen.add(stepSig(ev.category, ev.label, ev.ts));
  const fromMessages = [];
  for (const message of messages) {
    if (!isStepMessage(message)) continue;
    const parsed = parseStepMessage(message.metadata);
    if (!parsed) continue;
    const sig2 = stepSig(parsed.step.category, parsed.step.label, parsed.tsIso);
    if (seen.has(sig2)) continue;
    seen.add(sig2);
    const s = parsed.step;
    fromMessages.push({
      ts: parsed.tsIso ?? message.createdAt ?? "",
      recovered: true,
      category: s.category,
      label: s.label,
      args: s.args,
      result: s.result,
      ...s.isError ? { isError: true } : {},
      ...s.durationMs != null ? { durationMs: s.durationMs } : {},
      ...s.ttftMs != null ? { ttftMs: s.ttftMs } : {},
      ...s.resultBytes != null ? { resultBytes: s.resultBytes } : {},
      ...s.truncated ? { truncated: true } : {},
      ...s.usage ? { usage: s.usage } : {},
      ...s.finishReason !== void 0 ? { finishReason: s.finishReason } : {},
      ...s.textChars != null ? { textChars: s.textChars } : {}
    });
  }
  if (fromMessages.length === 0) return trace;
  return [...trace, ...fromMessages].sort((a, b) => a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  RUN_FINDING_POLICY,
  RUN_FINDING_REGISTRY,
  buildRunView,
  compareFindings,
  detectRunFindings,
  traceWithPersistedSteps
});
//# sourceMappingURL=runFindings.cjs.map