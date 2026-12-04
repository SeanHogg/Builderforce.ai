import { describe, expect, it } from "vitest";
import { ACP_AUTH_REQUIRED_CODE, isAuthFailure } from "./acpErrors";

describe("isAuthFailure", () => {
  it("is true for the auth-required RPC code, whatever the message", () => {
    expect(isAuthFailure({ code: ACP_AUTH_REQUIRED_CODE, message: "nope" })).toBe(true);
  });

  it("is true for an RPC error whose message says authentication or sign-in as whole words", () => {
    expect(isAuthFailure({ code: -32603, message: "Authentication required" })).toBe(true);
    expect(isAuthFailure({ code: -32603, message: "Please log in first" })).toBe(true);
    expect(isAuthFailure({ code: -32603, message: "Invalid API key" })).toBe(true);
  });

  it("is false for 'author' or 'OAuth' inside an RPC message", () => {
    expect(isAuthFailure({ code: -32603, message: "the author field is missing" })).toBe(false);
    expect(isAuthFailure({ code: -32603, message: "OAuth callback failed to bind" })).toBe(false);
  });

  it("is false for a process-exit reason, which has no RPC code, even if its stderr says auth", () => {
    expect(isAuthFailure(new Error("The Codex agent exited (1). authentication failed"))).toBe(false);
    expect(isAuthFailure("auth")).toBe(false);
    expect(isAuthFailure(null)).toBe(false);
  });
});
