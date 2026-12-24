import { describe, expect, it } from "vitest";
import { findDuplicateGroups } from "./group.js";
import { handFile, handUnit } from "./handUnits.fixture.js";
import { platformOf } from "./platforms.js";
import { directorySegments, KMP_SOURCE_SET, osSourceSetOf, sourceSetReader } from "./sourceSets.js";
import type { CodeUnit } from "./types.js";

const matches = (...units: CodeUnit[]) =>
  findDuplicateGroups(units.map((u) => handFile(u.path, [u]))).map((g) => [g.match, g.platform]);

describe("osSourceSetOf", () => {
  it("reads the OS of a KMP source-set segment: an OS word, optional arch words, then Main or Test", () => {
    expect(osSourceSetOf("androidMain")).toBe("linux");
    expect(osSourceSetOf("androidTest")).toBe("linux");
    expect(osSourceSetOf("iosMain")).toBe("mac");
    expect(osSourceSetOf("iosArm64Main")).toBe("mac");
    expect(osSourceSetOf("iosSimulatorArm64Main")).toBe("mac");
    expect(osSourceSetOf("macosX64Test")).toBe("mac");
    expect(osSourceSetOf("linuxMain")).toBe("linux");
    expect(osSourceSetOf("windowsTest")).toBe("win");
  });

  it("reads the declared KMP aliases (mingw, tvos, watchos)", () => {
    expect(osSourceSetOf("mingwMain")).toBe("win");
    expect(osSourceSetOf("mingwX64Main")).toBe("win");
    expect(osSourceSetOf("tvosArm64Main")).toBe("mac");
    expect(osSourceSetOf("watchosTest")).toBe("mac");
  });

  it("names no OS for any other segment: no OS word, a non-arch word, wrong case, or no Main / Test suffix", () => {
    for (const segment of [
      "commonMain", "jvmMain", "jsTest", "main", "android", "ios", "androidx", "ANDROIDMAIN", "AndroidMain", "androidmain",
      "ApplePush", "AndroidPush", "ApplePay", "WindowsStore", "macAddress", "unixSocket", "windowsHelpers", "androidUnitTests",
      "iosFooMain", "Main",
    ]) expect(osSourceSetOf(segment), segment).toBeUndefined();
  });

  it("regression: reads the Native arch word and the UnitTest / InstrumentedTest kinds", () => {
    expect(osSourceSetOf("androidNativeArm64Main")).toBe("linux");
    expect(osSourceSetOf("androidUnitTest")).toBe("linux");
    expect(osSourceSetOf("androidInstrumentedTest")).toBe("linux");
    expect(osSourceSetOf("iosX64UnitTest")).toBe("mac");
    expect(osSourceSetOf("androidNativeMain")).toBe("linux");
  });

  it("is built from the shape and the alternatives it is given (the os axis's own data)", () => {
    const read = sourceSetReader(KMP_SOURCE_SET, { hurd: ["hurd"] });
    expect(read("hurdMain")?.os).toBe("hurd");
    expect(read("mingwMain")?.os).toBe("win");
    expect(read("androidMain")?.os).toBeUndefined();
  });

  it("directorySegments drops the file name and reads \\ as /", () => {
    expect(directorySegments("a\\b/c.kt")).toEqual(["a", "b"]);
    expect(directorySegments("c.kt")).toEqual([]);
  });
});

describe("the os axis splits a directory only at a source-set shape (when unsure, a duplicate fails)", () => {
  it("regression: C# Notifications/ApplePush + Notifications/AndroidPush near pair stays a failing near group", () => {
    expect(matches(handUnit("Notifications/ApplePush/Sender.cs", "Send"), handUnit("Notifications/AndroidPush/Sender.cs", "Send")))
      .toEqual([["near", undefined]]);
  });

  it("regression: C Payments/ApplePay + Payments/WindowsStore near pair stays near", () => {
    expect(matches(handUnit("Payments/ApplePay/pay.c", "pay"), handUnit("Payments/WindowsStore/pay.c", "pay")))
      .toEqual([["near", undefined]]);
  });

  it("regression: C net/macAddress + net/unixSocket near pair stays near", () => {
    expect(matches(handUnit("net/macAddress/x.c", "x"), handUnit("net/unixSocket/x.c", "x"))).toEqual([["near", undefined]]);
  });

  it("regression: the KMP Kotlin androidMain + iosMain pair is still a platform alternative (os: linux, mac)", () => {
    expect(matches(handUnit("shared/src/androidMain/kotlin/Fmt.kt", "fmt"), handUnit("shared/src/iosMain/kotlin/Fmt.kt", "fmt")))
      .toEqual([["platform-alternative", { axis: "os", alternatives: ["linux", "mac"] }]]);
  });

  it("regression: an iosArm64Main + linuxX64Main pair is a platform alternative (arch, tried first: arm, x86)", () => {
    expect(matches(handUnit("shared/src/iosArm64Main/kotlin/Fmt.kt", "fmt"), handUnit("shared/src/linuxX64Main/kotlin/Fmt.kt", "fmt")))
      .toEqual([["platform-alternative", { axis: "arch", alternatives: ["arm", "x86"] }]]);
  });

  it("regression: an iosArm64Main + linuxMain pair splits on the os axis", () => {
    expect(matches(handUnit("shared/src/iosArm64Main/kotlin/Fmt.kt", "fmt"), handUnit("shared/src/linuxMain/kotlin/Fmt.kt", "fmt")))
      .toEqual([["platform-alternative", { axis: "os", alternatives: ["linux", "mac"] }]]);
  });

  it("regression: a camelCase directory that is no source set names no OS (windowsHelpers, ApplePush)", () => {
    expect(platformOf({ path: "src/windowsHelpers/x.c", name: "x" }, "os")).toBeUndefined();
    expect(platformOf({ path: "src/ApplePush/x.c", name: "x" }, "os")).toBeUndefined();
    expect(platformOf({ path: "src/mingwMain/x.c", name: "x" }, "os")).toBe("win");
  });
});
