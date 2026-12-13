// ../agent-loop/src/chartSpec.ts
var MAX_CHART_POINTS = 5e3;
var MAX_SERIES = 24;
var MAX_CATEGORIES = 1e3;
var MAX_LABEL_CHARS = 200;
var CHART_TYPES = ["bar", "line", "area", "pie", "scatter"];
var CHART3D_TYPES = ["bar3d", "scatter3d", "surface"];
var fail = (error) => ({ ok: false, error });
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);
function parseObject(text) {
  const body = text.trim();
  if (!body) return fail("The block is empty.");
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch (error) {
    return fail(`Not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isRecord(parsed)) return fail("The block must be a JSON object.");
  return { ok: true, spec: parsed };
}
function readLabel(raw, key) {
  const value = raw[key];
  if (value === void 0 || value === null) return {};
  if (typeof value !== "string") return { error: `"${key}" must be a string.` };
  const trimmed = value.trim();
  return trimmed ? { value: trimmed.slice(0, MAX_LABEL_CHARS) } : {};
}
function readLabels(raw, keys) {
  const out = {};
  for (const key of keys) {
    const { value, error } = readLabel(raw, key);
    if (error) return fail(error);
    if (value !== void 0) out[key] = value;
  }
  return { ok: true, spec: out };
}
var isPair = (value) => Array.isArray(value) && value.length === 2 && isFiniteNumber(value[0]) && isFiniteNumber(value[1]);
var ACCEPTS_PAIRS = { bar: false, pie: false, line: true, area: true, scatter: true };
function parseSeries(raw, index, type) {
  if (!isRecord(raw)) return fail(`series[${index}] must be an object with "name" and "data".`);
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, MAX_LABEL_CHARS) : `Series ${index + 1}`;
  const data = raw.data;
  if (!Array.isArray(data) || data.length === 0) return fail(`series[${index}].data must be a non-empty array.`);
  if (data.every(isFiniteNumber)) return { ok: true, spec: { name, data } };
  if (ACCEPTS_PAIRS[type] && data.every(isPair)) return { ok: true, spec: { name, data } };
  const allowed = ACCEPTS_PAIRS[type] ? "finite numbers or [x, y] pairs of finite numbers" : "finite numbers";
  return fail(`series[${index}].data must be ${allowed}.`);
}
function parseChartSpec(text) {
  const object = parseObject(text);
  if (!object.ok) return object;
  const raw = object.spec;
  const type = raw.type;
  if (typeof type !== "string" || !CHART_TYPES.includes(type)) {
    return fail(`"type" must be one of: ${CHART_TYPES.join(", ")}.`);
  }
  const chartType = type;
  const labels = readLabels(raw, ["title", "x", "y"]);
  if (!labels.ok) return labels;
  if (!Array.isArray(raw.series) || raw.series.length === 0) return fail('"series" must be a non-empty array.');
  if (raw.series.length > MAX_SERIES) return fail(`At most ${MAX_SERIES} series are drawn.`);
  const series = [];
  let points = 0;
  for (let i = 0; i < raw.series.length; i++) {
    const parsed = parseSeries(raw.series[i], i, chartType);
    if (!parsed.ok) return parsed;
    points += parsed.spec.data.length;
    if (points > MAX_CHART_POINTS) return fail(`Too many data points (more than ${MAX_CHART_POINTS}).`);
    series.push(parsed.spec);
  }
  let categories;
  if (raw.categories !== void 0 && raw.categories !== null) {
    const list = raw.categories;
    if (!Array.isArray(list) || !list.every((c) => typeof c === "string" || isFiniteNumber(c))) return fail('"categories" must be an array of strings.');
    if (list.length > MAX_CATEGORIES) return fail(`At most ${MAX_CATEGORIES} categories are drawn.`);
    categories = list.map((c) => String(c).slice(0, MAX_LABEL_CHARS));
  }
  if (chartType === "pie") {
    const first = series[0];
    if (!first.data.every((v) => typeof v === "number" && v >= 0)) return fail("A pie chart needs non-negative numbers.");
    if (!first.data.some((v) => v > 0)) return fail("A pie chart needs at least one value above zero.");
  }
  return { ok: true, spec: { type: chartType, ...labels.spec, ...categories ? { categories } : {}, series } };
}
function parseGrid(data, type) {
  if (!Array.isArray(data) || data.length === 0) return fail('"data" must be a non-empty array of rows.');
  const rows = [];
  let width = -1;
  let points = 0;
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    if (!Array.isArray(row) || row.length === 0 || !row.every(isFiniteNumber)) return fail(`data[${r}] must be a non-empty array of finite numbers.`);
    if (width === -1) width = row.length;
    else if (row.length !== width) return fail("Every row of the grid must have the same length.");
    points += row.length;
    if (points > MAX_CHART_POINTS) return fail(`Too many data points (more than ${MAX_CHART_POINTS}).`);
    rows.push(row);
  }
  if (type === "surface" && (rows.length < 2 || width < 2)) return fail("A surface needs a grid of at least 2 x 2.");
  return { ok: true, spec: rows };
}
function parsePoints(data) {
  if (!Array.isArray(data) || data.length === 0) return fail('"data" must be a non-empty array of [x, y, z] points.');
  if (data.length > MAX_CHART_POINTS) return fail(`Too many data points (more than ${MAX_CHART_POINTS}).`);
  const points = [];
  for (let i = 0; i < data.length; i++) {
    const point = data[i];
    if (!Array.isArray(point) || point.length !== 3 || !point.every(isFiniteNumber)) return fail(`data[${i}] must be [x, y, z] with finite numbers.`);
    points.push(point);
  }
  return { ok: true, spec: points };
}
function parseChart3dSpec(text) {
  const object = parseObject(text);
  if (!object.ok) return object;
  const raw = object.spec;
  const type = raw.type;
  if (typeof type !== "string" || !CHART3D_TYPES.includes(type)) {
    return fail(`"type" must be one of: ${CHART3D_TYPES.join(", ")}.`);
  }
  const chartType = type;
  const labels = readLabels(raw, ["title", "x", "y", "z"]);
  if (!labels.ok) return labels;
  const data = chartType === "scatter3d" ? parsePoints(raw.data) : parseGrid(raw.data, chartType);
  if (!data.ok) return data;
  return { ok: true, spec: { type: chartType, ...labels.spec, data: data.spec } };
}
var FENCE = "```";
var CHART_FENCE_GUIDE = `Rich answers: besides prose, a reply may carry a fenced block that the chat draws inline. ${FENCE}mermaid holds Mermaid source (flowchart, sequence, ER, gantt, ...). ${FENCE}chart holds JSON for a 2D chart: {"type":"bar|line|area|pie|scatter","title":"Sales","x":"Quarter","y":"USD","categories":["Q1","Q2"],"series":[{"name":"2026","data":[3,5]}]}; line, area and scatter data may also be [x,y] pairs. ${FENCE}chart3d holds JSON for a 3D chart the reader can drag to rotate: {"type":"bar3d|scatter3d|surface","title":"Load","x":"Hour","y":"Day","z":"Requests","data":[[1,2],[3,4]]}; bar3d and surface take a grid of rows, scatter3d takes [[x,y,z],...] points. Rules: strict JSON only (no comments, no trailing commas), finite numbers, at most 5000 numbers, one block per idea, and one sentence saying what it shows. Chart only data you actually have; never invent figures.`;

// ../agent-loop/src/runNarration.ts
var NARRATION_MIN_CHARS = 40;
var NARRATION_OPENER = new RegExp(
  "^(?:(?:now|next|first|then|so|okay|ok|alright|actually|great|good|perfect|but|and|also|finally)[,!.]?\\s+)*(?:let me|let's|i(?:'ll| will| need to| should| want to| am going to|'m going to| think| see| can see| notice| ran)\\b|looking (?:at|back|for)\\b|checking\\b|now the\\b|that was expected\\b)",
  "i"
);
var NARRATION_ANYWHERE = [
  /\btool calls?\b/i,
  /\brun_command\b/i,
  /\bgit_status\b/i,
  /\bmy (?:previous|last) turn\b/i,
  /\brather than (?:just )?assum/i
];
var FENCE2 = /```[\s\S]*?(?:```|$)/g;
function isNarrationSentence(sentence, leadsIntoCode) {
  const s = sentence.trim();
  if (!s) return false;
  if (NARRATION_OPENER.test(s)) return true;
  if (NARRATION_ANYWHERE.some((re) => re.test(s))) return true;
  return s.endsWith(":") && !leadsIntoCode;
}
function piecesOf(prose) {
  return prose.split(/((?<=[.!?:])[ \t]+|\s*\n\s*)/);
}
function stripRunNarration(text) {
  let out = "";
  let dropped = 0;
  const keepProse = (prose, leadsIntoCode) => {
    const pieces = piecesOf(prose);
    let lastIdx = pieces.length - 1;
    while (lastIdx > 0 && !pieces[lastIdx].trim()) lastIdx -= 2;
    for (let i = 0; i < pieces.length; i += 2) {
      const piece = pieces[i];
      const sep = pieces[i + 1] ?? "";
      if (isNarrationSentence(piece, leadsIntoCode && i === lastIdx)) {
        dropped += 1;
        continue;
      }
      out += piece + sep;
    }
  };
  let last = 0;
  for (const m of text.matchAll(FENCE2)) {
    keepProse(text.slice(last, m.index), true);
    out += m[0];
    last = m.index + m[0].length;
  }
  keepProse(text.slice(last), false);
  return { text: out.replace(/\n{3,}/g, "\n\n").trim(), dropped };
}
function looksLikeRunNarration(text) {
  const t = text.trim();
  if (t.length < NARRATION_MIN_CHARS) return false;
  const { text: kept, dropped } = stripRunNarration(t);
  return dropped > 0 && kept.length * 2 <= t.length;
}

// ../agent-loop/src/taskClosedState.ts
var ARCHIVED_TASK_STATUS = "archived";
var TASK_CLOSED_STATUSES = ["done", "cancelled", "canceled", "completed", ARCHIVED_TASK_STATUS];
var CLOSED = new Set(TASK_CLOSED_STATUSES);
function isClosedTaskStatus(status) {
  return status != null && CLOSED.has(status.trim().toLowerCase());
}
var TASK_CANCELLED_STATUSES = ["cancelled", "canceled"];
var CANCELLED = new Set(TASK_CANCELLED_STATUSES);
function isCancelledTaskStatus(status) {
  return CANCELLED.has((status ?? "").trim().toLowerCase());
}

// ../agent-loop/src/ticketClosedStates.ts
var TASK_TABLE = { closed: TASK_CLOSED_STATUSES, cancelled: TASK_CANCELLED_STATUSES };
var CEREMONY_SESSION_CLOSED_STATUSES = ["completed", "cancelled", "closed", "archived"];
var CEREMONY_SESSION = { closed: CEREMONY_SESSION_CLOSED_STATUSES, cancelled: [] };
var PORTFOLIO_STATUSES = ["active", "archived", "cancelled"];
var INITIATIVE_STATUSES = ["proposed", "active", "completed", "archived", "cancelled"];
var OBJECTIVE_STATUSES = ["active", "achieved", "missed", "archived", "cancelled"];
var ROADMAP_STATUSES = ["planned", "in_progress", "shipped", "cancelled"];
var ROADMAP_LEGACY_DELIVERED_STATUSES = ["done", "complete", "completed", "released"];
function pick(_vocabulary, ...words) {
  return words;
}
var TICKET_STATUS_ALIASES = {
  roadmap: Object.fromEntries(ROADMAP_LEGACY_DELIVERED_STATUSES.map((word) => [word, "shipped"]))
};
var TICKET_CLOSED_STATES = {
  // agent-loop `taskClosedState.ts` TASK_CLOSED_STATUSES / TASK_CANCELLED_STATUSES.
  task: TASK_TABLE,
  gap: TASK_TABLE,
  epic: TASK_TABLE,
  portfolio: { closed: pick(PORTFOLIO_STATUSES, "archived"), cancelled: [] },
  initiative: { closed: pick(INITIATIVE_STATUSES, "completed", "archived"), cancelled: [] },
  // A MISSED objective is over without delivering, so it is skipped like a cancelled lane
  // rather than counted done (its own ring still reads 100: it is closed).
  objective: { closed: pick(OBJECTIVE_STATUSES, "achieved", "missed", "archived"), cancelled: pick(OBJECTIVE_STATUSES, "missed") },
  // Legacy delivered spellings are still read as closed: older rows carry them.
  roadmap: { closed: [...pick(ROADMAP_STATUSES, "shipped"), ...ROADMAP_LEGACY_DELIVERED_STATUSES], cancelled: [] },
  // api schema/kernel.ts `specStatusEnum`: draft | ready | in_progress | complete (a pg
  // enum, so the api test asserts this word is one of its values).
  spec: { closed: ["complete"], cancelled: [] },
  retro: CEREMONY_SESSION,
  poker: CEREMONY_SESSION
};
var CLOSED_BY_KIND = new Map(
  Object.entries(TICKET_CLOSED_STATES).map(([kind, v]) => [kind, { closed: new Set(v.closed), cancelled: new Set(v.cancelled) }])
);
function norm(value) {
  return (value ?? "").trim().toLowerCase();
}
function hasTicketStatusVocabulary(kind) {
  return CLOSED_BY_KIND.has(norm(kind));
}
function isClosedTicketStatus(kind, status) {
  const vocab = CLOSED_BY_KIND.get(norm(kind));
  if (!vocab) return isClosedTaskStatus(status);
  return vocab.closed.has(norm(status)) || isCancelledTaskStatus(status);
}
function isCancelledTicketStatus(kind, status) {
  if (isCancelledTaskStatus(status)) return true;
  return CLOSED_BY_KIND.get(norm(kind))?.cancelled.has(norm(status)) ?? false;
}

// ../agent-loop/src/chatTicketHealth.ts
var CLAIMED_COMPLETE_PROGRESS_CAP = 75;
function isExcludedFromChatHealth(status, kind) {
  return isCancelledTicketStatus(kind, status);
}
function effectiveTicketProgress(status, progressPct, kind) {
  const raw = typeof progressPct === "number" && Number.isFinite(progressPct) ? progressPct : 0;
  if (isClosedTicketStatus(kind, status)) return Math.max(raw, 100);
  if (raw >= 100 && hasTicketStatusVocabulary(kind)) return CLAIMED_COMPLETE_PROGRESS_CAP;
  return raw;
}
function effectiveProgressPct(t) {
  return effectiveTicketProgress(t.status, t.progressPct, t.kind ?? null);
}
function rollupChatTicketHealth(tickets) {
  let done = 0;
  let total = 0;
  let weightedPct = 0;
  let counted = 0;
  let completedTickets = 0;
  for (const tk of tickets) {
    if (tk.exists === false) continue;
    if (isExcludedFromChatHealth(tk.status, tk.kind)) continue;
    const pct = effectiveProgressPct(tk);
    const weight = Number.isFinite(tk.total) && tk.total > 0 ? tk.total : 1;
    done += Number.isFinite(tk.done) ? tk.done : 0;
    total += weight;
    weightedPct += pct * weight;
    counted++;
    if (pct >= 100) completedTickets++;
  }
  if (counted === 0) {
    return { pct: tickets.length ? 100 : 0, done: 0, total: 0, openTickets: 0, completedTickets: 0 };
  }
  return {
    pct: Math.round(weightedPct / total),
    done,
    total,
    openTickets: counted - completedTickets,
    completedTickets
  };
}
function displayChatProgressPct(pct) {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return null;
  return Math.min(100, Math.max(0, Math.round(pct)));
}
function chatProgressIsStale(row, tickets) {
  if (!row || row.ticketCount == null) return false;
  if (row.ticketCount !== tickets.length) return true;
  if (tickets.length === 0) return false;
  return displayChatProgressPct(row.ticketProgressPct) !== rollupChatTicketHealth(tickets).pct;
}

// ../agent-loop/src/reasoning.ts
var REASONING_TAG = "think(?:ing)?|thought|antthinking|scratchpad|reasoning";
var QUICK_TAG_RE = new RegExp(`<\\s*/?\\s*(?:${REASONING_TAG}|final)\\b`, "i");
var FINAL_TAG_RE = /<\s*\/?\s*final\b[^<>]*>/gi;
var REASONING_TAG_RE = new RegExp(`<\\s*(/?)\\s*(?:${REASONING_TAG})\\b[^<>]*>`, "gi");
function findCodeRegions(text) {
  const regions = [];
  const fencedRe = /(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(?:(\n\2(?:\n|$))|$)/g;
  for (const match of text.matchAll(fencedRe)) {
    const lead = match[1] ?? "";
    const start = (match.index ?? 0) + lead.length;
    regions.push({ start, end: start + match[0].length - lead.length, unterminated: match[3] === void 0 });
  }
  const inlineRe = /`+(?:[^`\n]|\n(?![ \t]*\n))+`+/g;
  for (const match of text.matchAll(inlineRe)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const insideFenced = regions.some((r) => start >= r.start && end <= r.end);
    if (!insideFenced) regions.push({ start, end });
  }
  regions.sort((a, b) => a.start - b.start);
  return regions;
}
function isInsideCode(pos, regions) {
  return regions.some((r) => pos >= r.start && pos < r.end);
}
function codeRegionAt(pos, regions) {
  return regions.find((r) => pos >= r.start && pos < r.end);
}
function scanReasoning(text) {
  const regions = findCodeRegions(text);
  const spans = [];
  let kind = "answer";
  let start = 0;
  let contentStart = 0;
  REASONING_TAG_RE.lastIndex = 0;
  for (const match of text.matchAll(REASONING_TAG_RE)) {
    const idx = match.index ?? 0;
    const isClose = match[1] === "/";
    const region = codeRegionAt(idx, regions);
    if (region) {
      const releases = region.unterminated === true && kind === "thought" && isClose && region.start >= contentStart;
      if (!releases) continue;
      region.end = idx;
    }
    if (kind === "thought" && !isClose) continue;
    const after = idx + match[0].length;
    spans.push({ kind, start, contentStart, contentEnd: idx, end: isClose ? after : idx, unterminated: false });
    kind = isClose ? "answer" : "thought";
    start = isClose ? after : idx;
    contentStart = after;
  }
  spans.push({
    kind,
    start,
    contentStart,
    contentEnd: text.length,
    end: text.length,
    unterminated: kind === "thought"
  });
  return spans;
}
function splitReasoningSegments(text) {
  if (!text) return [];
  if (!QUICK_TAG_RE.test(text)) return [{ kind: "answer", content: text }];
  const cleaned = unwrapFinalTags(text);
  const segments = segmentsOf(cleaned, scanReasoning(cleaned));
  if (segments.length === 0) return [{ kind: "answer", content: text }];
  return stitchSplitSentence(promoteSwallowedAnswer(segments));
}
var EMPTY_TOOL_CALL_WRAPPER = /<([a-z][\w-]*:tool_call)\b[^<>]*>\s*<\/\1>/gi;
function segmentsOf(text, spans) {
  const out = [];
  for (const span of spans) {
    const raw = text.slice(span.contentStart, span.contentEnd);
    const content = (span.kind === "thought" ? raw.replace(EMPTY_TOOL_CALL_WRAPPER, "") : raw).trim();
    if (content) out.push({ kind: span.kind, content });
  }
  return out;
}
function unwrapFinalTags(text) {
  FINAL_TAG_RE.lastIndex = 0;
  if (!FINAL_TAG_RE.test(text)) {
    FINAL_TAG_RE.lastIndex = 0;
    return text;
  }
  FINAL_TAG_RE.lastIndex = 0;
  const regions = findCodeRegions(text);
  const cuts = [];
  for (const match of text.matchAll(FINAL_TAG_RE)) {
    const start = match.index ?? 0;
    if (!isInsideCode(start, regions)) cuts.push({ start, length: match[0].length });
  }
  let out = text;
  for (let i = cuts.length - 1; i >= 0; i--) {
    const cut = cuts[i];
    out = out.slice(0, cut.start) + out.slice(cut.start + cut.length);
  }
  return out;
}
var MAX_FRAGMENT_CHARS = 40;
var REPLY_OPENER = /^[A-Z0-9#*\-_>`[|("']/;
function isFragment(text) {
  return text.length > 0 && text.length <= MAX_FRAGMENT_CHARS && !REPLY_OPENER.test(text);
}
function promoteSwallowedAnswer(segments) {
  const answers = segments.filter((s) => s.kind === "answer");
  if (answers.length === 0) return segments;
  const answerText = answers.map((s) => s.content).join(" ").trim();
  if (!isFragment(answerText)) return segments;
  const thoughts = segments.filter((s) => s.kind === "thought");
  const richest = thoughts.reduce(
    (best, s) => !best || s.content.length > best.content.length ? s : best,
    null
  );
  if (!richest || richest.content.length <= answerText.length) return segments;
  const promoted = [{ kind: "answer", content: `${richest.content} ${answerText}`.trim() }];
  for (const s of thoughts) if (s !== richest) promoted.unshift(s);
  return promoted;
}
var UNFINISHED_TAIL = /[\p{L}\p{N},]$/u;
var LOWERCASE_OPENER = /^\p{Ll}/u;
function lastSentenceStart(text) {
  let cut = text.lastIndexOf("\n") + 1;
  for (const match of text.matchAll(/[.!?](?=\s)/g)) {
    const after = (match.index ?? 0) + 1;
    if (after > cut) cut = after;
  }
  return cut;
}
function stitchSplitSentence(segments) {
  const out = [...segments];
  for (let i = 1; i < out.length; i++) {
    const prev = out[i - 1];
    const cur = out[i];
    if (prev.kind !== "thought" || cur.kind !== "answer") continue;
    if (cur.content.length <= MAX_FRAGMENT_CHARS) continue;
    if (!LOWERCASE_OPENER.test(cur.content) || !UNFINISHED_TAIL.test(prev.content)) continue;
    const cut = lastSentenceStart(prev.content);
    const head = prev.content.slice(0, cut).trim();
    out[i] = { kind: "answer", content: `${prev.content.slice(cut).trim()} ${cur.content}` };
    if (head) {
      out[i - 1] = { kind: "thought", content: head };
    } else {
      out.splice(i - 1, 1);
      i -= 1;
    }
  }
  return out;
}
function answerTextOf(content) {
  return splitReasoningSegments(content).filter((s) => s.kind === "answer").map((s) => s.content).join("\n\n").trim();
}
function thoughtTextOf(content) {
  return splitReasoningSegments(content).filter((s) => s.kind === "thought").map((s) => s.content).join("\n\n").trim();
}

// ../agent-loop/src/index.ts
function brainMessageAnchorId(messageId) {
  return `bf-msg-${messageId}`;
}

export {
  looksLikeRunNarration,
  rollupChatTicketHealth,
  displayChatProgressPct,
  chatProgressIsStale,
  splitReasoningSegments,
  answerTextOf,
  thoughtTextOf,
  MAX_CHART_POINTS,
  CHART_TYPES,
  CHART3D_TYPES,
  parseChartSpec,
  parseChart3dSpec,
  CHART_FENCE_GUIDE,
  brainMessageAnchorId
};
//# sourceMappingURL=chunk-C63KFIHV.mjs.map