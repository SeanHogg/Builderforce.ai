/**
 * Localized copy for the PreFetch gate (docs/done/2026-11.md, deterministic-first PreFetch archive): each
 * registry row's `labelKey` (`prefetch.action.<id>` — the confirm chip, the answer row and
 * the trace say which action ran), the gate's routes (`prefetch.route.<route>`, the
 * `prefetch.decision` trace step) and the chips' own copy (`prefetch.chip.<field>` —
 * brain-ui's `PrefetchChipLabels` fields, plus each answer chip's `labelKey`). Translated
 * through `vscode.l10n` and merged into the panel's label bundle like every other string.
 */

import { webviewLabels } from "../shared/webviewLabels";

export const prefetchLabels = webviewLabels({
  "prefetch.decision": "PreFetch gate",
  "prefetch.action.symbols.where-defined": "Symbol lookup",
  "prefetch.action.context.pre-search": "Workspace pre-search",
  "prefetch.action.memory.answer": "Project memory",
  "prefetch.action.diag.typecheck": "Type check",
  "prefetch.action.lint.check": "Lint check",
  "prefetch.action.lint.fix": "Lint auto-fix",
  "prefetch.action.dup.check": "Duplicate code",
  "prefetch.action.deps.cycles": "Import cycles",
  "prefetch.action.deadcode.check": "Unused code",
  "prefetch.action.arch.boundaries": "Layer boundaries",
  "prefetch.action.deps.audit": "Dependency audit",
  "prefetch.action.secrets.scan": "Secrets scan",
  "prefetch.action.tests.related": "Related tests",
  "prefetch.action.scaffold.plop": "Plop generator",
  "prefetch.action.scaffold.hygen": "Hygen generator",
  "prefetch.action.scaffold.template": "Starter scaffold",
  "prefetch.action.codegen.openapi": "OpenAPI client generation",
  "prefetch.action.codegen.prisma": "Prisma client generation",
  "prefetch.action.codegen.graphql": "GraphQL code generation",
  "prefetch.action.codemod.pattern": "Codemod (ast-grep)",
  "prefetch.action.format.apply": "Format code",
  "prefetch.action.knowledge.review-dir": "Folder review",
  "prefetch.action.knowledge.graph": "Knowledge graph",
  "prefetch.action.knowledge.ask": "Knowledge lookup",
  "prefetch.route.answer": "Answered without a model",
  "prefetch.route.prefetch": "Facts gathered before the model",
  "prefetch.route.llm": "Sent to the model",
  "prefetch.chip.confirmPrompt": "Run {action}? It changes files in your workspace.",
  "prefetch.chip.confirm": "Run",
  "prefetch.chip.dismiss": "Dismiss",
  "prefetch.chip.aria": "Confirm a workspace change",
  "prefetch.chip.answeredBy": "Answered by {action} — no model was called",
  "prefetch.chip.answeredHint": "A deterministic tool answered this request directly, so no model ran.",
  "prefetch.chip.nextSteps": "Next steps",
  "prefetch.chip.openInGraph": "Open in graph",
});
