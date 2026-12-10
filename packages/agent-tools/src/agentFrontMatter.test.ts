import { describe, expect, it } from "vitest";
import { manifestAgentSpec, parseAgentFrontMatter } from "./agentFrontMatter.js";
import { mergePersonality, personalitySpec } from "./agentPersonality.js";
import { compilePsychometricProfile } from "./psychometrics.js";
import { lowerAgentSpec, PERSONA_BLOCK_HEADER } from "./spec.js";

const FILE = [
  "---",
  "name: Rhea",
  "title: Head of Research   # the role people know",
  'bio: "Finds what matters: before anyone asks."',
  "skills: [market research, competitor analysis]",
  "personas:",
  "  - analyst",
  "  - 'skeptic'",
  "agent: agt_123",
  "unknown_tool_key: kept out",
  "psychometric:",
  "  enneagramType: 5",
  "  vector:",
  "    hexaco.openness: 80",
  "    hexaco.conscientiousness: 72",
  "---",
  "",
  "You research the market and report weekly.",
].join("\n");

describe("parseAgentFrontMatter", () => {
  it("reads the personality and the body", () => {
    const parsed = parseAgentFrontMatter(FILE);
    expect(parsed.hasFrontMatter).toBe(true);
    expect(parsed.issues).toEqual([]);
    expect(parsed.body).toBe("You research the market and report weekly.");
    expect(parsed.personality).toEqual({
      name: "Rhea",
      title: "Head of Research",
      bio: "Finds what matters: before anyone asks.",
      skills: ["market research", "competitor analysis"],
      personas: ["analyst", "skeptic"],
      agentRef: "agt_123",
      psychometric: { enneagramType: 5, vector: { "hexaco.openness": 80, "hexaco.conscientiousness": 72 } },
    });
  });

  it("accepts a JSON psychometric, CRLF line ends and a BOM", () => {
    const parsed = parseAgentFrontMatter('﻿---\r\npsychometric: {"vector": {"hexaco.openness": 20}}\r\nskills: a, b\r\n---\r\nBody');
    expect(parsed.issues).toEqual([]);
    expect(parsed.personality).toEqual({ skills: ["a", "b"], psychometric: { vector: { "hexaco.openness": 20 } } });
    expect(parsed.body).toBe("Body");
  });

  it("is no front matter when the text does not open with ---", () => {
    expect(parseAgentFrontMatter("# Research\nDo research.")).toEqual({ personality: {}, body: "# Research\nDo research.", hasFrontMatter: false, issues: [] });
    expect(parseAgentFrontMatter(undefined)).toEqual({ personality: {}, body: "", hasFrontMatter: false, issues: [] });
  });

  it("keeps an unclosed block as the body and says why", () => {
    const parsed = parseAgentFrontMatter("---\ntitle: Lost\nNo close here.");
    expect(parsed.hasFrontMatter).toBe(false);
    expect(parsed.personality).toEqual({});
    expect(parsed.body).toBe("---\ntitle: Lost\nNo close here.");
    expect(parsed.issues).toEqual(["front matter is not closed with ---"]);
  });

  it("reports malformed entries and keeps what it can read", () => {
    const parsed = parseAgentFrontMatter([
      "---",
      "title: Ok",
      "this line has no colon",
      "skills: {broken",
      "psychometric:",
      "  enneagramType: 12",
      "  vector:",
      "    hexaco.openness: high",
      "    hexaco.grit: 70",
      "      deeper: 1",
      "bio:",
      "  - not",
      "  - text",
      "---",
      "Body",
    ].join("\n"));
    expect(parsed.hasFrontMatter).toBe(true);
    expect(parsed.personality).toEqual({ title: "Ok", psychometric: { vector: { "hexaco.grit": 70 } } });
    expect(parsed.issues).toEqual(expect.arrayContaining([
      'line 3: expected "key: value"',
      "skills: unreadable {…} value",
      "psychometric.enneagramType: not 1-9",
      "psychometric.vector.hexaco.openness: not a number",
      "line 10: unexpected indentation",
      "bio: not text",
    ]));
    expect(parsed.body).toBe("Body");
  });

  it("drops a psychometric that is not a mapping", () => {
    const parsed = parseAgentFrontMatter("---\npsychometric: [1, 2]\n---\n");
    expect(parsed.personality).toEqual({});
    expect(parsed.issues).toEqual(["psychometric: not a mapping"]);
  });
});

describe("personalitySpec", () => {
  it("lowers identity, personality, instructions then context, in that order", () => {
    const { personality, body } = parseAgentFrontMatter(FILE);
    const lowered = lowerAgentSpec(personalitySpec({ name: "research", personality, instructions: body, context: ["Org brief.", undefined, "  "] }));
    const compiled = compilePsychometricProfile(personality.psychometric!);
    expect(lowered.systemPrompt).toBe([
      "You are Rhea, Head of Research. Finds what matters: before anyone asks.\n\nSkills: market research, competitor analysis",
      [PERSONA_BLOCK_HEADER, ...compiled.directives.map((line) => `- ${line}`)].join("\n"),
      "You research the market and report weekly.",
      "Org brief.",
    ].join("\n\n"));
    expect(lowered.execParams).toEqual(compiled.params);
  });

  it("is just the name when there is no personality", () => {
    expect(lowerAgentSpec(personalitySpec({ name: "research" })).systemPrompt).toBe("You are research.");
  });

  it("merges a resolved personality under the declared one", () => {
    expect(mergePersonality({ title: "Registered", bio: "From the platform", skills: ["x"] }, { title: "Declared", bio: "" })).toEqual({ title: "Declared", bio: "From the platform", skills: ["x"] });
  });
});

describe("manifestAgentSpec — one spec, one prompt, whichever front door describes the agent", () => {
  const psychometric = { enneagramType: 5, vector: { "hexaco.openness": 80, "hexaco.conscientiousness": 72 } };
  const manifestFile = [
    "---",
    "name: Rhea",
    "title: Head of Research",
    "bio: Finds what matters.",
    "psychometric:",
    "  enneagramType: 5",
    "  vector:",
    "    hexaco.openness: 80",
    "    hexaco.conscientiousness: 72",
    "---",
    "You research the market.",
  ].join("\n");

  it("renders the same prompt from front matter (manifest), declared fields (canvas card) and a registered agent's fields", () => {
    const manifest = lowerAgentSpec(manifestAgentSpec({ name: "research", instructions: manifestFile, context: ["Org brief."] }));
    const card = lowerAgentSpec(manifestAgentSpec({
      name: "Rhea",
      personality: { title: "Head of Research", bio: "Finds what matters.", psychometric },
      instructions: "You research the market.",
      context: ["Org brief."],
    }));
    const registered = lowerAgentSpec(manifestAgentSpec({
      name: "research",
      resolved: { name: "Rhea", title: "Head of Research", bio: "Finds what matters.", psychometric },
      instructions: "You research the market.",
      context: ["Org brief."],
    }));
    expect(card).toEqual(manifest);
    expect(registered).toEqual(manifest);
    expect(manifest.systemPrompt.startsWith("You are Rhea, Head of Research. Finds what matters.")).toBe(true);
    expect(manifest.systemPrompt).toContain(PERSONA_BLOCK_HEADER);
    expect(manifest.execParams).toEqual(compilePsychometricProfile(psychometric).params);
  });

  it("lets a declared personality override the file's, and a resolved one replace both", () => {
    const declared = manifestAgentSpec({ name: "research", instructions: manifestFile, personality: { title: "Analyst" } });
    expect(declared.identity).toMatchObject({ name: "Rhea", title: "Analyst", bio: "Finds what matters." });
    const resolved = manifestAgentSpec({ name: "research", instructions: manifestFile, personality: { title: "Analyst" }, resolved: { name: "Ada" } });
    expect(resolved.identity).toEqual({ name: "Ada" });
    expect(resolved.briefs).toEqual(["You research the market."]);
  });

  it("keeps a malformed file's text as the instructions and never throws", () => {
    const spec = manifestAgentSpec({ name: "research", instructions: "---\ntitle: Lost\nNo close here." });
    expect(spec.identity).toEqual({ name: "research" });
    expect(spec.briefs).toEqual(["---\ntitle: Lost\nNo close here."]);
    expect(lowerAgentSpec(manifestAgentSpec({ name: "solo", instructions: null })).systemPrompt).toBe("You are solo.");
  });
});
