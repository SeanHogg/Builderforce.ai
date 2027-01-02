# Change Log

All notable changes to the BuilderForce VS Code extension are documented here.

## [2026.11.373]

- With many sessions, their labels no longer pile up over the towns and the sea: a label without room hides until you zoom in, and All sessions lists every one.
- Agents' name plates keep off the towns' signs.
- The message box is always inside the Brain panel, and keeps what you typed when you close and reopen it.

## [2026.11.372]

- Corrections to the build of 2026.11.371; nothing else changes.

## [2026.11.371]

- Corrections to the build of 2026.11.370; nothing else changes.

## [2026.11.370]

- The Agent World has the same bar as on the web, with Build, Add object, Systems, Map, Undo and Redo, also when no session is open.
- The objects of every session stand in the World, not only those of the session you are in.
- Signs, icons and town lists are clearer, and only one menu is open at a time.
- The World is built in steps, so you can use it while the towns and the scenery are still being added.
- Signed out, the extension no longer asks the service for your team.

## [2026.11.369]

- The Agent World keeps its ground, towns and sessions in view when a project cannot be read. The project's sign says what is wrong and offers **Retry**.

## [2026.11.368]

- **Place here** starts a session again when the place the form suggests is not a whole number.

## [2026.11.367]

- BuilderForce Desktop works offline and without an account. It comes with a model, Bonsai 1.7B, that answers on your computer from the first message. Sign in only for BuilderForce's Free and Paid models and your workspace.
- Train and compare your own models in Model Studio without an account. Your examples and models stay on your computer, and you save the result as a file.
- **Open an existing project** and the offline Training Coach no longer ask you to sign in or to find a model file first.
- The signed-out notice appears only while no model can answer, and offers a local model or your own plan first. It no longer squeezes its text in a narrow sidebar.
- Connect the plan or API key you already have on one page, **Connections**, in the Agent World: Claude, ChatGPT, Grok, Kimi, Gemini and more. **Connect a provider** and **BuilderForce: Plans and API Keys** open it, also when you are signed out.
- An API key that cannot be saved now says why, in the provider's own words, and keeps what you typed. Before, every failure read "did not return a model list". Quotes, `Bearer` and `XAI_API_KEY=` around a pasted key are removed. If the provider cannot be reached, you can save the key anyway.
- An OpenRouter key is now checked with OpenRouter. Before, any text was accepted.
- BuilderForce Desktop starts with the BuilderForce chat and the Agent World open. `builderforce.desktop.openOnStartup` turns that off.
- The chat's `…` menu has the project and local model actions of the former sidebar.
- New walkthrough: **Get to know the Agent World**.
- The Agent World is an island now. Idea, Make, Run, Measure and Reach are towns, and every session has its own named and coloured ground.
- Draw a session's boundary, resize it and merge two sessions in the World. Deleting a session is in a closed Danger Zone.
- Start or open a session from an editor tab and keep its conversation beside it. A session deleted elsewhere takes you back to the World and says so.
- **Build** moves objects, Systems, sessions, towns and scenery. Undo takes back the last step.
- The Map, the Systems list and Connect are in the World's bottom bar.
- Give an agent a task in a session: say when it is done, run it, and see the evidence from a second model that checked it. The session needs an app for the agent to work in.
- Import GLB, glTF, OBJ, STL and STEP models, and export your office or the whole World as a GLB file.

## [2026.11.364]

- Edit an object where it stands in the Agent World: its text, its simple fields and its lists. **Open on its canvas** opens the shared canvas with that object selected. Frames resize from every side.
- Design your office with levels, layers and nested offices, and import or export it as a 3D model.
- An office change that could not be saved is kept and offered again, also after you close the window or switch folders.
- The action bars in the Agent World show icons, and the selected one also shows its name.

## [2026.11.363]

- Open Training Coach from the Command Palette or the graduation cap in BuilderForce. Choose a local GGUF with BFI or opt in to a chat provider for advice. Model Studio trains a separate small model locally, compares it with two controls and lets you undo the latest coaching observation.

## [2026.11.362]

- BFI 2026.12.35 can load supported Mamba-1 GGUF files on the CPU. The model picker excludes unsupported adapters. A Mamba-1 model needs room for its fixed working state even for a short conversation.

## [2026.11.361]

- Updated the bundled local engine to BFI 2026.12.34. When a mixture-of-experts model fits in memory, it now reads long prompts much faster: with Qwen3 30B-A3B, the first token of a prompt of about 1,285 tokens came after 44.5 seconds instead of 203 on a PC with a Ryzen 7 7735HS.

## [2026.11.360]

- Updated the bundled local engine to BFI 2026.12.33. It runs mixture-of-experts models such as Qwen3 30B-A3B and GLM 4.5 Air, also when the model is larger than your memory: it keeps the experts it uses most in memory and reads the others from disk. GLM 4.5 Air (73 GB) answers at about one token per second on a PC with 64 GB.
- While it reads a model from disk, the engine gives memory back within a few seconds when other programs need it. `builderforce.localModels.expertMemory` sets a fixed amount instead.
- Models with experts keep a longer conversation in the same memory: about 21,000 tokens for GLM 4.5 Air, where it was about 5,600.
- Stop now ends the reading of a long prompt without waiting for the prompt to finish.

## [2026.11.359]

- The `/` menu's Agents tab now shows one list of agents in place of the Coordinator, Roles and Installed agents sections. Choose who leads the chat, who helps, or in Manual who executes and who reviews. The model list opens under BuilderForce. Agents that are not installed fold into one line.
- When an installed agent such as Claude Code leads the chat, the menu no longer names an executor and a reviewer that never run.
- In Manual, a model you pick for BuilderForce while it stands in for an agent that is not ready is now kept.

## [2026.11.358]

- Updated the bundled local engine to BFI 2026.12.31. When the GPU runs out of memory during a local chat, the chat now reports it. Before, the reply could turn into garbage text. When several local chats share a GPU, a GPU error now reaches the chat that caused it. Existing search indexes remain compatible on the same host.

## [2026.11.357]

- The bundled BFI 2026.12.30 engine uses AVX2 for more prompt processing on supported CPUs. On Windows, GPU chat now limits queued work on large Qwen3 Q4_K and Q6_K models to reduce the risk of losing the GPU during long prompts. Existing Qwen3 r3 and Bonsai r4 search indexes remain compatible on the same host.

## [2026.11.356]

- New product names. Synapse is now **BuilderForce Desktop**, Evermind is now **BuilderForce Models** (its facts and recall are **BuilderForce Memory**), and BuilderForce WebContainers is now **BuilderForce Runtime**. Roblox games are a project type in BuilderForce Desktop. Commands, settings, saved models and package names are unchanged.

## [2026.11.355]

- Updated the bundled local engine to BFI 2026.12.29. Existing Qwen3 r3 and Bonsai r4 search indexes remain compatible on the same host.

## [2026.11.338]

- Local knowledge and code search now use Qwen3-Embedding 0.6B by default. Dismiss the download prompt (about 639 MB) to keep using exact and keyword search without the model.

## [2026.11.337]

- Updated the bundled bfi engine to 2026.12.26. Local code search rebuilds Bonsai vectors with the `r4` recipe and keeps the previous index for rollback.

## [2026.11.336]

- Local code search rebuilds Bonsai vectors in a separate index and keeps the previous index available for rollback.

## [2026.11.334]

- Removed 100 unused messages from each of the five editor translation catalogs.

## [2026.11.333]

- Model Studio warns when a dataset split leaves no training or evaluation rows. Add examples from independent groups and rebuild.

## [2026.11.332]

- Knowledge search keeps each embedding model’s index separate. Indexing yields to the editor during long operations.
- When the engine reports a cut input, a notice explains the 1,024-token limit. The original text stays intact.
- Downloaded embedding models with a required file digest are checked before use. Bonsai remains the default.

## [2026.11.331]

- Local model errors explain what happened in your language and offer the relevant recovery action.
- In Canvas, Focus brings the selected card into view and keeps keyboard focus on the board when the outline closes.

## [2026.11.309]

- **Notebook cells run on the canvas inside VS Code.** Cells used to do nothing in the extension. They now run in an isolated QuickJS engine on a separate thread, with no access to your files, network or environment, a time limit, a memory limit, and at most two cells at once.

## [2026.11.307]

- **Sub-agent owner and depth come from the run itself.** Each sub-agent run records its owner and depth, so Copy diagnostics shows them for runs from any surface, including cloud and on-prem runs, without needing the chat's sub-agent list.

## [2026.11.306]

- **Sub-agent rows show their owner and depth.** In Copy diagnostics, each sub-agent run is now matched to the sub-agent that ran it, so the `pipeline.acceptance` child table shows its owner and depth, and its settlement comes from that sub-agent's own settle step. A sub-agent run that can't be matched now leaves the sub-agent check unverified instead of passing.

## [2026.11.305]

- **Copy diagnostics checks the run for you.** The copied report now includes a `pipeline.acceptance` section. It marks each check (build, route, stages, sub-agent, nested spawn) pass, fail, unverified or not observed, using only data already in the report, and says whether the run is accepted.

## [2026.11.304]

- **Launch sizes read naturally.** The app launcher shows file sizes in the right unit (KB, MB or GB) instead of always in megabytes, in every language.
- **Monorepos launch in the browser runtime.** The in-browser runtime now installs a pnpm workspace from its one root lockfile, links `workspace:` packages and applies patched dependencies.

## [2026.11.292]

- Cold startup gives VS Code's extension host a turn between groups of modules so it can service editor input during activation.

## [2026.11.263] — Agents tab, Auto Flow, and diagrams in chat

- **One Agents tab.** Mode, model and your installed agents are now one tab. With **Auto Flow** on, the coordinator decides which of your active agents builds and which one reviews, and a reviewer never checks its own work. Switch to **Manual** to choose them yourself.
- **The same Auto Flow on the web.** The canvas and Studio use the same Agents tab and the same coordinator, handing work to your app's workforce agents, with a reviewer on a different model.
- **Shaped by your account.** Paid accounts can pin Builderforce models. Free accounts run on the Builderforce Free pool. Signed out, you can still work with your own provider login, a model on this device, or an agent you've installed.
- **Diagrams and charts in replies.** Answers can now include Mermaid diagrams and 2D or 3D charts, drawn right in the chat. Each has a Copy button.
- **Prompt history.** In an empty prompt box, press Up and Down to bring back messages you sent earlier.
- **Requests are read the way you meant them.** "Implement it" now continues the plan you were just discussing, a question gets an answer rather than a code change, and a bare "yes" no longer redirects the run.
- **Nothing ships unreviewed.** A change this run pushed must be reviewed before its task closes. Files that were already changed before the run started are labelled that way, so the agent doesn't commit them as its own.
- **Long answers finish.** When the final answer is cut off, the run continues it instead of stopping halfway.

## [2026.11.262] — Read-only sub-agents on local agents

- **Review, plan and explore sub-agents can't edit files.** When a sub-task on Codex or Gemini CLI has a role that doesn't change files, its requests to edit, delete or move files are refused, even with Auto on. Reads and commands still run, so a verify slice can build and test. Only `code` and `utility` slices can edit. An agent that writes files without asking permission (its own sandbox or YOLO mode) can't be stopped this way.

## [2026.11.261] — Answer grounding and layer boundaries

- **Answers cite what exists.** When a run is about to finish, every file, `file:line` and `symbol` its answer cites is checked against the workspace. If any don't resolve, the run gets one turn to correct or remove them. Files the run created or deleted are accepted.
- **New layer-boundary rule.** A repo can declare architecture `layers` in `.builderforce/delta.json`. The `layer-boundary` rule flags imports a run adds that cross them. Violations that already existed are not reported.

## [2026.11.260] — Sub-agents on Codex and Gemini CLI

- **The lead knows which local agents are installed.** `spawn_agent` and `spawn_agents` list the installed local agents (Codex, Gemini CLI, ...) the run can name as `as_agent`.
- **A named local agent does the work.** A sub-agent that names one runs on that agent, in the same chat row, approval card and Stop button, instead of as a BuilderForce copy of its owner. Its report reaches the owner like any other sub-agent's. If the agent can't start, the sub-agent is marked failed with the reason.

## [2026.11.259] — Engineering standards and code-health checks

- Coding runs receive shared engineering guidance with support for a workspace's .builderforce/standards.md.
- Post-edit advisories identify new swallowed catches, commented-out code and long parameter lists. The existing repair pass also checks for these findings.

## [2026.11.258] — Deterministic scan and local model recovery

- `/scan` runs on the host without starting a model turn.
- When the GPU runs out of memory loading a local BFI model, the runtime retries on the CPU if the model fits there. The runtime remembers the GPU refusal for that model until the engine restarts.

## [2026.11.257] — The chat launches the agent team it made

- **Ask for a team and see it run.** After the chat adds an agent team, the new `workspace_launch_app` tool runs `/launch` for the workspace (or a folder inside it), after you approve it. If the app is already launched, it says so instead of launching twice.
- **The chat tells you your step.** Its reply says that nothing runs until you choose Accept and activate in the Agent World, then Start the workforce, and that every external action waits for you.
- The chat no longer offers the web-only `runtime.workforce_*` tools, which can't reach a team launched from VS Code.
- The `agents` starter kit now declares the gateway model, so its agents can answer.

## [2026.11.256] — Agent teams from a starter kit

- **Agent kits stand alone.** `/starter-kit growth-workforce` writes a five-agent team (executive, research, content, sales, knowledge) with fixture sources, a $2.00 daily budget and supervised autonomy. `/starter-kit agents` writes a coding team (coordinator, developer, tester). Neither needs a frontend, and both are listed first.
- **`/help <command>` lists the values.** `/help starter-kit` shows every kit and extra under the command.
- **Ask the chat for an agent team.** The new `workspace_add_agent_team` tool adds a team to the app in your workspace, keeping its services. It asks for approval, writes only inside the workspace, and refuses to overwrite.
- **`/starter-kit` can be run again.** Files identical to the kit's are skipped, a repeat install says it is already installed, and a partial write offers the same command to finish.
- **Review before anything runs.** `/launch` opens the Agent World with what the team asks for: agents, tools, budgets, autonomy, external actions and sources. Nothing runs, and nothing is spent, until you choose Accept and activate. Every external action is simulated and recorded.
- **The Agent World works by keyboard.** Tab moves between agents and buttons, the arrow keys move between agents, and reduced motion is respected. Labels use plural forms in all five languages.
- **Spend is counted honestly.** A turn whose price is unknown is charged at the dearest model the team's `ai` resource allows, and a budget stop on an estimate says so.
- The live Hacker News source fetches through the launcher instead of the page, so the page's content policy no longer blocks it. The agents plugin is minified and kept under a 600 KB budget.

## [2026.11.253] — The new `/launch` page, and scan and fix from the composer

`/launch` runs on builderforce-webcontainers 2026.11.53. Versions 2026.11.251 and 2026.11.252 still carried 2026.11.38.

- The launcher page shows each launch step, file progress, every service's state and the launch log, in all five languages.
- Next.js apps launch: async code is lowered with Babel, the preview is no longer blanked by the app's own framing rules, and a slow first compile no longer times out.
- Browser runs keep their state between launches by default. Set `capabilities.state.durability` to `ephemeral` to start clean each time.
- When a launched manifest declares agents, they run as a workforce beside the app.

### Scan and fix from the composer

- Run `/scan` in a trusted workspace to review a folder using the Visualizer’s duplicate-code, architecture, maintainability and security checks alongside configured ESLint rules. The scan leaves source files untouched.
- Review skipped or unfinished tests, cases with no recognized assertion, and coverage from existing reports. Missing coverage data is identified separately from measured zero coverage.
- Save open changes and run `/scan-fix` to apply available ESLint fixes. A fresh ESLint check counts the findings that cleared, and the Visualizer findings refresh. Both commands appear in `/help`.

## [2026.11.250] — Progress for each code analyzer

- While a review maps the code, "Map the code" shows one bar each for dependency-cruiser, jscpd and Knip: waiting, running (time so far and the 5 minute limit), done, failed with the reason, or not measured.

## [2026.11.249] — Local coding agents in the BuilderForce chat

- Pick a coding agent installed on your machine (ACP) from the BuilderForce chat and run it there.
- Republishes the 2026.11.247 and 2026.11.248 changes, which did not reach the Marketplace.

## [2026.11.247] — `/launch` opens large repositories

- `/launch` on a large repository no longer sits on "Reading the project files…". It skips the tool state kept under `.builderforce/` (caches, agent worktrees), and it stops checking files once the project limit is reached.
- Your source files load before images, media and other assets, so a large `public/` folder can no longer crowd out the code your services need.
- The launcher holds up to 30,000 files and 200 MB per project, enough for a full-stack monorepo.
- Uses the WebContainers 2026.11.35 runtime.

## [2026.11.246] — `/launch` fixes for large repositories

- `/launch` on a large repository loads each service's folder before the rest of the project, so the API no longer fails with "wrangler.toml does not exist".
- The launcher's "Copy diagnostics" report is limited to 200 issues and the latest 500 log lines, so it can be pasted.
- `/launch` in a workspace folder with no recognisable app (for example a folder that only holds other repositories) now says there is nothing to launch, instead of starting an empty launcher that reports "Running".
- Uses the WebContainers 2026.11.34 runtime.

## [2026.11.245] — `/launch local` runs the full stack

- `/launch local` runs the whole application in the WebContainer: the frontend, the Workers API and Postgres (PGlite with `vector`), using the WebContainers 2026.11.33 runtime.

## [2026.11.228] — BuilderForce chat agent replaces `@builderforce`

- VS Code no longer supports chat participants in the Copilot harness, so the `@builderforce` participant is retired. Customizations › Migrations no longer flags it.
- Pick the **BuilderForce** agent in the chat agent picker. It hands substantial work to the BuilderForce agent through the new `runAgent` tool (`#runAgent`), which any Copilot agent can also call. Follow-ups pass the returned chat id and continue the same conversation with its history.
- Stopping the tool call stops the BuilderForce run.
- The BuilderForce Workspace MCP server and the dedicated BuilderForce session tab are unchanged.

## [2026.11.218] — Maintenance release

- Rebuilt against BuilderForce WebContainers 2026.11.29.

## [2026.10.217] — Launch a page or a folder with `/launch <path>`

- `/launch` takes a file or folder path. An `.html`/`.htm` page runs in the in-browser runtime. A folder runs its `builderforce.json` when it has one, otherwise its top-level `index.html` (else `index.htm`), otherwise what app detection finds. Quoted paths with spaces work, and relative paths resolve against each workspace folder.
- A path outside every workspace folder asks first and names the folder that will be served. A drive root and your home folder are refused.
- `/launch stop | external | trust <path>` act on a launcher started from a path, including after its page is deleted. A second `/launch` of the same path reopens its launcher.
- An environment name that contains a dot (`prod.eu`) still runs that environment. A mistyped environment is refused before the running launcher is stopped.
- Updated BuilderForce WebContainers to 2026.11.26: a bare `vite`, `react-scripts`, `craco` or `ng` starts the instant preview, and programs that read input with `stdin.once('data')` now receive it.

## [2026.10.216] — Stable identities for named applications

- Updated BuilderForce WebContainers to 2026.11.25. Named applications get stable IDs from their project and manifest name, even when they have identical services. Unnamed apps keep their existing IDs.
- Previously launched named applications get a new preview origin. Browser data scoped to the previous origin stays there.

## [2026.10.215] — Reviews finish, and Simulate sits in the canvas toolbar

- A graph build that runs out of memory or holds the graph worker for more than 3 minutes is ended, so the next build runs. A review whose map build fails still goes on to Judge and Update the map, and then finishes.
- A newer graph load of the same folder cancels the older one, so loads no longer pile up behind a stuck build.
- The Simulate toggle is now a button in the canvas toolbar after Risk overlays. It no longer covers the toolbar's first two icons.

## [2026.10.214] — Detailed workflow diagnostics

- Workflow diagnostics time model requests, retries, approval waits, dispatch checks, context assembly, state saves, memory write-back and close-out separately. Nested timings appear under their stage in both the report and its JSON capture.

## [2026.10.213] — Workflow metrics in diagnostics

- Copy diagnostics includes measured attempts, outcomes, timings and available counters for the 14 stages in the implemented workflow. The JSON capture carries the same facts under `run.workflow`.
- Missing measurements remain unknown; incomplete captures and resumed runs are distinguished from completed work. Workflow metrics persist with chat history without adding tool calls to the visible conversation.

## [2026.10.212] — Your @builderforce messages are kept, and the agent sees its own changes

- **Fixed: messages sent to `@builderforce` in VS Code's chat disappeared from the conversation history.** Your words are now saved with the chat like a panel message, so reopening the chat shows the whole exchange. Stopping a turn while it starts now really stops it.
- **Fixed: the agent could not see its own edits when it reviewed them.** A diff of a file it had just changed could come back empty, so the agent wasted turns re-checking. Diffs now find the file however its path is written, include changes already staged for commit, and work in a brand-new repository with no commits yet.

## [2026.10.211] — Collapsible tool-call summaries

- Consecutive tool calls now appear under a compact summary showing the tools used, command counts, and any failures.
- Expand a summary to see its calls, then expand a call to inspect its full input and output. Open calls stay expanded as new calls arrive.

## [2026.10.210] — Quick answers stay quick, and finished work is checked the same way everywhere

- **Questions get answered, not turned into projects.** Asking a question now takes the quick route and the agent gives you its answer after a few rounds of looking, instead of reading on indefinitely. Answering a question never leaves commits behind.
- **Clearer chat diagnostics.** The diagnostics report leads with what happened in your latest run: whether it stopped, left your question unanswered, or had to fail over between model providers.
- **Faster starts.** The quick checks the agent runs before it begins now share a short time limit, so a slow probe no longer holds up the run.
- **"Done" means the same thing in the editor, on your own servers and in the cloud.** Every run, and every helper agent it starts, follows the same rules for which tickets it may work on, what evidence it needs before calling work finished, and when checks count as passed. Work with missing evidence stays open.
- **Directions you send while a run is wrapping up are kept.** A message sent while the agent is finishing, or before a run has fully started, is picked up instead of dropped.

## [2026.10.208] — The agent remembers what it learned, across restarts and investigations

- **Fixed: a resumed run forgot what it had already worked out.** When you resume an interrupted run, it is now told the facts it saved and the files it already read, so it picks up from its conclusions instead of re-reading everything.
- **Fixed: facts the agent saved were not brought back on the next run.** Every new run now starts with the most relevant facts remembered about your project, not only the folder map.
- **Investigations now leave something behind.** A question that took several file reads to answer now saves what it found, so the next run asked about the same area starts with the answer. Only finished runs save; a stopped or failed run does not.
- **Fixed: a "saved" fact could be silently refused.** When a chat's Memory switch is off, the agent is now told nothing was remembered, instead of believing it was.

## [2026.10.207] — Regression coverage for the stale manifest `$schema` removal

- **No user-facing change.** New regression tests lock in `/manifest move` and `/launch`'s stale `$schema` handling: files without a trailing newline, CRLF files with `$schema` last, URLs that merely contain the stale schema URL are left untouched, and `/launch` still replies normally when the manifest cannot be read for the advisory check.

## [2026.10.206] — Attach images instantly, open any attachment, and archived tickets count as done

- **Attaching an image no longer makes you wait.** Its thumbnail appears right away while the upload finishes in the background. If you press Send mid-upload, the message goes as soon as the upload lands. A failed upload shows on its chip with the reason.
- **Click any attachment to see it.** Pictures and files in the chat, and the chips in the composer, open a larger preview with a Download button that saves the file where you choose.
- **Fixed: archived tickets showed as unfinished on the chat's ticket list.** An archived ticket now counts as done, "Hide done" hides it, and its epic's progress counts it too.

## [2026.10.203] — A run that wraps up keeps its final report

- **Fixed: a run that stopped to report could end on "the model got stuck in a loop".** When a run stopped making changes and wrote its final report, it was then told to commit with no way to do so, and the model repeated itself until the stream was cut. The final report is now the answer: it says what is done and what is left, and the run ends there.
- **Fixed: one bad answer from a model could end the run.** If a model breaks mid-answer, the run now retries on another model, and returns to your pinned model when it can. A good answer the run already gave is never replaced by the error.
- **Clearer diagnostics.** When a run ends on a provider failure, the report says so first and names the model, the error and whether a retry was tried, instead of pointing at an unrelated cause.

## [2026.10.197] — `/manifest init` routes `/api` only where your app really serves it

- **Fixed: a Vite app at the repo root with a backend folder got no `/api` routing.** It was counted as two frontends. It is now one, and the route is written when the dev proxy or the backend shows `/api`.
- **Fixed: a mock server or a proxy to a remote API could switch on `/api` routing.** Only evidence inside the frontend's or backend's own folder counts now. When routing can't be inferred, or the app has several frontends or backends, the reply says so instead of staying silent.
- **Fixed: if a starter kit stopped partway, you couldn't tell what was written.** The reply now lists the files already written and the one that failed. In a remote window, `/starter-kit` and `/manifest init` no longer offer a `/launch` button that would be refused.

## [2026.10.196] — Start, describe and run a full-stack app from the chat with `/` commands

- **New: `/help`.** Lists every chat command, or shows one command in full.
- **New: `/starter-kit <kit>`.** Writes a starter app into the workspace folder, with a frontend, a backend, optional extras and its `builderforce.json`. Named kits are `react-node`, `angular-node`, `react-laravel`, `react-dotnet`, `react-fastapi` and `vue-node`, and Postgres can be added as an extra. Files that already exist are shown and only overwritten if you agree. Writes never follow a symlink out of the folder.
- **New: `/manifest init`.** Detects the app in the folder and writes its `builderforce.json` after showing you the diff.
- **New: `/launch [environment]`.** Runs the workspace app with its services in your browser through a local HTTPS launcher, using a certificate authority limited to localhost that you approve once. `/launch stop` stops it. In a remote window (SSH, WSL, Codespaces) `/launch` is unavailable and says why.

## [2026.10.195] — Chat tickets close the right way, and open work no longer reads as done

- **Fixed: a ticket could show as finished while work on it was still open.** Each kind of ticket now has its own closed states, so an open item never shows 100%.
- **Fixed: closing out a run could undo a board change made while it was finishing.** Moving a chat's tickets on close-out now reads the board fresh each time. The run's own ticket still moves when the tool catalog has no ticket listing.

## [2026.10.194] — 3D labels render again, and closing a panel no longer throws errors

- **Fixed: text in the 3D views was blank or failed.** Labels on the stage, the knowledge graph and the world views now lay out again. Every text layout used to fail with "init did not return a callable function".
- **Fixed: closing the Visualization panel while a knowledge review was running raised a "Webview is disposed" error.** Work that finishes after a panel or the chat view closes is now dropped quietly. A message sent to the chat view while it was still loading now reaches the next chat view you open, even if you closed the first one. If the chat can't load its board, it says so instead of failing silently.

## [2026.10.193] — Sub-agents start from what you know and bring back what they found

- **Fixed: a sub-agent re-did work its owner had already done, and its findings were lost.** A delegated agent now starts with a short "already established" brief: what its owner read, the lookups it made, and any facts it states. Its report comes back with what it covered and a link to a file of everything it read, so the owner builds on it instead of fetching the same pages again. Every delegation names its kind of work (review, explore, plan, code). An audit or comparison goes to a strong model, not the cheapest coder. A sub-agent stays on one model instead of switching every turn.
- **Fixed: a sub-agent could end on a question nobody could answer and still be marked done.** A sub-agent can't ask you anything, so one that ends asking, or that says "I have enough to write the report" and stops, now gets one more turn to write its report. If it still doesn't, it's marked incomplete, never done.
- **Fixed: a run could promise its answer and stop.** When a run's last reply only announces what it will produce ("I have enough to write the report."), it gets one more turn to produce it.
- **Fixed: a push could quietly raise a quality baseline.** Committing or pushing now refuses a change that adds to or raises a ratchet baseline (react-hooks warnings, file-size ceilings, design scale) unless the commit message gives a `baseline-raise:` reason. A planning turn can no longer run a command that changes files. Throwaway scripts go in the run's own scratch folder, and stray `_*.cjs` helpers aren't swept into commits or counted as code changes on your ticket.
- **Faster: reading a big backlog.** Agents can count tickets by status, type, parent or assignee in one call, and read about 300 tickets per call in the one-line index view instead of about 5.
- **Clearer: "Copy chat diagnostics".**
  - A run that recovered from its own errors reads as completed, and a copy taken mid-run says the verdict is pending.
  - Figures say which run they describe, with chat totals alongside.
  - The size budget keeps your edits, commits and errors, plus your last message and the final reply, ahead of file reads.
  - A sub-agent that ended on a question is flagged instead of shown as done.

## [2026.10.192] — Kimi Code tested and placed from your own machine

- **Fixed: Kimi Code tested and placed from your own machine.** Since 2026.10.191, Kimi Code could drop behind the gateway, and pressing **Test** on it said it was "reachable only from a machine of your own". The editor calls Kimi Code itself, but the server can reach Kimi Code only through a Builderforce runtime, so it never saw your Kimi calls and an old warning on the account never cleared. The server now leaves out of its health check any account it cannot reach and marks it in the order (`callableByGateway: false`). The editor judges Kimi Code by your own credential, so it goes first again where your order puts it. **Test** (in the Connections picker and in the composer's Status tab) now sends one small real request to Kimi from this machine. It reports either that the account works, with the model it used, or Kimi's own HTTP status and message: reconnect for 401, wait for your plan's usage window for 402 or 429. Other providers are still tested by the server.

## [2026.10.191] — Your connected accounts are used in your order, and each kind of turn gets a model suited to it

- **Fixed: "use my connected accounts" always ran Kimi Code first.** The editor tried the Kimi Code subscription it calls itself before the gateway on every turn, so the order you set on the server never applied. The editor now reads that order (`GET /llm/byo-order`) for each turn and puts Kimi Code where the order puts it: first only when it heads your healthy accounts, otherwise after the gateway as a fallback. In Hybrid Auto your own accounts are tried before the platform pool.
- **Changed: models are picked by the kind of turn.** Planning and code review lead with the strongest models (Claude Opus, GPT‑5.x, Kimi K3). Writing code leads with the best coder for its cost (Claude Sonnet ahead of Opus). Builds, compiles and test runs use the cheapest capable model. Chat keeps your own order. Providers you have not ranked follow the coding order instead of alphabetical order.
- **Changed: code review is its own role.** The ship reviewer and a run's diff review are sent as `review` (strong models); a delegated build-and-test child stays `verify` (cheap) and keeps a read-only tool set. A `ROLE_MODELS.verify` pin still applies to reviews when no `review` pin is set.
- **Fixed: a refused model no longer skips the rest of its account.** A 403 (for example a model your plan does not include) or an API-key 429 drops only that model; 401, 402 and a subscription's 429 still skip the account for the turn.

## [2026.10.190] — The agent never switches branches over your uncommitted changes

- **Fixed: an agent run could switch the branch of a checkout that had uncommitted changes.** `run_command` ran `git checkout <branch>` / `git switch` / `git checkout -b` as written, so git either carried your pending edits onto the other branch or stopped halfway. It now checks the working tree of the checkout the switch would affect (including one reached with `cd`, `pushd`, `git -C`, a subshell or `bash -c`) and, when anything is pending, refuses without running it. The refusal tells the agent what to do instead: put the work on a branch with `git_commit` and `branch` (which commits through a worktree and never moves your checkout), read another branch with `git show` / `git diff`, or work on it side by side in a git worktree. Restoring a file (`git checkout -- path`, `git checkout src/a.ts`, `--ours` / `--theirs`) still works. When the checkout's state cannot be read (the status check times out, or the directory cannot be passed to git safely) the switch is refused rather than let through.
- **Fixed: `git_cleanup_merged` left a ticket branch's worktree behind.** It compared the worktree's unresolved path against git's resolved one, so the worktree was never removed and the branch could not be deleted. Every git tool now uses one worktree location (`../<branch>-wt`), and cleanup removes it however it was created. A worktree that still has uncommitted changes is kept (and its branch is not deleted), with a message to commit or discard them first, instead of being force-removed.

## [2026.10.189] — Agent runs read a large file once instead of looping, and Kimi Code runs use Kimi's real context window

- **Fixed: `read_file` re-served line 1 whenever the model paged with `offset`.** On a small read budget the run looped over the same window (chat #149169 read one PRD six times). A widened read now keeps the requested offset and only drops `limit`, so paging moves forward.
- **Fixed: `local/kimi-code/*` runs had an unknown context window.** Kimi's `max_context_size` (262,144 for kimi-for-coding) now reaches the run, so file reads, window fit and @-mention budgets are sized to it instead of the small defaults.
- **Fixed: a deleted ticket dragged the chat's "% complete" down.** The chat rail's % rollup counted tickets the server had deleted as incomplete work, so a chat with 6 done + 1 deleted read 86% · 6/7 instead of 100% · 6/6. Deleted tickets (`exists: false`) are now excluded from both the brain-ui rollup and the rail's per-ticket progress mapping, so the shown % only counts work that still exists. (This fix was originally credited to 2026.10.188, which was never packaged or installed — it first shipped in this 2026.10.189 build.)

## [2026.10.188] — (never released; see 2026.10.189)

_Unreleased build. The deleted-ticket "% complete" rollup fix originally credited here first shipped in 2026.10.189 — see that entry._

## [2026.10.187] — A finished run ends with its report instead of asking you how to proceed

- **Fixed: a run that had made its changes and passed its type-check could still be paused with "This run has stopped making progress — progress check 3".** The guard that spots stuck runs missed edits made to several files in one call. It also missed type-checks run in the background, so it counted the wrap-up turns as no progress. On its second warning it also forced an edit-only turn, which made the model invent an edit. Now each file in a multi-file edit counts as a change, and a background check counts once its result comes back. A run whose changes have passed a check is first asked to finish if it is done, then gets a final turn with no tools to write its report. A run that has already changed code is never forced into an edit-only turn.

## [2026.10.186] — The @/# pickers no longer starve when a late policy frame arrives

- **Fixed: the composer's `@` (mention) and `#` (ticket) typeaheads both read the platform policy non-reactively, so a `platform.policy` frame arriving after the webview mounted left both pickers frozen on the default-denied (offline) source — and both `@` and `#` stopped working at once while signed in.** The picker hooks now read the offline decision through the reactive `useCapability('connected')` hook, which subscribes to `subscribeWebviewPolicy` and re-renders the roster on the correct source (server vs local fallback) whenever a late frame lands. The local candidates (live sub-agents, persona agents, the device's own tickets) are always listed — a union, never a swap — so a late or denied frame can never starve the pickers. A new mounted test (`webview/src/chat/pickerPolicyFlip.test.tsx`) drives a real late `platform.policy` frame into the actual `useTicketRail` hook and asserts the roster re-derives to the union.

## [2026.10.185] — The ▶ on a chat under 100% actually continues the work

- **Fixed: clicking the Resume (▶) on a chat under 100% with no journaled interrupted run only opened the chat — nothing was sent, no run started.** The open-only path went through `onOpenChat` alone, skipping the composer's send. Now ▶ always continues the work through the composer: a journaled run sends its full journaled continuation, and an open-only chat sends a continuation scoped to its linked tickets ("Continue this chat's unfinished work. Linked tickets: N done, M open (P% complete). Continue only this chat's task…") — so the run picks up this chat's work and never another session's.

## [2026.10.184] — Every chat under 100% gets a Resume ▶, not just the interrupted ones

- **Fixed: chats under 100% showed no Resume (▶) action unless they had a journaled interrupted run.** The play button had been coupled to the recovery journal, so a chat that finished its turn normally but still had open tickets offered no way to continue. Now **any chat under 100% that isn't running shows the ▶ action.** When the chat has a journaled interrupted run, ▶ resumes it (opens the chat and sends the continuation, as before). When it doesn't, ▶ simply opens the chat so you pick the work back up — no turn is sent.

## [2026.10.183] — A push is checked against your code as it is now

- **Fixed: `git_push` kept refusing with a typecheck error that was already fixed.** The pre-push checker saved each file's result by that file's own contents. A typecheck covers the whole package, though, so an unchanged file could keep an old failure caused by a sibling file after that sibling was fixed. Failing results are no longer saved: a failure is checked again on every push, and only passing results are reused.

## [2026.10.182] — The agent stops recalling the same facts over and over

- **Fixed: a run could repeat the same `recall_facts` call before every search, indefinitely.** A repeat of the same recall in one run now returns a short note pointing back to the earlier result instead of running again, and the agent is told to recall once per topic instead of before every read. Saving a new fact clears this, so the next recall picks it up.

## [2026.10.181] — The agent makes the change instead of re-reading files

- **Files come back whole.** A file that fits in one read is returned whole on the first read, and a request for a small window of it returns the whole file too. The agent no longer reads one file in five slices.
- **The agent sees what it already has.** Every turn lists the files already read in this run and whether each is unchanged, changed, or may have changed. That includes the turn right after you send a message mid-run, so "make the changes" no longer sets off another round of reading.
- **A run that only reads is steered to act.** After 6 turns or 18 calls in a row that only read, the run is told to make the first edit with what it already has, or to give its answer. If it keeps reading, it moves to a stronger model and then pauses to ask you.
- **Nits no longer block a push.** The pre-push reviewer now separates blocking defects from advisory notes, and only blocking defects refuse the push. All of them are listed at once, so they can be fixed in one pass.

## [2026.10.180] — An interrupted chat shows a Resume action, unless it is already done

- **Resume (▶) on interrupted chats.** Every chat-history row whose run was interrupted and whose tickets are not yet 100% complete now carries a Resume (▶) action — the same one-click resume the dedicated interrupted rows use. A chat whose linked tickets are all complete (or whose resume is already in flight, or is already running) stays as a dedicated interrupted row instead, so nothing is listed twice and Resume is never a no-op. The rule lives in `interruptedRowPolicy.ts` and is covered by 17 unit tests.

## [2026.10.178] — Test checks always run your own installed tools

- **Fixed: pre-push test checks could fail with a path that does not exist.** The test runner launched `npx --no-install <pkg>`, and npx's upward walk could land in a stale cache-only `node_modules` (holding only `.vite`) one directory up, synthesizing a nonexistent `vitest.mjs`. The runner now resolves `<pkg>`'s bin by walking up from the project to the nearest real `node_modules/<pkg>` install, so every check runs the owning package's own installed copy.

## [2026.10.177] — The Visualizer runs only when you press Run, and never blocks typing

- **Fixed: typing stalled for 0.5–4 seconds whenever the knowledge graph rebuilt.** VS Code's own CPU profiles blamed the extension for 50–95% of each stall: the whole-repo graph (its fingerprint, layer matching and ranking) was rebuilt on the editor's thread on every save, on opening the Visualizer, for the run-delta card and for the agent's code checks. Every graph build now runs in a background worker that reads the folder's store itself.
- **Changed: the Visualizer does nothing until you open it and press Run.** This release disabled startup indexing by default. Opening the panel shows the last picture you built; Run builds it once and starts live tracking for that folder; closing the panel stops it.
- **Changed: after Run, edits arrive as small updates.** A saved file updates only its own nodes and edges; the whole graph is refreshed in the worker at most every 30 seconds while something changed (a branch switch touching 200+ files refreshes it once).

## [2026.10.176] — A chat waiting on your answer keeps its “?” after you reload

- **Fixed: a chat paused on a question lost its “needs an answer” (?) marker when you reloaded the window or reopened the panel.** The history marker only read the live run-state, which is empty after a reload, while the chat diagnostics (derived from the persisted transcript) still listed the question. The marker now also derives from each chat's stored messages through the same `selectPendingAskUser` predicate the in-chat banner and diagnostics use, so a chat blocked on a question keeps its (?) — and the marker can never disagree with the banner.

## [2026.10.175] — Typing no longer stalls while the workspace is indexed

- **Fixed: keystrokes lagged for 1–5 seconds while Builderforce indexed a large folder.** The extension was still shipping an older copy of the memory library whose `.gitignore` matching ran as one long block on the extension host. Every bundle now uses the single, current memory release (with cached ignore matching that yields between batches), and packaging refuses to build when an installed dependency is older than the version the extension declares.

## [2026.10.174] — The code analyzers no longer take the extension host down, and run only when you ask

- **"Copy chat diagnostics" now names the question the chat is waiting on.** When a run ends by asking you something (an `ask_user`), the report previously read as if the run had simply finished — the chat is actually blocked on your answer. The diagnostics now list the pending question(s) under a "Questions pending" line and raise a Signal saying the chat is waiting on a human, so a capture makes the blocked state obvious instead of looking done.
- **Fixed: the extension host crashed every ~13 minutes on a large workspace, closing every chat with it.** The background code analysis of a ~20,000-file folder sent its whole result back from its worker as one message; copying that message grew past what the process could allocate, and Electron ends the whole extension host when that happens (the worker's own memory limit does not cover it). The result now comes back in bounded slices, and a result too large to send is refused with a clear error instead.
- **Fixed: a crash during the analysis no longer repeats on every restart.** Before the analysis starts, BuilderForce now records that it is running. If VS Code finds that record on the next start, the previous run took the extension host down: the analysis is skipped for that folder until its commit changes (or for 24 hours when the folder is not a git repository), and the BuilderForce output channel says why. Run **BuilderForce: Retry Code Analyzers** to analyse it again right away. Reloading or closing VS Code during an analysis is not treated as a crash.
- **Fixed: an analysis whose analyzer failed was counted as complete.** It is now logged as failed and runs again the next time you ask, and an analysis that ran out of memory or produced too large a result is not retried for the same commit.
- **Changed: opening the knowledge view on a sub-folder analyses that sub-folder only, not its whole workspace folder; closing the view cancels an analysis that has not started yet.**
- **Changed: the bundled code analyzers never run on their own.** At the time of this release the background index tracked files, symbols and facts. The heavy analyzer ran on request through opening the knowledge view on a folder, running a review, or a chat code action. Analyzer checks queued by an agent run still finish while you are idle.

## [2026.10.171] — Agent commits and checks no longer pop up Terminal/CMD windows on Windows

- **Fixed: on Windows, an agent commit (and the pre-push checks and code analyzers) opened a visible Terminal/CMD window.** Their npm/npx and Node tools were launched with VS Code's own `Code.exe`. That program has no console window to share, so the commands it started, such as npx running vitest or the analyzers running git, each got a new, visible window. They now run under your installed Node 20+ (falling back to the editor's own Node only when none is found), so their commands stay hidden.
- **Fixed: the verifier no longer lets a repository's own files stand in for system tools.** Programs it starts by name (git, node) are looked up on PATH, cmd.exe comes from the Windows folder, and cmd is told not to look in the repository folder first. So a `git.exe`, `node.exe`, `cmd.exe` or `pnpm.cmd` placed inside the repository being checked is never run instead.

## [2026.10.170] — The run-delta card expands with a chevron, and Open details sits in the header

- **Changed: the run-delta card's "Expand Details" button is now an icon-only chevron**, matching the arrow pattern used elsewhere in the panel, instead of a word button in the body.
- **Changed: "Open details" moved out of the card body into the panel header**, beside the other header icons, so the body is findings only.

## [2026.10.169] — A reviewer glitch can no longer block your push

- **Fixed: the ship gate no longer fabricates a blocking "changes requested" when the reviewer model fails to return a parseable verdict.** A non-JSON or malformed reviewer reply is now treated as a transient reviewer failure: the gate retries the review on the next available non-author model and only reports the review as unavailable if every candidate fails. Previously one glitchy reply on the only reviewer model recorded a bogus `changes_requested` that wedged the push.

## [2026.10.168] — The run-delta card is collapsed by default, and its actions move to the header

- **Changed: the run-delta card now starts collapsed.** The headline and blast-radius band are always visible; the per-dimension verdict rows, pending analyzers and prediction block appear only after clicking **Expand details** (an `aria-expanded` toggle, localized in English and Chinese). The summary is no longer buried under rows you have not asked for.
- **Changed: the run-delta panel's actions (Resolve, Copy diagnostics) moved from the body into the panel header**, beside the title. The body is findings only.

## [2026.10.167] — The run-delta card is collapsed by default, and its actions move to the header

- **Changed: the run-delta card now starts collapsed.** The headline and blast-radius band are always visible; the per-dimension verdict rows, pending analyzers and prediction block appear only after clicking **Expand details** (an `aria-expanded` toggle, localized in English and Chinese). The summary is no longer buried under rows you have not asked for.
- **Changed: the run-delta panel's actions (Resolve, Copy diagnostics) moved from the body into the panel header**, beside the title. The body is findings only.

## [2026.10.166] — The chat history's "% Complete" ticket chip is back

- **Fixed: each chat-history row stopped showing its linked-ticket `% Complete`.** The previous release's idle-age chip change dropped the `ticketProgressPct` field the row feeds into its shared `ChatTicketStats` chip, so the column rendered nothing even though the data was there. Restored the pass-through; the row again shows the linked-ticket completion percent beside the ticket count.

## [2026.10.165] — The chat history shows a chat's idle age and auto-archives stale chats

- **Added: each chat-history row shows how long since the chat was last touched or last executed (e.g. `5D`).** The chip appears beside the linked-ticket stats, so a stale chat is obvious at a glance. The age is computed from the chat's `updatedAt` and rendered by the shared `ChatHistoryRow`.
- **Added: chats idle for longer than a configurable threshold auto-archive.** The sweep runs when the conversation list loads or the threshold changes, archiving any live chat whose idle age meets or exceeds `builderforce.history.autoArchiveAfterDays` (default **5** days, `0` disables it). The open chat and any chat with a live run are never auto-archived. The threshold rides `init`, so an already-open panel follows a settings change without a reload.
- **Fixed: a ship's close-out no longer records a review over a self-review the review gate refuses.** The close-out step now only records the review on the ticket when an independent reviewer approves it; a self-review path the gate rejects is not written as the run's review.

## [2026.10.164] — A docs-only epic no longer pins at 75% after every child is done

- **Fixed: a completed epic showed 75% instead of 100% when its delivery was documentation-only.** The epic health tier capped any "complete" epic at 75% whenever it had a live execution and no coder run left a non-documentation file. That was over-broad: a docs-only change (telemetry baseline, specs edit) ships nothing any evidence-policy check could fail, so there is nothing "unsupported" to withhold. The epic tier now treats a docs-only delivery as delivered — reusing the ship-gate's own `fileIsUnchecked` rule, so the health read and the gate agree — while a run that produced no delivery record at all still caps at 75%.

## [2026.10.163] — A docs-only change can close its ticket without a branch

- **Fixed: the ship gate refused to mark a ticket done on a branch with no upstream even when the change was docs/copy only.** The completion gate failed closed whenever the outgoing change could not be computed — but for a run whose files are all outside every check the evidence policy could run (markdown, copy, images), there was nothing to verify: the identical files pass the gate with zero checks once an upstream exists. The gate now treats such a run as clear (still refusing the moment any source file is involved), and the run's own delta ticket closes under the same rule — unless the run's evidence holds a failing check or a placeholder is outstanding.

## [2026.10.162] — The chat rail always shows a ticket's lane, never a blank "not started"

- **Fixed: two tasks under an epic showed as "not started" with no lane.** The chat rail's ticket status came straight from the stored record. A task filed on this device — or one whose record had an empty status before a platform refresh filled it — carried no lane, so the chip's meta line rendered an empty status (read as "not started"). The rail now resolves a missing/blank status to the board's not-started lane (`backlog`) and derives the done-percentage from that resolved lane, so every linked ticket shows a real status and correct progress.

## [2026.10.159] — Targeted tests: relative paths, x.<part>.test.ts found

- **Targeted verify tests actually run.** The verifier now passes co-located test paths relative to the owning package, so `vitest run`/`jest` no longer exit "No test files found" on an absolute Windows path that matches nothing — a test that never ran was being recorded as a failure.
- **More co-located tests found.** A changed `x.ts` now also finds `x.<part>.test.ts(x)` beside it (e.g. `session.mint.test.ts` for `session.ts`), not just the four direct `x.test/spec.ts(x)` candidates.

## [2026.10.158] — Offline chat reads answer instantly, and a stalled host says so

- **Signed-out or offline, the chat list and chat open right away.** The local spend projection no longer waits on a platform spend read that can block for its whole timeout when offline — it answers from the cached figure (or the device's own estimate) and lets the server figure land in the background for the next read. No more "Request timed out" or "Could not start a chat" just because the network was down.
- **A slow extension host names itself.** One event-loop stall monitor runs at activation: whenever the host blocks longer than a second it writes a line to the BuilderForce output channel ("extension host stalled: …ms block"), so a host busy with a heavy load is visible where it can actually be read instead of surfacing only as webview request timeouts.

## [2026.10.157] — Every view fills the panel, and names show

- **Map, Graph and Mind map stay in view.** The picture starts at the top of the panel instead of being pushed a whole screen down, and Fit brings it back.
- **Names appear.** Station and folder names now draw as soon as they are ready.
- **Works in a narrow editor.** Beside Source Control, the scene keeps its full height and the controls wrap onto a second row, so Legend, + / − and Fit stay reachable.
- **Move through the picture.** Pan, rotate, tilt, zoom and Fit buttons sit bottom-right in every view; in 3D, Up and Down travel through the stack. Shift+wheel or a trackpad scroll pans; the wheel zooms.

## [2026.10.156] — The knowledge view draws where you look

- **The picture fills the view at any width.** The map, the graph and 3D are sized to the panel you give them, including a narrow editor beside Source Control. No blank bands or cut-off pictures.
- **Fit brings the whole picture back** instead of pushing it off screen.
- **Move through 3D.** Pan, tilt, rotate and zoom controls sit in the bottom-right corner, so you can travel up and down a tall stack.
- **See what every shape means.** A Legend button lists every shape, line style and colour, and the same shapes are used in every view.

## [2026.10.140] — One folder, many systems; reviews map in minutes; sync sends one small pack

- **A folder of many systems reads as many systems.** Each repository or project in the folder is its own system. Lines are grouped by system and shared out fairly, and the header starts at the system you are in. There is no file-count cap.
- **Stray copies are found, and you choose.** When two systems are near-identical copies, the review names the likely stray and why. It offers a one-click Exclude, so the map shows only the real code.
- **The map is complete in minutes.** A review now maps every file first, then judges in the background within a budget (500 files by default). A slow file can no longer stall the run: reads time out after 5 s and extraction after 10 s, and five failed judgements in a row stop judging. A new review takes over from one still judging.
- **Sync sends one compact pack, and only what changed.** The server copy is updated with a single binary pack instead of thousands of per-file requests. The extension works out the exact difference, skips bodies the server already holds, and sends only that difference.
  - A file whose path contains a control character is skipped and listed as failed, instead of stopping the sync.
- **The agent files tickets on your device, and a copied chat report fits a paste.** When the agent breaks work into tickets, they are saved locally first and sent to your account in batches when sync is on, so a large plan no longer hits the server's rate limit. "Copy diagnostics" now stays under 48,000 characters, below the 50,000-character paste limit.

## [2026.10.139] — Watch a review run, in parallel, and keep the map offline

- **Open a review and watch it work.** "Review a folder" and "Re-review this folder" now open a Run panel (Run details):
  - a phase timeline (plan, extract, judge, compare, write) with rate and time left;
  - lanes that show which file each worker thread is on;
  - the steps as they happen;
  - failures, each with a Retry. Retry marks the failed files as owed and goes through the usual plan, estimate and confirm;
  - the last 20 runs per folder. A run cut short by a crash shows as "interrupted".
- **Reviews run in parallel.** Files are read on worker threads (up to 8, one fewer than your cores), and 4 files are judged at once. One shared limiter keeps model calls to 6 at a time and halves that after a rate limit, so the provider sees no extra load. The stored result is the same as a one-at-a-time run. If a worker cannot start, the review carries on in the editor and the panel says so.
- **The map works offline, linked or not.** The knowledge view always draws from the copy on this machine. The server is a replica that a background queue keeps up to date. The queue survives sign-out, rate limits and crashes, and sends rows in chunks the server accepts. A folder that only the server has is drawn read-only. "Use the server's copy" seeds the local copy from the server.

## [2026.10.138] — "Use my connected accounts" works with Kimi Code

- **Your connected accounts answer first.** "Use my connected accounts" now tries the accounts this editor calls itself, such as Kimi Code, before the workspace's server-side providers. It no longer fails with "no provider is connected on this workspace" when Kimi Code is your only account. It never falls back to on-device models or the free pool.
- **Clearer failure notices.** If your account cannot take a turn, the error names the account and the reason. The fallback notice no longer says "on this device" for a hosted account.

## [2026.10.137] — The knowledge view looks like its design and says what you are looking at

- **Every "Not set up" says why and what to do.** Examples: "no file has churn yet — review again to collect it", or "the server sent only 119 of 3,038 files". When the map has only part of the repo, it says so.
- **Copy diagnostics explains the picture.** It reports:
  - where the map came from;
  - how many files carry each kind of data;
  - files with no layer;
  - lines and entry points;
  - scope;
  - what "0 here" means;
  - why the findings counts differ.
- **Tower is a transit map of towers.** It shares the Map's layout and lines, and each part is a tower:
  - height is size;
  - fill is coverage, with a dashed shell when nothing is covered;
  - colour is colour.
  
  Lines become pipes, and data stores are tanks. The WebGL view is still there, as **3D**.
- **The System view.** Each layer is one coloured row of up to six cards, with "+N more" opening List. Arrows say how each layer calls the next, and a row shows the data stores and outside services. Parts with no layer collapse into one "Not layered" row instead of a tile per file.
- **The Act panel.**
  - It opens with "At {part} · N issues" or "On this path · N to act on", with the fix queue at the top.
  - It shows up to three cards. When nothing needs action, a ✓ card points you to a next question.
  - "This path is done when…" stays at the bottom.
  - The findings counts agree everywhere, and pins carry the same numbers here as in the left rail.
  - Importance reads "#3 of 40", and anti-patterns read as words.
- **Controls no longer cover the map.**
  - **Names:** stations are named by their last folders ("vscode/src"), and lines by their package.
  - **Config files:** root config files fold into one station.
  - **One note:** the ask bar shows one note, not two.
  - **Status strip:** it says "Out of sync" or "not reviewed on this machine" instead of a green "Synced" next to "0 here".
- **Coverage from what your tests reach.** With no coverage file, a part counts as reached when a test imports something that calls it, and it is labelled "reached", never "covered".
- **The design's fonts and colours:** Inter and JetBrains Mono, bundled so they work offline.

## [2026.10.134] — Copy diagnostics names the workspace, not just the tenant

- **Copy diagnostics now shows the workspace you are acting as, next to the tenant.** The `Tenant:` line came from your token's own claims; the workspace the panel has selected (the one platform writes go to) was never shown. When those two disagree you get 403 "Project belongs to a different workspace" on every ticket/tool write — the report now prints both, and flags the mismatch directly.

## [NEXT] — Knowledge packs answer in chat

- **A loaded knowledge pack answers your questions.** Ask in chat, or let the agent and Synapse look things up, and the pack's knowledge is used too. It works even when no folder is open.
- **Loaded packs come back on their own.** They are ready again the next time you start the editor, with no need to load them again.
- **Packs show in the knowledge view as read-only.** You can browse a pack's graph beside your reviewed folders. Reviewing or editing one is refused, and the message tells you to use **Update Knowledge Pack**.
- **Update keeps the new facts when the source folder moved.** Pick the folder's new location and what the re-review finds is kept in the pack.
- **Create skips the review when nothing changed.** If the folder's last review is still current, the pack is written straight away.
- **A pack holds only its own folder.** Creating a pack no longer pulls in the knowledge of other reviewed folders.
- **Same-named folders get their own packs.** Two folders both called `docs` no longer overwrite each other's pack.
- **Update follows the folder.** Files you deleted leave the pack, and the search cards are rebuilt from what the pack now holds. A moved folder's claims are no longer counted twice.
- **A pack never overwrites a folder you have open.** Starting the editor no longer replaces that folder's live knowledge with an older pack.

## [2026.10.133] — The knowledge view matches its design, and big repos draw their whole map

- **Open a station.** Click a station for its card: files, owners, risk, and Callers, API, Patterns and Enter. **Enter** goes down a level, from station to files to symbols. The level path shows where you are, and **Out to** steps back. If the map changes under you, the view steps back out and says why.
- **Unfold a station in place.** Its files fan out round it as satellites you can tab to and select.
- **Where lines end.** Data stores and outside services (Postgres, KV, LLM, GitHub, Stripe, mail, Slack, OAuth) are drawn as ends of the lines that reach them. Lines that share stations get their own lanes and never overdraw.
- **Questions work at every level.** "Who calls this?" and the other questions light up files inside an entered station too.
- **A staged fix flow.** Preview the change, queue it, run checks (type check, tests and the unused-code report), then apply. Every applied fix can be undone, and undo refuses when the files changed since.
- **Simulate a path.** Step through a line hop by hop, or run it to the end.
- **Try an API route.** The API panel sends a request to your local dev server and shows the response. Only the origins you list in the settings are allowed.
- **Sync shows what differs.** It lists the files that differ from the server and why.
- **Coverage shows how it is set up.** It reads your coverage config and shows the shape of your tests.
- **Panels show where each fact comes from**, and you can pin a panel open.

- **No loading screen.** The view opens on the last graph you saw and fills in as the review runs.
- **The map covers every file.** On a large repo the map used to show one line with one stop. Stations and lines now come from an outline of every file, and folders roll up so the map stays readable. When the outline is capped, the map says how many files it shows.
- **A status strip.** It shows sync state, whether this folder matches the server, and a commit scrubber, on phones too.
- **A cleaner header.** The header has the scope, an ask bar with the screenshot button inside it, and Coverage · Patterns · API · Sync. It also has **Risk overlays** and a **⋯** menu for Review, Copy diagnostics and Before/After. It stays on one line; below 900px the panels fold into one menu.
- **Views and questions sit on the map.** So do zoom in, zoom out and fit, on every view. **More questions** includes every old lens.
- **Act cards.** They are numbered actions with Apply, Prompt and Show, plus "Keep this run as a test", "This path is done when…" and the details, open by default.
- **Paths.** The full-size sequence view is one click from the path strip. Cycles are drawn dashed with ⟲. **Show files** now works for files that were not loaded yet.
- **Rovr** clears the remembered map on sign-out or when you switch workspaces.
- Built on builderforce-memory 2026.10.43.

## [2026.10.131] — Shell scripts are code; the new per-file data reaches every file

- **Shell scripts are code, not docs.** They no longer show up as documents. `[[x]]` inside code is no longer read as a link, so no "missing" doc nodes appear for it.
- **Every file gets the new per-file data on its next review.** That data is complexity, coverage, churn, owners, patterns and routes. Stored reviews are re-extracted once, so files that have not changed get it too.
- Built on builderforce-memory 2026.10.40.

## [2026.10.130] — Paste a screenshot, find the code; the knowledge view is a map

- **Paste a screenshot.** Paste, drop or pick a screenshot in the ask bar. A vision model reads the visible text. The text is then traced through your translation catalogs and source to the files that show it, plus one import further. Each match says how it was found: exact, catalog or import. **Diagnose with the agent** hands the path and its findings to the agent.
- **A transit map of the code.**
  - Lines run from each entry point through the layers (entry, presentation, application, domain, infrastructure) to stores and outside services.
  - Stations are areas of the code. Ends with nowhere to go are marked.
  - A path strip steps through the selected line.
- **Questions replace lenses.** The questions include "Where does it go?", "What is wrong?", "What has no test?", "What patterns are here?" and "What changed?". Every old lens is still reachable.
- **Views:** Map, System (N-tier), Graph, Mind map, Tower 3D, Heat, List and Sequence. Overlays let any metric drive any channel: anti-patterns, complexity, coverage, usage, churn, changes or owner can set colour, size or height, ring or fill, line width, pulse or outline.
- **Panels:**
  - Sync shows this machine against the server, with every skipped file and its reason.
  - Coverage.
  - Patterns.
  - API: routes, with an OpenAPI skeleton or Postman export.
  - Fix queue: a deterministic fix for unused code, which only runs on a clean work tree and never touches your edits. Other kinds of finding go to the agent as a prompt.
  - Simulate: the agent writes and runs a test for a path.
- **New per-file data:**
  - Cyclomatic complexity.
  - Coverage, read from your coverage files.
  - Churn, from git.
  - Owners, from CODEOWNERS.
  - Detected patterns.
  - HTTP routes.
  - The rule that placed each file in its layer.
- **Layers are placed by folder, then by name, then by import direction.** Far fewer files are left with no partition, and the server and local graphs now agree.
- **Fewer unrelated files in a review.** Scratch copies (nested checkouts, `.worktrees`, `*.local`, vendored `_*_src` folders) are skipped. Each skip is reported in Sync.

## [2026.10.129] — The knowledge view is a picture, not a list

- **A 2D graph is the default view everywhere.** It needs no WebGL. Partitions are drawn as bands, nodes are sized by importance and toned by the active lens, and you can pan, zoom (wheel, pinch or buttons) and click the nearest node. The view used to fall back to a plain file list whenever WebGL or motion was unavailable.
- **A mind map of the folder.** It shows each top-level folder, its subfolders and its most important files, with counts, and each branch is toned by its worst finding. Click a folder to focus its files.
- **3D stays available wherever WebGL exists.** Reduced motion now turns off only the camera flight. The list remains as an accessible alternative.
- **Deterministic insights in every view.**
  - Headline metrics: files, links, findings, cycles, layer violations, duplicate sets, unused code, broken links and stale facts. Each tile opens the lens that explains it.
  - Charts of what the folder is made of, the most-referenced and most-referencing files, the layer pairs that depend on each other most, and findings by kind. Clicking a bar focuses those nodes.
  - Everything is computed from the graph. No model call is made.
- **The selected chip is readable.** The editor's "soft accent" used to be an opaque link colour, which put light text on a light fill. It is now a tint.
- **Copy diagnostics says why.** It reports WebGL and reduced motion separately, how many nodes were drawn versus the total and why, nodes, edges and findings by kind, and the last review's throughput.
- **Reviews read and extract files in parallel.** This uses `@seanhogg/builderforce-memory` 2026.10.39. Eight files are in flight by default. The stored result is identical to a one-file-at-a-time review, and Stop still ends at a file boundary.

## [2026.10.128] — Portable knowledge packs

- **Portable knowledge packs.** Four new commands — **BuilderForce: Create Knowledge Pack**, **Load Knowledge Pack**, **Export Knowledge Pack** and **Update Knowledge Pack** — turn a reviewed folder's knowledge into one `.bfpack` file any LLM can use. Create reviews a workspace folder and writes the pack into `.builderforce/knowledge/packs/`; Load opens a pack and makes its graph queryable in chat and Synapse retrieval; Export writes a pack anywhere; Update re-reviews the pack's source folder and merges in what changed.

## [2026.10.127] — A role-gate refusal now says who refused and what role you need

- **A refused step names the gate.** When the platform refuses a tool for lack of a role — for example "developer required, caller is contributor" — the diagnostics now show the required role, the caller's role, and what would clear it, instead of an unexplained refusal. Your tenant role is captured with the diagnostics so the report shows what the server saw.
- **The built-in tool catalog is role-filtered.** Tools your role cannot call are no longer advertised to the model, and terminal ticket-capture refusals are recorded as learnings rather than retried.
- **`@seanhogg/builderforce-memory` 2026.10.38, applied everywhere.** The parallel judge/compare pool honours Stop, and over-long reference slugs in document extraction are capped.

## [2026.10.126] — The panel opens at once, and a model you picked says why it could not run

- **The panel no longer waits on the network to open.** Everything it needs from the gateway now loads in the background, so a slow or silent request cannot hold it on "Connecting…". Late answers fill in as they arrive, and requests that never answer now time out. A slow step is named in the BuilderForce output channel.
- **A picked model that cannot run says so.** In Hybrid, a pick this machine cannot authorize, such as an expired Kimi login, used to be replaced by free models with no explanation. The chat now names the pick and the reason, once per run, with secrets and your home path removed.
- **Requests stay in the right workspace.** A token that does not belong to the selected workspace is no longer used, including during a workspace switch or after signing out.
- **The activation network check no longer reports a false failure** when other requests happen to be running at the same time.
- **`@seanhogg/builderforce-memory` 2026.10.38.** The extension's installed copies had fallen behind the versions it declares.
- **Signed out is no longer a wall.** The chat panel and sidebar work without an account: chat with a local model or your own provider keys; with no route available, an inline banner offers Sign in, Connect a provider, or Use a local model instead of replacing the chat.

## [2026.10.125] — A run that keeps re-reading the same thing is told to move on

- **The no-progress breaker actually fires now.** A run whose calls keep being answered from its own read cache is circling, and the counter that catches it is now the single instance the Brain feeds and the kernel persists — a duplicate the Brain never updated meant the breaker could not fire across a step yield. The agent is steered to change something or hand off, instead of repeating the same read.

## [2026.10.124] — The prompt returns to the footer, and typing keeps up

- **The prompt lives in the footer again.** The composer moved back out of the panel header (where #6430 had put it) into the footer's composer slot, so the input sits with the conversation instead of beside the logo.
- **Typing in the prompt is responsive again.** The recipient placeholder ("Message {name}…") is computed once per recipient instead of on every keystroke, and the per-keystroke lag that had crept back into the composer is removed.

## [2026.10.122] — A folder review keeps its place

- **A review stays on screen.** The Visualization panel no longer jumps to Changes while a folder review is planning or running. Agent edits are still counted, and you can switch views yourself.
- **Switching views no longer stops a review.** Leaving the Knowledge view keeps the review going.
- **Large folders no longer fail with "knowledge.call timed out".** Preparing a review can take as long as it needs, and so can the folder picker.
- **The knowledge graph rests when nothing moves.** It only draws when something changes, and not at all while hidden.

## [2026.10.121] — Fewer false "has this run stalled?" questions

- **A run that is working keeps working.** Real edits to files it has already opened now count as progress, so it no longer stops to ask you how to proceed.
- **Earlier warnings fade once a run is moving again.** Unrelated hiccups across a long run no longer add up to a question.
- **Stuck runs are still caught.** A run repeating itself, or making small changes that lead nowhere, still stops and asks.

## [2026.10.120] — Stop pressed right after Send now actually stops the run

- **Stop no longer gets dropped in the setup window.** Pressing Stop in the moments after you send — before the run's loop has marked itself busy — now still reaches the run and cancels it, instead of being silently ignored. What you type while it stops is still held and sent after.

## [2026.10.119] — Faster on big histories, and clearer about where a model runs

- **Your message shows as soon as you send it.** It no longer waits for local storage, and neither does the original request on a ticket.
- **Saving no longer slows down as your history grows.** Each save writes only what changed. The first start after this update moves your history to the new format once.
- **Typing stays quick while a reply streams.**
- **Chat shows which model answered.**
- **Hosted models are no longer called "on this device".** Kimi Code runs on Kimi's servers using your own account.
- **After installing, reload every VS Code window.** A window still on the old version keeps saving to the old file.

## [2026.10.117] — Stop means stop, and nothing you type is lost

- **Stop acts at once, wherever you press it.** It drops turns still waiting to send, and you can cancel a single stage of a run.
- **What you type before a chat exists gets there.** It stays visible and removable while it waits, and comes back to the composer if the chat can't be created.
- **Unsent words survive a restart.** They are kept on your device and come back once.

## [2026.10.115] — See why a review failed

- **A failed review says why.** The Knowledge tab shows the reason under "The review failed", and **Copy details** puts the error, its stack, the folder, the last phase reached, the extension version and the time on your clipboard.
- **The BuilderForce output channel logs every review and plan failure** with the same details.

## [2026.10.114] — Knowledge you can rely on

- **The Knowledge tab speaks plainly.** It shows its labels and empty states instead of raw keys, and the claim colour no longer looks like "agrees" in dark and high-contrast themes. Muted text in the light theme meets contrast.
- **Live keeps your view.** A live refresh reloads the graph with the filters and focus you had.
- **Reviews of one folder take turns.** Starting a second review of the same folder waits for the first instead of colliding with it.
- **Search only finds what was saved.** A claim from a review that was cancelled or failed never shows up in search, and claims already in the index keep their full card.
- **`/boundaries` reports the import's own direction.** A layer violation shows as an error or a warning by the import itself, errors come first, and files that import each other report the error.
- **`/review` stays inside the workspace.** The folder is checked again when you confirm, not only when you preview.

## [2026.10.111] — Point it at a folder and see what it knows

- **Review any folder.** Right-click a folder in the explorer and choose **Review with BuilderForce**, or type `/review <folder>` in chat. A chip shows how many files will be read, how many are unchanged since the last review, and roughly how many model calls the review needs. Nothing runs until you confirm.
  - Code and docs both work.
  - A second review reads only the files that changed.
- **See its shape in 3D.** The Visualization panel opens on a new **Knowledge** view:
  - Layers are stacked planes, and dependencies are arrows. Arrows that break the layering are highlighted.
  - Other lenses show cycles, duplicated code, near-duplicate sections, broken links and contradicting claims across documents.
  - Pick any file to trace how it reaches down through the layers.
  - Every finding has **Fix with agent**.
- **Answers without a model when it can.** `/dup`, `/graph`, cycles, dead code, layer boundaries, and "where is X handled" are answered by fast local tools and your reviewed knowledge before any model is called. Writes such as lint fixes, scaffolds and codegen always ask first.
- **Remembered across hosts.** What a review learns is kept in your project's memory, so the web canvas, Rovr and your agents see the same graph. A folder that isn't linked to a project stays on your machine until you link it.

## [2026.10.108] — A stop right after you send is never lost

- **Stop works while the run is still getting ready.** Before a run starts, the editor records where your files stand so it can show what the run changed. A Stop pressed (or "stop" typed) in that moment was dropped, and the run started anyway. It is now held and stops the run before it begins.
- **Stop works on a brand-new chat's first message too,** while the chat itself is still being created.
- **A run stopped before it started says so.** Its row reads "Stopped by you before the run started — nothing was done." instead of the caption for a cut-off reply. It no longer counts as the model's answer, so Retry, copy and rating skip it. The stop is also kept in the chat's diagnostics after you reopen it.

## [2026.10.107] — Stop is the Stop, wherever you say it

- **Nothing gets stuck behind a stop.** A message typed after "stop", while the stopped run was still winding down, could sit in the queue and not send until some later run ended. A stop is now acted on at once and never queued, so the next message goes out as soon as the run is down.
- **A stop sent to an invited agent or person is a message to them.** It no longer stops BuilderForce's own run.
- **Stop works the moment you send.** Pressing Stop, or typing "stop", while a message is still being prepared or the run is still starting up used to let the run start and do all its work anyway. That run is now never started.
- **The Creation Canvas answers "Stop the run" the same way.** It stops the canvas's run, and with nothing running it starts nothing.
- **A message that only says "stop" but carries an attachment is treated as work,** both when you send it and when the chat is reopened.

## [2026.10.106] — "Stop the run" stops it

- **Answering "Stop the run" no longer starts the work again.** When a run keeps saying it is ready and doesn't act, it stops and asks you to continue with guidance or stop the run. Asking ends the run, so choosing "Stop the run" was sent as a new message, and that message started a fresh run that kept working. A stop sent when nothing is running is now kept as your answer and starts nothing, and reopening the chat on it doesn't restart the work either.
- **A stop typed while a run is going stops it everywhere.** In the editor it already did. On the other surfaces that share the chat (the web app, Rovr, the Creation Canvas), "stop", "Stop the run" or "cancel the task" used to wait behind the run as its next turn. It now stops the run at once.

## [2026.10.105] — Typing and streaming keep up in a long chat

- **The prompt box no longer lags in a long chat.** Every keystroke re-rendered every visible message in the transcript (about 150 rows) and re-parsed each one's details. A keystroke now leaves the transcript alone.
- **Replies stream smoothly again.** Each streamed update (about 30 a second) used to carry the run's recent replies again and rebuild the whole transcript, even when only the reply being written had changed. Now only the reply being written repaints. A run that has passed 500 steps no longer resends all of them after each new step.

## [2026.10.104] — A run that says it is ready now acts

- **"Now I have everything I need" no longer leads to another read.** A run that kept saying it was ready (or about to write) and then read one more file never tripped anything, because each new file looked like progress. The second time a run says it is ready and then only reads, it is told to act. The next time, it is given only the tools that make the change (or hand the work off). If it still doesn't act, it stops and asks you what to do. This applies to every run, sub-agents included, before and after it has edited anything. A long review that reads many files without claiming to be done is not affected.
- **The same progress checks the cloud runs now run in the editor.** A run that keeps re-reading one file, undoes its own edit or repeats a failing call is warned, then made to act, then asks you.

## [2026.10.103] — The chat panel opens straight away again

- **The panel no longer sits on "Connecting…" after an update.** 2026.10.102 changed how the symbol index reads code, so the first time a workspace opened, the whole index had to be rebuilt. The panel waited for that rebuild before it showed anything, which took minutes in a large workspace. It now opens at once and picks up the index when the rebuild finishes. The first run in a fresh workspace and the `@builderforce` chat participant no longer wait for it either.

## [2026.10.102] — Spend less for the same work, and attachments the model can read

- **Attachments reach the model.** Attached text files and **Add context** used to arrive as a link only the editor could open, so the model never saw them. They are now put into the message, within a per-file and per-message budget (smaller for a model on your machine). Binaries upload to your BuilderForce account. Signed out, you get a clear error instead of a dead link. `#file` references in the chat panel work the same way.
- **Long prose is compressed, code never is.** Markdown, logs and text over 2,000 characters are compressed before they are sent. Command output and fetched pages are compressed again too; the compressor had been switched off in the editor.
- **Images keep their format.** GIFs keep their animation, transparent images stay transparent, and small PNGs are sent untouched. The resized copy is what gets uploaded, not the original. New settings: `builderforce.images.maxEdge` and `builderforce.images.jpegQuality`.
- **Quick or full pipeline, chosen per request.** Each request is scored. A small one runs as one quick stage, with no separate plan and review; a big one gets plan → code → review. Writing "full pipeline" forces it. Settings: `builderforce.pipeline.routing`, `.routeThreshold`, `.quickModel`.
- **A model per stage.** `builderforce.models.plan`, `.code`, `.review` and `.subagent`. Planning no longer runs on the coding model.
- **Per-run spend cap.** `builderforce.maxRunBudgetUsd` stops a run at the cap and warns the model at 80%.
- **Pipeline route report.** A new command shows each route's runs, cost and score over the last 30 days, which runs looked misrouted, and a suggested threshold.
- **Answers with no model call.** "Where is `X` defined" is answered from the symbol index when it knows every name you asked about.
- **Code reading on your machine.** With a local model running, the agent can hand reading to it with `local_research`. Answers are cached until the files change. `read_compressed` reads long prose compressed.
- **A real repo map.** Symbols are extracted with tree-sitter (TypeScript, JavaScript, Python, Go, Rust, Java, C#, PHP), with the old extractor as a fallback. `repo_map` works without BuilderForce Desktop. **Rescan Codebase** refreshes the index even when signed out.
- **The agent starts where it worked before.** Code maps of the files a run used are recalled when a request names a file, a symbol in that area, or the area itself.
- **Lower cost on long runs.** The parts of the prompt that never change now stay byte-identical from turn to turn, so provider prompt caching keeps working through tool loops and small-window models.
- **Fixes.** Stop now ends a running search. Search is case-sensitive when your query has a capital letter. The symbol index no longer picks up skipped folders or its own files.

## [2026.10.101] — Mid-run messages keep their attached images

- **A message with images sent while a run is executing no longer loses the images.** Previously only the text reached the model — an image attached to a mid-run steer (or a queued message drained after the run) was silently dropped. The whole path now threads attachments through: the composer snapshots them onto each held turn, the steer payload carries them, and the run builds the same `text + image` vision content a normal send builds. A mid-run message now reaches the model exactly as if it had been sent before the run started.
- **"Queue for after" keeps its attachments.** A message explicitly queued for after the run used to clear the composer's image preview but send without the image; the held turn now carries its own attachment snapshot through to the send.

## [2026.10.81] — The model you pick is the model that runs

- **Picking a model selects Specific.** Under Hybrid a picked model was only tried first, so another model could answer, for example MiniMax answering a Kimi pick, while the mode control still showed Hybrid. Picking a model or "your connected accounts" now switches the mode to Specific, which holds the pick with no fallback. Picking Auto switches back to Hybrid. This applies to every picker: the `/` menu, **Select BuilderForce model**, and connecting a Kimi model.
- **Local only keeps its promise.** An on-device pick stays on Local only. A Kimi Code pick runs off the device, so it switches to Specific rather than being set aside. If you never chose a mode, a cloud pick never lifts Local only on its own: the first-run question still asks first.
- **A pin the extension clears on its own never changes your mode.** If your plan no longer allows a pinned model, the pin is cleared and your mode stays as you set it.
- **The `/` menu no longer flickers back after a pick.** An older panel refresh can no longer overwrite the newer one.

## [2026.10.79] — A sub-agent follows the same rules as the agent that started it

- **A sub-agent follows the same rules as the agent that started it.** In 2026.10.78 a sub-agent was simply never asked to delegate. Now every run, top-level or sub-agent, follows one rule. Only a request that actually asks for sub-agents ("use sub-agents", "spawn agents") counts. A brief that only mentions them, as every plan brief does, no longer prompts any run to delegate, while a sub-agent whose brief asks for sub-agents is prompted exactly as its parent would be.
- **Research briefs are not graded as unfinished changes.** "Research…", "investigate…", "find…" and "trace…" now read as questions, so a run that answers them is not counted as a failed change request.
- **A compacted long chat never loses a message.** When a long run summarizes its older steps, the saved memory now keeps every message it did not actually cover verbatim, including a reply from an @-mentioned agent or a turn sent from another window between runs. A memory that no longer matches the chat, after a merge or a deleted message, is ignored rather than trusted.
- **Retry still appears after a run that compacted and then failed.** The compaction memory is never mistaken for the agent's answer, so Retry, the latest-reply actions, sub-agent reports and the diagnostics checks all read the real reply.
- **Long chats stay where you put them.** Clicking the pending-question banner no longer pulls the view back to that question later in the run, and showing older steps no longer makes the list grow with every new step. Coming back to a chat opens it at its newest page.
- **Consolidate works on very long chats.** A chat too long for one summary is summarized in parts, so it no longer fails on the model's context limit.
- **A compaction shows even when its memory could not be saved.**

## [2026.10.78] — Sub-agents get on with the work, Stop works everywhere, long chats stay responsive

- **A sub-agent does its slice instead of delegating it again.** A child told to implement part of a plan was nudged to "stop reading and delegate" because its brief mentioned sub-agents, and spent its time spawning more researchers. Only your own request can ask for sub-agents now. A child can still spawn helpers when it needs them.
- **Owners read their children's reports in full.** Each report now carries up to 8,000 characters, up from 4,000, and waiting on four children returns all four reports whole, so the owner no longer re-spawns researchers to recover what was cut.
- **Routing learns from runs that delivered nothing.** A change request that ran for 20 or more turns without changing code or delegating now counts as a failure for the model that did the work, so that model stops being picked to lead the next coding run.
- **Stop and the time limit end the whole command on Linux and macOS.** A stopped command used to leave the program it started running, and the run waited on it. A command that prints without end is now stopped at 4 MB of output instead of running to the 10-minute limit.

- **The Visualization tab draws the board.** It opens beside the chat and showed only "The board could not be drawn." It now draws the same board as the editor tab. If the board ever fails, the Changes view and its file list keep working.
- **See each changed line.** The Changes view used to list files with "No diff to show". It now shows each file's before and after, line by line. This also works in a repository with no commit yet, and with any `diff.mnemonicPrefix` setting. A very large file, such as a lockfile, is skipped so the other files still show their changes.
- **Opening the board no longer slows your chat's on-device model.** In-editor models stay with the chat, so closing the board can't end a reply mid-stream.

- **Long chats no longer freeze the panel.** A conversation with thousands of steps now shows its newest page. **Show earlier steps** at the top loads older ones, and nothing is removed from the chat. Streaming a reply no longer redraws every past step.
- **See how full the context is.** A small meter beside **To** in the composer shows how much of the model's context window the last turn used. It turns amber, then red, as the window fills.
- **See when the context was compacted.** When a long run summarizes its older steps into a memory to stay within the model's window, the transcript now shows it as a step you can expand to read that memory. Before, it happened silently.
- **Reopening a long chat no longer re-summarizes its whole history.** A run's compacted memory is now saved with the chat. After a reload, or from another surface, the next run continues from that memory.
- **Consolidate and Fork work in the panel again.** For chats kept on this machine they used to fail every time with "needs a BuilderForce account". They now summarize through the same model route your runs use.
- **Paging through a long chat holds its place.** Once you load earlier steps, they no longer scroll away while a run keeps going. **Show newer steps** and **Jump to latest** bring you back down, and jumping to an open question loads the steps around it.

## [2026.10.69] — The chat gets the whole sidebar; the board opens beside it

- **The conversation is no longer squeezed under the board.** The chat in the side panel now shows only the conversation. The board, with your codebase and the run's changes, opens in its own tab in the editor area, so you can watch the work and read the conversation at the same time. It appears once you're signed in, and it doesn't split the file you have open or take the cursor from you.
- **Bring the board back with one click.** If you close it, the Visualize button in the chat header opens it again.
- **See which version you're running.** The chat header shows the installed BuilderForce version, so "do I have the fix?" is answered at a glance.
- **A run's memory goes only to the project it started in.** A run started with no project no longer writes what it learned to whatever project happens to be selected when it finishes.

## [2026.10.68] — Long runs stay cheap, and memory lands where you started

- **Long runs no longer re-pay for their whole history on every step.** The agent's running record of the run is now sent where prompt caching ignores it. In 2026.10.67 it sat where it changed the cached part of every request.
- **A long run keeps your actual request in view.** On smaller models, the run's record could be mistaken for your latest message, and your real request summarised away. It no longer can.
- **Memory goes to the project the run started in.** Switching projects mid-run no longer sends that run's map and learned facts to the new project.
- **A stopped or failed chat turn still leaves its note.** Turns in the native chat view now record their note and map even when they end early.
- **Run maps include what was searched, and drop deleted files.** A file a run deleted leaves the area's map, and a map that memory retired stays retired.

## [2026.10.67] — Every run starts from what the last one found

- **Long runs stop re-analysing what they already read.** Before each step, the agent is handed its own record of the run so far: the files it has read (and how many times), the searches it has run and the files it has changed. Older results drop out of its working memory as a run goes on, and its earlier reasoning is never shown back to it. Before this, it re-derived the codebase from scratch on every step.
- **Runs remember where the code is.** When a run finishes, the files it read and changed are saved to the project's memory as a map of that area. The next run on the same area, in the editor, on your own machine or in the cloud, opens those files first instead of searching the repo again. Investigations that change nothing are mapped too.
- **The next run in an open panel sees the run that just finished.** The panel used to build its starting context once, when it opened. Each run now starts from the workspace as it is right now, including the notes of the run before it.
- **Run notes say where the run looked.** The notes in `.builderforce/memory/` now list the files a run read most, not just the ones it edited.
- **The Memory switch is respected at run end.** With Memory off, a run no longer writes learned facts to the project when it finishes.

## [2026.10.64] — Your workspace's skills, in the editor's chat

- **The chat follows your team's skills.** Every Agent Skill in your workspace (written in BuilderForce, imported from Claude Code or a repo's `.agents/skills`, or proposed by an agent and approved) is listed to the chat. When a request matches one, the chat loads the instructions and any bundled script or reference before it acts.
- **Skills are never dropped by relevance.** The skill tool stays in every turn's tool list, so "ship the migration" still finds the "ship a schema change" procedure even though the words don't overlap.
- **Same skills as the web and cloud runs.** One skill library feeds the editor, the web Brain, Rovr, the canvas and every cloud run, so a procedure refined in one place is the one followed everywhere.

## [2026.10.57] — Brain-embedded build fix & VSIX packaging

- **Fixed brain-embedded TypeScript build** — The `tsup` config now correctly resolves `@seanhogg/bfi-web` types (a built package with its own dist) and `@seanhogg/builderforce-memory/evermind` subpath exports. The declaration build passes without `Cannot find module` errors.
- **VSIX packages cleanly** — `npm run package` in `clients/vscode` produces `builderforce-ai-2026.10.57.vsix` (12.79 MB, 164 files) with all dependencies resolved, including `@seanhogg/builderforce-memory-mcp/compaction` which was previously missing from the bundle.

## [2026.10.51] — Kimi K3 from your own Kimi account

- **Pick Kimi K3 without installing the Kimi Code CLI.** The model picker offers "Connect Kimi". Kimi's sign-in opens with the code already filled in, the connection is saved in your workspace's integrations, and this editor keeps a short-lived token and calls Kimi directly. Afterwards you choose which Kimi model new turns use; K3 is marked because it needs a plan that includes it.
- **A Kimi turn that finds no account asks to connect** instead of quietly running on a different model.
- **An existing Kimi Code CLI login is still used first.** The workspace connection is the fallback, so a CLI that is signed out no longer leaves Kimi unusable.
- **Fixed: Model Provider Connections listed every provider as "not connected".** The editor read the provider list in the wrong shape, so it offered to add accounts you had already connected. The device-code wait also stopped polling for up to fifteen minutes after a decline; it now stops at once.

## [2026.10.50] — Diagnostics name the host and the engine

- **A copied diagnostics report names which install produced it.** The header now says web, VSIX, or Rovr, and that install's version, instead of only the web bundle. A paste from this extension carries `2026.10.50`.
- **The Agent Execution Engine is named.** The report stamps `builderforce-v3` with the API deploy it shipped in, plus the embedded Brain and the in-browser runtime the canvas turn actually ran.
- **This chat can now answer from your own machine before it asks the server.** A near-identical question you have already been answered in the panel is replayed on-device, so it costs no round trip. The panel's browser can run the small model; the editor's extension host cannot, so the on-device tier applies to the chat you are typing in, not to background runs.
- **Fixed: one project's answer could be replayed in another project.** The on-device memory was a single shared cache, so asking the same question on a second board would answer it from the first. Each project now keeps its own memory.

## [2026.10.49] — A message in one chat stays in that chat

- **Fixed: a message steered into one chat could restart another chat that was running alongside it.** When you switched the panel from one running chat to another, the new chat could pick up the last message you typed in the old one and start a run on it. An "only do analysis" sent in one chat stopped a second chat's sub-agents. Each chat now only ever reads its own messages, and a message already steered into a live run is never sent again as a new turn.

## [2026.10.31] — Workspace hooks and rules your team commits

- **Tell the agent what to do at the end of every run.** Add `.builderforce/hooks.json` to your repository, for example `{ "hooks": [{ "on": "stop", "prompt": "Update README.md and DONE.md with the work completed." }] }`. Before a run that changed code finishes, the agent does that too, and the result ships in the same commit.
- **Gate and check with commands.** A `stop` command, such as a lint, must pass before the run ends. A `preTool` command can refuse a call, for example no `git_push` until `npm test` passes. A failing `postTool` command, such as a formatter after `edit_file`, sends its output back to the agent. `runEnd` runs after the run has finished. Each machine approves a workspace's commands once, and approves again when they change.
- **Standing rules.** `.builderforce/rules.md` is added to every run's instructions in that workspace.
- **Shared through git.** Both files live in `.builderforce/`, so everyone who opens the repository gets the same directives. Run **BuilderForce: Edit Workspace Hooks** to start one. The editor checks `hooks.json` as you type.

## [2026.10.24] — Fold the sub-agents strip away

- **The sub-agents strip can be collapsed.** Click its header to fold it down to one line that still names who is working. Click again to see each sub-agent's activity and controls. The panel remembers your choice.

## [2026.10.23] — Talk to an agent that is waiting on its sub-agents

- **A message no longer queues behind a waiting agent.** When the main agent is waiting for its sub-agents, pressing Enter sends your message straight to it, the same as Steer now. It stops waiting and answers you, and the sub-agents keep working.

## [2026.10.22] — Sub-agents in the roster, the report and out of your way

- **Sub-agents are listed under Agents.** The chat's Agents list shows every working sub-agent beside the agents you invited, with its handle and who started it.
- **A waiting agent answers you straight away.** When the main agent is waiting on its sub-agents and you send it a message, it stops waiting and replies. The sub-agents keep working, and their reports still reach it.
- **Copied diagnostics include every sub-agent.** For each one the report shows who started it, its state, models, tool calls, failed steps, files changed and its report. Sub-agents that already finished are included.

## [2026.10.21] — One way to run sub-agents, in the editor and the cloud

- **Sub-agents behave the same wherever the work runs.** In the editor and in every cloud runtime, a sub-agent works in the background beside the agent that started it, with no step limit. You can redirect it, stop it or wait for it the same way everywhere.

## [2026.10.20] — Approve a sub-agent's edits from the built-in chat

- **Sub-agents started from VS Code's own chat can now edit files.** When one wants to change a file, you get the same Apply / Skip prompt the chat uses for its own edits, naming the sub-agent that asked. Before, these sub-agents could only read unless edits were auto-approved.

## [2026.10.19] — Sub-agents work alongside the chat, not instead of it

- **Spawning a sub-agent no longer pauses the chat.** The main agent gets the sub-agent's handle (`a1`, `a2`, …) straight away and keeps planning, coding and starting other sub-agents while they work. When a sub-agent finishes, its report goes to the main agent automatically. If the main agent had already stopped, the report starts it up again so it can act on the result.
- **You can tell who said what.** A sub-agent's messages appear in the chat under its own name, marked "sub-agent of BuilderForce", and BuilderForce's own replies are marked "owner".
- **A live strip shows every working sub-agent.** For each one you see what it is doing right now and can approve its file changes, redirect it with a new instruction, or stop it. "Stop all" stops every sub-agent at once.
- **You can talk to a sub-agent directly.** `@Ada only do the API half` goes to that sub-agent's next step. Tagging a ticket it is working on (`#2860 …`) reaches it too.
- **"Steer now" on a queued message.** A message you typed while the chat was busy can go into the running turn straight away instead of waiting for it to finish.
- **Sub-agents no longer run out of turns.** A sub-agent now runs the same way the main chat does, with no step limit. It stops only when it finishes, when you or the main agent stop it, or when its tool calls keep failing.

## [2026.10.18] — The chat staffs its own sub-agents

- **No developer on the team? The chat hires one.** When a coding slice has nobody who fits, the chat adds a Developer to your workspace and to the project you're working in, assigns the ticket to them, and runs the sub-agent as that Developer. If the project already has a capable teammate, it uses them instead of hiring.
- **Assigning a ticket to a sub-agent doesn't start a cloud run.** The work happens on your machine, and the board shows who owns it.
- **Sessions on the canvas.** The Measure stage has a Sessions surface that opens your Visitors view: visitor flow and leads together, with one panel for a visitor whichever view you open them from.

## [2026.10.17] — Sub-agents get a Developer even when your team has none

- **A coding slice always has someone to do it.** When the chat hands a slice to a teammate who isn't a developer, a Developer sub-agent does it instead of the whole batch stopping, and the chat says who actually did the work.
- **The chat can hire a Developer.** If your workspace has no developer agent, the chat can create one, give it the Developer role, and hand it work right away.
- **"Coder" counts as a developer.** An agent titled "Coder" or "Software Engineer" can now take coding work.

## [2026.10.16] — "Use sub-agents" starts sub-agents

- **Ask for sub-agents and you get them.** Asking the chat to "complete the remaining tickets using subagents" now starts them on your machine, one per ticket and up to four at a time. Before, it could stop and ask how you wanted to proceed.
- **The cloud switch doesn't stop local work.** Sub-agents in the editor run whether or not agent execution is turned off for your workspace, and whether or not a Developer is on your team. A teammate whose role fits is still used when there is one.

## [2026.10.4] — The BuilderForce sidebar is five sections, not eight

- **Work** puts your workspace and project at the top, then Sessions and Tasks as two groups underneath. The header shows which workspace and project you are in, and Sessions and Tasks each have their own buttons on the group heading (new session, show archived, filter, hide done, flat or hierarchy).
- **Inbox** holds what needs you now: requests waiting on an answer, then meetings (live ones first, with Join on the row), then quick actions. The badge counts open requests plus live meetings, so you see it with the section closed.
- **Health** shows today's spend and the audits for the current project. Each group heading carries its summary, such as `$4.12 · 62% of cap` and `2 of 5 run`.
- Changes and Evermind are unchanged.

## [2026.9.80] — A running agent now joins the chat it reports into

- **A running agent now joins the chat it reports into** — the Agents list names whoever is posting progress, and updates live when a run starts.

## [2026.9.79] — Sending a message works again, and a server error now says which one

- **Every chat send was failing with "Something went wrong on our side."** The server rejected the save of each new message before the conversation could continue. That is fixed on the server, so it recovers without reinstalling anything; this release is what makes the next failure explainable.
- **A server error carries a reference.** The banner now ends with `Reference: <id>`, and the same id is stored with the failure, so quoting it is enough for the exact error to be found.
- **Failed API calls are written to the BuilderForce output channel.** Each one logs the method, path, status and reference — the record that used to be missing for the very failure on screen.

## [2026.9.76] — A reply that could not be saved is now sent again, not dropped

- **A turn survives a connection that drops while it is being saved.** If the write failed, the text was gone — the only copy lived in the run that produced it. Each message now carries a key the server recognises, so the same turn can be sent again and lands exactly once; a retry that arrives after the first attempt already committed gets the original back rather than posting a second copy.
- **A run that fails says so where a reload can see it.** The reason a run ended lived only in the open window, so reopening the chat showed a dozen steps and then nothing. It is written down with the rest of the turn now, including when the assistant gives up after repeated failing tool calls.

## [2026.9.75] — Leaving a chat no longer loses the model's last reply

- **A capped transcript now reads from the END of the conversation.** `GET /api/brain/chats/:id/messages` ordered by `seq` ascending and took the first 100 rows, so the window was the START of the chat. Every tool step is persisted as a message row, so a working chat crosses a hundred rows in a handful of turns; from then on, reopening it served the opening of the conversation and silently dropped the tail — the model's closing reply included. The reply was never missing from the database, only from the window. The same head-truncation is corrected on the trace timeline, the addressed-agent reply context, the chat summary, the ticket-review transcript and the creation-session seed.
- **Switching chats merges instead of replacing.** A run hands its freshly-persisted turns to mounted views through the run store; the history fetch resolved afterwards and replaced them, and the splice could not put them back because no new turn had happened. The two paths now commute in either order.
- **A dropped connection no longer reads as "sign in again".** A turn that could not be saved reports what actually failed; only a refused credential says to sign in.

## [2026.9.73] — A 500px editor panel is not a phone

- **The canvas phone app bar stays on the web.** A VS Code panel is routinely narrower than 767px; treating that width as a phone would replace the command bar with a 52px app bar that has nowhere to go back to. The canvas now tags an embedding host (`data-host="editor"`) and keeps desktop chrome at every width. The web phone layout is unchanged.

## [2026.9.73] — A cancelled ticket no longer pulls the conversation down to 75%

- **Cancelled work is off the board, not remaining work.** Three done tickets plus one cancelled used to average to 75% on the linked-ticket header, the chat picker, and the Sessions tree. Cancelled tickets are skipped, so that conversation reads 100%. An all-cancelled list is 100% (nothing left owed); an empty list is still 0%. The cancelled chip itself stays at 0% — it is not done.

## [2026.9.72] — Linked-ticket 0% chips count in the overall %, and the chat picker shows that %

- **A 0% spec or roadmap no longer disappears from the overall ring.** Incomplete spec/roadmap/retro used to report `total: 0`, so the header could read "6 tickets 100% · 4/4" while two chips sat empty at 0%. They now count as one item each, so the headline matches the rings.
- **The conversation dropdown shows ticket progress.** Each chat with linked tickets is labelled `67% · title` (live-run glyphs still come first), so you can see which conversation still needs a return without opening it. The Sessions tree shows the same percent.

## [2026.9.72] — Composer chrome matches Claude: Auto, a stop icon, mic in the prompt, tabbed `/`

- **The prompt bar is quieter.** Auto is labelled "Auto" (not "Auto mode"), Stop is an icon, and the microphone sits on the far right of the prompt because you type or speak — not both. Plan and Evermind chips no longer crowd the action row.
- **The `/` menu is tabbed.** Mode, Effort, Model, and Status replace the one long scrolling list. Status shows the account, usage meters, Evermind posture, and a link to account settings.

## [2026.9.71] — You can see the agent writing a file, and the ticket rail shows which epic each ticket belongs to

- **A long file write no longer looks like a hang.** While the model is composing a tool call, the live row now names the tool and counts the bytes as they arrive ("Composing a write_file call — 12.4 KB so far"), so a three-minute PRD write reads as progress instead of a frozen "Writing the reply…". A stream that truly goes silent for four minutes is now retried on another model instead of waiting for you to press Stop.
- **The copied diagnostics stop blaming context exhaustion for a healthy run.** A large prompt or a tool result trimmed to the budget is noted as pressure, not as the cause, unless a turn was actually cut short. Each turn in the turn log now shows how many bytes of arguments and completion tokens it produced, so a slow turn explains itself.
- **Every ticket on the chat rail says which epic it belongs to.** Tasks and epics spawned under a parent show an "in …" line under their name on both the VSIX rail and the web app.

## [2026.9.70] — Leaving the editor open no longer costs the platform anything

- **An editor you are not looking at goes quiet.** The live "running / needs you" markers on your sessions and tasks still update within seconds while a run is going, but when nothing is live they check once a minute. When the window is in the background or you have stepped away, they check every five minutes. Coming back to the window refreshes them at once.
- **Answers show up immediately, not on the next check.** Signing in, a change you make, or returning to the window always fetches the current state. Only the unattended background checks use the platform's cached copy.
- **The Evermind view pauses while it is hidden.** It refreshes once a minute while you are looking at it (the title-bar refresh is still instant), and not at all while it is collapsed or behind another view.
- **Fewer, larger background reports.** Activity time is sent in five-minute batches, and the connection check runs every fifteen minutes. Everything is recorded exactly as before, in far fewer requests.

## [2026.9.68] — A folder search on Windows actually finds the term

- **A folder search no longer reports a confident 0 while the file sitting in that folder has the term.** Directory `search_code` used ripgrep's `path:line:text` lines; on Windows the first colon is the drive letter, so every match was dropped and the tool said the term was not referenced. It now reads ripgrep's JSON events, falls back to walking the tree when a successful run parsed nothing, and skips compiled `media/` bundles so a minified webview chunk cannot hide `webview/src`.

## [2026.9.67] — A failed folder search is not proof a file is empty

- **A file-scoped search still runs after a folder search found nothing.** When a folder search came back empty, a follow-up search of a file in that folder was answered from the empty result ("the term does not appear") instead of actually searching the file. A later read of the same file could then show the term sitting there. The file search now runs.

## [2026.9.66] — The agent stops re-reading lines it already has

- **A file already in view is not fetched again as overlapping slices.** When the agent paged through a large file, later reads that sat inside an earlier window were injected in full, so it circled the same lines. Those overlapping windows now return a short stub pointing at the earlier result, so the run can page forward instead of circling.

## [2026.9.65] — Replies note the model you asked for, and the Evermind report flags weak memories

- **A reply notes when a different model answered.** When the model you picked failed or stalled and another one answered for it, the reply now records the model you asked for as well as the one that answered, so a swap is no longer invisible.
- **The Evermind diagnostics report tells you more.** The copied report now says whether the project's Evermind is qualified to take coding turns and why. It also summarizes how its recent learning went, flags learned memories that read like an agent's running commentary rather than a fact, and shows longer excerpts of what was learned.

## [2026.9.64] — The agent acts when it stalls, and common tool names just work

- **A model that only describes what it will do is made to do it.** When a model answered with a promise ("I'll search the code…") instead of a real tool call, the chat nudged it and hoped. The retry now requires a real tool call, so a model like Grok can't answer the nudge with another promise.
- **Familiar tool names run instead of failing.** Models used to other coding tools often ask for `list_dir`, `bash`, `grep` or `str_replace`, and those calls failed as "unknown tool". They now run the matching BuilderForce tool.
- **Your own connected accounts are tried first when a model gives up.** When a model on one of your connected accounts stalled, the retry could jump straight to the shared pool while your other accounts (Claude, Codex, …) sat unused. It now tries your other connected accounts first.

## [2026.9.63] — A fresh build of 2026.9.62

- **Nothing changes in how the extension works.** This release is 2026.9.62 rebuilt on the latest shared chat components. Grok's tool calls still reach the agent, and the copied diagnostics still show how many real tool calls each Grok turn sent.

## [2026.9.62] — Grok's tool calls reach the agent, and the diagnostics say who dropped one

- **Grok's tool calls no longer go missing on the way.** Grok sends each tool call in one piece, sometimes only in the very last part of its reply. Calls sent that way could be lost before they reached the agent, so a run looked like Grok was only describing what it would do while its calls were sitting in the reply. They now reach the agent and run.
- **The copied diagnostics say whether the model or the connection dropped the call.** For each Grok turn, the report now shows how many real tool calls the model sent. When it says zero, the model itself didn't act. When the model sent more than the agent received, the report names it as a delivery fault instead of blaming the model.

## [2026.9.61] — The agent remembers the files it read and gets to the edit

- **The agent no longer forgets what it just read.** On a coding task the chat kept only a small slice of the run in front of the model, so after about six file reads the earlier ones were squeezed into a short note and the agent went back to read them again — sometimes for dozens of turns, without ever changing a line. It now keeps several times more of its work in view, and when a long run does need condensing, the summary keeps the file paths and findings the rest of the task needs, and no step between the summary and the recent work is dropped.
- **Different searches are no longer called "repeating".** Searching one folder for different things counted as re-reading one target, so the agent was told to stop while it was still exploring, and the copied diagnostics reported a loop that wasn't there. Each search now counts by what it looked for.
- **A model that breaks mid-reply is set aside for the rest of the run.** When a model got stuck and its turn went to another model, the very next turn went straight back to the one that broke. It now stays out until the run ends.

## [2026.9.60] — Pressing Stop keeps what the model wrote, and names the model

- **Stop no longer erases the reply.** When a model went off the rails and you pressed Stop, everything it had written vanished, so you couldn't see what went wrong. The partial reply now stays in the chat, marked as stopped by you, with the model that wrote it shown underneath.
- **The copied diagnostics name the model you stopped.** Each model's summary now counts how many times you stopped it mid-reply, so a report says which model got stuck even when no turn finished.
- **A stopped reply isn't handed back to the next model.** Your next message starts from the conversation before the stopped reply, so a new model doesn't pick up where the looping one left off.
- **A model replaying a whole paragraph is stopped for you.** A model could rewrite the same paragraph of notes over and over. The chat now catches this on the second copy and hands the turn to another model, as it already does for a repeated sentence.

## [2026.9.59] — Copied diagnostics show when a turn was handed to another model

- **You can see when a model was swapped mid-turn.** When a model got stuck repeating itself, the chat quietly gave the turn to another connected model, and the copied diagnostics never said so. They now list which model broke and that the turn was retried, so a report shows whether the second model failed too.

## [2026.9.58] — "Continue" and reopened chats stop copying old dead-end replies

- **A model no longer repeats its own past dead ends.** After a long research turn, the chat could show the agent narrating reads it never actually made and typing out empty formatting blocks until it had to be stopped. Its own earlier turns are now replayed as a plain answer, not the internal notes that came with them — so it builds on what it already found instead of copying the shape of a turn that went nowhere.
- **A failed turn now names which model broke.** The copied diagnostics used to blame "the model" with no name attached when a turn failed under auto-routing. It now names the exact model that failed.

## [2026.9.57] — Grok's replies stay readable, and the tools it asks for actually run

- **No more stray `<|eos|>` in a reply.** Grok sometimes finished a turn by printing its own end-of-message marker. The chat now removes those markers from every model's replies.
- **Tool calls Grok types out now run.** When Grok wrote its next steps as a numbered list of calls (`<|"0":{"name":…}}`) instead of making them, nothing happened and the run stalled. The chat now reads that list and runs each call in order.
- **A reply that starts counting is stopped for you.** A model could slide from its answer into "0 1 2 3 …" and keep going until you pressed Stop. The chat now spots a long run of numbers counting up, cuts it, and hands the turn to another model the same way it does for a repeated sentence.

## [2026.9.56] — "Continue" picks up where the chat left off

- **"Continue" builds on what was already read.** After the panel reloaded or the chat was reopened, saying "continue" started the research over: the agent searched and read the same files again and could run out of steam before changing anything. It now starts from a record of the files it read, the searches it ran and what they returned in earlier turns, and goes on from there.
- **A reply stuck on one sentence is trimmed everywhere.** Replies from agents you @-mention and from cloud agents now drop a sentence repeated back to back, the way the chat already does.

## [2026.9.55] — A model stuck on one sentence no longer takes over the chat

- **A reply that starts repeating itself is stopped for you.** A model could fall into a loop and write the same sentence ("I'll start by checking this chat's linked tickets…") over and over until you pressed Stop. The chat now notices once a sentence has come back three times in a row, drops the repeats, and asks another connected model to take the turn from the same point, so the work carries on. If you picked the model yourself, the chat stops and tells you it was repeating itself rather than switching models without asking.

## [2026.9.54] — A follow-up gets an answer about this chat

- **"status?" answers about this conversation.** Asking a follow-up like "status?" could return a saved reply from a different chat: a report on tickets this conversation had never touched, with no model run at all. Saved replies now answer only the opening question of a conversation, and never a question about how things stand right now, such as "status?", "any update?" or "is it done?". Those always go to the model, which can check.
- **A replayed answer says so.** When the project's memory does answer, the chat says "Answered from a saved reply — no model was called", not "Recalled 0 memories from Evermind v0".
- **The learning line names your project's Evermind.** "Contributed this turn to Evermind vN" now shows the version of the Evermind your project uses, the same one the Evermind panel shows.
- **Evermind steps in the chat are translated.** Recall, learning and reconcile lines now follow the editor's language.

## [2026.9.53] — The Evermind panel and the chat now agree

- **The Evermind panel shows everything, and you can scroll to see it.** The panel was clipped to the editor's visible height with no way to reach content below the fold. It now scrolls on its own.
- **The chat's "Recalled from Evermind" and the panel's version now match.** A project with its own trained Evermind model could still have the Brain chat recall from — and badge — a different, untrained one grouped under it. Recall, the version badge, and the model the project actually runs on now all resolve to the same Evermind: the project's own trained one when it has one.

## [2026.9.52] — A new chat stays on your request

- **A new chat works on what you asked.** The Brain adds learnings from your project's other conversations to each request. It used to present all of them as relevant, so a model could take up another chat's unfinished task: asked to make Room chat bubbles scroll the chat, Grok spent its turns "closing out linked work" on an unrelated roster fix. Each learning is now marked as from this conversation or from elsewhere in the project, and the model is told to ignore any that don't bear on your request and never to pick up another chat's work.
- **A model that keeps announcing work gets pushed to do it.** "Pulling linked tickets and the roster code now." and "I'll act on whatever is still open." are now recognised as promises. The chat sends the model back to make the call, and switches to a different model if it keeps stalling. Before, a reply like that ended the run with nothing done.
- **Diagnostics no longer call a stalled run "recovered".** "Copy chat diagnostics" says a stall was recovered only when a tool actually ran after the last retry. Otherwise it says "NOT recovered", so a run that did nothing no longer looks as if it fixed itself.

## [2026.9.51] — Grok acts instead of narrating

- **Grok's tool calls run.** Grok sometimes writes a tool call as text in its own `<xai:function_call>` format instead of making a native call. The extension now reads that format and runs the call. Before, the call was dropped: Grok said "Reading the file…", got nothing back, and eventually told you the tools weren't returning.
- **Grok 4.6 by default.** A connected SuperGrok account now runs xAI's current model, the one xAI recommends for code. Grok 4.5 is still available if you pinned it.
- **Screenshots reach Grok in the format its API expects.** A pasted image is sent as an image part on the first turn and on every turn after it.
- **Diagnostics name the model that stalled.** "Copy chat diagnostics" now shows what each model did: the turns it served, the tool calls it made, and the turns it only wrote text. It flags a model that never called a tool while another model in the same run did, and a turn whose call was written in a format nothing recognised. Time spent waiting for your next message no longer counts as run time.

## [2026.9.48] — Choose who answers, not just who you ask

- **"Acting as" is in the editor.** The chat composer now lets you choose who the Brain answers as: your default coding assistant, a Website, Mobile, Web + Mobile, Evermind, Fine-tune or Voice persona, or any agent assigned to the Brain in your workspace. Until now that choice existed only on the web. The persona is added on top of what the editor already tells the model about your workspace, files and tools, so a Mobile persona changes how it builds, not where it thinks your code lives.
- **An agent persona runs on the agent's own model.** Pick an assigned agent and the turn prefers the model that agent is configured with. A model you pinned in the `/` menu still wins.
- **"To" is the same control as on the web.** Choosing who a message goes to now uses the same picker on both surfaces, worded the same way, and it is translated: "To", "Send to" and the @-mention labels used to show in English in every language.
- **A question put to several agents shows all of them.** When a canvas asks every agent on the board at once, the chat now shows who the question went to, not just the answers.

- **"Where is this defined?" is one call.** The agent has a definition index of your workspace — functions, classes, methods, types, constants, SQL tables and Markdown sections, with their lines — and `find_symbol` answers from it directly. It used to `search_code` for the name (every line that *mentions* it) and read around each hit to find the definition. The index is kept current by a file watcher and persisted in `.builderforce/symbols.json`, so a restart doesn't re-read the repo.
- **Big files get a map before a read.** `file_outline` lists everything a file defines with line numbers, so the agent jumps to line N instead of paging a 5,000-line service in 2,000-line windows. One measured run read the same file twelve times that way.
- **Reviewing ticket branches is one call.** `review_ticket_branches` matches every open ticket in the project to its git branch, with commits ahead/behind, whether it merges cleanly or conflicts (checked without touching your checkout, conflicted files named) and its PR state. The results are grouped as ready, conflicts, squash-merge leftovers, already in main, missing branch, or no branch, each with the next step, and branches no ticket claims are listed too. Before this, a review took about forty `git` and ticket calls.
- **Project memory knows the codebase from turn one.** The workspace scan now writes a digest into the project's shared facts: one overview plus one fact per sub-project naming its main folders and key modules. `recall_facts` can answer "where does X live?" before any search, on every surface working on the project. Only changed facts are re-sent, and facts for sub-projects that disappear are removed.
- **Read-only shell commands keep what the agent already read.** A `git log`, `ls` or a loop of `git rev-list` used to count as "anything may have changed" and throw away every cached read. Commands made only of read-only programs, with no redirect into a file, now keep the cache. Anything the check does not recognise still clears it.
- **Fewer repeat searches.** `./api/src/` and `api\src` are now recognised as the same path, and a narrower search that an earlier, complete search already answered is served from that result instead of being re-run.

## [2026.9.45] — The agent reviews its own change, ships it, and closes the ticket

- **A change the agent makes in your editor now reaches `done`, not 75%.** Every edit opens a ticket in review — and in the extension there was nobody to do that review: no other agent can reach your working tree, and the agent had been told the "default route" was a pull request, and to push `main` only if you said so. So it edited, reported, and stopped, and its tickets sat in review indefinitely with the change uncommitted on disk. In a local session the agent is now told what is true: it IS the reviewer. It verifies the change, reads its own diff and fixes what it finds, records that review on the ticket, then commits exactly the files it changed and pushes — each step still shows you the approval prompt, so your approval is the review of its review. When the push lands on `main`, the ticket closes itself. Ask for a pull request or a branch instead and it does that; tell it not to commit and it leaves the change alone.
- **A turn that edits and stops is sent back to finish.** If the agent changes code and ends its turn without even trying to commit, the run hands it back once with the ship steps rather than accepting "I fixed it" with nothing landed. A declined approval or a failed push is reported, not retried.
- **A ticket only closes for the change that actually shipped.** The check that closes a ticket after a push could read an EARLIER turn's push in the same chat and close a later ticket whose change was still uncommitted. It now looks only at the current turn, requires the files that turn changed to be committed, and reads where the push landed straight from the push itself — including a push aimed at one checkout of a multi-repo workspace.

## [2026.9.44] — Your say is final, and a long job is allowed to be long

- **When you tell the agent to work, it works.** Directing an agent from the editor — "assign this to the agents, finish it, merge and push" — could come back `manager role required` from your own workspace, or "the dispatcher gave no reason". The first was the editor's sign-in credential being treated as an anonymous developer on the server, whatever your actual role; every platform action the chat took on your behalf ran as that stranger. It now runs as you — your id, your role — so the workspace answers its owner as its owner. The second was a thrown error being swallowed on the way back; the real reason now arrives verbatim. And a person's dispatch is the approval every governance gate was waiting for: an unstaffed lane, a managed stage with no bound role, a human gate, a tripped failure breaker — all of them step aside for a run recorded under your name, which does the work but cannot advance the ticket past a sign-off it did not earn. Only a billing allowance still says no, and says why.
- **No more "reached its tool budget".** A turn used to stop at a fixed number of tool calls — 40 in the chat participant, 25 in the panel — and a review of forty ticket branches, or a rename across a repository, was cut off mid-task for no reason but its length. The ceiling is gone on every surface, including cloud agents. What stops a run now is the thing the ceiling was a proxy for: its tool calls FAILING, five in a row, after which it is made to answer in prose with what kept failing and what it needs. A run that is working is left to work; Stop is still yours.


## [2026.9.30] — The prompt cache pays out on a tool loop, and search finds the ripgrep VS Code ships

- **The prompt cache now actually hits on a tool loop.** Anthropic caches the request prefix — tools first, then the system prompt, then the conversation — and the gateway has marked the tools and system blocks for months. Two things kept the cache from paying out. The advertised tool list was re-ordered whenever the run called a tool for the first time (the "already used" pass moved it ahead of its neighbours), and a re-ordered tools block invalidates everything cached behind it, so the ~13k-token prefix was re-billed at full price on most turns. The order is now the catalog's own, whichever reason a tool was kept. And nothing marked the conversation itself, so the growing transcript — 24k tokens by the end of a long run — was re-sent at full price every turn; the latest turn now carries the breakpoint, so each turn reads the previous one's prefix at a tenth of the price.
- **Compacting the transcript no longer costs a frontier-model answer.** The memory note the run writes when its history outgrows the window was requested with the run's full output ceiling and, on a thinking model, its reasoning depth. It is a utility call: bounded to a short answer with thinking off.
- **`search_code` finds the ripgrep that current VS Code builds actually ship.** 2026.9.23 looked for it at the two paths older builds used and, on a current install, found neither — so the search silently fell back to the bounded walk it was meant to replace, unless a `rg` happened to be on your PATH. The `ripgrep-universal` layout current builds use is probed first.

## [2026.9.23] — The agent remembers what it read, searches the whole workspace, and its runs train the project Evermind

- **A re-read no longer answers with a pointer to text the model can no longer see.** When a run's transcript grew past the context budget, the older tool results were compressed into a memory note — but the guard that stops the same file being read twice kept saying "the result is already in the conversation above". It was not, any more. The model read that as "I do not have the file", asked again, got the same stub, and went round: a real run (chat #101) re-requested one file five times, spent half its 44 calls on ground it had already covered, and ended without making the change it was asked for. The run now keeps what each read returned and, once that result has been compressed away, re-serves it from memory — no disk read, no stub that lies — and tells the model to act on it.
- **`search_code` searches the whole workspace, and a file scope searches that file.** Two false "not found"s were hiding in the search: pointing it at a single file made it report the term "not referenced there" (it tried to list the file as a directory and swallowed the error — it said `BfBrainChat` was absent from the file that declares it, four times), and an unscoped search on a multi-checkout workspace gave up after 4,000 files and came back empty after ten seconds, every time. The search now runs on the ripgrep VS Code itself ships (or one on your PATH), which is ignore-aware and covers the tree in well under a second; the in-process walk remains only as the fallback for a machine with neither. A file scope is searched as a file.
- **The agent can now ASK its project memory, not only write to it.** `remember_fact` stored what a run learned into the project's shared memory, but nothing in the run could read it back mid-task, so every rediscovery was paid for in file reads. A `recall_facts` tool joins it — the editor twin of the `memory_recall` a Claude Code session uses — and the agent is told to recall before it searches and to remember durable findings (a root cause, where a behaviour lives) under a stable key so the next run skips the rediscovery. Both tools stay in the advertised set on every turn.
- **A run in the Brain panel starts from what the project already knows.** The native `@builderforce` participant has long opened each turn with the platform context — the project's durable memory, the ticket's PRD, governance, prior Evermind lessons. The panel's run did not, so it began every task with no memory of what earlier runs had recorded. Both surfaces now read the same context block from the same source.
- **A project with no base Evermind gets one the first time a run could teach it.** "Learn from every run" was switched on and the panel read "connected", yet every turn reported "did not learn — not seeded", because a project created before starter models were provisioned had no version to learn into, and nothing ever gave it one. The learn gate now seeds the starter base itself on the first teachable turn, so that turn — and every one after it — trains the project's own model.

## [2026.9.22] — The agent files its own ticket, tidies the branch, and stops fighting cmd.exe

*Released as part of 2026.9.23 — no separate 2026.9.22 build was cut.*

- **The agent stops handing you the commands and runs them itself.** A turn could end "I applied the fix — now run `pnpm type-check`, then commit and push", and every guard we had read that as a finished answer: it is not a promise, not a pseudo tool call, not a blank turn, so nothing objected. You asked for the errors to be fixed and got the verification step assigned to you instead — which meant nobody ran it, and the next CI failure was the first anyone heard of it. A reply that hands back shell or git steps this session could have taken is now caught and sent back to the model to carry out, and the persona says the same thing in its own words. Steps that genuinely are not the agent's — a credential, a browser, a VS Code restart — are left alone, and so is any answer to a question you actually asked ("how do I run the type-check?" is still answered with the command). If it burns its whole budget still handing work back, the run says so plainly and marks the change unverified rather than letting it read as done.
- **A code change is on the board from the FIRST edit, not from the end of the run.** The ticket that ties an editor change back to its chat was minted in the run's teardown — a step a Stop skips and a closed or reloaded panel never reaches. A measured run edited files for thirteen hours and finished with nothing recorded, because the one moment it would have written anything was a moment it never got to. The ticket is now opened on the first successful edit and linked to the conversation there and then; whatever happens to the rest of the turn, the work is visible and traceable.
- **One ticket per run, not two.** The run and the model were both following the same "record what you changed" instruction from opposite ends, so a turn that went well could leave two tickets for one change. The model's own `tickets.from_delta` call is now pointed at the ticket the run already opened, and attaches to it — unless the model names a better one itself, which always wins.
- **`git_cleanup_merged`: the last step of shipping now has a verb.** Everything else moved work forward and nothing put the checkout back, so a run that landed its change left you parked on a dead ticket branch with a stale `main` — and the agent, improvising the step through the shell, ran `git push origin --delete <branch>` and reported a failure ("remote ref does not exist") for a branch GitHub had already deleted on merge. The new tool returns to the base branch, fast-forwards it, and deletes the merged branch locally and on origin, treating an already-deleted remote branch as the success it is. It refuses on a dirty tree and refuses to delete unmerged work; a squash-merged branch takes `force`.
- **A push made the safe way now counts as shipping.** Delta tickets were meant to close themselves once the change landed. The check read shell commands for `git push`, so it only ever saw a hand-rolled push — a run that shipped through the `git_push` tool, which is the route we tell it to take, never counted, and its ticket sat at 50% on the board forever.
- **`run_command` stops failing on things `cmd.exe` simply does not have.** `git log --oneline | head -5` came back with `'head' is not recognized as an internal or external command` — the command was never attempted. Unix pipelines now go to the same bash the git scripts already use, and any command cmd.exe cannot even parse is retried there once. A build or test that genuinely fails is untouched and never re-run.
- **A commit with the wrong path prefix says so.** Committing with `repo` set while passing workspace-root paths made git warn about a directory like `api/api/src/…`, stage nothing, and answer "nothing to commit" — a wrong-path failure wearing an empty-diff message. Each path is now resolved against the repository first, the obvious prefix mistakes are tried automatically, and what cannot be found is named in the error.

## [2026.9.21] — Chats run side by side, and the agent stops going round in circles

- **The Auto-mode switch no longer answers a question a different chat was asked.** Runs live in the extension host so you can switch chats — or close a tab — while the work behind it carries on. But Auto was one switch for every live run: turning it on to stop *this* refactor asking you also said yes to whatever another conversation was parked on, in a tab you were not looking at. It now applies to the chat whose panel you flipped it in, and re-applies when you come back to a chat that is waiting on you.
- **A run starting in one chat no longer rewrites what another chat's diagnostics report.** The "tools available to the model" count is matched against the chat the panel is showing, so a copied report names that conversation's catalogue and not whichever run happened to start last.
- **The loop guard survives verification.** The advisory that catches an agent re-reading the same file over and over was reset by every `run_command` — so any run that builds, typechecks or tests between reads never reached the threshold, and the guard was effectively off for exactly the runs that do real work. A real run spent 46% of 99 tool calls revisiting ground it had already covered with the guard silent throughout. Re-reading straight after a build is still free, because that is the right move; going back a second time with nothing changed in between is not.
- **Repeating a call that has already failed the same way twice is now called out.** An identical failing call got no pushback at all: `git_status` was answered three times with the same "pass `repo` to name the checkout" remedy and re-issued bare each time. The first retry is still free — flakes are real — but from the second the result carries the count, the error already given, and the moves that remain.

## [2026.9.20] — An @-addressed agent does the work in its own runtime

- **"Bob, merge your changes and push to main" now reaches Bob's runtime.** A message addressed to an invited agent is answered on the server, which has no working tree — so the agent could only say it had no git tool, while its clone, shell and git were sitting in its container. The agent now hands such an instruction to its own run: it steers a live run, resumes a paused one, or starts a follow-up run on the same ticket branch its previous run left the changes on, and that run narrates in the chat. A container run told explicitly to push to main does so and reports the commit.
- **Withdrawn: running an addressed agent inside the editor.** Two interim builds ran an @-addressed agent in the editor's loop with the workspace's tools. That aimed at the wrong tree — the agent's changes are in its own runtime, not in your folder — so it is gone; addressed agents always execute where their work is.
- **"Commit and push to main" for the Brain itself is unchanged from 2026.9.18:** commit takes the same base-branch declaration a push does, and the persona carries out an explicit push to main instead of arguing for a pull request.

## [2026.8.141] — Local models kept their platform tools, and a wrong explanation was withdrawn

- **Pinning a model on your machine silently disconnected every platform tool.** Projects, tasks, OKRs and the rest are fetched from the gateway, but the panel was fetching them from wherever the MODEL lived — so choosing an on-device model pointed that lookup at your local runtime, which serves no such thing. The catalogue failed, the Brain lost its tools, and turns answered "I don’t have that data" with nothing in the trace. Where the model runs and where your work lives are now two separate questions.
- **"This is a model limitation, not a configuration error" is no longer said.** When a run ends without the model ever calling a tool, that notice used to rule out configuration outright and tell you to pick a different model. It was wrong in the case that matters most: a self-hosted runtime rejecting every request — a prompt over its context budget, say — looks exactly the same from inside the chat, and the real reason was sitting in the runtime’s own log while we sent you to change models. The notice now says the two are indistinguishable from here and points at the log that separates them.
## [2026.8.140] — Your machine’s models are in the chat’s own model menu

- **The `/` model menu in the chat panel had no way to pick a local model.** It is built from the list of models our gateway serves, which by definition cannot know what Ollama or FreeToken is running on your laptop — so the **On this device** group appeared only in the command palette, and the menu you actually type next to offered nothing but gateway models. On-device models now lead that menu, above every funded group, because nothing on the list is cheaper than hardware you already own.
- **The menu now stands up on its own when the gateway list cannot be fetched** — signed out, or with the network down. That is exactly when a model on your own machine is the one you want, and it used to be the moment the menu disappeared entirely.
- **One list, one set of words.** The palette picker and the chat menu are now built from the same rows, so the group heading and the "runs on this machine via Ollama" line cannot drift apart between the two places you choose a model.
## [2026.8.139] — Permission Mode now actually moves the panel

- **Setting Permission Mode to `acceptEdits` left the chat panel still asking.** The setting moved the `@builderforce` participant, which reads it every turn, while the panel kept its own Auto-mode switch — defaulted off in code, remembered separately, and never once looking at the setting. One question about your working tree, answered two different ways depending on which surface you happened to use. The panel now starts from the setting, and an open panel follows it the moment you change it.
- **Your in-panel switch still wins, until you change the setting again.** Flipping Auto mode by hand sticks across reloads as it did before; changing the setting is the newer instruction and overrides it. That includes turning it back down: switching to `ask` disarms a panel someone left on auto, which is the direction that matters most.
## [2026.8.138] — The chat now says when the answer came from your own machine

- **Picking a model on this machine did not change what the chat said it was running.** The composer still read "Builderforce Free" — our name for a turn our gateway routed — while the answer was in fact produced by your GPU and never left the building. The picker was the only place that ever said "On this device", and it says it once, at the moment you choose. Every surface that names a model now names an on-device one: the composer chip, the provenance line under a reply, and the model picker.
- **Why it was hidden at all.** Model names are deliberately masked on a routed plan, so a plan that picks the model per turn cannot leak an upstream name you never chose. A model on your own machine is the opposite of that case — you chose it and you own the hardware — so it is now treated like your other configured models, which were already exempt.
## [2026.8.137] — A local chat works with nobody signed in

- **Picking a model on this machine and not signing in used to give you a chat that could not send.** The panel opened, you typed, and the message failed — before the model on your machine was ever called. The reason had nothing to do with your runtime: a chat is saved as you go, and saving needs an account, so the very first step of the turn was refused and everything after it never ran. A signed-out on-device chat now keeps its conversation in the panel itself, and the turn reaches your hardware as it should.
- **That conversation lives in the panel and nowhere else.** It is not queued, not uploaded later, and not in your BuilderForce history — closing the panel ends it. Sign in and chats are saved to your account again, exactly as before. Summarizing a chat still needs an account, and now says so instead of failing quietly.

## [2026.8.136] — Saying plainly where a local turn’s words go

- **We were overstating what stays on your machine, and now we don’t.** Both the Local Models setting and the 2026.8.135 release note said a local turn needs no BuilderForce account and never reaches our gateway. The inference genuinely doesn’t — your prompt, your code and the reply are exchanged only with the runtime on your device. But the sidebar chat still saves its transcript to your account exactly as it always has, because that is what makes it the same conversation in the web app. If you picked a model on this machine expecting the text to stay here as well, it did not. Corrected in the settings UI, the release notes and the extension page, in every language we ship.
- **The extension page now tells you how to set this up.** It described a product that only talks to our gateway. It now names both runtimes, tells you how to start each one and on which address, walks through enabling the setting and picking a model, and spells out what does and does not leave your machine.
- **Two translation defects went with it.** The German setting called a conversational turn a *Zug* — a train, or a move in chess — and the French text had lost its apostrophes.

## [2026.8.135] — Your own machine can answer now

- **The models on your own computer show up in the model picker.** Turn on **BuilderForce › Local Models: Enabled** and everything your Ollama install has pulled, plus whatever your FreeToken engine is serving, appears under **On this device** beside the rest. Pick one and the whole turn runs on your hardware — the same tools, the same edits, the same approvals as any other chat.
- **Every AI surface honours the choice, not just one of them.** The chat panel, the `@builderforce` participant and the workspace scan all run on the model you picked. They used to answer that question separately — the scan in particular read its own setting, so pinning a local model left it quietly summarizing your repo through the gateway on a different model entirely. There is now one place that decides where a turn runs, and all three ask it.
- **The chat panel reaches your machine through the extension.** A webview cannot open a plain-HTTP connection to `localhost`, so its turns are performed by the extension host and streamed back — which also means your runtime does not have to be reconfigured to accept the editor as an origin. Only the model endpoints you have configured can be reached this way.
- **The inference never leaves your machine — your transcript still does.** Your prompt, the code context gathered from your repo and the model's reply are exchanged only with the runtime on your device: nothing reaches the BuilderForce gateway, nothing is spent from your plan, and it keeps working with the network down. The sidebar chat still saves its conversation to your account exactly as it always has — that is what makes it the same chat in the web app — so the text of a local chat is stored server-side like any other. The `@builderforce` participant and the workspace scan need no account at all, and store nothing while you are signed out.
- **Being on a plan without model choice no longer hides them.** The picker used to answer "model choice needs a paid plan" and stop there. That is a statement about what our gateway will serve, and it has nothing to say about hardware you already own — so the models on this machine are offered either way.
- **Point the settings wherever your runtimes actually live.** Ollama defaults to `http://127.0.0.1:11434` and FreeToken to `http://127.0.0.1:1919`, and both accept either the bare address or the `/v1` form that most documentation shows.

## [2026.8.133] — When something goes wrong in the editor, someone can actually find out why

- **An error in the extension used to end with you.** It was written to the BuilderForce output panel and nowhere else, so unless you thought to open that panel, copy it out and send it, nobody could see what had happened. Turn on **BuilderForce: Report Errors** in settings and the errors the extension catches are filed against your selected project, in the same Quality feed as everything else your workspace already tracks.
- **Off by default, and it stays that way until you say otherwise.** With the setting off, nothing about an error leaves your machine — the output panel is still the complete record. Nothing new to sign in with either: it uses the account you are already signed in with.
- **The messages you see when a command fails now leave a trace.** "Could not load projects", "could not rename chat", "could not resolve approval" and the rest used to be shown and forgotten; each one is now written to the output panel too, and filed if you have reporting on.

## [2026.8.129] — The extension starts again, and Copy diagnostics tells you when it didn't work

- **The extension had stopped activating at all.** Since 2026.7.126 the bundle threw before a single line of our code ran, which kills every command, view and panel and leaves nothing behind but one notification you may already have dismissed. Fixed at the bundler, and now caught before packaging: a new test suite launches a real VS Code, activates the extension in it, checks that every command in the manifest is genuinely registered, that every view resolves, and that the chat webview actually boots and talks back to the editor.
- **"Copy chat diagnostics" now says when it fails.** It used to swallow the error completely — no message, nothing on the clipboard, a click indistinguishable from a dead button. It now shows a warning on the button and puts the reason in the chat.
- **A stalled connection can no longer leave that copy hanging forever.** The version probe it makes is bounded; if the check is slow, the report is built without it instead of waiting.
- **The report stops answering the same question two different ways.** It used to print the *maximum* number of tools the model could have been offered per turn, right above the number it was *actually* offered. It now prints only what really happened — and says so plainly when nothing has been measured yet.
- **The headless probe (`pnpm probe`) now produces the same report as the Copy button**, not one missing four fields.

## [2026.7.126] — You run on Builderforce, and you can now say whether it was any good

- **Your chat says what you're actually on: "Builderforce Free" or "Builderforce PRO".** It used to print whichever upstream model the router happened to reach for that turn — a name that changes between turns, that you have no way to choose on a routed plan, and that sat right beside a model list the plan would not let you open. The plan you bought is the answer to "what am I running on", so that is what it says. Connect your own provider account, or move to a paid plan, and every real model name comes back — because then the choice is genuinely yours.
- **Every reply now has a thumbs up and a thumbs down.** They already existed on the web; the editor had none, so the place a lot of real work happens could not tell us anything about how it went.
- **Your rating now counts for something.** Each press is recorded against the model that answered you and the tool it used, so the router learns which model is genuinely better at which kind of work and picks it next time. Press the same thumb again to take it back.

## [2026.7.119] — One composer, one menu — the editor and the web app now match

- **Memory, Consolidate and Fork have moved into the `/` menu.** They used to be three permanent pills in the composer's button row, inert for most of a chat's life, sitting between the mode controls and Send — on a narrow side panel they crowded out the send button itself. In the menu each one has room to say what it actually does, and the two that need a real conversation behind them now explain *why* they are unavailable instead of just greying out.
- **Memory no longer disappears when a chat has no project behind it.** It used to vanish from the row entirely, which reads as a bug; now it stays put and tells you to link the chat to a project first.
- **The editor composer and the web composer are now the same control**, top to bottom: same `/` menu contents, same order, same plan chip beside the send button. A change to either one can no longer leave the other behind.

## [2026.7.117] — Change model shows the same list wherever you open it

- **The Sessions-view / command-palette "Change model" picker now offers exactly what the composer's `/` menu does** — same rows, same order (cheapest first: Free → Plan → Paid → your own connected accounts → your saved LLM configs), and the same one-line answer to who gets billed for each. The two pickers used to be built separately, so they grouped models differently, named the same connected provider differently, and worded "who pays" differently while reading the same account. Both are now rendered from one list.
- **The picker is now translated** (Chinese, Spanish, French, German), including the "add a card" / "upgrade" rows when premium is locked. It used to be English-only.

## [2026.7.115] — Pick your model from the composer, without leaving the chat

- **The model now lives in the `/` menu, next to Effort and Thinking.** The composer used to carry a separate chip that only told you the model's name; changing it threw you into a VS Code quick-pick, and the panel could never show you what was actually on offer. Now the `/` control names the model in use right on the button, and opening it gives you the full list — searchable, filtered by who pays (Free, Plan, Paid, BYO, your saved LLM configs) — with the funding line on every row, so you can see that a pick is billed to your own connected account rather than your plan allowance before you make it. The old chip is gone; **Change model** remains in the Sessions view overflow and the command palette.
- **"Auto" now tells you what auto actually chose.** Previously an auto-routed chat just said "Auto" — it never named the model the gateway resolved for it, including a project's own Evermind model, which was reported as a metered premium model it is not.
- **The `/` menu is now the same control on the web and in the editor**, so a change to either one can no longer leave the other behind.

## [2026.7.109] — The Evermind panel is now tabbed, and you can send its diagnostics to someone

- **The Evermind panel's four jobs are now four tabs — Teach, Test, Check and Maintain.** They used to be stacked one under the other, which turned the sidebar into a scroll marathon: "Replace the model" sat a page and a half below the state it was meant to repair. Each tab is now one job, and the things that are always true — the version, what it has learned, whether it is serving replies, and any quarantine warning — stay pinned above the tabs, so you can never replace a model without seeing why it stopped working. Arrow keys move between tabs.
- **New: Copy diagnostics.** When the model produces nonsense there was no way to hand the evidence to anyone — a screenshot loses the exact output, which is the whole point. One button (in the panel header, and again under Maintain) copies the full picture as text you can paste to support or an AI assistant: the model's state, every Evermind under the project, the last test-bench run *with its raw output verbatim* and the reason it was refused, the last knowledge check, and the tail of the learn log. It works even when the panel failed to load — that failure is often exactly what needs sending.
- **A failed readiness check and outstanding knowledge findings now follow you between tabs**, marked on the tab itself, and your results stay put when you switch away and back — so a knowledge check you paid frontier tokens for is never thrown away by a tab click.

## [2026.7.67] — Keep typing while the assistant works — your follow-ups now wait their turn

- **You no longer have to sit on your hands while a run is going.** Previously, once the assistant started working the composer went read-only — anything you typed was ignored until it finished, so a follow-up thought had to wait (and was easy to lose). Now you can keep composing and send while a run is in flight: your message joins a queue and goes out automatically the moment the current run finishes. Queue several and they send one at a time, each as its own turn, so you can line up "then do X, then check Y" without babysitting the run. Queued messages show as removable chips above the box, so you can see exactly what's pending and cancel anything you change your mind about before it sends.

## [2026.7.65] — Your chats now actually train the project's model

- **Fixed: conversations that showed "Learning · Connected" weren't teaching the model anything.** The Evermind panel could say a chat was connected and learning while, under the hood, that conversation wasn't tied to a project — and the model only learns from project conversations. So the counter never moved no matter how much you discussed. Now, when you have a project open, an unscoped chat is automatically attached to it, so what you work through in chat genuinely trains the project's model (the "Last learned" and queued counts move as you'd expect). Existing older chats self-heal the next time you open them with a project selected.

## [2026.7.62] — Open any item the chat created, and it stays linked automatically

- **Every task, epic, OKR, or spec the chat creates is now one click from its board card.** The linked-work strip under the chat header now shows each item as a clickable "Open" link (with a ↗ button) — click it to jump straight to the board it lives on. No more hunting for the thing the assistant just made.
- **Items the chat creates now link back to the conversation on their own.** Previously, when the assistant created work through its tools, the link back to the chat depended on it remembering a follow-up step — so items sometimes landed on the board orphaned from the conversation that produced them. Now every item the chat creates is tied to that conversation automatically, so the "who asked for this and why" trail is always intact.
- **Fixed: the assistant no longer runs out of room mid-task on projects with many specs.** Listing your PRDs pulled in every document's full text at once, which could fill the assistant's working memory and leave a multi-step job (like re-linking objectives to epics) half-finished. It now pulls a lightweight index and reads a document in full only when it needs it, so longer planning sessions finish what they start.

- **What you fix or plan in chat now lands on the board, tied to the conversation.** The chat assistant now knows which conversation it is in, so when its investigation concludes that something needs doing — a bug, a gap, a follow-up — it creates the work item and links it back to this chat, instead of only describing it. And when the assistant changes code, that change is recorded as a ticket linked to the chat (it opens in review and completes automatically once the change ships). If a turn edits code but doesn't record a ticket itself, the extension mints one for you, so an edit is never invisible or unlinked. Every item is traceable from the chat that produced it.
- **Now covers the native `@builderforce` chat too.** The native chat participant previously had no conversation of its own, so its work couldn't be linked back. Each `@builderforce` session now gets its own Brain conversation (created on the first message, reused for the rest of the session, and persisted so you can reopen it), and the same "work becomes a linked ticket" guarantee applies there as in the sidebar Brain.

## [2026.7.45] — Works on locked-down work networks

- **Fixed: the extension now reaches BuilderForce through the primary domain.** Some corporate networks whitelist `builderforce.ai` but block the `api.` subdomain, so the extension's calls to `api.builderforce.ai` were being dropped on those machines — sign-in and chat would silently fail. It now talks to the API over the same whitelisted host you already trust, at `https://builderforce.ai/gateway`, so it works behind those firewalls with no per-machine configuration. If you'd previously set a custom **BuilderForce: Base URL**, it's still honoured; clear it to pick up the new default. Self-hosted and direct-`api.` setups keep working via the same setting.

## [2026.7.43] — Answer the assistant's questions with a click

- **When the assistant needs a decision, it now asks with buttons.** Previously, when the assistant needed you to choose — who owns this initiative, which approach to take, create under project X or a new one — it buried the question in a paragraph and you had to re-type the answer, which the chat couldn't reliably interpret. Now those questions render as a clean card with clickable options (single-choice sends on click; multi-choice lets you tick several and hit Send). Your pick posts straight back as your next message, so the conversation keeps moving without ambiguity.

## [2026.7.42] — The assistant can find your code again (no more search dead-ends)

- **Fixed: code search stopped giving up early on big projects.** In a large workspace, asking the assistant to find something (a component, a function, a symbol) could come back "no matches" even when the code was right there — so it fell back to opening file after file, ballooning the conversation and never quite landing the change. The search now sweeps your project breadth-first instead of diving into the first big folder and running out of budget, so a symbol that lives deeper in the tree is actually found. When a search genuinely can't cover everything, it now says so honestly ("truncated — narrow it down") instead of claiming the term doesn't exist.
- **New: scope a search to a folder.** Code search now takes an optional path, so the assistant can look inside just `packages/brain-ui` (for example) instead of the whole repo — faster, more relevant results, and far less chat bloat on large monorepos.

## [2026.7.39] — Run diagnostics with the authority you actually have

- **Fixed: owners and managers can run diagnostics again.** Signing in from the editor used to hand you a plain-member session no matter who you were, so running a SOC 2, Architecture, Quality, or Privacy check bounced back with "You need a manager role to run diagnostics" — even when you own the workspace. Your editor session now carries the same authority you hold on the web, so the checks you're entitled to just run.

## [2026.7.38] — Meetings and Diagnostics, right in your sidebar

- **Fixed: the sidebar no longer errors on start-up.** A stale package could pop "No view is registered with id: builderforce.meetings / builderforce.diagnostics" because the new views were wired in code before the manifest declared them. The two views now ship together, so the BuilderForce panel loads clean on a fresh install — no red toasts.
- **Meetings live in the editor now.** A new **Meetings** view lists your scheduled meetings in the BuilderForce sidebar. Each one gives you **Join Here** to drop straight into the call inside VS Code, or **Join in Browser** — plus **Schedule Meeting** and a refresh right from the view's toolbar. No more tab-hopping to see what's next.
- **Run security & compliance checks without leaving your code.** A new **Diagnostics** view lets you sign in, pick a project, and run SOC 2, Architecture, Quality, and Privacy & Data-Law diagnostics on the spot — then open the full report in the editor. The checks that used to live only on the web are now one click away in the sidebar.

## [2026.7.33] — Find the right ticket to link, even with thousands of them

- **Search the ticket you want instead of scrolling forever.** The "Link ticket" picker now has a search box — start typing and it narrows to matching tickets as you go, so linking the right task, epic, spec, or roadmap item stays instant even when a project has thousands of them. When a search still has more matches than fit, it tells you how many more so you can refine.

## [2026.7.31] — Every kind of work links, and the assistant can create any of them

- **Specs and PRDs now link to a chat too.** Open a spec from the PRDs page and it's pinned to the conversation with its live status — joining tasks, epics, gaps, OKRs, initiatives, portfolios, and roadmap items. Every kind of work you plan can now be attached to any chat, from its page or the link picker.
- **Ask the assistant to create anything on your roadmap.** It can now add, update, and tick off roadmap items directly (e.g. "add a 'Billing v2' item to the Now column and mark the old one shipped"), and log a Gap as a first-class follow-up — no more leaving the editor to shape the plan. Whatever it creates shows up on your board and roadmap immediately.

## [2026.7.29] — Open an item, and the chat is already tied to it

- **Click a roadmap item, task, epic, gap, or OKR and the chat knows exactly what it's about.** Opening a work item in a chat now links that item to the conversation automatically — you see it pinned at the top of the chat with its live progress, instead of a blank "no tickets linked yet". So every chat carries the context of the item that started it, the assistant works against the right thing, and you can jump from the item to every conversation about it.
- **Roadmap items and gaps are first-class now.** They join tasks, epics, OKRs, initiatives, and portfolios as things you can attach to any chat — from the roadmap page, the board, or the link picker — so nothing you plan is left un-trackable.

## [2026.7.24] — Chats keep going, and a copied chat tells you why one stopped

- **Long chats no longer run out of room.** Big tool results (like a full task list) used to pile up until the assistant hit its limit and stopped mid-task. Now those results are trimmed to what matters as they go, and the conversation keeps only what fits — so a busy chat keeps working instead of dying after a few steps.
- **Copy a chat and see exactly what happened.** Copying a conversation now adds a short **Diagnostics** section: a plain-English "likely cause" if something went wrong, plus the tokens used, which tool returned the most data, and whether the model was swapped mid-run. Paste it into a bug report and the reason is right there.

## [2026.7.22] — Every chat knows its project, and long chats stay fast

- **The chat is labelled with the project it's about.** Open a new conversation and the panel now shows the project name at the top instead of a generic badge — so at a glance you always know which project this chat belongs to, and existing chats show their own project too.
- **Consolidate a long conversation into a clean summary.** A new **Consolidate** button sums up everything so far into one tidy recap the assistant shares back with you. From that point on the conversation carries just the summary forward — so a chat that's grown huge stays fast and focused instead of dragging its whole history along.
- **Branch off into a fresh chat without losing the thread.** The new **Fork** button takes what you've discussed, summarizes it, and opens a brand-new conversation that picks up right from that summary — perfect for splitting one long thread into a new direction while keeping the context you built up.
- **Copy a chat and get the full picture.** Copying a conversation now includes which project and model it used and the chat's name, so a shared transcript is traceable on its own — no guessing where it came from.

## [2026.7.21] — Big jobs get done, not dropped

- **Ask for a big job and it gets handed to the team, not abandoned half-done.** When you ask the assistant to do something large — like "turn every open item in my roadmap into goals, epics, and tasks" — it now does the planning right there in chat, then creates a task with the full brief and hands it to a cloud agent to carry out end-to-end, and tells you where to watch it. No more stalling partway through a long job.
- **It finds your files instead of giving up.** Ask about a document like your roadmap and the assistant now searches for it — even if the name is spelled a little differently or it lives in a subfolder — rather than saying it can't be found. And it no longer chokes on very large projects when looking around.
- **More room to finish in one go.** Everyday multi-step work now runs comfortably to completion in a single chat instead of cutting off early.

- **The chat box highlights as you type.** It lights up in BuilderForce blue while you're writing — so it's always clear where your focus is — and settles back to normal once it's empty.
- **Everything you need in one tidy toolbar.** A new **＋** menu keeps your inputs together: upload a file from your computer, pull in a file from your workspace, or let the assistant reach the web. A new **/** menu lets you dial the assistant's effort — Quick, Balanced, or Thorough — turn step-by-step thinking on or off, and jump straight to your account settings.
- **Auto mode, one tap away.** Flip Auto mode on right from the chat box to let the assistant carry out its actions without stopping to ask each time.
- **Talk instead of type.** Where your editor supports it, tap the microphone to dictate your message.
- **Switch models without leaving the chat.** The model name beside the box is now a button — click it to pick a different one.

## [2026.7.13] — Your message is never lost when a session expires

- **Fixed: a chat error you can dismiss — and a message you don't lose.** If your session expired mid-send, the chat used to show a red "Invalid or expired token" error you couldn't close, and the message you'd typed was gone. Now the error banner has a **Dismiss** button plus a one-click **Reconnect** that re-establishes your session, and the text you sent is put back in the composer so you can send it again once you're reconnected.

## [2026.7.10] — Roadmap, retros, and poker — in the editor

- **Three more pages open natively.** "Open Page…" now includes your **Roadmap** (items grouped by Now / Next / Later, with target dates and status at a glance), your **Retrospectives**, and your **Planning Poker** sessions — each opens instantly in the editor like the rest, no blank panels. Click any item to pick it up with the chat (plan a roadmap item, turn retro feedback into tasks, or review the estimates). That completes the set: Backlog, PRDs, Roadmap, Retros, and Poker are all in the editor now.

## [2026.7.9] — See goals, epics, and tasks as one tree

- **Your OKRs sit at the top of the tree.** Turn on Hierarchy view and each of the project's goals now leads the list, with the epics and tasks that deliver it nested underneath — and their sub-tasks below that. One glance shows how today's work ladders up to what you're trying to achieve, all levels and every type in one place.
- **Focus on what needs you.** A new "Needs attention" toggle in the toolbar filters the list to just the items that are blocked, past due, or gone quiet for two weeks — so as the manager you can jump straight to what's stuck without scrolling past everything that's fine. At-risk items are flagged with a ⚠ right in the list.
- **Just my work, one click.** An "Assigned to me" toggle narrows the list to the tasks you own — pair it with "Needs attention" to see exactly what's on your plate and slipping.
- **Fix a mislabeled item in two clicks.** Right-click any task or epic to change its type — turn a plain task into an epic, or promote an epic that's really a goal into a proper OKR (its child tasks come along and it starts counting toward the project's direction).

## [2026.7.7] — See your tasks your way

- **Flat or Hierarchy.** Switch the Project & Tasks list between a flat list and a hierarchy that nests each task under its epic — one click in the view's toolbar.
- **Group, sort, and filter.** Group the flat list by status or priority, sort by status/priority/title/key, and filter to just the statuses you care about (e.g. show only In progress). Your choices stick per project.

## [2026.7.6] — Auto-approve now really means it

- **Fixed: "Auto-approve" is respected the moment you tick it.** Turning it on mid-task now skips every remaining approval in that run — previously the chat could keep asking a few more times before it took effect.

## [2026.7.5] — Pick a workspace and a project, and everything follows

- **Choose who you're building for, right at the top.** The Project & Tasks list now opens with your workspace — one click to switch between the workspaces you belong to (or spin up a new one), no digging through menus. Under it sits your project, then that project's tasks: a clear top-to-bottom line from "which team" to "what's next."
- **Every panel follows the project you pick.** Select a project and your chats, your approvals to act on, and your spend all narrow to just that project — so you see what's due and what needs you for the thing you're actually working on. Pick no project and you get the full picture: every chat and every approval, each tagged with the project it belongs to, so nothing gets lost.
- **Switch projects and it all keeps up.** Change the project (or the workspace) and the whole sidebar re-points in place — chats, inbox, and insights included — with the active project shown in each header so you always know what you're looking at.

## [2026.7.4] — Your backlog and specs, in the editor

- **Open Page… is back — and it works now.** The picker returns with two pages that open natively and instantly (no more blank panels): your **Backlog** (every task grouped by status, with priority at a glance — click one to start working on it with the chat) and your **PRDs & Specs** (grouped by status — click one to pick up where you left off). Both stay live as work moves and follow the project you've selected.

## [2026.7.3] — Your project's whole picture, right in the editor

- **New: Project 360.** Open a project and see its whole picture without leaving VS Code — overall health, the gaps worth closing next, and who on your team is moving the work (or idle). Every item is one click from action: open the board, hand it to the chat, or run a task. It opens instantly and stays live as work moves — built the same reliable way as the chat, so it just works.
- **Retired the pages that wouldn't open.** The old "Open Page…" picker tried to load web pages inside the editor and too often showed a blank panel. It's gone; the Board and the new Project 360 are the in-editor views, and both open natively and reliably.

## [2026.7.2] — When a page won't open, it tells you why

- **Clear diagnosis when an in-editor page won't load.** If a BuilderForce page opened via "Open Page…" doesn't appear, the BuilderForce Embed output channel now spells out the reason in plain language — the page couldn't be reached, it loaded but its code didn't run in the editor, or it started but stalled — instead of a silent "didn't render." No frontend redeploy needed to see it.

## [2026.7.1] — The chat already knows your project

- **No more "which project?"** — the chat now works on the project you've picked in the sidebar. Ask it to review your pull requests, fix errors, or list tasks and it acts on your active project straight away, instead of stopping to ask you for a project id. Switch projects and the chat follows.

## [2026.7.0] — Every page opens

- **Open Page… only lists pages that open.** The picker now shows just the views that come up in the editor — the two that couldn't (Sprints and Velocity) are gone, so nothing you pick leaves you staring at a blank panel.

## [2026.6.42] — Your team's work, in the editor

- **A Work Inbox** — a new sidebar list shows what needs you: pending approvals to act on, plus one-click starts for the jobs below. No dashboard trip.
- **Review your pull requests** — ask the agent to list your open PRs, summarize their status and CI checks, and flag what's stale or blocked.
- **Fix production errors** — the agent can now see your unresolved runtime errors and take you straight from an error to a fix in the code (works the same in the web app and the editor).
- **Open a pull request** — one action reviews your changes, commits them on a branch, pushes, and opens the PR.
- **Review changes before you commit** — open all of the agent's edits as one diff in Source Control.

## [2026.6.41] — More git, same toolset everywhere

- **Works your git history** — the agent can review `git status`/`diff`/`log`, sync the
  latest, and undo or redo its own changes, so it can check and correct what it did before
  you commit.
- The editor agent now uses the exact same coding tools as BuilderForce's cloud agents, so it
  behaves the same whether it runs in your editor or in the cloud.

## [2026.6.40] — Ships verified code: runs your tests, finds code, opens PRs

- **Verifies its own work** — after editing, the agent can run your tests, build, lint, or
  typecheck and read the results, then fix what fails before telling you it's done — instead
  of leaving you to find out it broke.
- **Commit & ship from chat** — it can run `git` and `gh` to commit, push, and open a pull
  request, so a change goes from idea to PR without leaving the editor.
- **Finds the right code fast** — searches your whole repo for what to change before editing,
  so its edits land in the right place on large projects.
- Every command runs in your workspace and asks for approval first, showing the exact command
  line before it runs.

## [2026.6.39] — Run your team's work from the editor, with full visibility

- **Run your team's work from the editor** — open, update, and dispatch projects, tasks, and
  OKRs right in chat, and follow a run's status without switching to a dashboard.
- **See exactly what the agent did** — its reasoning, each tool call with input/output, file
  edits, and errors are all visible, so you can trust and verify before applying.
- **Show it a screenshot** — paste or attach an image of a bug, error, or design and the agent
  acts on what it sees (previously a pasted image could return an empty reply).
- **Copy chat & Diagnostics** — one click copies the whole conversation for a teammate or
  support; another runs connection diagnostics.
- **Pick up anywhere** — conversations are shared with the BuilderForce web app, so you can
  start in the editor and continue in the browser.
- Editor UI is fully localized (English, 简体中文, Español, Français, Deutsch).

## [2026.6.31] — New extension id, Marketplace publish fix, refreshed brand icon

- **Renamed the extension id to `builderforce.builderforce-ai`** (was
  `builderforce.builderforce-vscode`) and the display name to **"BuilderForce.ai"** (was
  "BuilderForce"). The previous extension was removed from the Marketplace and, per
  Marketplace policy, both a removed id *and* its display name are permanently reserved and
  cannot be reused — so the extension now ships under a new id and title. Publisher
  (`builderforce`) is unchanged.
- Removed the proposed `chatSessionsProvider` API declaration from the manifest, which was
  blocking Marketplace publishing (proposed APIs cannot be shipped to stable VS Code). The
  dedicated chat-session tab was already feature-detected at runtime and no-ops on stable
  builds, so nothing changes for published users; the stable `@builderforce` chat
  participant and sidebar are unaffected.
- Ships the updated BuilderForce.ai brand icon.

## [2026.6.20] — Coding agent, codebase grounding, browser sign-in

- **In-folder agent editing** — the chat now runs an agentic tool-calling loop with
  sandboxed file tools (`read_file`, `write_file`, `edit_file`, `list_files`,
  `delete_file`) rooted at the open workspace folder. Mutating edits are gated by
  `builderforce.permissionMode` (`ask` shows Apply/Skip; `acceptEdits` auto-applies).
- **Codebase scan + knowledge summary** — first time you open a folder, the extension
  scans it and writes `.builderforce/architecture.md` + a grounding summary (cached by a
  file-tree version token; re-run with **Rescan Codebase**). The summary is injected as
  agent context so it doesn't misfire. A "● grounded" chip shows when active.
- **Browser device-code sign-in** — `Sign In` now runs the RFC 8628 browser flow against
  `/api/auth/device/*`, falling back to paste-key when those endpoints aren't reachable.
  Registered as a proper VS Code authentication provider (shows in the Accounts menu).
- **Real mascot icon** (agentHost brand mark) for the activity bar + gallery.

## [2026.6.17] — Initial publishing surface

- Sidebar **Chat** webview (Activity Bar container) with streaming responses from the
  BuilderForce gateway (`/llm/v1/chat/completions`).
- **Sign in / Sign out** via SecretStorage (OS keychain). v0 uses paste-key; browser
  device-code login lands once the `/api/auth/device/*` endpoints deploy.
- **Pick model** from the live gateway pool (`/llm/v1/models`, cached).
- **New chat**, **Open settings** commands; configurable `baseUrl`, `defaultModel`,
  `permissionMode`.
- Dual-registry publish pipeline (VS Code Marketplace + Open VSX).
