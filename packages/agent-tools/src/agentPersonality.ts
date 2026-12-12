/**
 * An agent's personality, and the ONE place it becomes an {@link AgentSpec}.
 *
 * Three front doors describe the same "computer person": a manifest agent (its
 * instructions file's front matter, `agentFrontMatter.ts`), a canvas agent card
 * (title / personality / instructions / psychometric on the node) and a registered
 * cloud agent (`ide_agents` title / bio / skills / psychometric). Each reads its own
 * storage into an {@link AgentPersonality} and calls {@link personalitySpec}; the spec
 * is lowered by {@link lowerAgentSpec}. So the same personality renders the same
 * prompt wherever the agent runs — the identity, the compiled psychometric directives
 * and exec levers, then the agent's own instructions, then the host's context.
 *
 * Pure and dependency-free like the rest of the spec layer (Worker, Node, browser).
 */
import { compilePsychometricProfile, type PsychProfile } from "./psychometrics.js";
import type { AgentSpec, AgentSpecMemory } from "./spec.js";

/** Who an agent is — the fields every front door shares. All optional: an agent with none is just its name. */
export interface AgentPersonality {
  /** Display name; the host's id for the agent when absent. */
  name?: string;
  title?: string;
  bio?: string;
  skills?: string[];
  /** The trait vector compiled into directives + exec levers (`psychometrics.ts`). */
  psychometric?: PsychProfile;
  /** Platform / marketplace persona slugs a connected host may resolve and apply. */
  personas?: string[];
  /** A registered agent this one IS (`agent: <ref>` in front matter): a connected host resolves it to that agent's personality. */
  agentRef?: string;
}

export interface PersonalitySpecInput {
  /** The agent's id on its host — the name when the personality names none. */
  name: string;
  personality?: AgentPersonality;
  /** The agent's own instructions (a manifest agent's instructions body, a card's direction). */
  instructions?: string;
  /** Context the host adds after the instructions, in order (a workforce's organisation brief, its tool line). */
  context?: readonly (string | undefined)[];
  memory?: AgentSpecMemory;
}

/**
 * Overlay one personality on another, field by field: a set field of `over` wins, an
 * absent one keeps `base`'s. How a host applies a resolved registered agent (`agentRef`)
 * under a manifest agent's own front matter, or an explicit declaration over the file.
 */
export function mergePersonality(base: AgentPersonality | undefined, over: AgentPersonality | undefined): AgentPersonality {
  const merged: AgentPersonality = { ...base };
  for (const [key, value] of Object.entries(over ?? {}) as Array<[keyof AgentPersonality, unknown]>) {
    if (value === undefined || value === null || value === "") continue;
    (merged as Record<string, unknown>)[key] = value;
  }
  return merged;
}

/** The canonical {@link AgentSpec} for a personality — the one builder every front door calls before {@link lowerAgentSpec}. */
export function personalitySpec(input: PersonalitySpecInput): AgentSpec {
  const p = input.personality ?? {};
  const compiled = p.psychometric ? compilePsychometricProfile(p.psychometric) : undefined;
  const hasParams = compiled ? Object.keys(compiled.params).length > 0 : false;
  const name = p.name?.trim() || input.name;
  const briefs = [input.instructions, ...(input.context ?? [])].filter((entry): entry is string => Boolean(entry?.trim()));
  return {
    identity: {
      name,
      ...(p.title?.trim() ? { title: p.title.trim() } : {}),
      ...(p.bio?.trim() ? { bio: p.bio.trim() } : {}),
      ...(p.skills?.length ? { skills: p.skills } : {}),
    },
    ...(compiled && (compiled.directives.length > 0 || hasParams)
      ? { persona: { ...(compiled.directives.length > 0 ? { directives: compiled.directives } : {}), ...(hasParams ? { execParams: compiled.params } : {}) } }
      : {}),
    ...(briefs.length > 0 ? { briefs } : {}),
    ...(input.memory ? { memory: input.memory } : {}),
  };
}

/**
 * Read a psychometric profile from an untrusted value (a parsed front-matter mapping, a
 * card field, a stored JSON string). Keeps only numeric vector entries, an Enneagram type
 * 1–9 and an MBTI string; returns `undefined` when nothing usable is left. `issues`
 * collects what was dropped, for a caller that reports it.
 */
export function coercePsychProfile(raw: unknown, issues?: string[]): PsychProfile | undefined {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      issues?.push("psychometric: not a mapping");
      return undefined;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    if (value !== undefined && value !== null) issues?.push("psychometric: not a mapping");
    return undefined;
  }
  const source = value as Record<string, unknown>;
  const profile: PsychProfile = {};
  if (source.vector !== undefined) {
    if (source.vector && typeof source.vector === "object" && !Array.isArray(source.vector)) {
      const vector: Record<string, number> = {};
      for (const [dim, score] of Object.entries(source.vector as Record<string, unknown>)) {
        const n = typeof score === "number" ? score : typeof score === "string" && score.trim() !== "" ? Number(score) : Number.NaN;
        if (Number.isFinite(n)) vector[dim] = n;
        else issues?.push(`psychometric.vector.${dim}: not a number`);
      }
      if (Object.keys(vector).length > 0) profile.vector = vector;
    } else {
      issues?.push("psychometric.vector: not a mapping");
    }
  }
  if (source.enneagramType !== undefined) {
    const type = Number(source.enneagramType);
    if (Number.isInteger(type) && type >= 1 && type <= 9) profile.enneagramType = type;
    else issues?.push("psychometric.enneagramType: not 1-9");
  }
  if (typeof source.mbti === "string" && source.mbti.trim()) profile.mbti = source.mbti.trim();
  return Object.keys(profile).length > 0 ? profile : undefined;
}
