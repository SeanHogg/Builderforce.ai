import { describe, expect, it } from "vitest";
import { bfiFileName, resolveBfiBinary, type BfiBinaryLookup } from "./bfiBinary";

function lookup(files: string[], overrides: Partial<BfiBinaryLookup> = {}): BfiBinaryLookup & { asked: string[] } {
  const asked: string[] = [];
  const present = new Set(files);
  return {
    appRoot: "/opt/synapse/resources/app",
    homedir: "/home/me",
    env: { PATH: "/usr/local/bin:/usr/bin" },
    platform: "linux",
    isFile: async (candidate) => {
      asked.push(candidate);
      return present.has(candidate);
    },
    asked,
    ...overrides,
  };
}

const BUNDLED = "/opt/synapse/resources/app/bfi/bfi";
const ON_PATH = "/usr/bin/bfi";
const CARGO = "/home/me/.cargo/bin/bfi";

describe("resolveBfiBinary", () => {
  it("prefers the copy shipped beside the app over PATH and cargo", async () => {
    expect(await resolveBfiBinary(lookup([BUNDLED, ON_PATH, CARGO]))).toBe(BUNDLED);
  });

  it("falls back to PATH when the app ships none", async () => {
    expect(await resolveBfiBinary(lookup([ON_PATH, CARGO]))).toBe(ON_PATH);
  });

  it("falls back to ~/.cargo/bin last", async () => {
    const l = lookup([CARGO]);
    expect(await resolveBfiBinary(l)).toBe(CARGO);
    expect(l.asked[0]).toBe(BUNDLED);
    expect(l.asked.at(-1)).toBe(CARGO);
  });

  it("is undefined when the machine has no bfi", async () => {
    expect(await resolveBfiBinary(lookup([]))).toBeUndefined();
  });

  it("uses bfi.exe and Windows paths on Windows", async () => {
    const l = lookup(["C:\\Users\\me\\.cargo\\bin\\bfi.exe"], {
      appRoot: "C:\\Program Files\\Synapse\\resources\\app",
      homedir: "C:\\Users\\me",
      env: { Path: "C:\\Windows", PATHEXT: ".EXE" },
      platform: "win32",
    });
    expect(await resolveBfiBinary(l)).toBe("C:\\Users\\me\\.cargo\\bin\\bfi.exe");
    expect(l.asked[0]).toBe("C:\\Program Files\\Synapse\\resources\\app\\bfi\\bfi.exe");
    expect(l.asked).toContain("C:\\Windows\\bfi.EXE");
    expect(bfiFileName("win32")).toBe("bfi.exe");
    expect(bfiFileName("darwin")).toBe("bfi");
  });
});
