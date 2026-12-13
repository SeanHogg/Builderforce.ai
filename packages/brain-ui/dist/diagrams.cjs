"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/diagrams/index.ts
var diagrams_exports = {};
__export(diagrams_exports, {
  CHART3D_TYPES: () => CHART3D_TYPES,
  CHART_FENCE_GUIDE: () => CHART_FENCE_GUIDE,
  CHART_TYPES: () => CHART_TYPES,
  Chart3DBlock: () => Chart3DBlock,
  ChartBlock: () => ChartBlock,
  DEFAULT_DIAGRAM_LABELS: () => DEFAULT_DIAGRAM_LABELS,
  DIAGRAM_FENCES: () => DIAGRAM_FENCES,
  MAX_CHART_POINTS: () => MAX_CHART_POINTS,
  MermaidBlock: () => MermaidBlock,
  diagramLabelsFrom: () => diagramLabelsFrom,
  parseChart3dSpec: () => parseChart3dSpec,
  parseChartSpec: () => parseChartSpec,
  withDiagramLabels: () => withDiagramLabels
});
module.exports = __toCommonJS(diagrams_exports);

// src/diagrams/fences.ts
var import_react6 = require("react");

// src/diagrams/Chart3DBlock.tsx
var import_react3 = require("react");

// src/diagrams/chart3dScene.ts
function extentOf(spec) {
  let min = Infinity;
  let max = -Infinity;
  for (const row of spec.data) for (const v of row) {
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  return min === max ? { min: min - 1, max: max + 1 } : { min, max };
}
function buildChart3dScene(THREE, spec, colors) {
  const group = new THREE.Group();
  const norm = (v, lo, hi) => (v - lo) / (hi - lo || 1) * 2 - 1;
  const mat = (opts = {}) => new THREE.MeshLambertMaterial({ color: new THREE.Color(colors.series), ...opts });
  if (spec.type === "scatter3d") {
    const ex = [0, 1, 2].map((k) => {
      const vals = spec.data.map((p) => p[k]);
      return { lo: Math.min(...vals), hi: Math.max(...vals) };
    });
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), mat(), spec.data.length);
    const m = new THREE.Matrix4();
    spec.data.forEach((p, i) => {
      m.setPosition(norm(p[0], ex[0].lo, ex[0].hi), norm(p[2], ex[2].lo, ex[2].hi), norm(p[1], ex[1].lo, ex[1].hi));
      mesh.setMatrixAt(i, m);
    });
    group.add(mesh);
  } else {
    const rows = spec.data.length;
    const cols = spec.data[0].length;
    const { min, max } = extentOf(spec);
    const lo = Math.min(0, min);
    const height = (v) => (v - lo) / (max - lo || 1) * 2;
    const px = (c) => cols === 1 ? 0 : c / (cols - 1) * 2 - 1;
    const pz = (r) => rows === 1 ? 0 : r / (rows - 1) * 2 - 1;
    if (spec.type === "bar3d") {
      const w = Math.min(2 / cols, 2 / rows) * 0.7;
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(), rows * cols);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      const pos = new THREE.Vector3();
      let i = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const h = Math.max(0.01, height(spec.data[r][c]));
          pos.set(px(c), -1 + h / 2, pz(r));
          scale.set(w, h, w);
          m.compose(pos, q, scale);
          mesh.setMatrixAt(i++, m);
        }
      }
      group.add(mesh);
    } else {
      const positions = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) positions.push(px(c), -1 + height(spec.data[r][c]), pz(r));
      const index = [];
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const a = r * cols + c;
          index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry, mat({ side: THREE.DoubleSide })));
      group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(colors.axis), wireframe: true, transparent: true, opacity: 0.35 })));
    }
  }
  const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2, 2, 2)), new THREE.LineBasicMaterial({ color: new THREE.Color(colors.axis), transparent: true, opacity: 0.5 }));
  group.add(box);
  return group;
}
function disposeGroup(group) {
  group.traverse((o) => {
    const obj = o;
    obj.geometry?.dispose?.();
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    mats.forEach((m) => m.dispose?.());
    obj.dispose?.();
  });
}

// ../agent-loop/src/runNarration.ts
var NARRATION_OPENER = new RegExp(
  "^(?:(?:now|next|first|then|so|okay|ok|alright|actually|great|good|perfect|but|and|also|finally)[,!.]?\\s+)*(?:let me|let's|i(?:'ll| will| need to| should| want to| am going to|'m going to| think| see| can see| notice| ran)\\b|looking (?:at|back|for)\\b|checking\\b|now the\\b|that was expected\\b)",
  "i"
);

// ../agent-loop/src/taskClosedState.ts
var ARCHIVED_TASK_STATUS = "archived";
var TASK_CLOSED_STATUSES = ["done", "cancelled", "canceled", "completed", ARCHIVED_TASK_STATUS];
var CLOSED = new Set(TASK_CLOSED_STATUSES);
var TASK_CANCELLED_STATUSES = ["cancelled", "canceled"];
var CANCELLED = new Set(TASK_CANCELLED_STATUSES);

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

// ../agent-loop/src/reasoning.ts
var REASONING_TAG = "think(?:ing)?|thought|antthinking|scratchpad|reasoning";
var QUICK_TAG_RE = new RegExp(`<\\s*/?\\s*(?:${REASONING_TAG}|final)\\b`, "i");
var REASONING_TAG_RE = new RegExp(`<\\s*(/?)\\s*(?:${REASONING_TAG})\\b[^<>]*>`, "gi");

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

// src/diagrams/DiagramCard.tsx
var import_react = require("react");

// src/diagrams/labels.ts
var DEFAULT_DIAGRAM_LABELS = {
  showSource: "Show source",
  hideSource: "Hide source",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Copy failed",
  rendering: "Rendering diagram\u2026",
  kindDiagram: "Diagram",
  kindChart: "Chart",
  kindChart3d: "3D chart",
  dragToRotate: "Drag to rotate",
  noWebgl: "3D view is unavailable here \u2014 showing the data as a table.",
  renderFailed: "Could not draw this block",
  invalidDiagram: "Invalid diagram"
};
function diagramLabelsFrom(lookup) {
  const out = { ...DEFAULT_DIAGRAM_LABELS };
  for (const field of Object.keys(out)) {
    const value = lookup(field);
    if (value) out[field] = value;
  }
  return out;
}
function resolveDiagramLabels(overrides) {
  return overrides ? { ...DEFAULT_DIAGRAM_LABELS, ...overrides } : DEFAULT_DIAGRAM_LABELS;
}

// src/diagrams/DiagramCard.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function useCopy(text) {
  const [state, setState] = (0, import_react.useState)("idle");
  const flash = (0, import_react.useCallback)((next) => {
    setState(next);
    setTimeout(() => setState("idle"), 1500);
  }, []);
  const copy = (0, import_react.useCallback)(() => {
    const clipboard = navigator.clipboard;
    if (!clipboard) {
      console.warn("[brain-ui] diagram copy failed: the clipboard is unavailable");
      flash("failed");
      return;
    }
    void clipboard.writeText(text).then(
      () => flash("copied"),
      (error) => {
        console.warn("[brain-ui] diagram copy failed", error);
        flash("failed");
      }
    );
  }, [text, flash]);
  return [state, copy];
}
function SourceBlock({ code }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "bf-md__code", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: code }) }) });
}
function FenceFallback({ code, error, labels = DEFAULT_DIAGRAM_LABELS }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "bf-diagram bf-diagram--failed", role: "group", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "bf-diagram__error", role: "alert", children: [
      labels.renderFailed,
      ": ",
      error
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SourceBlock, { code })
  ] });
}
function DiagramCard({
  kind,
  title,
  code,
  labels,
  children
}) {
  const [showSource, setShowSource] = (0, import_react.useState)(false);
  const [copyState, copy] = useCopy(code);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("figure", { className: "bf-diagram", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("figcaption", { className: "bf-diagram__head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "bf-diagram__title", children: title ?? kind }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "bf-diagram__kind", children: kind }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "bf-diagram__actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "bf-md__code-btn", "aria-expanded": showSource, onClick: () => setShowSource((v) => !v), children: showSource ? labels.hideSource : labels.showSource }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "bf-md__code-btn", onClick: copy, children: copyState === "copied" ? labels.copied : copyState === "failed" ? labels.copyFailed : labels.copy })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "bf-diagram__body", children }),
    showSource && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SourceBlock, { code })
  ] });
}

// src/diagrams/hostTheme.ts
var import_react2 = require("react");
function detectHostTheme() {
  if (typeof document === "undefined") return "light";
  const body = document.body?.classList;
  if (body) {
    if (body.contains("vscode-light") || body.contains("vscode-high-contrast-light")) return "light";
    if (body.contains("vscode-dark") || body.contains("vscode-high-contrast")) return "dark";
  }
  const declared = document.documentElement.dataset.theme;
  if (declared === "light") return "light";
  if (declared === "dark") return "dark";
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function useHostTheme() {
  const [theme, setTheme] = (0, import_react2.useState)(detectHostTheme);
  (0, import_react2.useEffect)(() => {
    const sync = () => setTheme(detectHostTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    if (document.body) observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    const media = typeof window !== "undefined" ? window.matchMedia?.("(prefers-color-scheme: dark)") : void 0;
    media?.addEventListener?.("change", sync);
    return () => {
      observer.disconnect();
      media?.removeEventListener?.("change", sync);
    };
  }, []);
  return theme;
}
function resolveCssColor(host, expression, fallback) {
  if (typeof document === "undefined") return fallback;
  const probe = document.createElement("span");
  probe.style.color = fallback;
  probe.style.color = expression;
  probe.style.display = "none";
  host.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  host.removeChild(probe);
  return resolved && resolved !== "" ? resolved : fallback;
}

// src/diagrams/loaders.ts
var loadMermaid = async () => (await import("mermaid")).default;
var loadThree = () => import("three");

// src/diagrams/webglProbe.ts
var cached = null;
function webglAvailable() {
  if (cached !== null) return cached;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    cached = !!gl;
    gl?.getExtension?.("WEBGL_lose_context")?.loseContext?.();
  } catch (error) {
    console.warn("[brain-ui] WebGL probe failed; showing the data as a table", error);
    cached = false;
  }
  return cached;
}

// src/diagrams/Chart3DBlock.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function DataTable({ spec }) {
  const head = spec.type === "scatter3d" ? [spec.x ?? "x", spec.y ?? "y", spec.z ?? "z"] : ["#", ...spec.data[0].map((_, i) => String(i + 1))];
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "bf-chart3d__table", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("table", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tr", { children: head.map((h, i) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { children: h }, i)) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tbody", { children: spec.data.map((row, r) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("tr", { children: [
      spec.type === "scatter3d" ? null : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { children: r + 1 }),
      row.map((v, c) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { children: v }, c))
    ] }, r)) })
  ] }) });
}
function Chart3DBlock({ code, labels, loadThree: loadThree2 = loadThree }) {
  const lab = (0, import_react3.useMemo)(() => resolveDiagramLabels(labels), [labels]);
  const parsed = (0, import_react3.useMemo)(() => parseChart3dSpec(code), [code]);
  const theme = useHostTheme();
  const hostRef = (0, import_react3.useRef)(null);
  const [view, setView] = (0, import_react3.useState)({ kind: "loading" });
  const [viewFor, setViewFor] = (0, import_react3.useState)(parsed);
  if (viewFor !== parsed) {
    setViewFor(parsed);
    setView({ kind: "loading" });
  }
  (0, import_react3.useEffect)(() => {
    if (!parsed.ok) return;
    const host = hostRef.current;
    if (!host) return;
    if (!webglAvailable()) {
      setView({ kind: "nowebgl" });
      return;
    }
    let cancelled = false;
    let cleanup = () => {
    };
    (async () => {
      let created;
      let createdScene;
      try {
        const THREE = await loadThree2();
        if (cancelled) return;
        const colors = {
          series: resolveCssColor(host, "var(--bf-chart-1, var(--vscode-charts-blue, #3b82f6))", "#3b82f6"),
          axis: resolveCssColor(host, "var(--bf-text-muted, #8a8a8a)", "#8a8a8a")
        };
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        created = renderer;
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        const scene = new THREE.Scene();
        createdScene = scene;
        scene.add(new THREE.AmbientLight(16777215, 1.2));
        const light = new THREE.DirectionalLight(16777215, 2);
        light.position.set(2, 4, 3);
        scene.add(light);
        const group = buildChart3dScene(THREE, parsed.spec, colors);
        scene.add(group);
        const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
        const canvas = renderer.domElement;
        canvas.style.display = "block";
        canvas.style.touchAction = "none";
        host.appendChild(canvas);
        let yaw = 0.7;
        let pitch = 0.5;
        const draw = () => {
          camera.position.set(Math.sin(yaw) * Math.cos(pitch) * 6, Math.sin(pitch) * 6, Math.cos(yaw) * Math.cos(pitch) * 6);
          camera.lookAt(0, 0, 0);
          renderer.render(scene, camera);
        };
        const size = () => {
          const w = Math.max(120, host.clientWidth || 360);
          const h = Math.min(320, Math.max(200, Math.round(w * 0.7)));
          renderer.setSize(w, h, true);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          draw();
        };
        size();
        let drag = null;
        const rotate = (dx, dy) => {
          yaw -= dx * 0.01;
          pitch = Math.max(-1.4, Math.min(1.4, pitch + dy * 0.01));
          draw();
        };
        const down = (e) => {
          drag = { x: e.clientX, y: e.clientY };
          canvas.setPointerCapture?.(e.pointerId);
        };
        const move = (e) => {
          if (!drag) return;
          rotate(e.clientX - drag.x, e.clientY - drag.y);
          drag = { x: e.clientX, y: e.clientY };
        };
        const up = () => {
          drag = null;
        };
        const key = (e) => {
          const step = 12;
          const d = e.key === "ArrowLeft" ? [-step, 0] : e.key === "ArrowRight" ? [step, 0] : e.key === "ArrowUp" ? [0, -step] : e.key === "ArrowDown" ? [0, step] : null;
          if (!d) return;
          e.preventDefault();
          rotate(d[0], d[1]);
        };
        canvas.addEventListener("pointerdown", down);
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener("pointerup", up);
        canvas.addEventListener("pointercancel", up);
        canvas.tabIndex = 0;
        canvas.addEventListener("keydown", key);
        const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(size);
        ro?.observe(host);
        cleanup = () => {
          ro?.disconnect();
          canvas.removeEventListener("pointerdown", down);
          canvas.removeEventListener("pointermove", move);
          canvas.removeEventListener("pointerup", up);
          canvas.removeEventListener("pointercancel", up);
          canvas.removeEventListener("keydown", key);
          disposeGroup(scene);
          renderer.dispose();
          renderer.forceContextLoss?.();
          canvas.remove();
        };
        setView({ kind: "ready" });
      } catch (e) {
        console.error("[chart3d] the scene could not be drawn:", e);
        try {
          if (createdScene) disposeGroup(createdScene);
          created?.dispose();
          created?.forceContextLoss?.();
          created?.domElement.remove();
        } catch (releaseError) {
          console.error("[chart3d] releasing the renderer after a failed draw also failed:", releaseError);
        }
        if (!cancelled) setView({ kind: "failed", error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
      }
    })();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [parsed, loadThree2, theme]);
  if (!parsed.ok) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(FenceFallback, { code, error: parsed.error, labels: lab });
  if (view.kind === "failed") return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(FenceFallback, { code, error: view.error, labels: lab });
  const spec = parsed.spec;
  const axes = [spec.x && `x: ${spec.x}`, spec.y && `y: ${spec.y}`, spec.z && `z: ${spec.z}`].filter(Boolean).join(" \xB7 ");
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(DiagramCard, { kind: lab.kindChart3d, title: spec.title, code, labels: lab, children: view.kind === "nowebgl" ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "bf-diagram__loading", children: lab.noWebgl }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(DataTable, { spec })
  ] }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { role: "img", "aria-label": spec.title ?? lab.kindChart3d, className: "bf-chart3d", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { ref: hostRef, className: "bf-chart3d__stage" }),
    view.kind === "loading" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "bf-diagram__loading", children: lab.rendering }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "bf-chart3d__hint", children: [axes, lab.dragToRotate].filter(Boolean).join(" \u2014 ") })
  ] }) });
}

// src/diagrams/ChartBlock.tsx
var import_react4 = require("react");

// src/diagrams/chartLayout.ts
function niceTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) return [min];
  const span = max - min;
  const rough = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const first = Math.ceil(min / step) * step;
  const ticks = [];
  for (let v = first; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}
function formatTick(value) {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${+(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${+(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e4) return `${+(value / 1e3).toFixed(1)}k`;
  return `${+value.toFixed(2)}`;
}
function linearScale(d0, d1, r0, r1) {
  const span = d1 - d0;
  return (v) => span === 0 ? (r0 + r1) / 2 : r0 + (v - d0) / span * (r1 - r0);
}
function seriesPoints(data) {
  return data.map((d, i) => Array.isArray(d) ? { x: d[0], y: d[1] } : { x: i, y: d });
}
function yDomain(spec) {
  let min = Infinity;
  let max = -Infinity;
  for (const s of spec.series) for (const p of seriesPoints(s.data)) {
    min = Math.min(min, p.y);
    max = Math.max(max, p.y);
  }
  if (spec.type === "bar" || spec.type === "area") {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const ticks = niceTicks(min, max);
  return { min: Math.min(min, ticks[0] ?? min), max: Math.max(max, ticks[ticks.length - 1] ?? max) };
}
function xDomain(spec) {
  let min = Infinity;
  let max = -Infinity;
  for (const s of spec.series) for (const p of seriesPoints(s.data)) {
    min = Math.min(min, p.x);
    max = Math.max(max, p.x);
  }
  if (min === max) {
    min -= 1;
    max += 1;
  }
  return { min, max };
}
function pieSlices(values, cx, cy, r) {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const slices = [];
  let angle = -Math.PI / 2;
  values.forEach((value, index) => {
    if (value <= 0) return;
    const fraction = value / total;
    if (fraction >= 0.9999) {
      slices.push({ index, fraction: 1, path: `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z` });
      return;
    }
    const end = angle + fraction * Math.PI * 2;
    const large = fraction > 0.5 ? 1 : 0;
    const p = (a) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
    slices.push({ index, fraction, path: `M ${cx} ${cy} L ${p(angle)} A ${r} ${r} 0 ${large} 1 ${p(end)} Z` });
    angle = end;
  });
  return slices;
}

// src/diagrams/ChartBlock.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var SERIES_COLORS = [
  "var(--bf-chart-1, var(--vscode-charts-blue, #3b82f6))",
  "var(--bf-chart-2, var(--vscode-charts-orange, #f59e0b))",
  "var(--bf-chart-3, var(--vscode-charts-green, #22a06b))",
  "var(--bf-chart-4, var(--vscode-charts-purple, #8b5cf6))",
  "var(--bf-chart-5, var(--vscode-charts-red, #e5534b))",
  "var(--bf-chart-6, var(--vscode-charts-yellow, #ca9a04))"
];
var seriesColor = (i) => SERIES_COLORS[i % SERIES_COLORS.length];
var DEFAULT_WIDTH = 480;
var M = { top: 10, right: 12, bottom: 34, left: 46 };
function useWidth() {
  const ref = (0, import_react4.useRef)(null);
  const [width, setWidth] = (0, import_react4.useState)(0);
  (0, import_react4.useEffect)(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width || DEFAULT_WIDTH];
}
var TEXT = { fill: "var(--bf-text-muted, #8a8a8a)", fontSize: 10 };
function Axes({ spec, w, h, yTicks, ys, xLabels }) {
  const every = Math.max(1, Math.ceil(xLabels.length / Math.max(1, Math.floor((w - M.left - M.right) / 56))));
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("g", { children: [
    yTicks.map((t) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("g", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("line", { x1: M.left, x2: w - M.right, y1: ys(t), y2: ys(t), style: { stroke: "var(--bf-border, rgba(128,128,128,0.3))" }, strokeWidth: 1 }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("text", { x: M.left - 6, y: ys(t), textAnchor: "end", dominantBaseline: "middle", style: TEXT, children: formatTick(t) })
    ] }, t)),
    xLabels.filter((_, i) => i % every === 0).map((l) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("text", { x: l.x, y: h - M.bottom + 14, textAnchor: "middle", style: TEXT, children: l.text.length > 12 ? `${l.text.slice(0, 11)}\u2026` : l.text }, `${l.x}-${l.text}`)),
    spec.x && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("text", { x: (M.left + w - M.right) / 2, y: h - 4, textAnchor: "middle", style: TEXT, children: spec.x }),
    spec.y && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("text", { transform: `translate(11 ${(M.top + h - M.bottom) / 2}) rotate(-90)`, textAnchor: "middle", style: TEXT, children: spec.y })
  ] });
}
function Cartesian({ spec, w, h }) {
  const yd = yDomain(spec);
  const yTicks = niceTicks(yd.min, yd.max);
  const ys = linearScale(yd.min, yd.max, h - M.bottom, M.top);
  const innerW = w - M.left - M.right;
  const count = Math.max(...spec.series.map((s) => s.data.length));
  const catLabel = (i) => spec.categories?.[i] ?? String(i + 1);
  if (spec.type === "bar") {
    const band = innerW / count;
    const barW = Math.max(2, band * 0.7 / spec.series.length);
    const xLabels2 = Array.from({ length: count }, (_, i) => ({ x: M.left + band * (i + 0.5), text: catLabel(i) }));
    const zero = ys(Math.max(yd.min, Math.min(0, yd.max)));
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Axes, { spec, w, h, yTicks, ys, xLabels: xLabels2 }),
      spec.series.map((s, si) => seriesPoints(s.data).map((p, i) => {
        const x = M.left + band * i + band * 0.15 + barW * si;
        const y = ys(p.y);
        return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("rect", { "data-mark": "bar", x, y: Math.min(y, zero), width: barW, height: Math.abs(zero - y), style: { fill: seriesColor(si) }, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("title", { children: `${s.name} \xB7 ${catLabel(i)}: ${p.y}` }) }, `${si}-${i}`);
      }))
    ] });
  }
  const pairs = spec.series.some((s) => Array.isArray(s.data[0]));
  const xd = pairs || spec.type === "scatter" ? xDomain(spec) : { min: 0, max: Math.max(1, count - 1) };
  const xs = linearScale(xd.min, xd.max, M.left + 6, w - M.right - 6);
  const xTicks = pairs || spec.type === "scatter" ? niceTicks(xd.min, xd.max) : Array.from({ length: count }, (_, i) => i);
  const xLabels = xTicks.map((t) => ({ x: xs(t), text: pairs || spec.type === "scatter" ? formatTick(t) : catLabel(t) }));
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Axes, { spec, w, h, yTicks, ys, xLabels }),
    spec.series.map((s, si) => {
      const pts = seriesPoints(s.data).map((p) => ({ x: xs(p.x), y: ys(p.y) }));
      const line = pts.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" ");
      const base = ys(Math.max(yd.min, Math.min(0, yd.max)));
      return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("g", { children: [
        spec.type === "area" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: `${line} L ${pts[pts.length - 1].x} ${base} L ${pts[0].x} ${base} Z`, style: { fill: seriesColor(si), opacity: 0.22 } }),
        spec.type !== "scatter" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: line, fill: "none", strokeWidth: 2, style: { stroke: seriesColor(si) } }),
        pts.map((p, i) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("circle", { "data-mark": spec.type, cx: p.x, cy: p.y, r: spec.type === "scatter" ? 3.5 : 2.5, style: { fill: seriesColor(si) } }, i))
      ] }, si);
    })
  ] });
}
function Pie({ spec, w, h }) {
  const values = spec.series[0].data;
  const r = Math.min(w, h) / 2 - 8;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(import_jsx_runtime3.Fragment, { children: pieSlices(values, w / 2, h / 2, r).map((s) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { "data-mark": "slice", d: s.path, strokeWidth: 1, style: { fill: seriesColor(s.index), stroke: "var(--bf-surface, #1e1e1e)" }, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("title", { children: `${spec.categories?.[s.index] ?? s.index + 1}: ${values[s.index]} (${Math.round(s.fraction * 100)}%)` }) }, s.index)) });
}
function Legend({ spec }) {
  const items = spec.type === "pie" ? spec.series[0].data.map((_, i) => spec.categories?.[i] ?? String(i + 1)) : spec.series.length > 1 ? spec.series.map((s) => s.name) : [];
  if (!items.length) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "bf-chart__legend", children: items.map((name, i) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("li", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "bf-chart__swatch", style: { background: seriesColor(i) } }),
    name
  ] }, `${i}-${name}`)) });
}
function ChartBlock({ code, labels }) {
  const lab = (0, import_react4.useMemo)(() => resolveDiagramLabels(labels), [labels]);
  const parsed = (0, import_react4.useMemo)(() => parseChartSpec(code), [code]);
  const [ref, width] = useWidth();
  if (!parsed.ok) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(FenceFallback, { code, error: parsed.error, labels: lab });
  const spec = parsed.spec;
  const height = spec.type === "pie" ? Math.min(240, Math.max(160, width * 0.6)) : Math.min(320, Math.max(180, width * 0.6));
  const aria = spec.title ?? lab.kindChart;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(DiagramCard, { kind: lab.kindChart, title: spec.title, code, labels: lab, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { ref, className: "bf-chart", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { role: "img", "aria-label": aria, width: "100%", viewBox: `0 0 ${width} ${height}`, style: { display: "block", maxWidth: "100%" }, children: spec.type === "pie" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Pie, { spec, w: width, h: height }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Cartesian, { spec, w: width, h: height }) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Legend, { spec })
  ] }) });
}

// src/diagrams/MermaidBlock.tsx
var import_react5 = require("react");
var import_jsx_runtime4 = require("react/jsx-runtime");
function MermaidBlock({ code, labels, loadMermaid: loadMermaid2 = loadMermaid }) {
  const lab = (0, import_react5.useMemo)(() => resolveDiagramLabels(labels), [labels]);
  const reactId = (0, import_react5.useId)();
  const theme = useHostTheme();
  const [svg, setSvg] = (0, import_react5.useState)(null);
  const [error, setError] = (0, import_react5.useState)(null);
  (0, import_react5.useEffect)(() => {
    let cancelled = false;
    const id = `mermaid-${reactId.replace(/[^a-zA-Z0-9]/g, "")}`;
    (async () => {
      try {
        const mermaid = await loadMermaid2();
        mermaid.initialize({ startOnLoad: false, theme: theme === "dark" ? "dark" : "default", securityLevel: "strict" });
        const { svg: out } = await mermaid.render(id, code);
        if (!cancelled) {
          setSvg(out);
          setError(null);
        }
      } catch (e) {
        if (typeof document !== "undefined") document.getElementById(`d${id}`)?.remove();
        if (!cancelled) setError((e instanceof Error ? e.message : String(e)).split("\n")[0] || lab.invalidDiagram);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, reactId, theme, loadMermaid2]);
  if (error !== null) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(FenceFallback, { code, error, labels: lab });
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(DiagramCard, { kind: lab.kindDiagram, code, labels: lab, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
    "div",
    {
      className: "mermaid-diagram bf-diagram__mermaid",
      dangerouslySetInnerHTML: svg ? { __html: svg } : void 0,
      children: svg ? void 0 : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "bf-diagram__loading", children: lab.rendering })
    }
  ) });
}

// src/diagrams/fences.ts
var DIAGRAM_FENCES = {
  mermaid: MermaidBlock,
  chart: ChartBlock,
  chart3d: Chart3DBlock
};
function withDiagramLabels(fences, labels) {
  const out = {};
  for (const [lang, Component] of Object.entries(fences)) {
    const Bound = (props) => (0, import_react6.createElement)(Component, { ...props, labels: { ...labels, ...props.labels } });
    Bound.displayName = `Fence(${lang})`;
    out[lang] = Bound;
  }
  return out;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  CHART3D_TYPES,
  CHART_FENCE_GUIDE,
  CHART_TYPES,
  Chart3DBlock,
  ChartBlock,
  DEFAULT_DIAGRAM_LABELS,
  DIAGRAM_FENCES,
  MAX_CHART_POINTS,
  MermaidBlock,
  diagramLabelsFrom,
  parseChart3dSpec,
  parseChartSpec,
  withDiagramLabels
});
//# sourceMappingURL=diagrams.cjs.map