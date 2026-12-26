import { describe, expect, it } from "vitest";
import {
  isBinaryThinkingProvider,
  normalizeElevatedLevel,
  normalizeNoticeLevel,
  normalizeReasoningLevel,
  normalizeUsageDisplay,
  normalizeVerboseLevel,
} from "./thinking.js";

type Normalize = (raw?: string | null) => string | undefined;

const CASES: Array<{ name: string; normalize: Normalize; words: Record<string, string[]> }> = [
  ...[normalizeVerboseLevel, normalizeNoticeLevel].map((normalize) => ({
    name: normalize.name,
    normalize,
    words: {
      off: ["off", "false", "no", "0"],
      full: ["full", "all", "everything"],
      on: ["on", "minimal", "true", "yes", "1"],
    },
  })),
  {
    name: "normalizeUsageDisplay",
    normalize: normalizeUsageDisplay,
    words: {
      off: ["off", "false", "no", "0", "disable", "disabled"],
      tokens: [
        "on",
        "true",
        "yes",
        "1",
        "enable",
        "enabled",
        "tokens",
        "token",
        "tok",
        "minimal",
        "min",
      ],
      full: ["full", "session"],
    },
  },
  {
    name: "normalizeElevatedLevel",
    normalize: normalizeElevatedLevel,
    words: {
      off: ["off", "false", "no", "0"],
      full: ["full", "auto", "auto-approve", "autoapprove"],
      ask: ["ask", "prompt", "approval", "approve"],
      on: ["on", "true", "yes", "1"],
    },
  },
  {
    name: "normalizeReasoningLevel",
    normalize: normalizeReasoningLevel,
    words: {
      off: ["off", "false", "no", "0", "hide", "hidden", "disable", "disabled"],
      on: ["on", "true", "yes", "1", "show", "visible", "enable", "enabled"],
      stream: ["stream", "streaming", "draft", "live"],
    },
  },
];

describe("regression: level words after sharing one matcher", () => {
  it.each(CASES)("$name accepts every word in any case", ({ normalize, words }) => {
    for (const [level, spellings] of Object.entries(words)) {
      for (const word of spellings) {
        expect(normalize(word)).toBe(level);
        expect(normalize(word.toUpperCase())).toBe(level);
      }
    }
  });

  it.each(CASES)("$name rejects blank, unknown and untrimmed text", ({ normalize }) => {
    for (const raw of [undefined, null, "", "bogus", " on "]) {
      expect(normalize(raw)).toBeUndefined();
    }
  });

  it("does not grant elevation for a word of another setting", () => {
    expect(normalizeElevatedLevel("enable")).toBeUndefined();
    expect(normalizeElevatedLevel("all")).toBeUndefined();
  });
});

describe("isBinaryThinkingProvider", () => {
  it("covers the z.ai spellings the sessions view relies on", () => {
    expect(isBinaryThinkingProvider(" Z.AI ")).toBe(true);
    expect(isBinaryThinkingProvider("z-ai")).toBe(true);
    expect(isBinaryThinkingProvider("zai")).toBe(true);
    expect(isBinaryThinkingProvider("openai")).toBe(false);
    expect(isBinaryThinkingProvider(null)).toBe(false);
  });
});
