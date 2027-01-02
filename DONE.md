## 2027-01-02  ✅ RESOLVED Internet sharing in BuilderForce Desktop: Rust helper reviewed and corrected

An independent review of the .NET to Rust port in builderforce-inference. The [report](https://github.com/SeanHogg/builderforce-inference/blob/main/docs/reviews/internet-sharing-rust-migration.md) has the parity matrix, findings and measurements. Its verdict is a conditional pass: nobody has run live sharing with the Rust helper yet.

- **Protection.** The packet guard opens before the hotspot and closes after it. It also covers late starts, lost VPNs, false source addresses and DNS.
- **Elevation.** The elevated helper no longer opens the browser or Windows Settings through the user's own file associations.
- **Lifecycle.** Stop, sleep, sign-out, hanging Windows calls and crashes have defined results. Hotspots that the user started are left alone.
- **Dashboard.** `app.js` is split into modules. Wi-Fi name, password, band and security can be changed.
- **Packaging.** About 5 MB instead of 242 MB, without .NET and without the Visual C++ redistributable. Setup stops sharing before it changes files.
- **Checks.** Duplicate implementations 0 → 0. Rust tests 18 → 389, Node tests 81 → 159.
- **Still open.** INF-G032, INF-G033, INF-G034 and INF-G036. Nothing was released, and the .NET code is still in the repository.

## 2027-01-01  ✅ RESOLVED bfi model management and structured output do what they say

A review of the P0 work in the [BFI capability assessment](https://github.com/SeanHogg/builderforce-inference/blob/main/docs/bfi-capability-assessment-2026-12-31.md) found faults in pull, show and delete, and the three defects of OWN-G062. All are fixed in builderforce-inference, each with a regression test. No release carries them yet.

- **Names.** A model pulled as `org/name:quant` now works under that name, or its alias, in chat, show, delete and `bfi run`. A quant matches whole words only, so `F16` never picks `BF16`.
- **Delete.** It was refused once any model had been loaded. An idle model is now unloaded and deleted; a busy engine still answers 409. When a name could mean two models, neither is deleted and the answer lists their paths.
- **Long downloads.** A one-hour limit cut any longer transfer, in `bfi pull` too. The limit is now 60 seconds without data.
- **Errors and disk space.** Free space is checked first. A full disk answers 507 instead of blaming Hugging Face, and a mistyped repo is named as a possible cause.
- **Structured output (OWN-G062).** An empty Ollama `format` means no format. `/v1/messages` refuses `output_config.format` and `output_format` instead of ignoring them. The crate notices check passes again.
- **Still open.** The extension does not use the server's download route yet (OWN-G063).

## 2027-01-01  ✅ RESOLVED The Pipeline bench no longer fails because a CI machine is slow

The gate compared replay times with fixed millisecond limits and failed 7 of 21 finished runs. CI machines differ in speed by about a factor of two, so it was measuring the machine (REL-G035).

- Each run now times a small fixed workload that uses no pipeline code. Millisecond limits are multiplied by its time against the reference, between 1 and 1.5. Turn, tool call and token limits are not scaled, and no limit was raised.
- The reference is 2.29 ms, the median of seven CI runs on `abe2ac124` and `63b1f55c2` (1.73 to 3.55 ms). The `spawn-child` kernel time followed it at 17 to 21 times the workload time.
- Run [53109335551](https://github.com/SeanHogg/Builderforce.ai/actions/runs/53109335551) failed at 66 ms against 62 before the reference was set. With it the limit is 93 ms. Applied to all seven reports, the highest stage is at 87% of its limit.
- `--update-baseline` corrects for machine speed in both directions and refuses on a machine past the cap.
- A real slowdown smaller than the machine factor can pass on a slow machine. It still fails on a machine at the reference speed.

[How the limits work](docs/specs/pipeline-bench.md#timing-limits-and-machine-speed).

## 2026-12-31  Synapse coding comparison and local training coach

The Synapse workspace launched [Qwen3 0.6B training](https://github.com/SeanHogg/Builderforce.ai/actions/runs/53068944252), verified the run revision and downloaded a comparison. The combined adapter and retrieval passed 3 of 30 expression repairs, lost previous passes and stayed out of the default configuration. BFI loaded the verified adapter locally. [Reproduction and measurements](api/qwen-pilot/coding/README.md).

The [Model Studio coach](packages/model-studio/OPTIMIZATION.md) can use a local GGUF or a user-selected online provider to suggest epochs for a separate local training target. The user approves the settings. Local history retains numeric outcomes and supports undo. See OWN-G009 for wider training and release work.

## 2026-12-31  ✅ RESOLVED A signed-in board opens where it was left

QA run [52998005281](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52998005281) failed the offline media test on all four tries. The document card was on the board but outside the part on screen, so it was not drawn. The board had restored its saved position, and React Flow's own "fit all cards", still waiting from the empty board, then ran over it. That fit was sized for the full stage, before the board shrinks into its panel.

- A board with a saved position no longer runs that fit. The server's default position, sent when nobody has set one, counts as none, so a board new to a device is still fitted.
- A signed-in board saves its position when a move ends. It used to wait for the next change to a card, so a pan followed by a reload was lost.
- Moving around a workspace board no longer changes its "edited" time, which decides whether this device's name for the board or the server's is the newer one.
- Known limit: a position the old fit already saved on a device stays until the person moves the board or presses Fit.

## 2026-12-31  ✅ RESOLVED A document keeps its colours in full screen

In dark mode, opening a document on the Canvas and pressing Full screen turned the page white with near-white text, a contrast of 1.1 where 4.5 is required. Full screen is drawn outside the canvas, where the canvas palette is not defined, so the paper fell back to white.

- The World's object panel now carries its host's palette into full screen (`ObjectViewModel.themeClass`, set in one place by `useCanvasThemedView`). This covers every panel: documents, cards, docks, Ideas and Insights.
- A 3D model keeps the World's stage colours there, as in the panel.
- The live QA suite opens a document in light and dark, goes full screen, and fails if the colours change or the text cannot be read (`qa-e2e/tests/canvas-fullscreen-theme.spec.ts`).

## 2026-12-31  ✅ RESOLVED The home page passes its accessibility audit every time

In QA run [52960923577](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52960923577) the audit of the home page failed once and passed on its second try. The failure was real: opened as a guest, the page failed the audit every time. The audit ran signed in, where the result changed from one try to the next. Why it could pass there is not known.

- "REAL" in the old-way diagram was half transparent, with a contrast of 2.64 where 4.5 is required. It is now set back by its colour and a broken outline. The replaced value in the Evermind picture had the same fault.
- The privacy and terms links in the data note are underlined, no longer told apart by colour alone.
- The audit opens the public pages as a guest and checks that it is still on the page it opened. The light theme is not audited yet: `REL-G052`.

## 2026-12-31  ✅ RESOLVED Boards open offline again

QA run [52953117503](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52953117503) failed its three offline board tests. The board rename change earlier today caused it: the rule for what a role may save had become a download of its own, and the canvas library did not fetch it while online. Without it, no board could be listed or opened offline.

- The rule is now part of the app's first download, so the board list needs nothing the library has not already fetched.
- Opening a board made before signing in, while offline, needed three more downloads and showed "Loading chunk failed". That step is now part of the board library.
- A test lists the downloads the board library may use, so a new one cannot be added unnoticed.

## 2026-12-31  ✅ RESOLVED A part of the app that cannot be loaded no longer replaces the page

Found in QA run [52948242445](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52948242445): the network went away just after the canvas library loaded, and "Couldn't load part of the app" replaced the whole page. The report does not name the part that failed.

- The app frame loads its extras on demand: the footer, the chat button, the announcements and others. One that cannot be loaded now shows nothing, the page stays as it is, and the extra appears once the app can be reached.
- The board, the public page content and the guest chat say in their own place that they could not be loaded.
- An extra never reloads the page. It is tried once more, and only then is the "new version" notice shown. The privacy check that runs before any request still reloads the page once, because nothing works without it.
- The insight side panels say when a view could not be loaded, and it appears once the app can be reached.
- A test checks every on-demand part of the frame, so a new one cannot be added without this. The parts inside the chat and the canvas are `REL-G051`.

## 2026-12-31  ✅ RESOLVED The live QA suite is green (REL-G034, REL-03)

Run [52942898351](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52942898351) passed 73 tests with none failed. One test, on-device generation, is skipped by design. The first run on 2026-12-30 had 18 failures.

One test passed on its retry because a rename had not reached the device's copy of the board:

- Renaming a board, from the rail or the library, now changes the copy on the device first and syncs from there. The server is asked directly only when the device cannot send the name, for example for a board it does not hold. A refused name is put back and reported; one the server gave no answer about is tried again later.
- The open board's header follows a rename at once, also while there are unsaved edits.

## 2026-12-31  ✅ RESOLVED A picture copied to another board gets its own file (REL-G048)

- Saving a card, connection or message that names another board's picture gives the board its own copy, or the uploaded file when both boards are in one workspace. Saving again makes no second copy.
- Merging drafts copies every picture before the merged board is deleted. If one cannot be copied, or a message already sent still needs it, both boards stay as they were.
- If a copy fails in an ordinary save, the rest of the edit is saved and the copy is tried again later.
- In a document, text typed while the picture is copied or uploaded stays.
- The accessibility audit in the live QA suite measures pages after their entry animations.

## 2026-12-31  ✅ RESOLVED A card waiting for its picture is kept, and saves once the picture is uploaded

- A card, connection or message that names a picture still to be uploaded counts as unsent everywhere: reading the board from the server leaves it alone, the header says that it waits, and its files stay on the device. If someone else changed the card meanwhile, the person is asked, as for any other conflict.
- After a read from the server the screen shows the board as the device holds it, so a write accepted during the read stays.
- The server takes every record id the shared package makes. Records it refused for their id are sent once more, with their latest content.
- When an upload finishes, connections and messages that name the picture are sent too, not only cards.

## 2026-12-31  ✅ RESOLVED Verify packaged local inference and retire two broken agent CLI versions (INF-G031, REL-G031)

[BuilderForce Desktop 2026.12.32](https://github.com/SeanHogg/builderforce-inference/releases/tag/v2026.12.32) includes [extension 2026.11.362](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52915234687) and [BFI 2026.12.35](https://github.com/SeanHogg/builderforce-inference/releases/tag/bfi-v2026.12.35). The two extension registries served the same archive as CI. A Windows installation opened the branded welcome screen and activated the extension. Its native addon answered a Qwen3 0.6B question offline. Mamba-130M F16 reproduced the 24-token Node and WebAssembly completion. That answer was off topic. See [the CPU comparisons](docs/roadmap/07-LOCAL-AI-RUNTIME.md#prompt-latency-and-working-memory) for prompt latency, memory costs and model controls.

[Agent CLI verification](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52931174441) installed 2026.10.34 on Windows and Linux and confirmed the npm deprecation notices for 2026.10.27 and 2026.10.28.

## 2026-12-31  ✅ RESOLVED A file dropped on a board survives a reload while it is being read

Reloading the page while a dropped file was being read, or just after, left its card at "Reading the file…" for good.

- The device keeps the file until the finished card is saved. When the board is shown again, the card continues by itself, also offline. Leaving the board and coming back does the same.
- Only one tab reads a given file, and a card is retried at most three times.
- A finished card is saved at once.
- A card that cannot continue on this device says that the file was not finished reading and asks for it again. That covers another person's file, a full device, a file too large to read, and a browser without Web Locks.
- Reading a file again reuses the pictures already stored for it.

The sign-in test of the QA suite starts its board in Hybrid, because "Local only" turns sync off by design. It passed in run [52916999378](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52916999378).

## 2026-12-31  ✅ RESOLVED Stream Mamba-1 on CPU and package training notices (INF-G031 implementation milestone)

The [full-size DeepSeek V2 Lite Chat run](docs/roadmap/07-LOCAL-AI-RUNTIME.md#full-size-mixture-of-experts-models) returned matching answers with resident and paged experts in the CLI. Extension 2026.11.362 bundles BFI 2026.12.35. The release candidate at 4e4afb2 produced matching Mamba-1 completions in [Node, Chrome and native inference](https://github.com/SeanHogg/builderforce-inference/actions/runs/52898105575). The picker excludes Mamba adapters and older engines without support. The standalone training module now carries the memory engine attribution and licence. [WebContainer training](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52896596199) passed in Chromium and Synapse.

## 2026-12-31  ✅ RESOLVED Long prompts with a mixture-of-experts model that fits in memory (OWN-G059)

`BfiEngine` computed such a prompt 4 tokens at a time; BFI 2026.12.34 uses passes of up to 512 tokens, and extension 2026.11.361 carries it. Qwen3 30B-A3B, about 1,285 tokens, Ryzen 7 7735HS: 44.5 s until the first token instead of 203 s, with the same answer. A prompt of 148 tokens: 6.1 s instead of 17.3 s. The new long-prompt time was the same in two runs; the others are one run each. Longer passes take only memory that the load left free, and Stop ends one inside a layer. Draft models, loads with a LoRA adapter and the browser keep passes of 4.

## 2026-12-31  ✅ RESOLVED Mixture-of-experts models, also larger than memory, in bfi and the editor (OWN-G055, OWN-G056, OWN-G058)

BFI 2026.12.33, extension 2026.11.360 and BuilderForce Desktop 2026.12.31 run Qwen3 MoE and GLM 4.5 Air. The command line also runs the DeepSeek V2 family, which GLM 4.7 Flash uses; the extension’s engine does not (OWN-G060, although the message of commit bd6a9e873 says it does). Experts that do not fit in memory stay in the file and are read when a token needs them. Design: `docs/design/moe.md` in `builderforce-inference`.

- **Correctness.** CI compares a small Qwen3 MoE and the first three blocks of GLM 4.5 Air, DeepSeek V2 Lite and GLM 4.7 Flash with llama.cpp; all pass. GLM 4.5 Air and Qwen3 30B-A3B answered and called a tool correctly at full size.
- **Speed on a PC with a Ryzen 7 7735HS, 62.8 GiB and an NVMe drive.** GLM 4.5 Air (73 GB): 0.9 to 1.2 tokens per second. In the extension’s engine a prompt of 1,101 tokens takes 187 s until the first token, where it took 1,280 s before passes of up to 2,048 tokens. Qwen3 30B-A3B: 5.6 to 5.9 with everything in memory, 3.1 to 3.7 with 8 GiB for its experts (hit rate 0.71 to 0.75).
- **Memory.** `auto` takes what is free less 2 GiB and gives it back when other programs need it. The extra memory of a long prompt is counted and lent by the experts.
- **Editor.** The load gets the model’s path and `builderforce.localModels.expertMemory`. The picker’s fit check counts paging. These models keep their conversation as q8_0, so GLM 4.5 Air has about 21,000 tokens of context instead of 5,600. Stop took effect within 0.1 s in the middle of GLM’s long prompt.
- **Command line.** `bfi run` uses the model’s chat template.

The limits that remain are in OWN-G060. Differences in tool use are OWN-G057.

## 2026-12-30  ✅ RESOLVED Contributors can save the boards they edit (REL-G036)

A workspace Contributor's boards, and their edits to boards shared with them, now save to the workspace and reach other people. The board's own role still decides who may change it. Projects, tickets and chats still need Developer or higher, and stay on the device for a Contributor.

- When the workspace grants less than the browser expected, boards still go up and no longer wait behind other work.
- A board with a change the workspace did not accept says so, instead of "Saved".
- Inviting someone to a board that is not saved yet names the reason, and the button shows that it is working.
- Files on boards count toward the workspace's storage limit, and a deleted board does not come back when an old device syncs.
- Images, audio and video added to a board save to the workspace. The server refused them because the app did not name a card, or because a recording named its codecs. Files refused before are sent once more, and the cards that waited for them follow.

## 2026-12-30  ✅ RESOLVED Prompt reuse and scoped CPU memory packages (INF-G031, P0 and native P1)

The app pins [Memory and MCP 2026.10.118 with Engine 2026.10.70](https://github.com/SeanHogg/builderforce-memory/actions/runs/52893729454). The CPU session accepts a caller-provided Mamba-1 checkpoint and matching tokenizer. Each completion discards its working state. No trained weights ship with this update. The [runtime measurements](docs/roadmap/07-LOCAL-AI-RUNTIME.md#prompt-latency-and-working-memory) cover initial prompts, follow-ups and both model control passes.

## 2026-12-30  ✅ RESOLVED One agent list in the composer menu, on every surface (AE-G122)

The `/` menu's Agents tab named the same installed agents under Coordinator, Roles and Installed agents. It now has one row per agent: who leads, who helps in Auto Flow, or who executes and reviews in Manual. The model list opens under BuilderForce, and agents that are not installed fold into one line. VS Code, the desktop app, the web Brain panel, Canvas and Studio, guests and the Chrome side panel all use the same brain-ui component. Design: `.builderforce/design/agents-auto-flow.html`.

Defects fixed with it:

- An installed agent that leads the chat no longer appears beside an executor and a reviewer that never run.
- The BuilderForce runtime has no Helps switch, because the planner never hands it work.
- The web Brain panel no longer shows an Auto Flow | Manual switch, because only canvas turns run the flow.
- The Chrome side panel has the grouped list in place of the old flat model list.
- In Manual, a model picked for BuilderForce while it stands in for an agent that is not ready is kept.
- On the Create page the menu opens downward. It opened upward into the space above the message box, which cut off the agent rows and, on a tablet, put the tabs under the page header where they could not be clicked.

Shipped in VS Code extension 2026.11.360 and Chrome extension 2026.10.42. Installed agents cannot be run from the web until AVR-18 is built.

## 2026-12-31  Going offline no longer blanks the app or loses a new board

The first post-deploy QA run on the fixed site, [52865838100](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52865838100), had 10 failures, down from 18. The next one, [52887245863](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52887245863), has 67 passes and 7 failures. All seven need a QA workspace where the account is a Developer or higher (`REL-G034`).

- When part of the app cannot load, the page first checks that Builderforce can be reached. Offline, it keeps the saved copy of the app, says what is wrong and recovers when the connection returns. Before this, it cleared that copy and reloaded to a blank page.
- A new board that was still being saved when the page changed is saved by the next page.
- A board renamed just before leaving gets its new name on the next page, without opening the board again.
- Lists of boards on the device follow changes with fewer reads of the local store, and the sidebar lists the new boards after a workspace switch.
- The credit link in the footer is underlined, so it does not rely on colour alone.

The suite's own setup also closes the Canvas introduction when the account prompt opens over it.

## 2026-12-31  The editor's `/scan` gives typing a turn between index saves

`/scan` saves the knowledge index twice in a row. Each step started a new time slice, so the chain could hold the editor for about 100 ms. All saves of one index now share one slice, and hashing the cards counts towards it. On a 1,500-node graph the longest hold fell from 118–215 ms to 47–58 ms on one PC. A 6,000-node graph still reaches 73–126 ms (`REL-G043`).

## 2026-12-30  Fixes for the failing QA end-to-end run

The post-deploy browser suite had 18 failures in run [52800676120](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52800676120). Some were product defects and some were tests that no longer matched the product. A green run on the live site is still needed to close `REL-G034`.

Product fixes:

- A board started offline is saved on the device before the page moves on. Before this, the board and its prompt could be lost.
- The World introduction and coach stay out from under the Create panel, and the prompt keeps its width in a narrow Board.
- Dropped images, video and document figures can be used offline, and a failed download is tried again.
- A Contributor sees that syncing needs the Developer role, and the device stops sending work the server refuses. The status is for the open board, not the whole workspace.
- People lists no longer show the previous workspace after a switch.
- Converting text with very long runs of spaces or symbols no longer freezes the document editor.
- Every object in the Canvas picker has a description, in all five languages.

Test fixes: the job builds the VS Code extension it tests, signed-in cases check what the server holds, and a case that needs a higher role says which one.

## 2026-12-30  One stuck cache load no longer holds up every request behind it

Requests that need the same uncached value share one load. If the request that started the load was cancelled, the load could stay pending for good, and later requests in that Worker instance waited on it. Requests now stop waiting after 10 seconds and share one replacement load. Work that is slow or costs money, such as AI calls, screenshots, embeddings and large repository reads, has a longer limit so it is not started twice too early.

The live site has returned intermittent errors on message threads, usage and attention lists. A stuck load could explain them, but that is not proven.

## 2026-12-30  Limit memory and knowledge in the opening prompt

Browser and editor runs share a ceiling of 1,200 estimated tokens for recall. A small model window can lower it. When both sources are available, Evermind gets up to half and cited knowledge can use the remaining room. Whole records keep their labels and citations. The agent still checks all candidates for conflicting decisions before it trims the prompt.

In [the opening-prompt fixture](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52816948025), the Evermind block fell from 1,002 to 580 estimated tokens in both hosts. These estimates cover one block. Total prompt length and time to first text depend on the model and the rest of the request.

## 2026-12-30  The API no longer has a 175-file import cycle

The repository scan found 175 files in `api/src` that all depended on each other through imports, plus five smaller cycles. Shared pieces moved into 11 small modules, and importers now use the module that owns each piece. One cycle is left on purpose: four database schema files whose tables reference each other. Behaviour is meant to be unchanged.

A new CI check, `check:api-import-cycles`, fails if a cycle appears outside the schema folder or grows past four files.

## 2026-12-30  API-key setup is table-driven, and a stopped media server lets go of its timer

The repository scan ranked the API-key provider handler as the most complex function in the codebase, at 172. Each provider is now an entry in a table, and the few with their own steps have small handlers. The highest score in the new files is 9. OpenRouter, xAI, Hugging Face, MiniMax and OpenAI use the same key helpers. About 300,000 old-against-new comparisons matched, apart from one intended change: a missing answer is stored as empty, not as the text `undefined`. The terminal prompts already return an empty string, so that guards other prompt sources.

All 41 listener and timer sites the scan could not pair with a cleanup in the same file were read. One was a leak: the media server's cleanup timer kept running after the server closed. It now stops with the server. The others are cleaned up from another file, go away with their owner, or are meant to last as long as the page or process.

## 2026-12-30  ✅ RESOLVED Chat templates get their end marker and spacing (OWN-G034)

`bfi` now gives a chat template the model’s own BOS and EOS text and trims block tags the way transformers does. TinyLlama gets `</s>` between turns and no extra blank lines. The code was already on main ([`f305a2d`](https://github.com/SeanHogg/builderforce-inference/commit/f305a2d) and later commits); the roadmap still listed it as open. It shipped in BFI [2026.12.31](https://github.com/SeanHogg/builderforce-inference/releases/tag/bfi-v2026.12.31), with regression tests for the end marker, the blank lines and a single BOS. The effect on answers was not measured.

## 2026-12-30  The full repository scan reports complexity and memory risk

`pnpm agent-tools` now measures cyclomatic complexity and structural memory risk along with its existing checks, and writes `code-health.json`. The first run covered 17,777 production files. 891 have a function scoring above 25, and 193 of those are above 50. It listed 523 listener and timer sites and 90 front-of-array queue sites for review. Memory results are estimates from syntax, not measured heap. 1,363 files, mostly SQL migrations and Swift, have a complexity score only. A full scan took 101 seconds, up from 73. See the [Agent Tools README](./packages/agent-tools/README.md#run-the-workspace-tools-together).

## 2026-12-30  ✅ RESOLVED A crashed GPU step no longer leaves work behind for another engine (OWN-G054)

When a GPU step panics, the launches its engine was still holding back are now discarded. Before, they could run later, outside the step's turn on the device, and an error they raised could be reported to another engine sharing the GPU. The defect was found by reading the code and was never seen in use.

The fix is [`1d4eb81`](https://github.com/SeanHogg/builderforce-inference/commit/1d4eb812d045857ec48f4043238f05b5f37206ad). Its two tests, one of which crashes a step on purpose, passed on a software GPU in [run 52739261455](https://github.com/SeanHogg/builderforce-inference/actions/runs/52739261455). The change shipped in BFI [2026.12.31](https://github.com/SeanHogg/builderforce-inference/releases/tag/bfi-v2026.12.31).

## 2026-12-30  BFI 2026.12.30 and Model Studio training

The [CLI](https://github.com/SeanHogg/builderforce-inference/actions/runs/52718575125) and [native and web packages](https://github.com/SeanHogg/builderforce-inference/actions/runs/52714834127) shipped. [Extension source](https://github.com/SeanHogg/Builderforce.ai/commit/0d1284525cd2c21b80458d8c4a1e6ae726f6379f) carries the native and web package binaries. Windows GPU chat now bounds queued work for large Qwen3 K-quant prompts. The [separate tiled kernel](https://github.com/SeanHogg/builderforce-inference/blob/42bd52ed0b4d52a4416700a4137ebf23a18ddb3e/docs/bench/windows-gpu-prefill-2026-12-30.md) passed the local Radeon comparison and is outside this release.

The [Qwen3 0.6B pilot](./api/qwen-pilot/README.md#first-6030-result) trained on 60 examples and compared three configurations on 30 held-out examples. The adapter with retrieval improved ROUGE-L and regressed on load time and throughput. It stayed unpublished. [Browser and editor training](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52725700264) exercised small CPU checkpoints. A browser memory sample includes the page and workers and cannot qualify a model for promotion.

## 2026-12-30  ✅ RESOLVED The Rust and TypeScript model stores agree (OWN-G023)

bfi already took the root `adapter_model.safetensors` first and refused manifest paths that differ only by case or by trailing dots and spaces. The shared fixture and its parity check were green on both sides. The last difference is now fixed in [`821e117`](https://github.com/SeanHogg/builderforce-inference/commit/821e11757f73fdb9321ce15c403548e1d5990e8e): `bfi` reads a store whose `tenant` folder is itself a link, and still refuses links below it. A `.gguf` link that leads into a linked tenant folder is refused under a plain name; before, it was accepted.

The tests pass on Linux, macOS and Windows, where they use folder junctions. The change shipped in BFI [2026.12.31](https://github.com/SeanHogg/builderforce-inference/releases/tag/bfi-v2026.12.31).

## 2026-12-30  ✅ RESOLVED Local engine fixes confirmed in the shipped build (OWN-G021, G022, G026, G028, G029)

The code for these five entries was already on main; the roadmap still listed them as open. [Release 52452508489](https://github.com/SeanHogg/builderforce-inference/actions/runs/52452508489) tested and built `d5184d3`, which is BFI 2026.12.29 and the engine bundled in extension 2026.11.355.

- OWN-G021. A request that names the loaded model another way (an alias, then its file name) keeps the loaded engine. A model, adapter or draft file replaced on disk is loaded again.
- OWN-G022. `bfi pull` and `bfi fit` report an `aliases.toml` they cannot read, once, then go on without aliases.
- OWN-G026. Each request has one random generator that moves on with every token. A request without a seed gets a new one, and a fixed seed repeats the same text.
- OWN-G028. No change was needed. On a machine at about 20% CPU, three runs with a same-code control compared today's stream parser with the original. It takes 0.92 to 1.00 times as long with one event per chunk, about 0.57 times with 1 KB chunks and 0.13 times with 16 KB chunks. Streams with `\r\n` line endings take 1.05 to 1.11 times as long, at most 0.07 µs per chunk. The control varied by up to 8%.
- OWN-G029. Opening the GPU for a local chat ends after 30 seconds of awake time, and that chat engine then stays on the CPU. A lost GPU ends the wait with `webgpu_unavailable`, and `support()` reports the GPU as unsupported from then on. The bundled native and browser builds include both. The device-loss tests ran on a software GPU in CI, not on physical hardware.

## 2026-12-30  Move cloud recall ranking into Agent Tools (MEM-G139 implementation)

[Agent Tools recall](./packages/agent-tools/src/recall) now supplies fusion, configurable decay, relevance filtering, query terms and lexical retrieval to governed memory and project facts. The API retains tenant-scoped reads, narrowest-scope selection before the relevance floor, caching and reranking. The 90-day default, cache versions and on-prem ranking are unchanged. The recall evaluation matched the saved baseline exactly. [MEM-G139](./ROADMAP.md) tracks the remaining replay timing checks.

## 2026-12-30  Share diagnostic tools and audits across agents (AE-G110, API portion)

Agent Tools owns the [diagnostics registry](./packages/agent-tools/src/diagnostics/toolDefinitions.ts), localized scoring, career analysis, telemetry scoring, audit evidence checks and score rollups. The API collects authorized data, caches results and stores runs. VS Code reads the same five audit definitions offline. The [CLI and MCP guide](./packages/agent-tools/README.md) covers `run_diagnostic`, which lists 33 diagnostics and five audits, describes inputs by ID and scores supplied evidence locally.

## 2026-12-29  Publish the local engine and verify CPU load and memory

[BFI 2026.12.29](https://github.com/SeanHogg/builderforce-inference/releases/tag/bfi-v2026.12.29) shipped alongside its Node and web packages. The four native addons in [extension 2026.11.355](https://open-vsx.org/extension/builderforce/builderforce-ai/2026.11.355) matched the published package byte for byte. [AI-15](./docs/roadmap/07-LOCAL-AI-RUNTIME.md#cpu-comparison-for-the-december-29-release) records the seven-round comparisons. On Qwen3 0.6B Q4_K_M at the 512 setting, the new release reduced median model load time by 24 ms on the two-thread EPYC 9V45 and 33 ms on the four-thread Neoverse N2. Peak process memory fell by 21 and 22 MiB respectively.

## 2026-12-29  Bundle BFI 2026.12.29 in the extension and web app

The [native addons](https://github.com/SeanHogg/builderforce-inference/actions/runs/52455602973) and [browser builds](https://github.com/SeanHogg/builderforce-inference/actions/runs/52455602988) come from d5184d39. The [Bonsai comparison](https://github.com/SeanHogg/builderforce-inference/actions/runs/52452512244) found a minimum cosine of 1.00000000 across 28 texts on both x64 and ARM64 against the previous r4 release. Qwen3 remains on r3. Extension 2026.11.355 carries the native build.

## 2026-12-28  Calibrate local CPU threads and run packed Qwen3 weights on native Vulkan

BFI now measures thread counts on request and automatically reuses a qualifying result for the same plain CPU model and executable in bfi run. Common fused decode operations avoid two descriptor allocations. The native addon can run Q4_K and Q6_K weights on an explicit GPU request. Auto retained CPU on the Ryzen 7 7735HS for Qwen3 0.6B, 1.7B and 4B Q4_K_M. The [local measurements](https://github.com/SeanHogg/builderforce-inference/blob/main/docs/bench/ryzen-2026-12-28.md) separate CLI, chat and GPU timings. [GPU CI](https://github.com/SeanHogg/builderforce-inference/actions/runs/52442610400) passed. These are source and verification builds. The installed Synapse package remains unchanged.

## 2026-12-28  Verify CPU profile analysis on cloud runs

The exact tool list includes the shared CPU profile reader. A regression test verifies that repository read access is sufficient and that removing it hides the tool even when other cloud capabilities remain.

## 2026-12-28  Independent fallback for guest Brain requests

Guest routing now checks configured providers and cooldowns before selecting a second free tool-capable endpoint. It prefers a different provider when available and keeps the same two-attempt budget. The Cerebras catalog records tool support for both configured models. Regression coverage includes a missing provider key and an individually cooled alternative.

## 2026-12-28  Bundle notices for shared repository rules

Agent Tools now bundles scripts owned by the repository root. The notice collector matches that root notice against the ported files as before and avoids counting the repository a second time as an unlicensed dependency. A regression covers a shared script, an external dependency and a ported file in the same bundle.

## 2026-12-28  REL-G027 shared repository analysis

[Agent Tools](packages/agent-tools/README.md) now runs the API, frontend and repository source checks from registered rules. The owners keep their policies beside their code. CI, pre-push and the edit hook batch checks over shared inputs. The read-only `/scan` action and `workspace__scan` expose the same checks, including schema drift and missing translations. Agent callers cannot execute the 16 host checks that require Git, generated artifacts, installed tools, a clock or external resources. A manifest test enforces that boundary.

The whole-repo scan with six readers covered 29,700 files in 159.4 seconds. It reported 33,649 findings across all profiles, including the 911 silent catches and 108 raw storage sites tracked by the guards. All four analyzers completed. Duplicate analysis recorded zero parse errors after Swift and Kotlin compatibility fixes. Serial and parallel fixture scans returned identical findings across directory boundaries. All 98 API guards and 36 frontend guards passed.

A later performance pass reduced the default scan to 35.0 seconds on 29,705 files on the same Windows workstation. It returned 33,657 findings with all four analyzers and zero duplicate parse diagnostics. File-level work now runs in parallel, with a single global graph and duplicate comparison. Rereading and hashing unchanged inputs to reuse the local report took 1.9 seconds. Any source change requires fresh analysis. Use `--jobs 1 --no-cache` for a serial reference.

The precision review narrowed runtime import, Docker cleanup, local path, bounded query and cache hash findings. Credential checks still report fixture tokens with redacted excerpts. Existing baselines retain their site keys and count limits through the shared comparison.

## 2026-12-28  Reuse WebContainer retrieval scores in Model Studio

With one match among 8 and 200 training prompts, the deterministic runtime probe counted 64 and 1,600 bytes of numeric typed-array allocation per query. Both now measure zero. The score buffer lives with the training index. Searches visit matching rows and break ties by original row order. CI checks both sizes, the three-module startup limit and repeated lookups. This measures one allocation category, not total heap use.

## 2026-12-28  Local WebContainer training and CPU adapter loading

The Optimize a model project in Synapse and on the web can train a small Evermind adapter from local JSONL or approved engineering examples, compare three arms and export artifacts without uploading examples. The worker cannot verify peak memory, so local results stay out of promotion. See [the walkthrough](packages/model-studio/OPTIMIZATION.md). Expert routing now builds masks and gathers together. The [Chromium exercise](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52351834511) trained, exported, reloaded and rejected an overlapping holdout.

The [native loader comparison](https://github.com/SeanHogg/builderforce-inference/actions/runs/52349059480) used Qwen3 0.6B Q4_K_M with a synthetic rank-8 adapter on 196 targets. Seven paired runs with two CPU threads had identical token IDs and final logits. Linux EPYC 9V74 median load was 1,565 → 880 ms and peak memory 2.37 → 1.96 GB. Windows EPYC 7763 median load was 1,399 → 996 ms and peak working set 2.36 → 1.95 GB. Generation ranges overlapped on both machines. The engine change is in source at 2ce6e17.

## 2026-12-28  Guest model fallback and Brain error details

Guest routing rotates eligible free models before the existing attempt cap. Request capabilities, exclusions, cooldowns and funding still constrain dispatch. The shared timeline folds a duplicate Canvas settlement into the failed completion. Technical details are available on expansion and the diagnostic trace stays intact. The Create drawer bounds the Work menu to the composer width. VS Code 2026.11.349.

## 2026-12-28  Shared first prompt on /create

The canvas library uses the landing composer controls and default input height. Chat or Work follows the first prompt into the new guest or workspace board. Existing callers without a mode retain their defaults.

## 2026-12-28  Keep the VS Code host responsive during /scan in 2026.11.348

The agent-tools scanner accepts a worker for the prepared, filtered files. The editor uses its Run Delta worker to build the snapshot and execute the rules. File access stays in the provider, the worker sends bounded results and cancellation stops the worker. Cached extract reads share the write yield budget. The performance ceilings are unchanged.

## 2026-12-28  Node provider capability contract

The exact Node capability list includes source.compare for the shared run delta analyzer. No runtime permissions changed.

## 2026-12-28  Synapse model optimization and Qwen3 pilot

Model Studio now turns approved RunDelta measurements into project datasets and compares the pinned base, training-only retrieval, and LoRA with identical retrieval prompts. Marked adapters need a bound evaluation before registration or routing. [Workflow and decision criteria](packages/model-studio/OPTIMIZATION.md).

[Qwen3 0.6B pilot](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52136007714) trained a rank-8 adapter on 12 synthetic examples with six separate evaluation cases. The initial retriever overselected a long example, so the stepper now ranks by normalized TF-IDF. The pilot failed the resource and sample-size criteria. Two local BFI passes on the Q4 model also showed increased working set and incorrect engineering decisions. The original model remains in use.

## 2026-12-28  Review Code and agent tool selection in 2026.11.346

Use the longest repository path to skip deep file suffixes during indexed ownership lookup. Keep engineering standards in the model prompt while excluding the standard rubric from tool selection. The cloud provider contract now includes scan and analyze_run_delta.

## 2026-12-27  Review Code in Agent World 2026.11.345

Review Code streams file counts and analyzer steps, displays the saved map while model judgments are pending and keeps the progress card below the controls. System ownership uses a directory index. Agent tools share analyzer cancellation and Knip package checks. The VS Code worker uses the bounded Node launcher. Updated board and scan fixtures and included scanner dependencies in isolated build fixtures.

## 2026-12-27  Agent World workspace and project selection in VS Code

The Site menu opens above the board and offers workspace and project pickers even before projects load. Switching workspaces clears the previous board and project cache. An explicit project choice resumes the board in the chosen workspace. Sign-in no longer picks the first project. Existing installations need to choose once because earlier selections had no tenant or record of who chose them. Long task titles wrap within their cards. The Release matrix check follows Run Delta into agent-tools.

## 2026-12-27  Synapse setup and welcome

Windows Setup selects the Synapse desktop shortcut by default on fresh installs. The shortcut opens Synapse directly. Its Welcome page offers **New Project from Starter** with BuilderForce branding. The installer check verifies the shortcut target after a silent per-user installation.

## 2026-12-27  World header test startup

Load StageHost at collection in the header suite so the cold module transform finishes before the first timed render check. The real stage host, original assertions and timeouts are unchanged.

## 2026-12-27  REL-G027 shared scan action and Run Delta consolidation

Moved the comparison engine, contracts, prediction code and tests into [agent-tools](packages/agent-tools/README.md). The VSIX, web, Node runtime and cloud use the same tool definitions. Workspace MCP publishes `workspace__scan` and `workspace__analyze_run_delta`. The read-only `/scan` action accepts scope, rule and path filters. Filtered scans bypass the legacy lint and coverage steps. The chat gate tests verify the user command stays in history and the answer skips model generation on all four surfaces.

The whole-tree CLI and agent scans now share snapshot evaluation, finding conversion, redaction and rule selection. The Node guard runner registers project manifests through agent-tools. Its walker, oxc loader, baseline comparison and report helpers live there. The CLI accepts `--baseline` and an explicit `--update`. Bundle directories are excluded by path and god-file growth identifies the first line beyond the limit.
The shared Node runner now schedules manifest checks for CI, pre-push and the frontend edit hook. Native dialogs, raw storage, error fallbacks, API request bodies and five silent-catch rules run over scan snapshots. The migration verified all 911 silent-catch sites by rule and source tree, 108 storage sites and zero raw body reads. The file ratchets reject new sites during updates.

Cold scans build graph facts in memory for cycles, partition violations and god modules. The CLI reuses the duplicate detector's oxc parse for syntax rules and static import references. The release workflow runs the product profile over the repository and publishes a summary. On 2026-12-27 the product scan found 467 matches after excluding evaluation documentation and SQL calls from two unrelated checks.

The final single-process run covered 29,571 files in 447.2 seconds and returned 29,673 findings. It reproduced all 911 silent catches and 108 storage sites and reported 23 cycles, 227 god modules and 5,377 partition violations. Duplicate analysis logged 41 parse errors. The parallel run took 255.6 seconds and omitted relationships across top-level folders. All 98 API guards and 36 frontend guards passed. The December 28 verification above supersedes these scan results.

## 2026-12-27  Brain planning prompt token accounting

Applied the 146-token prompt delta from 5d14bd12ca to five parity records after operator approval. CI job 161040323725 identified eleven trimmed counts, six estimates and six corresponding messages. No assertions or comparison logic changed.

## 2026-12-27  Model optimization projects

Open [Optimize a model](packages/model-studio/README.md) from Synapse or the web. Pin a base revision, check dataset splits, train a LoRA adapter in a notebook and compare quality, load time, memory, latency and throughput before choosing what to use.

## 2026-12-27  World node aliases

Skip missing file aliases when resolving agent focus. Added a regression for reaching a subsequent direct match and stopping there.

## 2026-12-27  Reduce World layout and animation work

Stop scanning graph marks once agent focus is resolved. Index questions once, cache plate elements and projection buffers across frames, skip unchanged position writes and prune packing state on roster changes. Added regression tests for key reads, element lookup reuse, roster replacement and question order.

## 2026-12-27  Brain planning prompt approval

Bound the two existing snapshot approvals to their exact new file hashes following operator approval for the system prompt text alone in 066c7a630. All count, trace and comparison rules remain intact.

## 2026-12-27  World complexity and Brain prompt records

Measured World with complexityReport and separated drawer selection, station placement, mode clearance, site guidance and timeline labels. Updated only the system prompt text in 73 stored Brain records for the planning change in 5d14bd12ca. Traces and token counts are unchanged.

## 2026-12-27  Canvas World on phones

Replaced the duplicate prompt heading with the Brain launcher. Restored the Look, Walk and Design icons, reserved their space above place labels, differentiated person plates and added empty-lot roads. Named phone signs disclose project guidance. The joined Live control and idle lane guides keep playback and project status tied to actual history. Added regression coverage.

## Resolved 2026-12-26 — Local engine packages and CLI 2026.12.26

- AI-15. [Run 52046840864](https://github.com/SeanHogg/builderforce-inference/actions/runs/52046840864) retained 210 of 210 main samples on each CPU for the five-model comparison without speculative decoding. [The release measurements](./docs/roadmap/07-LOCAL-AI-RUNTIME.md#cpu-comparison-for-the-december-26-release) include both prompt reading and generation. [Run 52056710316](https://github.com/SeanHogg/builderforce-inference/actions/runs/52056710316) repeated prompt reading at exactly 512 tokens and retained all 140 samples on each CPU. INF-G026 tracks the remaining gaps, including Qwen3 1.7B on the Xeon 8573C. [Run 51996966393](https://github.com/SeanHogg/builderforce-inference/actions/runs/51996966393) verified AMX and AVX-512 execution.

- COM-G040. Engine commit `194ced52` passed the [release dry run](https://github.com/SeanHogg/builderforce-inference/actions/runs/52041677975). The [Node addon](https://github.com/SeanHogg/builderforce-inference/actions/runs/52044263500), [browser package](https://github.com/SeanHogg/builderforce-inference/actions/runs/52044263404) and [CLI](https://github.com/SeanHogg/builderforce-inference/actions/runs/52044321066) are public. [Clean Windows and Linux installs](https://github.com/SeanHogg/builderforce-inference/actions/runs/52046626863) checked startup, browser and native support, CLI checksums and licence output.
- INF-G001 and OWN-G037. App commit `1dfc5191` adopted the engine builds. At `a0362a23`, [five suites passed](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52045937327). The public npm archives matched the recorded files for four native platforms, both WebAssembly variants and their notices, including the Rust standard library. The comparison verified npm integrity and checked binary files byte for byte, allowing CRLF and LF differences in text.
- [Release probe 52047687293](https://github.com/SeanHogg/builderforce-inference/actions/runs/52047687293) passed for seven chat models using the Linux x64 CLI, Node on Windows and Linux x64 and both macOS architectures, and both browser builds. [AI-16](./docs/roadmap/07-LOCAL-AI-RUNTIME.md#engine-20261226) lists the fixtures.
- The [Marketplace job](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52049412109/job/160943434264) published editor extension 2026.11.337. Open VSX accepted the submission with public download verification pending. The API and editor extension recognize the five released CPU families. The editor checks the installed engine before fetching a named tenant model or adapter. The browser reports bundled CPU support before download. The API container now includes the shared directory scanner for workspace listings.


## Resolved 2026-12-26 — Canvas outline test review recorded

The protected-test record covers the hosted flat board fixture and the new World focus case. All existing assertions remain.

## Resolved 2026-12-26 — Bonsai index preparation

Memory 2026.10.114 separates native and browser revision histories. The local CLI seeds a separate database from a consistent snapshot, clears the copied vector cache and keeps the old database available. OWN-G052 tracks release verification and the later switch to Qwen.

## Resolved 2026-12-26 — Canvas outline focus and page engine error messages (extension 2026.11.335)

The Canvas tests cover both layouts. World focus returns to the board, while a hosted flat board keeps its outline beside the settings. The page engine preserves unknown refusal messages verbatim and keeps recognized codes in transcripts for translation.

## Resolved 2026-12-26 — Agent CLI packaging and release jobs

- The CLI bundles the embedder adapter and checks the imports of the packed package (`4aa8bdd53` and `3317b713c`).
- Packaging, startup checks on Windows and Linux, and publication run in separate jobs (`70f5282ec`). [Run 52057939558](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52057939558) installed `@seanhogg/builderforce-agents@2026.10.33` from npm and verified startup on Windows and Linux. REL-G031 remains open for the two older versions.

## Resolved 2026-12-26 — Editor translations

- Removed 100 unused messages per editor language. All 1,676 translation calls resolve and the five catalogs agree on placeholders.

## Resolved 2026-12-26 — Account knowledge migration test uses the Node URL type

The migration fixture passes a Node URL to readFileSync so the API type check uses matching filesystem and URL declarations.

## Resolved 2026-12-26 — Model downloads and build checks

- A repeat download of a verified pinned model uses the local file and reports completion without contacting the hub.
- Release runs tests and TypeScript checks for nine kernel packages, including pipeline-bench. A missing local TypeScript parent now identifies the declaring file and the path it requested.

## Resolved 2026-12-26 — Index rebuilds and dataset splits

- OWN-G033. Exact and lexical search stay available during embedding rebuilds. Saved batches survive a restart. The runtime shares progress with callers joining a sync and honors follow-up requests for a full reindex.
- OWN-G043. The host checks the stored index under a write lock before saving. It preserves newer vectors and reloads changed files.
- User-supplied GGUF files have separate knowledge fingerprints. After replacing a loaded file, reload the host to use the new weights.
- Model Studio warns when a requested split leaves either training or evaluation empty. Add independent groups and rebuild the dataset.

## Resolved 2026-12-26 — Standalone run-policy tests resolve workspace packages

The Release job uses the shared Vitest aliases to load agent-stall. A regression checks the default model failover budget against the workspace export.

## Resolved 2026-12-26 — Account knowledge

- Active account owners can replace documents for an agent without a project. Knowledge belongs to the account and follows owner transfers. Project agents keep their existing permissions.

## Resolved 2026-12-26 — Model uploads and embedded chat

- OWN-G027. Small model uploads use the same registration claim and cleanup process as chunked uploads. A delayed registration cannot delete a saved model’s files.
- Embedded chat reports when the engine folds a conversation, once per completion. Malformed responses produce a warning without chat text.

## Resolved 2026-12-26 — Chat usage, provider settings and local checks

- IDE and agent chat count usage for paid and free BuilderForce routes. Free routes use no credits. Connected accounts and local models are excluded from this meter.
- Provider settings keep the same manager and owner controls in separate connection panels.
- Python and Rust finish checks use the host parser. Worker checks follow workspace imports. Code search reports a fallback without printing private source text.
- OWN-G045 and OWN-G046. Offline Canvas edits and deletes now follow the board’s normal editing rules.

## Resolved 2026-12-26 — Local knowledge and model recovery

- OWN-G035. Memory vectors carry the engine revision. Separate database files keep model changes from replacing a previous index.
- OWN-G042. Loading, searching, saving and rebuilding the index yield to the host. A rebuilt index can reuse lexical terms, and hosts read the revision from the header.
- OWN-G036. A GPU tensor type refusal can fall back to CPU. The client remembers that choice for the model.
- OWN-G041. The editor logs a native load failure and warns once. Only a build mismatch prompts a reinstall.

## Resolved 2026-12-26 — Local model messages and Canvas focus

- OWN-G048. Local engine errors use translated messages in web, VS Code and Chrome. The embedded engine keeps the original cause for retry decisions. Runtime packaging checks for missing native addons.
- OWN-G049. Focus reveals the selected card and keeps keyboard focus on the board when the outline closes. The World toolbar clears the header. The earlier phone navigation fix keeps labels readable at 200% zoom.

## Resolved 2026-12-26 — Access, uploads, models and datasets

- OWN-G019. Role refusals identify the required role across clients.
- OWN-G020. Multipart upload cleanup handles a completion that succeeded before reporting an error.
- OWN-G025. The tokenizer handles long runs of letters and whitespace.
- OWN-G030. Compatibility checks identify unsupported tenant models before download.
- OWN-G044. Dataset splits keep each document in one partition. Rebuild affected older datasets to apply the split.

## Resolved 2026-12-26 — Gateway provider definitions fit the existing code budget

Providers with standard chat endpoints now share one URL builder. A Perplexity regression covers its unversioned endpoint, key, requested model and catalog order.

## Resolved 2026-12-26 — Downloaded models belong to the machine (OWN-G050)

A downloaded model remains available after a workspace switch. The editor keeps the local selection.

## ✅ RESOLVED 2026-12-25 — The VS Code extension's missing translations, and a check for them (OWN-G051)

27 strings passed to `l10n.t` were in none of the five bundles, one of them newly wrapped in `visualizationPanel.ts`, so they always showed in English.

- **Strings.** All 27 are in the five bundles (`clients/vscode/l10n/`), with real translations.
- **Check.** `clients/vscode/scripts/check-l10n.mjs` runs in the extension's `type-check` and fails on a string missing from a bundle, an empty translation or a changed placeholder. Result: 963 files, 1,666 calls, 2,198 strings, 0 missing.
- **Review.** One independent review: safe to push; it removed a string and altered a placeholder to prove the check fails. It does not find text that never goes through `l10n.t`.
- **Commit.** 8204e7980.

## ✅ RESOLVED 2026-12-25 — Duplicate implementations outside the native apps: 173 → 0

The "154" in earlier entries was one session's slice. A whole-repo scan at `0db1bc6d5` found 348 duplicate groups: 170 in the Apple apps, 5 in the Android app, 142 in `agent-runtime`, 31 elsewhere. The Apple and Android apps are left as they are (operator decision), so 173 were in scope. The rescan of the finished working tree finds 0 of them; 175 remain, all under `apps/`.

- **How.** Each group now has one implementation, in the package or folder that already owned the concept, and every caller uses it.
- **Detector.** Snippets that wasm-bindgen generates count as generated code (detector version 21).

Defects the copies were hiding, fixed in the same pass:

- **Pairing.** Concurrent device and node pairing requests no longer lose each other's updates (one write queue per file). A padded device id no longer creates a second record. `qr` accepts a bare `host:port` and refuses malformed addresses or ones that carry credentials.
- **Voice-call webhooks.** A Plivo field named `constructor`, and non-ASCII Twilio signatures or stream tokens, are rejected instead of returning a 500. Secrets are compared by one function, `safeEqualSecret`.
- **Chat commands.** `/models` ignores senders who are not authorized, and `/modelsxyz` no longer matches it.
- **LINE.** A failed push is logged with the server's error text.
- **Usage and status.** Daily totals include `missingCostEntries`. `status --all` no longer counts shared sessions as an agent's activity.
- **Channel accounts.** The Feishu peer list no longer shows `*`, a list under `accounts` is ignored, and Matrix ignores an account with an empty key.
- **VS Code verify.** A file it cannot read is logged instead of treated as absent.
- **Dead code removed.** voice-call `tts-openai.ts`; Feishu `downloadImageFeishu`, `formatFeishuTarget` and `detectIdType`.

**Checks.** Fresh reviews of every part, with all findings fixed and re-reviewed. Old and new slug, Plivo signing and seeded-random code compared over generated inputs: no differences, except Plivo inputs that used to throw. Duplicate check against `0db1bc6d5`: 172 → 0, touched files 172 → 0, clones 0, unused exports and files 0 (the 173rd group was generated code, which the new detector version skips). Tests were written but not run locally. CI does not run some of these suites (`REL-G029`).

## ✅ RESOLVED 2026-12-25 — The Agent World on a phone matches the mockup's layout

Live at 360x780 the World was 354px tall, under a three-row toolbar, with the site card and the Brain pill over it. Web canvas only; desktop and VS Code keep their layout.

- **Height.** The board fills the shell: the 50px kept for a session bar that now floats is gone (`CreationCanvas.module.css`). The health chip takes a row above the World only when the app has problems (`AppHealthPill`, `onlyProblems`).
- **Toolbar.** Two rows: the pressed question is an icon, and "All questions" shortens instead of wrapping (`worldHud.css`).
- **Site card.** A short strip across the bottom, its text complete, wrapping round the L0-L3 pips (`siteSign.css`).
- **Brain pill.** It sits in the floating prompt's header row, and clears the timeline when the prompt is closed (`CanvasBrainLauncher`, `data-prompt`).
- **Measured.** The new styles applied to the live page at 360x780, dark and light, before the health chip change: World 354 → 404px (572px with the prompt closed), site card 110 → 65px, no sideways scroll.
- **Review.** One fresh review, no blocking defect; its spacing finding is fixed. Duplicate check against 65a14b843: touched files 0 after, clones 0, unused exports and files 0.
- **Still different from the mockup:** the prompt and the bottom navigation, which the mockup does not draw on a phone, take the rest of the height.

## ✅ RESOLVED 2026-12-25 — The iOS build finds its lint configuration again

`agent-runtime/.swiftformat` was deleted in a clean-up and the later restore missed it, so the iOS lint step failed. The file is back, `native-apps.yml` runs when either shared lint configuration changes, and `scripts/lib/nativeLintConfigs.test.mjs` fails if one goes missing. All five native app jobs passed (run 51869070642).

## ✅ RESOLVED 2026-12-25 — The pipeline bench catches a surface whose checkpoint store changes kind

- **Gap.** Stores that keep nothing now skip the per-step checkpoint (`RunStore.durable: false`). A cloud or workforce store marked that way by mistake would lose durable resume, and on workforce no replay finding would have said so.
- **Fix.** `surfaceProfile.json` declares `durable` per surface. `durableStoreFindings` (`packages/pipeline-bench/src/consistency.ts`) compares it with the completed `store_save` spans and names the store or the declaration to correct. The fingerprint takes the worst count across repeats.
- **Proof.** Hosted replay of the fix: 34 cells, 0 new findings, 0 budget breaches (run 51865645285). Two deliberately broken branches failed as intended: cloud with 6 `durableStore` findings (run 51866318889), workforce with 5 (run 51868145585).
- **Checks.** 73 bench tests in 8 files and the typecheck pass on the final text. Duplicate check: 154 → 154, touched files 0 → 0.

## ✅ RESOLVED 2026-12-25 — First visit to the Canvas: nothing covers the World or the privacy choice

Found by opening the live Canvas as a new guest and comparing it with `.builderforce/design/agent-world.html`:

- **Left panel.** The World opened with the panel over it, hiding half of the "Three things to know" card. The Canvas now starts it closed, as the mockup does; a link that names a chat or an agent opens it. The card is also layered above the panel in every host (`worldHud.css`).
- **Tour offer.** The "Guided tour" card opened over the privacy card and hid its buttons, almost completely at 360px. `useSectionTour` now holds an automatic offer until the privacy card is off screen, without spending its once-only visit. The board walkthrough uses the same hook. The signal is `useConsentPromptOpen` in `lib/analyticsConsent.ts`.

## ✅ RESOLVED 2026-12-25 — The Agent World on an empty session matches the mockup

Six gaps between the live Canvas World and `.builderforce/design/agent-world.html`, reported from a guest session with no project:

- **Places are objects in view.** The empty session opens at the mockup's camera (distance 52) instead of 11 m round the HQ, and place plates pin to their object or hide, never to the stage edge. Badge, sign and label bands read camera distance (`cameraDistance`, `ZOOM_BANDS`), so a short stage no longer opens on dots.
- **Colour.** Furniture reads eight new material tokens plus a screen bezel (`--stage-room-*`) through one kind-to-role map (`FURNITURE_ROLE`), with the World's one surface finish. The room designer's colour inputs take hex (`hexColor`), so an unpainted piece no longer shows black.
- **HQ room.** The default stand-up room is the mockup's furnished 12 x 9 m room with 2.4 m walls (`standupRoom`).
- **Left panel.** It overlays the stage, takes its width at once and slides by transform, so object framing and keyboard resize read the final width.
- **Toolbar and rail.** Both show before a graph is published. With no project the Canvas draws the World's empty lot, and the guidance reads on the site sign.
- **Hover card.** Every place and agent answers hover and click by the nearest box under the pointer. A click on empty ground lets the pick go.
- **One camera reader.** `placementCamera` in `@builderforce/stage3d/kit` replaces eight inline copies.
- **Measured.** `hoverTargetOn` per pointer move, first version (a box per target) against the shipped one, median of 7 runs, same pick on all 200 rays at each size: 9.6 → 1.4 µs at 20 targets, 104 → 16 µs at 200, 934 → 196 µs at 2,000. The static comparison against 5dd9d6d1a covered 51 files: 40 pass, 8 review (the per-frame and pointer findings were read; only hover needed a change), 3 truncated and so unmeasured (`Stage.tsx`, `placement/world.ts`, `roomDesign.ts`).
- **Review.** Two fresh Opus reviews; every finding fixed except the Launch pad's caption, which hides at the opening view as the mockup's does. Duplicate check against 5dd9d6d1a: 159 → 157, touched files 2 → 0, clones 0 → 0.
- **Not verified:** the rendered look in a real browser (dark, light, 360 px).

## ✅ RESOLVED 2026-12-24 — The memory MCP server starts without the npm registry (MEM-G131)

- `MEM-G131` **The installed memory MCP server could miss Claude Code's 30 s connect timeout.** The installer registered an unversioned `npx -y -p @seanhogg/builderforce-memory-mcp -p …` launch, so every session start queried the npm registry before the server ran.
  - Measured on a loaded Windows machine: `node -e 1` 2.3 s, one `npm view` 9 s, the server's own `initialize` 4–6 s. Together they exceeded the timeout (`CONNECT_TIMEOUT`), and the session had no memory tools.
  - Fix (builderforce-memory 0eccb8c, `@seanhogg/builderforce-memory-mcp@2026.10.113`): `builderforce-memory-install` installs the server into `~/.builderforce-memory/server` (`installLocalRuntime`, `packages/memory-mcp/src/install/local-runtime.ts`) and registers `node <bin>`. Re-running it updates the install; `--runtime-dir` picks the folder and `--npx` keeps npx.
  - A failed local install is reported and falls back to a version-pinned `npx --prefer-offline` spec. The Claude Code plugin manifest uses the same pinned form.
  - Tests: `packages/memory-mcp/tests/local-runtime.test.mjs`, including `regression: the installed launch never queries the registry at startup` and a check that the runtime bin path matches the package's published `bin`.
  - This machine: the user MCP entry now runs `node` on a local install directly; `initialize` answered in 6.6 s.
- **Checks.** Fresh Sonnet review: no HIGH findings. Duplicate check `--repo builderforce-memory --base 58f8ea8`: 0 → 0. CI and Release green (run 51703268359); npm serves 2026.10.113.
- **Known limit:** `--prefer-offline` helps only once the npx cache is warm, so a cold first plugin launch still downloads. The installer's local runtime is the path that removes the registry from startup.

## Release checks — 2026-12-24

- `AE-G114` Reviewed all four protected test changes against the approved files. Three cover Model Studio project actions and starters. The Canvas resize case follows the two-row, 55 px initial height and retains the drag and keyboard assertions. `check-tests-unchanged.mjs` went from four mismatches to zero, with 232 approvals matching and 27 skip markers unchanged.
- `SEC-G008` (partial) Campaign tracking uses the per-send token and upload session claims include the tenant predicate. The tenant-scope check reported zero new findings. The baseline fell from 123 statements in 63 files to 122 in 62. The remaining exceptions stay on the roadmap.
- Six local suites passed 165 tests across preview ingress, origin identity, egress policy, container egress, upload persistence and campaign delivery. Deployed verification for `SEC-03` remains open.

## ✅ RESOLVED 2026-12-24: one span trace per run, no per-span writes, green Release install

- `AE-G112` Per-span writes removed. The run's whole span trace is delivered once in its final outcome.
  - **Writers removed:** in 26fd213db, the cloud `timelineSink.workflow` became a no-op hook and the on-prem `persistSpan` was deleted from `relayRunSinks.ts`.
  - **Drivers:** bench drivers observe closed spans through `recorder.closedSpans`. The brain hosts deliver the settled trace through `getRunDeliveredTrace`.
  - **Helpers:** the unused `workflowAuditRow`, `readAuditRows` and `workflowMetricsOfAuditRows` helpers are deleted.
  - **Measured:** [replay at 5dd9d6d1a](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51687287118) shows 0 efficiency findings on all seven hosts and 0 timing breaches. Before the change, `efficiency.sink-write-amplification` fired in all 13 cloud and on-prem cells at 3704818cf.
  - **Retry:** the first attempt's 17 ms against 15 on cloud planning `host_model_setup` measured 12 ms on an unchanged retry. No budget was changed.
  - **Evidence:** see `docs/specs/pipeline-bench.md`.
- `AE-G113` `packages/agent-tools/src/worker-safety.test.ts` treats a subpath nested under a node-only one (`./parse/node/testing`) as node-only through one `isNodeOnlySubpath` rule.
  - Both the import check and the export check use that rule.
  - A regression case pins nested and look-alike subpaths.
  - This clears the Release failures in "Verify kernel package (agent-tools)" and "Verify API (vitest 2/4)" that began with 895f7ef0a.
- **Stale protected-test approvals:** three protected tests changed in 784072a71 for the Model Studio project types and no longer matched their recorded hashes.
  - Each change was reviewed and re-bound in `scripts/tests-unchanged.approved.mjs`: `projectTypeActions.test.ts`, `canvasAppSurface.test.tsx` and `projectTypes.test.ts`.
  - All three add regression cases. The one replaced case in `projectTypes.test.ts` is covered by stronger ones.
- **Release install:** every Release job failed at `pnpm install --frozen-lockfile` after c43e557c6. The lockfile recorded `@types/node ^26.6.6` for `packages/local-inference`, and its `package.json` did not.
  - The `package.json` now declares it.

## Roadmap review 2026-12-24

- `CIX-G017` The API advertises `docs.search` for SOPs and documentation in `incidentTools.ts`. `toolAliases.ts` preserves the old `knowledge.search` spellings. All 16 tests in `toolNaming.test.ts` passed.

### Implementation evidence for ongoing work

These records cover completed steps. The [roadmap](./ROADMAP.md#consolidated-gap-register) tracks remaining integration, release and verification.

- Studio passed 344 focused tests and the local Chromium service-worker check on December 1. See [Studio acceptance](./docs/specs/make.md#design--studio-local-first).
- Growth Workforce shipped F1–F9 in WebContainers `2026.11.55` and VSIX `2026.11.256`. VSIX `2026.11.257` extended team creation and launch to all four assessed surfaces. See the [assessment](./docs/roadmap/WORKFORCE-ASSESSMENT-2026-12-07.md).
- `REL-06` exercised all three release gates on November 26. The November 30 build used 89% of the Worker size budget. `REL-02` passed local frontend tests, four hosted shards and 30 guards. `WC-04` ran the reference app in both browser and IDE launcher on December 1.
- `AE-G112` Cloud and relay sinks removed per-span row writes. The [original benchmark](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51660963526) reported amplification in 13 cells.
- The December 17 cleanup centralized the latency guard in `run-policy` and the placeholder finish limit in `agent-run`, surfaced cloud orchestration errors and removed stale loop comments.
- `DEFER-G015` Commit `1fa014522` added build output and preview decisions to Canvas diagnostics. `evaluatePreviewGate` blocks a failed agent build until a successful rerun or clean check.
- `AE-G067` The November 26 profiles measured 14.7 s in live extraction and 10.9 s in badge extraction. The fix skipped empty secret scans, filtered rules by literal hints, memoized import resolution and yielded every 500 files. The follow-up passed 124 code-shield, 11 agent-tools and three mapFit tests.
- `AE-G068` Perspective map framing now uses drawn points. Single-stop radius fell from about 500 to 124 units. Three `mapFit` tests cover the change.
- `AE-G073` Reusing the existing node index and findings map eliminated eight redundant settle reads in the knowledge view.
- `MEM-G129` Pack export redacts credentials and masks home paths. Tests now share platform mocks and a host-path fixture.
- `UP-G020` December 2 added the Media lens and board routing for plain Studio project links.
- `CIX-G004`, `CIX-G005` and `CIX-G007` centralized parsing and chunking in `packages/code` and switched symbol ranking to memory’s `LexicalIndex`. The native parity and consumer checks remain separate.
- `CIX-G012` The November implementation introduced the shared Bonsai host, cloud fingerprint writes, lexical fallback for stale stamps and a bounded backfill under migration 1371. This records source changes only.
- `INF-G003` The November implementation moved prefix ownership to `bfi-prefix` and added reuse telemetry, paged storage and CPU-tested speculative decoding.
- `MAINT-G057` The first collection changes supplied contract types, `parsePageQuery`, bulk actions, 16 collection components and migration 1352.

### November runtime fixes

RESOLVED 2026-11-01: length-prefixed frames make a torn tail detectable; the journal now carries a base-generation id minted per compaction (`mintJournalGeneration`), replacing `(ino, birthtimeMs)` identity; the EPERM-on-rename retry is bounded and falls through to keep the last-good copy; `storeContract.ts` documents that `read`/`scan` return live committed Maps. (Package-side changes shipped in this commit; verified by local-first `tsc` + 559/559 tests.)

RESOLVED 2026-11-01 (commit 67f461953): the identity bind in `brainRunHost.run` is now bounded (a documented upper bound in ms), so a slow/unreachable identity endpoint cannot stall the run indefinitely; on timeout the run proceeds on the local/unbound path.

RESOLVED 2026-11-01 (commit 67f461953): the pending-turn wiring and `servedBy` are colocated with `usePendingTurns`; `UNUSED_STORE` is now a single shared export (`composer/unusedDraftStore.ts`) imported by all three consumers; the two `clone` definitions were folded into one shared module.

### MCP consolidation `[platform]` `[agents]`

Source: [platform duplication audit §1](./docs/specs/tasks/platform-duplication-audit.md#1-mcp).

**Closed 2026-11-27 — see [DONE.md](./DONE.md#-resolved-2026-12-02--gap-register-accuracy-review).** All 24 MCP consolidation findings (MCP-G001–G024) are accounted for; the per-gap table moved there.

The agent-runtime docs command queries the published documentation sitemap through the shared in-process MCP transport. Its interactive ACP client can forward explicitly selected VS Code MCP configurations to supporting peers. The built-in ACP bridge uses Gateway-managed tools and rejects session-supplied server definitions.

Browser preview tools and the WebContainer environment agent host now run tool calls through a tab-local MCP transport. Platform MCP serves the gateway catalog, including the `runtime.agents.*` declarations. Model function calling at the native inference boundary carries the MCP-derived schemas into the model and returns proposed calls to the host.

### Review scope

**Evidence and limits.** The review used the working tree at `075e976ea`, the 3,044 commits reachable in the September 26–December 24 window, and local inference, memory, Spawn and WebContainers sources. It matched gap IDs, paths and symbols to source, fixtures and history, then checked changed behavior and selected tests. Source inspection cannot establish live tenant state, a published package, production performance or console settings. Dated measurements and incident descriptions below are historical. The leading assessment supersedes earlier reports. No deployment or production data change was performed.

**Checks that affect planning.** The worker-safety suite reproduced the unexpected `./parse/node/testing` export (one of eight tests failed). The API tenant-scope guard flagged campaign tracking and model upload statements for review. The guard alone cannot establish a data leak. The frontend architecture guard flagged engine construction and `founderObjects.ts` growth. The design-scale guard requested a tighter colour baseline (144 vs 148). The API layering, migration-numbering, model-coverage and table-adoption checks passed with existing exceptions. The bfi-web vendor check verified the pinned build.

## Idea → Deploy assessment recorded 2026-12-02

This historical snapshot records the scores and assumptions at review time. See [current milestones](./ROADMAP.md#idea--deploy-milestones) for remaining work.

Can someone take an idea from capture to a live deployment from any modality, on the shared WebContainers runtime and the agent pipeline? At the time of that review: yes for front-end and static apps in the Web IDE and Canvas (build, preview and typecheck in the tab, then one-click static publish); partly for full-stack apps, which run in the browser for the session and reach production only through a generated GitHub Actions workflow; not yet for the cloud agent pipeline (container preview off, `HOST-G007`). CLI/MCP/REST and the VSIX can now publish, list releases and roll back, but canvas and build tools still run only in the frontend (`UP-G009`).

**Method.** Each cell is a 0–100 readiness score for one modality at one stage, judged from the roadmap docs and checked against the code (≥ 75 works end to end, 40–74 partial, < 40 blocked or missing). A modality's score is the mean of its seven stages; the overall score is the mean of the six modality scores, rounded. Baseline is the 2026-12-02 readiness review, before that day's landings. Current re-scores only cells with landed code. A cell reads `baseline→current` where it changed.

| Modality | Idea | Plan | Make | Preview | Verify | Deploy | Operate | Baseline | Current |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Web IDE (frontend `BuilderWorkspace`) | 50 | 70 | 85 | 85 | 75 | 60→65 | 30→50 | 65 | 69 |
| Canvas (build object → `BuilderWorkspace`) | 70 | 65 | 80 | 80 | 70 | 55→65 | 30→50 | 64 | 69 |
| Studio (workspace Brain) | 30→70 | 40→65 | 70→85 | 70→85 | 40→75 | 20→60 | 20→50 | 41 | 70 |
| VSIX (local HTTPS launcher) | 10 | 40 | 70 | 70 | 45 | 35→60 | 20 | 41 | 45 |
| Cloud pipeline (`AgentContainerDO`) | 40 | 65 | 50 | 15 | 50 | 40 | 35 | 42 | 42 |
| CLI / MCP / REST (external agents) | 10 | 40 | 25 | 20 | 20 | 15→60 | 15→55 | 21 | 33 |
| **Stage average** | 35→42 | 53→58 | 63→66 | 57→59 | 50→56 | 38→58 | 25→43 | **46%** | **55%** |

- **Web IDE Deploy 60→65.** The deploy-target registry ([`DEP-G001`](./DONE.md)) says before the click why Publish is unavailable, and GitLab repo creation works ([`DEP-G004`](./DONE.md)). It stays partial: one-click publish hosts the built app with its datastore, sign-in and canvas-handler server code, but hand-written server code (Express/Hono, Postgres) cannot run on the hosted site ([`HOST-G015`](./ROADMAP.md#consolidated-gap-register)).
- **Canvas Deploy 55→65.** Canvas inherits the IDE's deploy-target clarity, and Realize → Build now completes behind a human approval ([`DEP-G003`](./DONE.md)): `canvas_realize` leaves the website pending in the Approval desk, a person presses "Approve and build", and the gated `website.build` act builds the realization. It stays partial: a realization whose server code goes beyond canvas handlers still reaches production only through the generated workflow ([`HOST-G015`](./ROADMAP.md#consolidated-gap-register)).
- **Hosting hardening (no re-score).** A project can no longer be linked to another tenant's company (`HOST-G006`), and repo sync now records the last synced commit and refuses a push that would overwrite remote changes (code half of `HOST-G009`). Both are in [DONE.md](./DONE.md). Automatic two-way sync and the R2 project-file location mismatch stay open in the [Roadmap gaps](./ROADMAP.md#consolidated-gap-register).
- Not re-scored: VSIX Verify stays 45. The webview typecheck is green (`AE-G069`) and every `WC-G006` gate misfire is fixed with a regression test ([DONE.md](./DONE.md), 2026-12-09), but nothing has been re-measured on a deployed build yet.
- **Operate 30→50 (Web IDE, Canvas).** `DEP-G005` landed after the baseline review but Operate was never re-scored: static release history and restore, Worker rollback, and live deploy-run steps all sit in the Publish panel.
- **Studio re-scored.** A signed-in Studio project mounts `LazyBuilderWorkspace` (`StudioProject.tsx:69`) with `publishPanel: 'site'`, and the Studio home opens a creation session on the canvas lens, so Idea, Plan, Make, Preview, Verify and Operate inherit the workspace. Deploy is 60, not 65, because local-first `/studio/local` has no publish.
- **VSIX Deploy 35→60.** The `builderforce.publishSite` command uploads the workspace `dist/` (or `build/`, `out/`) to the same publish route the Web IDE uses (`clients/vscode/src/projects/publishSite.ts`).
- **CLI / MCP / REST Deploy 15→60, Operate 15→55.** The `site.*` tools (`site.deploy_targets`, `site.status`, `site.publish`, `site.releases`, `site.restore_release`, `site.deploy_runs`, `site.redeploy_worker`) replay the real publish and rollback routes, so tenant and role checks are the routes' own. The three writers refuse an agent identity and hand off to the Approval desk (`api/src/application/llm/siteDeployToolCatalog.ts`).
- **Ceiling.** The December 2 readiness estimate moves 46% → 55% (rows 69 / 69 / 70 / 45 / 42 / 33). Going further is not reachable from code alone: it needs `HOST-G007` (operator secret), `HOST-G015` (server code auto-converted to handlers at publish), `HOST-G034` (the preview service worker response CSP), `UX-G008` and persistent jobs (product decisions), and canvas tools outside the frontend (the rest of `UP-G009`). The weakest stages are still Operate (43%) and Idea (42%).
- **Convergence (no re-score).** Canvas, Studio and the Web IDE already share one runtime, but they keep separate Publish, Files and chat panels and three entry routes. Status 2026-12-02: `UP-G019` is closed as not a duplicate (`CanvasAppWorkspace` already renders the shared `WorkspaceSidePanels`; `CanvasPublishPanel` is the marketplace listing and `CanvasFilesPanel` the board library, so merging them would mix two concepts). `UP-G022` is decided and shipped: the video engine is in the Media lens at `/media/<sessionId>`, with the timeline editor lazy-loaded (the `VideoBody` card path still imports `CanvasVideoEditor` eagerly), and `/studio/local` honours `?lens=media`. `UP-G020` is done except that chat and Publish deep links still render the IDE page (plain `/studio/project/<id>` links open the board's Studio lens), and `UP-G021` is done (the webview already mounts the web `CreationCanvas`; `builderforce.openAppWorkspace` opens the app surface). `UP-G004` (one agent chat) is still open. On its own, convergence moves the overall score only about 55% → 58%. Its value is that each later fix (for example `VER-G001`, `UX-G004`/`UX-G005`/`UX-G008`) lands in every web row at once. Design: `.universalcode/designs/mockup-4aab854e-4553-404b-bbb8-dc3e71018906.html`.

## Gap register closures

On 2026-12-24 the code review closed 16 entries and merged two into existing gaps. These are source and design decisions. Deployment checks remain in the [gap register](ROADMAP.md#consolidated-gap-register).

- `DEFER-G031` `gatewayAccess.ts` now resolves live membership or issuer privileges. Creator-less keys have no exemption. The cached flag path is gone.
- `COM-G009` `ShortlistClient.tsx` mounts `ProposalEvalLensPanel` for the selected job under evaluations.
- `REL-G011` `packages/code/package.json` places the graph below agent-tools. No source import of agent-tools remains to declare. *Earlier report* — **`packages/repo-map` (now `packages/code` `/graph`) did not declare `agent-tools`.**
- `AE-G092` All nine frontend guards in the original finding now import `scripts/lib/collectSourceFiles.mjs`. The scan found 22 frontend checks using the helper.
- `MEM-G124` `clients/vscode/src/bfApi/projectMemory.ts` sends `Idempotency-Key` using the journaled change ID and body digest. See `projectMemory.idempotency.test.ts`. *Earlier report* — **The IDE `rememberProjectFact` POST carries no idempotency key;** a retried write relies on server-side key dedup.
- `MEM-G125` Offline VS Code recall now applies the memory package’s `relevancePredicate` to keys and content before BM25 ranking and limiting. `projectFactSnapshot.test.ts` covers weak matches, masking pending edits, and multilingual recall.
  - On December 24 the median paired benchmark went from 0.973 to 0.272 ms per query at p50 and 1.399 to 0.842 ms at p95. Two queries with no relevant facts returned zero results instead of five each. The two positive queries retained all six expected results. Relevance filtering changes the scoring corpus, so ordering among eligible facts can change.
  - Compared `075e976ea` with the working tree on Node 26.13.0 using the pinned memory package 2026.10.111. Three runs alternated implementations, with 200 warmups and 1,000 measured calls per implementation per run. The synthetic cache had 256 notes, no pending edits and a limit of five. Note 0 contained “deploy window production monday”, odd notes “deploy staging release” and even notes “invoice billing account”, each numbered. Queries cycled through “deploy production window”, “deploy missing token”, “invoice missing refund” and “invoice billing account”. This measures in-memory recall only. Four separate persistence tests failed on Windows directory `fsync` with both revisions.
- `AVR-G010` `useCanvasBrainSurface.ts` reads the run’s pending turn and serving model. `BrainSurface.tsx` passes both through and `BrainModelStatus.tsx` displays the model.
- `AVR-G011` `localFirstRetire.ts` retires inactive legacy journals after a safe interval. The snapshot retirement and v4 migration retain files still needed by older windows.
- `UP-G002` `ide-templates/src/projectTypes.ts` supplies shared project choices. The entry describes delivered behavior and has no remaining requirement.
- `UP-G021` `WorkspaceApp.tsx` mounts CreationCanvas. The separate editor chat surface is intentional.
  - Done 2026-12-02: the webview already mounts the web `CreationCanvas` (`clients/vscode/webview/src/WorkspaceApp.tsx`) with every surface, so no new adapter was needed. `builderforce.openAppWorkspace` (BuilderForce: Open App Workspace) opens the `app` surface (files, run, Publish).
  - The runtime needs no COOP/COEP (`builderforce-webcontainers/packages/browser/src/host.ts:58`: no cross-origin isolation headers, no SharedArrayBuffer), so the earlier risk does not apply.
  - Decision: `VsCodeChatSurface` stays on purpose, because its runs live in the extension host. This is not a gap.
- `CIX-G008` Shared TypeScript fusion and the native parity case `rrf_matches_shared_fixture` cover the intended consolidation.
  - Found 2026-11-29: no TS copy remains outside memory `fusion.ts` (`cloudRepoMap`, `searchService` and `agent-tools` already import it); shared fixture `rrf-fusion.json` added, and Rust `search.rs` mirrors it in `rrf_matches_shared_fixture`. The fixture lives in the memory repo and the Rust test hard-codes the same case, because the two repos cannot read each other's files in CI.
- `CIX-G016` The comparison in the original audit settled the native-index decision. No migration is scheduled. [Audit §2.5](docs/specs/tasks/platform-duplication-audit.md#25-target-design-one-code-index-every-host)
- `INF-G025` In builderforce-inference, `6cca6ed` unified adapter attachment and `4868258` shared the test fixture.
- `INF-G014` `embedded-runner/run/attempt.ts` routes local models through bfi serve and the runtime manifest no longer depends on node-llama-cpp.
- `OWN-G006` `hostBfi/runtime.ts` uses `defaultModelStoreDir`. `runtime.store.test.ts` covers the machine default, override and migration.
- `OWN-G015` `tenantSidecar.ts` now writes `manifest.json` under the artifact ID, matching `bfi-runtime/src/store/tenant.rs`.

### Merged entries

- `WC-G001` Merged into AE-G007.
- `MAINT-G030` Merged into MAINT-G028.

### Avatar delivery

- `COM-G011` Profile, people and team roster images use `avatarSources.ts` to request the smallest supported size for each display density. The client and API now share `AVATAR_WIDTHS`. Other providers and signed URLs keep their original source.
  - On December 24 the 64 px profile switched from the original 112,645-byte `frontend/public/og-image.png` fixture to requests for 64 px (554 bytes) or 128 px (1,314 bytes). Sizes are from a local Sharp simulation of the API’s square WebP transform at quality 82. An unavailable transform still serves the original. Production verification remains in the register.

## ✅ Implemented 2026-12-24 — Ideas and surveys (UX-G004–UX-G007)

- `UX-G004` The operator approved the revised copy and capture behavior. Ideas saves requests verbatim. Brain resolves references from the board and asks for titles when it needs clarification.
- `UX-G005` A/B and concierge prompts join the proof registry. Record a decision rule before testing. Reveal uses the evaluated experiment verdict and records it in the proof grade metadata. Conflicting decisions yield pivot.
- `UX-G006` Surveys support scheduled campaigns, Twilio SMS, CSAT and NPS. Apply `api/migrations/1428_campaign_send_links.sql` before deploying the API. Each send stores the destinations and click counts for its own links. Legacy links containing only `?u=` fall back to the tracking origin.
- `UX-G007` The operator approved anonymous surveys closing 14 days after card creation. Editors can ask and publish. Campaign sending requires manager access and the form explains suppression before sending.

## ✅ RESOLVED 2026-12-24 — The frontend build no longer ships a stale linked-package dist (REL-G030)

- `REL-G030` **Live `/create` crashed with `TypeError: (0, n.recognitionCtor) is not a function`.** 36610ba1e made `frontend/src/lib/useSpeechCaptions.ts` import `recognitionCtor` from brain-ui, and exported it there without bumping brain-ui's version (`2026.10.38`).
  - Cause: `resolve.symlinks = false` keeps linked packages under `frontend/node_modules`, and Next marks every `node_modules` path as webpack-managed, which caches a package by name and version only.
  - So `build-frontend` bundled the old brain-ui module from the restored `frontend/.next/cache`, even though the dist had been rebuilt. In the deployed chunk, `recognitionCtor` was still an unexported internal function.
  - Fix: `linkedPackageUnmanagedPaths` (`frontend/scripts/linkedSourceAliases.cjs`) builds one RegExp from `linkedWorkspaceClosure` (33 linked packages). `frontend/next.config.js` adds it to `snapshot.unmanagedPaths`, so linked packages are hashed like source.
  - Editing `next.config.js` changes the webpack cache's build dependencies, so the next build discards the stale cache.
  - Tests: unit tests and a `regression:` test in `frontend/src/lib/linkedSourceAliases.test.ts`.
- **Checks.** Fresh Sonnet review: no HIGH or MED findings. Duplicate check `--base 078fbeb24`: 154 → 152, touched files 2 → 0.
- **Live 2026-12-25.** Deployed by Release run 51725047462 (90519328f). Checked in the live bundles: the brain-ui chunk `e8ea0d52-186966b8c6ec00cd.js` exports the function (as `wo3`) and the `/create` chunk `33776.b82a5f223175e0c0.js` calls that export. The crashing chunk `e8ea0d52-1f20eaab5d99ce60.js` had no such export. Not exercised in a browser.
- **What had blocked the deploy** (the frontend deploys only from a run whose API and frontend checks all pass):
  - Canvas chat (0a3b3c76a): an empty chat had lost its `role="log"` history region. `BrainSurface.tsx` now keeps the one region mounted and shows the starters inside it, with a `regression:` test.
  - Kernel telemetry test (0a3b3c76a): it now expects one `kernel` span per tick.
  - `dataSources.roleRefusal.test.ts` (0a3b3c76a, 24b3c0fc1): its `@/lib/auth` mock keeps the real exports, and its `beforeEach` no longer returns the mock, which vitest ran as a cleanup callback.
  - Gateway code size (3a2fce8ad) was fixed by another session, as was agent-runtime packaging (90519328f), which did not block the frontend.

## ✅ RESOLVED 2026-12-24 — One adapter-attach path for the qwen3 streaming loaders (INF-G025)

- `INF-G025` **Two `new_adapted` loaders duplicated each other.** `builderforce-inference/crates/bfi-models/src/qwen3_stream.rs` and `qwen3_resident/loader.rs` each opened the qwen3 config and then the LoRA merge with the same two calls.
  - Both now call one `pub(crate) fn streamed_base(header, engine, adapter)` in `crates/bfi-models/src/qwen3.rs`, next to `streamed_dense_config`. It checks the config first and the adapter second, as before, and keeps each engine's error text. `lora` still does not depend on `qwen3`.
  - The test fixtures build the toy adapter in one place (`test_fixtures.rs` `toy_q_adapter_with_b`). The `lora/stream` tests call it, and their assertions are unchanged.
  - Tests: `streamed_base` unit tests, a regression test that the stream loader refuses exactly the adapters `check_base` refuses, and a WebGPU regression test that the resident and stream loaders agree.
  - Commits: fa62622 (helper, taken in by a merge), 6cca6ed, 4868258. Fresh Sonnet review: no HIGH or MED finding; its two LOW notes are fixed in 4868258.
- **Also fixed:** builderforce-inference main did not compile, because `lora/error.rs` mixed `{}` with `{0}` in two tuple variants, which thiserror 2 rejects (73b9832, with a regression test on the exact messages).
- **Measured.** `check-duplicate-implementations --repo builderforce-inference --base 4a2179c`: 0 → 0 duplicate groups, languages JS/TS + rust.

## ✅ RESOLVED 2026-12-24 — The duplicate check measures every language, builderforce-inference included (INF-G022)

- `INF-G022` **The duplicate-implementation check could not measure builderforce-inference.** It read only JS/TS and always looked up `--base` in Builderforce.ai.
  - `scripts/check-duplicate-implementations.mjs --repo <name>` measures another repo, and `--base` resolves in that repo.
  - The detector (`@builderforce/code/duplicates`) parses Rust, Go, Python, Swift, Kotlin, Java, C/C++ and C# through one tree-sitter syntax port. Each language is a data row; the summary line names the languages measured.
  - Platform alternatives (the same function per OS or CPU) are reported but never fail the gate. A directory names a platform only when it is a Kotlin Multiplatform source set holding Kotlin/Java, or when every `_`/`-`/`.` part is a platform word (compounds such as `x86_64` included) or a declared qualifier (`os`, `impl`, target-triple words) with at least one platform word. When unsure, a duplicate fails.
  - Commits: 597e22c7f (v13), 98af1184b, 42d891c7a, 30fb32e79, c477200e2, 57685e299, c28136964 (DETECTOR_VERSION 19). Each round had a fresh Opus review; the last review (c28136964) found no HIGH or MED issue.
- **Measured.** `--repo builderforce-inference --all`: 0 → 0 duplicate groups, languages JS/TS + rust, 1 → 1 platform alternative (`codes_tile`, per arch). Builderforce.ai `--base 57685e299`: 0 groups touch the detector's files.
- INF-G025 (the `new_adapted` pair) is closed in the entry above.

## ✅ RESOLVED 2026-12-24 — The cloud sandbox runs files, jobs and git again (REL-G029)

- `REL-G029` **The container workspace agent failed to load, so Release had been red since 597e22c7f.** `packages/code/src/walk/skipDirs.ts` started importing `ECOSYSTEMS` from `./ecosystems.js`, but `api/scripts/gen-container-shared.mjs` did not bundle `ecosystems.ts` into `api/container/workspaceGlob.mjs`. The generated module referenced an undefined `ECOSYSTEMS`, so every sandbox fs, job and git call returned `ok: false`, and Verify API vitest shards 2–4 failed (containerSandboxFsGuard, containerSandboxJobs, containerSandboxGit, containerWorkspaceAgent, sandboxJobsToolLayer).
  - Fix: the bundle now includes `walk/ecosystems.ts`, ahead of `skipDirs.ts`.
  - The generator now refuses to write any bundle whose files import a sibling module the bundle leaves out (`missingSiblingImports`).
  - Regression tests in `api/scripts/generatedContainerOutputs.test.mjs` cover every bundle and the detector itself.

## ✅ RESOLVED 2026-12-24 — Synapse and bfi are publicly released, the bfi duplicates are consolidated, and the macOS teaching helper works

- **Synapse, the desktop app, is public** (builderforce-inference release `v2026.12.23`, tag `synapse-v2026.12.23` at d238ad6): Windows setup, macOS Apple Silicon and Intel `.dmg`, Linux `.deb`, each with bfi bundled at `<appRoot>/bfi/` and verified by `app/scripts/check-bundle.mjs`. `/api/spawn/downloads` returns all four URLs and `/download` links them. The bfi CLI is public as `bfi-v2026.12.23` (not marked latest, SHA256SUMS, four targets); CLI tags use `bfi-v*` so the site's `v*` resolver only ever picks Synapse.
- **Launch post and release note live** in all five languages (`/blog/local-models-in-the-desktop-app`, migration 1423); speed figures are measured before → after numbers only.
- **bfi duplicate implementations 26 → 0 real groups** (9290cb7, 250bcd6): one generic dequant/vec_dot, format-generic CubeCL kernels, one fused GPU-or-CPU path, one LE codec, a `bf-home` crate owning the data folder and private writes, shared qwen config parsing. Zero-cost (generics/macros), bit-identical, and proven in CI including the Vulkan/WebGPU type-checks that were never compiled before. The remaining `codes_tile` NEON/x86 pair is reported as a platform alternative.
- **INF-G024 — the macOS `bf-teach-helper` compiles and ships** (b59ab44, c481b3d, c27ccc1, 4e5dd4a, 5f2821e, f017cd2): ported to accessibility 0.2, split under 400 lines, one shared element search and shortcut parser with Windows. Shortcuts post layout-correct keycodes with modifier flags (proven in CI on French AZERTY and Dvorak, and on a live US → French switch without restart); select-all is read back before Cmd+A; F-keys, Delete and typed key-ups fixed; Accessibility permission errors are reported; notarization gated on Accepted. The release ships the helper for Windows and both macOS targets. Not yet run: notarization (no Apple credentials) and record/replay on a real desktop.
- **Checks.** Dry runs green on every leg (51501716059, 51521210306); duplicate check `--repo builderforce-inference --base 63a56f7`: 22 → 0 for this work (the one remaining group is INF-G025, another session's uncommitted LoRA files).

## ✅ RESOLVED 2026-12-24 — Zero operator cost from non-paying traffic, Canvas app startup in the terminal, and agents that walk

Found in a guest Canvas run ("build a website about christmas") and the follow-up cost audit.

- **Non-paying traffic reached paid models.**
  - Leaks found and closed:
    - Guest chat and Free cloud runs fell through to the operator-funded Gemini fallback, the muse-glimmer backstop and the paid coders when the free pool was saturated.
    - `tenantProxyForPlan`, `gatewayJudge`, `gatewayIntentRefiner`, the agent benchmark sweep and `ideProxy` had the same leak.
    - A caller model hint, or an agent's `base_model`, was seeded even when overflow was closed.
    - A strict pin of an in-pool paid coder was honoured at zero credits.
    - Model picking (soft seed, tier ladder, coding fallback surface) ignored `autoOnly`.
  - One owner now decides this: `creditPolicy` / `creditRoutingFlags` (guest, unfunded, tenant), with `loadCreditPolicy` as the single loader. It fails closed by default. The gateway's fail-open during a wallet outage is a named option.
  - `pinsPaidModel` moved to `application/credits/paidPin.ts`.
  - `ideProxy` is closed by default. Its one opt-in is the superadmin legal-document drafting.
  - Cloud runs re-read the credit route every tick from the entitlement they were admitted with, so a run that drains to zero closes overflow and regains premium after a top-up. They also record the submitter's real limits exemption at admission.
- **The daily token cap counted $0 free-pool tokens.** One ~55k-prompt Canvas turn exhausted Free's 10,000 for the day. `billableRow` / `isOperatorFreeRow` now count only operator-paid rows: unknown cost, BYO, overflow and premium still count. The limits themselves are unchanged.
- **Free-model output ceilings raised (cost $0):** guest tool turns 3,200 → 8,192, Free `maxTokensPerRequest` 4,096 → 8,192.
- **The terminal was empty while an app started.**
  - A manifest run's boot stages now stream to the terminal from one stage-event source that also drives the preview card's step list (`runProgress.ts`, `serviceStages.ts`, `runStageNarration.ts`). The stages are: relay host, files mounted, install and dev-server commands with live output, the ready URL, and the failing step.
  - Child environments stream too, and a failed service's output is not printed twice.
  - Watchers stop when the session is disposed, and a superseded run's late events are dropped.
- **"Loading chunk … failed" read as "the runtime could not start".** A stale-deploy chunk error on run start now goes to the one chunk recovery and declines as `staleClient`. It never tries the next target.
- **World agents vanished and reappeared.**
  - Walkers persist across stage remakes per World shell, and only one stage moves them.
  - A returning top-level agent walks on from where it left. Sub-agents and crews keep their entrances.
  - The chat agent stays idle where it last worked after a run. Opening the World later shows it there.
  - In-flight build-file calls carry their target object (one key list, `toolTargetObject.ts`), so the agent holds the app's kiosk while writing on a multi-app board.
- **Checks.**
  - Tests unchanged: no file in this change flagged.
  - Layering OK (0 new); source-package graph OK.
  - Duplicate groups touching this change: 0. The overall count is inflated by a peer's stray `packages/agent-run/zzbefore/` copy.
  - VSIX 2026.11.326.

## ✅ RESOLVED 2026-12-23 — Canvas file writes cut off at the output ceiling, and the preview relay's silent failure

Found in a guest Canvas run ("build a website about christmas", client 2042b2a7c). The `prompt_cache_key` 400s did not recur after that fix deployed.

- **Cut-off file writes.** The guest tool-turn ceiling (3,200 tokens, `guestLimits.ts`) cut a free model's whole-file write mid-call. The vendor still reported `finish_reason: "tool_calls"`, so the existing cut-off handling never fired. The model got "not valid JSON" and re-sent the same oversized call.
  - The gateway now stamps the ceiling it actually sent upstream on both the stream frame and the JSON envelope (`_builderforce.maxTokens`). It is stamped in one place, `ProxyDispatcher.dispatch`, through `vendorOutputCeiling`. Vendors that send no ceiling (Codex, Grok OAuth: `VendorModule.omitsMaxOutputTokens`) are never stamped.
  - One classifier, `packages/agent-loop/src/finishReason.ts` (`completionInterruption`), decides "cut off":
    - the vendor's own length reason wins;
    - a natural stop is never a cut;
    - otherwise the turn counts as cut when completion tokens land on the ceiling (+1 slack).
  - brain-embedded, agent-env's relay transport, agent-runtime's stream and the diagnostics all use that classifier. The duplicate "length"-only checks and the second `TurnInterruption` type are gone.
  - The model is told its output was cut off and to split the file. The ceiling is unchanged; raising the guest or Free ceiling is a pricing decision.
  - Dead code deleted: the Responses API `max_output_tokens` branch, which no caller ever reached.
- **Preview relay "did not start".** The relay URL forms were already correct (`preview.builderforce.ai/__bfwc/relay.html`; per-app `<key>-preview.builderforce.ai`; never `<key>.preview.`).
  - The 15-second failure now probes the relay page once and names the failing step: host unreachable, or host answered but the handshake timed out.
  - `assertSupportedRelayUrl` refuses an unsupported override on both boot paths.
- **Checks.** Tests unchanged PASS; layering OK; code size OK (gateway 38,812, baseline 38,815); duplicate implementations 189 → 189, touched files 0 → 0. VSIX 2026.11.323.

## ✅ RESOLVED 2026-12-23 — AI-15 Phase 3: fused CPU decode, more integer kernels, speculative decoding and streaming in bfi

These changes are in builderforce-inference, commits 63a56f7..9dff847, all on main. Each round passed a fresh review. Every number below was measured on a Ryzen 7 7735HS at 8 threads while other sessions loaded the machine, so comparisons are interleaved rounds and the headline is the median.

- **Decode (tg128), before → after:** Q4_K_M 12.6 → 18.5 tok/s (1.47×), Q8_0 7.2 → 12.2 (1.71×), Bonsai-1.7B Q1_0 6.3 → 11.1 (1.76×). In the same rounds bfi's median was at or above llama.cpp b13628 and ik_llama.cpp on all three models. That is not yet parity on a quiet machine, which stays open in [AI-15](docs/roadmap/07-LOCAL-AI-RUNTIME.md).
- **How decode got faster:**
  - A persistent spinning thread team runs every decode-sized parallel region, and rayon runs prefill. One rule picks the pool from each region's own token count.
  - Matmul is fused with swiglu or the residual add.
  - One shared GEMV replaces a second copy.
  - Rope uses an angle table.
  - The KV cache can be f32, f16 or q8_0, chosen per load.
  - Attention runs as plan units that dot F32 keys in place and prefetch long K/V runs on x86_64.
  - The engine defaults to the physical-core count.
  - Prefill of n tokens is bit-identical to n single-token decodes.
- **Prefill (pp512):** Q4_K_M 53.7 → 86.9 tok/s (1.62×), Q8_0 1.26×. That is about 86 % of llama.cpp and 96 % of ik_llama.cpp on Q4_K_M.
- **Kernels:**
  - An 8-row group GEMM covers every tiled type, with new Q5_K, PQ2_0 and PTQ1_0 tiles and an exact K-quant epilogue.
  - Group thresholds were measured on x86 and ARM; the NEON tile width is 4.
  - An mlock guard unlocks the weights on drop.
- **Speculative decoding:**
  - A draft model (`--draft-model`, `--draft-len`) gives 1.41× plain decode on Qwen3-4B Q4_K_M with a 0.6B draft: the median of three rounds, with 58.6 % of drafted tokens accepted.
  - Output is identical to plain greedy.
  - The `bfi bench-agent` workload benchmark is included.
  - Prefix reuse gives bit-identical logits against a cold run.
- **Streaming:** see INF-G021 below.
- **One-token attention:** in the microbench it is at or below the old code in every cell (f16 KV about 2.5× faster). In the full model, an A/B/C build experiment over 45 rounds showed that the earlier 3 % forward gap was build-to-build spread, not the attention change (forward median 0.996, 24/45).
- **Housekeeping:**
  - `bfi-server` `lib.rs` and `bf-teach` `engine.rs` were split under 400 lines.
  - `cargo clippy -D warnings` is clean on the workspace and on the vulkan, webgpu, aarch64 and wasm builds.
  - `llama.log` is untracked.
  - macOS CI runs; earlier failures were GitHub runner capacity.
- **Not finished.** The open items are in [AI-15](docs/roadmap/07-LOCAL-AI-RUNTIME.md):
  - the quiet-machine re-run, blocked on stopping PID 29572;
  - ik_llama.cpp-level Q8_0 prefill;
  - the repack decision;
  - Q1_0 one-token throughput;
  - the q8_0 and f16 KV follow-ups;
  - the 1.7 % one-token attention lean;
  - NEON `vmull` timing;
  - any workload-level advantage, which the data does not show today.

## ✅ RESOLVED 2026-12-23: INF-G023, two resident-GPU tests failed under `--features webgpu`

builderforce-inference `d6eb236`. A fresh review found nothing to fix.

- **What was wrong.** `qwen3_resident` `resident_matches_cpu_qwen3_prompt_then_decode_f32_kv` and `small_binding_shrinks_prefill_chunk_not_results` failed with prompt-logit relative error 6.89e-3, over the 2e-3 tolerance. The GPU had no numerics bug. Since b3ad2ae, the CPU reference multiplies Q1_0 weights against a Q8_0 copy of the activations, while the resident GPU uses f32 activations.
- **Fix.**
  - A new `bonsai_toy_f32` fixture holds the same toy with every Q1_0 matrix stored as dequantized F32. The CPU reference uses it; the GPU still loads the real Q1_0 toy.
  - One builder (`bonsai_toy_parts`) serves both fixtures. Tolerances are unchanged, and no new constant was added.
- **Result.**
  - GPU against the f32 reference: 1.0e-6 on the prompt with an f32 KV cache, and 1.2e-4 with an f16 KV cache.
  - `regression_f32_toy_carries_the_q1_toys_weights_as_f32` checks that the twin has the same names, the same shapes and bit-identical dequantized weights.
  - `cargo test -p bfi-models --features webgpu` passes 62 tests and fails none, and clippy is clean.

## ✅ RESOLVED 2026-12-23 — INF-G021: bfi-server `stream: true` now streams for real

builderforce-inference `c20f4e2` through `8ed857a`. A fresh Opus review of the final round came back clean.

- **What was wrong.** The HTTP handler built the SSE/NDJSON response only after `Engine::generate` returned, so time-to-first-token over HTTP equalled the whole generation.
- **What changed.**
  - `Engine::generate_stream`, `generate_text_events` and `TokenEvent`/`TextEvent` emit frames per token.
  - The prompt length is reported before any text.
  - The response is held back until the first frame or an error, so a failure before the first token still returns a real HTTP status rather than 200.
  - Every frame passes through a bounded channel (32 frames), and each send has a 30 s deadline. A client that stops reading releases the engine.
  - A client that has gone is detected right after the engine lock is taken, before any load or prefill. Generation and embeddings also stop when the request drops.
  - `/api/ps` reads a published model snapshot and never waits on the engine.
- **Usage and wire shapes.**
  - Real token counts are reported on OpenAI, Anthropic and Ollama, both streamed and whole.
  - One writer per frame in `streaming/wire.rs`. Tools-on streams without a tool call have the same shape as plain streams.
- **Structure.**
  - `handlers.rs` (1,132 lines) and the server `lib.rs` (696) are split into modules under 400 lines.
  - The `ServeEngine` port carries a test-only scripted engine.
  - Hand-counted duplicate groups in the touched scope went from 11 to 0, confirmed by the reviewer. The duplicate script cannot read Rust; see INF-G022.
- **Tests.**
  - bfi-server 83, bfi-runtime 115 and bfi 32 tests pass, 0 fail; clippy is clean.
  - Every behaviour change has a `regression_` test. No sleeps or timing assertions remain, and the pre-session tests were restored byte for byte.
  - Live first text arrived in 54–204 ms.
- **Spec-decode found along the way.** The 4B Q4_K_M target with a 0.6B draft runs 1.41× faster than plain decode (median of 3 interleaved rounds at 89–91% machine load), with identical greedy output.
  - Provenance is recorded: commit 15b000a, plus the binary's SHA-256 and the raw diff hash.
  - It still needs a quiet-machine confirmation, which is tracked in AI-15.

## ✅ RESOLVED 2026-12-22 — AI-15 Phase 2 — Integer prefill kernels in bfi, and the three-engine comparison

builderforce-inference `b3ad2ae`, with review fixes in `a65540a` and `e4b09ba`.

- **What changed.**
  - Activations are quantized once per matmul: Q8_K for K-quants, Q8_0 for Q8_0 and Q1_0.
  - Integer tile kernels (AVX2, plus NEON `vmull` and `sdot`) unpack each weight block once and reuse it for up to 8 tokens.
  - Q8_0 and Q1_0 prefill repack 8-row groups at run time, from 3 and 5 tokens respectively.
  - Attention runs in parallel.
  - Hot paths use per-thread scratch buffers instead of allocating.
- **Speed.**
  - Per kernel at 4096², prefill is 3.8–5.7× faster. Of the decode gains, only Q4_K's 3.1× clears the noise floor.
  - End-to-end pp512: Qwen3-0.6B Q4_K_M 17.8 → 70.9 tok/s (4.0×), Q8_0 19.8 → 57.8 (2.9×), Bonsai-1.7B Q1_0 8.5 → 36.2 (4.3×).
- **Against the other engines.** In the same rounds, bfi ties llama.cpp b13628 on Bonsai prefill and reaches 0.39–0.66× of it on the Qwen3 models. It is still behind ik_llama.cpp (4b410dc, built here with MSVC) on every model and metric.
- **Correctness.**
  - Prefill of n tokens equals n single-token decodes bit for bit, at any thread count and tile width.
  - Against llama.cpp greedy output, 8 of 20 prompts are identical (the mean common prefix is 23.75 of 48 tokens); the scalar path gives 9/20. The reference ids are committed as fixtures, and the golden test enforces ≥ 8/20 as a regression floor.
  - CPU and GPU now differ by the 8-bit activation error, and a test bounds that difference.
- **Tests and CI.**
  - 277 tests pass and clippy is clean on x86, aarch64 and wasm32.
  - The NEON kernels ran for the first time on an `ubuntu-24.04-arm` runner with dotprod (run 51215639362): 65 + 2 + 50 tests passed.
  - That ARM job now runs on every push.
- **Licensing.** `THIRD_PARTY_NOTICES` carries the ggml/llama.cpp and ik_llama.cpp MIT texts and ships with releases.
- **Not finished.** The bfi-node darwin-arm64 job fails because no runner picks it up ("not acquired by Runner"), so our code never runs there. Decode parity and the quiet-machine re-run remain open in [AI-15](docs/roadmap/07-LOCAL-AI-RUNTIME.md).

## ✅ RESOLVED 2026-12-22 — Canvas chat 400s and the World built to its mockup

- **Canvas chat runs no longer fail with googleai 400 "Unknown name prompt_cache_key".**
  - `prompt_cache_key` is now opt-in per vendor (`VendorModule.acceptsPromptCacheKey`). openai, kimi-code, openrouter, openai-codex and xai-oauth opt in; every other vendor drops it.
  - Each body builder reads its own module's declaration, covering chat-completions, Responses and Ollama native. Azure, Cloudflare and FreeToken keep dropping the key by an explicit decision, noted at each module.
  - The Brain's direct runtime wire follows the local runtime registry's new `acceptsPromptCacheKey`, which only Kimi Code sets. The gateway wire is unchanged, so the parity snapshots stay byte-identical.
  - A wire parity test checks every registered module with an HTTP body.
- **A malformed tool call in the history no longer 400s the next model.**
  - A replayed tool call whose arguments aren't a JSON object goes out as `{}` for every vendor. The rule is `toolCallArguments.ts`, used by the chat, Responses, Anthropic, Anthropic Messages bridge and Ollama paths; Ollama gets object arguments.
  - The paired "not executed" tool result is kept.
  - Already-checked calls and their repaired copies are cached in a WeakSet/WeakMap, so a cascade parses each call at most once.
  - A repair is reported once, at warning level, with call id and tool name only.
- **The World is the mockup (`.builderforce/design/agent-world.src.html`).**
  - **Agents walk to where they work.** A tool call that names a place or file sends the agent there and draws an overlay above it. A call that names neither clears its place.
  - **Views and the nav rail.** The header Views ▾ menu and More ▸ Views are one list, with Data shown disabled and its reason when there is no schema or source reader. The right rail has compass, −, zoom slider, +, reset, Flat/3D and ?. The compass resets to north when the stage leaves.
  - **Diagrams and Data.** Diagrams are drawn as blueprints on a district's ground. The Data view places the repo's schema.
  - **Keys.** Esc folds an open in-world ask first, as the mockup's key order does.
  - **Toolbar questions.** The toolbar has 13 questions, with ghosts for missing capabilities and search. Capability checks recognise route and index files, health endpoints and Next.js error boundaries, and no longer count a bare `throttle` as rate limiting.
- **Your own Worlds, like the Office.** The room designer brings presets, furniture, uploaded models, and walls and floor. A piece can stand anywhere in the World. Download, Upload and Sell the design as `.room.json`. The format is v1, and v2 only while a piece stands outside the HQ.
  - Safeguards:
    - Room files are capped at 1 MB in VS Code and on the web.
    - One shared check decides what is a room design.
    - Mesh types are read from the final extension only.
    - Same-origin picture and model URLs must resolve under the uploads path.
  - Placement:
    - Floor and wall edits go through the same settling writer as a drop.
    - A drop that would put a piece through a wall is refused.
  - A Sell retry never replays another tenant's, an archived or a malformed board.
- **Proven live (AI-G029, 2026-12-22, production at `2042b2a7c`, QA account, `/llm/v1/chat/completions` with `strict`):** `googleai/gemini-2.5-flash-lite` with `prompt_cache_key` in the body answered 200 ("OK"), and `nvidia/nemotron-3-ultra-550b-a55b:free` with a history whose tool call carried `arguments: "{\"path\": \"a\n"` answered 200 on the first try. Both returned 400 before.
- Duplicate check against `f2004d9a0`: 126 → 57 in the measured packages, with 69 → 0 touching changed files, and 0 → 0 clones and unused exports. VSIX 2026.11.322.

## ✅ RESOLVED 2026-12-22 — Canvas launch, terminal, diagnostics and World fixes

- **Angular apps launch again.** The code scanner's `behavior.credential-file` rule matched the JavaScript spread `...npmrc` in `@angular/cli`, so the package scored 65 and was quarantined. A lookbehind keeps a spread or property access from counting as a file path. Split-path reads such as `join(home, '.ssh', 'id_rsa')` are now caught. Over the 174-package `@angular/cli@19.2.27` tree, the files reaching quarantine went from 1 to 0.
- **One terminal you can copy from.** The Output tab is folded into Terminal, so run, checks, publish and shell share one scrollback. Ctrl/Cmd+C copies a selection; on macOS Ctrl+C is always the interrupt. Ctrl+Shift+C copies, paste works, and a Copy button copies the open tab. Copy is disabled when the tab is empty and is icon-only on narrow screens.
- **One diagnostics.** "Copy diagnostics" is back in the Brain chat's ⋯ menu on every canvas placement. It copies the single report: chat, Brain triage and canvas surface, now including preview console errors. The separate Canvas diagnostics popover, the duplicate composer and Conversation-panel buttons are removed. Triage reports a stale-build `ChunkLoadError` as "CLIENT BUILD OUT OF DATE", and only when it is the run's terminal failure. One chunk-load predicate lives in `@builderforce/diagnostics-report`.
- **Stale deploys recover.** A chunk-load failure on the Canvas, in the docked chat or in the guest chat triggers one guarded reload, or a "new version" notice if the board has unsaved work.
- **The "preview stopped" card speaks plainly.** It no longer shows the raw `runtimeUnavailable` code. Install, runtime and build failures get their own headline and the real first failure line. A superseded run is not recorded as a failure.
- **The World is lighter and closer to the mockup.** The dark stage palette is lifted one step and the dark sky light goes from 1.2 to 1.45, in both `tokens.css` and `.builderforce/design/agent-world.src.html`. Landmarks, kiosks, the tank and the Insights screen use the mockup's own greys and paper colours through new `--stage-place-*` and `--stage-paper*` tokens.
- **Design files consolidated.** `.design/` moved to `.builderforce/design/founder-site/`, and the design-only run-delta exemption covers `.builderforce/design/`.
- Duplicate check against `89c5d4e47`: 182 → 182 in the measured packages, with 0 → 0 touching changed files and 0 → 0 clones. VSIX 2026.11.321.

## Shared agent pipeline and Web workspace

Completed implementation through 2026-12-22. [Current measurements and outstanding acceptance](docs/specs/pipeline-bench.md) remain in the live specification. [PRD 50](docs/specs/make.md#remaining-acceptance-work) tracks the remaining client capture.

- D1 through D3 moved the browser worker, tool ranking, opening answers and finish checks onto the shared runtime. Four tool naming findings and three planning path differences fell to zero.
- D4 through D6 centralized sampling and workflow reading and made replay exploration reproducible. D7 standardized Stop settlement. D8 mapped 18 engineering standards to executable checks or explicit review.
- P1 through P3 overlapped independent setup work, reused eligible catalog inputs and overlapped preflight. The execution guard covers the worker and client adapters. The eleven changes and instrumentation baseline are recorded in the [original tracker](https://github.com/SeanHogg/Builderforce.ai/blob/6c91e9b11/docs/specs/pipeline-bench.md) and [benchmark history](packages/pipeline-bench/pipeline-bench-baseline.md).
- Studio creation moved into the Web Canvas library. Legacy routes redirect to `/create`, including the project and session destinations. Redirect, middleware, lens and service worker suites passed 63 tests.
- Web Canvas local storage, the sync journal, guest binding, offline shell, media queue and template cache shipped. The November review recorded 203 focused frontend tests and 141 API tests passing. [Browser and offline acceptance](docs/specs/make.md#web-canvas-local-first) remains open.
- VSIX unified gated starts, child lineage, cancellation and workflow diagnostics. The [editor capture comparison](https://github.com/SeanHogg/Builderforce.ai/blob/6c91e9b11/docs/specs/one-execution-path.md) and [November harness results](https://github.com/SeanHogg/Builderforce.ai/blob/6c91e9b11/docs/specs/make.md) preserve the before state.
- Runtime consolidation at `a3e2fc1d2` removed 83 net lines. [Replay at 937a7f98c](https://github.com/SeanHogg/Builderforce.ai/actions/runs/51097466124) passed the existing gate, with 34 matching cells and 12 known turn-limit failures. WebContainers [release 2026.11.72](https://github.com/SeanHogg/builderforce-webcontainers/actions/runs/51092538729) restored the browser listener binding. Both local Chromium workforce tests passed using the published build.

## ✅ RESOLVED 2026-12-22 — AI-15 Phase 1 — Native CPU SIMD kernels in bfi

builderforce-inference `8721e94`. The CPU engine selects one kernel table per process: AVX2+FMA, NEON, wasm SIMD128 or scalar, with `BFI_SIMD=scalar` to force scalar. Q4_K, Q5_K and Q6_K have fused dot products, so the engine no longer allocates a dequantization buffer per row. The rayon pool uses `BFI_THREADS`, then `RAYON_NUM_THREADS`, then physical cores, capped at the CPUs available to the process. `bfi bench-kernel` v2 times every served type on the CPU backend. The browser build's numerics are unchanged, and a CI job on aarch64 runs the NEON tests.

On Qwen3-0.6B Q4_K_M end to end, on a loaded Ryzen 7 7735HS:

| Benchmark | Before (tok/s) | After (tok/s) |
|---|---|---|
| pp512 | 3.8–4.3 | 16.7–17.4 |
| tg128 | 1.7–1.8 | 7.7–9.5 |

Per-kernel decode speedups were 14× for Q1_0, 6.3× for Q8_0, 4.8× for Q4_K and 5.8× for Q6_K. Greedy tokens matched on all 20 prompts. Outputs match the old engine within float tolerance, not bit for bit. The bfi-core, bfi-gguf, bfi, bfi-models, bfi-runtime and bfi-prefix tests pass, and clippy is clean. The measurements are in `docs/bench/cpu-baseline-2026-12-22.txt` and `docs/bench/cpu-kernels-2026-12-22.md` in that repo. The llama.cpp comparison and Phase 2 remain open in [AI-15](docs/roadmap/07-LOCAL-AI-RUNTIME.md).

## ✅ RESOLVED 2026-12-19 — HOST-G015 / DEP-G002 — Publish Express and Hono routes as hosted handlers

The [Publish panel](frontend/src/components/ServerConversionReview.tsx) shows the source checks and warns when a converted handler will be public. Every route, including static replies, needs human approval bound to the plan, handler and classifier version. [Publish](api/src/application/backend/serverConversion/publishSync.ts) takes unsafe handlers offline. Agent runs can write only proposals. Unsupported routes show a reason without blocking the site. Dedicated `srv-` collections reject public form writes and redact email fields on handler reads. [Publishing guide](frontend/src/content/blog/publish-your-server-as-handlers.md)

## ✅ RESOLVED 2026-12-18 — HOST-G016 (part) — Custom domains show “coming soon” and count demand

Migrations 1416 and apps 0003 clear custom-domain claims after the Cloudflare for SaaS flow was retired. [Site addresses](api/src/application/ide/siteAddress.ts) use the platform subdomain unless a custom domain is active. Developers can register interest once per person. Admin › Growth › Feature demand counts requests under the reserved `platform:custom-domain` key. Tenant waitlists exclude platform entries. The own-account proxy remains in HOST-G016 and the column removal in HOST-G045.
## ✅ RESOLVED 2026-12-18 — D8 engineering standards in the agent pipeline

The prompt, review rubric and run-delta ledger now share 18 standards. Five new warning rules bring the built-in rule count from 68 to 73. Code-capable owners and code/review children receive one standards section. VS Code retains its workspace-map fallback, canvas children retain their persona, and hosts that supply their whole opening retain their wire prompt. The shared UI detectors also preserve the existing frontend guards' matching behavior. Frontend, chrome and workforce bench consumers resolve the standards subpath through their TypeScript configs.

Migration 1421 persists standards and duplication snapshots on insert and revision. Project and run history reads omit NULL snapshots on older records. VS Code and web run cards show the ledger. Each failing row stores up to 20 unique locations and their total. History distinguishes unanswered reviews, skipped measurements and truncated findings in all five catalogs. The reviewer accepts answers only for applicable rubric standards. Fix prompts group findings by standard and severity.

In a one-repeat replay, VS Code `single-edit` failed `tests-added` at `greet.mjs`. VS Code and cloud `greeting` each had zero failing standards. Canvas `greeting` had no workdir and returned no measurement. See the D8 row in `docs/specs/pipeline-bench.md` §6.1 for the measured gates and `MAINT-G073` through `MAINT-G075` for the remaining host limitations.

## ✅ RESOLVED 2026-12-18 — Every Agent World place is in the 3D world

Open any place by clicking its object in the world. Files, Outline, Environments, Miro, Social and Paid media each have a distinct landmark. Web Canvas and VS Code open places in one object panel, and Room design opens there from Design mode. The left drawer has no Places menu.

## ✅ RESOLVED 2026-12-18 — MEM: recall relevance eval + floor, offline memory, atomic incremental extraction, held RepoMap, restart-safe compaction

Program MEM (Evermind and Knowledge), accepted: `MEM-01`, `MEM-03`, `MEM-09`, `MEM-10`, `MEM-12`. Gaps closed: `MEM-G001`, `MEM-G013`, `MEM-G101`–`MEM-G105`, `MEM-G107`–`MEM-G116`. Memory releases: `@seanhogg/builderforce-memory` + `memory-mcp` 2026.10.108, .109, .110 (contract pin fix `79e4d0a`, CI green).

- **MEM-01 recall benchmark (`61760203c`).** `api/src/application/memory/recallEval/`: a versioned, labelled fixture (reviewed source ids, scoped distractors, no-answer cases) runs through the production `memory_recall` arms (`recallArms.ts`). It reports recall@k, P@k, MRR, nDCG, no-answer accuracy, scope leaks (a leak fails the run), p95 latency and context tokens for lexical and combined. `baseline.v1.json` pins the fixture digest and ranker revision.
- **MEM-G122 multilingual recall.** API query terms use the shared `contentTokens` export from memory 2026.10.111. English, Spanish, French and German use the shared stopword set. Chinese uses character bigrams. Verified from the API package that Spanish, French and German function words drop and Chinese produces bigrams.
- **MEM-G128 host index recovery.** Host commits journal changed cards and removals, preserve edges from empty-card graphs, and discard the engine if restoration fails. Reads wait for the last persisted revision. Both file adapters distinguish missing files from read failures. An unreadable file stays intact, and review writes resume after recovery. Regression coverage includes gate ordering, signature pacing, rollback failure, seed re-entry, and real host file adapters.
- **MEM-G001 relevance floor.** Measured before → after (k=5): combined nDCG 0.4593 → 0.8209, lexical 0.0459 → 0.8579; no-answer 0 → 0.375 combined / 0.75 lexical. `recallRelevance.ts` keeps a candidate only when its BM25 term coverage (min(⌈n/2⌉, 3) content terms) or its vector score (≥ 0.3) clears the floor; a query with no content terms keeps the importance listing, and the run-context block stays an unfloored listing. Cache keys bumped (`mem:recall:v4`, `project_facts:recall:v3`, `blackboard:list:v2`). One tokenizer: memory 2026.10.109 exports `contentTokens` / `RECALL_STOPWORDS` / `foldPlural` from `./retrieval`, used by API recall, project facts, semantic eval, the lexical retriever, SOPs, agent knowledge, the blackboard and the VS Code memory MCP + project-fact snapshot (`api/src/domain/shared/queryTerms.ts`).
- **MEM-G013.** The API lexical retriever tokenizes with the shared `contentTokens`; scope is required and fails closed.
- **MEM-03 offline persistence.** `packages/local-first/src/projectMemoryRecall.ts` + `./testing` kit: a fact written with the network off survives an IDE / browser restart, recalls with the same project + owner scope, and one reconnect retry keeps one logical fact (fake fact server + receipt journal in `src/acceptance/`; `offlineMemoryPersistence.test.ts` in VS Code and the frontend, including an interrupted write and a prior-format journal).
- **MEM-09 incremental extraction.** A host-index refresh stages every chunk's cards and commits them as ONE revision (`hostIndexCommit.ts`): every engine write lands first (rolled back on failure), then removals and records apply synchronously, so a failed refresh leaves the previous revision queryable. Unchanged cards keep their signature (`canonicalIndexKeys`, memory 2026.10.110); churn counts only held ids. Tests: `hostIndexCommit.test.ts`, `hostIndex.refreshIsolation.test.ts`, `hostIndex.commit.test.ts`, `hostIndex.multiChunkProfile.test.ts`, `seedCode.abort.test.ts`.
- **MEM-10 RepoMap.** `packages/code/src/graph/repoMapIndex.ts` holds a per-scope repo map (≤ 4 scopes, 32 MB source) re-extracting only changed files; traversal-order-independent output (`comparePaths`); the VS Code L3 job, workspace MCP and agent-tools read through the same port. Tests: `repoMapIndex.test.ts`, `readRepoGraph.incremental.test.ts`, `repoMapHostParity.test.ts`, `node-symbols.order.test.ts`, `l3WorkerJob.indexReuse.test.ts`. Follow-up `MEM-G120`.
- **MEM-12 restart-safe compaction.** `clients/vscode/src/brain/foldRestart.test.ts` (+ `foldRestartTestKit.ts`): an interrupted compaction write followed by a host restart keeps one summary per covered segment and loses or duplicates no turn.
- **MEM-G101–G116.** Verified in source and closed (shared device journal, weighted fusion, shared memory tools, one built-in manager, Train Once wire binding, shared execution refs, lossless compaction, device outbox, canonical snapshot, namespace registry, store audit, shared stage rig, residency, browser memory on the shared chunker/BM25/RRF — shipped via memory `./knowledge-memory` + `./retrieval` 2026.10.93; webcontainers on ^2026.10.95).
- **Duplicates** (`check-duplicate-implementations.mjs --base 5419f77e4`): 197 → 197; groups touching this change 0; clones, unused exports and unused files 0 → 0.

Accepted roadmap entries:

### MEM-01 — Knowledge recall relevance evaluation

```yaml roadmap
id: MEM-01
program: evermind-knowledge
priority: P0
status: done
arc: make
source: PRD-38
dependencies: []
objective: Knowledge recall relevance evaluation.
acceptance:
  - Run a versioned, labeled recall benchmark and report top-k relevance, scope leaks, p95 latency and context tokens for lexical and combined retrieval.
  - Fail the comparison when an unauthorized source appears. Publish the fixture, metric calculation and baseline revision so the same results can be reproduced.
evidence:
  - api/src/application/memory/recallEval/ runs the production memory_recall pipeline over a versioned labeled fixture (reviewed source ids, scoped distractors, no-answer cases) and reports recall@k, P@k, MRR, nDCG, no-answer accuracy, scope leaks (a leak fails the run), p95 latency and context tokens for lexical and combined. baseline.v1.json pins the fixture digest and ranker revision (commit 61760203c; relevance floor 15c46d599).
  - Baseline k=5 after MEM-G001: combined recall@5 0.8077, P@5 0.2154, MRR 0.859, nDCG@5 0.8209, no-answer 0.375, 80.2 ctx tokens; lexical recall@5 0.7949, P@5 0.2077, MRR 0.9038, nDCG@5 0.8579, no-answer 0.75, 37.7 ctx tokens. Targeted API run 2026-12-18: 372 files passed, 3122 tests passed, 0 failed.
blocker: null
```

Evaluate production retrieval ports against a fixed set of questions with reviewed source IDs, scoped distractors and no-answer cases. Keep results attributable to the index and embedding versions.

### MEM-03 — Offline memory persistence

```yaml roadmap
id: MEM-03
program: evermind-knowledge
priority: P0
status: done
arc: make
source: PRD-38
dependencies: []
objective: Offline memory persistence.
acceptance:
  - Write a memory fact with the network disabled, restart the IDE or browser, and recall the fact with the same project and owner scope.
  - On reconnect, retry the same queued write and retain one logical fact. Cover an interrupted write and migration from a prior format.
evidence:
  - packages/local-first/src/projectMemoryRecall.ts with the ./testing kit (memoryFactServer, receiptJournal): offlineMemoryPersistence.test.ts in VS Code and the frontend write a fact with the network off, restart, recall it with the same project and owner scope, and keep one logical fact after the reconnect retry, including an interrupted write and a prior-format journal (commit 15c46d599).
blocker: null
```

Use the platform-specific durable Evermind adapter and an idempotent journal keyed by memory ID. Persist scope and version before acknowledging an offline write.

### MEM-09 — Incremental knowledge extraction

```yaml roadmap
id: MEM-09
program: evermind-knowledge
priority: P1
status: done
arc: make
source: PRD-38
dependencies: []
objective: Incremental knowledge extraction.
acceptance:
  - Index a reference repo, then edit, rename and delete files. The change refreshes affected rows and removes obsolete rows while unchanged rows keep their previous fingerprint.
  - A failed incremental refresh leaves the last complete revision queryable. A clean full rebuild produces equivalent results for the same tree.
evidence:
  - A host-index refresh stages every chunk and commits one revision (hostIndexCommit.ts); a failed refresh leaves the previous revision queryable and unchanged cards keep their signature (canonicalIndexKeys, memory 2026.10.110). Tests: hostIndexCommit.test.ts, hostIndex.refreshIsolation.test.ts, hostIndex.commit.test.ts, hostIndex.multiChunkProfile.test.ts, seedCode.abort.test.ts (commit 15c46d599).
blocker: null
```

Drive extraction from path-level deltas and content hashes. Stage per-source changes and advance the index checkpoint only when the batch commits.

### MEM-10 — RepoMap and deterministic code intelligence

```yaml roadmap
id: MEM-10
program: evermind-knowledge
priority: P1
status: done
arc: make
source: PRD-38
dependencies: []
objective: RepoMap and deterministic code intelligence.
acceptance:
  - Build RepoMap from the same fixture twice and compare symbols, links and ordering independent of file traversal order. Cover duplicate names and ignored paths.
  - Run lookup after a changed-file update and check exact symbol, path, revision and line evidence from both IDE and browser.
evidence:
  - packages/code/src/graph/repoMapIndex.ts holds a per-scope RepoMap and re-extracts only changed files; output is independent of traversal order (comparePaths). The IDE L3 job, workspace MCP and agent-tools read through the same port. Tests: repoMapIndex.test.ts, readRepoGraph.incremental.test.ts, repoMapHostParity.test.ts, node-symbols.order.test.ts, l3WorkerJob.indexReuse.test.ts (commit 15c46d599). Follow-up MEM-G120.
blocker: null
```

Use the shared deterministic analyzer to normalize workspace paths, select symbols and build the graph. Have each host provide file access and delegate ranking to the shared code.

### MEM-12 — Incremental transcript summarization

```yaml roadmap
id: MEM-12
program: evermind-knowledge
priority: P1
status: done
arc: make
source: PRD-38
dependencies: []
objective: Incremental transcript summarization.
acceptance:
  - With a bounded transcript budget, summarize old turns and preserve recent messages, tool-call/result pairs and the user's active objective.
  - On successive compaction and restart, retain one summary of each covered segment. A failed summary preserves the original transcript and resumes without losing or duplicating turns.
evidence:
  - clients/vscode/src/brain/foldRestart.test.ts (foldRestartTestKit.ts): an interrupted compaction write followed by a host restart keeps one summary per covered segment and loses or duplicates no turn (commit 15c46d599).
blocker: null
```

Use shared compaction with a persisted transcript cursor, summary lineage and a bounded recent window. Commit the cursor only after the replacement is durable.

## ✅ RESOLVED 2026-12-18 — Pipeline bench D2: one tool ranker on every surface; PR-open claim tokens never repeat

Pipeline-bench step 2 (`docs/specs/pipeline-bench.md` §6.1, divergence D2).

- **Measured first (`859a13edb`).** The bench compares `helpers.catalogOrderStable`: every tool-carrying turn's advertised order must agree with one total order, across turns and surfaces (`packages/pipeline-bench/src/advertisedTools.ts`). The advertised set, its order hash and its count are reported per surface but not compared, because catalogs differ by surface by design. Before (branch replay 50324958428): 0 findings.
- **One ranker (`89234d1ca`).** `relevantTools` moved from the Brain into `packages/agent-run/src/policy/tools/toolRanker.ts`; `selectTools` uses it on every surface. The Brain's `selectTools.ts` override, the `rank` option, `scoreTool` and `capRequired` are deleted. Required tools are capped to the limit in catalog order everywhere; the agent-env catalog passes its full length.
- **After.** Replay 50332291135: inside budget, 0 new findings; `catalogOrderStable` 0 → 0; tool rankers in code 2 → 1; duplicates 73 → 73 and 76 → 76, touched 0. The 11 triaged D2 findings (tool sequence and naming) are model behaviour; replay plays back recorded turns, so they move only when the cassettes are re-recorded (re-measured at D3).
- **Tests.** `toolRanker.test.ts`, `requiredCap.test.ts`, `envCapabilities.selection.test.ts`, `advertisedTools.test.ts`; `toolVocabulary.test.ts` moved to agent-run (import only).
- **PR-open claim tokens (`1f82e6770`).** Two claims taken in the same millisecond got the same token, so the stale owner's release also freed the new owner's claim (`prClaim.pglite.test.ts` failed intermittently in Release 50332291285). Tokens now come from `createStrictlyIncreasingClock` (`api/src/domain/shared/strictlyIncreasingClock.ts`), which also replaced the private copies in `ide/workspaceCheckpoints.ts` and `ide/workspaceStore.ts`. Tests: `strictlyIncreasingClock.test.ts`, `prClaim.token.pglite.test.ts` (`regression:`, frozen clock). Release 50344551490 green.

## ✅ RESOLVED 2026-12-18 — UX-G019 canvas notebook cells run inside the VS Code extension

- **Cause.** The webview cannot start a page worker from a URL (cross-origin `asWebviewUri`), and a `blob:` worker inherits the webview CSP, which deliberately has no `unsafe-eval`. Cells never ran.
- **Fix.** The canvas host port gains an optional `notebookKernel`; `runNotebookCell` uses it, else the web Worker (web unchanged). In the VSIX, `notebook.run` goes to the extension host, which runs the same `frontend/public/workers/notebook-worker.js` program inside a QuickJS (WebAssembly) isolate on a `worker_threads` thread (`clients/vscode/src/notebook/`). Only strings cross: program, cell and frame in; one length-capped reply out. The thread gets `env: {}`, `execArgv: []`, a 256 MB heap; the isolate a 128 MB memory and 1 MB stack limit and an interrupt deadline; the host terminates at budget + 500 ms. At most two cells run at once; oversized sources, frames and replies are refused with localized messages.
- **Security.** A first version on `node:vm` was rejected in review: a crafted cell reached `process` and `child_process` through `Error.prepareStackTrace`. QuickJS has no host bindings; 60 hostile probe cells (stack-trace, caller walks, constructor chains, module imports, regex and sort loops, memory bombs, engine aborts) stayed contained.
- **Tests.** `quickjsCell.test.ts` (including the original escape payload), `hostNotebookKernel.test.ts`, `canvasNotebookKernel.test.ts`. VSIX 2026.11.309.

## ✅ RESOLVED 2026-12-18 — SEC-G019 the main origin's production CSP no longer allows `'unsafe-eval'`

- **Unblocked by the user (2026-12-18).** The live Google Tag Manager container has no Custom JavaScript variables, so nothing on the page needs eval.
- **Fix.** Notebook cells run in a same-origin worker script, `frontend/public/workers/notebook-worker.js`, loaded by URL. Per CSP3 a URL-loaded worker gets its own response's policy: `default-src 'none'; script-src 'unsafe-eval'`, delivered by `public/_headers` in production and `next.config.js` in dev. The worker keeps its network-less sandbox, and `connect-src 'none'` now also blocks WebTransport. The page rule excludes exactly that file; production `script-src` keeps `'wasm-unsafe-eval'` only (`'unsafe-eval'` remains in `next dev` for HMR). The WebContainers check worker loads from its own `/_next/static` URL with no CSP, and the app runtime's process workers run on the preview origin, so neither needs the page's eval.
- **Checked live.** Every HTML response, prerendered or not, is served through the Worker with the full page CSP.
- **Tests.** `cspUnsafeEval.test.ts` (production script-src, worker rule and `_headers` parity, near-miss paths keep the page CSP) and `canvasNotebook.test.ts` (the kernel runs the real worker file; no blob URL).
- **Follow-up.** `UX-G019`: notebook cells have never run inside the VS Code webview.

## ✅ RESOLVED 2026-12-18 — SEC-G022 a removed or suspended creator's gateway API key no longer works

- **Admin-issued keys are marked at mint.** Migration `api/migrations/1415_tenant_api_keys_admin_issued.sql` (expand-only) adds `tenant_api_keys.admin_issued` with a one-time conservative backfill, an index on `created_by_user_id`, and a `BEFORE DELETE` trigger on `users` that revokes the deleted user's keys. `mintTenantApiKey` sets the flag from the admin console route; the gateway loader carries it; `resolveAdminIssuer` vouches only for marked keys. A key minted by the old Worker during the deploy window is refused (fail closed) and the admin re-mints it. Rollout checks: [`api/migrations/notes/1415_rollout_queries.sql`](api/migrations/notes/1415_rollout_queries.sql).
- **Suspension ends membership.** `resolveTenantMembership` reads `users.isSuspended`; a suspended superadmin is not a superadmin. `setUserSuspended` revokes sessions first, then drops every membership entry and the superadmin standing.
- **Caches.** `adminIssuerCacheKey` is defined once (`superadminFlag.ts`) and dropped on flag, suspension and usage-limit exemption changes. The key cache moved to `bfk` v4; the v3 entry is also deleted on revoke for one release (SEC-G023 removes that).
- **Published-cache gaps.** `cascadeProjectDelete` is the one place that drops published, subdomain and custom-domain caches, now and again after `LATE_WRITE_RECHECK_MS` (`infrastructure/cache/invalidateAfterDelete.ts`). `ProjectRepository.delete` is tenant-scoped; every caller passes the hosts read before the delete.
- **Tests.** `gatewayActingWorkspace.adminIssuer`, `gatewayAccess.nonMemberKey`/`.keyActor`/`.role`, `mintTenantApiKey.adminIssued`, `gatewayTenantApiKeyLoader.adminIssued`, `tenantApiKeysAdminIssuedMigration` (PGlite), `tenantMembership.suspended`, `superadminFlag.adminIssuer`, `adminUserManagement.standingCaches`, `ProjectRepository.delete`, `siblingCascade.published`, `invalidateAfterDelete`, `demoSeedService.hostCaches`, `migrationStore.rollbackHostCaches`, `keyResolutionCache.bfk`.

## ✅ RESOLVED 2026-12-18 — HOST-G007 live container preview is served for published projects

- **Decision (user, 2026-12-18).** Not a global switch. The `PREVIEW_INGRESS_ENABLED` flag is retired.
- **Fix.** `previewIngressConfigured` only checks the container binding. `previewAccess` allows an execution when it or its task is on the operator QA allow-lists (`PREVIEW_INGRESS_EXECUTIONS`/`_TASKS`) or when its project is published (`ide/sitePublished.ts`: active site with `published_at`, same tenant, read through `getOrSetCached`). Publish, release and project delete drop the cached verdict. Refused callers say the project is not published.
- **Tests.** `previewPublished.test.ts` (published, draft, inactive, cross-tenant, allow-lists, caching, cascade invalidation), retired-flag `regression:` cases in `previewIngress.test.ts` and `previewDevServer.test.ts`.

## ✅ RESOLVED 2026-12-18 — UX-G008 + SEC-G021 proof consoles move into the admin console; old public routes answer 410

- **UX-G008 (user decision: move to admin).** The wizard-of-oz and pilot targets write no public handlers. Admin › Growth gains "Proof queue" and "Pilot report" (`ProofQueuePanel`, `PilotReportPanel`, typed client `adminProofConsoleApi.ts`, all five locales), served by superadmin-gated `GET /api/admin/proof-consoles/{queue,pilot}`. Every read is audited as `PROOF_CONSOLE_VIEWED`.
- **SEC-G021.** Apps built before the change keep their old handlers, so `loadHandlers` retires the exact legacy shape (`backend/legacyProofConsole.ts`) and ingress answers 410 Gone for it; a user's own `queue` handler is still served. The admin reader only reads collections a realization target built.
- **Tests.** `adminProofConsoles.test.ts`, `adminRoutesProofConsoles.test.ts`, `proofConsolePanels.test.ts`, `loadHandlers.retired.test.ts`, `ingress.test.ts` (410 + user handler), `adminProofConsoleScope.test.ts`.

## ✅ RESOLVED 2026-12-18 — Deterministic tools review: SEC-G017, SEC-G018, SEC-G020, REL-G022, REL-G024, AE-G108, AE-G109, UX-G017

- **SEC-G017.** `mayRunBuiltinTool` refuses a mutating tool with no role; route replay mints VIEWER; `agentReplyRun` parses the role instead of casting. Tests: `builtinToolAuthority`, `builtinToolContext.failClosed`, `agentReplyPrompt.role`.
- **SEC-G018.** The cloud `web_fetch` runs through the same `fetchFollowingRedirects` (per-hop `assertSafeUrl`), `htmlToText` and `readCapped` as `web.fetch`; `ssrfGuard` also blocks IPv6 multicast, NAT64 local-use, Teredo, IPv4-embedded forms, trailing root dots and embedded credentials. Tests: `webFetchUnified`, `ssrfGuard.embedded`, `webFetch.readDeadline`.
- **SEC-G020.** Tenant predicates on the four sites: board sync task update, manager stale-run reap, live member names, ticket audit reads. Tests: one `*.tenantScope.test.ts` per site plus `teamRoutes.memberRef`.
- **REL-G022.** The duplicate-implementation check runs in `check:ci` (`api/scripts/checks.ci.manifest.mjs`), a `guards (slow)` CI leg with full history, and pre-push against the base ref.
- **REL-G024.** The localization hook runs `frontend/scripts/check-hardcoded-strings.mjs`, the same guard CI runs with its baseline; the rule has its own test.
- **AE-G108.** One read-only shell classifier (`agent-tools/readOnlyShell.ts`), one mutating-tool classifier, one `base64DecodedLength` (`packages/base64-bytes`); the copies in run-guards, brain-embedded, agent-runtime and agent-run are deleted.
- **AE-G109.** `agent-tools/prefetch/contextRows.ts` defines the context rows once with their real surfaces; the editor and on-prem registries derive from it; `memory.answer` is gone.
- **UX-G017.** `/` commands run from `runComposerCommand` record their chat line first; a parity test checks package.json commands against registrations (`openKnowledgeReview` is the PreFetch chip command, not dead); seed prompts pass tool ids as `{n}` arguments so a translation cannot corrupt them, pinned by `seedPromptToolIds.test.ts`.
- **Also landed (partial entries stay in the register):** shared `skipDirs` (REL-G023), oxc for every guard but one (REL-G025), tests for `secret-redaction`, `score-math`, `workspace-mcp`, `builderforce-mcp` (REL-G026), and REL-G028's silent-catch precision with its three real defects fixed (`addressedAgentRun` fails closed, `SurveysManager` toasts, freelancer workspace no longer swallows), the tenant-scope pragma and the react-hooks `--prune`.

## ✅ RESOLVED 2026-12-18 — MEM-G118 memory knowledge-store re-put fix upstreamed; the pinned patch is gone

- **Fix.** builderforce-memory 2026.10.107 (`b1e0308`) compares re-put entries by identity before `canonicalJson` in `localSnapshotStore` and `extractRefs.put`, with `regression.extractRePut.test.ts`. Builderforce consumes `^2026.10.107` everywhere; `packages/agent-tools/patches/builderforce-memory-2026.10.105.patch` and its `patchedDependencies` entry are deleted.
- **Same release train (MEM-G117, parameter contract).** builderforce-memory 2026.10.106 (`8488adb`, `a7e2460`) is a BREAKING release: one memory tool contract (`limit`, `ttlMs`, `scope`; `topK`, `k`, `ttl_days` rejected) enforced by every surface, with old-to-new names in the release notes. Tool-name unification stays open under MEM-G117.

## ✅ RESOLVED 2026-12-18 — Pipeline bench D4: one role/sampling table and a server-decided strict pin on every surface; DEFER-G033 closed

Pipeline-bench step 1 (`docs/specs/pipeline-bench.md` §6.1, divergence D4).

- **One sampling table.** `packages/agent-run/src/policy/model/sampling.ts` `samplingFor(role)` sets the temperature for every role:

  | Roles | Temperature |
  |---|---|
  | plan, review, verify | 0 |
  | code, explore, utility | 0.2 |
  | chat | 0.3 |

  - A persona's temperature applies to chat turns only.
  - The operator's value outranks the persona's.
  - Every transport sends `request.sampling` and never decides its own: gateway, relay, cloud adapter, transportProxy, agentReplyRun, channelModel, the brain-embedded stream, and the on-prem runner (`embedded-runner/run-sampling.ts`).
- **The server decides the strict pin.**
  - `decideStrictPin` and `strictPinnedPayload` stamp `modelStrict` and `sampling` on every host delivery: the pinned dispatch, the task broadcast, and the host-failover redispatch. Anything a caller sends in those fields is stripped first.
  - The Evermind pin is decided first and needs no tenant read.
  - Tenant facts are read through `getOrSetCached` (60 s in KV, 30 s in the in-process cache).
- **A tenant model on an unqualified Evermind head now runs the same on-prem as on the cloud (DEFER-G033).**
  - The server drops the `tenant_model:` ref and stamps the model's `directives`.
  - The relay carries them to the on-prem runner and its sub-agents. There `withModelDirectives` (in `@builderforce/agent-run`) prepends them, the same helper `cloudRunHost` uses.
  - A cloud fallback gets the undecided payload, so it expands the tenant model itself.
  - If a later lookup fails after the base model is already known to be an Evermind head, the server still drops the ref.
- **`/forward` refuses host dispatch frames.** `task.assign` and `task.broadcast` come from the one `HOST_DISPATCH_FRAME_TYPES` list in `@builderforce/agent-tools`, so a host can no longer inject a strict pin, sampling, directives or policy gates into another host's run.
- **Planning turns.** A planning turn's first edit is re-asked of the coder (`CODE_CHANGE_TOOLS`), and closing turns keep the run's role.
- **Guard fixes the push needed.**
  - **Gateway code-size: 38,889 → about 38,793, against a cap of 38,815.** Duplicates in `application/llm` were consolidated:
    - the vendor error base class and the media cascade error;
    - `parseVendorPrefixFrom` (moved to `vendorPrefix.ts`);
    - `requireBatchOk`, `stripStandardFields` and `finiteNum`;
    - the provider-credential upsert;
    - the dead `RUNTIME_AGENTS_TOOLS`, deleted.

    Each consolidation has a unit or regression test.
  - **Frontend silent catches: 17 → 0 console-only.**
    - Each now reports through `recordedFailure`.
    - Workspace-file reports carry no file paths (`workspaceFileFailure.ts`).
    - The Mamba worker's failure is reported on the main thread.
    - Failed canvas-surface writes are reported once per key.
- **Checks.**
  - `check-tests-unchanged`: PASS. The committed-test edits are bound in `tests-unchanged.approved.mjs`.
  - Silent-catch baseline: every count went down.
  - Duplicate check (`--base origin/main`): 393 → 384, touched files 9 → 0.
- **Measured (replay run 50291313022, green, inside budget, 0 new findings):** sampling findings 0 on all 7 surfaces. The bench compares `helpers.samplingByRole` role by role over shared roles (`06df9de8e`). Four turns-by-role findings closed. Model turns per prompt unchanged. Cassette request hashes drift ("changed" in the report), which does not fail the gate; they refresh on the next record run.

## ✅ RESOLVED 2026-12-18 — Canvas: every World object opens directly, the Board opens in the panel, presenting keeps the Brain, legible header, Dependabot alerts closed

User report (2026-12-17, screenshots of builderforce.ai/create).

- **Objects open directly.** Clicking a World place now opens it straight into the one ObjectPanel (`viewSpec/useWorldSite.ts`). Previously it first showed an "App [Open]" pane that needed a second click. The App opens on its page frame with Run and Publish, and a second click brings the panel forward. VS Code uses the same path through `onPlace`.
  - `lib/canvasSurfaces.ts` `canvasWorldOpening` is registry data (`worldReading`), and Room opened from Knowledge now turns the World to the Room.
  - A test walks every surface and object kind and checks each opens as a reading or a non-empty panel.
- **The Board opens in the panel, over the World.** `stage/BoardPanelFrame.tsx` and `stage/useFollowSlot.ts`, the latter extracted from `useKeepAliveSlot`, lay the single kept-alive React Flow board over the panel frame. It is never mounted a second time and never moved to another parent, so its state survives. In the panel it sits at z-index 8; only in explicit full screen does it go to 10000. That keeps it under the Brain dock, the composer, menus, the picker and dialogs.
- **Landing.** A fresh or reloaded canvas lands on the World with no panel open (`CANVAS_LANDING_SURFACE = 'room'`). Only World readings are remembered across reloads. The onboarding palette step opens the Board itself.
- **Presenting keeps the Brain.**
  - `hooks/brainChatShown.ts`: presenting no longer hides the Brain dock, the composer or the launcher.
  - Opening the Brain no longer ends the presentation.
  - Each presentation step opens its object in the panel (`stage/useWorldPresentationPanel.ts`).
- **Header.** The yellow chip drawn over the title was the selected Idea phase step. The title's shrunken box let the `flex:none` picker trigger overflow under the stepper. The trigger now shrinks and ellipsizes inside its own box, and the project box has a 7rem floor. Phase names stay visible: the band rule that hid them is gone, and an override beats the 1180px hide rule in `phase.module.css`.
- **World left edge.** The `keepOnStage` `stageX` clamp keeps place plates and the site sign clear of the 28px collapsed drawer strip (`DRAWER_STRIP_PX`).
- **Security** (Dependabot #1789–#1792):
  - vite is now 6.4.6, 7.3.8 or 8.3.7 or later, and semver 5.7.3, 6.3.2 or 7.8.6, through `pnpm-workspace.yaml` overrides.
  - `agent-runtime/ui` vite is now 7.3.8.
  - `pnpm-lock.yaml` is refreshed, and its overrides block matches the workspace file.
  - The Angular starter lock and its generated `package.json` overrides were updated together.
- **Kept:** the Files and Download icons in the panel footer (user decision, 2026-12-18).
- **Checks.**
  - `check-tests-unchanged`: PASS, 108 bound approvals.
  - Duplicate check (`--base 7d5e34499`): 77 → 77, touched files 0 → 0.

## ✅ RESOLVED 2026-12-17 — Canvas: the header is one row again, and no false "someone else is editing" conflict

User report (2026-12-16, screenshots): the Canvas header had grown to three rows, and the user kept seeing "1 edit conflicts with a change from another tab or device" and a Brain card "1 edit needs your decision… Changed on another device or by a collaborator" with nobody else editing.

- **False conflict, root cause.** The board's sync record carries the server-owned `canvasRevision`. Every projection, including the one after the Canvas presence poll every 8 s, re-versioned the board record. The device's next rename or mode switch was sent against a stale base, failed with `base_version_conflict`, and was captured as `same_object_edited`. "Keep mine" did not stop it coming back.
- **Server fix.** `canvasProjectionPlan.ts` `isRevisionOnlyBoardChange` keeps the version when only `canvasRevision` moved. Title and mode are always compared. Folder and lineage are compared only when the stored record carries them, so a device-pushed `{ title, mode }` record still matches. `canvasSyncProjection.ts` refreshes those records in place with ONE set-based `bulkUpdateById`, guarded on tenant, type, id, version and a monotonic `canvasRevision`, and writes no change row. A real title or mode change still gets a new version, so a stale header edit is still a conflict.
- **Client fixes.**
  - `boardServerForm.ts` is the one "is the server's value the one I hold" comparison and the one list of server-owned board fields.
  - Read-in no longer rewrites the device's own canonical echoes.
  - `captureBoardConflicts` acknowledges an own echo and re-applies an already-answered "Keep mine". It still asks when the value differs, including mode, and on any delete.
  - "Keep theirs" now keeps device-only fields such as viewport and role.
  - `useBoardConflicts` settles with the page's tab id.
- **Header.** `.header` wrapped because the notice span is `nowrap`. On the World the header is now one row (`data-rows="one"`) from 1100px. Between 1100px and 1600px, phase labels and chips fold to visually-hidden text, and the notice chip is capped with its full text as a tooltip. Below 1100px it wraps without overflow, and the phone bar is unchanged.
- **Tests.**
  - `canvasProjectionRevisionOnly.test.ts`
  - `boardOwnEcho.test.ts`
  - `useBoardConflicts.pageTab.test.tsx`
  - `canvasTopChromeNoticeRow.test.tsx`

  Each changed behaviour has a `regression:` case, and no existing assertion was changed.
- **Duplicate check** (`--base 1e17271c0`): 193 → 193, touched files 0 → 0.
- **Still unproven:** the header-notice path that fires on a board-commit field conflict was not tied to a specific server-side writer. The echo routes above are fixed, and real-conflict detection is unchanged.

## ✅ RESOLVED 2026-12-17 — qa-e2e perf harness: the local relay serves `sw.js` again (webcontainers ROADMAP item 30)

The installed runtime's service-worker gate (`serviceWorkerAllowed(url, extraEgress, frameAncestors)`) refuses any `ancestors` origin it is not told to vouch for. The perf harness relay passed only `url`, so every `sw.js` request got 403 and every WebContainer metric was skipped.

- **Fix.** `qa-e2e/tests/perf/lib/localRelay.ts` passes the relay's own `frameAncestors` (the harness origin), with no extra egress (`db38edb8b`).
- **Result.** With the fix, the 2026-12-17 run measured Next.js first page at 6.2 s with the warm spare on and 5.9 s with it off. It is no longer bimodal (27 s or 62 s on 2026-11-30). The full figures are recorded in builderforce-webcontainers `DONE.md` (items 30 and 15). The seven local result files from the failed pre-fix runs were deleted.

## ✅ RESOLVED 2026-12-17 — AE-G082 Agent World P6: the room designer, board cards and kiosks fold into the World

The Canvas's own 3D room is gone: every board object is reached in the World and opens in the one left object panel (`docs/specs/agent-world.md` §5.1, P6.1–P6.4). Agent World is now 7 of 9 phases; P7 (reviews in the World) and P8 (retire and measure) stay open under `AE-G082`.

- **P6.1 Room design tab.** `room/WorldRoomDesignTab.tsx` renders only `RoomDesignerRail` against the shared `useRoomDesign` reading; no second 3D scene. Follow-up: a piece selected in the World and one selected in the rail are still separate selections.
- **P6.2 Board cards on the ground.** Every board card is a World object (`stage/BoardAgentWorld.tsx`). A card with an authoring surface opens it; a card that is its own object (note, task, metric…) opens its board face (`CanvasNodeFace` via `renderThreeDCard`) in the object panel (`stage/useBoardCardPanelView.ts`). Opening any other place closes the card.
- **P6.3 Kiosks.** The Terminal kiosk stands when the board has an app and opens that app on its terminal (`openAppPanel`, the Ctrl+` door); App, Insights, Operations and Launch already opened in the panel.
- **P6.4 Sources, creations, game portal.** `world` / `play` objects open through the object panel (`useSurfacePanelView`). `CanvasRoomSurface.tsx` and everything only it used (room level stage, roster, fallback, media, diorama, seat mark, `RoomStations`, mode bar, room creation items, mesh model, `LoadFailureBoundary`) are deleted with their tests. `world3d/{Scene3D,WorldViewport,LazyWorldViewport}.tsx` move to P8.1.
- **Also in this change.** Object titles are renamed in the panel through the board's one card writer (`stage/useObjectRename.ts`), and the panel's Expand opens over the site header (`packages/knowledge-graph-view` `ObjectPanel`).
- **Tests.** `BoardAgentWorld.cards.test.tsx`, `WorldRoomDesignTab.test.tsx`, `CanvasSurfaceStage.worldPanel.test.tsx`, `useSurfacePanelView.test.tsx`, `oneStage.regression.test.tsx`, `objectPanel.test.tsx`, `objectPanelFullScreen.test.tsx`, `i18n/messages.test.ts`.

## ✅ RESOLVED 2026-12-17 — DEFER-G026 pipeline-bench Phase 0: recorded, baselined and gating every push

Phase 0 of the pipeline-bench program is complete: every surface is measured against one recording, the findings are triaged, and the replay gate runs on every push that touches a surface, the pipeline or the bench.

- **Recording.** The canonical cassettes are recorded from the VSIX alone (the reference surface; every other canonical surface replays them) and the workforce records its own vocabulary, live on `claude-haiku-5-5` through the exempt QA account (runs 50074449890, 50079799071). Unblocked by DEFER-G030 (an exempt account is served the model it pins).
- **Baseline.** A replay on all 7 surfaces (run 50080372798) wrote `packages/pipeline-bench/baseline.json`: stage budgets are the worst p95 + 25%, at least +15 ms (replay stages are a few ms, so the percentage alone gave 0 ms budgets that CI jitter breaks), and 74 known findings are triaged to the step that closes each: D2 11, D3 38, D4 20, D5 1, and D7 4 (new: a Stop settles as a failed run on cloud and workforce). The readable report is `packages/pipeline-bench/pipeline-bench-baseline.md`; the per-step Before numbers are in `docs/specs/pipeline-bench.md` §6.1.
- **Fixes found on the way.** The workflow uploads every recording and writes a baseline from a replay (`update_baseline`); the recorder keeps a stopped run whose own error is the Stop; reporting a model failure no longer throws outside the editor (DEFER-G032).
- **Tests.** `regression:` `vocabulary.reference.test.ts`, `cliRecordingFault.runAbort.test.ts`, `knownFindings.d7.test.ts`, `baseline.slack.test.ts`, `.github/scripts/pipeline-bench-workflow.test.mjs`.
- **Next.** Fixes 1–10 run one at a time against this baseline (§6.1).

## ✅ RESOLVED 2026-12-17 — DEFER-G032 reporting a model failure no longer throws outside the extension host

The pipeline-bench record run (50072751652) printed every failed model call (a 429) followed by `Cannot find package 'vscode'`: `clients/vscode/src/host/hostLog.ts` lazily imported `diagnostics/errorReporter.ts`, which imports `vscode`, so in any headless host (the bench) each logged failure dragged a second error and a stack trace with it.

- **Seam.** `hostLog` no longer imports the reporter. The extension binds the output-channel writer at activation (`bindHostLogSink(logLine)` in `extension.ts`, disposed with the extension); unbound, a line goes to `console.warn`, and a throwing writer never throws to the caller.
- **DRY.** The two other inline lazy imports of the reporter (`tools/localSemantic.ts`, `tools/addAgentTeamTool.ts`) now go through `hostLog`.
- **Tests.** `regression:` `host/hostLog.headless.test.ts` (a 429 failure logged with no editor writer bound: one clean line, no throw; bound/unbound and throwing-writer cases). No committed test changed.
- **Duplicate check** `--base HEAD`: 201 → 200 (touched files 1 → 0); clones, unused exports and unused files 0 → 0.

## ✅ RESOLVED 2026-12-17 — DEFER-G030 a plan usage-limit exemption now lifts the model pool, not only credits

A user marked Exempt (Admin ▸ Users ▸ Plan limits) on a Free workspace passed the credit gate but was still served the free model pool: a pinned `claude-haiku-5-5` was answered by `nvidia/nemotron-3-ultra-550b-a55b:free` (pipeline-bench run 50052936905). The pool, `isPro` and the product name were chosen from the plan alone (`proxyPlanRouting.ts` `resolveRouting`, `proxyConfig.ts`, `proxySeed.ts` `fundedFloorHintDemoted`), and the strict-pin, premium-selection and `/v1/models` entitlement checks ignored the exemption.

- **One rule.** `domain/tenant/limitResolver.ts` `isUnmeteredAccess` (exempt, or a tenant `-1` override) replaces five inline copies (`creditGate`, `preDispatchGates`, `apiWalletGate`, `cloudAgent/routing`, `mediaCreditPolicy`).
- **Pool.** New `presentation/routes/llm/completionPoolAccess.ts`: `completionPoolAccess` (unmetered or API-wallet ⇒ the funded pool), `poolProduct`, `entitledPremiumOverride` and `servedProduct`, used by `/v1/chat/completions`, `/v1/messages` and `/v1/models`, so pool, `isPro`, product, listing and entitlement agree. `gateStrictPin` and `gatePremiumSelection` admit unmetered callers. BYO-funded rows keep the plan product; gateway-served API-wallet rows are now labelled `builderforceLLMPro` (the pool they already ran on). Non-exempt, non-API-billed callers are unchanged.
- **DRY.** The credit and API-wallet hold releases share one `holdReleaser` factory (`backgroundHoldRelease.ts`).
- **Tests.** `regression:` `limitResolver.unmetered.test.ts`, `completionPoolAccess.test.ts`, `chatCompletionGates.strictPin.test.ts`, `chatCompletionGates.premiumSelection.test.ts`, `backgroundHoldRelease.test.ts`. No committed test changed.
- **Duplicate check** `--base 5ecb9eabd`: 194 → 193 (touched files 1 → 0); clones, unused exports and unused files 0 → 0.
- **Follow-up:** DEFER-G031 (a creator-less API key keeps a cached superadmin exemption) needs an operator decision.

## ✅ RESOLVED 2026-12-17 — DEFER-G029 Admin ▸ Users ▸ user detail reads the user's own workspaces

Opening a user in Admin ▸ Users showed three 404 toasts ("User is not an active member of this tenant"). `UserDetailDrawer.tsx` defaulted its workspace to `tenants[0]` of every workspace on the platform (`UsersPanel.tsx` `adminApi.tenants()`), so the Permissions and Security tabs asked about a workspace the user is not in.

- **Fix.** New `components/admin/userDetail/useUserWorkspaces.ts` loads the user's own active workspaces (`adminApi.userWorkspaces`, `GET /api/admin/users/:id/workspaces`); the drawer picks from those, defaults to the first, loads a tab opened before the list arrived, shows `admin.emulate.noWorkspaces` when there are none, and makes no workspace-scoped call then. A failed load is reported in the drawer's error alert. The `tenants` prop and `UsersPanel`'s platform-wide workspace fetch are removed. Also corrected the zh text of `admin.users.drawer.selectWorkspaceAbove`.
- **Tests.** `regression:` `UserDetailDrawer.workspaces.test.tsx` (own first workspace; no workspaces ⇒ no call + empty state; load failure ⇒ alert, no empty state). `UserDetailDrawer.test.tsx` drops the removed prop and stubs the user's workspace (approved in `scripts/tests-unchanged.approved.mjs`).
- **Duplicate check** `--base f24a212b2`: frontend touched files 0 → 0; clones, unused exports and unused files 0 → 0.

## ✅ RESOLVED 2026-12-16 — the web Canvas is only the World; every surface opens in the object panel

On builderforce.ai/create a strip under the header (World · Board · Preview · Code · Data · Runs · Insights · Chat · Ideas · Knowledge) switched the Canvas to full-page surfaces that replaced the 3D World, and a selected Site drew its panel squeezed into a ~250px column with a thumbnail preview. Rule (user, 2026-12-16): there is only the World; each item is an object in it, and clicking one opens its slide-out panel.

- **Root causes.** `chrome/StageToolbar.tsx` drew `WorkspaceViewBar` + `CanvasSurfaceSwitcher` off the World and `CanvasTopChrome` always drew `CanvasSurfaceStrip` on a phone; `lib/canvasSurfaces.ts` `canvasWorldReading` returned null for board surfaces, so opening Insights/Chat/Ideas/Runs/Launch from a World place left the World. The Site squeeze: object surfaces rendered through the narrow Selected-tab slot (`.aw-object-slot`) with stage-sized insets (`--brain-dock-*`, top-chrome padding) from `surfaces.module.css`.
- **Fix.** Every non-board surface reads in the World; `stage/useSurfacePanelView.ts` hands its body to the ONE `ObjectPanel` (new `chromeless` mode with a slim bar for contributed controls/status, so Insights keeps its days window and Ideas its Prove it). `styles/worldPanel.module.css` makes the surface fill the panel. `?surface=` deep links open the World with the panel; closing goes to the origin, else the World (`regions/useExitToBoard.ts` `canvasExitTarget`). The flat board stays the World's own Flat view with a "Back to the world" row (`chrome/SurfaceTools.tsx`).
- **Removed.** `CanvasSurfaceSwitcher`, `CanvasSurfaceStrip`, `PhaseModalitySelector`, the package `objectPanel`/`hostObject` path and its CSS, `surfacesForPhase`, and the switcher-only catalog keys in all five catalogs.
- **Tests.** `regression:` `canvasTopChromeWorldOnly.test.tsx`, `CanvasSurfaceStage.worldPanel.test.tsx`, `canvasWorldReading.test.ts`, `canvasExitTarget.test.ts`, `useSurfacePanelView.test.tsx`, `objectPanelChromeless.test.tsx`, `worldPanelSurface.regression.test.ts`; the three `CreationCanvas.test.tsx` cases now open Chat, App and Ideas through the World's Places with unchanged assertions. Changed test files are approved in `scripts/tests-unchanged.approved.mjs`.
- **Duplicate check** `--base e0207b2e5`: 77 → 77 (touched files 0 → 0); clones, unused exports and unused files 0 → 0.

## ✅ RESOLVED 2026-12-17 — Agent World convergence plan (2026-12-09, phases A–F) retired

The 2026-12-09 convergence assessment and its six implementation briefs (`docs/roadmap/AGENT-WORLD-CONVERGENCE-2026-12-09.md`, `docs/roadmap/agent-world-briefs/`) are retired and remain in git history. The following work shipped across phases A–F.

- **A, one agent spec:** `packages/agent-workforce/src/persona.ts` builds a manifest agent's prompt through `lowerAgentSpec` / `manifestAgentSpec`.
- **B, workforce inside the container:** WC-G019 runs the manifest's workforce in the cloud session container (below). The old browser and VS Code adapters are retired (same entry).
- **C, one model on the canvas:** manifest agents are projected as `manifest:<id>` agent nodes (`frontend/src/lib/canvas/manifestAgents.ts`, `manifestAgentNodes`).
- **D, agents in Chat (partial):** `packages/agent-workforce/src/chatEvents.ts` maps assignments, reports, approval requests and failures to entries. `useWorkforceChat` appends them to the web timeline. In the cloud, `api/session-container/plugin/agentsPlugin.mjs` queues them for `chatPublisher.mjs`. Both paths credit `manifest:<id>`. Two items remain unverified — `@agent` steering and a single Play control for the app, workforce and schedules.
- **E, agents build the canvas:** WC-G022 (canvas tools for agents, also served by the platform `/mcp`).
- **F, paid schedules:** WC-G023 (per-object schedules folded into `SessionScheduleDO`).
- **Memory:** WC-G021 (workforce `memory` backed by `agent_memory`).

[`docs/specs/agent-world.md`](docs/specs/agent-world.md) is the World plan (P0–P8). Chat stays in BuilderForce (decision 3). The shared left slide-out panel shipped (AE-G105). [AE-G082](ROADMAP.md#consolidated-gap-register) still tracks Canvas integration, reviews, renderer retirement and performance checks (P6–P8).

## ✅ RESOLVED 2026-12-16 — WC-G025 the `web` service runs from linked sources in the browser runtime

`frontend/next.config.js` resolved `@seanhogg/builderforce-{studio,sdk,brain-embedded,brain-ui}` to `packages/*/dist`. `dist` is git-ignored and built only by `prepare`, and the WebContainer setup installs with `--ignore-scripts`, so the Builderforce app's own `web` service could not start in the in-browser runtime.

- **One explicit signal.** The manifest `web` service sets `BF_LINKED_SOURCE=1`. `frontend/scripts/linkedSourceAliases.cjs` reads it in one place and only then maps every export subpath of the four packages to its `src` entry. It sets both the webpack `$` aliases, which is the bundler `next dev` uses there, and the Turbopack `resolveAlias`. Without the signal, local dev, Docker and production builds are unchanged.
- **Workspace sources compile.** Under the signal, `transpilePackages` is the closure of the `workspace:`/`link:` dependencies the install linked, following the launcher's dependency fields. SWC therefore compiles TypeScript reached through each package's own `node_modules` (`@builderforce/agent-run/recall`, `@webdit/runtime`).
- **Tests.**
  - The table is checked against each package's `exports` and `tsup.config.ts` entries.
  - The closure walk has a temp-dir fixture test.
  - A `regression: WC-G025` test pins the signal-off Turbopack aliases, webpack aliases and `transpilePackages`.
- **Still to watch on the first live launch:** about 25 brain-embedded modules carry `'use client'`. esbuild strips the directive from `dist`, but it becomes a real client boundary when compiled from `src`. Review found no server module that calls into them during render.

## ✅ RESOLVED 2026-12-16 — DEFER-G023 the VSIX `/scan` and rescans no longer stall the extension host

The perf gate failed pushes on `scanMaxStallMs` 203.9 ms > 200 (run 49778194913) and `scanStepP99Ms` 97.8 ms > 80 (run 49791120239). CI CPU profiles of the 2,000-file fixture put the blocks in storage and git, not in the card build: a 64 ms fsync per COMMIT, a fresh prepared statement per row read, three `git` spawns in one tick, and memory applying a whole review delta in one macrotask.

- **SQLite.** A WAL connection runs `synchronous=NORMAL` (the knowledge file is a re-derivable cache; DELETE-mode and read-only opens are untouched). Every fixed-SQL row store compiles each statement once per connection through `cachedStatement` (`node-knowledge/statementCache.ts`); SQL built from caller input stays per-call.
- **Git.** One start gate, `gitStartTurn` in `@builderforce/agent-tools/node-git-start-gate`, lets at most one git process start per macrotask. Every git launch in the VS Code host and `packages/agent-tools` waits for its turn: the shared runner, the streaming log, `check-ignore`, the lazy `cat-file --batch` blob reader, `runGitRaw`, the verifier (and its ENOENT retry), and the `git grep` fallback. `gitIndexHints` stops after `rev-parse` outside a work tree. Git an agent runs through the shell or the `git_*` tools is not gated.
- **Search index.** A `ReadGate` keeps writes (graph write, rebind, compaction, removals) from running under an in-flight read; a read from inside the running write runs at once, a nested write fails loudly, and a 10 s drain timeout is reported. Cards are upserted in budgeted slices of 256; the graph bookkeeping moved to `hostIndexGraph.ts`.
- **Memory 2026.10.105** (`^2026.10.105` across the workspace, patch re-keyed): row applies capped at 512, `storeAnalysed` and the row preload yield cooperatively, and the store `onError` reaches the extension log and the runtime knowledge logger instead of being swallowed. `reloadEveryMs` bounds cross-window reloads.
- **Reporting.** The extract-cache sweep reports an unreadable manifest row once per sweep.
- **Measured** (Release run 49816011652 on `7ff7acd87`, VSIX perf gate): `scanMaxStallMs` 56.6 ms (< 200, was 203.9), `scanStepP99Ms` 37 ms (< 80, was 97.8), `activationMaxStallMs` 76.9 ms, `eventLoopP99Ms` 21.5 ms, `eventLoopMaxStallMs` 67.8 ms, `typingDuringRunP99Ms` 21.1 ms, `hostHeapPeakMB` 136.8. Every row PASS; the VS Code tests, type-check and kernel packages pass.
- **Duplicate check** `--base 91b28e358`: 199 → 199 (touched files 0 → 0). Copy-paste clones, unused exports and unused files: 0 → 0. `check:tests-unchanged` PASS.
- Follow-ups logged: DEFER-G027 (two time-budget helpers, waits on a memory export), DEFER-G028 (`openFactStoreNode` unwired).

## ✅ RESOLVED 2026-12-16 — UP-G016 one root pnpm workspace

Operator decision: "pnpm as a single workspace … yes". The repo carried 59 lockfiles joined by `link:` specifiers. A dependency bump had to refresh each one, and `scripts/ensure-linked-deps.mjs` patched over pnpm not installing a linked package's own dependencies.

- **One workspace, one lockfile.** The root `package.json` and `pnpm-workspace.yaml` list every project (126 importers). There is one root `pnpm-lock.yaml`. The 54 sub-lockfiles, the four nested `pnpm-workspace.yaml` files, `agent-runtime/.npmrc`, `docs-site/package-lock.json`, `ensure-linked-deps.mjs` and `install-brain-workspace.mjs` are gone. Local packages are `workspace:*`.
- **Overrides merged with no drift.** Each per-project override became a per-major floor (`vite@>=8 <8.3.3`, `protobufjs@<7.6.6`, and so on), so one project's floor no longer drags another project's newer major down. `patchedDependencies` and `onlyBuiltDependencies` are root-relative. `minimumReleaseAge` stays, with `@seanhogg/*` excluded.
- **Filtered installs everywhere.**
  - CI installs through one composite action, `.github/actions/pnpm-install`. It takes a `filters` input; empty filters is an error unless `all: 'true'`. It has one cache scope per filter set.
  - The agent runtime installs `{./agent-runtime/**}...`, so its extensions' dependencies come with it.
  - The Dockerfiles use `pnpm fetch`, then an offline filtered install. docker-compose watchers build from the frontend image's `deps` stage and mount only `src` and `dist`.
  - The WebContainer manifest installs the eight launched projects from the root lockfile in its `setup` (`--frozen-lockfile --ignore-scripts`, filtered, then the api `gen:container`). The in-browser runtime gained pnpm workspace support for this in `builderforce-webcontainers` 2026.11.71: `--dir`/`--filter`, a frozen drift check, `workspace:` links and patched dependencies. The `web` service resolves its linked packages from source there (WC-G025, below).
  - pipeline-bench installs with ignore-scripts and rebuilds only `onlyBuiltDependencies`.
- **Guards.**
  - `scripts/check-single-workspace.mjs` fails on a stray lockfile, a nested workspace file, a `link:` local dependency or a project missing from the workspace.
  - `scripts/lib/workspacePackages.mjs` lists workspace packages through the shared `globToRegExp` in `@builderforce/code`.
  - `scripts/lib/pnpmLockfile.mjs` reads importer blocks, reachable snapshots and `patchedDependencies`. `ensure-linked-builds` uses it, so a transitive bump rebuilds a linked dist and another project's change does not.
- **Docs.** CONTRIBUTING, the READMEs (root, vscode, docs-site, qa-e2e), PUBLISHING, and the docs-site install and plugin pages (en and zh-cn) describe a filtered root install.
- **Tests.** Each new helper has unit tests. Changed assertions carry `regression: single root pnpm workspace (2026-12-16)`.
- **After syncing:** run `pnpm install` at the repo root, or a filtered install such as `pnpm install --filter "{./frontend}..."`. Old per-directory `node_modules` folders are stale; delete them.

## ✅ RESOLVED 2026-12-16 — AE-G107 the web Agent World draws again

On builderforce.ai/create the World's world level showed a dark background with HQ, App and Insights labels, a Flat button and a zoom rail. That screen was the World's **empty lot** (`EmptyAgentLot`, opaque over the stage). The code city underneath it was drawing; the lot covered it.

- **Root cause.** A stage counted for the shell only through `WorldActivity.registerStage` (`stage/Stage.tsx`, old line 284). The activity object exists only when the host passes world activity (`viewSpec/useWorldActivity.tsx`, `world ? {...} : null`). The web Canvas passes a `stage` and no `worldState`, so its code city never registered. `needsLot` was then always true, and `AgentWorldSurface` laid the lot over the city whenever the site was idle or empty. VS Code passes `worldState`, which is why it still drew.
- **Fix.** Stage registration is its own seam, `stage/stageRegistry.ts`. `AgentWorldSurface` provides `StageRegistryContext` whether or not an agent is active. `useRegisterStage` counts every `Stage` (bar the lot's own) and every `StageHost` for its whole life, so the lot also never covers a host whose renderer is still being made or whose stage fell back to the List. `registerStage` and `needsLot` are removed from `WorldActivity` and `useWorldActivity`.
- **The lot's own renderer.** `EmptyAgentLot` made its renderer in `useMemo` and disposed it in an effect cleanup. On an effect remount (StrictMode, a re-shown lot) it went on drawing with the renderer it had just disposed. It now uses the stage hosts' one lifecycle, `useStageRenderer`.
- **Why the lot's own scene was blank in production.** The last green Release was `b60744317`; every Release since `b2202738c` has failed. Production therefore runs without the fog fix (`b2202738c`: three's default 1..1000 fog band painted every GL surface in the fog colour, which is the stage background, while the DOM signs still drew) and without frame-failure recovery for the lot (`55d94b756`). Both are on main and ship with the next green Release.
- **Tests.** `regression:` `stage/agents/emptyAgentLot.test.tsx` covers four cases:
  - a supplied stage with no world activity is not covered;
  - a host showing its List fallback is not covered;
  - the lot shows when there is no stage;
  - under StrictMode the lot never draws with a disposed renderer.

  Fixture objects in five tests drop the removed `registerStage` field; no assertion changed.

## ✅ RESOLVED 2026-12-16 — UP-G016 / DEFER-G019 one byte format everywhere

Operator decision: "there should be 1 copy of output". Byte sizes rendered four different ways (`0 KB`, `3072.0 KB`, `12KB`, `1.50MB`), and the shared `@builderforce/format-bytes` still took per-caller options.

- **One rule, no options.** `formatBytes(bytes)` uses 1024 steps through B, KB, MB, GB and TB, whole bytes, and one decimal from KB (`512 B`, `12.4 KB`, `3.0 MB`). A value whose shown form reaches 1024 steps up a unit. `byteSize` / `byteSizeIn` give the same value and unit to localized surfaces, which render the unit from their own catalogs (French `Ko`/`Mo`/`Go`).
- **Every copy migrated.** The wrappers in syscheck and runActivity are gone, along with the private formatters in coding-tools.read, tool-images, media, screenshot, bluebubbles, chat diagnostics, stream failure, transcript budget, attachment preview, local models, the api mailbox/marketplace/replay/screenshot code, vscode graph budget/sync summary/host memory/low-disk, agent-skills, the canvas file intake/resume/legal upload/import, page weight, page audit, studio, and the frontend and knowledge-graph-view re-export files. `check-primitive-duplication` flags any byte formatter defined in `frontend/src`.
- **Plan allowances are binary bytes** (Free 50 MiB, and so on, the frozen legacy table included, with a dated note). The Terms of Use and the storage-cap email therefore read `50.0 MB`, not `47.7 MB`. Every allowance grows by about 5–7% and none shrinks. The provider's decimal billing GB stays in the margin maths, and its comment says so.
- **Old saved data still renders.** Saved page-review findings that carry the old `{kb}`/`{maxKb}` params render through `findingParams`.
- **Agent-runtime extensions.** bluebubbles and a2a now import through `@seanhogg/builderforce-agents/plugin-sdk`, because a bare `@builderforce/*` import does not resolve in the published runtime. A test scans `extensions/` for any bare `@builderforce/` import.
- **Two duplicate groups closed on the way:** `asJsonRows` (stageChecks ↔ systemDryRun) and `parseJsonFrame` (mailboxProviders).
- **Versions.** `@seanhogg/builderforce-brain-embedded` 2026.10.101 (drops the `formatBytes` export), `@seanhogg/builderforce-brain-ui` 2026.10.38 (drops `formatFileSize`/`formatDownloadSize` and the `locale` props; adds the size label keys), `@seanhogg/builderforce-studio` 2026.11.4.
- **The WebContainer launcher too.** `builderforce-webcontainers` 2026.11.71 ships `formatBytes` in its core and deletes `megabytesOf`. The VSIX launcher labels take a formatted `{size}` (`factSize`, `filesReadSummary`, `launchLogPlan`, `launchLogRead`, `projectCapped` `{maxSize}`) in all five bundles; VSIX 2026.11.304. Every consumer pins 2026.11.71. UP-G016 is closed; the package scope stays `@seanhogg/*` (user, 2026-11-26).

## ✅ RESOLVED 2026-12-16 — the web Agent World header is one row, search inline

The World's tools portalled into the web Canvas top bar wore `.aw-field`, a stacked label column: the search magnifier sat above the input and the Pinpoint camera below it, the tall field wrapped the bar, and the stage toolbar added a further row under it.

- **Search.** `viewSpec/worldHeader.css` (split out of `agentWorldSurface.css`, back under 400 lines) lays the field out as one row in both hosts, magnifier inside the input's start and Pinpoint inside its end; the double class outranks `.aw-field` whatever the stylesheet order.
- **One row.** While the World is on screen the commands join the header's actions beside the World's tools (`CanvasTopChrome`); `StudioHeader`'s second row is drawn only when it has tools. Off the World nothing changes.
- **Tests.** `regression:` `worldHeaderSearch.test.ts`, `canvasTopChromeOneRow.test.tsx`.
- **Blank world level (AE-G107) is still open**: the fog fix, frame-failure reporting and a first-frame probe shipped, the cause is not yet proven (see the register).

## ✅ RESOLVED 2026-12-16 — AE-G103 agent Pause / Resume

Before this change, Stop was the only control on a running agent, and Stop ends the run. Pause now holds a run at its next safe step boundary and Resume continues it from exactly there, on every surface. The Agent World's Pause chip, removed while no host could act on it, is back.

- **One gate, one door.** `@builderforce/agent-loop` `createPauseGate()` (`pauseGate.ts`) is the shared primitive. The kernel (`loop.ts`) awaits `holdIfPaused()` at three points: the top of every step, before a model turn, and before each tool-dispatch batch. Nothing is ever in flight at those points, so a run is never held mid tool call or mid stream. `wait(signal)` returns on abort, so a run stopped while paused unwinds as a cancel and every planned call gets its stopped row. The gate is passed in through `LoopRunArgs.pause` and `RunAgentInput.pause` → `openRun`.
- **Run store** (`@seanhogg/builderforce-brain-embedded`, `runStore/runPause.ts`):
  - Each cell owns one gate. The verbs are `pauseRun` / `resumeRun` / `setRunPaused`, plus the `useRunPause(key)` hook.
  - The snapshot gains `paused`, `pausedAt` and `pausable`. `pausable` is set only while the kernel runs the cell in this process, so an engine-hosted (local ACP) run offers no Pause.
  - Stop releases the gate before it aborts, and every settle releases it too.
  - **Cascade:** an owner's pause holds its running children. These are found through `runChildren`, plus any host's `registerRunDescendants` (the VS Code child registry uses this). A child started under a paused owner starts held (`holdIfOwnerPaused`).
  - The run driver gains optional `pause` / `resume`.
- **Surfaces.**
  - **Composer:** the trailing button renders `ComposerPauseButton` beside Stop (brain-ui). It is wired into the web chat, the Canvas and VS Code chat.
  - **Agent World:**
    - A `pause` chip on the action bar, reading Pause or Resume (`agentPausePort`). It is offered only for agents with a host run behind them (`canPause`).
    - A paused pose: head bowed, still, and held even at a desk.
    - A "Paused" plate.
    - A warning-tone span on the timeline lane (`agent.status.paused` → `foldPause` / `WorldState.pauses`). The web keeps closed spans across re-folds.
  - **VS Code:** the webview posts `run.pause`, which goes through `routeRunPause` to `BrainRunHost.pause` / `resume`. The world maps `run.sync` `paused` to `agent.status`, and its chip posts `run.pause`.
  - **i18n:** the 5 web catalogs, plus the VS Code l10n bundles.
- **Tests.**
  - **Gate:** unit tests in `pauseGate.test.ts`.
  - **Kernel** (`pauseLoop.test.ts`): Pause holds and Resume continues; a Pause pressed during a call holds the next dispatch; Stop while paused cancels.
  - **Run store** (`runPause.test.ts`): Pause and Resume; Stop while paused releases the gate; an owner's pause holds its children; a late child starts held.
  - **Agent World:**
    - `agentPause.test.ts`: the reducer, the pose and the spans.
    - `worldPause.test.ts`: Pause on a running agent, Resume on a paused one, no chip without a host run, and the timeline span.
    - `worldRunPause.test.tsx`: the web world, including a span that stays after Resume.
  - **Composer:** `pauseButton.test.tsx`.
  - **VS Code:** message routing, the driver verbs and the `run.sync` mapping (`workspaceSurface.localAgent.test.ts`, `hostRunDriver.test.ts`, `agentRunKey.test.ts`).
  - **Changed assertion:** the one changed assertion (`elevatorStops.test.ts`, the agent bar) is approved in `tests-unchanged.approved.mjs`.
- **Shipped with it:**
  - The release note `api/migrations/1414_agent_pause_resume_release_note.sql`.
  - The blog post `/blog/pause-an-agent-and-pick-up-where-it-left-off`.
  - VS Code extension 2026.11.303.
- **Duplicate check** `--base a6d16caeb`: 89 → 89 (touched files 0 → 0). Copy-paste clones, unused exports and unused files: 0 → 0.
## ✅ RESOLVED 2026-12-16 — Pipeline-bench record runs posted to a gateway route that does not exist (HTTP 404)

The first QA-account record probe (run 49794730912) signed in but every surface failed with `chat completion failed with HTTP 404`. `packages/pipeline-bench/src/realModel.ts` handed the gateway ROOT (`EDITOR_GATEWAY_BASE`, `https://builderforce.ai/gateway`) to `gatewayModelTransport`, which appends `/v1/chat/completions` and expects the `/llm` base that the agent runtime builds (`onPremEngine.ts`, `builderforce-relay.ts`). Calls went to `/gateway/v1/chat/completions`; the live route is `/gateway/llm/v1/chat/completions`.

- **Fix.** The bench transport base is `<root>/llm`; `BF_BASE_URL` keeps meaning the gateway root, the same as the VSIX `builderforce.baseUrl` setting. The spec says so.
- **Tests.** `realModel.test.ts` expected the old base in two cases (approved change) and gains `regression: the transport base is the gateway's /llm route`, covering the default and a trailing-slash override.

## ✅ RESOLVED 2026-12-16 — DEFER-G024 `seedCode.yield.test.ts` failed on a loaded CI runner

`packages/agent-tools/src/knowledge/index/seedCode.yield.test.ts` proved `extractFromSymbolsYielding` yields by counting a 0 ms `setInterval`'s ticks. The shared yield is time-budgeted (40 ms), so 6,000 files extracted inside one budget never yield and the timer got no turn: the Release run on `cf115c7de` failed with `expected 0 to be greater than 0` and passed on rerun.

- **Deterministic witness.** `extractFromSymbolsYielding` takes an optional pause (5th argument) that it hands to the shared `mapYielding`; production passes none and keeps the time-budgeted yield. The test counts the injected pause (approval entry in `scripts/tests-unchanged.approved.mjs`), and `seedCode.pause.test.ts` pins that an abort inside the pause abandons the extract.

## ✅ RESOLVED 2026-12-16 — Pipeline-bench record runs sign in with the QA account

Record and live bench runs call the gateway and needed a dedicated `BF_EDITOR_KEY` repository secret, which blocked the Phase 0 recording. They now sign in with the existing QA account (`BF_QA_EMAIL` / `BF_QA_PASSWORD`) through qa-e2e's one `login()` and hand its 1 h workspace token to the bench (`qa-e2e/src/export-tenant-token.ts`, `bench:token`). The token is masked before it is written to `$GITHUB_ENV` (`.github/scripts/github-env.mjs`, tested in the Release workflow's script tests); the install step carries no secrets; replay on push never signs in.

## ✅ RESOLVED 2026-12-16 — DEFER-G022 cloud bench seam sent `""` for a tool-only assistant row

The cloud bench seam (`api/src/application/runtime/transportProxy.ts`, `modelRequestOf`) read gateway rows back through `toRunRow`, which turned a tool-only assistant row's `null` content into the two-character text `""`. That text went back into the model transcript, so the cloud's cassette request hashes differed from every other surface's for the same conversation.

- **Fixed at the source.** `toRunRow` (`packages/agent-run/src/policy/compaction/rows.ts`) now reads no content as the empty text, so every reader of an OpenAI-shaped row, the cloud seam and the browser worker included, agrees. That change landed on main in `a1d94c521`, with its regression test in `packages/agent-run/test/compaction/toRunRow.test.ts`.
- **Phase 0 reconciled.** The pipeline-bench Phase 0 working tree had reverted it to stay "no behaviour change". Since main already carries the fix, the revert was dropped: reverting committed behaviour would itself be the change. `transportProxy.noContent.test.ts` now pins the empty-text behaviour.

## ✅ RESOLVED 2026-12-16 — Agent World matches the mockup (fidelity program WP-A…L, inventory `docs/specs/agent-world-fidelity-inventory.md`)

The web Canvas world had drifted from the master mockup: a duplicate header row, an app slot that rendered at 0 px, a flat unlit scene, no in-world cards or handles, no animation. The mockup is the reference; a 197-row inventory drove 13 work packages, an integration pass, one whole-diff review and its follow-ups (base 3803505ca → 7d97953f0).

- **Shell.** One header row (web portals Views / Search / More into the top bar); the opened object is a resizable left drawer (min 380 px, remembered per person, double-click resets, full width on phones). ONE object panel for both hosts (AE-G105) with a host-slot mode so the web preview is never remounted. Service start-up failures now reach the terminal and Problems (`serviceFailures.ts`, held run-log writer).
- **World (WP-A/B).** Lit, shadowed, fogged scene through a layer registry (`stage/world/worldLayers.ts`); world colours are their own token family (`--stage-world-*`, `--stage-site-1..6`, `--stage-agent-1..7`) in both themes, kept out of the 96-tone mark palette.
- **Places (WP-C1/C2/D/J).** Landmarks per surface from ONE surface→landmark table used by both hosts; HQ room, board cards, live kiosks, website lots (glow and beacon while running); code-city storeys with change captions and an elevator with per-floor ± and agent dots; construction scenery while scanning (ghosts, plots, cranes, courier).
- **Agents (WP-E/F).** Jointed, lit, animated figures in their timeline colour (one `agentColourIndex`), sub-agent tethers, sparks and envelopes; tags, bubbles, ask cards (pill / compact / full, "in VS Code chat"), lot signs and place plates following one position source. A run's sub-agents join the world on both hosts, review crews walking in at the gate (AE-G106, below).
- **Camera & interaction (WP-I/G/H).** The mockup camera model (eased fly-to, follow, third-person walk, Flat, door steps in and out of buildings, frame-beside-the-panel), HUD and keys, zoom rail that fits at 360 px; badges on every interactive object, hover outline, selection toolbar, halos, Design-mode grips (furniture moves through the one room writer, AE-G104), touch long-press; phone project picker.
- **Timeline (WP-L)** with agent-coloured lanes.
- **Quality.** Every behaviour has a `regression:` test; changed assertions carry approval entries. Duplicate check `--base 3803505ca`: 489 → 473 groups, copy-paste clones / unused exports / unused files 0 → 0, no group touches a file this program changed (the 12 touched-file groups that remain come from other work since 3803505ca). Release CI green on 7d97953f0 and 012313e7c. VSIX 2026.11.301.
- **Still open, with blockers in the register:** AE-G103 (agent Pause/Resume — no host pause verb).

## ✅ RESOLVED 2026-12-16 — AE-G106 a run's sub-agents join the web Agent World

- **AE-G106 — the web world shows a run's delegated children.** On the web Canvas a `spawn_agent` clone now joins the Agent World under its owner run, a review or verify slice walks in at the CityGate as crew, and a finished child leaves, as in VS Code.
  - **Run store** (`@seanhogg/builderforce-brain-embedded`): `BrainRunSnapshot.children` (`RunChild { key, ownerKey, role, label, state }`, state `running` / `done` / `failed`) lists the children a run delegated. `runStore/runChildren.ts` `trackRunChild` lists a child for as long as its work is in flight. The list is reset by the owner's next run (`beginRun`), replaced wholesale by a mirror (`applyRemoteRun`), and absent until a run starts a child. It is session memory only: no persisted shape changed.
  - **Web spawn** (`frontend/src/lib/agentFlow/webSpawnAction.ts`): each clone child runs inside `trackRunChild(ownerKey, …)`, from the moment its key is allocated (a reviewer waiting for the writers included). Stop and failure paths are unchanged.
  - **ONE child mapping**: VS Code's `mapChildList` logic moved to `@builderforce/agent-world` `mapChildAgents` (`childAgents.ts`, `crew` from `isReviewCrewRole`). VS Code's `mapChildList` is now a thin adapter over it (keyed by run), and the web's `frontend/src/lib/brain/worldRunChildren.ts` uses the same mapper. `useWorldRun` folds the children, and a running child shows its own run's state (`useRunChildTick` subscribes to the running children's cells).
  - VS Code extension bumped to 2026.11.301.
- **Tests.** New `regression:` tests: web children join under their owner with their task; a review child is crew (spawns at the gate) and a code child is not; a finished child leaves; a running child follows its own run's state (`useWorldRun.children.test.tsx`); a clone child is listed on the owner's snapshot while it runs, then done or failed (`webSpawnAction.test.ts`); the run store lists, ends, resets and mirrors children (`runChildren.test.ts`); `mapChildAgents` unit tests (`childAgents.test.ts`). Existing assertions are unchanged.
- **Duplicate check.** `check-duplicate-implementations.mjs --base 3803505ca`: 489 → 473 (touched files 24 → 12); no group touches a file this change made, and no duplicate fails the gate.

## ✅ RESOLVED 2026-12-16 — AE-G105 one object panel, AE-G104 furniture moves in the Agent World

- **AE-G105 — ONE object panel.** The web Canvas's own panel (`CanvasObjectPanel`, `ObjectPanelActions`, `SiteRunControl`, `CanvasObjectPanel.module.css`) was consolidated into the World's shared `viewSpec/ObjectPanel.tsx` by extract + port + delete.
  - The shared panel gained a host-slot mode (`viewSpec/objectViewModel.ts`): `bodySlot` (an empty page frame handed to the host, never veiled), `readings` (Preview · Code · Data in the header), `toolbar` (the host's address row), `status` (the runner phase or a failure), `foot` and `publishActive`. A host-slot page gets no device switch: its host sizes it. At 360px the readings take their own header row.
  - The web keeps its app alive and never re-parents it: `stage/ObjectKeepAlive.tsx` lays the kept-alive host (`useKeepAliveSlot`) over the shared panel's frame, so the preview iframe does not reload on open, close, resize or full screen. Esc still closes through the web escape stack.
  - The web now passes an `objectView` (`stage/useObjectView.ts`, built from the site's contribution, whose `run` is now `{ phase, active, toggle }` state rather than a node). A lot's or kiosk's Run / Publish from the world therefore runs on the web. `useWorldSite` waits for the host's handler, answers a Run the app started itself, and drops the ask on close.
  - Twelve dead `creationCanvas.objectPanel` keys were removed; `agentWorldShell` gained `openNewTabUnavailable`, `readings` and `furniture` in all 5 catalogs.
- **AE-G104 — furniture moves in Design mode.** The room design and its ONE writer reach the world through the site context (`WorldRoom { design, onChange?, pieceName? }` on `AgentWorldSurface`'s `room`).
  - The web supplies the board's room node and `useRoomDesign().change` (only when the board is editable). **VS Code supplies no room: its HQ is the default stand-up room, read-only, with no grips** — it has no room writer.
  - `stage/world/hq/hqFurniture.tsx` tags each piece, only in Design mode, with `move` / `moveStart` / `moveEnd` and Turn left / Turn right / Remove. A drag is a preview that writes once on put-down. The preview is ONE hook, `useRoomDragPreview` in `@builderforce/stage3d`, now also used by the canvas Room designer.
  - The contract gained `turnRoomFurniture` and `ROOM_ROTATE_STEP` (used by the designer, its inspector and the world) and `nextKindId` (the one `<kind>-<n>` id rule, replacing `nextFurnitureId` and `nextPropId`).
- **Tests.** New `regression:` tests: the web host renders the shared panel, the preview is not remounted, Run from a lot runs on the web (`objectHost.regression.test.tsx`); a grip drag in Design mode writes once through the writer, nothing is tagged outside Design, a left-over drag is dropped (`hqFurniture.test.tsx`); plus `objectPanelHostSlot`, `worldSiteHostHandlers`, `useObjectView`, `BoardAgentWorld.room`, `useRoomDragPreview`, `roomTurn` and `nextKindId`. Nine changed existing tests and specs carry approval entries in `scripts/tests-unchanged.approved.mjs`. No tests were run locally.
- **Duplicate check.** `check-duplicate-implementations.mjs --base 3803505ca`: first pass 489 → 476 (touched files 20 → 11), with one group (`nextFurnitureId` / `nextPropId`) touching a changed file. After consolidating it: 489 → 475 (touched files 20 → 10). No group touches a file in this change.

## ✅ RESOLVED 2026-12-15 — Daily AI Brief misfiled items and invented recommendations

The brief's rule classifier gave every item that matched no radar keyword the `llm-innovation` category, with that category's fixed "why it matters" and recommendation. A single weak summary hit, such as "retrieval", was enough to decide a category. A prompt-optimizer paper was published as "Evaluate for model routing… a compression advance". A tool-retrieval paper was published as "Test in the memory layer".

- **Fallback category.** Items that match no area, or score below `MIN_CATEGORY_SCORE` (3), now get the new `general` category, labelled "Other". They get a neutral "why it matters" sentence and no recommendation. `GENERAL_CATEGORY`, `TopicalCategory` and `isTopicalCategory` are defined once, in `@builderforce/ai-brief-contract`.
- **Issue selection.** `general` items never lead an issue and don't count toward `MIN_ISSUE_ITEMS`. They are left out of the headline areas, the summary's "most active areas", the archive's `topCategories` and the daily card badges. A day with nothing topical publishes with no recommendations.
- **New keywords.** Agentic AI gains LLM/coding agents, tool retrieval/discovery/selection/calling and prompt optimization. AI training gains model merging, task vectors, weight-space and model editing.
- **Regression tests** use the three real misfiled titles.
- **Stored history.** Items and issues are snapshots, so nothing is backfilled.
- **No-issue log.** When there are too few items, the sweep log reports the qualifying (topical) count against `MIN_ISSUE_ITEMS`.
- **Duplicate check:** measured 217 → 217 on the first review (touched files 0 → 0). On the final re-review it measured 489 → 489 repo-wide. The one failing group there, `clients/vscode/harness/fakeGateway.ts` with `packages/brain-embedded/src/localSuccess/turnFeatures.ts`, comes from another session and touches no file in this fix.

## ✅ RESOLVED 2026-12-15 — UP-G016 libraries under `packages/`, DONE.md archived

- **Libraries moved.** `brain-embedded`, `builderforce-embedded`, `sdk`, `insights-sdk` and `studio` moved from the repo root into `packages/`. Their package names are unchanged. Updated with them:
  - every `link:` and `file:` specifier and the matching lockfile importers
  - CI workflows, `affected-builds.mjs`, `dependabot.yml`, the Dockerfiles, `docker-compose.yml`, `next.config.js`, and the repo guard scripts and their baselines
  - `affected-builds.mjs` keeps the build plan these libraries had at the root, so moving into `packages/` does not make them shared source. Pinned by `regression: libraries live under packages/`.
  - The tests-unchanged guard follows the move: an oracle file moved along `MOVED_PREFIXES` is compared at its new path, and any other move is still a deletion. Pinned by `regression: oracle follows the packages/ move`.
  - `affected-builds.mjs` derives "shared source" from `scripts/sourcePackages.mjs`. Built packages (`brain-ui`, `bfi-node` and `bfi-web` as well as the five moved libraries) now select only their `link:` consumers, not api, kernel, documents and agent.
  - `check-one-execution` and `check-source-text` now also scan `sdk`, `studio`, `insights-sdk` and `builderforce-embedded`, because they live under `packages/`.
  - The duplicate groups the move touched were consolidated. Measured with `check-duplicate-implementations.mjs --base afcba263d`, the count went from 489 to 475, and touched files from 23 to 13. No group is introduced or grew. The 13 touched files belong to older groups that these files already sat in (`bytes.ts` against hs256-jwt and the frontend base64 helpers, `templateLibrary`, `htmlToText`, `canonicalJson`, `formatBytes`).
    - **Owners:** agent-run owns `recallQuery`. run-guards owns `resultObject` and `failedCheckNote`. sdk has `transportOptions` and the `ApiResource` base class. api's `domain/shared/bytes.ts` owns the base64 codec (chunked, plus `utf8ToBase64`), and every byte-loop copy in api `src` now uses it. brain-embedded's `toolResultRecord` was deleted in favour of run-guards `resultObject`. A TTS JSON answer with no `audio_base64` now throws instead of yielding empty audio.
    - **Within-file helpers:** in brain-embedded's `directedMessage`, `brainClaimDetectors`, `localChat/records` and `placeholderGuard`.
    - **Still open:** `formatBytes` has four different outputs, so it stays in UP-G016 pending a decision on one byte format.
  - `webdit/` stays at the root as its own family. `actions/dispatch-agent` stays where it is, because external workflows use it as `SeanHogg/Builderforce.ai/actions/dispatch-agent@main`. `.design/` stays, because the extension recognizes it as the design directory (`designOnly.ts`).
- **DONE.md archived.** DONE.md now holds the current month. November is in [docs/done/2026-11.md](docs/done/2026-11.md), and October and earlier in [docs/done/2026-10-and-earlier.md](docs/done/2026-10-and-earlier.md). Their relative links were rebased. All 31 `yaml roadmap` blocks that `check-roadmap-entries.mjs` reads stay in this file.

## ✅ RESOLVED 2026-12-15 — UP-G016 stray root files

Removed the unreferenced files `_probe_sqlite.cjs`, `_verify_files.txt` and `clients/_au.json` (an npm audit dump). Removed `.ci-logs/`, whose script pointed at the old `/c/code/other` checkout. Removed twelve unreferenced screenshot PNGs and a one-off smoke script from the `qa-e2e` root. Deleted the untracked `_tsc_*.log`, `_verify_ws17.log` and `tsgo-*.log`, which `*.log` already ignores. The file named `-p` no longer exists. Every remaining package in `packages/` has at least three consumers.

## ✅ RESOLVED 2026-12-14 — AE-G104 packaged scan latency

The published .290 VSIX builds the symbol seed graph in the graph worker. Two independent GitHub-hosted VS Code runs measured scan-step p99 of 61.5 ms and 54.2 ms against the 80 ms limit. The composer scans completed in 3.75 seconds and 2.77 seconds. Release retains CPU profiles if the packaged host fails verification. [Published build](https://github.com/SeanHogg/Builderforce.ai/actions/runs/49233341677/job/151464409548) and [independent repeat](https://github.com/SeanHogg/Builderforce.ai/actions/runs/49237377932/job/151475807175).

## ✅ RESOLVED 2026-12-14 — Agent World P2–P5 (AE-G082)

P2 moved room walking, orbit navigation and model viewing onto the shared stage and camera rig. P3 added the World placement with districts, building interiors, storeys and elevator navigation. P4 added the instanced agent layer, chat visibility and focus, and approval cards backed by the same pending requests as chat. P5 consolidated the web and VS Code hosts onto one Agent World shell with a left drawer, places and timeline. The graph-view suite passed 2,220 tests, with 12 skipped. Browser checks at 360, 760, 1220 and 1600 px in light and dark themes found one canvas, one drawer and no horizontal overflow. The remaining Canvas integration, reviewer workflows and performance work are tracked as P6–P8 in the [gap register](ROADMAP.md#consolidated-gap-register).

## ✅ RESOLVED 2026-12-14 — Time-budgeted extract writes in 2026.11.289

The extension host yields between extract writes after a 16 ms slice. The CI-built VSIX measured 46.5 ms p99 during `/scan`, down from 108.3 ms on .288. Whole-run p99 was 29.1 ms. Both passed the 80 ms ceiling. The extension type-check and tests passed, including the new write ordering and error propagation cases. [Packaged performance check](https://github.com/SeanHogg/Builderforce.ai/actions/runs/49226058539/job/151445011550) and [extension tests](https://github.com/SeanHogg/Builderforce.ai/actions/runs/49226058539/job/151445011623).

## ✅ RESOLVED 2026-12-14 — Shared-hash extract serialization during packaged scans

The packaged 2026.11.285 extension passed the existing performance gate. Whole-run event-loop p99 fell from 117.7 ms to 33.8 ms and scan-step p99 from 125.6 ms to 41.6 ms, both below the 80 ms ceiling. Cold activation’s maximum stall was 168.2 ms and the scan’s maximum stall was 121.5 ms, both below 200 ms. The scan reuses unchanged extracts that share a content hash. The warmed journal barrier check runs separately under AE-G097. [Packaged measurements](https://github.com/SeanHogg/Builderforce.ai/actions/runs/49219398348/job/151422721634)

The CPU profile of the 24.437 s composer scan attributed 13.97 s to canonical JSON and 3.91 s to a replica comparison. The fixture has 2,000 identical source files. Each successive path caused the previous paths sharing its content hash to be serialized again. The stores now reuse unchanged entries and still distinguish each source, including a source reverting to a previous hash. [Profiled Release job](https://github.com/SeanHogg/Builderforce.ai/actions/runs/49217983375/job/151415172693)

## ✅ RESOLVED 2026-12-13 — VS Code chat Stop, execution diagnostics and local accounts

Stop now reaches concurrent starts, descendant runs and idle waiters. The composer keeps held messages available after Stop. Workflow diagnostics reconstruct the measured execution path from live frames and persisted history. The editor offers local provider keys, Kimi CLI credentials and installed agents while signed out, and its composer supports `/login` and `/logout`. The execution-path specification describes the measured operations and how to compare captures.

## Unified local-agent routing (AE-G103)

Release run 49215545829 passed both workspace-surface routing cases. A local-agent start enters the unified run host, and Stop reaches both the host and the local-agent runner.

## VS Code stall diagnostics and Auto approvals (AE-G099, AE-G100)

- **AE-G099.** Copy diagnostics includes captured stall profiles when profiling is enabled. Interrupted run deltas normalize persisted array fields before settlement.
- **AE-G100.** Local ACP approvals check destructive commands in Auto mode. The host supplies the reason shown on the approval card and propagates Auto changes to child runs. Stall profiling defaults off, writes profiles asynchronously and can recover from a failed start.

## ✅ RESOLVED 2026-12-13: the VS Code extension host no longer runs out of memory on a large non-git workspace, and stops burning CPU in the knowledge tokenizer (AE-G096, AE-G098, AE-G101)

- **AE-G096.** `builderforce-memory` 2026.10.100 (`knowledge-index/tokenize.ts`) hoists the camel-case and word-split regexes that were built per word fragment, fast-paths words with no capital, and builds the lexical tier lazily on first search instead of re-tokenizing every doc on each persisted-index load (`lexical.ts` `_pending`/`_flush`). Output identical (oracle test). Builderforce.ai pins bumped in 9331c4121.
- **AE-G098.** One skip list as data (`packages/code/src/walk/skipDirs.ts`): every ecosystem's dependency and build folders (`ECOSYSTEM_SKIP_DIRS`, patterns such as `*.egg-info`), marker-conditioned names (`packages`, `bin`, `vendor`, …) skipped only beside their marker file, and archive/binary suffixes. ONE path predicate `isDependencyOrBuildPath` is used by the knowledge walks (VS Code and web), the knowledge-graph-view file classifier, Agent World's per-agent file feed, the trace filter and the `findFiles` exclude glob; their private copies are deleted. The walk reads each `.gitignore` as it meets it (nested repos included, non-git roots too) and prunes a folder only when the folder itself matches (git's rule).
- **AE-G101.** `clients/vscode/src/knowledge/planGuard.ts`: heap admission runs before every plan entry point (indexer, startup scan, composer scan, review), and a persisted in-flight sentinel skips the next automatic plan once after a host died mid-plan. Also: repeated ACP stderr lines and out-of-turn thought chunks are logged once, then counted (`acp/acpRepeatLog.ts`).
- **Shipped** in VSIX 2026.11.266 (f31168c97), with `regression:` tests for each behaviour. The resident local-first journal (AE-G097) and the upstream codex `max` parser issue (AE-G102) remain open.

## ✅ RESOLVED 2026-12-13: the duplicate detector reads identifiers from the oxc parser on every host (AE-G094, AE-G095)

- **AE-G094.** `packages/code/src/duplicates/identifierRoles.ts` walks oxc 0.161's ESTree output and decides, per identifier, LITERAL (member names, object/type keys, shorthand and destructured property names, interface/enum members, JSX names, labels, `case` constants, `constructor`, qualified-name parts) or PLACEHOLDER (locals, params, declaration names, class members including typed fields, references). The token heuristics (`bracketKinds`, `jsxScan`, `memberRules`) are deleted. `DETECTOR_VERSION` 10.
  - Fixed cases, each with a `regression:` test: typed class fields; objects inside template expressions and nested templates (template quasis are masked from the literal's own bounds, so `.js` and `.ts` copies match); `<T>{a}`; a source `$0` can no longer collide with a placeholder; locals named `type`/`get`/`set`.
  - A file with syntax errors yields no units, is reported on every measurement and is never cached (memory, VS Code and cloud KV caches).
  - Hosts bind one parse port each: VS Code loads native oxc from the VSIX's bundled `out/analyzers/node_modules` (falls back to normal resolution), the CLI uses native oxc, and the API Worker uses `@oxc-parser/binding-wasm32-wasip1/workerd`. The wasm module's own floor is 980 pages (about 61 MiB); a smaller initial memory fails to link. A rejected load retries. An API test proves wasm and native give identical roles, comments and errors.
  - Also fixed: the `parse/callScan → codeMask → symbols → callbackOwners → callScan` import cycle (`parse/scanConstants.ts`), and `qa-e2e/src/vsix-offline/ns-listen.mjs` is valid JS again.
  - The parser then exposed 5 real duplicate groups in touched files; all are consolidated: the Minimax provider model list, `buildStaticOpenAiProvider` (`agent-runtime/src/agents/staticOpenAiProvider.ts`) for Qianfan/NVIDIA/BuilderForce, the allowlist-alias seeding and catalog providers (`withModelAlias`, `applyAgentModelAlias`, `defineCatalogProvider` in `onboard-auth.config-shared.ts`), and one local-datetime formula (`frontend/src/lib/datetimeLocalInput.ts`) for six frontend call sites.
  - Replaced tests, recorded here because existing tests are otherwise unchanged: the typed-class-field test (literal → placeholder, by design), and `models-config.skips-writing-models-json-no-env-token.e2e.test.ts`, which asserted no `models.json` while `resolveImplicitProviders` always adds the first-party `builderforcellm` provider; it now asserts the file holds only that provider.
- **AE-G095.** `tenantScope.test.ts` passes the string id `'3'` for the varchar `timecards.id` instead of `3 as unknown as string`.
- **Measured** (`check-duplicate-implementations.mjs --base f12ffa80e --consolidation`): **541 → 481 groups; touched files 61 → 0**, "no duplicate implementation fails the gate".
- **Verified:** TypeScript 7 `--noEmit` exits 0 in packages/code, run-delta, api, clients/vscode, agent-runtime and frontend. Tests: packages/code duplicates+parse 191/191, run-delta 59/59, api 31/31, VS Code analyzers 83/83, agent-runtime 29/29 unit and 103/103 e2e, frontend 36/36. Opus reviewed the detector twice and Sonnet reviewed the consolidation; every finding was fixed.

## ✅ RESOLVED 2026-12-13: a consolidation is "done" only when the measured duplicate count is 0 (AE-G090)

The user's complaint (2026-12-12): agents said a refactor or consolidation was done while duplicate implementations survived. Now every surface ends a run with a measured, deterministic before → after count, through ONE gate: `agent-run` `FinishPorts.codeHealth`, `run-delta`'s one `duplicatesAnalyze` and one `duplicationCounts`. Hosts (VSIX, cloud, the `scripts/check-duplicate-implementations.mjs` CLI) bind only a `SideTree` and a cache. CLAUDE.md makes the CLI the last step of every coding session.

- **Measured result** (`check-duplicate-implementations.mjs --base f12ffa80e --consolidation`): **538 → 478 groups across the repo; touched files 61 → 0**. "No duplicate implementation fails the gate."
- **Detector v8** (`DETECTOR_VERSION` 8, which resets the fingerprint cache). Member names, object and type keys, shorthand and destructured property names, interface and enum members, JSX tag and attribute names, labels and `case` constants stay literal. Locals, params, function names and class-body member names become placeholders, so a renamed copy still matches while two functions that read different fields do not. `normalize.ts` is composed from `tokens.ts`, `bracketKinds.ts`, `jsxScan.ts` and `memberRules.ts`, each with its own tests. The probe over 7,144 real files found 0 misclassified blocks, and 81 of 81 renamed real functions still match.
- **One deliberate test replacement.** `primitives.test.ts` had pinned `const { count } = row` and `const { total } = row` as an exact match (added in 1f4bfa6d4). That was a false exact, because they read different fields. The test now asserts they differ. `check-tests-unchanged` does not cover packages/code.
- **Consolidated:** `StatusError` domain errors; `coerce` (`nonEmptyStr`, `checkoutQuantity`, `closedListValue`); the tenant query helpers (`tenantScope.ts`, `tenantQueries.ts`) and their ports; slugify ports; the script walkers (`scripts/lib/repoFiles.mjs`, `moduleImports`, `stripComments`); the expression-keyword sets (`parse/expressionKeywords.ts`); and the one `extensionOf` (`parse/extension.ts`), now used by `languageWeighting.ts` and `knowledge-graph-view/fileCategory.ts`. The qa-e2e perf page now imports `fnv1a32` from `@builderforce/code/hash`. Commits 1f4bfa6d4, 042ed2a28, 85bf5a855, 613131e97, 7867ab517.
- **Verified:** `packages/code` and `knowledge-graph-view` `tsc --noEmit` (TypeScript 7.0.2) exit 0. api `vitest src/application/repos`: 59 files, 550 tests pass. packages/code `duplicates`, `parse` and `edit`: 240 tests pass. `check-tests-unchanged` PASS, `check-source-package-graph` exit 0.
- **Follow-ups:** `AE-G094` (a parser-based identifier classifier for the detector) and `AE-G095` (a varchar id cast in `tenantScope.test.ts`).

### Archived from make.md › PRD 41 §E

#### §E Duplicate-implementation gate — before/after counts (AE-G090, design 2026-12-12)

**The user's complaint (2026-12-12).** "I've asked multiple times to refactor or consolidate the code and it says it's done, but there are still duplicate implementations." A coding session must end with a measured, deterministic answer to two questions: *is every piece of code written used?* and *is there any duplicate implementation left?* Counts are taken before and after the run, and the final report shows the measurement, not the model's claim.

**Why the run delta passed these runs (diagnosis).**

1. The fix turn (`run-delta/fixPrompt.ts`) acts only on *fresh* findings (introduced or changed). The copies a consolidation run is asked to remove existed before the run, so they are `persisting`, and the prompt told the agent they were "not yours to fix".
2. jscpd finds only copy-paste clones (at least 5 lines and 50 identical tokens). A rewritten second implementation is not one. Nor is an old function that still has callers, and it is not unused either. So neither `clone-group` nor `unused-*` ever fired.
3. The cloud host (`api/.../runtime/cloudCodeHealth.ts`) runs only the static per-file rules, so a cloud run had no duplication or unused-code measurement at all.
4. No before/after count was recorded. After `MAX_FIX_ROUNDS` the run ended on whatever the model said.

**End state.**

| Piece | Where | What it is |
|---|---|---|
| Detector | `packages/code/src/duplicates/` (new `./duplicates` subpath) | Pure and runtime-neutral, so it runs in the Worker, Node and the browser. It is built on `/parse` (`extractSymbols`, `ownerSpans`, `maskSource`), not oxc, because the Worker cannot load oxc's native binding. Units are functions, methods, arrow constants, classes and components of at least `MIN_UNIT_TOKENS`. Each unit is normalized: comments and strings are masked, identifiers become positional placeholders, literals become their type, and keywords, operators and call shape are kept. Three group kinds: **exact** (equal normalized hash: copy-paste and renamed copies); **near** (MinHash over 5-gram token shingles, LSH-banded, Jaccard ≥ `NEAR_THRESHOLD` 0.8: a rewritten copy); and **same-name** (one exported name with a non-trivial body defined in 2 or more non-test modules: "two `formatCurrency`s"). `fingerprintFile(path, source)` is per file and cacheable by content hash. `findDuplicateGroups(fingerprints)` is whole-tree. `duplicationCounts(groups, scope?)` returns `{ groups, members, duplicatedLines, byKind }`. Group identity is anchored on the normalized hash, as the jscpd adapter does, so lineage reads a group that loses a member as `changed (shrank)` and a removed group as `resolved`. |
| Analyzer row and kind | `run-delta/registry/analyzers.ts` | A new tool, `duplicates`, with the kind `duplicate-implementation` (`ilities.maintainability`, error when fresh). It measures both sides. |
| Counts on the report | `run-delta/session.ts` | `SessionDeltaReport.duplication = { before, after, scope }`: `DuplicationCounts` for the whole tree and for the touched scope, plus `unused: { before, after }` from knip / the import graph (`unused-export` and `unused-file`). Both sides are always measured, so the delta is a count and not a claim. |
| Consolidation intent | `run-delta/intent/consolidationIntent.ts` | A deterministic keyword and phrase classifier over the run's task text (the VSIX hook's `RunStopInput.requestText`; the cloud run's task) (consolidate, dedupe, refactor, merge duplicate, DRY, extract shared, remove copies, single source). It returns `{ consolidation: boolean, named: string[] }`, where `named` holds the symbol and file names quoted in the task. No LLM. |
| Fix turn | `run-delta/fixPrompt.ts` (and `codeHealthStop.ts` input) | `CodeHealthStopInput.task?: string`. On every run, a fresh `duplicate-implementation` finding (new code that duplicates existing code) or a new unused export is actionable. On a **consolidation** run, the gate also fails when any duplicate group touching the scope or a named symbol *persists*, when the scope's group count did not drop, or when a named symbol still has more than one definition. The prompt lists each surviving copy with `file:line`, and drops the "not yours to fix" line. Consolidation runs get `MAX_CONSOLIDATION_ROUNDS` = 4. |
| Measured counts | `run-delta/engine/duplication.ts`, `summary.ts`, delta card | `duplicationCounts(delta, paths?)` is the ONE counter, used by `sessionReport` and `summarizeRunDelta` (`RunDeltaSummary.duplication`). It counts the `duplicate-implementation`, `clone-group`, `unused-export` and `unused-file` findings on each side. `duplicationSummaryLine(counts)` gives the model-facing text "Duplicate implementations: 7 → 2 (touched scope 5 → 0); unused exports 3 → 0". Every fix turn carries it. The last round makes the final answer quote it verbatim and name each survivor as **not done**. The delta card shows the before → after row, localized. |
| **ONE gate** (user 2026-12-12: "there should ONLY BE 1 pipeline") | `agent-run/policy/finish` `FinishPorts.codeHealth` | The code-health fix turn reaches the agent by ONE route on every surface: the kernel's finish policy. The policy itself maps the run to the stop input (written paths, round counter, the run's task text). Before this, the VSIX composed code health into brain-embedded's workspace `onStop` hook while the cloud used `FinishPorts.codeHealth`. That second route is deleted, and `onStop` now carries only `.builderforce/hooks.json`. `BrainRunRequest.codeHealth` → `brainFinishPorts`. |
| **ONE measurement** | `run-delta/analysis/duplicatesAnalyzer.ts` | `duplicatesAnalyze(tree: SideTree, { dirs, cache })` is the only analyzer and `duplicateFindings` the only group → finding mapper. It is pure, and it runs through the same `computeRunDelta` / `duplicationCounts` path everywhere. A host binds ONLY the ports: a `SideTree` (list and read per side) and an optional `FingerprintCache`. |
| VSIX binding | `clients/vscode/src/runDelta/sessionDelta.ts`, `codeHealthStopFor.ts` | The `SideTree` comes from the same before/after trees the other analyzers use (the run's own baseline). The fingerprint cache sits next to the L3 analyzer cache. |
| Cloud binding | `api/src/application/runtime/cloudSideTree.ts`, `cloudCodeHealth.ts` | The `SideTree` reads one `fetchRepoTarball` per side (`baseRef` / `branch`) through cloudRepoMap's existing extraction, scoped to the touched packages. The cache is `getOrSetCached`, keyed by content hash + detector version. |
| CLI binding (Claude Code sessions in this repo) | `scripts/check-duplicate-implementations.mjs` | A git `SideTree` (`git ls-tree` / `git show <base>:` against the working tree) into the SAME `staticSessionDelta` + `duplicatesAnalyze`. It prints `duplicationSummaryLine` and the survivors, and exits 1 when any remain. It does no counting or grouping of its own. The review agent runs it at the end of every coding session (CLAUDE.md). |

**Done-checks.**

- [x] A fixture of a consolidation run that adds a shared helper but leaves the old copy with one caller gets a fix turn listing the old copy. After the copy is removed, the counts read `1 → 0`.
- [x] A rewritten near-copy (renamed identifiers, one extra statement) is grouped `near`. Two unrelated functions of the same length are not.
- [x] A non-consolidation run that only touches code beside a pre-existing duplicate gets no fix turn for it.
- [x] The cloud and VSIX hosts produce identical `DuplicationCounts` for the same two trees.
- [x] When a run exhausts its rounds with survivors, its last fix turn makes the final answer quote the measured line and list the survivors as not done. The delta card shows the same before → after counts.

## Resolved 2026-12-13: AE-G093 cross-host workforce checkpoints and inbox

Durable hosts claim a generation before recovery. The agent station publishes manifest events, and a displaced host forwards them to the owner. Web tabs, linked VS Code workspaces and cloud runs use the same platform project key. WebContainers 2026.11.70 checks each launcher request against the project selected by the host. Per-agent receipts and cursors preserve delivery across handoffs. PGlite regressions cover ownership, the compare-and-swap and seven-day retention.

## ✅ RESOLVED 2026-12-13: `@seanhogg/builderforce-mcp` publishes from CI again (REL-G021)

Release run 49110813421's package step passed its tests, then `npm publish` failed with `E403 … OIDC permission denied`. The package's npm trusted publisher (SeanHogg/Builderforce.ai, `release.yml`) allowed only staged publishes. The operator allowed "npm publish" on npmjs.com, and `registry.npmjs.org/@seanhogg/builderforce-mcp/0.2.0` now returns 200.
## ✅ RESOLVED 2026-12-13: WebContainers code gaps WC-G019–WC-G024 (cloud agents, grant pre-approval, per-agent memory, canvas tools headless, per-object schedules, resource usage and transcripts)

This was coded under the code-all-then-review strategy, so no suite was compiled or run in this pass. Opus reviewed it eight times, and every finding went back to Sonnet until the last review was clean. Accepted residuals, documented in the code: a prune racing a fresh re-approval drops that approval (fail-safe: the card waits for re-approval), and savers carried after a failed write live only for that request. It ships on WebContainers 2026.11.68 and 2026.11.69, and every Builderforce pin and lockfile is now at 2026.11.69. WebContainers is about 93% complete; what remains is SEC-03 deployed evidence and runtime breadth.

- **WC-G019, cloud agents:**
  - The session container boots the pinned `bfwc-launch` runtime itself and runs the manifest's workforce through the `agents` plugin (`api/session-container/plugin/agentsPlugin.mjs`), on the same `@builderforce/agent-workforce` engine every browser host uses.
  - `pinCheck.mjs` holds the plugin bundle and the container to one runtime version.
  - Chat posts batch and bisect on a 400 response. The run report is shared (`workforceRunReport`, `foldDueWork`).
- **WC-G020, grant pre-approval:**
  - The owner approves the declared grant set when saving the schedule.
  - The server stamps it from its own manifest read and compares fingerprints, answering 409 `grants_changed` when they differ.
  - An unattended run accepts exactly the approved set (`reviewUnattended`). A manifest that now asks for more is declined as "needs re-approval", never a hang.
  - An approval stamped by anyone other than the current owner is ignored.
- **WC-G021, per-agent memory:**
  - The workforce `memory` namespace is backed by `agent_memory`, scoped to the platform project and never the per-run application id. It goes through `/api/workforce/memory` and the launcher's platform relay (`PLATFORM_RELAY_ROUTES`), and offline hosts keep the host store.
  - Reads need any session role. Writes and deletes need session `runner`, or tenant `developer` for project scopes.
- **WC-G022, canvas tools in headless runs:**
  - One route serves them: `POST /api/workforce/canvas-tool`, with the board in the body and the agent required.
  - One shared client (`createCanvasToolHttpClient`) and a `relayCanvasPort` serve the container and the browser fallback.
  - The container pins every canvas call to its own run's board. The VS Code host relays only `/api/workforce/memory` (`06377204e`).
  - The old `/api/creation-sessions/:id/agent-canvas-tool` stays for one release as an alias to the same handler, for installed VSIX builds.
  - The unused `canvasMcpCatalog` copy was deleted: builderforce-mcp 0.2.0. The platform `/mcp` serves the canvas tools as built-ins.
- **WC-G023, per-object schedules:**
  - A card's own `data.schedule` folds into the session alarm (`SessionScheduleDO`).
  - Only a saver with at least a runner role who is entitled can arm or claim ownership. The ownership claim is a compare-and-set.
  - Object schedules run only once the owner approves them in the schedule settings. The approval fingerprint covers the cadence and what the card runs (agent, title, description, brief), and a stale list answers 409 `objects_changed`. A board save never approves. Approvals for deleted cards are pruned.
  - The settings show why a card is not running: `plan`, `no_owner`, `owner`, `pending_approval` or `not_armed`.
  - A lapsed plan backs off to 24h and keeps the last real run.
  - Migration 1411 adds `schedule_approved_objects`, expand-only.
  - Boards that had scheduled cards before this change stay inert until the owner saves the schedule settings once.
- **WC-G024, resource usage and transcripts (WebContainers 2026.11.67–68):**
  - `process.resourceUsage`, `cpuUsage` and `memoryUsage` are measured, and per-service `resources` appear in diagnostics.
  - `capabilities.state.transcripts: "durable"` persists workforce transcripts in their own store.
- **WC-G022 spec vocabulary:** `CANVAS_FIELD_VOCABULARY` covers all 13 spec families, bookkeeping is decided per kind, and the `MIGRATED_SPEC_FAMILIES` fallback is deleted.
- **Retired:** the old browser and VS Code adapters, the two older agent views, and agents that worked only while the tab was open.
- **Duplicates:** all ten synced-entity importers enter through `defineSyncImporter`; the canvas board-children share `createBoardChildImporter` and `syncedImportShared.ts`; project and ticket share `keyedRowWrites.ts`. Measured (`check-duplicate-implementations.mjs --base 0f4685ba2`): 565 → 507 groups, touched files 64 → 4, clones, unused exports and unused files 0 → 0. The 4 groups left (`scenarioModelling`/`peopleInsight`, `challengeStore`/`realizationStore`, the VS Code `*Labels`, `relativeTime` in knowledge-graph-view) are other sessions' files; this scope's count is 0.
- **Product update:** release note migration 1412 and the post `/blog/your-board-works-while-you-sleep` in five locales.
## ✅ RESOLVED 2026-12-13: Agent World P0–P1, the shared editor and design system, the Canvas split back to baseline, and the duplicate sweep (AE-G083, AE-G084, AE-G085, AE-G086, AE-G089)

No suite has been compiled or run yet: all of this was coded under the code-all-then-review strategy. Opus reviewed the whole diff once (0 blockers, 3 majors, 8 minors), and every finding went back to Sonnet and was fixed. The source-package graph guard passes (69 packages, 145 edges, 47 tsconfigs).

- **AE-G083–086 (Agent World P0):**
  - `visualizer_show` round-trips through a `viewSpec` reducer.
  - The working-changes sheet is mounted.
  - The VSIX Changes view receives the run's tool calls.
  - The dead renderers are deleted.
- **Agent World Protocol v1 (P1):**
  - One `AgentWorldHub` holds a 1000-event O(1) ring. Join, status and open asks are pinned, and a chat agent's pin is released once its run settles.
  - Replay frames are flagged `replayed`, and the link attaches its sink after replay.
  - One table-driven `agentWorldSources.ts` replaces 8 adapters.
  - The Agent World host messages have their own list.
- **One code editor:** `@builderforce/code-editor` is the existing `CodeEditor`, `bundledMonaco`, kgv `CodeLayer` and `textDiff` moved into one package, not a new layer. It has one `diffOps` LCS and one virtualized reader. The editor area is 2,067 lines against 2,074 at baseline.
- **Design system (part of AE-G087):** `@builderforce/design-system` holds the canonical `--bf-*`, `--stage-*` and `--stage-room-*` tokens and the icon registry. `canvasIcons.ts` and `ROOM_PALETTES` are gone.
- **AE-G089, the Canvas split:** grouped contexts, regions, and a narrow presence group, so remote cursors do not re-render the board and Brain stream ticks do not re-render the flow. creation-canvas production lines are 67,675 → 67,591 at `3d7735de2` (`loc-baseline`), at or under baseline including the new object panel and site run/publish.
- **Duplicate sweep** (`check-duplicate-implementations.mjs --base 3d7735de2`): 604 → 576 groups, touched files 31 → 1, clones, unused exports and unused files 0 → 0. The one group left is `AE-G092`, blocked on another session's edit.
- **Shared test setup:** `hostedPackageConfig`, `peersFromHost` and `isBare` moved to `scripts/sourcePackages.mjs`, with peer roots generated from `sourcePackageRoots()`. Frontend tests now resolve `troika-three-text` from the frontend's own install.
- **Lines over the whole measured scope:** production 323,616 → 324,447 (+831), tests +5,193.
  - The 3D move nets −177: stage3d +2,900, knowledge-graph-view −3,077.
  - The remaining growth is new capability: the Agent World hub and sources (+740), the design system (+712), and the object panel.
  - The measured scope also includes other sessions' edits under `frontend/src/lib`.
## ✅ RESOLVED 2026-12-13: Agents tab and Auto Flow, written once for VS Code and the web (VSIX 2026.11.263, AE-G091)

Reviewed by Opus over five rounds and Sonnet over two. Targeted suites pass: agent-run 1016, agent-loop 321, agent-stall 208, brain-embedded 1163 (agent flow, run, runStore and parity), and the extension's child, subagent, brain and chat tests. The three parity snapshots `fold-summary-fails`, `stop-during-fold` and `fold-in-tool-loop` were regenerated with the user's approval, because a bare continuation such as "Carry on." now anchors to the last real ask.

- **One Auto Flow.** The runtime lives once in `brain-embedded/src/agentFlowRuntime` behind ports: roster, viewer tier, own-account models, flow settings, hand-off and report. The VS Code extension binds them in `agents/agentFlowRunPorts.ts` and the web Canvas and Studio in `frontend/src/lib/agentFlow`. Shared pieces: `childRoles` (read-only reviewers on both hosts), `resolveFlowChild`, `ownerFlowState`, `spawnWriterClaims` and `writerClaims`.
- **A reviewer never runs on a writer's model.** Writer and owner models are excluded, and the exclusion holds where the model is picked (`brainModelRules.ts`: failover, a transport's own picker, compaction). A pinned reviewer on a writer's model keeps the pin and always shows a notice. Signed out, a reviewer prefers a different on-device model, with hosted logins excluded.
- **Writers are tracked from the moment they are asked for.** `ToolExtension.requested/dispatching/settled` in agent-run claim a writer by tool-call id before approval, and `orderSpawnCalls` runs writers before reviewers in one batch. Every path settles the claim: refusal, Stop, skip, a parked approval and run end. A reviewer waits only for writers that are running or ordered ahead of it, honours Stop and is capped at 2 minutes.
- **Lifetimes.** Per-owner flow state survives wake turns and is released when the owner is idle with nothing unreported, when its chat is deleted, archived or disposed, or when the host is disposed. Stop cancels workforce hand-offs.
- **Request reading.** `agent-stall/requestContext.ts` is the one rule: a bare "ok" or "yes" continues a request only after the assistant offered work. A bare "Fix" after a turn that finished is a new request. The progress panel, change budget, outcome grade, ship gate and stall recovery all use it.
- **Also:** the Agents tab with paid, free and signed-out account states, diagrams and charts in replies, Up/Down prompt history, `hasQueuedSteering` as a read-only peek, and a release note plus a blog post in five languages.
## ✅ RESOLVED 2026-12-12: full-stack previews no longer show "refused to connect" (HOST-G049)

Reviewed by Opus over two rounds. Webcontainers CI (typecheck, test, .NET and Rust fixtures) is green on 15e8b77; released as `@seanhogg/builderforce-webcontainers` 2026.11.67.

- **Framing.** The builder page runs with `Cross-Origin-Embedder-Policy: credentialless`, and preview responses from virtual Node and Python servers (`__port/<n>/`) carried no COEP or CORP, so Chrome blocked the frame (`ERR_BLOCKED_BY_RESPONSE`). The preview service worker's `stampPreviewResponse` now writes them: the app's own COEP only when it is exactly `require-corp` or `credentialless` (none of ours on a top-level navigation), and CORP `cross-origin` on navigations while a subresource keeps the app's own. The pair is spelled once (`PREVIEW_EMBED_HEADERS` in core), used by the dev server, the stamp and the API's preview-origin headers.
- **Which service is framed.** The web Studio framed the first previewable service, so a template's Express API on port 8000 (whose `/` is a 404) was shown. The preview-choice rule (`preview: true`, else the first frontend or site; wait while it starts) moved to the package's `app/previewChoice.ts`, exported from `./app`; the Studio, the Live Preview panel's default tab and the runtime tools all use it through `frontend/src/lib/runTarget/previewService.ts`.
- **Also fixed.** Webcontainers `main` was red since 003ae33: `transcripts.ts` imported `AppManifest` from the core root.

## ✅ RESOLVED 2026-12-12: every `/` command runs on the web (CHAT-G019)

Reviewed by Opus over two rounds. The targeted typechecks and vitest suites pass in brain-embedded, composer-commands, brain-ui, the frontend and VS Code.

- **The commands.** `/manifest init`, `/manifest move`, `/loc`, `/scan` and `/scan-fix` now run in Studio and on the canvas, joining `/starter-kit` and `/launch`. They read and write through the same workspace store. Pages with no app open explain how to get one ("Open the canvas or an app in Studio"). Canvas viewers can run the read-only `/loc`.
- **One implementation.** Lint parsing, scan report lines, the reduced ESLint formatter, ESLint config names, detection file selection and limits, and detection note arguments moved from the VS Code extension into `@builderforce/composer-commands`. VS Code uses the shared code, and its copies are deleted.
- **`/scan` in the browser.** ESLint runs in the in-browser runtime with a compact report that keeps true totals past the 16,000-character shell output cap. The formatter is written into the live runtime before each command, so `/scan` works while `/launch` holds the mount. ESLint counts as missing only when its own module is absent; a missing plugin is reported by name. The Visualizer part of `/scan` needs the desktop app and says so.
- **Cancel.** Composer dispatch passes an optional `ComposerExecutionContext { signal }` to executors. On the web the signal is aborted when the surface unmounts, which stops a running scan.
- **Localization.** All new web text, including every detection note, is in en, zh, es, fr and de.

## ✅ RESOLVED 2026-12-09: `/` commands on the web, `embed-session` removed, container-run auth (AUTH-G023, AUTH-G024, AUTH-G025)

Reviewed by Sonnet (composer commands) and Opus (auth) until clean. Targeted typechecks and vitest suites pass.

- **`/` commands on the web (CHAT-G019, first phase).** The command system moved out of the VS Code webview into brain-embedded `composerCommands/`, brain-ui (`useComposerCommands`, `ComposerCommandReply`, `ComposerCommandRows`) and `@builderforce/composer-commands`. The web Brain, Studio and canvas show the `/` typeahead and run `/starter-kit` in the page. Command rows are marked `composerCommand` in metadata; the API sanitizes them (`composerReplySanitizer`, `composerCommandMark`) and keeps them out of model input, memory and learning (`withoutComposerCommandRows`). CHAT-G019 stays open for the web `/launch`, `/manifest`, `/loc` and `/scan` executors.
- **`embed-session` removed.** The unused `POST /api/llm/embed-session` route is deleted, and the embed subject branch is gone from gateway access, machine subjects and media-room access. `machineSubject` now recognises only `agentHost:`, owned by `@builderforce/session-introspection`.
- **AUTH-G023.** The extension install token carries its own `typ`; `verifyClaims` refuses typed tokens unless the caller opts in, and the worker accepts a jti-less token only for `agentHost:` subjects.
- **AUTH-G024.** The QA runner and stage-sandbox get container-run tokens (`typ`, `xt`, `rid`) checked by `containerRunOrSession` / `containerRunOnly` on their own routes (`/api/stage-sandbox-runs`). The run's state acts as revocation.
- **AUTH-G025.** The QA self-test signs in as a per-tenant service account (`accountType` `qa_agent`, `seatKind` `service`, VIEWER) with a short-lived session (`issueQaSelfTestSession`), recorded on the exploration by expand-only migration 1402. The session id is never returned by the public exploration or finding projections. `activePersonMember` is the one predicate that keeps service accounts out of people lists (10 sites), and register rejects reserved `.invalid` machine addresses.

## ✅ RESOLVED 2026-12-09: One local ticket writer, and the ship and verify gates (WC-G005, WC-G006)

Reviewed by Opus over seven rounds. Not compiled or run in this pass.

- **`WC-G005` One local ticket writer.**
  - The web writer (`frontend/src/lib/localFirst/workManagement.ts`), `createLocalWork` (`packages/local-first/src/localWork.ts`, used by `executeDomainTool`) and the VSIX all go through the one `createLocalWorkRepository` in `packages/local-first`. So a chat-created ticket links on every local host.
  - A decimal local project or ticket id is refused with `local_id_is_server_reference`, so it cannot be read as a server id.
  - Sync import refuses a parent ticket in another project with `parent_ticket_cross_project`. A parent's ownership and project are read on the batch transaction, once per event, so a parent created or moved earlier in the same chunk is seen. `SyncReferenceReader.taskInTenant` became dead and was removed from the port and every implementer.
  - Regression tests: `localTicketWriterParity.test.ts`, `workManagementParity.test.ts`, `handleSyncPush.batchTransaction.test.ts` (UUID parent, decimal parent, two events in one chunk) and `importers.test.ts`.
- **`WC-G006` Ship and verify gates.**
  - **New source files without a test.** `newSourceNeedsTest` no longer refuses type-only new files. `isDeclarationOnlySource` (`packages/run-guards/src/evidence/declarationOnly.ts`) fails closed against every bypass the review built:
    - statements after `}`, a leading `.`, `[`, or `|`/`&`/`=` after an interface;
    - `${}` holding runtime code;
    - `type` used as an identifier;
    - a bare CR, U+2028 or U+2029, which are normalised before scanning.
  - **Generic and template types.** Type-only shapes are accepted: generics with object types, conditional types, and template literal types in aliases and interfaces.
  - **Failed blob reads.** A failed blob read sets `classifyNote` and fails closed.
  - **Outgoing changes.** `open_pull_request` and push tell three cases apart: a failed diff (refused), a net-empty diff (passes with a note) and no commits.
  - **Hashing.** Gates hash the HEAD blob, not the working tree (`gitPort.test.ts`).
  - **Marking a ticket done.** It is refused before it runs, only for the run's own failing outgoing files, and fails closed on git or verifier errors (`shipGates.preflight.test.ts`).
  - **Thrown full-tier checks.** A full-tier check that throws becomes an `unavailable` record that is never cached (`fullTier.test.ts`).
  - **Shell strings.** Verify commands spawn without shell strings (`execRunner.test.ts`, 2026-12-02).
  - **`bracketDelta`.** Regex and JSX false positives are fixed (`postEditStructure.test.ts`).
  - **Layout metrics.** The 3D layout-metrics item is obsolete. `baseline.gate.json` was re-recorded in f1260b232a, and Graph2D is no longer rendered.

## ✅ RESOLVED 2026-12-08: Canvas agent-workforce tools and sync conflicts (round 3)

Source: operator report 2026-12-08. Asking the canvas Brain to "create an agent workforce" mis-scoped the turn and lost fields. Edits from another tab or device raised false conflicts, and a conflict was settled silently.

**Workforce tools**
- `canvas_create_build` is one shared outcome (`canvasCreateBuild`, guarded by `isCreatedBuild`).
- A turn's scope is pinned to the request it answers (`canvasTurnScope`, `inFlightRequestRef`), not to the cleared composer draft.
- Field aliases normalise what the model writes (`creationObjectFieldAliases`), and agent status reads from one hook (`useAgentStatusLabel`).

**Sync**
- **Three-way merge:** a field-level three-way merge (`boardFieldMerge`) settles concurrent edits that do not overlap. A merged item the user has not seen is held (`unshown`, `mergeIds`), so nothing is overwritten after a silent merge.
- **Store follow:** the store-follow path re-checks idleness after every await (`showIfIdle`).
- **False conflicts:** a jsonb key reorder no longer reads as a conflict (`canonicalJson`, `withoutReorderOnlyUpdates`).
- **Attribution:** attribution uses `updatedBy` only, and system writers set it to `null`.
- **Projection:** split into `canvasProjectionPlan` and `canvasSyncProjection`.
- **Conflicts card:** a card in the Brain conversation (`BoardConflictsCard`), with an inline "Yours / Theirs" diff and who changed it, replaces the old panel.

## ✅ RESOLVED 2026-12-08: Per-user plan usage-limit exemption (superadmin Free-plan wall)

Source: operator report 2026-12-08. The superadmin got the 402 "Daily burst limit reached" wall on a Free workspace's canvas.
- **Setting:** `users.usage_limits_exempt` (migration 1401): default (follows superadmin), exempt, or enforced. Admins set it from the user's account in the admin console with `PUT /api/admin/users/:id/usage-limits`, and the change is audited.
- **One rule:** `isUsageLimitsExempt` and `usageLimitsExemptSql`. All plan-limit bypasses read it, and superadmin authority is unchanged. See [zero-cost-platform](./docs/specs/zero-cost-platform.md#per-user-usage-limit-exemption-2026-12-08).
- **Hardening:** the token gate no longer trusts a cached `false` for a named user. It re-reads the user fresh.

## ✅ RESOLVED 2026-12-08: Growth Workforce F1–F9 (agent kits, agent-team tools, workforce room)

Source: operator report 2026-12-08. `/help starter-kit` did not list the `<kit>` values, and asking the AI to create an agent team did not create agents in the container. The full record is in [WORKFORCE-ASSESSMENT-2026-12-07 §7](./docs/roadmap/WORKFORCE-ASSESSMENT-2026-12-07.md#7-reported-issues-and-completion-status-2026-12-08). Status: 18 of 18 items coded, reviewed and verified.

**Kits and agent-team tools**
- **F1:** a focused `/help <command>` lists every argument's and flag's values (brain-ui `CommandChoices`).
- **F2:** agent teams are standalone kits (`/starter-kit growth-workforce`, `/starter-kit agents`), listed first.
- **F3:** the web picker has an agent group. `canvas_create_build` takes `extras`, and the API accepts `kit:<id>+<extra>`.
- **F4:** one `applyAgentTeam` in ide-templates. With no manifest it starts from app-detect's `detectManifest`. It backs `workspace_add_agent_team` (VSIX) and `canvas_add_agent_team` (web), and the system prompts route "agent team" requests to them.
- **F6:** a repeat install is idempotent and reports "already installed", and a partial write can be retried.

**Workforce runtime**
- **F5:** workforce runs drive the 3D room stations in the web Studio, and the room's steer and cancel controls reach the workforce.
- **F7:** grants are reviewed before activation. A stop, checkpoint or start before Accept never touches the durable store, and a failed activation is shown.

**F8: pricing, Hacker News, bundle and plurals**
- **Pricing:** a turn is priced once for the ledger and the meter. An unknown price is charged at the dearest allowed model, using its top price tier, and the budget stop is flagged as an estimate. The never-produced "local turn is free" marker is removed.
- **Live Hacker News** goes through WebContainers 2026.11.55 `HostRelay.fetchSource` and `POST /__bf/source`, with one shared `./source-guard`: https only, exact hosts, `Accept` as the only header, 2 MB, 10 s, no redirects, and a pre-aborted signal is honoured.
- **Bundle:** the browser bundle no longer includes the MCP SDK or zod.
- **Plurals:** labels use `Intl.PluralRules`, and the editor's locale is passed into Agent World.

**F9: keyboard, scope and history recovery**
- Keyboard navigation and reduced motion are supported.
- Events are stamped with `workforceId` and `sessionId`.
- One DOM-free stream tracker (`@builderforce/agent-world/stream`) re-folds history on a seq gap or on `onRestore`. It recovers skipped events once the history catches up and drops holes the history can no longer fill.
- The run tails are capped at 256 and keep the latest state-bearing and tool-naming events.

**Process:** two Opus reviews and four Sonnet re-reviews, each followed by a fix round. Verification fixed a grant-panel focus bug, where `render()` restored the focus taken before Accept.

## ✅ RESOLVED 2026-12-08: PRD 51, One Brain host (VSIX and Canvas/Studio call the same functions), and DEFER-G016

Source: the VSIX "Couldn't reach BuilderForce / policy gates unavailable / workspace parked" chain (chat #177029) and the Canvas/Studio divergence (session `57b74926`). Operator rule: "both surfaces should call the same shared algorithm/code/functions". Decisions D1–D5 were taken 2026-12-08 and are recorded below.

**The shared run path**
- **One driver.** Canvas Send calls the shared `startRun(runKey, BrainRunRequest)` with `entryPoint: 'canvas'` and `RunKey = number | string` (`canvasRunKey` = `canvas:<sessionId>`). Canvas supplies only data and ports: `canvasBrainRequest`, `canvasDeliveryRungs`, `canvasToolCatalog`, `canvasTurnPersistence` and `afterSettle`.
- **Copies deleted.** `canvasModelPort`, `canvasRunPorts`, `canvasDelivery`, `canvasAiTurnTail`, `canvasRunActivity`, `canvasAiTurnBudget`, `canvasPlatformTools`, `canvasAiToolExecution`, `canvasRunMessages`, `canvasRunOutcome`, `canvasOutcomeReporter`, `useCanvasRunShaping`, `useCanvasConversation` and the `showExecutionDetail` chain.
- **Guard.** `scripts/check-one-execution.mjs` (`surface-driver` rule) enforces it.
- **One view.** `BrainConversationView` (brain-ui) renders the VSIX webview, the web chat, the guest panel and the Canvas dock.
- **D1, execution steps.** Steps sit in one collapsed group per turn. `useExecutionStepsPreference` defaults on and is one account preference (`showExecutionSteps`). The VSIX reads and writes it through the host, with sequenced PUTs and a two-way sync.
- **D2, run shaping.** The default is Balanced with thinking off. The shared `useRunShaping` persists it on every surface.
- **D3, failover by funding.** One resolver, `resolveFailoverPolicy` / `failoverPolicyFor`, decides it, with three outcomes:
  - The free plan and platform-paid models fail over silently and show it in diagnostics only.
  - BYO pools and picked models fail over only with **Auto-select another model on failover** on and an ordered `failoverModels` list of at most 10. That preference is stored on the existing settings row, with no migration.
  - Otherwise the turn stops with the `failover_off` remedy banner.

  The gateway honours the preference: `byoNoRotation` serves the first account only, and the all-cooled path probes once. The "Failover settings" button opens the composer's model pane focused on the failover switch.
- **D4.** A Canvas group turn is sequential shared runs on one key.
- **D5.** Canvas has the memory-first answer and PreFetch, the same as the VSIX.

**Retries (DEFER-G016)**
- The shared kernel now continues a text-only turn cut off at the output ceiling. It sends `TRUNCATED_CONTINUE_DIRECTIVE` (one copy, `agent-run/runRetry.ts`), up to `MAX_INTERRUPTED_RETRIES` = 2, and each recovery emits one `run.retry` step.
- Before continuing it checks two things: a pending steer wins, and a cut on the last allowed step settles with its partial text. A channel rung still handles truncation first, so nothing retries twice.
- When every retry is spent, today's settle and turn-tail notice are kept.

**Sign-in**
- A failed device-auth base refresh is now `rejected` or `unreachable`, classified once by `editorKeyFailure` (device-auth) for both the VSIX and Chrome. Offline parks the workspace as "can't reach BuilderForce" instead of "sign in again".
- Chrome reports `base-exchange-failed` once per outcome change.

**Smaller fixes**
- Step metadata keeps an ISO `ts` and capped args/results on the server (`sanitizeStepMetadata`).
- A failed rating save reverts the thumb and shows a localized notice (5 web catalogs, 5 VSIX bundles).
- The guest panel gets the steps toggle and the real trace.
- The failover read is cached per identity and never caches a failure.

**Tests and review**
- A cross-surface conformance test (`brain-embedded/src/crossSurfaceConformance.test.ts`, 12/12) runs one scripted sequence through the VSIX and Canvas ports. It checks phases, trace categories, one `run.retry`, the settle outcome and the diagnostics verdict.
- Four Opus review rounds; every finding was fixed.
- The targeted verify runs pass. Typecheck and test-load failures belonging to other sessions are logged as REL-G019.

**Versions:** brain-embedded 2026.10.99, brain-ui 2026.10.36, VSIX 2026.11.255, Chrome 2026.10.37, frontend 2026.10.109, api 2026.10.107.

## ✅ RESOLVED 2026-12-08 — WC-G016/G017/G018: preview loads CDN files, shows its failures, and opens in a new tab (builderforce-webcontainers 2026.11.54)

The canvas preview rendered AI-written sites unstyled. It had no way to see why. "Open in new tab" answered "This preview is not running in any open tab."

- **WC-G016: CDN files blocked.** The preview CSP allowed only `'self'` + the package CDN, so the Tailwind CDN, Google Fonts and jsDelivr/unpkg were refused. ONE builder, `previewDocumentDirectives` (`previewCsp.ts`), now adds `https:` to script/style/img/font/media for both `previewDocumentPolicy` and `previewHeaders.previewDocumentCsp`. connect-src, form-action and default-src stay egress-gated. That matches how StackBlitz, CodeSandbox, v0 and Replit isolate a preview by origin rather than by blocking loads. Accepted residual: GET exfiltration through subresource URLs. The per-app origin holds no session. The core DevServer now 404s dot-segment paths (`.env`, `.git/…`).
- **WC-G017: failures invisible.** The injected preview diagnostics now report element load failures as console errors: once per URL, query stripped, capped. `frontend/src/lib/browserRuntime/previewSignals.ts` subscribes to `runtime.onCspViolation`. Enforced violations go to the Console as errors and to Problems; report-only ones are warnings. `cspLoadDedupe.ts` drops a matching "Failed to load" line so a block is not reported twice. `canvas_read_preview_console` reads the same store.
- **WC-G018: open in new tab.** A browser stops an idle service worker and its ports go with it. The cold re-attach had 3 s, and the studio tab had just gone into the background. Top-level navigations (`swServe.isTopLevelNavigation`: `navigate` + `document`, never the studio iframe) now wait 15 s and re-ask every 3 s (`swReattach.ts`). A page ignores re-attach requests while its last attach is unacknowledged. On failure the tab gets an HTML page naming the reason, with a Retry link (`swNotRunningPage.ts`).
- **Review and verification.** An Opus review returned 15 findings, all addressed. Two nits remain: the CSP violation's `at` is still `preview`, and `swRouter.ts` is 405 lines. Webcontainers typecheck passes, with 342 targeted tests locally. The Release CI ran core with 1,495 tests and published 2026.11.54 for both packages with provenance. Frontend: 6 targeted files, 49 tests pass on 2026.11.54. Commits: webcontainers `c29ed53`, `207193e`, `cc31b8b` (tag `v2026.11.54`); Builderforce `7054167ad` (api, frontend, studio, clients/vscode bumped and lockfiles refreshed).

## ✅ RESOLVED 2026-12-10: HOST-G043, the zero-cost Phase 6 contract (push 2b)

- `api/migrations/1404_zero_cost_contract_drop.sql` drops `tenant_api_keys.scopes`, `tenants.paid_overflow_daily_cap`, `premium_daily_cap` and `image_credits_daily_limit`.
  - It shipped after push 2a's Worker, with no Drizzle declarations for those columns, was live. All three Workers (API, gateway and published-site) deployed in Release `648397d6b` on 2026-12-10.
  - Before the drop it repeats the `scopes_json` backfill, guarded and per-row. It takes `SET LOCAL lock_timeout = '5s'` first, so a contended drop fails the deploy instead of queueing reads. Every drop is `IF EXISTS`.
- The four HOST-G043 lines are gone from `api/scripts/.schema-drift-allowlist.txt`. `check-schema-drift.mjs` reads the multi-column `DROP COLUMN IF EXISTS` form, so the drift closes with the migration.
- `zeroCostContractMigration.test.ts` adds `regression:` tests that 1404 alone drops the four columns, that the backfill comes before the drop, and that `lock_timeout` is the first statement. A PGlite test runs the file in one transaction, as `migrate.mjs` does, twice: it carries array scopes, leaves non-array text NULL, keeps a pre-set `scopes_json`, drops the columns, and the second run is a no-op. `splitSqlStatements` gained a `.d.mts`.
- An Opus review (migration safety, runner semantics, schema-drift parser, guards) found no blockers. Its five low findings were fixed. Per the current strategy, nothing was compiled or tested locally.

## ✅ RESOLVED 2026-12-09: zero-cost operator items, the code half (COM-G035, COM-G036, COM-G037)

An Opus review (billing and payments) covered the diff, and its findings (one high, three medium and seven low) were fixed. Per the current strategy nothing was compiled or tested locally. Commit `825bc184d`.

- **COM-G035, Stripe webhook events as an operation.** The `stripe-webhook-events` operation (Operations → Billing, `dispatches: true`) adds every event the webhook handles to the endpoint and verifies the saved set (`infrastructure/payment/stripeWebhookEndpoints.ts`, `application/billing/paymentWebhook/ensureStripeWebhookEvents.ts`).
  - The handled set comes from ONE table, `STRIPE_EVENT_HANDLERS` in `stripeWebhookEvents.ts`, so the endpoint and the handler cannot disagree.
  - The request sends a sorted event list with an hourly idempotency key.
  - Still open (console): the Email Sending domain, the Neon plan, and `plan-change-notice` after deploy.
- **COM-G036, OpenRouter spend.** `openRouterSpend.ts` follows the documented `GET /api/v1/activity` contract (management key, per-day USD `usage`). `billing-reconcile` reconciles completed UTC days only (`reconcilePeriod.ts`; on the 1st it reconciles the previous month). Before this, the window ended at "now", so OpenRouter always read as missing. Still open: the operator sets the key.
- **COM-G037, prices and retired Google models.**
  - Google shut down `veo-3.1-fast-generate-preview` on 2026-10-22. Video now goes through `gemini-omni-1.2-flash` on the Interactions API ($0.07/s at 720p, durations 4/6/8 s). The output URI is accepted only from Google hosts, and the files are polled until ACTIVE.
  - `gemini-3-pro-image-preview` → `gemini-3-pro-image` ($0.134 per image), including the `nano-banana-pro` skill script.
  - Embedding prices (OpenRouter, Voyage) and the credit examples match the published prices. A regression test fails if a retired Google id comes back.
  - Still open: calibration against a month of invoices.

## ✅ RESOLVED 2026-12-08: zero-cost platform, code-health pass and Phase 6 push 1

[zero-cost-platform.md](docs/specs/zero-cost-platform.md). Per the current strategy nothing was compiled or tested locally; an Opus review (security, migrations, auth, DOs, Worker entry) and a Sonnet review (runtime, billing, email) covered the diff, and their findings were fixed.

- **Phase 6 push 1 (HOST-G043, narrowed).**
  - `1400_zero_cost_contract_prepare.sql` backfills `scopes_json` and sets `agent_hosts.connected` NOT NULL.
  - Code reads only the new columns: `isAgentHostOnline`, `agentHostOnline`, `storedScopes` and `scopesOfKeyRow`. `withLiveOnline` is deleted.
  - The drops are held for push 2.
- **God files 54 → 27 (goal ≤ 45), first pass.**
  - Split: `builtinMcpService` (4,614 → 359, into 29 domain tool files plus `toolFactories`), `adminRoutes` (2,575 → 60, 14 sub-routers over 17 `application/admin` ports), `frontend/lib/adminApi` (1,544 → 144) and `ProjectEvermindCoordinatorDO` (1,378 → 306).
  - Also split: `projectEvermind`, `vendors/types`, `vendors/anthropic`, `vendors/registry`, `careerToolCatalog`, `StripeProvider`, `PaymentProvider`, `PayoutAccountService`, `AnalysisRunnerDO`, `UsagePanel`, `SecurityPanel`, and eight runtime and scheduled files.
- **Signals: 76 of 76 at target.** Every G signal is at target. The P signals use `common.plan.*` / `common.upgrade`, the `format.ts` money primitives, `usePlanName` and `usePublicPricing`.
  - O1, O10, O12, O18 and O19 are at 0.
  - O6 is at 0 through `operations/keysetPages.ts`.
  - O7 is at 0 through batched `sequenceRunner`, `demoSeedService`, `validationDispatch` and `replayRollup`.
  - D9 is one polling engine; the `useDomainCheckPoll` wrapper is inlined.
  - B12 uses `priceForCycle`.
- **Scope globs.** Every split-out file was added to its scope in `scripts/code-size.baseline.json`, so moving code does not hide lines.
- **One SSRF classifier.** `infrastructure/net/ssrfGuard.ts` `classifyBlockedHost` now holds the union of the rules in `ssrfGuard`, `cloudWebEgress` and `WebSecurityScanner`, whose private copies are deleted.
  - Ported in: mapped IPv6 in hex form, the full fe80::/10 range, 192.0.0.0/24, 192.0.2.0/24, 198.18.0.0/15, 198.51.100.0/24, 203.0.113.0/24, `metadata`, `.home.arpa` and `localhost.localdomain`. (The first merge blocked all of 192.0.0.0/16, which caught real public hosts; the Opus review narrowed it to the two reserved /24s.)
  - The regression tests cover every host each old copy blocked.
  - The contract is now documented: callers pass a `URL.hostname` or a DNS answer, never a raw config string.
- **HOST-G048: `fc`/`fd` hostnames no longer blocked.** The IPv6 unique-local and link-local rules now apply only to hosts containing `:`, so `fdic.gov`, `fcbarcelona.com` and `fd.io` resolve over DNS like any other name. The Opus review compared old and new on 174 hosts: every loopback, mapped, link-local and unique-local IPv6 form is still blocked.
- **HOST-G047: god files 27 → 0 in all five scopes.** A second pass split the rest by responsibility, each original kept as a thin barrel or facade so importers and `vi.mock` paths are unchanged:
  - `emailMessages` (1,553 → 68, one copy file per locale);
  - `index.ts` (1,353 → 134, into `api/src/composition/`: services, middleware and ten route-mount groups; the 322 mount calls keep their order);
  - `dispatchCloudRun` (966 → 338), `RuntimeService` (519 → 99), `staleExecutionReaper` (675 → 335), `sweptTables` (643 → 86) and the runtime cloud files;
  - the eight `llm/` key, auth, ledger and alert services (for example `tenantProviderKeyService` 915 → 86), auth order unchanged;
  - the relay DOs `AgentHostRelayDO` (586 → 395), `GuestRoomDO` (581 → 226) and `CloudRunnerDO` (534 → 369), with storage keys and constructor order unchanged;
  - `bookings`, `Tenant`, `TenantService`, `agencyPractice` and `extensionBilling`.
  - Both Worker graph guards now also forbid `composition/`, so the gateway and sites Workers cannot pull in the API's composition root.
  - A guest room with an unreadable `createdAt` counts as expired again, as it did before the split (regression test added).
- **Still open:**
  - HOST-G043 push 2b, the column drops (needs push 2a's Worker live in production; see the gap register).
- **✅ RESOLVED 2026-12-08 — HOST-G046, the zero-cost §0.2 line goal (re-baselined by user decision).** The five touched scopes measured 95,026 production lines against the original ≤ 81,380 goal (+2.4% on the 92,759 baseline). The repository measured about 1,632k lines and 979 god files. The god-file goal (0 in scope) and all 76 signals were met. A further line cut would have meant removing behaviour, so the user chose to re-baseline. The 2026-12-08 measurement is the new baseline. Later on 2026-12-08 the user set the goal to ≤ 100,000 combined production lines for the five scopes (met at 95,026). The `zeroCostPlatform` line budget in `scripts/code-size.baseline.json` holds that ceiling in `check:code-size`, alongside the per-scope ratchet. [zero-cost-platform §0.2](./docs/specs/zero-cost-platform.md#02-goals)

## Engineering program entries, December 8 2026

These 29 completed entries retain their IDs for dependency checks and roadmap totals. Evidence dates belong to the individual entries.

### WC-01 — Current performance and regression baseline

```yaml roadmap
id: WC-01
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies: []
objective: Current performance and regression baseline.
acceptance:
  - `docs/roadmap/BASELINE-<date>.md` records pass/fail and duration for every workspace test suite.
  - Record browser boot wall time from immediately before `startPreviewRuntime` until relay attachment succeeds. Use a fixed local fixture and a fresh browser context per sample, include the runtime and browser versions, report the sample count and median, and verify a page can load through the completed boot.
evidence:
  - `docs/roadmap/BASELINE-2026-11-30.md` records regression runs. The MCP workspace rerun built and passed all five package tests. The API guard and focused suite results are recorded in the baseline reruns.
  - Local relay boot on 2026-11-30 measured a median of 1514.9 ms across 7 fresh Chromium 156.0.8078.4 contexts. The published runtime was 2026.11.30 on Windows with Node v26.13.1 and an Intel Core Ultra 7 165H.
  - The local HTTPS harness bundled the runtime, served its own relay and worker assets with `previewHeaders`, timed `startPreviewRuntime` after loading the bundle, and verified an HTML fixture in the preview iframe for all 7 samples. Individual times in ms were 4404.5, 2929, 1514.9, 2800.9, 1458.3, 1367.3 and 1136.9.
blocker: null
```

### WC-03 — Shared application detection

```yaml roadmap
id: WC-03
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-02
objective: Shared application detection.
acceptance:
  - Each registered detector has a fixture that asserts its own output. The newly covered config detectors also refuse lookalike paths.
  - The browser and IDE both call `detectApp` in packages/app-detect. The browser applies v1 overrides from the loaded workspace when present and keeps the stored blueprint for workspaces that do not declare a v1 manifest.
evidence:
  - 2026-11-30 `npm test` in packages/app-detect passed 153 tests in 13 files. Coverage includes 20 positive and lookalike-path cases for the 10 previously uncovered or incidental-only detectors and 3 Wrangler TOML cases covering repeated binding tables, legacy inline bindings and root-scope detection.
  - The frontend run-target and preview suites passed 182 tests in 11 files, including the browser start path consuming the canonical workspace manifest through `detectApp`. The VS Code manifest suites passed 65 tests in 4 files, including its manifest initialization path.
  - The API blueprint suites and override-hint regression passed 31 tests in 3 files.
  - HOST-G005 still needs the hired.video reference blueprint run. Its source configuration was unavailable in this checkout.
blocker: null
```

### WC-04 — Multi-service orchestration

```yaml roadmap
id: WC-04
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-02
  - WC-03
objective: Multi-service orchestration.
acceptance:
  - A reference application with frontend, API and database services starts from one manifest, and its services communicate only through the service graph.
  - The same multi-service reference application runs in both the browser and the IDE.
evidence:
  - The project preview fixture passes an effective frontend, API and PGlite graph to the runtime. The override replaces the API command, and its database dependency remains in the graph.
  - WebContainers offline full-stack test passed. React on Vite reached a PHP API backed by PGlite in dependency order.
  - 2026-12-01 the react-node starter with the postgres extra served /api/health from its React preview with storage=postgres. The browser probe called the frontend startInBrowser entry with the kit files. The launcher probe used the same generated manifest and the createLocalLauncher entry used by the VS Code extension. Both ran in Chromium on local HTTPS origins.
blocker: null
```

### WC-07 — Python and PHP runtime completion

```yaml roadmap
id: WC-07
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-02
objective: Python and PHP runtime completion.
acceptance:
  - Python and PHP reference applications run from the manifest in both the browser and the IDE, with a test per runtime.
  - A Python or PHP capability a host cannot provide (for example native extensions in the browser) fails explicitly with a named capability error.
evidence:
  - 2026-12-01 the react-fastapi and react-laravel manifests each returned their language from /api/health through a rendered Chromium preview on both the browser Run and VS Code launcher paths. The launcher regression cases are in qa-e2e/tests/webcontainer-manifest.spec.ts. Browser provider tests reject an unavailable Python package or PHP extension by name.
blocker: null
```

### WC-08 — .NET and Rust runtimes

```yaml roadmap
id: WC-08
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: .NET and Rust runtimes.
acceptance:
  - .NET and Rust reference applications run from the manifest on every host that supports them, with a test per runtime.
  - A host that cannot run .NET or Rust reports the capability as unsupported and fails explicitly rather than silently.
evidence:
  - Chromium reached the ASP.NET and Rust/WASI manifest applications through Browser Run and the IDE launcher. The ASP.NET browser probe loaded 319 distinct paths from the immutable 2026.11.30-bf7d037 preview bundle and observed dotnet at /api/health. The IDE probe used the packaged VSIX launcher and its offline bundle. The build verifies every file against the runtime manifest.
blocker: null
```

### WC-09 — Database and storage providers

```yaml roadmap
id: WC-09
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Database and storage providers.
acceptance:
  - Manifest-declared databases and storage are provisioned by a provider and reached by the API through the service graph.
  - Database and storage state survives a forced-termination recovery test using database-native persistence.
evidence:
  - PostgreSQL returned an acknowledged row after forced renderer termination. On both Browser Run and the installed IDE launcher the manifest API wrote a private S3 object, denied access to an undeclared bucket and recovered the original bytes after forced renderer termination. The pinned provider uses IndexedDB transactions for acknowledged writes.
blocker: null
```

### WC-10 — Redis and queue providers

```yaml roadmap
id: WC-10
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Redis and queue providers.
acceptance:
  - Manifest-declared Redis and queue resources are provisioned by a provider and reachable through the service graph.
  - Queued messages survive a forced-termination recovery test (durable message storage), and an unsupported provider fails explicitly.
evidence:
  - The pinned Valkey provider exposes authenticated Redis and Redis-backed queues through the service graph. Browser Run and IDE launcher Chromium tests waited for an acknowledged RPUSH, terminated the renderer and recovered the job with LPOP. Native queues and volatile Redis are rejected explicitly. Upstream compatibility tests exercised ioredis, redis-py and an RQ worker.
blocker: null
```

### WC-11 — Scheduled jobs and background workers

```yaml roadmap
id: WC-11
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Scheduled jobs and background workers.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Browser Run starts session-bound Node jobs on the runtime cron scheduler under a project/environment Web Lock. Each job uses the service identity, root and environment, and records its scheduled instant before dispatch. A Chromium case observed both a command job and an HTTP job reaching the declared service. Always-on scheduling requires another host. The IDE launcher explicitly declines job manifests.
blocker: null
```

### WC-12 — Environment lifecycle management

```yaml roadmap
id: WC-12
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-02
objective: Environment lifecycle management.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Browser start, replacement, revocation and expiry release runtime claims and reservations. Real Chromium IDE Stop and extension shutdown unloaded the guest. Reopening the project preserved the origin and recovered its acknowledged PostgreSQL row. Concurrent and stale handles are covered by lifecycle tests.
blocker: null
```

### WC-13 — State persistence and recovery

```yaml roadmap
id: WC-13
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-12
objective: State persistence and recovery.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Forced Chromium termination tests recovered journaled and snapshotted source, the ordered Studio transcript, agent checkpoint and event journal, recall memory, and content-addressed weights with the network disabled. Durable scratch recovered and ephemeral scratch and session credential writes were excluded. Acknowledged PostgreSQL, S3 and Redis writes survived. The scheduler retained both command and HTTP cursors after a crash, skipped their previously executed minute and ran both on the next tick. Reopened services re-established their connections and stale owners lost their leases.
blocker: null
```

### WC-14 — Nested execution environments

```yaml roadmap
id: WC-14
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Nested execution environments.
acceptance:
  - A child environment starts from an authorized child manifest and uses independent files, workers, routing and resource accounting.
  - Parent budget, nesting depth and capability ceilings are enforced. Child cleanup also runs when the parent terminates.
evidence:
  - The browser validates child manifests, permitted roots, aggregate reservations and depth before starting a fresh runtime per child. Chromium verified separate preview origins, file visibility and parent-driven cleanup. The IDE refuses children and managed reservations before launch.
blocker: null
```

**Design.** Drive the existing child runtime registry through a parent-owned lease and policy intersection. Use the normal environment teardown path and attach source mounts with scoped handles.

### WC-15 — Runtime observability

```yaml roadmap
id: WC-15
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Runtime observability.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Browser sessions and project runtime tools expose active service, database and training counts and application-scoped security events. Focused session and tool tests passed. The packaged VS Code launcher reports active processes, ports and Shield events. Its Chromium Copy diagnostics case passed.
blocker: null
```

### WC-16 — Cross-host execution portability

```yaml roadmap
id: WC-16
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Cross-host execution portability.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - The same registry manifest runs through Browser Run and the IDE launcher in Chromium for React/Node/Postgres. Both entry points also served manifests for FastAPI, Laravel, prebuilt WASI Rust and .NET. The .NET cases used the repaired bundle. The combined host suite ran on GitHub Actions.
blocker: null
```

### WC-17 — Starter kit registry

```yaml roadmap
id: WC-17
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Starter kit registry.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - 2026-12-01 Chromium ran the registry's React/Node/Postgres, React/FastAPI and React/Laravel kits through manifest-declared ingress. The .NET kit returned a live API health response with a rebuilt runtime bundle. Chromium also served Angular/Node and Vue/Node through manifest ingress, completing the six named registry kits. All picker entries now pass the shared parser and the extension detection contract (58 tests).
blocker: null
```

### WC-18 — Resource scheduling and quotas

```yaml roadmap
id: WC-18
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-12
objective: Resource scheduling and quotas.
design: Reserve declared CPU, memory, time and persistent storage at admission and reconcile leases after termination.
acceptance:
  - Show a request at quota is admitted, a concurrent excess request is denied, and a recovered lease releases or restores the same reservation exactly once.
evidence:
  - The tenant-scoped reservation API and database migration reserve declared CPU, memory, storage and time. The PGlite suite reopened the database after termination and exercised admission at quota, concurrent over-capacity denial and fenced recovery. Browser client tests exercised heartbeat, expiry and release.
blocker: null
```

### WC-19 — Multi-tenant runtime virtualization

```yaml roadmap
id: WC-19
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Multi-tenant runtime virtualization.
design: Place tenant environments behind distinct runtime identities and scoped state and network bindings while sharing scheduler capacity.
acceptance:
  - Co-locate synthetic tenants on one scheduler. Verify denied access across identities, noisy-neighbor quotas and zero lost acknowledged writes after one tenant restarts.
evidence:
  - 2026-12-01 switching project mounts clears installed dependencies along with source files. Shell and instant-preview tests verify same-project reuse and shell coverage verifies cross-project cleanup. Tenant-scoped database leases now fence stale owners. Changing projects disposes the browser runtime and rebinds the relay. A Chromium test ran two project runtimes in one browser context, crashed one renderer and confirmed acknowledged rows persisted while the other project kept writing. A combined Chromium case admitted both synthetic tenants against the same PostgreSQL scheduler, refused an excess reservation and a cross-tenant lease transfer, then fenced the original owner when the crashed project resumed. The neighboring project acknowledged another write during recovery.
blocker: null
```

### WC-20 — AI training and inference services

```yaml roadmap
id: WC-20
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: AI training and inference services.
acceptance:
  - A browser manifest admits a local inference service and a bounded training service, exposing only the declared host model and storage resources.
  - A reference training job saves a checkpoint and reloads its adapter for inference. Stop or quota exhaustion releases the slot and leaves a recoverable checkpoint.
evidence:
  - The browser LoRA trainer passed 12 tests. The run-target and live preview suites passed 182 tests in 11 files, including registering the Python training provider. Chromium trained a PEFT adapter in a manifest-declared Python service, read it from IndexedDB and generated a token with the restored weights. Stop and checkpoint quota exhaustion each preserved the last good adapter. A further Chromium case served local inference via the manifest-declared backend, rejected an unlisted model and verified that a sibling without the grant received no model address.
blocker: null
```

**Design.** Use the current app runtime providers, training channel and host model relay with manifest admission and scoped capabilities. Bind checkpoints to environment and model revision.

### AE-09 — Independent agent review

```yaml roadmap
id: AE-09
program: autonomous-execution
priority: P0
status: done
arc: make
source: PRD-37
dependencies:
  - AE-03
objective: Independent agent review.
acceptance:
  - The reviewer identity must differ from every author identity; a self-review holds the ship.
  - Identities compare trimmed and case-insensitive, so a case or space variant of an author is still the author. An empty or whitespace-only reviewer is refused.
  - The review is bound to the hash of the exact diff it read.
  - A review of an earlier revision is stale and refused; a fresh review of the current diff clears it.
evidence:
  - 2026-12-01 the ship review gate (`reviewGate`, packages/run-guards/src/evidence/gates.ts) enforces all four. It reads identities through one `reviewerIdentity` helper. The new `independentReview.test.ts` hashes real diff text with the shared `contentHash` and passed 9 tests in 1 file. With the existing `gates.test.ts` and `ledger.test.ts`, 58 tests passed in 3 files.
blocker: null
```

### AE-19 — Human approval and steering

```yaml roadmap
id: AE-19
program: autonomous-execution
priority: P0
status: done
arc: make
source: PRD-37
dependencies:
  - AE-08
objective: Human approval and steering.
acceptance:
  - A run the approval gate refuses is held rather than dispatched, and the hold appears on the ticket ledger as `autorun_awaiting_approval`.
  - Approving through the existing `PATCH /api/approvals/:id` resumes the held run only for a MANAGER+ session holding `approval:approve`. The decider's user and role come from the authenticated session, so a body claiming `role`, `userId` or `isManager` changes nothing. Answering a run question steers the paused run exactly once.
  - Every approve or reject of a ticket's run gate is recorded on that ticket's ledger as `autorun_approval_decided`, naming the human decider, their role and the run the approval resumed.
evidence:
  - 2026-12-01 the new `approvalGateResume.test.ts` (route level, forged-body developer refused, manager resume, rejection) and `executionEvidence.ledger.test.ts` (hold and human release on the ledger) passed 7 tests in 2 files.
  - The surrounding wave passed 95 tests in 9 files, including `assignDispatchRun.integration.test.ts` (the gate holds instead of dispatching), `runDispatchAuthz.test.ts` (MANAGER gate), `decideApproval.test.ts` (an answered question resumes once; a losing concurrent decide does nothing) and `ticketLifecycleLedger.test.ts`. The frontend `TicketLifecyclePanel.test.tsx` passed 11 tests in 1 file.
  - The decision writer is `recordApprovalDecisionEvidence` (api/src/application/activity/executionEvidence.ts), called from `decideApproval`. It writes through the single tool-audit writer.
blocker: null
```

### REL-01 — Capture current benchmarks and test results

```yaml roadmap
id: REL-01
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies: []
objective: Capture current benchmarks and test results.
acceptance:
  - `docs/roadmap/BASELINE-<date>.md` records pass/fail and duration for every workspace test suite.
evidence:
  - `docs/roadmap/BASELINE-2026-11-30.md` (api, frontend, brain-embedded and every package with a `test` script)
  - Benchmark capture is deprioritized by the operator; only test results are in scope
blocker: null
```

### REL-02 — Fix failing frontend unit tests

```yaml roadmap
id: REL-02
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Fix failing frontend unit tests.
acceptance:
  - A lockfile install resolves every declared frontend dependency and required source-package subpath in both the frontend test runner and the CI frontend test job.
  - `npm test` in `frontend` exits 0 locally. In CI the frontend guards and all shards of the same Vitest suite exit 0. Record the file and test counts and the CI run link.
evidence:
  - Historical 2026-11-30 baseline: 227 of 848 files and 24 tests failed (`BASELINE-2026-11-30.md`). Current frontend dependencies include the locked memory and engine exports for `./tokens`, `./idb` and `./device`, and the shared MCP SDK is installed.
  - Focused Vitest verified the embedded canvas auth boundary, Shield reason copy, catalog validation and the retired workflow redirect exclusion (4 files, 149 passed). The generated Open Graph cards passed both assertions.
  - Eight corrected fixtures passed 49 assertions. The ratchet fixture passed all 6 assertions on Node 24 after the pure baseline functions moved out of the CLI entry point.
  - Frontend `npm test` on Node 26 passed all 30 guards, then passed 843/853 test files and 7,505/7,527 tests with one teardown error. This run began before the fixture repairs. The repaired modality fixture passed all 10 tests, the knowledge surface passed all 9, and the selected canvas and auth regressions passed all 3. The quota and setup suites passed 13 tests each on Node 24 and Node 26.
  - The first full Node 24 run passed 852/854 files and 7,540/7,542 tests with zero teardown errors. Its two remaining fixtures, token renewal and visitor journey, subsequently passed all 24 focused assertions on Node 24.
  - Final local `npm test` on Node 24.22.3 exited 0 with 30/30 guards, 854/854 files and 7,542/7,542 tests passing. Vitest logged a worker shutdown warning for `evermindEngineGraph.test.ts` and reported no test or process errors.
  - Four release workflow matrix legs now run the full Vitest suite in shards. The four frontend specs implicated in release 46563049943 subsequently passed 37 tests locally in UTC after the calendar and fixture fixes. At 40e78ae2d all four frontend Vitest shards exited successfully, covering 854 files with 7,550 tests passed and 2 skipped. All 30 frontend guards passed. The combined job failed in its separate package tests. See [release run 46569867671](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46569867671).
blocker: null
```

### REL-03 — Run `qa-e2e` in CI

```yaml roadmap
id: REL-03
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Run `qa-e2e` in CI.
acceptance:
  - Run the advisory qa-e2e workflow after a successful frontend deployment on main. Require a successful Playwright job and record pass and skip counts.
  - When Playwright fails, retain its red job, summary warning and report artifact while allowing the completed release to stand. When no frontend deploy succeeds, skip Playwright.
evidence:
  - [QA run 45835093207](https://github.com/SeanHogg/Builderforce.ai/actions/runs/45835093207) exercised Playwright after deployment. The job recorded 3 passed, 27 failed and 1 skipped. GitHub reports workflow success because the job is advisory.
  - [QA run 46422979993](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46422979993) skipped Playwright after the release skipped frontend deployment.
  - The Studio spec type-checks and Playwright discovers 10 cases locally.
  - [December 8 QA job](https://github.com/SeanHogg/Builderforce.ai/actions/runs/48014622548/job/147300634713) passed credential preflight and installation. Tenant selection returned HTTP 428 (required terms v2.2.0, accepted v2.1.0). The job failed before Playwright started, so no tests ran and no report was produced.
  - [Retry job](https://github.com/SeanHogg/Builderforce.ai/actions/runs/48016107959/job/147305502769) again returned HTTP 428 during tenant selection, with accepted v2.1.0 and required v2.2.0. No Playwright tests ran. The job uses the identity configured by the repository secret BF_QA_EMAIL.
  - [Manual workflow validation at afc3007c3](https://github.com/SeanHogg/Builderforce.ai/actions/runs/48018816076/job/147314520512) logged the authenticated account ID, failed the setup step on HTTP 428 and marked Playwright skipped. The overall manual run failed. Separately, all three deployed smoke routes passed locally with the authorized workspace account.
  - Live runs [52939847112](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52939847112) (72 passed, 2 flaky, 1 skipped) and [52942898351](https://github.com/SeanHogg/Builderforce.ai/actions/runs/52942898351) (73 passed, 1 flaky, 1 skipped) succeeded on 2026-12-31. The second tested one deployed version (4cdf64921) from start to end. The skipped test needs a prepared on-device model.
blocker: null
```

### REL-04 — Eliminate swallowed CI failures

```yaml roadmap
id: REL-04
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Eliminate swallowed CI failures.
acceptance:
  - No step in `release.yml` or `builderforce-agent.yml` turns a failure into success without a stated reason.
  - `qa-e2e`'s `ci` script exits with Playwright's status after reporting.
evidence:
  - `qa-e2e/package.json` `ci` script
  - Audit comments (`fail-open by design`) at each remaining `|| true` / `continue-on-error`
  - `publish-extension` Open VSX step fails only on a missing secret, a failed publish or an unreachable registry; an existing version, including one accepted but inactive or pending review, is a no-op with a warning (REL-G003)
  - `publish-extension` VS Marketplace step treats only `vX already exists` as a no-op; any other publish failure fails the job
blocker: null
```

### REL-05 — Fix Worker bundle size

```yaml roadmap
id: REL-05
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-01
objective: Fix Worker bundle size.
acceptance:
  - Linux CI completes frontend cf-build and check-worker-size records a compressed bundle at or below 90% of the Worker limit.
evidence:
  - [Release 46420401350, Build frontend](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46420401350/job/141854215104) completed cf-build. One Worker size check passed at 8.90 MiB compressed across 393 modules, 89.0% of the 10.00 MiB limit.
blocker: null
```

### REL-06 — Enforce release dependency ordering

```yaml roadmap
id: REL-06
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies:
  - REL-04
objective: Enforce release dependency ordering.
acceptance:
  - In a main release that exercises all paths, db:migrate exits successfully before deploy:worker starts, Deploy API completes before Deploy frontend starts, and Package VS Code extension completes before Publish VS Code extension starts. Record job outcomes and timing.
evidence:
  - [Release 45832497238](https://github.com/SeanHogg/Builderforce.ai/actions/runs/45832497238) passed all four package, publish and deploy jobs, verifying three order checks. The API log starts db:migrate at 13:53:59Z and deploy:worker at 13:54:01Z on 2026-11-26. Deploy API completed at 14:01:42Z before Deploy frontend started at 14:02:05Z. Package VS Code extension completed at 13:52:13Z before Publish VS Code extension started at 13:52:15Z.
  - The later 2026-11-30 version-bump release 46420401350 skipped the deployments and VS Code publish after failing verification. Rerun the evidence check when the current versions ship.
blocker: null
```

### REL-07 — Verify VSIX packaging and publishing

```yaml roadmap
id: REL-07
program: reliability-release
priority: P0
status: done
arc: other
source: PRD-45
dependencies: []
objective: Verify VSIX packaging and publishing.
acceptance:
  - Meets the program definition of done in this file.
  - Open VSX and Marketplace publishes fail the job on any error except an already-published version.
evidence:
  - The release workflow packages the verified VSIX. Both registry steps propagate publish failures and recognize an existing version. REL-06 records a successful package and publish run, and the December 8 WC-G015 record identifies the shipped VSIX.
blocker: null
```

### AI-01 — Real browser WebGPU inference acceptance

```yaml roadmap
id: AI-01
program: local-ai-runtime
priority: P0
status: done
arc: make
source: PRD-05
dependencies: []
objective: Real browser WebGPU inference acceptance.
acceptance:
  - A supported Chromium profile acquires a real WebGPU adapter and streams an answer from pinned local model weights with inference networking disabled after download.
  - Capture adapter, model digest, time to first token, throughput and peak resident memory in the run artifact. A browser without WebGPU receives the documented CPU option or a capability error.
evidence:
  - Chromium 156 on AMD RDNA-2 streamed eight chunks offline from digest-verified Bonsai weights. The no-GPU control returned webgpu_unavailable and offered CPU. Timing, memory, protocol and model revision are in docs/roadmap/evidence/ai-01-webgpu-2026-11-30.json.
blocker: null
```

**Design.** Drive the production browser engine via a browser harness with existing local model setup. Assert device selection and instrument lifecycle stages separately from download.

### AI-08 — Prefix and semantic caching

```yaml roadmap
id: AI-08
program: local-ai-runtime
priority: P1
status: done
arc: make
source: PRD-05
dependencies: []
objective: Prefix and semantic caching.
acceptance:
  - The gateway marks the stable prompt prefix on supported providers and respects caller-managed cache markers. It keeps per-turn context out of that prefix.
  - An eligible paraphrase is served before model dispatch and reported as a response-cache hit. Requests with a different tenant, principal, project, authorization role, model tier, embedding revision, stable instruction prefix or knowledge revision cannot reuse the hit.
  - Misses and stale entries continue through normal inference and accounting. Both semantic and exact cache records carry expiry.
evidence:
  - The gateway semantic cache, semantic chat cache, prompt caching, and proxy completion cache suites passed 44 tests in 4 files. Coverage includes stable prefix placement, scoped and fresh semantic hits before dispatch, expiration and fallback.
blocker: null
```

**Design.** Keep a provider-owned exact prefix key and a scoped semantic lookup in the existing cache layer. Tie semantic hits to model, policy and context revision and track hit quality.

### AI-09 — Context compression

```yaml roadmap
id: AI-09
program: local-ai-runtime
priority: P1
status: done
arc: make
source: PRD-05
dependencies: []
objective: Context compression.
acceptance:
  - A long task fits its context budget after compression while preserving quoted requirements, evidence pointers and unresolved blockers on a held-out fixture.
  - A compression failure preserves the original transcript and returns a typed budget outcome where the request still exceeds limits.
evidence:
  - All 86 shared compaction tests in 10 files passed. A held-out 20-round investigation fit a 2,000-token budget with the quoted brief, evidence reference and pending approval intact. An oversized protected request returned the original rows and a typed budget outcome through the shared hook.
blocker: null
```

**Design.** Reuse the existing context compaction pipeline with durable source references, token counts and explicit protected facts. Validate the compressed transcript before replacement.

### COM-10 — Evidence-backed marketing claims

```yaml roadmap
id: COM-10
program: commercialization
priority: P0
status: done
arc: reach
source: PRD-18
dependencies: []
objective: Evidence-backed marketing claims.
design: Check comparison catalogs against dated primary-source records keyed by localization path. Enforce source URL, unique ownership and a maximum review window in the release guard.
acceptance:
  - Run the release guard across every supported locale. A fixture with a canonical HTTPS source and current review date passes, and missing, malformed, expired and duplicate records each fail.
evidence:
  - Five CLI fixture tests passed for current, missing, malformed, expired and duplicate facts. The release guard passed against 3,120 vendor strings across five live catalogs. The guard enforces source record structure, and source review remains a reviewer responsibility.
blocker: null
```

## Engineering program entries, December 10 2026

These entries were accepted on 2026-12-10. UX-01 stays in progress until its 360px and both-theme check is recorded.

### UX-03 — Application service topology

```yaml roadmap
id: UX-03
program: execution-experience
priority: P0
status: done
arc: measure
source: PRD-21
dependencies: []
objective: Application service topology.
acceptance:
  - The Environments panel shows the manifest's services as a layered graph from topologyLayout (start order, dependsOn edges, ports) with live state on each node.
  - A failed or queued service shows why (lastError, or the dependency it waits on); selecting a node opens its logs.
  - The graph has a keyboard-operable list equivalent and respects reduced motion.
evidence:
  - `frontend/src/components/environments/TopologyTab.tsx` draws the layers, `dependsOn` edges, ports and live state; a failed or queued node shows its `lastError` or the dependency it waits on as a visible line (full text in its title) and in its accessible name.
  - `frontend/src/components/environments/EnvironmentsPanel.test.tsx` (topology tests: node state, Enter opens the node's logs, the visible reason on failed and queued nodes, the start-order keyboard list) and `frontend/src/lib/environments/topologyGeometry.test.ts`; reduced motion in `environments.module.css`.
  - 2026-12-10: `npx vitest run src/components/environments src/lib/environments src/lib/diagnosticsCapture.test.ts src/i18n/messages.test.ts` passed 22 files / 243 tests; `npm run typecheck` exit 0.
blocker: null
```

### UX-04 — Environment logs and diagnostics

```yaml roadmap
id: UX-04
program: execution-experience
priority: P0
status: done
arc: measure
source: PRD-21
dependencies: []
objective: Environment logs and diagnostics.
acceptance:
  - A merged, filterable (service, source, text search) log view over ApplicationRuntime.logs() in web and the launcher page.
  - Copy diagnostics on an environment produces one report from the shared diagnosticsReport builder, including service states, last lines, ServiceErrors, preview errors and build/check failures; the launcher's and frontend's separate report builders are deleted.
  - The VSIX passes onLog/onError to createLocalLauncher and shows them in an Output channel.
evidence:
  - Web: `frontend/src/components/environments/LogsTab.tsx` (merged log, filtered by service, source and text). Launcher: `builderforce-webcontainers/packages/browser/src/launcher/page/view/logPanel.ts` (`filterLogLines`).
  - One report builder: `@builderforce/diagnostics-report`; the launcher only adds its own sections (`launcher/page/diagnosticsReport.ts`), and the frontend shim `lib/diagnosticsReport.ts` was deleted on 2026-12-10.
  - VSIX Output channel: `clients/vscode/src/composerCommands/host.ts`, `launcherDiagnostics.ts`.
  - 2026-12-10: the frontend run above (22 files / 243 tests, typecheck exit 0) and the launcher tests `launcherDom`, `environmentView`, `serviceCardStart` (3 files / 31 tests, typecheck exit 0).
blocker: null
```

## Release publishing and completed operator actions

- `REL-G003` **Resolved (2026-11-25): VS Code release job goes green without publishing.** The Open VSX step now fails on a missing `OVSX_PAT` and on any publish error; only a version Open VSX already lists is a no-op. The Marketplace publish uses OIDC and needs no `VSCE_PAT`.

| Action | Related entries | Recorded completion |
|---|---|---|
| Add `BF_QA_EMAIL` and `BF_QA_PASSWORD` as **repository** secrets (Settings → Secrets and variables → Actions; `qa-e2e` has no `environment:`, so environment secrets are not visible to it), using a dedicated least-privilege QA account. Host confirmed: `https://builderforce.ai` (operator, 2026-11-25) | `REL-03` (without them the `qa-e2e` job goes red; it is advisory and does not fail the release) | Done (2026-11-25) |
| Provide `OVSX_PAT` (the Marketplace uses OIDC; `VSCE_PAT` is not needed) | `REL-G003`, `REL-07` | Done (2026-11-25) |

## Agent pipeline map findings

| Former finding | Current evidence |
| --- | --- |
| Participant owns its run and is labeled web | `clients/vscode/src/participantRun.ts` calls host.start; host supplies vscode. nativeBrainRun.ts and its prompt builder are gone. |
| VSIX children skip the gate | brainRunHostPorts.ts binds startThrough; brainRunHost.ts uses it for children. |
| Adapters call runAgent and replace module sets | They now call `packages/agent-run/src/openRun.ts`, which owns factory composition. Brain now supplies history ports and preflight facts; no hook replacement remains. |
| Full/quick algorithm exists only in Brain | It now lives in `packages/agent-run/src/route/routeRun.ts`; Brain runRoute.ts supplies facts and retains one decision. Configuration parity remains open. |
| startRun directly duplicates deterministic finish | deterministicFinish.ts exposes closeOutPort; openRun invokes it before the finish gate or for unfinished-settlement upkeep. startRun records the outcome. A refused finish may cause another legitimate attempt. |
| Four editor prompt assembly layers | `brain-embedded/src/runStore/openingSections.ts` renders opening data, followed by Brain directives. Former useChatSystemPrompt, host runPreamble, and participant prompt files are gone. |
| Legacy child standing instructions are independently implemented | `agent-runtime/src/agents/subagent-prompt.ts` calls shared subagentSystemPrompt and adds session context. The gateway validates the caller's session before invoking shared admission. |
| Kernel header names the wrong caller | `packages/agent-loop/src/loop.ts` now names openRun → runAgent correctly. |

## WebContainer implementation awaiting deployed verification

WC-02, WC-05 and WC-06 have passing local browser and IDE checks for shared manifest parsing, service routing and live preview. All 20 WC entries therefore have recorded implementation evidence, and 17 of 20 meet their full acceptance criteria. The three deployed scope and ingress checks remain with the [open WC entries](docs/roadmap/01-WEBCONTAINERS.md#entries) until SEC-03 is verified.

## Documents service implementation

`documents/src/index.ts` registers render, watermark, extract and health. The shared contract and writers live in `packages/document-contract` and `packages/documents`. API callers use `DocumentsPort` and the service-binding client. The binding is declared in `api/wrangler.toml`, the launch manifest orders the sibling services, and the release workflow deploys Documents before the API. The focused Worker suite passed 21 tests on December 8. All six API import-boundary checks passed after the suite began sharing one import-graph snapshot. Coverage includes direct imports, transitive imports and the positive control through the document extractor. The [service spec](docs/specs/documents-service.md) tracks remaining verification.

### Original design rationale

The api Worker bundles every document library on every request path:

| Library | Source bytes | Used by |
|---|---|---|
| unpdf (pdf.js) | 1.7 MB | PDF text extraction (`@builderforce/agent-tools/documents` → `resumeExtract.ts`, knowledge uploads) |
| pdf-lib (+ fonts, upng) | ~1.0 MB | `security/documentWatermark.ts` (data-room watermarking) |
| pptxgenjs (+ jszip) | ~0.7 MB | `office/pptxPresentation.ts` → deck render, slides export, RFP branding |
| in-house writers | ~90 KB | `office/{docx,pdf,xlsx}Writer.ts`, `slidesRenderer.ts`, `docxSourceWriter.ts`, `markdownBlocks.ts`, `pdfFonts.ts` |

About 3.5 MB of the api bundle is serving a few low-frequency routes. It also caused a blocker: pdf.js contains a 4,328-term comma expression that overflows esbuild-wasm's stack in the in-browser launch.

### Service contract

```
api (Worker)                              documents (Worker, new)
  application/documents/DocumentsPort.ts    src/index.ts         (Hono, 4 routes)
  infrastructure/documents/                 depends on packages/documents
    serviceBindingDocumentsClient.ts
  env.DOCUMENTS (service binding) ───────►  POST /render     {format, markdown|slides|rows, theme} → bytes
                                            POST /watermark  {bytes, mime, label} → bytes
                                            POST /extract    {bytes, mime} → {text, pages, ...}
                                            GET  /health

packages/documents (new, source-only)       ONE owner of document code:
  render/  ← moved from api/src/application/office/*
  watermark/ ← moved from api/src/application/security/documentWatermark.ts
  extract/ ← re-exports @builderforce/agent-tools/documents (no copy)
packages/document-contract (new)            request/response types + zod schemas, shared by api and documents
```

### Rules
- **One owner.** The writer code moves out of `api/src/application/office`. It is not copied, and the api is left with no copy (consolidate = extract + delete). The extraction code stays in `agent-tools`, its existing owner. The documents Worker hosts that code; it does not fork it.
- **One port.** Every api caller goes through `DocumentsPort`:
  - `exportRoutes.ts`
  - `invoicePdf.ts`
  - `rfpBranding.ts`
  - `deck/render/GenerativeRenderer.ts`
  - `slidesRenderer` users
  - `dataRoomSharing.ts`
  - `exportSource.ts`
  - `capitalizationReport.ts`
  - `resumeExtract.ts`
  - `knowledge/documentText.ts`

  The api ends up importing none of unpdf, pdf-lib, pptxgenjs or jszip.
- **Transport.** A Cloudflare service binding (`[[services]] binding = "DOCUMENTS"`): no public endpoint, no auth hop, and requests are free within the account. Payloads are binary bodies plus a JSON header (`x-document-request`), not base64.
- **Errors.** The domain errors keep their meaning across the wire, for example `WatermarkError` and `DocxSourceUnusableError`. They travel as `{code, message}` with a 4xx status, and the port rethrows the same error class.
- **Limits.** The existing caps (`MAX_XLSX_ROWS`/`MAX_XLSX_COLUMNS`, upload size) are enforced in the documents Worker and declared in the contract.

### WebContainer (`/launch`)
- `.builderforce/builderforce.json` gains a `documents` service (`runtime: workers`, `root: /documents`, readiness `/health`). `api` gets `dependsOn: ["documents"]`.
- **Runtime feature (builderforce-webcontainers):** the workers runtime reads `[[services]]` from the wrangler config and binds `env.<BINDING>` to a `Fetcher` that routes to the manifest service with that Worker name. Today service bindings are unset (`wranglerConfig.ts:4`). Real projects use them, so this is a general runtime capability rather than a one-off fix for this app.

### Deploy
`documents/wrangler.toml` defines a new Worker, `builderforce-documents`. The api's `wrangler.toml` binds to it. CI deploys documents before the api, so the binding target exists when the api goes live.

### Specified tests
- `packages/documents`: the existing `officeExport.test.ts`, `pdfWriter.test.ts` and `documentWatermark.test.ts` move with their code and run unchanged.
- `document-contract`: schema round-trip unit tests.
- api: port-contract tests with a fake binding, one per error code. Add a `regression:` test that the api bundle no longer imports unpdf, pdf-lib or pptxgenjs, via a static import scan.
- Runtime: a unit test for service-binding routing, plus a `regression:` test that `env.DOCUMENTS.fetch()` reaches the sibling service.

## Measure implementation evidence

| ID | Feature / task | Spec § | Status | Evidence (file paths) |
|---|---|---|---|---|
| P25-01 | Vertical presets carry their §5.3 KPI tiles (saas, ai_ml, fintech, medtech, biotech and the rest) | §5.3 | Complete | `api/src/application/dashboards/dashboardPresets.ts`, `dashboardPresets.test.ts` |
| P25-02 | LTV tranches: `computeLtvTranches`, `customerEconomics` port, `GET /api/dashboards/ltv-tranches`, `growth.ltv-tranches` widget | §5.4, §25a.3 B3 | Complete | `api/src/application/dashboards/ltvTranches.ts` (+test), `api/src/application/finance/customerEconomics.ts` (+test), `api/src/presentation/routes/dashboardsRoutes.ts` |
| P25-03 | `marketSize` canvas kind with TAM/SAM/SOM derive, deck `dataSources.ts` binding | §5.5, §6.3, §25a.4 C2 | Complete | `packages/creation-canvas-contract/src/marketSize.ts` (+test), `objectKinds.ts`, `api/src/application/deck/dataSources.ts` |
| P25-04 | Metric keys `growth.*`, `ai.*` and vertical families (`clinical`, `payments`, `climate`, `hardware`, `security`, `market`) in the registry; `growth.*` is declared-only via `custom_kpis` (`latestDeclaredValue`) with derived cacPayback / ltv / ltvCac | §6.2, §25a.3 B2 | Complete | `api/src/application/dashboards/{growthMetrics,aiMetrics,declaredKpi,declaredStageKpi,clinicalMetrics,paymentsMetrics,climateMetrics,hardwareMetrics,securityMetrics,marketMetrics}.ts`, `verticalMetrics.test.ts`, `metricRegistry.ts` |
| P25-05 | Vertical widget modules and `StageBar`, ids in `COMPOSABLE_WIDGET_IDS` | §6.2, §25a.3 B5, §25a.5 | Complete | `frontend/src/components/insights/widgets/{saasWidgets,aiWidgets,verticalWidgets,verticalTiles,StageBar}.tsx`, `api/src/application/dashboards/widgetIds.ts` |
| P25-06 | Exit waterfall (`computeWaterfall`), `exitScenario` kind, `equity.exitPayoutAt`, waterfall routes | §6.3, §25a.4 C1 | Complete | `api/src/application/finance/exitWaterfall.ts` (+test), `exitWaterfallService.ts`, `api/src/application/dashboards/exitMetrics.ts` (+test), `objectKinds.ts` |
| P25-07 | B1 MRR-economics producer rollup (MRR, new/expansion/contraction/churned MRR, customers, COGS, S&M, inference spend) with fact names that do not collide with marketing `growth.leads/conversions/spend` | §6.2, §7 B, §25a.3 B1 | Complete | Evidence: `kernel/rollups/revenueEconomics.ts` (spread into `REVENUE_ROLLUP`) emits `revenue.mrr/newMrr/expansionMrr/contractionMrr/churnedMrr/customers/customersLost`; `growthMetrics.ts` derives NRR/GRR/logo churn when undeclared (COGS/S&M/inference spend remain declared) |
| P25-08 | B4 benchmark seeds for `saas` and `ai_ml` (sourced rows; `ON CONFLICT DO NOTHING`) plus `BENCHMARK_METRICS` growth keys and `benchmarkLiveValues.ts` extraction | §6.5, §25a.3 B4 | Complete | Evidence: `migrations/1359_measure_growth_benchmark_seeds.sql`, `insights/benchmarkLiveValues.ts`, growth keys in `BENCHMARK_METRICS` (source names are seed figures to verify before ship) |
| P25-09 | Slice D benchmark seeds for the other eight verticals (sourced rows only; no band, no rows) | §6.5, §25a.5 | Complete | Evidence: `api/migrations/1363_measure_cybersecurity_benchmark_seeds.sql` seeds cybersecurity `nrr_pct` and `burn_multiple` (the only §5.3 metrics with two sourced anchors; a lone anchor cannot rank). fintech, healthtech, medtech, biotech, climate_energy, hardware_robotics and marketplace get no rows ("no band, no rows") and stay `cohortSeeded: false` |
| P25-10 | FinanceLens reads the installed preset dashboard | §6.6 | Complete | Evidence: `FinanceLens.tsx` renders `FinanceDashboardView` (installed preset, pin control, Marketplace empty state) under `fin.verticalDashboard` in all five catalogs |
| P25-11 | `toPublicProfile` carries the benchmark rating (elite/high/medium/low, never numbers) | §6.6 | Complete | `api/src/application/investor/startupDirectory.ts`, `frontend/src/lib/startupDirectory.ts` |
| P25-12 | `companies.sector` validated through `isStartupSector` | §8 | Complete | `api/src/application/investor/companyWorkspace.ts` (`createCompany` uses `sectorFromInput`) |
| P25-13 | Release notes (category `new`) for slices B, C and D | §7 ship rule, §25a.0 | Complete | Evidence: `migrations/1360_release_note_measure_saas_ai_dashboards.sql`, `1361_release_note_exit_waterfall_market_size.sql`, `1362_release_note_vertical_milestone_dashboards.sql` |
| OUT-01 | `costPerDelivery` producer: attach the authoritative run cost (`llm_usage_log.cost_usd_millicents`) to delivery outcomes | Metric definitions — Cost per delivered outcome | Complete | Evidence: `POST /:id/outcomes` in `creationSessionRoutes.ts` attaches `readDeliveryCostMillicents` on succeeded delivery actions; `proof.build` already did; `prescription.verify` has no run to attribute |
| OUT-02 | Presentation export of the sales brief (slides / PDF) | Instrumentation rollout | Complete | Evidence: `frontend/src/lib/outcomeSalesBriefExport.ts` renders a self-contained 16:9 HTML deck with `@page` rules; `OutcomeMetricsPanel.tsx` offers Markdown, HTML and Print (browser Save as PDF) exports, each content-free with definition version, denominator, window, freshness and suppressed-segment stamps |

## ✅ RESOLVED 2026-12-08 — WC-G015: `/launch` of Builderforce.ai renders `/` (Babel async lowering, host-vouched framing, router deadlines)

`WC-G015` **`/launch` of Builderforce.ai: Next answers `/` with its 404 page on webcontainers 2026.11.50 (builderforce-webcontainers).** The `web` readiness request for `/` makes Next compile `/_not-found`, which only happens after a 404 (`base-server.js` `renderErrorToResponseImpl`), so readiness never passes and every restart fails the same way. The same app and config compiled `/` on 2026.11.48. A one-page Next 15 app passes on 11.50 (validation `07-frameworks` "next dev (Next 15) serves its first page"), and the `/starter-kit react-node` launch renders. Diagnosed (2026-12-06):
  - **With `BFWC_ASYNC_CONTEXT_SWC` removed from `web.env`**, Next routes `/` correctly but renders a 500: "Invariant: Expected workUnitAsyncStorage to have a store". That is native `await` dropping the `AsyncLocalStorage` frame.
  - **With the setting on** (commit `80828345b`), the SWC async lowering (`core/src/node/asyncLowering.ts`) restores the frame but breaks Next's routing, so `/` gets the 404.
  - **Root cause, reproduced under plain Node with a minimal Next 15 app:** an SWC bug in `transform-async-to-generator`, present in the latest version 1.16.30. An async arrow that uses `super` loses its return value. Next's `next-dev-server.js` `handleRequest` wraps `super.handleRequest` in exactly such an arrow, so the result is `undefined` and Next falls through to its 404. Babel 8 lowers the same code correctly.

  Fixed in builderforce-webcontainers 2026.11.51, proven by a local `/launch` (2026-12-07):
  - all services running with 0 restarts;
  - `/gateway/health` 200 and `/` 200, rendered in the launcher preview ("Any idea into real.") in 423 s.

  Three fixes:
  1. **Babel lowering.** `web.env` sets `BFWC_ASYNC_CONTEXT_LOWERING=@babel/standalone`. The upstream SWC fix is swc-project/swc#12883.
  2. **Framing.** Next's `X-Frame-Options: SAMEORIGIN` / `frame-ancestors 'self'` blanked the preview. The service worker now replaces an app's framing controls with the host's `frame-ancestors`, vouched through `ancestors` on `sw.js` and checked by the API gate in `previewOriginHeaders.ts`.
  3. **Router.** The service-worker router dropped the page's port after 30 s while Next compiled `/` (about 3.5 min). Requests are now acknowledged and get 290 s.

  Local `/launch` already gets the fix, because 2026.11.51 is npm `latest`. The api, frontend and studio pins and their lockfiles moved to 2026.11.51 (2026-12-07). This is safe because `release.yml` runs Deploy frontend only after Deploy API, so the gate that accepts `ancestors` ships first.

  Shipped everywhere (2026-12-08): api, frontend and studio, then the VS Code extension, moved to builderforce-webcontainers 2026.11.53. Release run 47941894235 deployed the API gate that accepts `ancestors`. VSIX 2026.11.253 ships the new launcher. Versions 2026.11.251 and 2026.11.252 had been built before the pin bumps, and Release skips a VSIX whose version the Marketplace already holds.

## ✅ RESOLVED 2026-12-07 — Zero-cost platform: audit gaps closed ([spec](docs/specs/zero-cost-platform.md#implementation-status-audit-and-gap-closure-2026-12-07))

- **Audit.** A read-only audit against the spec found 21 gaps after the phase commits. All are closed, except items that are operator, deploy or not applicable; the spec's status section lists each one.
- **Billing.**
  - `/v1/embeddings` charges `bfk_*` keys to the `api_usd` wallet.
  - A client disconnect is charged at once on every streaming path (`streamCancel.ts`).
  - `api_balance_exhausted` carries `topUpUrl`.
  - `billing-reconcile` reads a vendor source registry: OpenRouter, plus Anthropic and OpenAI behind admin keys.
  - Managed AgentHost moves from $49 to $39 at renewal, and `monthlyCents` is stored from the item's real amount.
  - Owners get credit emails at 80% and 100%.
- **Plan walls.** The error-event, realtime-editor, outbound-fetch and feedback caps now return coded 402s and open `PlanLimitWall`.
- **Operations.**
  - The header reads KV only.
  - `deferred-dispatch` fires at signal sites and at lane entry.
  - "Sync all boards now", and a domain "Check now" with one `useDomainCheckPoll`.
  - The due-work note is in the campaigns and collections editors.
- **Other.**
  - Unlimited retention is guarded.
  - Consumption meters are one entry each.
  - Default Terms carry §10A.
  - Compare: own cells for Windsurf and the 4 gateways, a free-allowance row, and multi-competitor price embeds.
  - Stale copy, comments and the blog post are fixed.
  - `_neon-vacuum.mjs` is deleted.
- **Code health.**
  - All Phase 0 signals are at target, with their regexes tightened where they over-matched.
  - Signal and tenant-scope baselines are lowered.
  - The code-size ratchet passes.
  - The −10% line goal is still not met.
- **Spec.**
  - §8.4 and §8.5 are amended: the debit is idempotent on the usage row id plus reconcile, because the two writes are in different databases.
  - The agent-runtime 1 s poll is recorded as gone (relay push).
- **Validation.**
  - `tsc` is clean for api, frontend and sdk.
  - Focused vitest passes: api 518 tests, frontend 383, plus the packages and clients.
  - The signal, DO-accept, vendor-fact, tenant-scope and code-size guards pass.
  - `insights-sdk` tests could not run because its dependencies are not installed.
- **Still open:** COM-G035, COM-G036, COM-G037, HOST-G043 (Phase 6) and HOST-G044.

## ✅ RESOLVED 2026-12-06 — Zero-cost platform: Phases 0a–5, 7 and 8 coded ([spec](docs/specs/zero-cost-platform.md))

- **Status.** Coded with tests under the code-all strategy. Nothing has been compiled, typechecked or run; the user-triggered review comes next. Committed locally, one commit per phase, not pushed.
- **Phase 0a, the §0.4 correctness bugs.** These closed:
  - COM-G030: usage goes through `toLlmUsage`.
  - COM-G031: tiered `priceForUsage`.
  - COM-G032: unpriced rows are flagged.
  - COM-G033: `/v1/responses` is metered and capped.
  - COM-G034: Stripe calls go through `stripePost` with idempotency keys.
  - AI-G022: one `preDispatchGates` pipeline for `/v1/messages`.
  - AI-G023: incremental SSE metering.
  - AI-G024: one premium-model rule in `@builderforce/model-catalog`.
  - HOST-G036: one cron-string handling.
  - HOST-G037: DO leaks.
  - HOST-G038: gate errors reported.
- **Phase 0, extractions.**
  - The `PlanLimits` split (table, guest, resolver).
  - `METER_REGISTRY` in `@builderforce/consumption-contract`.
  - `dueSchedules`.
  - `prepaidBalance` expiry and holds, and the `prepaidPacks` primitive.
  - The email provider chain (Cloudflare → Resend → SendPulse) and template registry.
  - The `HibernatingRoom` base.
  - The container time recorder.
  - The shared database-size query.
- **Phase 1, Operations replace crons.**
  - `[triggers]` and `scheduled()` are deleted, along with the cron gate.
  - The operation registry is grouped, with `runOperation` and `operation_runs`, plus KV work indicators.
  - The SuperAdmin Operations page has the margin strip, with localized labels for all 93 operations.
  - `triggerOperation` wires every event and lazy hook.
  - Approval expiry is derived on read.
- **Phase 2, AI credits.**
  - `chargeFor` and `apiPriceCard` set the price.
  - Credit holds settle against the usage row, with a monthly grant on `invoice.paid`.
  - Credit packs, with `mediaCost` as the one media price source.
  - Free routes to Auto only, and Spawn runs on credits.
  - Every plan refusal is a 402 with a code, shown in one `PlanLimitWall`.
  - The SDK, VS Code, Chrome, brain-embedded and learned-routing are aligned to these codes.
  - Each chat message shows the credits it cost.
- **Phase 3, storage caps and retention.**
  - `tenant_storage_usage` with a registry-driven measure, and `assertTenantStorageAvailable` in the writers.
  - Owner emails at 80% and 100%.
  - Plan-based retention closes HOST-G024.
  - Chat delete stamps `deleted_at`; archived chats are never purged.
- **Phase 4, Cloudflare cost.**
  - The rooms run on hibernation.
  - `ManagedAgentHostContainerDO` runs on `basic`.
  - `sleepAfter` is 3 minutes.
  - `CACHE_L2_KV` is on.
  - Presence is written on relay attach and detach (`agent_hosts.connected`).
  - One `startPollLoop` engine runs every frontend poll.
  - The VS Code sync heartbeat is 15 minutes and carries presence.
  - The runner DOs share one alarm cursor.
- **Phase 5, prices and terms.**
  - `resolveTenantLimits`, with `LEGACY_PLAN_LIMITS` and `limits_effective_from`, keeps existing paid tenants on their limits until renewal.
  - New prices are in, and `TenantService.PRICING` is deleted.
  - `GET /api/pricing` serves structured limits and credit examples.
  - `PlanComparisonTable` renders them on /pricing and the homepage.
  - The `plan-change-notice` and `plan-price-migrate` operations.
  - Terms 2.2.0 uses plan render tokens.
  - The §7.7 content sweep is done, with an `improvement` release note (1397).
- **Phase 7, the Builderforce API.** This closes COM-G025, COM-G026, COM-G027, COM-G028 and AI-G025 (except dropping the text `scopes` column, which is in HOST-G043).
  - An `api_usd` wallet with hold and settle on `bfk_*` calls: chat, messages and responses.
  - Billed cost is captured.
  - `chargeFor` API lines: 5.5% plus the request fee, volume tiers with a 0.5% floor, BYOK, free models, and the router's savings share capped at the baseline.
  - `builderforce/auto` with `strict` and `baseline`.
  - Per key: budget, rpm, default baseline, and a default rpm for free models.
  - Top-ups, opt-in auto-reload, and reversal on refund or lost dispute.
  - A monthly statement, the `billing-reconcile` operation, and `/api/api-balance`.
  - Frontend: the API pricing tab, balance card, key settings, charge lines, and one prepaid return notice.
  - A docs-site API section, a `new` release note (1398) and a launch post.
- **Phase 8, compare pages with prices.** This closes COM-G029.
  - `@builderforce/compare-pricing` holds `competitorPricing.json`, one row per competitor with its source, and `check-compare-vendor-facts.mjs` fails CI on an expired row.
  - One `ComparePriceTable` serves the leaf pages, the arena tabs, the `/pricing` strip and the blog `bf-price-table` fence.
  - A new `builders` arena (Lovable, Replit, v0, Bolt, Base44), four more gateways, and Windsurf split from Cursor: 10 new leaf pages.
  - The `compare-price-review` operation lists rows due within 7 days; the operator confirms them by editing the JSON in a PR.
  - New posts `builderforce-vs-lovable-replit-v0` and `llm-api-pricing-pass-through-vs-routing`, and price embeds in 25 existing posts.
- **Closing pass.**
  - A sleeping managed AgentHost is woken on dispatch (`wakeManagedAgentHost` in `hostDelivery.ts`).
  - Stripe Tax on checkout and auto-reload, with wallets credited pre-tax.
  - The dead heartbeat throttle is deleted.
  - Code-health signals: D3 84→0, B8 20→0, O3 53→4, O8 32→0, O13 17→0.
- **Operator decisions (2026-12-06), coded.**
  - The plan-limits cutover is the deploy date, 2026-12-06, as a constant; no secret.
  - Stripe Tax is always on: the `STRIPE_TAX_ENABLED` flag is deleted.
  - AI-G028, Auto windows: Free 75, Pro 600 and Teams 1,500 requests per 5 hours. Free covers one real session and is the upgrade trigger for daily users. Pro, at two requests a minute sustained, is above any one person's pace. Teams is 500 a seat at the 3-seat minimum. Legacy Pro and Teams match, so no grandfathered tenant gets a smaller window.
  - AI-G028, container minutes: a run that needs a shell, with the minutes used and no credits, is refused with `container_minutes_exhausted`. It no longer runs without a shell. Dispatch answers 402 and opens the `PlanLimitWall` (upgrade or buy credits). A run refused later in the runner fails with that code, and its failure line offers the same wall.
  - HOST-G045: the unused `BuilderforceTransportAdapter` and its test are deleted.
- **Still open:**
  - COM-G035: webhook events, Neon and email console steps, and `plan-change-notice` after deploy.
  - COM-G036: the OpenRouter spend endpoint, unverified.
  - COM-G037: media price calibration.
  - HOST-G043: the Phase 6 contract push.
  - HOST-G044: the `basic` memory fit.

## ✅ RESOLVED 2026-12-06 — The agent fixes the code it changed: `session_delta` MCP tool and the fix turn

- **Gap.** The run delta (PRD 41) measured a run's changes only after the run settled. It could hold an autonomous run, but it never handed the findings back to the agent. An outside agent (Claude Code over MCP) had no way at all to ask "what did my session make worse?".
- **One computation.** The preparation half of `repoDelta` moved out of `finalizeRunDelta.ts`, which is 61 lines shorter, into `prepareRepoDelta.ts`. The run's delta and the new `computeSessionDelta` (`clients/vscode/src/runDelta/sessionDelta.ts`) both call it.
  - `computeSessionDelta` compares the working tree with a base ref, or with a run's own captured baseline and pre-images (`run/runBaselines.ts`).
  - It is scoped to the session's files, or to the `projectRoot` subtree. Paths are `realpath`ed, and untracked files are read only inside the scope.
  - The L3 analyzers run through the same L3 queue as finalization (`queuedAnalyze.ts`), and `runL3Phase` shares the one `measureL3`.
  - Everything is bounded by a budget, and every step honours the abort signal.
  - The delta is computed as `autonomous` so it reports what would block a run. It is never stored or posted.
  - `@builderforce/run-delta` gains `sessionReport`: fresh findings that touch the scope, blocking first.
- **`session_delta` MCP tool** (`packages/workspace-mcp`): served by the VS Code workspace MCP through `editorSessionDelta`, with the knowledge facts.
  - Its arguments are validated. A `base` starting with `-` is refused, and only the resolved SHA reaches `git diff`.
  - `analyze` is also exposed, as an opt-in for VS Code only. It is advertised as a write and returns `savedCodeAnalysisSummary`, never the whole graph.
- **The fix turn** (`runDelta/codeHealthStop.ts`): a stop hook chained after the workspace `hooks.json` hook, on top-level runs only.
  - When a run that changed code is about to end, it measures the run's touched files against the run's own baseline. When the run introduced blocking findings, or fresh errors or warnings, it hands the run `fixTurnPrompt` (`run-delta/fixPrompt.ts`) as one more turn.
  - It does this at most `builderforce.runDelta.fixRounds` times: default 2, and 0 turns it off. A setting is added in 5 languages.
  - It does not measure again when the touched files are unchanged since a clean measurement.
  - The finish path's probe (`RunStopInput.probe`, `brain-embedded/stopHooks.ts`) runs nothing and spends nothing. `hooks.json` command hooks also no longer run on that probe.
  - The finalize hold (`runHoldGate.ts`) is unchanged and stays the backstop.
- **Review.** An Opus review found 12 issues, and all were fixed. Among them: HEAD-based blame of the user's pre-run edits, a 2-minute stall when a run finishes, equal budgets that hid the static fallback, `analyze` advertised as read-only, analyzers bypassing the L3 queue, and a duplicated L3 merge.
- **Verified 2026-12-06.**
  - `vitest`, 16 VS Code client files: 122 tests. The first run had 18 failures, all test fixtures; those are fixed and the 4 files pass 31/31.
  - `run-delta`: 18/18. `brain-embedded`: 11/11.
  - `tsc --noEmit`: clean on `run-delta`, `agent-tools`, `brain-embedded` and `clients/vscode`.
  - VSIX 2026.11.252.
- **Still open:** HOST-G042 (no session delta on the on-prem runtime or cloud runs).


## ✅ RESOLVED 2026-12-06 — HOST-G039 + HOST-G040: the code analyzers measure TypeScript again (knip 6, in-house import graph)

- **HOST-G039 (knip crashed on every run).** knip 6.52.0, which uses oxc and has no zod or TypeScript dependency, replaced 5.30.0. Its v6 report is read through `knipReportCompat`, and the VSIX ships every target's native oxc binding (`scripts/analyzer-bindings.mjs`). On `packages/agent-tools` it measures 0 unused files, 3 unused dependencies and 102 unused exports.
- **HOST-G040 (dependency-cruiser graphed 0 TypeScript files under the TS 6 pin).** dependency-cruiser is gone. `@builderforce/code/importGraph` replaces it: `oxc-parser` reads static, re-exported, dynamic and CommonJS imports, and `oxc-resolver` follows tsconfig `paths` and `.js`→`.ts`. It does not use the TypeScript compiler API, so TS 7 no longer matters. The report keeps dependency-cruiser's fields, so `normalizeAnalysis` and stored reports still read it. It reports runtime cycles (`circular`) apart from cycles that close only through `import type` (`typeOnlyCycle`, an `info` finding with its own anchor). Only an unresolved LOCAL import counts against coverage; uninstalled packages are listed separately. The tool is `import-graph@1.0.0+oxc-0.161.0`. The VSIX bundles its CLI as `out/analyzers/import-graph.mjs` beside the pinned oxc packages. `/cycles` and `/boundaries` are offered when the host bundles it. The API accepts `import-graph`, keeps accepting `dependency-cruiser` during the expand phase, and accepts `not_measured` with its reason.
- **Measured on this repository:** 20,045 files and 75,395 local edges in 233 s. 12 imports are unresolved, all in `agent-runtime/docs/examples`, where the targets were really deleted. There are 30 runtime cycles and 95 type-only cycles. `packages/agent-tools` alone: 591 files in 16 s, 0 runtime cycles, 4 type-only cycles.
- **Found and fixed in the same pass:** the run delta ran knip over a tree with no root `package.json` (this repository) and reported `failed/invalid-report`. It now reports `skipped/no-config`.
- **Still open:** HOST-G041 (the import graph on cloud hosts).

## ✅ RESOLVED 2026-12-04 — Mobile starter kits + mobile web runtimes wired

- **Gap.** The browser run target could not run a phone app, and no starter kit made one.
- **Built.** `@seanhogg/builderforce-webcontainers` 2026.11.38 adds the `expo` / `capacitor` web runtimes; the browser run target registers both, and a phone service shows in the phone frame. app-detect now writes and reads the `expo` / `capacitor` manifest runtimes. New kit parts `expo` and `capacitor` (built on the `react-vite` bytes) pair with every backend, and the picker shows them with the mobile icon. VSIX 2026.11.250. Release note migration `1378`.
- **Still open.** `tierEnv` has no `expo` / `capacitor` conventions, so those services get only `BUILDERFORCE_*`. The `prod: cloudflare` environment does not run `expo export -p web`. Metro bundling of the Expo kit has not been run in a real browser.

## ✅ RESOLVED 2026-12-04 — Canvas App surface: a starter kit never started

- **Cause:** a kit keeps its packages in `web/` and `api/`, with only `.builderforce/builderforce.json` at a known path. `hasRunnableEntry` (`useAutoRun.ts`) looked only for a root `package.json` or `index.html`, so the seeded workspace never ran. It now accepts the application manifest.
- **Cards:** each kit is a card that creates the app on click (`StartChoiceCard`, shared with the Creation library's `StarterKitPicker`). The Select + Create step is gone.
- A failed start is now reported (`CanvasAppStartFailed`).

## ✅ RESOLVED 2026-12-04 — AE-G081: the code-dossier engine the hosts imported was never committed

- **Cause.** The VS Code dossier host, the frontend, `knowledge-graph-view` and `workspace-mcp` imported an `agent-tools` engine that was not on `main`, so their type-checks failed.
- **Built** from `docs/specs/code-dossier.md` in `packages/agent-tools/src/knowledge/dossier`: the contract, 8 algorithms, 26 extractor rows, `resolveDossierScope` / `buildDossier`, `viewSpec.ts`, the `knowledge.dossier` and `visualizer.view` capabilities, and the `code_dossier` and `visualizer_show` tools. The git history port fills `sha`, `author`, `subject` and `added` from its one `git log`. run-delta's fix-message rule now comes from `commitIntent.ts`.
- **Fixed on the way.** The editor's default scope read a node field that does not exist (no scope is now the whole root), and a root id named by the model is now checked against the open workspace folders.
- **Differences from the spec.** The code pack emits no symbol nodes, so `what.exports` reads export names from file text and `what.terms` falls back to file names.
- **Stale test types fixed with it.** `packagedComposer.ts` now types the composer command's answer as `ComposerOutcome` (not the webview's `ComposerInputResult`); `hostIndex.test.ts` and `reviewRunner.retire.test.ts` follow the current `removeSources?` and `NodeRef` contracts. Type-only changes. The `createModelHook.test.ts` fixture model (dropped from the price snapshot) is recorded in `tests-unchanged.approved.mjs`.
- **Still open.** The other hosts and the UI: AE-G079.

## ✅ RESOLVED 2026-12-04 — REL-G014: `main` imported an unreleased memory subpath and failed CI

- **Cause.** `knowledge-notes.ts` imports `@seanhogg/builderforce-memory/workspace`, which existed only in unreleased memory source.
- **Fix.** Released `@seanhogg/builderforce-memory` 2026.10.99, bumped every consumer and lockfile. Also fixed the type errors it masked: `HistoryCommit` optional `sha`/`author`/`subject`/`added`, nullable digest `username`, Bitbucket author parsing, an extra `opts` argument in `promoteOnConsolidationMarker`, two stale tests, and the entity-catalog ceiling (63 → 68, six machine-written tables from migrations 1372 and 1375).
- **Follow-up.** AE-G081 (code-dossier engine never committed): resolved below.

## ✅ RESOLVED 2026-12-04 — Local coding agents (ACP) in the BuilderForce chat, VSIX 2026.11.248

- **Gap.** ACP reached only the native chat participant, and only as one process (`builderforce acp`, setting `agentRuntime.transport=acp`). The webview chat could not use an external agent. No locally installed CLI (Claude Code, Codex, Kimi, Gemini) was detected or offered.
- **Built.**
  - **Agent list.** The "Acting as" picker (`PersonaPicker` + `LocalAgentGroup`) has a "Local agents" group next to BuilderForce's assigned agents. It shows installed agents, marks missing ones "Not installed", and has "Re-detect agents" and "Manage local agents…" rows. The shared contract is `brain-embedded/src/localAgents.ts`, using `local-agent:<id>` persona choices.
  - **Catalog.** The catalog is data (`clients/vscode/src/agents/localAgentCatalog.ts`). The machine-scoped setting `builderforce.agents.acp` registers agents or overrides them.
  - **Detection and launch.** Detection probes PATH/PATHEXT (`binaryOnPath.ts`). Windows `.cmd` launch goes through `cmd /d /s /c` with strict quoting (`launchCommand.ts`), and stop kills the whole tree with `taskkill /T`.
  - **One ACP client.** `AcpRuntimeClient` is generalised: launch spec, injected permissions, `session/load` fallback, abortable start, and dispose-safe. `acpAgentPool` keeps one client per agent per folder and serves both the chat participant and the webview.
  - **Webview runs.** `localAgentWebviewRun.ts` runs a webview turn on the brain-embedded engine-run store, so it gets the same stream, trace, Stop and approval card as a Brain run. Replies and steered words persist to chat history. Auto mode answers `allow_once` only. A steer is queued as the next prompt. The ACP session is kept per chat (`localAgentSessions.ts`, capped at 200).
  - **Routing.** `runVerbRouter.ts` routes each run verb to the local runner or to the Brain host.
- **Review.** Opus review found 3 blockers: a refused concurrent start released the live run's relay, dispose during start leaked a process, and Windows `npx` grandchildren survived stop. It also found 8 should-fix items, including Auto granting `allow_always`, auth misclassification, stale persona routing, a refresh message that was never posted, and an overstated privacy claim. All are fixed, each with a `regression:` test.
- **Shipped with.** Release note migration `1377`, and the blog post `bring-your-own-coding-agent` in 5 languages.
- **Still open.** Web composer support is AVR-18. One catalog shared with agent-runtime `cliBackends` is AVR-19.

## ✅ RESOLVED 2026-12-04 — AE-G080: the knowledge indexer ran the extension host out of memory on a multi-root workspace

- **Cause.** VSIX 2026.11.247, with automatic knowledge indexing enabled, on a workspace where `c:/code/agentic` holds 5 nested workspace folders (31k files). The host stalled for 18–28 s at a time and then crashed with 0xE0000008 (main-thread OOM, heap 1.7–2.3 GB against a 1.6 GB budget). Four causes:
  - the indexer and the startup workspace scan walked the same root at the same time;
  - the plan walk bypassed the heap gate;
  - the parent root walked and watched the nested folders, which are also roots of their own;
  - the map pass never got admitted, so every restart re-planned the whole tree.
- **Fix.**
  - **One walk per root.** Concurrent `backgroundPlan` calls on one root share one walk (`knowledge/sharedPlan.ts`). A joining caller takes on the plan detail and the walk's skipped folders.
  - **The heap gate covers the plan.** The indexer waits for admission before planning and shows `deferred: "memory"` while it waits (`planDeferred`, separate from the slice runner's flag). The scan uses resampled admission (`assertHostMemoryResampled`).
  - **Nested folders belong to their own root.** One predicate (`nestedFolderRels` / `nestedFolderMatcher` in `knowledgeRoots.ts`) keeps them out of the parent's listing, `rootModules` and the plan, and drops their events from the watcher and the indexer's coalescer.
  - **Batched removal.** Mass removal reaches the index in batches of 250 (`dropIndexedSources` in agent-tools `reviewRunner.ts`); a failed batch is reported and the rest still run.
  - **No god class.** `rootIndexer.ts` was split into `reconcileLoop.ts`, `unknownReconcile.ts`, `indexWaits.ts` and `rootIndexerPorts.ts`.
- Every behaviour has a `regression:` test. The fix was reviewed by Sonnet once and by Opus twice (final verdict: SHIP).
- **Follow-up (shipped).** The watch batch builds the nested-folder matcher once (`nestedFolderMatcher`), and the coalescer rejects paths outside the root before running the nested check. The walk-skipped registry is cleared when the indexer stops a root (`forgetWalkSkipped`). Records written by a person's review for a root with no running indexer live until the process ends (one small array per root).
- **Current behavior.** Use Scan in the Visualizer or Agent World, run `/scan`, or invoke `builderforce.rescanCodebase` to refresh knowledge.

## ✅ RESOLVED 2026-12-04 — WC-G014: VSIX `/launch` hung on "Reading the project files…"

- **Cause.** `readProjectTree` (builderforce-webcontainers `packages/browser/src/launcher/server/projectFiles.ts`) walked about 100k files before `/__bf/files` answered. 69k were tool state under `.builderforce/cache` and `.builderforce/worktrees`. Past the file cap it still ran realpath and lstat on every file. Alphabetical breadth-first order read `frontend/public` (107 MB) before `frontend/src`, so the 5,000-file / 50 MB caps cut service sources.
- **Fix (webcontainers 2026.11.35, `76eb341`).** Directories under the root `.builderforce/` are never read or sent; one predicate covers the snapshot, changes and watch events. Past-cap files are counted from the dirent alone. Each service root reads its sources, then its own assets, before the rest of the project. Caps are now 30,000 files and 200 MB. Each behaviour has a `regression:` test.
- **Shipped.** VSIX 2026.11.247 (`fd4eb9728`) depends on 2026.11.35.
- **Still open.** Not yet confirmed by a live `/launch` on Builderforce.ai. The page can now receive up to 200 MB of JSON in one response; if that proves heavy, the next step is loading assets on demand.

## ✅ RESOLVED 2026-12-03 — Push guard: `check:root-closure` (unified shell)

- **Cause.** The unified Studio + Canvas shell (`1015551d2`) wired 49 modules into the first paint of every route. 32 of them were the local-first board stack, reached through `TopBar` → `CanvasTopBarActions` → `StudioSyncStatus` and `RailTop` → `useNewCanvas` → `pendingWork`.
- **Cut.** `TopBar` loads `CanvasTopBarActions` with `next/dynamic` (it renders nothing without a board). `useNewCanvas` imports `pendingWork` inside the click handler, and `useNewCanvas.test.tsx` awaits it.
- **Raise, argued.** The 17 left are the rail and top-bar arc plus their small leaves, which every app route draws; the header of `scripts/check-root-closure.mjs` says why, and the baseline holds 331 files.
- **Still open.** The de/es/fr/zh `model_lacks_tools` wording has not been reviewed by a native speaker.

## ✅ RESOLVED 2026-12-03 — Builderforce app manifest for the WebContainer

- **Verdict.** The frontend runs in the browser WebContainer; the API (`wrangler dev` needs workerd) runs on the container target. `.builderforce/builderforce.json` declares `install-web`, `web`, `install-api` and `api`; `web` does not depend on `api`. The browser target judges the manifest as a whole (`acceptSpecInBrowser`, `browserRunTarget.ts:122-127`), so `api` makes it decline the app, and the container target runs both services.
- **Script.** `frontend/package.json` gains `gen` (the generator chain, once) and `dev:webcontainer` (webpack `next dev` on port 3000). `dev` runs the same steps as before.
- **Test.** `clients/vscode/src/composerCommands/selfManifest.test.ts` checks the manifest through `manifestRefusal` and that each service root exists.
- **Still open.** Not run inside a real WebContainer: corepack/pnpm availability, `sharp` wasm fallback, `link:` package builds, esbuild in `build-training-extension.mjs`, first-compile readiness timeout. The runtime cannot place one service per target: environment `overrides` only merge, so a browser-only frontend preview needs a manifest without `api` (or per-service targets in the runtime). That run also needs the hosted API to allow the preview origin through CORS.

## ✅ RESOLVED 2026-12-03 — VSIX local-first verification

- **Verified by inspection.** Activation awaits no network call. Chats, transcripts, tickets, policy snapshots, project facts and the usage ledger write through `LocalFirstTransaction` in `globalStorageUri`; server sync stays off until `synchronize` is granted. The outbox pauses while the platform is unreachable and replays after. `routeRequiresSignIn` lets local routes run signed out. Signed in and offline, policy falls back to the cache, then the 24 h snapshot, and fails closed for managed work with none. `release.yml` runs the packaged VSIX in a network namespace (create, restart, read, sync replay).
- **Defect fixed.** A signed-in run awaited `getModels` through `entitled` before `startRun`; the read was a bare `fetch` with no timeout, so dropped packets held the run for undici's 300 s. `getModels` and `getPremiumCatalog` (`gateway/gateway.ts`) now carry a 10 s deadline and report through `trackReachability`; `entitled` (`models/modelState.ts`) keeps the pin without a read while `platformHealth` is `unreachable`. Tests in `modelState.test.ts` and `gatewayModelsTimeout.test.ts`.
- **Still open.** No CI stage runs an agent turn offline (WC-G011).

## ✅ RESOLVED 2026-12-02 — Workspace convergence (UP-G020, UP-G021) and push guards

- **Push guard: `lib/api.ts` size.** The IDE ↔ repo bridge moved to `frontend/src/lib/ideRepoApi.ts`; `api.ts` exports `projectsRequest` for it. `RepoSyncControl.tsx` and `GitHubDeployPanel.tsx` import from the new file.
- **Push guard: empty `.catch`.** The `DeployRunsPanel.tsx` poll reports through `recordedFailure` and keeps the last good read.
- **UP-G020.** `openedBoardHref(opened, extra, lens)` builds the URL through `canvasLensSessionPath`. `BuildCanvasRedirect` takes `lens` and `onUnresolved`. `StudioProjectRoute` wraps it, and `app/studio/project/[id]/page.tsx` uses it for plain links; chat and Publish deep links keep the IDE page.
- **UP-G021.** `builderforce.openAppWorkspace` (`clients/vscode/src/extension.ts`, `package.json`, five `package.nls` and five `l10n` catalogs) opens the `app` surface. `WorkspaceEntrySurface` in `workspace/workspaceInit.ts` names the entry-surface type once.

## ✅ RESOLVED 2026-12-02 — AE-G047 (ship-step wording follows the configured reviewer)

- **Decision (user, 2026-12-02).** The wording is conditional; the editor does not always bind a reviewer. The person's `independentReview` setting (`off` / `auto` / `required`, plus the pinned-model rule in `clients/vscode/src/verify/shipPorts.ts`) stays the control, so `shipPorts.ts` is unchanged.
- **Three variants** in `packages/run-guards/src/shipPolicy.ts` (`ShipReviewer`, `reviewStep`): INDEPENDENT REVIEW when a reviewer is bound and the mode pushes; SELF-REVIEW saying an independent reviewer reviews it when the commit is pushed (`commit` mode); SELF-REVIEW saying no independent reviewer is set up (none bound, and the default). Cloud wording is byte-for-byte unchanged. `shipNudge` follows the same rule.
- **Where the reviewer runs.** The ship gate runs it at `git_push` and `open_pull_request` (`runOutgoingGate`), not at `git_commit`.
- **Wiring.** `shipReviewerOf(req)` in `brain-embedded/src/selfReviewShip.ts` is the one place the fact is derived; `runPreambleDirectives.ts` and `deliveryGates.ts` use it.
- **Snapshots.** `ship-gate`, `child-report-ship-gate` and `handed-off-commands` were regenerated (only the directive string changed) and approved in `scripts/tests-unchanged.approved.mjs`. `fold-in-tool-loop` already differs from the agent (`role` chat vs code) independent of this change; it was left untouched.

## ✅ RESOLVED 2026-12-02 — Media lens and convergence review (UP-G019, UP-G022; UP-G020 part)

- **UP-G019 — closed, not a duplicate.** `CanvasAppWorkspace.tsx:163` already renders the shared `WorkspaceSidePanels`, so the Canvas app and the Web IDE share `SitePublishPanel` and `FilesPanel`. `CanvasPublishPanel` is the marketplace "Sell" listing and `CanvasFilesPanel` is the board-artifact and Drive library; merging them would mix two domain concepts.
- **UP-G022 — decided and shipped (2026-12-02, user: the video engine belongs in the Media lens).** `lib/canvasLens.ts` has a `media` row and a `CanvasLensDef.entryObject` field; `/media/<sessionId>` (`app/media/[sessionId]/page.tsx`) mounts `CreationSessionClient` with `lens="media"`. `hooks/useCanvasEntryObject.ts` opens the board's video in the timeline, or creates one when the viewer can edit (a viewer with no video stays on the board). `CanvasTimelineSurface` is lazy-loaded (`canvasLazyPanels.ts`). `/studio/local` honours `?lens=media` through `isCanvasLens`. `/media/<id>` is classified as an app route (`shellRouting.ts`, since `/media` is a public page) and is cross-origin isolated (`middleware.ts`). `surface.media.defaultVideoTitle` is in all five catalogs.
- **UP-G020 (part).** The Media lens is shipped. The `/studio/project/[id]` merge stays open, blocked on session ↔ project identity. `/p/` is the public poll route, so lenses keep one path per lens.

## ✅ RESOLVED 2026-12-02 — Gap register batch (HOST-G017, DEFER-G012, AE-G026, MAINT-G010, AE-G003; HOST-G004 part)

- **HOST-G017.** The OAuth welcome, OAuth magic-link, auth welcome, account-type-selected and admin password-reset emails go through `background(c, …)` (`presentation/middleware/background.ts`, now with an optional operation label that reports a failure) with `onDeliveryFailure: 'return'` and a `deliveryType`, so they are kept alive past the response and a provider failure is written to the delivery ledger.
- **DEFER-G012.** `tenantAssetStore.ts` allows `audio/mp4` and `audio/x-m4a`; tests in `tenantAssetStore.test.ts` and `tenantAssetStore.publish.test.ts`.
- **AE-G026.** `finalSource` returns `"forced"` for a final menu that is the guards' own forced-ladder finish passed through by the surface; `runTurn.ts` treats it as `finalTurn`, so the turn keeps the run's role. It spends nothing. Test in `finalTurnKernel.test.ts`.
- **MAINT-G010.** `recruiter.publish_job` (mutating, replays `POST /api/ats/postings/:id/distributions`, excluded from the unattended cloud toolset) and `hr.profile_audit` (pure, wraps `auditProfile`) are in `careerToolCatalog.ts`.
- **AE-G003.** `LocalFirstTransaction.deleteMapping` plus `LocalFirstDelta.deletedMappings`; `retireMisfiledLinks` drops the stray's mapping. Test in `pulledChatTicketLink.test.ts`.
- **HOST-G004 (part).** `builderforceJsonDetector.ts` returns a `manifest-invalid-json` warning on invalid JSON; the rest of the entry stays open.

## ✅ RESOLVED 2026-12-02 — Gap register accuracy review

- **AE-G016.** `offline.session` is emitted at `clients/vscode/src/telemetry/offlineSession.ts:19`; `delta.card_opened` and `delta.finding_action` at `clients/vscode/src/runDelta/runDeltaSurface.ts:45,49,53`, with tests beside each.
- **AE-G040.** `api/src/application/swimlane/laneEntryTrigger.ts:227` sets `cloudAgentRef` from the candidate, then the assigned agent, then the submitter.
- **AVR-G006.** `clients/vscode/src/localFirst/durableLocalFirstStore.ts:17-18` compacts without the cross-window lock, then takes it only to catch up the tail and rename.
- **AVR-G018.** Already resolved in DONE.md 2026-11-01 (host `meta.text` clipped to a 256-char excerpt); the register line was stale.
- **SECP-G008.** `api/src/infrastructure/security/wScrubParity.test.ts:28-33` is the secret-redaction parity test between the platform redactor and the runtime scrubber.
- **MCP-G001–G024** (closed 2026-11-27; the per-gap table moved here from the register):
- **MCP-G001–G002** — **Resolved.** Platform and Workspace use the shared SDK server. Tenant HTTP calls and the marketplace probe share the SDK-backed transport and client protocol helpers.
- **MCP-G003** — **Resolved.** The TypeScript relay consumers share the package's tool contract.
- **MCP-G004–G006** — **Resolved.** OpenAI and Anthropic share the tool converters. Web Brain, Canvas, Chrome, and VS Code use the gateway's canonical provider names for built-in tools, connected actions, and tenant MCP tools. Unambiguous legacy IDs still drive dispatch, saved calls, review, and approval. Tools with colliding aliases use their canonical IDs. Local runtime tools keep their host names.
- **MCP-G007** — **Resolved.** Platform, Workspace, and Memory apply shared output limits and redaction. Memory MCP `2026.10.86` pins the published `0.1.1` and is available on npm and the MCP Registry.
- **MCP-G008–G012** — **Resolved for the implemented transports.** Memory reports its package version and binds to loopback. Agent-runtime uses the SDK and no longer advertises duplicate Platform write tools. Standard MCP calls use `arguments`. The legacy REST compatibility route still accepts its original payload.
- **MCP-G013** — **Resolved for Platform.** The authenticated interactive profile exposes catalog-change notifications, a catalog guide resource, and a discovery prompt. Registry clients use the stateless default profile.
- **MCP-G014–G016** — **Resolved.** The outbound client reuses sessions, marketplace review uses the shared client, and web and VS Code use the shared remote URL check and show a Streamable HTTP `/mcp` example.
- **MCP-G017** — **Resolved.** TypeScript consumers share the relay, catalog projection, cache helper, and connector action codec. Rust and mobile use the gateway’s canonical tool schema, approval decision, and protected result text. Native HTTP transports and old-server response compatibility remain.
- **MCP-G018** — **Resolved.** One VS Code chooser consumes the shared Platform connector catalog for HTTP setup and native stdio installation.
- **MCP-G019** — **Resolved.** VS Code discovers VS Code, Claude Code, and Cursor configs, including the active Claude project, and imports legacy Synapse settings through native review. Local credentials stay in their host config. The released Memory installer uses the shared codec.
- **MCP-G020** — **Resolved.** Memory's installer defines the launch spec and generates the Claude plugin manifest. The Builderforce extension uses native editor config for local MCP registrations.
- **MCP-G021** — **Resolved.** VS Code and the headless runtime share the persisted TypeScript index and search policy. Both legacy `codebase_*` calls use that policy with their original result format, and the REST and MCP routes resolve their aliases through the same catalog lookup. Canonical and legacy git history share a reader and parser.
- **MCP-G022** — **Headless Markdown cutover implemented.** Hosted fact recall and writes use `MemoryCapability`. Headless Markdown uses the shared `WorkspaceMemoryCapability`. Canonical search returns run-scoped chunk references for `workspace__memory_read`, with path and line citations preserved in results. Saved `memory_search` and `memory_get` calls keep their existing dispatch IDs and inputs.
- **MCP-G023** — **Closed for Builderforce catalogs.** The combined Synapse catalog was retired. Platform and the native editor advertise independently. Combining tools from both in another client would require verified server and account identity.
- **MCP-G024** — **Resolved.** Workflow execution uses data-provider handlers. The unused API shim was removed, and saved `mcp` nodes still execute.

## ✅ RESOLVED 2026-12-02 — Deploy and operate from MCP, REST and the VSIX (UP-G009 deploy slice)

- **`site.*` MCP/REST tools.** `api/src/application/llm/siteDeployToolCatalog.ts` adds `site.deploy_targets`, `site.status`, `site.publish`, `site.releases`, `site.restore_release`, `site.deploy_runs` and `site.redeploy_worker`, spread into `builtinMcpService`. Each replays the real `/api/ide/projects/:id/...` route, so tenant ownership, the developer-role gate, the storage 503 and the subdomain 409 are the route's own. `replayRoute` gained `opts.form` for multipart bodies (`builtinToolContext.ts`); `buildPublishForm` validates paths (no `..`, ``, duplicates) and caps (1000 files, 20 MiB). The three writers refuse an agent identity and hand off to the Approval desk. Tests: `siteDeployToolCatalog.test.ts`, `builtinToolContext.replay.test.ts`. `UP-G009` stays open for canvas and build tools.
- **VSIX Publish Site.** `builderforce.publishSite` (`clients/vscode/src/extension.ts`, `src/projects/publishSite.ts`) finds `dist/`, `build/` or `out/` (else asks for a folder), uploads it to `POST /api/ide/projects/:id/publish` and offers to open the live URL. Strings are localized in the five `package.nls*.json` and `l10n/bundle.l10n*.json` files. Test: `publishSite.test.ts`.
- **Re-scores.** The Idea → Deploy table in `ROADMAP.md` moves 46% → 55% with the evidence for each cell.

## ✅ RESOLVED 2026-12-02 — Project company tenancy, the repo merge guard (part), and Worker rollback with live deploy runs (HOST-G006, HOST-G009 part, DEP-G005)

- **`HOST-G006` Project `companyId` is checked against the tenant.** `companyInTenant` in `api/src/application/companies/companyDirectory.ts` answers whether a company belongs to the caller's tenant; `api/src/presentation/routes/projectRoutes.ts` guards `POST /`, the create path of `POST /upsert`, and `POST /scaffold` with it, answering 404 for a foreign `companyId` before anything is written.
- **`HOST-G009` (part: sync SHA and merge guard).** `resolveRepoCredential.ts` now returns the project's `lastSyncedRef`/`lastSyncedSha`; `repoBridge.ts` writes `last_synced_sha` on import and on commit, and answers 409 when the remote ref has moved since the last sync. `CommitBody.force` in `api/src/presentation/routes/ideRoutes.ts` overrides the guard, and the frontend asks for confirmation on the 409 before retrying with `force`. Auto two-way sync and the worker/api R2 prefix divergence stay open in the Gap Register.
- **`DEP-G005` Worker rollback and live deploy runs.** Worker deploys are recorded in `deployment_events` (environment `backend-worker`, `externalRef` = commit SHA) by `recordWorkerDeployment`. The generated Worker workflow takes a `workflow_dispatch` input `ref` and reports the deployed SHA back (`githubWorker.ts`, `deployRoutes.ts`). `dispatchWorkflow` (`githubActionsDispatch.ts`) starts a workflow; `readActionsRunSteps` and a `perPage` option (`repoDelivery.ts`) read a run's steps. `api/src/application/deploy/deployRuns.ts` holds `listDeployRuns` and `redeployWorker`, which only accepts SHAs recorded as deployed. Routes: `GET /api/ide/projects/:projectId/deploys` and `POST /api/ide/projects/:projectId/deploys/worker/redeploy` (developer role). In the Publish panel, `frontend/src/components/site/DeployRunsPanel.tsx` shows the latest site and Worker runs with status, short SHA, time and a GitHub link. It shows the live steps of a running run, polling every 5 s only while a run is queued or in progress. It also lists Worker releases with an inline-confirmed "Redeploy this version". A repo whose workflow predates the `ref` input answers 409 `workflow_outdated`, shown as "update the workflow". Tests: `DeployRunsPanel.test.tsx`; the run-state labels are checked in every locale by `frontend/src/i18n/messages.test.ts`.

## ✅ RESOLVED 2026-12-02 — Canvas "Approve and build" (DEP-G003)

- **`DEP-G003` Canvas build after a human approval.** `canvas_realize` (`frontend/src/components/creation-canvas/actions/realization.ts`) now stamps `realizationId` on the website it lands and records one pending provenance entry authored by Brain (`BRAIN_ACTOR`, `frontend/src/lib/canvasApprovalGate.ts`), so the website appears in the Approval desk. `build` is a gated website act (`GATED_ACTIONS.website`), and the new card act `website.build` (`frontend/src/domains/realization/application/realizationActs.ts`, registered in `domains/canvas/application/cardActs.ts`) calls `realizationApi.build` (`POST /api/realizations/:id/build`) and stamps `realizationBuiltAt`/`realizationUrl` on the card. The Approval desk's existing "Approve and {action}" (`ApprovalDesk.tsx`, `actsUnblockedBy`) renders **"Approve and build"**: one click signs the entry and runs the act. Only a person can sign (`reviewPendingChanges`, `selfApprovalRefusal`). `canvas_build_realization` now gates on `build`, tells the agent to hand off to the desk, and returns `alreadyBuilt` without calling the API once `realizationBuiltAt` is set. Tests: `realizationActs.test.ts`, `actions/realization.test.ts`.

## ✅ RESOLVED 2026-12-02 — Deploy targets, GitLab repo creation, the gated Canvas build (part), the VSIX typecheck, and Windows verify launching (DEP-G001, DEP-G004, DEP-G003 part, AE-G069, WC-G006 part)

- **`DEP-G001` Deploy-target registry.** `api/src/application/deploy/deployTargets.ts` holds `DEPLOY_TARGETS` (`static-r2`, `github-actions`, `cloudflare-workers`), each reporting availability or a decline code (`storageNotConfigured`, `noRepoBound`, `repoNotGithub`). `GET /api/ide/projects/:projectId/deploy-targets` (`api/src/presentation/routes/ideRoutes.ts`) returns them; the frontend reads them with `getDeployTargets` (`frontend/src/lib/siteApi.ts`), and `SitePublishPanel` disables Publish with a localized reason (`ide.deployTargets.reason.*`) instead of failing with a 503 after the click.
- **`DEP-G004` GitLab repo creation.** `createRemoteRepo` in `api/src/application/ide/repoBridge.ts` dispatches through the `REPO_CREATORS` registry; `createGitlabRepo` calls `POST /projects` with `initialize_with_readme`. Tests in `repoBridge.test.ts`. This also closes the "`createRemoteRepo` refuses GitLab" clause of `HOST-G009`.
- **`DEP-G003` (part) Gated Canvas build.** The Canvas tool `canvas_build_realization` (`frontend/src/components/creation-canvas/actions/realization.ts`, registered in `packages/creation-canvas-contract/src/canvasTools.ts`) builds through `POST /api/realizations/:id/build` only when the website object's gate clears for the agent. Under the default `required` approval mode it cannot, so a build runs only after a human sets the object's approvalMode to `autonomous` or `open`. The human "Approve and build" affordance landed the same day (entry above).
- **`AE-G069` `clients/vscode` webview typecheck is green.** `pnpm run type-check` in `clients/vscode` exits 0 on 2026-12-02 (tsc for `src`, `webview/tsconfig.json`, the harness and `test-integration`; no `error TS`). Note: a 2026-11-27 entry below reused `AE-G069` for an unrelated Traces fix.
- **`WC-G006` (part) Windows verify launching.** `windowsCommand` is gone; `launchPlan` in `clients/vscode/src/verify/execRunner.ts` spawns `node`/`git` directly with the resolved absolute `node`, runs `npm`/`npx` through their CLI entry under `node`, and runs `pnpm`/`yarn` `.cmd` shims under `cmd.exe /d /v:off /s /c` with quoted arguments, refusing unsafe characters (`CMD_UNSAFE`). Regression test: `clients/vscode/src/verify/execRunner.test.ts`. Commit `58115d1e6`. The other `WC-G006` gate misfires stay open.

## README "What's New" entries moved here 2026-12-29

Text unchanged; the README keeps only the newest three.

- **2026-12-08: VS Code 2026.11.258–259.** `/scan` runs without starting a model turn. A local model that runs out of GPU memory retries on the CPU. Coding runs follow a workspace's `.builderforce/standards.md`, and post-edit advisories flag swallowed catches, commented-out code and long parameter lists.
- **2026-12-07: zero-cost platform.** Phases 0a–5, 7 and 8 are coded and tested, the 21 audit gaps are closed, and no god files remain in the program's scopes (HOST-G047). On 2026-12-08 push 1 of the Phase 6 contract went live, and push 2a removed the old columns from the schema. The column drops (push 2b) shipped on 2026-12-10 as migration 1404. The operator console steps remain.
- **2026-12-06–08: runtime and preview.** The frontend deploys through OpenNext on Cloudflare Workers (it no longer uses next-on-pages). WebContainers 2026.11.53–55 adds the `/launch` page, preview CDN files, failed-load reporting, open-in-new-tab and a host relay for live data sources. The preview service worker now carries its CSP in its script, so an older installed worker is replaced (HOST-G034).
- **2026-10-12 — Sequential batching in the local inference runtime.** `Engine::generate_batch` in [builderforce-inference](https://github.com/SeanHogg/builderforce-inference) runs multiple prompts on one loaded model without a reload (`e4c07ee`). Concurrent token mixing / paged attention is not in this drop.

## Archive

Older entries: [November 2026](docs/done/2026-11.md) · [October 2026 and earlier](docs/done/2026-10-and-earlier.md).
