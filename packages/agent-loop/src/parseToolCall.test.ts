/** `parseToolArgs` — the ONE reading of a tool call's argument string (the kernel's, and the sites migrated onto it). */
import { describe, expect, it } from "vitest";
import { parseToolArgs } from "./parseToolCall.js";

describe("parseToolArgs", () => {
  it("regression: BOM- or no-break-space-wrapped JSON is accepted (the kernel's trim; the migrated sites take its leniency)", () => {
    expect(parseToolArgs('﻿{"a":1}')).toEqual({ args: { a: 1 }, malformed: false });
    expect(parseToolArgs(' {"a":1} ')).toEqual({ args: { a: 1 }, malformed: false });
    expect(parseToolArgs(' \t\n\r{"a":1}\r\n ')).toEqual({ args: { a: 1 }, malformed: false });
  });

  it("reads an empty or whitespace-only string as no arguments, and a non-object or bad JSON as malformed", () => {
    expect(parseToolArgs("")).toEqual({ args: {}, malformed: false });
    expect(parseToolArgs(" \n ")).toEqual({ args: {}, malformed: false });
    expect(parseToolArgs(null)).toEqual({ args: {}, malformed: false });
    expect(parseToolArgs("[1]")).toEqual({ args: {}, malformed: true });
    expect(parseToolArgs("{oops")).toEqual({ args: {}, malformed: true });
  });
});
