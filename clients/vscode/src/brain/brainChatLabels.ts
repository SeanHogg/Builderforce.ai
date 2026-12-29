import { webviewLabels } from "../shared/webviewLabels";

/**
 * Localized UI strings handed to the bundled React webview. The webview ships no
 * i18n stack of its own (next-intl is web-only), so the host translates here via
 * `vscode.l10n` (editor display language) and forwards the bundle through `init`.
 * Keys are the webview's namespace; the l10n lookup is keyed off the English message.
 */
export const brainChatLabels = webviewLabels({
  // <BrainTimeline> (shared transcript UI)
  "tl.thinking": "Thinking…",
  // The ANIMATED in-flight row (<LiveActivity>) — the ONLY thing on screen while a
  // long tool call runs, so every phase line is localized like any other visible
  // string. `{tool}` / `{target}` / `{step}` / `{elapsed}` are substituted by the
  // renderer, not by l10n.
  "tl.liveStarting": "Starting…",
  "tl.liveWriting": "Writing the reply…",
  // A turn streaming a tool call's ARGUMENTS. `{bytes}` is the size so far — the one
  // thing that proves a three-minute `write_file` call is working, not wedged.
  "tl.liveComposing": "Composing a {tool} call…",
  "tl.liveComposed": " — {bytes} so far",
  "tl.liveTool": "Running {tool}",
  "tl.liveAwaiting": "Waiting for you to approve {tool}",
  "tl.liveFinishing": "Wrapping up…",
  "tl.liveOn": " on {target}",
  "tl.liveStep": "step {step}",
  "tl.liveSlow": "Still working — {elapsed} elapsed",
  "tl.liveAria": "Current activity",
  "tl.thoughtFor": "Thought for {duration}",
  "tl.thought": "Thought",
  "tl.replyFromThought": "Recovered from the model's reasoning — the turn ended without a separate reply.",
  "tl.stoppedReply": "Stopped by you — this is what the model had written when you pressed Stop.",
  "tl.stoppedBeforeStart": "Stopped by you before the run started — nothing was done.",
  "tl.you": "You",
  "tl.input": "Input",
  "tl.toolGroupCommands": "Ran commands ({count})",
  "tl.toolGroupUsed": "Used {tools} ({count})",
  "tl.toolGroupFailed": "{count} failed",
  "tl.toolGroupRetried": "{count} retried",
  "tl.toolGroupMemory": "Memory ({count})",
  // A `run.retry` step, as a muted line inside the turn's executions group.
  "tl.retryTruncated": "Response hit the output limit — retrying in smaller steps ({attempt} of {max})",
  "tl.retryMalformed": "Unreadable tool call — asking again ({attempt} of {max})",
  "tl.output": "Output",
  // A shell step renders as a terminal exchange — the command, then what it printed.
  // `{code}` is substituted by the renderer, not by l10n.
  "tl.noOutput": "No output",
  "tl.exitCode": "Exit {code}",
  "tl.error": "Error",
  "tl.loading": "Loading…",
  "tl.empty": "Ask BuilderForce to build or change something.",
  "tl.copy": "Copy",
  "tl.copied": "Copied",
  "tl.replay": "Send again",
  "tl.rateUp": "Good response",
  "tl.rateDown": "Bad response",
  "tl.apply": "Apply",
  "tl.createFile": "Create file",
  "tl.preview": "Preview",
  // The reply chip's account badges: a hosted runtime reached from this machine (Kimi Code) is the person's
  // OWN account; an engine that really runs on this device says so.
  "tl.accountOwn": "Your account",
  "tl.accountOnDevice": "On this device",
  // Evermind memory steps — recall before answering, a memory-first answer that skipped
  // the model, and learn / reconcile after. `{count}` / `{version}` / `{name}` /
  // `{projectId}` / `{reason}` are substituted by the renderer, not by l10n.
  "tl.recallTitle": "Recalled {count} memories from BuilderForce Memory v{version}",
  "tl.recallHint": "BuilderForce Memory recalled this project's prior learnings and grounded the answer on them.",
  "tl.memoryAnswerCache": "Answered from a saved reply — no model was called",
  "tl.memoryAnswerEvermind": "Answered by the project model v{version} — no other model was called",
  "tl.memoryAnswerHint": "This project's memory already held an answer to this exact question, so it was replayed instead of running a model.",
  "tl.memoryAnswerSymbols": "Answered from the workspace symbol index — no model was called",
  "tl.memoryAnswerSymbolsHint": "The request only asked where these names are defined, and the symbol index resolved every one of them, so the definitions were listed instead of running a model.",
  "tl.learnTitle": "Contributed this turn to the project model v{version}",
  "tl.learnHint": "This turn was contributed back to the project model — it will be merged into the learned model.",
  "tl.learnTargetContributed": "Contributed to {name} (project #{projectId} v{version})",
  "tl.learnTargetSkipped": "Skipped {name} (project #{projectId}) — {reason}",
  "tl.reconcileTitle": "Reconciled {count} learned memories in BuilderForce Memory v{version}",
  "tl.reconcileHint": "The answer restated these recalled learnings, so it updates them (write-through cognition).",
  // A run that moved models: the conversation fitted to the next model's window, or a
  // local-first turn that fell over. `{…}` are the renderer's tokens.
  "tl.modelMovePacked": "Conversation fitted to {models} — {dropped} earlier messages {how}, ~{tokens} tokens",
  "tl.modelMoveVerbatim": "Conversation handed to {models} in full, ~{tokens} tokens",
  "tl.modelMoveOverWindow": "It is still larger than the model’s context window.",
  "tl.modelMoveHowSummarized": "summarized",
  "tl.modelMoveHowRecalled": "replaced by recalled memory",
  "tl.modelMoveHowElided": "left out",
  "tl.modelMoveLocalFallback": "{from} could not take this turn — {to} answered it",
  "tl.modelMoveHint": "The run moved to another model, so the conversation was fitted to that model’s context window.",
  "tl.contextCompacted": "Context auto-compacted: older steps summarized into a memory ({count})",
  "tl.contextCompactedHint": "The conversation outgrew its working budget, so the older part was summarized into a memory note the model keeps working from. Nothing is deleted from this transcript.",
  "tl.showEarlier": "Show earlier steps ({count})",
  "tl.showNewer": "Show newer steps ({count})",
  "tl.jumpToLatest": "Jump to latest",
  // Run milestones + agent dispatch render as system ACTIVITY lines in the shared
  // transcript, composed client-side from each message's structured metadata. The
  // server records the FACTS in one language; these templates are what make the line
  // readable in the editor's. `{…}` are substituted by the renderer, not by l10n.
  "tl.activityStarted": "{agent} started working on {kind} #{ref}",
  "tl.activityCompleted": "{agent} finished {kind} #{ref}",
  "tl.activityCompletedWithLane": "{agent} finished {kind} #{ref} — moved to {lane}",
  "tl.activityFailed": "{agent}'s run on {kind} #{ref} failed",
  "tl.activityPaused": "{agent} paused on {kind} #{ref} — waiting on a human answer",
  "tl.activityPausedWithQuestion": "{agent} paused on {kind} #{ref} — needs an answer: {question}",
  "tl.activityResumed": "{agent} resumed work on {kind} #{ref}",
  "tl.activityCancelled": "{agent}'s run on {kind} #{ref} was cancelled",
  "tl.activityDispatched": "{agent} was assigned to {kind} #{ref}",
  // Composer + chrome (the sign-in / connecting states come from `authLabels`)
  "app.summarizeNeedsAccount": "Summarizing a chat needs a BuilderForce account. This conversation is only on this machine.",
  "app.newChat": "New chat",
  "app.conversation": "Conversation",
  "app.rename": "Rename chat",
  "app.renamePlaceholder": "Chat name",
  // The inline-editable chat title in the header: the button's accessible name, the
  // field's label, and the two outcomes (which are also Enter/Escape).
  // The actionable half of an entitlement error: the banner buttons take the user
  // to the page that unblocks the turn.
  "app.upgrade": "Upgrade",
  "app.upgradeToPlan": "Upgrade to {plan}",
  "app.addCard": "Add a card",
  // The `sign_in` verdict: no model can serve the turn (signed out, nothing local).
  "app.noModel": "No model is available. Sign in, or start a model on this device.",
  "app.copyChat": "Copy chat diagnostics (plan + usage + identity + BuilderForce model state + transcript)",
  // A copy that FAILED must read differently from one that never ran — the button
  // used to swallow every rejection, so a broken export looked like a dead control.
  "app.copyFailed": "Could not build the chat diagnostics report.",
  // Pending ask_user question, restated at the composer so a blocked chat is
  // answerable without hunting back through the transcript for its card.
  "app.askPending": "Answer needed",
  "app.askJumpTo": "Show in conversation",
  // Consolidate + Fork — rows in the composer's `/` menu (they act on the CHAT,
  // not the next turn), grouped there under the existing `app.conversation` heading.
  "app.sessionUnavailable": "Available once this chat has a few messages and no run in flight",
  "app.consolidate": "Consolidate",
  "app.consolidateHint": "Summarize this chat into a compact context the rest of the conversation builds on",
  "app.consolidating": "Consolidating…",
  "app.fork": "Fork",
  "app.forkHint": "Summarize this chat and continue in a new one from that summary",
  "app.forking": "Forking…",
  "app.forkTitle": "Fork of {title}",
  // Per-chat project-Evermind memory switch
  "app.memory": "Memory",
  "app.memoryOnHint": "Memory on — this chat recalls and learns from the project model",
  "app.memoryOffHint": "Memory off — this chat is a scratch space (no recall, no learning)",
  "app.memoryUnavailable": "This chat has no project memory to recall from — link it to a project first",
  "app.diagnostics": "Run connection diagnostics",
  "app.visualize": "Open the visualization beside the chat",
  "app.version": "BuilderForce extension version {version}",
  "app.remove": "Remove",
  // Composer toolbar (Claude-style + / menus, auto mode, dictation)
  "app.add": "Add",
  "app.options": "Options",
  // The composer's "who" controls — the shared brain-ui RecipientPicker ("To") and
  // PersonaPicker ("Acting as"), worded the same as the web composer's.
  "app.to": "To",
  "app.recipientPickerTitle": "Send to",
  "app.brainRecipientHint": "Runs it",
  "app.agentRecipientHint": "Replies & acts",
  "app.humanRecipientHint": "Notified",
  "app.messageParticipant": "Message {name}…",
  "app.mentionTitle": "Direct to",
  "app.mentionAgent": "Agent",
  "app.mentionHuman": "Person",
  // The `#`-ticket typeahead beside the `@`-mention one above. These three were the
  // only composer labels the webview asked for that the host never supplied, so they
  // fell through to their hardcoded English fallbacks in every locale — invisible,
  // because a fallback renders exactly like a translation nobody has checked.
  "app.ticketTagTitle": "Tag ticket",
  "app.ticketTagStatus": "Status",
  "app.ticketTagNoMatches": "No tickets found",
  // The empty-state rows of the `@` and `/` typeahead (the `/` one's heading and
  // Unavailable tag are the `/` menu's Actions-tab words, already in this bundle).
  "app.mentionNoMatches": "No one to direct to",
  "app.commandNoMatches": "No matching commands",
  "app.actingAs": "Acting as",
  "app.personaTitle": "Brain agent or persona",
  "app.defaultBrain": "Default Brain",
  "app.personas": "Personas",
  "app.assignedAgents": "Assigned agents",
  "app.persona.modality.designer": "Website",
  "app.persona.modality.mobile": "Mobile",
  "app.persona.modality.webmobile": "Web + Mobile",
  "app.persona.modality.finetune": "Fine-tune",
  "app.persona.modality.voice": "Voice",
  // Chat | Work — the CONVERSATION's mode (migration 0409), not an editor setting.
  // The same chat opened on the web reads the same mode, which is the whole point:
  // one conversation means one thing on every surface.
  // The "Changes (N)" pill in the ticket rail — the chat's own "this turn left
  // code on disk" signal — and the drawer it opens. The pill word is the SAME
  // source string as the Changes sidebar's title, and the status words are the
  // ones `pendingChangesTree.ts` renders, so one catalog entry serves both.
  "changes.pill": "Changes",
  "changes.summary": "{count} uncommitted changes",
  "changes.summaryOne": "1 uncommitted change",
  "changes.hint": "Changed in your workspace and not committed yet.",
  "changes.review": "Review",
  "changes.staged": "staged",
  "changes.status.modified": "modified",
  "changes.status.added": "added",
  "changes.status.deleted": "deleted",
  "changes.status.renamed": "renamed",
  "changes.status.untracked": "new",
  "changes.status.conflict": "conflict",
  "changes.status.typechange": "type changed",
  "app.mode": "Mode",
  "app.modeChat": "Chat",
  "app.modeChatHint": "Just answer — read and reason as much as needed, but do not open or dispatch board work",
  "app.modeWork": "Work",
  "app.modeWorkHint": "Turn what we agree into tracked work — open the ticket, staff it, and dispatch an agent to run it",
  "app.uploadFile": "Upload from computer",
  "app.uploading": "Uploading…",
  // A composer chip uploads behind itself; Send waits for it, and refuses while one failed.
  "app.attachmentUploading": "Uploading",
  "app.attachmentFailed": "Upload failed",
  "app.sendWaitsForUploads": "Your message will send as soon as the attachments finish uploading.",
  "app.sendBlockedByFailedUpload": "An attachment could not be uploaded. Remove it, or attach it again, before sending.",
  // The attachment preview (a turn's picture/file and a composer chip open the same one).
  "att.open": "Open preview",
  "att.dialog": "Attachment preview",
  "att.close": "Close preview",
  "att.download": "Download",
  "att.downloading": "Downloading…",
  "att.downloaded": "Saved",
  "att.downloadFailed": "Download failed",
  "att.noPreview": "No preview for this kind of file",
  "att.image": "Image",
  "att.unavailable": "This file is no longer available to download",
  // The webview refuses an oversized file before its bytes cross to the host; `{name}` /
  // `{limit}` are filled by the webview (the same sentence the host uses).
  "att.tooLarge": ["{0} is too large to download here: the limit is {1} MB.", "{name}", "{limit}"],
  "app.addContext": "Add context",
  "app.browseWeb": "Browse the web",
  "app.on": "On",
  "app.off": "Off",
  "app.effort": "Effort",
  "app.effortQuick": "Quick",
  "app.effortBalanced": "Balanced",
  "app.effortThorough": "Thorough",
  // What each Effort level actually does. `{answer}` is the level's max answer
  // tokens, substituted client-side (same convention as `app.forkTitle`'s
  // `{title}`); `app.effortDescThinking` is appended only when Thinking is on,
  // with `{thinking}` = the level's thinking budget.
  "app.effortDesc.quick": "Fastest and cheapest — short, direct answers. Up to {answer} answer tokens.",
  "app.effortDesc.balanced": "The default — normal depth. Up to {answer} answer tokens.",
  "app.effortDesc.thorough": "Deepest and slowest — exhaustive, verifies its work. Up to {answer} answer tokens.",
  "app.effortDescThinking": "+ {thinking} thinking tokens.",
  "app.thinking": "Thinking",
  "app.executionSteps": "Show execution steps",
  // Thinking toggle description — `{budget}` is the current effort's thinking budget.
  "app.thinkingOnDesc": "The model reasons before answering, with a {budget}-token thinking budget at this effort. Slower, better on hard problems.",
  "app.thinkingOffDesc": "Off — the model answers directly. Turn on for a reasoning pass before the answer.",
  "app.contextMeterHint": "Context: {used} of {limit} tokens on the last turn ({percent}). Older history is auto-compacted as it fills.",
  "app.contextMeterHintTokens": "Context: {used} tokens on the last turn. Older history is auto-compacted as it fills.",
  // The `/` menu's own chrome. The model ROWS' copy (categories, funding lines,
  // Auto/Pool/Evermind naming) is not here: it is shared with the host's
  // `Change model` QuickPick and travels as `init.modelLabels`
  // (see `modelChoiceLabels.ts`), so the two pickers cannot word the same row
  // differently.
  "app.model": "Model",
  "app.modelInUse": "Model in use",
  "app.searchModels": "Search models…",
  "app.filterModels": "Filter models",
  "app.noModels": "No matching models",
  "app.all": "All",
  "app.modelLocked": "Model choice needs a paid plan or a connected provider account.",
  "app.accountSettings": "Account settings",
  "app.status": "Status",
  "app.statusLoading": "Loading account…",
  "app.account": "Account",
  "app.usage": "Usage",
  "app.plan": "Plan",
  "app.resets": "Resets",
  "app.unlimited": "Unlimited",
  "app.managePlan": "Manage plan",
  "app.autoModeHint": "Auto-approve tool actions without asking",
  // The Auto chip beside Send: its name, and what pressing it does (on / off).
  "app.autoChip": "Auto",
  "app.autoChipOnHint": "Auto is on: tool actions are approved without asking. Click to turn off.",
  "app.autoChipOffHint": "Auto is off: tool actions ask first. Click to approve them automatically.",
  "app.pickModel": "Change model",
  "app.dictate": "Dictate",
  "app.stopDictation": "Stop dictation",
  "app.send": "Send",
  "app.stop": "Stop",
  // Pause / Resume beside Stop: the run held at its next step boundary, and let go on from there.
  "app.pause": "Pause",
  "app.resume": "Resume",
  // Steer-while-running (PRD 35 E10): a message sent during a run goes INTO it now;
  // "Queue for after" (its button, or Alt/⌥+Enter — `{keys}`, per platform) holds it,
  // drained one per completed run.
  "app.queueSend": "Send into the running turn now",
  "app.queueHold": "Queue message — sends when the current run finishes",
  "app.queueAfter": "Queue for after the run ({keys})",
  "app.queueAfterShort": "Queue",
  "app.queuedLabel": "Queued for after the run",
  "app.queuedHint": "Queued — sends when the run finishes",
  // Fixed next-step chips over an empty composer (never a model call).
  "app.suggestions": "Suggested next steps",
  "app.suggestReview": "Review my changes",
  "app.suggestReviewPrompt": "Review my uncommitted changes and point out anything risky.",
  "app.suggestTests": "Write tests",
  "app.suggestTestsPrompt": "Write tests for the file I have open.",
  "app.suggestExplain": "Explain this file",
  "app.suggestExplainPrompt": "Explain how the file I have open works.",
  "app.placeholder": "Ask BuilderForce to build or change something…",
  "app.confirmRun": "Run {name}?",
  "app.approve": "Approve",
  "app.cancel": "Cancel",
  "app.always": "Always",
  "app.confirmAria": "Approve this action",
  "app.confirmEvidence": "Checks: {evidence}",
  "app.dismiss": "Dismiss",
  // A thumb (rating) that could not be saved; `{reason}` is substituted by the webview.
  "app.ratingSaveFailed": "Could not save your rating: {reason}",
  "app.commandRunning": "Running…",
  "app.commandInterrupted": "Interrupted — no reply was recorded.",
  "app.commandNoChat": "There is no chat to record the command in.",
  "app.reconnect": "Reconnect",
  "app.byoUnused": "Your connected {provider} account couldn’t be used this run (its token looks expired or revoked), so it ran on the shared model pool instead of your own model. Reconnect it in the web app under Settings ▸ API Keys.",
  "app.byoHostNotTrusted": "Your {provider} account can only be reached through an agent host, and no host online now was registered by a workspace manager or by you, so this run used the shared model pool instead of your own model. Ask a manager to register the host, or connect one of your own.",
  "app.byoOtherWorkspace": "Your {provider} account is connected in a DIFFERENT workspace, so this run used the shared model pool instead of your own model. Switch to that workspace, or connect it in this one under Settings ▸ API Keys.",
  "app.taskSeed": "Let's work on {task}.",
  "app.taskSeedDispatched": "I just dispatched {task} to run on the platform. Check the latest execution's status and trace, then help me follow up.",
  // A webview → host request hit the 300 s bridge timeout because the extension host
  // was too busy to answer (a heavy local-first bind, a knowledge load). Say so in
  // the editor's language instead of a raw "Request timed out".
  "app.hostBusy": "The extension was busy and could not answer in time — the request timed out. This is usually a heavy local load (chat history or knowledge). Open the BuilderForce output channel to see any stall warnings, then try again.",
  // The composer's agent picker group for the local coding agents (Claude Code, Codex, ...).
  "app.localAgentsManage": "Manage local agents…",
  "app.localAgentsRefresh": "Re-detect agents",
  "app.localAgentUnavailable": "Not installed",
  // The mermaid / chart / chart3d cards drawn inline in a reply (brain-ui `/diagrams`).
  "diag.showSource": "Show source",
  "diag.hideSource": "Hide source",
  "diag.copy": "Copy",
  "diag.copied": "Copied",
  "diag.copyFailed": "Copy failed",
  "diag.rendering": "Rendering diagram…",
  "diag.kindDiagram": "Diagram",
  "diag.kindChart": "Chart",
  "diag.kindChart3d": "3D chart",
  "diag.dragToRotate": "Drag to rotate",
  "diag.noWebgl": "3D view is unavailable here — showing the data as a table.",
  "diag.renderFailed": "Could not draw this block",
  "diag.invalidDiagram": "Invalid diagram",
}, {
  "tl.assistant": "BuilderForce",
  "app.brainRecipient": "BuilderForce",
  "app.persona.modality.evermind": "BuilderForce Models",
});
