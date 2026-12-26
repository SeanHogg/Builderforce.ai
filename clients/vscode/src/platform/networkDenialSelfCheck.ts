/**
 * G27 — the packaged VSIX's activation-time network-denial self-check
 * (ticket #6369, ROADMAP G27): the shared `checkNetworkDenial` bound to the
 * extension host's own guard.
 *
 * `deniedNetworkAcceptance.ts` proves the denial with a test-owned boundary
 * (`vi.hoisted` replaces `globalThis.fetch` before `./platformPolicy` binds
 * `nativeFetch`). That never runs in the shipped extension. This module is
 * the composition step: it runs AFTER `bindPlatformPolicy` has installed the
 * guard and `platformPolicyResolved()` has fired, so every fetch it makes goes
 * through the REAL guarded path — the same `globalThis.fetch` the rest of the
 * extension uses. Every outcome is a line on the BuilderForce output channel.
 */
import { checkNetworkDenial, type NetworkDenialAccount, type NetworkDenialSelfCheckReport } from "@builderforce/local-first";
import { logLine } from "../diagnostics/errorReporter";
import { currentCapabilityInputs } from "../tools/capabilityContext";
import {
  platformInferenceMode,
  platformPolicyResolved,
  platformRequestAccount,
} from "./platformPolicy";

/** Default probe URLs — overridable in tests. */
export const SELF_CHECK_PUSH_URL = "https://api.builderforce.ai/api/sync/v1/push";
export const SELF_CHECK_PROBE_URL = "https://example.com/health";

/** The journal records the URL as fetch received it; compare in canonical form so a
 *  re-spelling (case, default port) cannot hide the probe's own attempt. */
function normalizedUrl(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

/** Only attempts at the probe's OWN url count: activation runs beside real, permitted
 *  traffic (the sidebar's reads), and that is not the refused request reaching the network. */
function accountOf(probe: string): NetworkDenialAccount {
  const { recent, blocked } = platformRequestAccount();
  return {
    attempted: recent.filter((record) => record.outcome === "attempted" && normalizedUrl(record.url) === probe).length,
    blocked,
  };
}

/**
 * Run the self-check. It awaits `platformPolicyResolved()` first so the mode-derived
 * snapshot is in force — before it, a signed-in person would read as signed out.
 */
export async function runNetworkDenialSelfCheck(
  urls: { pushUrl?: string; probeUrl?: string } = {},
): Promise<NetworkDenialSelfCheckReport> {
  const pushUrl = urls.pushUrl ?? SELF_CHECK_PUSH_URL;
  const pushTarget = normalizedUrl(pushUrl);
  return checkNetworkDenial({
    label: "BuilderForce network-denial self-check",
    pushUrl,
    probeUrl: urls.probeUrl ?? SELF_CHECK_PROBE_URL,
    ready: () => platformPolicyResolved(),
    // The live snapshot, not the cached request-time mode: it honors a mode the policy has already applied.
    permitted: () => (currentCapabilityInputs().synchronize
      ? `mode "${platformInferenceMode()}" currently permits synchronize — nothing to deny`
      : null),
    push: (url, init) => fetch(url, init),
    probe: (url) => fetch(url),
    account: () => accountOf(pushTarget),
    passReason: "platform request refused before the network; guard let the non-platform probe through",
    log: (line) => logLine(line),
  });
}
