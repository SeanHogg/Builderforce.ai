/**
 * Tool vocabularies (spec §4 Modes): a surface whose tools are named differently records and replays its OWN cassette turns,
 * keyed `<prompt>/<vocabulary>/<lane>/<ordinal>`. The vocabulary is DATA (`surfaceProfile.json` `vocabulary`, default
 * `canonical`). The surfaces sharing a vocabulary share one recording per prompt, so a recording replaces a vocabulary's cassette
 * only when every surface of that group that runs the prompt is selected: a partial selection would wipe the others' turns and
 * hashes. Pure.
 */

import { CANONICAL_VOCABULARY, type BenchPrompt } from "./contract.js";
import type { SurfaceProfile } from "./consistency.js";
import { runsOn } from "./suite.js";

/** The tool vocabulary a surface's cassette turns are keyed by. */
export function vocabularyOf(surface: string, profile: Pick<SurfaceProfile, "surfaces">): string {
  return profile.surfaces[surface]?.vocabulary ?? CANONICAL_VOCABULARY;
}

/** One (prompt, vocabulary) cassette a record run replaces, and the surfaces of its group that must all record it cleanly. */
export interface RecordingGroup {
  promptId: string;
  vocabulary: string;
  surfaces: string[];
}

/** What a record run may do to the cassettes: the (prompt, vocabulary) cassettes it replaces, and the partial selections it refuses. */
interface RecordingPlan {
  replace: RecordingGroup[];
  /** One line per (prompt, vocabulary) group the selection covers only in part; non-empty ⇒ the recording is refused. */
  partial: string[];
}

/**
 * For each prompt, group the surfaces that run it (`known`, every bench target) by vocabulary. A group whose surfaces are all
 * `selected` is re-recorded (replaced); a group with none selected is left alone; a group selected only in part is refused.
 */
export function recordingPlan(
  prompts: readonly BenchPrompt[], known: readonly string[], selected: readonly string[], profile: Pick<SurfaceProfile, "surfaces">,
): RecordingPlan {
  const plan: RecordingPlan = { replace: [], partial: [] };
  for (const prompt of prompts) {
    const groups = new Map<string, string[]>();
    for (const surface of known.filter((s) => runsOn(prompt, s))) {
      const vocabulary = vocabularyOf(surface, profile);
      groups.set(vocabulary, [...(groups.get(vocabulary) ?? []), surface]);
    }
    for (const [vocabulary, members] of groups) {
      const chosen = members.filter((s) => selected.includes(s));
      if (!chosen.length) continue;
      if (chosen.length === members.length) plan.replace.push({ promptId: prompt.id, vocabulary, surfaces: members });
      else plan.partial.push(`${prompt.id} (${vocabulary} vocabulary): selected ${chosen.join(", ")}, not ${members.filter((s) => !chosen.includes(s)).join(", ")}`);
    }
  }
  return plan;
}
