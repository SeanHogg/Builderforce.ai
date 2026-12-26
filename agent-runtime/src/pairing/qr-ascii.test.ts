import { describe, expect, it } from "vitest";
import { renderQrAscii } from "./qr-ascii.js";

describe("renderQrAscii", () => {
  it("renders a multi-line QR block that depends on the data", async () => {
    const first = await renderQrAscii("setup-code-one");
    const second = await renderQrAscii("a different setup code");

    expect(first.split("\n").length).toBeGreaterThan(5);
    expect(second).not.toBe(first);
  });
});
