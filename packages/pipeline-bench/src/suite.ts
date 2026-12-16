/**
 * The prompt sample (spec §5): one JSON file per prompt under `src/suite/`, each naming a small fixture workspace under
 * `src/suite/fixtures/`. Loading validates the shape, so a malformed prompt fails the bench at start, not mid-run.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { BenchPrompt } from "./contract.js";

const ANSWERED_BY = new Set(["prefetch", "memory", "kernel"]);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Why a parsed prompt is malformed; empty ⇒ valid. */
export function promptProblems(value: unknown): string[] {
  const p = value as Partial<BenchPrompt> | null;
  if (!p || typeof p !== "object") return ["not an object"];
  const problems: string[] = [];
  if (typeof p.id !== "string" || !/^[a-z0-9-]+$/.test(p.id)) problems.push("id must be kebab-case");
  if (typeof p.prompt !== "string" || !p.prompt) problems.push("prompt is required");
  if (typeof p.fixture !== "string" || !p.fixture) problems.push("fixture is required");
  if (p.surfaces !== "all" && !isStrings(p.surfaces)) problems.push("surfaces must be \"all\" or a list");
  const accept = p.accept;
  if (!accept || typeof accept !== "object") problems.push("accept is required");
  else {
    if (accept.tools !== undefined && !isStrings(accept.tools)) problems.push("accept.tools must be a list");
    if (accept.finalIncludes !== undefined && !isStrings(accept.finalIncludes)) problems.push("accept.finalIncludes must be a list");
    if (accept.verify !== undefined && typeof accept.verify !== "string") problems.push("accept.verify must be a command");
  }
  const expect = p.expect;
  if (!expect || typeof expect !== "object") problems.push("expect is required");
  else {
    if (expect.answeredBy !== undefined && !ANSWERED_BY.has(expect.answeredBy)) problems.push("expect.answeredBy must be prefetch, memory or kernel");
    if (expect.maxModelTurns !== undefined && !(Number.isInteger(expect.maxModelTurns) && expect.maxModelTurns >= 0)) problems.push("expect.maxModelTurns must be a whole number");
  }
  if (p.stop !== undefined) {
    const counts = p.stop && typeof p.stop === "object" ? [p.stop.afterToolCalls, p.stop.afterModelTurns].filter((n) => n !== undefined) : [];
    if (counts.length === 0 || !counts.every((n) => Number.isInteger(n) && n! >= 0)) problems.push("stop needs afterToolCalls and/or afterModelTurns as whole numbers");
  }
  if (p.memory !== undefined) {
    const ok = Array.isArray(p.memory) && p.memory.every((m) => m && typeof m === "object" && typeof m.key === "string" && m.key !== "" && typeof m.text === "string" && m.text !== "");
    if (!ok) problems.push("memory must be a list of { key, text } with both non-empty");
  }
  return problems;
}

/** Every prompt in `suiteDir`, sorted by id; throws naming each malformed file or missing fixture. */
export function loadSuite(suiteDir: string): BenchPrompt[] {
  const prompts: BenchPrompt[] = [];
  const problems: string[] = [];
  for (const file of readdirSync(suiteDir).filter((f) => f.endsWith(".json")).sort()) {
    const parsed: unknown = JSON.parse(readFileSync(join(suiteDir, file), "utf8"));
    const found = promptProblems(parsed);
    const prompt = parsed as BenchPrompt;
    if (!found.length && !existsSync(fixtureDir(suiteDir, prompt))) found.push(`fixture '${prompt.fixture}' does not exist`);
    if (found.length) problems.push(`${file}: ${found.join("; ")}`);
    else prompts.push(prompt);
  }
  if (problems.length) throw new Error(`pipeline-bench: malformed suite\n${problems.join("\n")}`);
  return prompts.sort((a, b) => a.id.localeCompare(b.id));
}

/** The absolute fixture workspace dir of a prompt. */
export function fixtureDir(suiteDir: string, prompt: Pick<BenchPrompt, "fixture">): string {
  return join(suiteDir, "fixtures", prompt.fixture);
}

/** Does this prompt run on `surface`? */
export const runsOn = (prompt: BenchPrompt, surface: string): boolean => prompt.surfaces === "all" || prompt.surfaces.includes(surface);