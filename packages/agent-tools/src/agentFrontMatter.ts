/**
 * A manifest agent's personality, read from its instructions file's FRONT MATTER — no
 * manifest schema change. The file (`agents/<role>.md`) may open with a YAML block:
 *
 * ```md
 * ---
 * name: Rhea
 * title: Head of Research
 * bio: Finds what matters before anyone asks.
 * skills: [market research, competitor analysis]
 * personas: [analyst]
 * agent: agt_123            # or: this agent IS a registered agent (a connected host resolves it)
 * psychometric:
 *   enneagramType: 5
 *   vector:
 *     hexaco.openness: 80
 *     hexaco.conscientiousness: 72
 * ---
 * You research the market ...
 * ```
 *
 * The ONE parser for it (every host reads the file through this). Pure, no YAML
 * dependency: it reads the subset front matter uses — `key: value` mappings nested by
 * indentation, `- item` lists, `[a, b]` flow lists, JSON `{…}` values, quoted strings,
 * numbers, booleans and `#` comments. Malformed input never throws: what cannot be read
 * is reported in `issues` and left out, and a block that is never closed is not front
 * matter at all (the whole text stays the body).
 */
import { coercePsychProfile, mergePersonality, personalitySpec, type AgentPersonality } from "./agentPersonality.js";
import type { AgentSpec, AgentSpecMemory } from "./spec.js";

export interface AgentFrontMatter {
  /** What the front matter declares (empty when there is none). */
  personality: AgentPersonality;
  /** The instructions after the front matter (the whole text when there is none). */
  body: string;
  /** Whether the text opened with a closed front-matter block. */
  hasFrontMatter: boolean;
  /** What could not be read, one line each (`psychometric.vector.x: not a number`). */
  issues: string[];
}

const FENCE = /^---\s*$/;
const CLOSE = /^(---|\.\.\.)\s*$/;
const KEY_LINE = /^("[^"]*"|'[^']*'|[^:#\s][^:#]*?)\s*:(?:\s+(.*))?$/;

interface Line {
  indent: number;
  text: string;
  no: number;
}

function stripComment(raw: string): string {
  // A `#` starts a comment only outside quotes and after whitespace (YAML's rule), so `C#` and `"a # b"` survive.
  let quote: string | undefined;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (quote) {
      if (ch === quote) quote = undefined;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "#" && (i === 0 || /\s/.test(raw[i - 1]!))) {
      return raw.slice(0, i).trimEnd();
    }
  }
  return raw;
}

function unquote(text: string): string {
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    try {
      return JSON.parse(text) as string;
    } catch {
      return text.slice(1, -1);
    }
  }
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
  return text;
}

function scalar(raw: string, where: string, issues: string[]): unknown {
  const text = stripComment(raw).trim();
  if (text === "" || text === "~" || text === "null") return null;
  if (text === "true") return true;
  if (text === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (text.startsWith("{")) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      issues.push(`${where}: unreadable {…} value`);
      return undefined;
    }
  }
  if (text.startsWith("[")) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      if (!text.endsWith("]")) {
        issues.push(`${where}: unclosed […] list`);
        return undefined;
      }
      const inner = text.slice(1, -1).trim();
      return inner ? inner.split(",").map((entry) => scalar(entry, where, issues)) : [];
    }
  }
  return unquote(text);
}

/** Parse the lines at `indent` from `start` as one mapping or list; returns where it stopped. */
function block(lines: readonly Line[], start: number, indent: number, path: string, issues: string[]): { value: unknown; next: number } {
  const first = lines[start];
  if (!first) return { value: null, next: start };
  const isList = first.text === "-" || first.text.startsWith("- ");
  const list: unknown[] = [];
  const map: Record<string, unknown> = {};
  let i = start;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.indent < indent) break;
    if (line.indent > indent) {
      issues.push(`line ${line.no}: unexpected indentation`);
      i++;
      continue;
    }
    if (isList) {
      if (!(line.text === "-" || line.text.startsWith("- "))) break;
      const item = line.text.slice(1).trim();
      const where = `${path}[${list.length}]`;
      if (item) {
        list.push(scalar(item, where, issues));
        i++;
      } else {
        const nested = lines[i + 1] && lines[i + 1]!.indent > indent ? block(lines, i + 1, lines[i + 1]!.indent, where, issues) : { value: null, next: i + 1 };
        list.push(nested.value);
        i = nested.next;
      }
      continue;
    }
    const match = KEY_LINE.exec(line.text);
    if (!match) {
      issues.push(`line ${line.no}: expected "key: value"`);
      i++;
      continue;
    }
    const key = unquote(match[1]!.trim());
    const where = path ? `${path}.${key}` : key;
    const rest = match[2] ?? "";
    if (stripComment(rest).trim()) {
      map[key] = scalar(rest, where, issues);
      i++;
    } else if (lines[i + 1] && lines[i + 1]!.indent > indent) {
      const nested = block(lines, i + 1, lines[i + 1]!.indent, where, issues);
      map[key] = nested.value;
      i = nested.next;
    } else {
      map[key] = null;
      i++;
    }
  }
  return { value: isList ? list : map, next: i };
}

/** The YAML-subset mapping of a front-matter block's lines. */
export function parseFrontMatterBlock(raw: readonly string[], issues: string[] = []): Record<string, unknown> {
  const lines: Line[] = [];
  raw.forEach((text, index) => {
    if (!text.trim() || text.trim().startsWith("#")) return;
    if (/^\s*\t/.test(text)) issues.push(`line ${index + 2}: tab indentation`);
    const indent = text.length - text.replace(/^[ \t]+/, "").length;
    lines.push({ indent, text: text.trim(), no: index + 2 });
  });
  if (lines.length === 0) return {};
  const { value, next } = block(lines, 0, lines[0]!.indent, "", issues);
  for (const line of lines.slice(next)) issues.push(`line ${line.no}: unexpected indentation`);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    issues.push("front matter is not a mapping");
    return {};
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, key: string, issues: string[]): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  issues.push(`${key}: not text`);
  return undefined;
}

function textList(value: unknown, key: string, issues: string[]): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const entries = typeof value === "string" ? value.split(",") : Array.isArray(value) ? value : undefined;
  if (!entries) {
    issues.push(`${key}: not a list`);
    return undefined;
  }
  const out = entries.flatMap((entry) => (typeof entry === "string" || typeof entry === "number" ? [String(entry).trim()] : [])).filter(Boolean);
  if (out.length !== entries.length) issues.push(`${key}: non-text entries dropped`);
  return out.length > 0 ? out : undefined;
}

/** Read the personality fields off a parsed front-matter mapping. Unknown keys are ignored (other tools put their own there). */
export function personalityFromFrontMatter(fields: Record<string, unknown>, issues: string[] = []): AgentPersonality {
  const personality: AgentPersonality = {};
  const name = text(fields.name, "name", issues);
  const title = text(fields.title, "title", issues);
  const bio = text(fields.bio, "bio", issues);
  const skills = textList(fields.skills, "skills", issues);
  const personas = textList(fields.personas ?? fields.persona, fields.personas !== undefined ? "personas" : "persona", issues);
  const agentRef = text(fields.agent, "agent", issues);
  const psychometric = fields.psychometric === undefined || fields.psychometric === null ? undefined : coercePsychProfile(fields.psychometric, issues);
  if (name) personality.name = name;
  if (title) personality.title = title;
  if (bio) personality.bio = bio;
  if (skills) personality.skills = skills;
  if (personas) personality.personas = personas;
  if (agentRef) personality.agentRef = agentRef;
  if (psychometric) personality.psychometric = psychometric;
  return personality;
}

/** Split an instructions file into its front-matter personality and its body. Never throws. */
export function parseAgentFrontMatter(source: string | undefined | null): AgentFrontMatter {
  const raw = (source ?? "").replace(/^﻿/, "");
  const lines = raw.split(/\r?\n/);
  if (!FENCE.test(lines[0] ?? "")) return { personality: {}, body: raw, hasFrontMatter: false, issues: [] };
  const close = lines.findIndex((line, index) => index > 0 && CLOSE.test(line));
  if (close < 0) return { personality: {}, body: raw, hasFrontMatter: false, issues: ["front matter is not closed with ---"] };
  const issues: string[] = [];
  const fields = parseFrontMatterBlock(lines.slice(1, close), issues);
  const body = lines.slice(close + 1).join("\n").replace(/^\s*\n/, "").trim();
  return { personality: personalityFromFrontMatter(fields, issues), body, hasFrontMatter: true, issues };
}

export interface ManifestAgentSpecInput {
  /** The agent's id on its host — its name when no personality names one. */
  name: string;
  /** The agent's instructions; front matter, when the text opens with one, is its personality. */
  instructions?: string | null;
  /** Personality the host declares (a manifest declaration, a canvas card's fields), over the front matter's. */
  personality?: AgentPersonality;
  /** What a connected host resolved for the agent (`agent: <ref>`): replaces the declared personality. */
  resolved?: AgentPersonality;
  /** Context the host adds after the instructions, in order (an organisation brief, a tool line). */
  context?: readonly (string | undefined)[];
  memory?: AgentSpecMemory;
}

/**
 * THE AgentSpec of an agent described by instructions + declared personality — the one builder a manifest
 * agent (`createEnvAgentHost`, the workforce), a canvas card and a registered cloud agent all lower through
 * `lowerAgentSpec`, so the same personality renders the same prompt on every path. Pure; never throws.
 */
export function manifestAgentSpec(input: ManifestAgentSpecInput): AgentSpec {
  const { personality, body } = parseAgentFrontMatter(input.instructions);
  return personalitySpec({
    name: input.name,
    personality: input.resolved ?? mergePersonality(personality, input.personality),
    instructions: body,
    ...(input.context ? { context: input.context } : {}),
    ...(input.memory ? { memory: input.memory } : {}),
  });
}
