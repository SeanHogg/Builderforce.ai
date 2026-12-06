/**
 * Per-reply model/account provenance — the durable "which LLM, and whose account,
 * produced this turn" signal shown as a small chip under an assistant message.
 *
 * Motivation: a SUCCESSFUL Brain turn used to reveal nothing about how it was
 * served, so "why didn't it use my paid Claude?" was invisible until a turn came
 * back empty (the only case the diagnostic note fired). This attaches the resolved
 * model + whether the tenant's OWN connected frontier account served it — or the
 * shared pool did despite a connected account existing — to every assistant turn,
 * so the confirmation is always on screen.
 *
 * Single source of truth for the convention, shared by the writers (server-side
 * `agentReply` metadata + the streaming gateway's `x-builderforce-account` header,
 * captured client-side and persisted) and the renderer (the BrainTimeline chip).
 * The `account` string values are the wire contract with the server — the api's
 * `classifyReplyAccount()` MUST emit these exact literals.
 */

/** The metadata key under which a message's provenance rides. */
export const PROVENANCE_META_KEY = 'provenance';

/**
 * Which account served a completed turn:
 * - `own`               — the tenant's OWN connected frontier account (a Claude
 *                         subscription or a BYO vendor key) served it; the platform
 *                         paid nothing and the user is on the model they connected.
 * - `shared`            — the shared model pool served it AND the tenant has no
 *                         connected account (nothing else was possible).
 * - `shared_byo_unused` — the shared pool served it EVEN THOUGH the tenant has a
 *                         connected account — the case worth flagging inline
 *                         ("your connected account wasn't used for this turn").
 */
export type ProvenanceAccount = 'own' | 'shared' | 'shared_byo_unused';

/** Durable provenance for one assistant turn. */
export interface MessageProvenance {
  /** The model the gateway ACTUALLY used (resolved, post-failover). */
  model: string;
  /**
   * Which account served it — see {@link ProvenanceAccount}. OPTIONAL: the
   * gateway reports it via `x-builderforce-account`, which an older gateway (or a
   * CORS setup that doesn't expose the header) omits. Requiring it used to drop
   * the whole record, so a turn's MODEL — the thing users most need when output
   * quality collapses — went unreported too. Absent = "model known, account not".
   */
  account?: ProvenanceAccount;
  /** Vendor that owns `model` (e.g. `anthropic`), when known — names the account
   *  in tooltips ("your connected Claude account"). */
  vendor?: string;
  /** Present when the project's own self-learning Evermind generated this reply's
   *  final prose (opt-in inference). `version` is the Evermind head the turn ran on.
   *  Absent for turns served by a frontier/pool model — so the "🧠 Evermind vN" chip
   *  shows ONLY when the learned model actually spoke. */
  evermind?: { version: number };
  /**
   * What the surface ASKED for when it differed from {@link model} (gateway failover /
   * downgrade). Absent on a turn that got exactly what it requested — so a copied
   * transcript can stamp `## BuilderForce · actual (requested X)` only when the two
   * disagree. Optional: older turns never carried it.
   */
  requestedModel?: string;
  /**
   * The gateway trace of the completion that produced this turn (`_builderforce.traceId`). The
   * server reads the turn's settled usage rows back by it to fill `creditsCharged` / `auto`
   * on the message. Absent on turns an older gateway streamed.
   */
  traceId?: string;
}

/** The wire's account literal, or undefined for anything else — the one reading of it,
 *  for the stream header on the way in and a persisted blob on the way out. */
export function asProvenanceAccount(value: unknown): ProvenanceAccount | undefined {
  return value === 'own' || value === 'shared' || value === 'shared_byo_unused' ? value : undefined;
}

/** True when a turn ran on the shared pool despite a connected account existing —
 *  the only state the chip flags inline. Shared by the chip and any host that
 *  wants to nudge the user to check their connection. */
export function isConnectedAccountUnused(prov: MessageProvenance | null | undefined): boolean {
  return prov?.account === 'shared_byo_unused';
}

/** Parse a message's persisted provenance, or `null` when it carries none (older
 *  turns). The MODEL is the only required field — a turn whose gateway didn't
 *  report an account still names the model that answered. Defensive: a malformed
 *  blob yields `null` rather than throwing. */
export function parseMessageProvenance(msg: { metadata?: string | null }): MessageProvenance | null {
  if (!msg.metadata) return null;
  try {
    const p = (JSON.parse(msg.metadata) as { provenance?: Partial<MessageProvenance> }).provenance;
    if (p && typeof p.model === 'string' && p.model.length > 0) {
      const ev = (p as { evermind?: { version?: unknown } }).evermind;
      const evermind = ev && typeof ev.version === 'number' && ev.version >= 1 ? { version: ev.version } : undefined;
      const account = asProvenanceAccount(p.account);
      const requestedModel = typeof p.requestedModel === 'string' && p.requestedModel && p.requestedModel !== p.model
        ? p.requestedModel
        : undefined;
      return {
        model: p.model,
        ...(account ? { account } : {}),
        ...(typeof p.vendor === 'string' ? { vendor: p.vendor } : {}),
        ...(evermind ? { evermind } : {}),
        ...(requestedModel ? { requestedModel } : {}),
        ...(typeof p.traceId === 'string' && p.traceId ? { traceId: p.traceId } : {}),
      };
    }
  } catch {
    /* not a provenance-bearing message */
  }
  return null;
}

/**
 * The model that most recently ANSWERED in this conversation — the newest message
 * carrying provenance. A composer labelled from the requested model alone reads
 * "Builderforce Free" under auto while a connected Qwen or Grok is doing the work;
 * this is what the label should say once anything has actually answered. `undefined`
 * before the first served reply, so the caller falls back to the requested model.
 */
export function lastServedModel(messages: readonly { metadata?: string | null }[]): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const prov = parseMessageProvenance(messages[i]);
    if (prov) return prov.model;
  }
  return undefined;
}

/**
 * Merge a provenance object into a message's metadata (preserving any other keys,
 * e.g. `authoredBy` on an agent's reply). Returns a serialized string, or
 * `undefined` when there is nothing to store — ready to hand to
 * `persistence.sendMessages`. Mirrors `withDirectedMetadata`.
 */
export function withProvenanceMetadata(
  provenance: MessageProvenance | null | undefined,
  base?: Record<string, unknown>,
): string | undefined {
  const meta: Record<string, unknown> = { ...(base ?? {}) };
  if (provenance) meta[PROVENANCE_META_KEY] = provenance;
  return Object.keys(meta).length > 0 ? JSON.stringify(meta) : undefined;
}

/**
 * Markdown heading for one assistant turn in a copied transcript.
 *
 * Without this every block is just `## BuilderForce`, so a multi-model run looks like
 * one voice and the aggregate "Models used" / "Per model" lines are the only attribution.
 * Prefer the resolved model id from persisted provenance; when the turn was downgraded,
 * append `(requested …)` so failover is visible on the block itself.
 */
export function formatAssistantTranscriptHeading(
  assistantName: string,
  message: { metadata?: string | null },
): string {
  const prov = parseMessageProvenance(message);
  if (!prov?.model) return `## ${assistantName}`;
  if (prov.requestedModel) return `## ${assistantName} · ${prov.model} (requested ${prov.requestedModel})`;
  return `## ${assistantName} · ${prov.model}`;
}
