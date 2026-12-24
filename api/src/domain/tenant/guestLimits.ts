/**
 * Anonymous guest (logged-out) chat allowance — the "try the Brain before you
 * sign up" tier. Deliberately LIMITED: a logged-out visitor has no account we can
 * ban and their visitorId/IP are spoofable, so this is a taste, not a free ride.
 * Signing up unlocks the real FREE tier (`PLAN_LIMITS.free`). Metered per visitorId
 * AND per source IP (the spoof backstop) — see application/guest/GuestChatService.
 * NOT part of the TenantPlan enum: a guest has no tenant row, so this never flows
 * through the tenant limit resolvers.
 */
export const GUEST_CHAT_LIMITS = {
  /** Max assistant turns per visitorId per UTC day. */
  messagesDailyLimit: 10,
  /** Max assistant turns per source IP per UTC day — an abuser rotating
   *  visitorIds still hits this. Higher than the per-visitor cap so a shared
   *  office/NAT IP doesn't lock out honest visitors too soon. */
  ipMessagesDailyLimit: 50,
  /** Output-token ceiling per guest CHAT request (clamped down, never rejected).
   *  Sized for a conversational reply — a paragraph or two in a bubble. */
  maxTokensPerRequest: 700,
  /**
   * Output-token ceiling for a guest turn that carries TOOLS — a Creation Canvas
   * authoring turn rather than a chat reply.
   *
   * These are not the same budget and treating them as one is what made the canvas
   * look broken for a logged-out visitor. A canvas artifact is authored INSIDE the
   * tool call: `canvas_add_object` for a website carries its pages, sections, headings
   * and copy as JSON arguments, which is comfortably over a thousand tokens. Clamped to
   * 700 the model was cut off mid-argument — `finish_reason: "length"`, no parseable
   * tool call, and a turn that had generated for twenty seconds arrived as nothing.
   * Measured 2026-08-12 (ui 2026.7.213): one truncated completion, and the calls that
   * DID survive were the ones small enough to fit — `{x, y, kind, title}` — which is
   * why every object landed as an empty shell.
   *
   * Raised 3,200 → 8,192 (2026-12-23): a guest is served by the free pool only (its credit
   * policy closes every paid overflow — `guestProxy`), so a larger ceiling costs us $0,
   * while a truncated artifact write wastes a whole retry. The real guest cost control is
   * unchanged and is where it belongs: `messagesDailyLimit` (10 turns per visitor per
   * day) and `ipMessagesDailyLimit`.
   */
  maxToolTokensPerRequest: 8_192,
  /**
   * Max MODEL ROUND-TRIPS per visitorId per UTC day. `messagesDailyLimit` counts user
   * SUBMITS (a canvas turn's tool continuations ride the submit's turnId for free), and
   * the canvas loop has no step cap — so without this a single submit could loop on the
   * free pool indefinitely. Every accepted upstream call, continuation included, is
   * charged here (`guestRoundTrips.ts`). Sized for ~15 round-trips per submit.
   */
  roundTripsDailyLimit: 150,
  /** The same round-trip ceiling per source IP — the spoof backstop behind it. */
  ipRoundTripsDailyLimit: 600,
} as const;

/**
 * Guest RESEARCH — the server-side web search / page read / geocode a logged-out
 * canvas turn may perform.
 *
 * Metered SEPARATELY from `messagesDailyLimit` because the units differ: one guest
 * message can legitimately fan out into a whole research pipeline (search → read two
 * sources → geocode the rows), and charging that as several messages would make the
 * free canvas feel broken. The allowance is per CALL and generous enough for a few
 * complete pipelines, then stops — these are outbound requests from the platform's own
 * IP against third parties, so the cap is an abuse ceiling, not a paywall.
 *
 * Search itself is keyless by default (`webSearchVendors.ts`), so the marginal cost of
 * a guest research call is bandwidth, not vendor spend — unless the operator has funded
 * a wide-index key, in which case this cap is what bounds their bill.
 */
export const GUEST_RESEARCH_LIMITS = {
  /** Research tool calls per visitorId per UTC day. */
  callsDailyLimit: 40,
  /** Per source IP per UTC day — the spoof backstop, same reasoning as chat. */
  ipCallsDailyLimit: 200,
} as const;

/**
 * Office EXPORTS for a logged-out visitor.
 *
 * Deliberately generous, and deliberately its own ceiling rather than a share of
 * the chat allowance: a guest who has spent their free messages has a finished
 * document on their board and every reason to want the file. The renders are
 * stateless CPU over markdown the client already holds, so the numbers exist to
 * bound abuse of an open compute endpoint, not to ration the feature — a person
 * exporting the same deck twenty times is working, not attacking.
 */
export const GUEST_EXPORT_LIMITS = {
  /** Office renders per visitorId per UTC day. */
  exportsDailyLimit: 60,
  /** Per source IP per UTC day — the spoof backstop, same reasoning as chat. */
  ipExportsDailyLimit: 300,
} as const;

/**
 * Shared guest ROOMS — a logged-out visitor can invite others into their free
 * session (chat + camera). The room's turn allowance is exactly
 * `GUEST_CHAT_LIMITS.messagesDailyLimit`, spent COMBINED by everyone in it: five
 * people in one room still share ten free turns. That is deliberate — inviting
 * people must never be a way to multiply anonymous LLM spend. Each participant's
 * own per-visitor and per-IP counters keep running underneath, so joining a
 * second room cannot refill an individual's exhausted allowance either.
 */
export const GUEST_ROOM_LIMITS = {
  /** Simultaneous participants. Mesh WebRTC is ~N² bandwidth — keep it small. */
  maxParticipants: 8,
  /** Room lifetime from creation; afterwards the room is gone (with its transcript). */
  ttlMinutes: 240,
  /** Transcript messages retained in the room (oldest drop off). */
  maxMessages: 200,
  /** Characters retained per room message. */
  maxMessageChars: 8_000,
  /**
   * Serialized size of the shared Creation Canvas board. Comfortably above a
   * real free-session board and comfortably below the Durable Object per-value
   * storage ceiling; a board that exceeds it stops syncing LOUDLY (the writer is
   * told), because a silently-stale board is worse than a refused save.
   */
  maxCanvasChars: 512_000,
  /** Sockets one room will hold open across all channels (chat + media). */
  maxSockets: 24,
} as const;
