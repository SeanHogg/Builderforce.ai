/**
 * policy/guards/postEdit.ts — D7: check a file the moment the run changes it, not at
 * finish. Ported from `api/src/application/runtime/costLoop/postEditVerify.ts`.
 *
 * The finish gate already runs the shell-free source/config policy over every changed
 * file, but only when the model calls `finish` — by then it has built three more edits
 * on top of the broken one. Here the SAME policy runs right after each successful
 * `write_file` / `edit_file`: a write is checked on the bytes it sent (no read back),
 * an edit on the committed result. Only a FAILURE reaches the model, as one short note
 * on that tool's result; a pass adds nothing. The verdict also feeds the verifier
 * cascade (D1) as the code unit's verifier.
 *
 * The source-quality policy it applies (`checkFileContent` / `verifyWrittenFiles` /
 * `isVerifiablePath`) is ported alongside as `sourcePolicy.ts`; this module is the
 * per-call wiring that decides WHEN to check and HOW to surface a failure.
 *
 * No `node:*` imports, no DOM.
 */

import { editedFilesOf } from "@builderforce/code/edit";
import { fileFindings } from "@builderforce/run-delta";
import { withAdvisory } from "@builderforce/run-guards";
import {
  checkFileContent,
  foldVerifyOutcomes,
  isVerifiablePath,
  type VerifyResult,
} from "./sourcePolicy.js";

const EDIT_TOOLS: ReadonlySet<string> = new Set(["write_file", "edit_file"]);

/** Errors quoted per note — enough to act on, short enough not to bury the result. */
const NOTE_ERRORS = 5;

function succeeded(data: unknown): boolean {
  return !(data && typeof data === "object" && (data as { ok?: unknown }).ok === false);
}

const ANTI_PATTERN_MESSAGES = {
  "catch-swallowed": "Handle or propagate the error. Give a reason with // error-logging: for deliberate silence.",
  "commented-out-code": "Remove the commented-out code.",
  "long-parameter-list": "Group related parameters into a value object.",
} as const;

async function antiPatternOutcome(file: { path: string; before: string | null; after: string }) {
  const findings = await fileFindings(file, Object.keys(ANTI_PATTERN_MESSAGES));
  const errors = findings.map((finding) => ({
    line: finding.line,
    ruleId: finding.ruleId,
    message: ANTI_PATTERN_MESSAGES[finding.ruleId as keyof typeof ANTI_PATTERN_MESSAGES],
  }));
  return errors.length ? { path: file.path, kind: "errors" as const, errors } : null;
}

async function replacementOutcomes(call: { name: string; args: unknown }) {
  const outcomes = await Promise.all(editedFilesOf(call.name, call.args).map(async (file) => {
    if (file.after === undefined || (call.name === "edit_file" && file.before === undefined)) return null;
    const outcome = await antiPatternOutcome({ path: file.path, before: file.before ?? null, after: file.after });
    if (call.name === "write_file" || !outcome) return outcome;
    return { ...outcome, errors: outcome.errors.map((error) => ({ ...error, line: undefined })) };
  }));
  return outcomes.filter((outcome) => outcome !== null);
}

async function replacementVerdict(call: { name: string; args: unknown }): Promise<VerifyResult | null> {
  const verdict = foldVerifyOutcomes(await replacementOutcomes(call));
  return verdict.ok ? null : verdict;
}

/** Check the exact replacements when the host cannot supply a complete post-image. */
export async function replacementAntiPatternNote(call: { name: string; args: unknown; result: unknown }): Promise<string | null> {
  if (!EDIT_TOOLS.has(call.name) || !succeeded(call.result)) return null;
  const verdict = await replacementVerdict(call);
  return verdict ? postEditNote(verdict) : null;
}

export function isAntiPatternRule(ruleId?: string): boolean {
  return ruleId !== undefined && Object.hasOwn(ANTI_PATTERN_MESSAGES, ruleId);
}

interface PostEditOptions {
  content?: string | null;
  read?: (path: string) => Promise<string | null>;
  bound?: boolean;
  antiPatternsOnly?: boolean;
}

async function verifyContent(
  file: { path: string; content: string; before?: string | null },
  opts: PostEditOptions,
  call: { name: string; args: unknown },
): Promise<VerifyResult | null> {
  const { path, content, before } = file;
  const outcomes = opts.antiPatternsOnly ? [] : [{ path, ...checkFileContent(path, content) }];
  if (before === undefined) outcomes.push(...await replacementOutcomes(call));
  else {
    const antiPatterns = await antiPatternOutcome({ path, before, after: content });
    if (antiPatterns) outcomes.push(antiPatterns);
  }
  const result = foldVerifyOutcomes(outcomes);
  return result.checked.length || result.errors.length ? result : null;
}

/** Recover the original only when the replacement's location is unambiguous. */
function beforeEdit(committed: string, args: Record<string, unknown>): string | undefined {
  const { old_string: old, new_string: replacement } = args;
  if (typeof old !== "string" || typeof replacement !== "string" || !replacement) return undefined;
  const offset = committed.indexOf(replacement);
  if (offset < 0 || offset !== committed.lastIndexOf(replacement)) return undefined;
  return committed.slice(0, offset) + old + committed.slice(offset + replacement.length);
}

/**
 * The post-edit verdict for one dispatched call, or null when there is nothing to
 * check (not an edit, it failed, or no policy applies to the path). `content` is the
 * bytes a `write_file` sent (checked without a read back); a `repoCtx` with a `read`
 * port lets an `edit_file` be checked on its committed result.
 */
export async function verifyAfterEdit(
  call: { name: string; args: Record<string, unknown> },
  data: unknown,
  opts: PostEditOptions = {},
): Promise<VerifyResult | null> {
  // D7 checks a repository-bound run's edits; a run with no repository has nothing to check them against.
  if (opts.bound === false || !EDIT_TOOLS.has(call.name) || !succeeded(data)) return null;
  const path = typeof call.args.path === "string" ? call.args.path.trim() : "";
  if (!path || !isVerifiablePath(path)) return replacementVerdict(call);
  const content = call.name === "write_file" && typeof call.args.content === "string"
    ? call.args.content
    : opts.content ?? null;
  if (content !== null) {
    return verifyContent({ path, content, before: call.name === "write_file" ? null : beforeEdit(content, call.args) }, opts, call);
  }
  // An edit (or a write whose content is not in hand): check the committed result
  // through the caller's read port, when one exists.
  // error-logging: an unavailable post-image falls back to the replacement bytes.
  const committed = await opts.read?.(path).catch(() => null);
  if (committed == null) return replacementVerdict(call);
  const before = call.name === "write_file" ? null : beforeEdit(committed, call.args);
  return verifyContent({ path, content: committed, before }, opts, call);
}

/** The one short note a failed check adds to the tool result. */
export function postEditNote(v: VerifyResult): string {
  const lines = v.errors
    .slice(0, NOTE_ERRORS)
    .map((e) => `- ${e.path}${e.line ? `:${e.line}` : ""}${e.ruleId ? ` [${e.ruleId}]` : ""}: ${e.message}`);
  const more = v.errors.length > NOTE_ERRORS ? `\n- …and ${v.errors.length - NOTE_ERRORS} more` : "";
  return `Post-edit check FAILED (shell-free source/config policy) — fix this before building on it:\n${lines.join("\n")}${more}`;
}

/** The tool result the model reads: unchanged on a pass, with the note on a failure. */
export function withPostEditNote(data: unknown, v: VerifyResult | null): unknown {
  return v && !v.ok ? withAdvisory(data, postEditNote(v)) : data;
}

// Re-exported so the finish gate and the verify hook share ONE source-policy module.
export { isVerifiablePath } from "./sourcePolicy.js";
