import type os from "node:os";
import { describe, expect, it, vi } from "vitest";
import type { BuilderForceAgentsConfig } from "../config/types.js";
import { resolvePairingSetupFromConfig } from "./setup-code.js";

const auth = { mode: "token" as const, token: "tok" };

type Interfaces = ReturnType<typeof os.networkInterfaces>;

function interfacesWith(address: string, family: string | number = "IPv4"): () => Interfaces {
  return () => ({ eth0: [{ address, family, internal: false }] }) as unknown as Interfaces;
}

async function resolveUrl(
  gateway: BuilderForceAgentsConfig["gateway"],
  options: Parameters<typeof resolvePairingSetupFromConfig>[1],
) {
  return await resolvePairingSetupFromConfig(
    { gateway: { auth, ...gateway } },
    { env: {}, ...options },
  );
}

describe("pairing setup URL resolution", () => {
  it("regression: qr and /pair both accept a bare host:port, as public or remote URL", async () => {
    for (const value of ["myhost:18789", "myhost:18789/path", " myhost:18789 "]) {
      const asPublic = await resolveUrl({}, { publicUrl: value });
      expect(asPublic).toMatchObject({ ok: true, payload: { url: "ws://myhost:18789" } });
    }
    const asRemote = await resolveUrl(
      { tls: { enabled: true }, remote: { url: "myhost:18789" } },
      { preferRemoteUrl: true },
    );
    expect(asRemote).toMatchObject({ ok: true, payload: { url: "wss://myhost:18789" } });
  });

  it("rejects a public URL with an unsupported scheme", async () => {
    const resolved = await resolveUrl({}, { publicUrl: "ftp://gateway.local:19001" });
    expect(resolved).toEqual({ ok: false, error: "Configured publicUrl is invalid." });
  });

  it.each([
    ["", "user:pw@host:1"],
    ["regression: ", "user@host:1"],
    ["", "unix:/run/x.sock"],
    ["", "mailto:a@b"],
    ["regression: ", "ftp://x:99999"],
    ["regression: ", "http://host:99999"],
    ["regression: ", "wss://my host:1"],
    ["", "host:99999"],
  ])("%srejects %s", async (_label, publicUrl) => {
    const resolved = await resolveUrl({}, { publicUrl });
    expect(resolved).toEqual({ ok: false, error: "Configured publicUrl is invalid." });
  });

  it.each([
    ["", "host", false, "ws://host"],
    ["", "[::1]:18789", false, "ws://[::1]:18789"],
    ["regression: ", "host:18789", false, "ws://host:18789"],
    ["regression: ", "host:80", false, "ws://host:80"],
    ["regression: ", "host:443", true, "wss://host:443"],
    ["regression: ", "host/a?next=https://b", false, "ws://host"],
    ["regression: ", "192.168.1.5:1/a?n=http://b", false, "ws://192.168.1.5:1"],
  ])("%saccepts bare %s (tls %s)", async (_label, publicUrl, tls, url) => {
    const resolved = await resolveUrl({ tls: { enabled: tls } }, { publicUrl });
    expect(resolved).toMatchObject({ ok: true, payload: { url } });
  });

  it("never emits credentials from a full URL", async () => {
    const resolved = await resolveUrl({}, { publicUrl: "wss://user:pw@host" });
    expect(resolved).toMatchObject({ ok: true, payload: { url: "wss://host" } });
    expect(JSON.stringify(resolved)).not.toContain("pw");
  });

  it("maps http(s) schemes to ws(s) and drops the path", async () => {
    const resolved = await resolveUrl({}, { publicUrl: "https://gw.example.com:8443/x" });
    expect(resolved).toMatchObject({ ok: true, payload: { url: "wss://gw.example.com:8443" } });
  });

  it("falls through an unusable remote URL to the bind address", async () => {
    const resolved = await resolveUrl(
      { remote: { url: "ftp://nope" }, bind: "lan" },
      { networkInterfaces: interfacesWith("192.168.1.20") },
    );
    expect(resolved).toMatchObject({ ok: true, urlSource: "gateway.bind=lan" });
  });

  it("picks only tailnet addresses for bind=tailnet, including numeric families", async () => {
    const found = await resolveUrl(
      { bind: "tailnet" },
      { networkInterfaces: interfacesWith("100.64.0.9", 4) },
    );
    expect(found).toMatchObject({ ok: true, payload: { url: "ws://100.64.0.9:18789" } });

    const missing = await resolveUrl(
      { bind: "tailnet" },
      { networkInterfaces: interfacesWith("100.128.0.9") },
    );
    expect(missing.ok).toBe(false);
  });

  it("falls back to the second tailscale binary and tolerates noisy output", async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error("not found"))
      .mockResolvedValueOnce({
        code: 0,
        stdout: 'warn: x\n{"Self":{"TailscaleIPs":["100.70.1.2"]}}',
      });
    const resolved = await resolveUrl(
      { tailscale: { mode: "funnel" } },
      { runCommandWithTimeout: run },
    );
    expect(resolved).toMatchObject({ ok: true, payload: { url: "wss://100.70.1.2" } });
    expect(run).toHaveBeenCalledTimes(2);
  });
});
