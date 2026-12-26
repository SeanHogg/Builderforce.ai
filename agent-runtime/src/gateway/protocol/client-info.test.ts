import { describe, expect, it } from "vitest";
import { normalizeGatewayClientId, normalizeGatewayClientMode } from "./client-info.js";

describe("gateway client info normalization", () => {
  it("matches known ids and modes ignoring case and padding", () => {
    expect(normalizeGatewayClientId(" CLI ")).toBe("cli");
    expect(normalizeGatewayClientMode(" Backend ")).toBe("backend");
  });

  it("checks each value against its own set", () => {
    expect(normalizeGatewayClientId("backend")).toBeUndefined();
    expect(normalizeGatewayClientMode("gateway-client")).toBeUndefined();
    expect(normalizeGatewayClientId(null)).toBeUndefined();
    expect(normalizeGatewayClientMode("  ")).toBeUndefined();
  });
});
