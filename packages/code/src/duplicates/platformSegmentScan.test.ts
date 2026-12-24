import { describe, expect, it } from "vitest";
import { findDuplicateGroups } from "./group.js";
import { handFile, handUnit } from "./handUnits.fixture.js";
import { MAX_COMPOUND_PARTS, segmentTokens } from "./platforms.js";
import type { CodeUnit } from "./types.js";

const matches = (...units: CodeUnit[]) =>
  findDuplicateGroups(units.map((u) => handFile(u.path, [u]))).map((g) => [g.match, g.platform]);
const ARM_X86 = { axis: "arch", alternatives: ["arm", "x86"] };

describe("segmentParts looks ahead only as far as the longest compound word (review 8, LOW-1)", () => {
  it("regression: the look-ahead is the longest declared compound's part count (x86_64: 2)", () => {
    expect(MAX_COMPOUND_PARTS).toBe(2);
  });

  it("regression: a 4000-part segment tokenizes in linear time (the cubic scan took seconds)", () => {
    const long = "x86_".repeat(4000);
    const started = performance.now();
    const tokens = segmentTokens(long);
    expect(performance.now() - started).toBeLessThan(1000);
    // 4000 `x86` parts, none rejoining into a compound: the segment, then its parts (every one an x86 word).
    expect(tokens[0]).toBe(long);
    expect(new Set(tokens.slice(1))).toEqual(new Set(["x86"]));
  });

  it("regression: a compound deep inside a segment still rejoins, longest match: x86_x86_x86_64 ends in x86_64", () => {
    const tokens = segmentTokens("x86_".repeat(3) + "64");
    expect(tokens.at(-1)).toBe("x86_64");
    expect(tokens.slice(1)).toEqual(["x86", "x86", "x86_64"]);
  });

  it("regression: the bounded scan gives the same tokens for the compound cases", () => {
    expect(segmentTokens("linux_x86_64")).toEqual(["linux_x86_64", "linux", "x86_64"]);
    expect(segmentTokens("Windows-x86-64")).toEqual(["windows-x86-64", "windows", "x86-64"]);
    expect(segmentTokens("x86_64-unknown-linux-gnu")).toEqual(["x86_64-unknown-linux-gnu", "x86_64", "unknown", "linux", "gnu"]);
    expect(segmentTokens("x86_64_helpers")).toEqual(["x86_64_helpers"]);
    expect(segmentTokens("os_impl")).toEqual(["os_impl"]);
  });
});

describe("i686 / i386 name x86 on the arch axis (review 8, LOW-3)", () => {
  it("regression: an i686/ + aarch64/ directory pair is an arch platform alternative", () => {
    expect(matches(handUnit("lib/i686/io.c", "io"), handUnit("lib/aarch64/io.c", "io"))).toEqual([["platform-alternative", ARM_X86]]);
  });

  it("regression: an io_i386.c + io_arm.c stem pair is an arch platform alternative", () => {
    expect(matches(handUnit("lib/io_i386.c", "io"), handUnit("lib/io_arm.c", "io"))).toEqual([["platform-alternative", ARM_X86]]);
  });
});
