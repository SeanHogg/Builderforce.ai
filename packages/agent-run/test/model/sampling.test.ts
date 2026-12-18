/**
 * policy/model/sampling — the ONE sampling table (pipeline-bench D4): every model role has one row, an operator's override
 * outranks it, and the model policy stamps it on every turn it decides.
 */

import { describe, expect, it } from "vitest";
import { MODEL_ROLES } from "@builderforce/agent-tools";
import { DEFAULT_SAMPLING_ROLE, ROLE_SAMPLING, isFiniteSamplingValue, openAiSamplingFields, samplingFields, samplingFor, samplingOfFields, samplingOfOpenAiFields, samplingPolicy } from "../../src/policy/model/sampling.js";
import { CODE_CHANGE_TOOLS, reaskAsCoder } from "../../src/policy/model/reask.js";
import { initialRunPolicy } from "@builderforce/run-policy";
import type { ModelCompletion, RunState } from "../../src/contract.js";

describe("ROLE_SAMPLING", () => {
  it("has a row for every model role", () => {
    for (const role of MODEL_ROLES) expect(ROLE_SAMPLING[role]).toBeDefined();
  });

  it("samples analysis and verdicts deterministically, code close to it and conversation the loosest", () => {
    expect(samplingFor("plan")).toEqual({ temperature: 0 });
    expect(samplingFor("review")).toEqual({ temperature: 0 });
    expect(samplingFor("verify")).toEqual({ temperature: 0 });
    expect(samplingFor("code")).toEqual({ temperature: 0.2 });
    expect(samplingFor("explore")).toEqual({ temperature: 0.2 });
    expect(samplingFor("utility")).toEqual({ temperature: 0.2 });
    expect(samplingFor("chat")).toEqual({ temperature: 0.3 });
  });
});

describe("samplingFor", () => {
  it("samples a request that names no role, or no model role, as a conversation", () => {
    expect(DEFAULT_SAMPLING_ROLE).toBe("chat");
    expect(samplingFor(undefined)).toEqual(samplingFor("chat"));
    expect(samplingFor("not-a-role")).toEqual(samplingFor("chat"));
  });

  it("lets an operator's override win on every role", () => {
    expect(samplingFor("plan", { temperature: 0.7 })).toEqual({ temperature: 0.7 });
    expect(samplingFor("plan", { temperature: 0.7, topP: 0.9 })).toEqual({ temperature: 0.7, topP: 0.9 });
    expect(samplingFor("code", { temperature: undefined })).toEqual({ temperature: 0.2 });
  });

  it("regression: an override with topP and no temperature sends NO temperature (S4)", () => {
    expect(samplingFor("plan", { topP: 0.9 })).toEqual({ topP: 0.9 });
    expect(samplingFor("chat", { topP: 0.9 })).toEqual({ topP: 0.9 });
  });

  it("regression: an operator topP with no operator temperature drops the persona temperature too (N-a)", () => {
    expect(samplingFor("chat", { topP: 0.9, personaTemperature: 0.8 })).toEqual({ topP: 0.9 });
    // An operator temperature beside the topP is sent as asked.
    expect(samplingFor("chat", { temperature: 0.1, topP: 0.9, personaTemperature: 0.8 })).toEqual({ temperature: 0.1, topP: 0.9 });
  });

  it("regression: a persona temperature samples the chat role only; every other role keeps the table (S3)", () => {
    expect(samplingFor("chat", { personaTemperature: 0.8 })).toEqual({ temperature: 0.8 });
    expect(samplingFor(undefined, { personaTemperature: 0.8 })).toEqual({ temperature: 0.8 });
    for (const role of ["plan", "review", "verify", "code", "explore", "utility"]) {
      expect(samplingFor(role, { personaTemperature: 0.8 })).toEqual(samplingFor(role));
    }
    // An operator's temperature outranks the persona's, on chat too.
    expect(samplingFor("chat", { temperature: 0.1, personaTemperature: 0.8 })).toEqual({ temperature: 0.1 });
  });
});

describe("the wire spellings of a decided sampling", () => {
  it("samplingFields (camelCase) and openAiSamplingFields (OpenAI body) carry exactly the decided fields", () => {
    expect(samplingFields(undefined)).toEqual({});
    expect(samplingFields({ temperature: 0, topP: 0.5 })).toEqual({ temperature: 0, topP: 0.5 });
    expect(openAiSamplingFields(undefined)).toEqual({});
    expect(openAiSamplingFields({ temperature: 0.2 })).toEqual({ temperature: 0.2 });
    expect(openAiSamplingFields({ topP: 0.9 })).toEqual({ top_p: 0.9 });
  });

  it("samplingOfOpenAiFields reads an OpenAI body back as the request's sampling, the inverse of openAiSamplingFields", () => {
    expect(samplingOfOpenAiFields({})).toEqual({});
    expect(samplingOfOpenAiFields({ temperature: "hot", top_p: null })).toEqual({});
    expect(samplingOfOpenAiFields({ temperature: 0.2 })).toEqual({ sampling: { temperature: 0.2 } });
    expect(samplingOfOpenAiFields({ top_p: 0.8 })).toEqual({ sampling: { topP: 0.8 } });
    for (const sampling of [{ temperature: 0 }, { topP: 0.5 }, { temperature: 0.3, topP: 0.9 }]) {
      expect(samplingOfOpenAiFields(openAiSamplingFields(sampling))).toEqual({ sampling });
    }
  });

  it("samplingOfFields reads camelCase fields back as the request's sampling, the inverse of samplingFields", () => {
    expect(samplingOfFields({})).toEqual({});
    expect(samplingOfFields({ temperature: "hot", topP: null })).toEqual({});
    expect(samplingOfFields({ topP: 0.8 })).toEqual({ sampling: { topP: 0.8 } });
    // regression: NaN and ±Infinity never become a sampling (the ONE filter samplingPolicy uses).
    expect(samplingOfFields({ temperature: Number.NaN, topP: Number.POSITIVE_INFINITY })).toEqual({});
    expect(samplingOfFields({ temperature: Number.NEGATIVE_INFINITY, topP: 0.5 })).toEqual({ sampling: { topP: 0.5 } });
    expect(samplingOfOpenAiFields({ temperature: Number.NaN })).toEqual({});
    expect(isFiniteSamplingValue(0)).toBe(true);
    expect(isFiniteSamplingValue(Number.NaN)).toBe(false);
    expect(isFiniteSamplingValue("0.2")).toBe(false);
    for (const sampling of [{ temperature: 0 }, { topP: 0.5 }, { temperature: 0.3, topP: 0.9 }]) {
      expect(samplingOfFields(samplingFields(sampling))).toEqual({ sampling });
    }
  });
});

describe("samplingPolicy", () => {
  it("carries only finite numbers, and no field at all when there is none", () => {
    expect(samplingPolicy(undefined)).toEqual({});
    expect(samplingPolicy({})).toEqual({});
    expect(samplingPolicy({ temperature: null, topP: Number.NaN })).toEqual({});
    expect(samplingPolicy({ temperature: 0.5 })).toEqual({ sampling: { temperature: 0.5 } });
    expect(samplingPolicy({ temperature: 0.5, topP: 0.8 })).toEqual({ sampling: { temperature: 0.5, topP: 0.8 } });
    expect(samplingPolicy({ personaTemperature: 0.8 })).toEqual({ sampling: { personaTemperature: 0.8 } });
  });
});

describe("the coder re-ask carries the coder's sampling", () => {
  const state = (): RunState => ({ model: initialRunPolicy() }) as unknown as RunState;
  const edit: ModelCompletion = { content: "", toolCalls: [{ id: "c1", name: "edit_file", arguments: '{"path":"a.ts"}' }] };

  it("regression: a plan turn re-asked as the coder samples as code, or as the operator set", () => {
    const plan = { role: "plan", hasTools: true };
    expect(reaskAsCoder(state(), { codeChangeTools: CODE_CHANGE_TOOLS }, edit, plan)?.ask.sampling).toEqual({ temperature: 0.2 });
    expect(reaskAsCoder(state(), { codeChangeTools: CODE_CHANGE_TOOLS, sampling: { temperature: 0.6 } }, edit, plan)?.ask.sampling)
      .toEqual({ temperature: 0.6 });
  });
});

describe("CODE_CHANGE_TOOLS", () => {
  it("names the workspace writes and the canvas build-file writes, once each", () => {
    expect(CODE_CHANGE_TOOLS).toEqual(expect.arrayContaining(["write_file", "edit_file", "canvas_write_build_file", "canvas_edit_build_file", "canvas_restore_build_file"]));
    expect(new Set(CODE_CHANGE_TOOLS).size).toBe(CODE_CHANGE_TOOLS.length);
  });
});
