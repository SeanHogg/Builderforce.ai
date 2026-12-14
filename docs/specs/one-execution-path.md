# One execution path in the VS Code chat

## Before

The panel accepted a turn in the composer. The webview run driver posted `run.start` to the panel bridge. The verb router forwarded a Brain turn to the gated host start. That wrapper allocated the run identity, opened its journal and captured its change-set baseline. The host then resolved policy, directives, workspace grounding, chat identity, tools and model transport. The Brain preamble prepared the conversation, the kernel requested a model and dispatched tools, and the host relayed the result to the webview.

| Branch | Where the turn went |
| --- | --- |
| A · Local ACP agent | The verb router sent the turn directly to the local agent runner. It bypassed the gated run identity, journal and change set. |
| B · Prefetch or memory | The preamble could return a complete answer before the first model call. |
| C · Context pack | Context gathering could satisfy the request inside the kernel before dispatching a model. |
| D · Participant ACP transport | The native editor participant could invoke its agent transport outside the panel message bridge. |
| E · Composer command | The command registry classified the line and the host returned a command reply directly to the composer. |

The host recorded workflow spans in its run cell, separately from tool and model trace steps. The panel received the trace alone. Copy diagnostics therefore counted zero observed workflow stages, even for a run that called a model and tools.

## After

Panel turns and child runs enter `gateStarts`. The journal and change-set operations share the execution ID supplied to the executor. A kernel turn and a turn on `local-agent:<id>` each report under that ID. A child carries its parent execution ID as well as its reusable chat key.

| Operation | What the time covers |
| --- | --- |
| `host_journal`, `host_change_set` | Opening the run record and capturing the workspace baseline |
| `host_policy_gates`, `host_directives`, `host_grounding` | Reading policy, instructions and workspace context |
| `host_identity_bind`, `host_tool_catalog`, `host_model_setup` | Resolving the chat identity, building tools and selecting the model transport |
| Kernel and dispatch operations | Model requests, tool dispatch and governance inside the kernel |
| `acp_turn`, `acp_outcome` | The local agent session turn and its outcome |
| `answered_prefetch`, `answered_memory`, `answered_context_pack` | The path that returned a complete answer without a model call |

The panel mirrors workflow and trace deltas. The chat keeps closed spans together in a diagnostic metadata row for each execution. Copy diagnostics merges recovered and live spans. The text and JSON execution paths group repeated operations with their count and summed duration and attach child executions to their parent. Cloud and relay sinks use their existing timeline and tool-audit rows.

## Stop

A Stop reaches the local agent and the Brain host. The gate remembers Stop for starts still capturing a baseline. The host checks again between setup steps. The child registry marks live descendants stopped, interrupts their work and releases the owner’s finish hold. The ACP transport receives cancellation through its run signal. The same signal aborts model streams, ends agent waits, kills command process trees and requests cancellation of cloud executions submitted by the run. The stop latency appears as `finish.user_stop`. A late child report cannot initiate another turn. Held composer messages remain visible in the stopped chat.

## Comparing captures

Use the same workspace, executor, model pick and prompt on both builds. Copy diagnostics after each run settles. Record the run ID, entry point and whether caches were warm. Compare `observedStages`, each operation’s count and summed milliseconds, and the execution’s elapsed time. Nested spans overlap, so summing every operation would overstate elapsed time. For Stop, copy after the child tree settles and compare the duration and status of `finish.user_stop`. A missing stage in an older capture is an unmeasured operation.
