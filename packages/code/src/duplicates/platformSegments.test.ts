import { describe, expect, it } from "vitest";
import { findDuplicateGroups } from "./group.js";
import { handFile, handUnit } from "./handUnits.fixture.js";
import { isPlatformBound } from "./languages.js";
import { PLATFORM_AXES, PLATFORM_QUALIFIERS, platformOf, segmentTokens } from "./platforms.js";
import { archSourceSetOf, kmpSourceSetOf, osSourceSetOf } from "./sourceSets.js";
import type { CodeUnit } from "./types.js";

const matches = (...units: CodeUnit[]) =>
  findDuplicateGroups(units.map((u) => handFile(u.path, [u]))).map((g) => [g.match, g.platform]);

describe("segmentTokens", () => {
  it("splits a directory segment only when EVERY part is a platform word or a qualifier", () => {
    expect(segmentTokens("linux_x64")).toEqual(["linux_x64", "linux", "x64"]);
    expect(segmentTokens("os_linux")).toEqual(["os_linux", "os", "linux"]);
    expect(segmentTokens("Win32-Impl")).toEqual(["win32-impl", "win32", "impl"]);
    expect(segmentTokens("apple_push")).toEqual(["apple_push"]);
    expect(segmentTokens("mac_address")).toEqual(["mac_address"]);
    expect(segmentTokens("windows-store")).toEqual(["windows-store"]);
    expect(segmentTokens("x86_64")).toEqual(["x86_64"]);
    expect(segmentTokens("linux")).toEqual(["linux"]);
    expect(segmentTokens("")).toEqual([]);
  });

  it("declares the qualifiers as data", () => {
    expect(PLATFORM_QUALIFIERS).toEqual(["os", "platform", "arch", "target", "impl"]);
  });
});

describe("a directory segment names a platform only whole, as a source set, or as platform words and qualifiers", () => {
  it("regression: C# Notifications/apple_push + Notifications/android_push near pair stays a failing near group", () => {
    expect(matches(handUnit("Notifications/apple_push/Sender.cs", "Send"), handUnit("Notifications/android_push/Sender.cs", "Send")))
      .toEqual([["near", undefined]]);
  });

  it("regression: C payments/apple-pay + payments/windows-store near pair stays a failing near group", () => {
    expect(matches(handUnit("payments/apple-pay/pay.c", "pay"), handUnit("payments/windows-store/pay.c", "pay")))
      .toEqual([["near", undefined]]);
  });

  it("regression: C net/mac_address + net/unix_socket near pair stays a failing near group", () => {
    expect(matches(handUnit("net/mac_address/x.c", "x"), handUnit("net/unix_socket/x.c", "x"))).toEqual([["near", undefined]]);
  });

  it("regression: linux_x64/ + windows_x64/ is still a platform alternative (os: linux, win)", () => {
    expect(matches(handUnit("build/linux_x64/io.c", "io"), handUnit("build/windows_x64/io.c", "io")))
      .toEqual([["platform-alternative", { axis: "os", alternatives: ["linux", "win"] }]]);
  });

  it("regression: os_linux/ + os_windows/ is still a platform alternative (os: linux, win)", () => {
    expect(matches(handUnit("src/os_linux/io.c", "io"), handUnit("src/os_windows/io.c", "io")))
      .toEqual([["platform-alternative", { axis: "os", alternatives: ["linux", "win"] }]]);
  });

  it("regression: linux_x64 names linux on os and x86 on arch; win32-impl names win", () => {
    expect(platformOf({ path: "build/linux_x64/io.c", name: "io" }, "os")).toBe("linux");
    expect(platformOf({ path: "build/linux_x64/io.c", name: "io" }, "arch")).toBe("x86");
    expect(platformOf({ path: "src/win32-impl/io.c", name: "io" }, "os")).toBe("win");
    expect(platformOf({ path: "src/apple_push/io.c", name: "io" }, "os")).toBeUndefined();
  });

  it("regression: the file stem keeps its own split (stat_linux.go → linux; apple_push.c → mac)", () => {
    expect(platformOf({ path: "sys/stat_linux.go", name: "stat" }, "os")).toBe("linux");
    expect(platformOf({ path: "sys/apple_push.c", name: "push" }, "os")).toBe("mac");
  });
});

describe("a KMP source-set segment names its arch words on the arch axis", () => {
  it("reads arch words as data (Arm64 / Arm32 → arm, X64 / X86 → x86; Simulator, Device, Hfp, Native → none)", () => {
    expect(kmpSourceSetOf("iosSimulatorArm64Main")).toEqual({ os: "mac", arches: ["arm"] });
    expect(kmpSourceSetOf("androidNativeArm64Main")).toEqual({ os: "linux", arches: ["arm"] });
    expect(archSourceSetOf("linuxArm32HfpMain")).toEqual(["arm"]);
    expect(archSourceSetOf("mingwX86Main")).toEqual(["x86"]);
    expect(archSourceSetOf("iosMain")).toEqual([]);
    expect(archSourceSetOf("windowsHelpers")).toEqual([]);
  });

  it("regression: iosArm64Main → arm and iosX64Main → x86 on the arch axis", () => {
    expect(platformOf({ path: "shared/src/iosArm64Main/kotlin/Fmt.kt", name: "fmt" }, "arch")).toBe("arm");
    expect(platformOf({ path: "shared/src/iosX64Main/kotlin/Fmt.kt", name: "fmt" }, "arch")).toBe("x86");
  });

  it("regression: an iosArm64Main + iosX64Main pair (os=mac twice) splits on the arch axis", () => {
    expect(matches(handUnit("shared/src/iosArm64Main/kotlin/Fmt.kt", "fmt"), handUnit("shared/src/iosX64Main/kotlin/Fmt.kt", "fmt")))
      .toEqual([["platform-alternative", { axis: "arch", alternatives: ["arm", "x86"] }]]);
  });
});

describe("ONE source-set matcher for the os axis and isPlatformBound", () => {
  it("regression: the os axis reads segments through osSourceSetOf, the function isPlatformBound asks", () => {
    const os = PLATFORM_AXES.find((a) => a.axis === "os")!;
    for (const segment of ["androidMain", "androidUnitTest", "iosArm64Main", "mingwMain", "windowsHelpers", "android", "commonMain"]) {
      const expected = osSourceSetOf(segment);
      expect(os.sourceSet(segment), segment).toEqual(expected === undefined ? [] : [expected]);
      expect(isPlatformBound("kotlin", `shared/src/${segment}/Fmt.kt`), segment).toBe(expected !== undefined);
    }
  });
});
