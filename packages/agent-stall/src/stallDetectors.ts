/**
 * The TEXT detectors behind the stall gate: the promise, the pseudo-call and the
 * missing-data claim (shapes 1-3 in `index.ts`), plus the tool-name matchers the per-turn
 * tool selector shares. PURE — string in, boolean/list out. Split from `index.ts`.
 */

/**
 * First-person commitment to act. REQUIRED — this is the discriminator that makes a
 * broad verb list safe. "I'll search…" / "Let me check…" is a stall; the very same
 * verb aimed at the user ("You can call the API", "Check the gateway logs") is a
 * finished answer. `let(?:'?s| me| us)` has no space before the contraction so
 * "Let's dig in" matches alongside "Let me dig in"; the leading `\b` keeps
 * "outlets"/"tablets" out.
 */
const ANNOUNCE_SUBJECT =
  "\\b(?:i(?: will|'ll| am going to|'m going to| am about to| plan to|'d need to| would need to| will need to| need to)|let(?:'?s| me| us)|going to|about to|next,? i'?l?l?|now)";

/** Optional hedges/adverbs models slip between the subject and the verb. */
const ANNOUNCE_FILLER =
  '(?:\\s+(?:now|then|first|next|quickly|briefly|just|also|actually|go ahead and|try to|attempt to))*';

/**
 * Broad on purpose — the subject prefix above carries the discrimination. An earlier
 * narrow list (call/use/invoke/run/query/fetch/retrieve/look up/pull/check/get)
 * missed the phrasings models actually stall with: "I'll SEARCH the codebase",
 * "Let me LOOK AT the PRs", "Let me FIND the agents", "Let me DO that now",
 * "Let me START by examining …". Excludes "know" so "Let me know if …" — a complete
 * answer inviting follow-up — stays out.
 *
 * `i(?:'d| would| will)? need to` is here rather than in ANNOUNCE_SUBJECT's contraction
 * list because it is the CONDITIONAL form of the same stall — "I would need to call the
 * digest first" is a promise with the commitment filed off, and a run that ends on it has
 * exactly as little data as one that ends on "I'll call the digest". It still requires an
 * ANNOUNCE_VERB, so "I need to know your budget" (verb excluded) stays out.
 */
const ANNOUNCE_VERB =
  '(?:call|use|invoke|run|execute|trigger|query|fetch|retrieve|request|look|search|scan|find|locate|examine|inspect|review|read|list|check|verify|confirm|get|grab|pull|load|open|gather|dig|explore|investigate|analy[sz]e|start|begin|take|do|act|see|walk|trace|map)';

/** Bare gerund sign-offs ("Searching now.", "Pulling the data.") — no subject at all. */
const ANNOUNCE_GERUND =
  '(?:searching|fetching|retrieving|querying|loading|checking|looking|scanning|reading|listing|gathering|pulling|examining|inspecting|reviewing|analy[sz]ing)';

/**
 * A tool identifier as it appears in a current MCP catalog or a previously saved
 * run. Limit canonical matches to our catalog namespaces so ordinary identifiers
 * containing a double underscore aren't treated as tool calls.
 */
const TOOL_IDENT = [
  'builtin_[a-z0-9]+(?:_[a-z0-9]+)+',
  // The creation canvas's board tools (PRD 51): its system prompt names them, so the shared selector pins them like any named catalog tool.
  'canvas_[a-z0-9]+(?:_[a-z0-9]+)+',
  'mcp__[a-z0-9_]+',
  'mcp_[a-f0-9]{8}_[a-z0-9_]+',
  '(?:platform|workspace|memory|catalog|(?:ext|connector)-[a-z0-9-]+)__[a-z0-9]+(?:[_-][a-z0-9]+)*',
].join('|');
const TOOL_REFERENCE = `(?<![A-Za-z0-9_-])(?:${TOOL_IDENT})(?![A-Za-z0-9_-])`;

/**
 * Every advertised tool identifier appearing in `text`, de-duplicated, in order.
 *
 * Two callers, one pattern — which is the point of putting it here. The stall
 * detector below uses it to recognise a call written as prose; the per-turn tool
 * SELECTOR uses it to find the tools a system prompt instructs the model to call, so
 * a relevance filter can never drop a tool the prompt just promised. Those two must
 * agree on what a tool name looks like, or the loop recovers from a stall the
 * selector caused.
 */
export function toolNamesMentionedIn(text: string): string[] {
  return [...new Set(text.match(new RegExp(TOOL_REFERENCE, 'gi')) ?? [])];
}

/**
 * A PSEUDO-CALL — the model writing the call ITSELF as plain text, with no
 * first-person subject for {@link ANNOUNCE_SUBJECT} to catch:
 * `run tool builtin_chats_list_tickets with chatId is 85`.
 *
 * This is the tail of the same degradation as the announcements above, and it was the
 * hole that made the whole recovery useless in practice. Measured on VS Code chat #85
 * (`xai-oauth/grok-4.3`): turns 1-2 promised in the first person ("I'll call the tool…")
 * and WERE recovered, then the model dropped the narration and emitted the bare call —
 * which scored as a COMPLETE ANSWER, ended the run, and showed the user
 * `call builtin_chats_list_tickets with chatId is 85` as the reply. That is the reported
 * "it doesn't execute, it just dies".
 *
 * Requires an invocation SHAPE, never a bare mention, so an answer that legitimately
 * names a tool ("the builtin_tasks_create tool creates a task", "builtin_x: creates …")
 * is left alone.
 */
const PSEUDO_CALL = [
  // "call platform__tasks_get", "invoke the function mcp__srv__x"
  `(?:call|run|invoke|execute)\\s+(?:the\\s+)?(?:tool\\s+|function\\s+)?${TOOL_REFERENCE}`,
  // "builtin_x({…})" / "builtin_x(" — the call written as code
  `${TOOL_REFERENCE}\\s*[({]`,
  // "builtin_x with chatId is 85" — the call written as an argument clause
  `${TOOL_REFERENCE}\\s+(?:with|args|arguments)\\b`,
];

const ANNOUNCED_ACTION = new RegExp(
  [
    'calling (the|this|that|a|it|them|these) [\\w\\s-]*?(tool|function|api|now)',
    `${ANNOUNCE_SUBJECT}${ANNOUNCE_FILLER}\\s+${ANNOUNCE_VERB}\\b`,
    '(one|just a) (moment|second|sec)\\b',
    `${ANNOUNCE_GERUND} (it|that|this|these|those|the [\\w-]+|now|for)\\b`,
    // A sentence that OPENS on a gerund and signs off with "now": "Pulling linked tickets
    // and the roster code now." The object-led form above wants the/this/now straight
    // after the verb, so a bare noun phrase slipped through. Measured on VS Code chat #105
    // (`xai-oauth/grok-4.6`): turns 1-2 were caught and re-prompted, turn 3 said exactly
    // this, scored as a complete answer, and the run ended with a recovery still unspent.
    `(?:^|[.!?\\n]\\s*)${ANNOUNCE_GERUND}\\b[^.!?\\n]{0,80}\\bnow\\b`,
    'stand ?by\\b',
    ...PSEUDO_CALL,
  ].join('|'),
  'i',
);

/** How much of the reply's tail is considered. Only the sign-off matters — a
 *  mid-answer "let me check that" inside an otherwise complete answer is not a stall. */
const TAIL_CHARS = 240;

/**
 * Does this reply PROMISE a tool call rather than make one?
 *
 * A false positive costs one extra model turn; a false negative strands the user
 * holding a promise — so the bias runs toward catching the stall.
 */
export function announcesUntakenAction(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return ANNOUNCED_ACTION.test(t.slice(-TAIL_CHARS));
}

/**
 * A tool named the way a CATALOG names it — `manager.digest`, `autonomy.wiring_audit`.
 * Not what the model was advertised (that is {@link TOOL_IDENT}), but exactly what a
 * model reciting a system prompt writes, so it is what shows up in these replies.
 *
 * The lookahead keeps FILE names out: "the build failed — missing package.json" is an
 * answer, not a stall, and a coding agent says it often.
 */
const FILE_EXTENSION = '(?:ts|tsx|js|jsx|mjs|cjs|json|md|ya?ml|sql|toml|lock|txt|env|html|css|py|go|rs|sh|png|svg|csv|xml)\\b';
const DOTTED_TOOL_IDENT = `\\b[a-z][a-z0-9_]{2,}\\.(?!${FILE_EXTENSION})[a-z][a-z0-9_]{2,}\\b`;

/**
 * Every CATALOG-style tool id in `text` (`manager.digest`), de-duplicated, in order —
 * the counterpart to {@link toolNamesMentionedIn}, which finds the ADVERTISED form.
 *
 * The pair is a DIAGNOSIS, not a curiosity, and it is the distinction a shipped report
 * got wrong. A stalled reply naming `manager.digest` was told to call a string the model
 * never had (the prompt / persisted-persona name mismatch, fixed by migration 0379). A
 * stalled reply naming `builtin_manager_digest` was told correctly and could not comply —
 * the tool list is fine and the MODEL is the problem. Identical transcripts, opposite
 * fixes; a report that asserts the first while the evidence says the second sends the
 * reader to re-audit prompts and migrations that were already right.
 */
export function catalogToolNamesMentionedIn(text: string): string[] {
  return [...new Set(text.match(new RegExp(DOTTED_TOOL_IDENT, 'gi')) ?? [])];
}

/**
 * The THIRD shape of the same stall, and the one that reads most like an answer: the
 * model neither promises nor writes a pseudo-call — it reports that the tool data is
 * MISSING. "The tools required are manager.digest, manager.decisions, manager.census
 * and manager.policy." · "The required tools have not returned results yet, so I have
 * no new data." It never called them; nothing was ever going to return.
 *
 * Measured on the manager's accountability chat (project 11, chat 86, 2026-07-28,
 * `xai-oauth/grok-4.3`): SEVEN model turns, ZERO tool calls, and three of the replies
 * were this shape. It scored as a complete answer because there is no first-person
 * commitment and no invocation syntax to match — so the loop shipped "I have no data"
 * to a person who had asked the manager to account for a dead board.
 *
 * Every alternative below requires the word "tool(s)" next to the missing-data claim.
 * That is the discriminator: an agent that genuinely cannot answer says "I do not have
 * the task status data" (a real answer, left alone), while an agent blaming absent TOOL
 * RESULTS on a turn where it called nothing is describing a call it never made.
 *
 * Scanned over the WHOLE reply, not just the tail — this claim is usually the opening
 * sentence, with the consequences ("so I cannot identify the gate") after it.
 */
const UNCALLED_TOOL_CLAIM = new RegExp(
  [
    // "The tools required are X, Y and Z." / "The required tools are …"
    '\\b(?:required tools?\\b|tools? required\\b|tools? (?:i |we )?(?:need|require)\\b)',
    // "…tools have not returned results" / "…the tool has not returned anything yet"
    "\\btools?\\b[^.!?]{0,80}?\\b(?:have|has|had|were|was)(?:n'?t| not)\\s+(?:yet\\s+)?(?:return|returned|provided|available|run|called)",
    // "no tool results", "no results from the tools", "no tool outputs for project 11"
    '\\bno\\s+(?:new\\s+)?tools?\\s+(?:results?|outputs?|data|returns?)\\b',
    // "No other tools provide the needed data." — the same claim aimed at the CATALOG
    // rather than at the results: an inventory of what it would need, from a turn that
    // called none of it. Observed as the closing sentence of the measured replies.
    '\\bno\\s+other\\s+tools?\\b[^.!?]{0,40}?\\b(?:provide|provides|give|gives|return|returns|have|has|offer|offers)\\b',
    '\\bno\\s+results?\\s+(?:from|for)\\s+(?:the\\s+)?tools?\\b',
    // "tool outputs never provided" / "the tool results were never returned"
    '\\btools?\\s+(?:results?|outputs?)\\b[^.!?]{0,40}?\\b(?:never|not)\\s+(?:been\\s+)?(?:provided|returned|available)',
    // "requires the tool outputs" / "awaiting the tool results"
    '\\b(?:requires?|awaiting|waiting on|pending)\\s+(?:those\\s+|the\\s+)?tools?\\s+(?:results?|outputs?)',
    // The same claim with the TOOL NAMED instead of the word "tool" — "no results from
    // manager.digest", "missing builtin_manager_policy results". The name IS the
    // discriminator here: prose does not carry tool identifiers by accident.
    `\\bno\\s+(?:new\\s+)?(?:results?|data|outputs?|returns?)\\s+(?:from|for|on)\\s+(?:the\\s+)?(?:${TOOL_REFERENCE}|${DOTTED_TOOL_IDENT})`,
    `\\b(?:missing|awaiting|pending|without)\\s+(?:the\\s+|those\\s+)?(?:results?\\s+(?:from|of|for)\\s+)?(?:${TOOL_REFERENCE}|${DOTTED_TOOL_IDENT})`,
  ].join('|'),
  'i',
);

/**
 * Does this reply blame MISSING TOOL DATA on a turn that called nothing?
 *
 * Exported alongside {@link announcesUntakenAction} because the two are different
 * failure shapes with the same remedy, and a caller reporting WHY it re-prompted
 * should be able to tell them apart.
 */
export function claimsMissingToolData(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return UNCALLED_TOOL_CLAIM.test(t);
}
