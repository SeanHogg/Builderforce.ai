import { parseSlackTarget } from "../../../slack/targets.js";
import { createTargetIdMatcher } from "./target-id-matcher.js";

export function normalizeSlackMessagingTarget(raw: string): string | undefined {
  const target = parseSlackTarget(raw, { defaultKind: "channel" });
  return target?.normalized;
}

export const looksLikeSlackTargetId = createTargetIdMatcher([
  /^<@([A-Z0-9]+)>$/i,
  /^(user|channel|slack):/i,
  /^[@#]/,
  /^[CUWGD][A-Z0-9]{8,}$/i,
]);
