#!/usr/bin/env node
/**
 * Root-closure ratchet: how much of `src/` the root layout statically imports.
 *
 * Every module reachable from `app/layout.tsx` through STATIC imports is parsed
 * on every first paint of every route — the task board, the whole API client,
 * the marketing content module, whether or not the page uses them. `dynamic()`
 * and `import()` cut an edge out of that closure; this guard makes sure nobody
 * quietly wires one back in.
 *
 * Walks `import … from '…'` and `export … from '…'` statements (type-only
 * imports excluded — they never bundle) starting at the root layout, resolving
 * `@/` and relative specifiers inside `src/`. Package imports are leaves.
 *
 *   node scripts/check-root-closure.mjs            # verify
 *   node scripts/check-root-closure.mjs --update   # re-baseline after cutting edges
 *
 * ── WHAT IS RATCHETED: THE FILE SET, BY NAME ─────────────────────────────────
 * `.root-closure-baseline.json` holds the sorted list of modules in the closure.
 * A module that appears in the closure and not in that list fails, by name; a
 * module that leaves fails as slack, the way every other `ratchetSet` guard in
 * this repo does. LINES are printed and not ratcheted.
 *
 * It used to ratchet two COUNTS, `{files, lines}`, both required to match
 * EXACTLY. That made the guard fire on things it does not care about and cannot
 * be fixed by the person who tripped it:
 *
 *   - `i18n/messages/en.json` is in the closure and is 28k of its 90k lines, so
 *     the house rule that every UI change ships its five catalogs in the same
 *     pass moved the line count on nearly every frontend commit.
 *   - Adding or deleting a COMMENT in any of 313 modules moved it too — see the
 *     "487 → 310" entry below, which had to explain fourteen lines of comment
 *     inside `lib/rbac.ts` and concluded, correctly, that "a raise this guard
 *     cares about is a new FILE, and there is none".
 *   - With several sessions writing this repo at once, a baseline measured
 *     before a commit was stale by the time the commit was made. That is not
 *     hypothetical: the 2026-09-07 `Deploy frontend` run failed on
 *     `312/90418` vs `312/90425` — the SAME 312 files, seven lines of somebody
 *     else's catalog additions — and the deploy was red for a change no part of
 *     which touched the import graph.
 *
 * A set is also STRICTER than the count it replaces, which is the point: swapping
 * one module in the closure for another of the same size used to pass, and now
 * names both. Nothing about "don't wire a new module into every first paint"
 * got easier; only the noise around it went away.
 *
 * Deliberate raises, so a name in the baseline always has an argument:
 *   +1 file (2026-12-19, board header tools in the app TopBar) — `components/shell/BoardHeaderSlot.ts`
 *     (3 lines, imports only `react`'s `createContext`). `AppShell` provides it so the board/World header
 *     tools portal into the TopBar instead of drawing a second header row. A context the always-mounted
 *     shell provides cannot be `next/dynamic`-loaded, so the edge is load-bearing and the weight is nil.
 *   ±0 files (2026-12-15, /studio folded into the canvas) — `lib/studio/studioHost.ts` RENAMED to
 *     `lib/canvas/canvasHost.ts` (the one `CANVAS_ROUTE` constant and the canvas's addresses). Same
 *     module, same leaf import (`@builderforce/local-first`); `canvasLens.ts` now imports it for the
 *     base route instead of spelling `/create` itself, and it no longer imports `canvasLens`.
 *   +3 files (2026-12-08, zero-cost code-health pass 1938bdb9d) — `lib/usePlanName.ts` (17 lines,
 *     imports only next-intl), `lib/upgradeHref.ts` (10 lines, no imports) and `lib/usePlanSummary.ts`
 *     (57 lines, imports only those two plus `useConsumption`, already in the closure). They REPLACE
 *     copies that lived inline in always-mounted shell chrome: `CommandPalette` (rendered by `Sidebar`)
 *     had its own `PLAN_LABEL` map, and `UsageMeter` (rendered by `RailBottom` on every app route)
 *     read the plan separately. They are hooks, which cannot be `next/dynamic`-loaded, and their
 *     consumers render on first paint — so the edge is load-bearing and the files are the
 *     consolidated single copy, not new weight.
 *   +1 file (2026-12-04, Studio header project switcher) — `components/navigation/useRecentBoards.ts`,
 *     the session loader moved OUT of `SessionList` (already in the closure) so the switcher reads the
 *     same list. A move, not new weight: it imports only what `SessionList` already imported.
 *   +17 files (2026-12-03, unified Studio + Canvas shell) — the navigation rail and top-bar arc
 *     (`components/navigation/{RailTop,RailBottom,TopBarArc,NavCollapseToggle,useNewCanvas,
 *     useLeaveBoardGuard}`) that `Sidebar` and `TopBar` render on EVERY app route, plus the
 *     small leaves they need (`ui/SegmentedControl`, `usePanelAnchor`, `usePanelGrip`,
 *     `lib/{commandPalette,escapeLayers,panelGeometry,shortcutLabel,useStageNavigate,workspaceViews}`,
 *     `lib/canvas/panelDockLink`). The shell chrome is what first paint draws, so lazy-loading it
 *     would hold navigation behind a chunk. The expensive part was cut instead: the first version
 *     of the change also pulled 32 modules of the local-first board stack
 *     (`domains/canvas/*`, `lib/localFirst/*`, `lib/office/*`, `lib/specObjects`) through
 *     `CanvasTopBarActions` → `StudioSyncStatus` (now `CanvasSyncStatus`). `TopBar` now
 *     loads `CanvasTopBarActions` with `next/dynamic` (it renders nothing without a board).
 *   +2 files (2026-11-28, standalone device work surface) — `components/LocalWorkShellBoundary.tsx`
 *     (10 lines) and `lib/localFirst/localWorkRoute.ts` (13 lines, imports only `i18n/config`,
 *     already in the closure). The boundary decides WHICH shell wraps every route, so it is
 *     load-bearing for the shell itself: lazy-loading it would hold every page's hydration
 *     behind an extra chunk to save 23 lines. `lib/canvas/legacyCreationRoute.ts` stays OUT —
 *     `ActivityTracker` imports it lazily inside the effect that needs it.
 *   +1 file (Studio local-first) — `domains/canvas/domain/boardSnapshot.ts` holds the
 *     snapshot parsing and shaping moved out of `localCanvasStore.ts`. Shell callers
 *     still read local board data synchronously, and the import keeps that existing path.
 *   +1 / -8 files (2026-11-21, Worker size) — `components/legal/LazyLegalDocPreview.tsx`
 *     (~5 lines of code: one `next/dynamic(..., { ssr: false })`). It REPLACES the static
 *     edge `LegalDocModal`/`OnboardingGate` → `admin/LegalDocPreview` → `DocumentMarkdown` →
 *     `markdownRender` → `markdownPipeline` (unified, remark/rehype, KaTeX, parse5), and the
 *     same pass made `components/brain/McpExtensionsBridge.tsx` (→ `runtimeToolRoute.ts`)
 *     async in ConditionalAppShell. Net: the closure LOST seven files. The edge build inlines
 *     every `import()` (Next compiles edge entries with `asyncChunks: false`), so this file's
 *     static edges are what every route function of the Cloudflare Worker carries — those
 *     two cuts were most of the bundle's headroom (scripts/check-worker-size.mjs).
 *   +1 file (2026-11-18, Brain runtime tools route to the run target) —
 *     `lib/runTarget/runtimeTools/runtimeToolRoute.ts` (~30 lines, imports only the
 *     `@builderforce/creation-canvas-contract` package ROOT — not a leaf entry point — which
 *     is fine because that root is already in the first-paint closure through modules already
 *     here (`lib/builderforceApi.ts`, `lib/brain/messageExport.ts`, `domains/canvas/domain/canvasBoard.ts`),
 *     so the route adds no package code). `components/brain/McpExtensionsBridge.tsx`
 *     (already here) must hand brain-embedded a SYNCHRONOUS `localTools` router — the catalog
 *     decides per entry, at action-build time, whether a tool is answered locally — so the
 *     "is this a built-in runtime.* tool" test cannot sit behind `import()`. The router itself
 *     (`runtimeToolRouter.ts`) and the WebContainers runtime behind it load only through an
 *     `import()` inside the returned runner, so none of the run-target modules is in the closure.
 *   +1 file (2026-11-17, confirm contract split) — `components/confirmContext.ts` (~43 lines, imports
 *     only `react`). Not new first-paint work: it is the context + `useConfirm()` hook moved OUT of
 *     `components/ConfirmProvider.tsx` (already here; it re-exports everything) in f5a82a41f, so the
 *     VS Code webview can import the confirm contract without the dialog. Same code, one more file.
 *   +1 file (2026-11-08, server-safe markdown) — `lib/markdownRender.ts` (~110 lines). Not new
 *     first-paint work: `components/DocumentMarkdown.tsx` (already here, via LegalDocPreview)
 *     used to import `react-markdown`, a package leaf this guard does not count. That package
 *     imports `useState`/`useEffect` at module top level, so it cannot sit in a React Server
 *     Component graph and broke `next build` for the server-rendered tenant site
 *     (`/w/[owner]`). `markdownRender.ts` is the hook-free sync path of that same package
 *     (same unified chain, same deps, same URL hardening) — the edge swapped a leaf for a
 *     src module of the same weight, it did not add one.
 *   +3 files (2026-11-07, PRD 42 on-device translation / client-first) — each is a thin
 *     shell whose heavy deps are all behind `import()`:
 *     `components/translation/WebTranslationProvider.tsx` (~50 lines) wraps the shell in
 *       ConditionalAppShell so every string on screen can be translated; the on-device port,
 *       the cloud client (`lib/translateApi.ts`) and the dock menu (`lib/brain/dockModelMenu.ts`)
 *       load lazily, so none of them is in the closure.
 *     `lib/localFirst/useWebInferenceMode.ts` (~one hook over `webInferenceMode.ts`, already
 *       here): the provider must read the mode synchronously to decide whether the cloud
 *       fallback may be handed over at all (Local only never sends text anywhere).
 *     `lib/brain/webClientFirst.ts` (~45 lines): `builderforceApi.ts` (already here) builds the
 *       Brain persistence with a client-first host; this holds a lazy proxy, and
 *       `onDeviceTasks` / `clientFirstTasks` stay behind `import()`.
 *   +2 files (2026-10-21, Local-only socket gate) — `lib/localFirst/webRequestGate.ts`
 *     (~154 lines) and `lib/localFirst/webInferenceMode.ts` (~65 lines); every module they
 *     import (`auth`, `storage`, `apiOrigin`, `@builderforce/local-first`) is already here.
 *     `openSocket` (reconnectPolicy, already here) must refuse a Local-only content socket
 *     SYNCHRONOUSLY, before `new WebSocket` runs, and the shell's broadcast socket opens
 *     through it, so an `import()` cannot sit on that path without letting the first
 *     socket out ungated. `apiClient` reaches the same gate lazily because its path is
 *     async; `canvasAiErrors`, which arrived in the same change, was cut back out with an
 *     `import()` on the guest no-token path.
 *   +1 file (2026-10-18, panel-bridge DRY pass) — `components/insights/makePanelBrainBridge.ts`
 *     (~66 lines, imports only `react` and `@/lib/brain`, both already here). Not new
 *     first-paint work: the AI, delivery, DevEx and finance `*PanelBrainBridge` modules
 *     (all already here, mounted by ConditionalAppShell) each carried the same ~40-line
 *     `show_*_insight` action. That body moved INTO this factory, so the closure lost
 *     ~160 duplicated lines and gained one module. Lazy-loading it would delay the
 *     Brain's panel tools behind a chunk fetch for no saving.
 *   +2 files (2026-10-17, Neon load review, second pass) — `lib/polling/reconnectPolicy.ts`
 *     and `lib/polling/coalescedRefresh.ts`, both import-free beyond `pollPolicy`. They are
 *     not new first-paint work: the shell's realtime and broadcast sockets (already here)
 *     each carried their own reconnect loop with no backoff and no hidden-tab wait, and
 *     re-fetched on every `changed` frame. Those loops moved INTO these two primitives, so
 *     the shell's code is the same size, just written once.
 *   +3 files (2026-10-17, Neon load review) — not new first-paint work: the shell's
 *     attention signal (`lib/useAttention.ts`, already here via FloatingBrain and
 *     ManagerStatusIndicator) ran TWO independent loops that never paused in a hidden tab.
 *     Its loop moved into `lib/attentionPoller.ts` (~one shared poll per scope) on
 *     `hooks/useSharedPoll.ts` (the ref-counted, visibility-gated shared loop), and the
 *     hidden-tab + backoff rules that `usePolledResource`, the shared poll and the canvas
 *     workflow poll each re-implemented now live once in `lib/polling/pollPolicy.ts`
 *     (~25 lines, import-free). Lazy-loading them would delay the badge the header shows
 *     on first paint and buy back nothing.
 *   +3 files (2026-10-16, Insights) — each tiny, import-free or near it, and each answers a
 *     question the shell itself asks on first paint:
 *     `lib/safeRedirect.ts` (~36 lines): `lib/auth.ts` (already here) sanitises every
 *       post-sign-in `next=` through it — the open-redirect fix has to sit where sign-in does.
 *     `lib/analyticsConsent.ts` (~53 lines): `CookieConsentManager` (mounted by the root
 *       layout) reads and writes the analytics consent through it; the banner is first paint.
 *     `lib/replaySensitive.ts` (~16 lines, one attribute constant): `PageContainer` stamps
 *       `data-bf-replay="block"` on sensitive pages so the recorder never captures them; it
 *       must be on the markup before any recording could start, so an `import()` would race.
 *     The recorder's own gate (`ReplayLoader`) and the installed-apps rail are `dynamic()`,
 *     and `useFounderJourney` imports the realization client inside its effect.
 *   +1 file (2026-10-10, kept-board release) — `lib/canvas/boardRetention.ts` (~76 lines,
 *     pure, no imports beyond types). `ActiveCanvasContext` is mounted by the persistent shell
 *     and now bounds how many boards stay mounted, so the decision it calls is root work by
 *     construction. Lazy-loading 76 lines of arithmetic would cost more than it saves.
 *   +1 file (2026-10-10, insecure-context ids) — `lib/randomUuidPolyfill.ts` (one string
 *     constant, import-free). It is the inline `<head>` script that gives a plain-HTTP
 *     document `crypto.randomUUID`, so it has to be in the root layout and has to run
 *     before any bundle — the same reason `lib/embed/embedErrorReporter.ts` is here.
 *   +1 file (2026-10-10, one "which project?" resolution) — `lib/projectScopeResolution.ts`
 *     (~70 lines, import-free). Not new first-paint work: it is the URL/storage parsing
 *     that `ProjectScopeContext` (already here) did inline, moved out so the shell, the
 *     embed routes, the PM widgets, the tool runner and the VS Code panel rank the same
 *     sources through ONE `resolveProjectId` instead of five private copies.
 *   332 → 333 files (2026-10-08, the Studio lens) — `lib/canvasLens.ts` (~80 lines,
 *     type-only imports, so it brings nothing behind it). The shell's stage policy
 *     (`workbenchPolicy.isStageRoute`, already here) and `AppShell` ask it which lens a
 *     route presents its board through — `/create/<id>` or `/studio/<id>` — so "is this a
 *     board" and "draw the sidebar" are one answer. It decides the first paint's chrome
 *     (the Studio lens hides the rail), so an `import()` would flash the sidebar in.
 *   331 → 332 files (2026-10-04, canvas ↔ Studio links) — `lib/studio/studioHost.ts`,
 *     import-free and ~40 lines (it already ships in the middleware bundle). The
 *     Brain's `open_project` action (`lib/brain/platformActions.ts`, root-reachable)
 *     builds the canvas-app path through `canvasAppPath` instead of its own copy of
 *     `/create/build/<id>`, so the canvas and Studio links share ONE spelling.
 *   331 → 332 files (2026-10-03, one brand lockup) — `components/BrandLockup.tsx`
 *   (~70 lines). It is the mark plus the wordmark, and `MarketingHeader` — already in
 *   the closure, and the thing that renders on every marketing first paint — is one of
 *   its six callers, so there is no `import()` that would help: the header's own logo
 *   cannot arrive in a later chunk without the brand popping in after paint. It adds no
 *   first-paint WORK either; it REMOVES markup, composing `MascotIcon` (already in the
 *   closure via the mobile nav) in place of the `<Image src="/agentHost.png">` each of
 *   the six surfaces had written out by hand. The closure's line count went DOWN.
 *   Studio shipping with no mark at all, and the bar's `Studio` in the accent blue,
 *   is what a sixth hand-rolled copy buys.
 *   329 → 331 files (2026-09-16, the board in the editor panel) — `lib/viewerSession.ts`
 *   (65 lines) and `lib/tokenClaims.ts` (41 lines). No new first-paint WORK: the shell's
 *   `SessionGate` / `RoleGate` already asked `useSampleWorkspace` "is someone signed in"
 *   on every route, through `useAuth()`. That call threw wherever no `AuthProvider` is
 *   mounted (the VS Code panel), so the question moved into `useViewerSession`, which
 *   answers from the provider when there is one and from the stored tenant token when
 *   there is not — and `tokenClaims` is the ONE decoder of that token, which `apiClient`
 *   (already here) now shares instead of carrying its own copy. The gate decides what
 *   renders on the first paint, so an `import()` would flash the signed-out state.
 *   328 → 329 files (2026-09-15, database outage) — `lib/errors/serviceOutage.ts`
 *   (15 lines, one type-only import) is the ONE reading of the API's
 *   `503 database_unavailable`. `GlobalErrorHandler` and `QualityErrorReporter` are the
 *   root-level hosts that must NOT auto-report while the platform's database is out:
 *   the report is refused by the same outage, and every page's failures were being
 *   filed against it. That decision is made on the throw path of the first paint, so
 *   an `import()` would defer the very check that stops the reporting loop.
 *   `useApiErrorText` reads it too, instead of its own copy of the status+code test.
 *   326 → 328 files (2026-09-12, team board presence + role vocabulary) — two small,
 *   pure additions reached through components already in the closure, neither
 *   deferrable: `lib/canvas/boardAgents.ts` (92 lines) is read by `TeamBar`, which
 *   is on every route's shell and now orders/rings the strip by who already has a
 *   card on THIS board — first-paint work, not a chunk a reader can wait on.
 *   `lib/useRoleText.ts` (33 lines) is the ICU-select replacement for the hardcoded
 *   `['owner', 'manager', 'developer', 'viewer']` role labels `EmulationBar` used to
 *   inline; reached the same way `lib/statusTone.ts` was (an already-in-closure
 *   component picking up the shared vocabulary instead of its own English map).
 *   323 → 326 files (2026-09-12, marketing translation) — `lib/content.ts` (2,001
 *   lines, in the closure through `AppFooter` and the onboarding `RoleChoiceScreen`)
 *   is SPLIT, and only the four modules the shell actually reaches replace it:
 *   `content/brand.ts` (BRAND, MEDIA_KIT), `content/auth.ts` (the auth-panel
 *   registry), and `content/faq.ts` + `content/copy.ts` (the key helpers it uses) —
 *   ~320 lines together. Every English sentence moved into the catalogs, so the
 *   closure lost ~1,700 lines for three more names; `content/{product,compare,seo}`
 *   stay out of it.
 *
 *   320 → 323 files (2026-09-12, later the same day) — the identity split and the ONE
 *   session gate. No new first-paint WORK; code that was already here moved into files
 *   with names:
 *
 *     - `lib/auth/credentials.ts` and `lib/auth/session.ts` are `lib/auth.ts` SPLIT
 *       (884 lines, in the closure through `AuthContext`). It carried ~20 calls that run
 *       WITH a session under the transport exemption meant for the pre-session ones, so
 *       they skipped the emulation token, the locale header and the 401/402 handling —
 *       a superadmin emulating a tenant saw their OWN members. The pre-session calls
 *       (sign-in, register, the token exchange) are `auth/credentials` and keep the
 *       exemption; `auth/session` (`profileApi`) runs on `apiRequest`. `AuthContext`
 *       signs in and reads the profile on first paint, so a `dynamic()` would defer
 *       sign-in itself.
 *     - `lib/auth/members.ts` is the third part of the same split (`membersApi`, on
 *       `apiRequest`). It arrives through `InviteTeamMembers` and `RoleAssigneePicker`,
 *       both already in the closure, which used to import those calls from `lib/auth`.
 *     - `lib/useRequireSession.ts` REPLACES `lib/useRequireAuth.ts`, which left the
 *       closure in the same pass: the shell's `RequireAuth` reads the one gate instead
 *       of a second one. One name out, one in.
 *
 *   314 → 320 files (2026-09-12) — commit 99f5576ca put five new modules into the
 *   closure and failed the frontend deploy; this pass cut the one that was not
 *   load-bearing and argues the rest by name. None of them brings new first-paint WORK:
 *   each is code that was already in the closure moving into a file with a name.
 *
 *     - `components/insights/RecommendationsLens.tsx` was CUT. `AiInsightSummaries`
 *       (already in the closure via the shell's AI insight panel registry) imported
 *       `REC_SEVERITY_TONE` from it, dragging the whole lens (its reads, its dismiss
 *       flow, its cards) into every route to read three words. That map now lives in
 *       `components/insights/recSeverityTone.ts`, an 18-line leaf with type-only
 *       imports, and the lens and the summary both read it there.
 *     - `components/insights/createPanelProvider.tsx` REPLACES the drawer controller
 *       that the AI, Delivery, DevEx and Finance providers (all four already here) each
 *       carried inline. Four ~85-line copies became one factory, so the closure grew
 *       by one name and lost about 250 lines.
 *     - `lib/statusTone.ts` is the one severity/status → token mapping that the
 *       summaries' hand-mixed colours moved onto. It is imported by modules that were
 *       already in the closure.
 *     - `hooks/usePanelTask.ts` and `i18n/useErrorMessage.ts` arrive through
 *       `ReportErrorProvider`, the root-level "Report an error" host. It used to hold
 *       its own busy/error `useState` pair and an English `faultMessage` fallback;
 *       it now uses the shared task hook, whose failure text is the localized
 *       `common.actionFailed`. A `dynamic()` here would defer the one panel a visitor
 *       opens when the app has just failed, which is the worst moment to wait for a
 *       chunk.
 *     - `lib/specVerdict.ts` is a SPLIT, not an addition. `lib/specObjects.ts` was
 *       already in the closure and had crossed the 800-line architecture limit with the
 *       verdict formatter this same commit added. The formatter is its own concern and
 *       left with its own name; `specObjects` imports it back, so the same lines are
 *       reachable under two names instead of one.
 *
 *   487 → 310 files / 121640 → 90106 lines (2026-09-07) — a CUT, recorded here
 *   because it is the largest this guard has taken and the next raise should be
 *   argued against the shape it leaves. `ConditionalAppShell` imported
 *   `WidgetBrainBridge` statically. That bridge renders null — it registers the
 *   `list_widgets` / `pin_widget` / `show_widget` / `answer_with_widgets` Brain
 *   actions and nothing else — but it calls `listComponents()`, so the edge
 *   dragged `lib/components/registry` → `allComponents` → EVERY registered
 *   surface (insights lenses, catalog, workforce, the canvas command set and
 *   `lib/canvasGridFit` under it) into the first paint of every route. 180
 *   modules and 32k lines to enumerate widget ids for a panel nobody had opened.
 *   It is now `dynamic(…, { ssr: false })` beside `ResumeWorkBridge` and the
 *   other render-null bridges, which is where a component with no markup and no
 *   pre-Brain purpose belonged. The three files that pushed this guard red
 *   (`AgentBenchmarkPanel`, `agentBenchmarkApi`, `canvasGridFit`) left the
 *   closure with it, as leaves of the registry rather than as a special case.
 *   The recorded line count was 90120 rather than 90106: the same 310 files, with
 *   the fourteen lines of comment the same pass added inside `lib/rbac.ts`. No
 *   edge moved — a raise this guard cares about is a new FILE, and there is none.
 *   That sentence is why the guard now ratchets the file set and not the lines.
 *
 *   313 → 314 files (2026-09-09) — `components/ui/ModalOverlay.tsx`, THE centred
 *   overlay every modal stands in. `ConfirmDialog` is already in the closure (the
 *   root layout mounts `ConfirmProvider`, which is the whole point of it — one
 *   shared instance, so `useConfirm()` resolves without a chunk), and until this
 *   pass it CARRIED this code inline: the `.modal-overlay` element, the
 *   `aria-modal` attributes, the backdrop-target check, the Escape listener and
 *   the portal to `<body>`. Those lines did not arrive in the first paint, they
 *   moved into a file with a name — the closure went 90723 → 90725 lines for a
 *   whole new module, which is the measure of it. Three other surfaces
 *   (`DeleteProjectDialog`, the ceremony stage, the guest account wall) had each
 *   written the same chrome slightly differently and now share this one; none of
 *   them is in the closure. `dynamic()` here would be worse than the edge: a
 *   confirmation modal that waits for a second chunk before it can be seen is a
 *   destructive prompt the reader is looking straight through. Kept OUT of the
 *   `components/ui` barrel deliberately — the barrel IS a closure edge, and an
 *   overlay has no business on a first paint that renders no modal.
 *
 *   313 → 314 files (2026-09-07) — `components/PanelCloseButton.tsx`, the ONE
 *   dismiss control every slide-out panel renders. It is in the closure for the
 *   same reason `SlideOutPanel` already is (the shell's own panels import it), and
 *   the edge is 35 lines that REPLACE the hand-rolled button `SlideOutPanel` used
 *   to inline — the closure grew by one NAME, not by any first-paint work. A
 *   `dynamic()` here would be worse than the edge it cuts: the close button is the
 *   first thing in a panel's header, so deferring it hands the reader a header
 *   with no way out of it until a second chunk lands.
 *
 *   482 → 483 files (2026-09-06) — `domains/guest/application/guestWall.ts`,
 *   the transport's record of "a read on this route was refused for want of a
 *   credential". `lib/apiClient.ts` is already in the closure and is the ONE
 *   place that fact is known, so the record must sit beside `resolveGuestRead`
 *   rather than behind an `import()` the throw path would have to await. The
 *   components that read it (`GuestAccountPrompt`, its `GuestSignupCta`) are cut
 *   out with `dynamic()` from both `AppShell` and `ui/SectionState`.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../src');
const root = resolve(src, 'app/layout.tsx');
const baselineFile = resolve(here, '.root-closure-baseline.json');
const UPDATE = process.argv.includes('--update');
const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];

const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)[^'"]*?\sfrom\s+['"]([^'"]+)['"]/gm;
const SIDE_EFFECT_IMPORT = /^\s*import\s+['"]([^'"]+)['"]/gm;

function resolveSpecifier(from, spec) {
  let base;
  if (spec.startsWith('@/')) base = resolve(src, spec.slice(2));
  else if (spec.startsWith('./') || spec.startsWith('../')) base = resolve(dirname(from), spec);
  else return null; // a package — a leaf of this graph
  const candidates = [base, ...EXTENSIONS.map((e) => base + e), ...EXTENSIONS.map((e) => resolve(base, 'index' + e))];
  for (const c of candidates) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

const seen = new Map(); // abs path → line count
const queue = [root];
while (queue.length) {
  const file = queue.pop();
  if (seen.has(file)) continue;
  const text = readFileSync(file, 'utf8');
  seen.set(file, text.split('\n').length);
  if (/\.(css|json)$/.test(file)) continue;
  const specs = new Set();
  for (const m of text.matchAll(STATIC_IMPORT)) specs.add(m[1]);
  for (const m of text.matchAll(SIDE_EFFECT_IMPORT)) specs.add(m[1]);
  for (const spec of specs) {
    const target = resolveSpecifier(file, spec);
    if (target && !seen.has(target)) queue.push(target);
  }
}

const closure = [...seen.keys()].map((f) => relative(src, f).split(sep).join('/')).sort();
const lines = [...seen.values()].reduce((a, b) => a + b, 0);
const heaviest = [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
  .map(([f, n]) => `      ${String(n).padStart(6)}  ${relative(src, f).split(sep).join('/')}`).join('\n');

if (UPDATE) {
  writeFileSync(baselineFile, JSON.stringify({ files: closure }, null, 2) + '\n');
  console.log(`✅ root closure baseline rewritten: ${closure.length} files / ${lines} lines`);
  process.exit(0);
}

const stored = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : null;
if (!Array.isArray(stored?.files)) {
  console.error([
    '❌  The root-closure baseline is missing, or still holds the old {files,lines} COUNTS.',
    '',
    "   It records the file SET now — see this file's header for why. Write it once:",
    '   node scripts/check-root-closure.mjs --update',
    '',
  ].join('\n'));
  process.exit(1);
}

const baseline = new Set(stored.files);
const current = new Set(closure);
const added = closure.filter((f) => !baseline.has(f));
const removed = stored.files.filter((f) => !current.has(f));

const list = (paths) => paths.slice(0, 20).map((f) => `     • ${f}`).join('\n')
  + (paths.length > 20 ? `\n     … and ${paths.length - 20} more` : '');

if (added.length) {
  console.error([
    `❌  ${added.length} module(s) are newly reachable from app/layout.tsx through STATIC imports:`,
    '',
    list(added),
    '',
    '   Every one of them is parsed on the first paint of every route. Load it with',
    '   next/dynamic (or an import() inside the handler that needs it) instead of a static',
    '   import, or — if the edge is genuinely load-bearing for the shell — re-baseline',
    "   deliberately AND argue the raise in this file's header:",
    '   node scripts/check-root-closure.mjs --update',
    '',
    `   The closure is now ${closure.length} files / ${lines} lines. Heaviest modules:`,
    heaviest,
    '',
  ].join('\n'));
  process.exit(1);
}
if (removed.length) {
  console.error([
    `✅→❌  ${removed.length} module(s) left the root closure — lower the baseline so the ratchet holds:`,
    '',
    list(removed),
    '',
    '   node scripts/check-root-closure.mjs --update',
    '',
  ].join('\n'));
  process.exit(1);
}
console.log(`✅ root closure: ${closure.length} files / ${lines} lines (at baseline)`);
