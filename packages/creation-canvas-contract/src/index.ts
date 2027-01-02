/** Shared, transport-neutral Creation Canvas contract used by web and VSIX. */
export * from './video.js';
export * from './stringList.js';
export * from './talktrack.js';
export * from './world.js';
export * from './objectFootprint.js';
export * from './sessionArea.js';
export * from './sessionColour.js';
export * from './sessionMarks.js';
// The World's ground as facts and the one rule for what may stand on it: the World lays by it, the API refuses by it.
export * from './worldGround/index.js';
// What people changed on that ground (the Build mode's layout of a workspace), and where a thing may be put.
export * from './worldLayout.js';
export * from './worldLayoutRule.js';
export * from './worldRoads.js';
export * from './sessionWork.js';
export * from './roomDesign.js';
export * from './roomDesignRead.js';
export * from './roomDesignWrite.js';
export * from './roomDesignMerge.js';
export * from './roomWorldPlacement.js';
export * from './roomStructureRead.js';
export * from './roomStructureEdit.js';
export * from './roomLevelEdit.js';
export * from './meshFormat.js';
export * from './accountUploadPath.js';
export * from './roomOwnMedia.js';
export * from './roomGeometryDefault.js';
// The AI video/3D generation request a `scene` object carries, and the clip it
// produces — see the module header for why it is not folded into `video.ts`.
export * from './scene.js';
export * from './robloxWorld.js';
export * from './canvasTools.js';
// The agent-team tool: one id, its canvas / VS Code / API binding names. See agentTeamTool.ts.
export * from './agentTeamTool.js';
export * from './canvasVideoTools.js';
export * from './marketplaceListings.js';
export * from './dependencyGraph.js';
export * from './academic.js';
export * from './qa.js';
export * from './people.js';
// Advisory Brain-thread admission. Asked of `boundaryAdmits` — a founder invite
// opens only aiContext, and the stored level stays restricted. See advisoryThread.ts.
export * from './advisoryThread.js';
// The SEAM between the hiring funnel and the employment relationship — an accepted
// `offer` becoming an `employee` and an onboarding `employeeLifecycle`. Declared beside
// both vocabularies and owned by neither; see handover.ts.
export * from './handover.js';
// The vocabulary a workshop is RUN in — one `poll` kind whose instrument is a value,
// and the counting rule all three surfaces share. See facilitation.ts.
export * from './facilitation.js';
export * from './dataScience.js';
export * from './triggers.js';
// The live-presence frame — the ONE shape the canvas relay carries. Shared because
// the Durable Object sanitizes WITH it and the canvas merges the result; see presence.ts.
export * from './presence.js';
export * from './operations.js';
export * from './resume.js';
// The deterministic résumé READER — plain text to a JSON Resume document, no model.
// It lives beside the `CanvasResumeDocument` type it produces rather than in the API
// because BOTH callers need it: the tenantless upload route, and the canvas turning a
// dropped PDF into a résumé in the visitor's own browser. Two copies would give the
// scorer a bullet the document builder had dropped.
// The ONE counting fold behind every term-frequency map (the lexicon's token counts, the
// API's web search index). See countOccurrences.ts.
export * from './countOccurrences.js';
export * from './resumeLexicon.js';
export * from './resumeModel.js';
export * from './resumeDocument.js';
// The formatting a canvas document carries BEYOND markdown — underline, colour, font,
// size and alignment. Shared because the ONE stored form has five readers (card,
// editor, print sheet, .docx/.pdf writers, Brain) and they must spell it identically;
// see richFormat.ts.
export * from './richFormat.js';
// The counterparty vocabulary — `PARTY_ROLES`, `ACCOUNT_RELATIONSHIPS`, `partyRef`.
// Declared in this package rather than in either consumer because the canvas `account`
// kind, the API's `party_roles` writer and the kernel's own role column must mean the
// same thing on purpose; see `parties.ts`.
export * from './parties.js';
// The OWNERSHIP vocabulary — share classes, the append-only event ledger the cap table
// is a fold of, vesting (computed, never stored) and SAFE/note conversion. Shared for
// the same reason `parties.ts` is, and for one more: the vesting and conversion
// arithmetic is read by BOTH the projection on the server and the card on the board, and
// a company's ownership computed two ways is the one place two answers is unacceptable.
export * from './equity.js';
// The authored-website vocabulary, parser and block-level section operations. Shared
// because the `site` surface renders it as React and the site publisher renders the
// SAME object to static HTML in a Worker — two renderers, and a section vocabulary
// stated twice is one that drifts until the publisher drops what the editor allows.
// The one set of device widths every surface that frames OR captures a document reads.
// Shared rather than frontend-local because the gateway's page-capture service needs the
// same numbers — see the module header.
export * from './viewport.js';
export * from './website.js';
// How a marketed proof form lands on the canvas and how it is delivered. Shared
// because `canvas_realize`, the API catalog test and the methodology ratchet
// must name the same eight keys and the same adapter; see realizationDelivery.ts.
export * from './realizationDelivery.js';
// How a canvas `kind.action` lands on the outcome ledger. Shared because the
// runner, the methodology ratchet and a test that never mounts React must name
// the same proof-lifecycle verbs; see canvasActionOutcomes.ts.
export * from './canvasActionOutcomes.js';
// The framework-free HTML renderer for that same vocabulary — one document string
// shared by the static site publisher and the canvas `app` surface. See its own header
// for why the pixels live here rather than beside either caller.
export * from './websiteDocument.js';
// The SELL-MOTION vocabulary — the commercial half of "idea to real": the priced quote a
// buyer can accept, the cadence that follows up, the call that actually happened, the
// trial, the trust packet a security review needs, and the plan both sides own. Shared
// because the arithmetic is read by THREE consumers that must never disagree — the
// seller's card, the buyer-facing page served to somebody with no account, and the Worker
// route that turns an acceptance into a checkout intent. See its own header.
export * from './sellMotion.js';
// DATA GOVERNANCE — the classification vocabulary and the dataset-use gate. Shared
// because the use it most needs to refuse is a FINE-TUNE, dispatched by the API, which
// cannot import the frontend module the gate used to live in. See its own header.
export * from './dataGovernance.js';
// The CAREER vocabulary — the SAME hiring transaction from the seeker's side: the
// posting somebody else opened, the application as a projection of the `job_proposals`
// row that already owns its lifecycle, the pipeline that is a shortlist transposed, the
// letter, the rehearsal, and the personal runway every other decision is paced against.
// Shared because the guest canvas authors these with no tenant and no API call, and the
// runway band it lands in must be the band `application/career/runway.ts` would compute.
export * from './career.js';
// The MARKETING vocabulary — the brand a generative board composes against and the
// audience a send may lawfully reach. Shared for two reasons the module argues in full:
// the brand directive is composed into a prompt by BOTH the browser and the API's
// creative dispatch, and the sendable arithmetic is printed on the campaign card AND
// decides whether the send control refuses.
export * from './marketing.js';
// The GUIDED CAMPAIGN RUN — the founder journey from "I want to run a
// marketing campaign". Distinct from send-readiness (operational blockers)
// and from listing campaigns. See guidedCampaign.ts.
export * from './guidedCampaign.js';
// ANYTHING THAT IS A DATE WITH A SUBJECT — the event shape, the day/week/month grain,
// the conflict rule, and the projection that reads a board's own dates as events. It
// used to live inside `marketing.ts` and to serve exactly one hardcoded reading; a
// deployment, a holiday and an on-call shift are the same shape and were unreachable.
export * from './calendar.js';
// A card's RESOURCE REF (`"<type>:<id>"`) — the string that says which real record a
// board card stands for. Shared because the API WRITES the two halves and the canvas
// RESOLVES cards back from them; see resourceRef.ts.
export * from './resourceRef.js';
// The CREATION LIBRARY's rules — what "everything you have made" is as ONE list, how
// it is ordered and deduped, and the facet vocabulary. Shared because three surfaces
// draw that list (the web library, the VS Code Sessions tree, and the panel its rows
// open) and all three were sectioning it differently; see creationLibrary.ts.
export * from './creationLibrary.js';

// The APP BLUEPRINT contract — a declarative description of what an app IS,
// detected once per project + commit, used by Run loop (W1), Provision (W4),
// Deploy (W6), and Marketplace (W7). See appBlueprint.ts.
export * from './appBlueprint.js';
// Server conversion reasons (HOST-G015) — the API's closed vocabulary, translated by the
// publish panel. See serverConversion.ts.
export * from './serverConversion.js';
// An agent defined without code — the canvas form's draft and the ONE mapping to the app
// manifest's `agents.<id>` declaration that `app_manifest.add_agent` writes (W12).
export * from './agentDeclarationDraft.js';
// The run loop's `runtime.*` agent tools — one definition, a container and a browser executor.
export * from './runtimeTools.js';
export * from './workforceToolAnswer.js';
// The canvas agent tools as a pure reducer over a board's stored graph (WC-G022): the API, the MCP catalog and headless runs.
export * from './canvasBoardTools.js';
// The authoring gates (empty shell, room, misroute, duplicate title) and the theater room generator: ONE rule set for the browser's BrainActions and the server reducer.
export * from './canvasAuthoringGates.js';
// What an authored patch may carry per kind: the sanitiser, aliases, secret-key rule, and the registry's vocabulary snapshot.
export * from './canvasObjectFields.js';
export * from './canvasObjectFieldVocabulary.js';
export * from './canvasSpecVocabulary/index.js';

export * from './slug.js';
// The name of a session nobody named, and the one reader of it. See boardName.ts.
export * from './boardName.js';
// Least squares and the trailing mean — the arithmetic every forecast shares.
export * from './series.js';
export * from './html.js';
// The object vocabulary — every kind, the named families, the legacy renames, and the
// connection and command kinds. It was this file's own body until the entry point was
// made only a barrel; see objectKinds.ts.
export * from './objectKinds.js';
// What each creative kind can be exported as, who produces each format, and where a
// finished artifact can be published. See creativeCapabilities.ts.
export * from './creativeCapabilities.js';
// The startup listing vocabulary and the runway arithmetic (PRD 19 B1/B2) —
// one declaration for the API's directory, the founder's onboarding and the
// browser-side calculator, so a stage picked in one IS the stage filtered by
// in the other.
// WHERE AN AGENT HOST SPEAKS — the platforms a channel can be pointed at.
// Shared because the Worker route, the typed client and the panel must offer
// the same set; see channelPlatforms.ts.
export * from './channelPlatforms.js';
export * from './verticals.js';
// TAM / SAM / SOM, both ways — shared so the canvas `marketSize` card and the deck's market
// slide compute one number. See marketSize.ts.
export * from './marketSize.js';
// Which ad-targeting dimensions a spec constrains — the API's per-network refusal and the web
// ad-set form read one rule. See adTargetingDimensions.ts.
export * from './adTargetingDimensions.js';
export * from './startupListing.js';
export * from './deviceClients.js';
export * from './workflowNodeKinds.js';
// What makes a workflow graph impossible to run — read by the server's compiler and the object anatomy.
export * from './workflowGraphProblems.js';
// The course document and its one reader.
export * from './courseDocument.js';
// How any board object is read once a person goes inside it: parts, flow and checks. See objectAnatomy/types.ts.
export * from './objectAnatomy/index.js';
export * from './brandColour.js';
// Connected objects, and the name people give them: read by the World, the board's editing and the server's writers.
export * from './systemNames.js';
