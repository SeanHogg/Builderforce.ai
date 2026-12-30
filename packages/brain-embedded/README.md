# @seanhogg/builderforce-brain-embedded

The **headless core of the Brain**. There is ONE Brain, and every BuilderForce
surface mounts this core: the web Brain panel, Canvas, Studio, the VS Code
extension and Rovr (the Chrome side panel). It is not a widget for third-party
or external websites. The core covers the conversation and run hooks, the
**MCP-style action registry**, persistence ports, model routing and the `/`
composer-command pipeline. [`@seanhogg/builderforce-brain-ui`](../brain-ui)
is its presentation layer. Everything surface-specific (auth, persistence, system
prompts) is **injected** by the surface that mounts it, so the package itself
ships no app coupling.

## Where this fits
Part of BuilderForce's **Idea → Make → Run → Measure → Reach** method ([definitions](../../docs/specs/README.md)). This package serves **Idea** and **Make**: it is the core of the Brain assistant that turns a question into a plan and then into action.

```bash
npm install @seanhogg/builderforce-brain-embedded
```

Peer deps: `react >=18`, `react-dom >=18`. Runtime dependencies:
`@mlc-ai/web-llm`, `@seanhogg/builderforce-memory` and
`@seanhogg/builderforce-memory-engine`.

### Subpath exports

The React-free parts have their own entries, so a non-React host can import them
without the hook layer:

| Subpath | What it is |
|---|---|
| `./chatError` | Chat request errors and the one classifier that decides what a user can do about one. |
| `./bfi` | The loader of the vendored `@seanhogg/bfi-web` engine (not published), kept off the root. |
| `./pendingWords` | Unsaved words kept on the device so a reload before the save lands does not lose them. |
| `./runFindings` | The pure run-findings detectors run over a chat's journal. |
| `./composerCommands` | The composer command registry, its deterministic parser and the `/help` model. |

## Quick start

A surface mounts one `<BrainProvider config={...}>` high in its tree, wraps pages
in the action + context providers, then drives the conversation with the hooks.

```tsx
import {
  BrainProvider, BrainActionsProvider, BrainContextProvider,
  useBrainChats, useBrainConversation, useBrainActions,
  type BrainConfig,
} from '@seanhogg/builderforce-brain-embedded';

const config: BrainConfig = {
  transport: {
    baseUrl: 'https://api.builderforce.ai',
    // Return the current bearer token. This is the signed-in
    // user's own session token — never a bfk_* secret. See "Auth" below.
    getToken: () => sessionStore.token,
    onUnauthorized: () => refreshToken(),
  },
  persistence: myBrainApiClient,            // conforms to BrainPersistenceAdapter
  resolveSystemPrompt: () => 'You are a helpful build assistant.',
};

function App() {
  return (
    <BrainProvider config={config}>
      <BrainActionsProvider>
        <BrainContextProvider>
          <YourBrainUI />
        </BrainContextProvider>
      </BrainActionsProvider>
    </BrainProvider>
  );
}
```

The package is **headless** — you render the UI. `useBrainChats` gives you the
chat list + CRUD; `useBrainConversation` gives you messages, `send()`, streaming
text, attachments, and the agentic tool-call loop.

## Run control

| Export | What it does |
|---|---|
| `stopRun` | Stops the run of a chat |
| `pauseRun`, `resumeRun`, `useRunPause` | Holds and resumes a run. The hook returns nothing when the run cannot be paused |
| `queueRunSteering` | Adds a message to a run that is already working |
| `useRunSnapshot` | The live state of one run, for rendering |

## Model failover

`resolveFailoverPolicy` decides what happens when a model fails: the gateway handles it, the next model on the person's own list is tried, or the turn stops. Switching away from a model the person picked is off by default (`autoSelectOnFailover`). `createModelFallbackChannel` tells the UI when a model changed.

## MCP-style extension contract (client tools)

A "Brain extension" is a tool the assistant can call. Declare it with
`useRegisterBrainActions` while your component is mounted — the Brain advertises
it to the model and runs your `run(args)` handler when the model calls it, then
feeds the result back into the conversation. **Your code never touches the LLM.**

```tsx
import { useRegisterBrainActions, type BrainAction } from '@seanhogg/builderforce-brain-embedded';
import { useMemo } from 'react';

function CheckoutTools() {
  const actions = useMemo<BrainAction[]>(() => [{
    // Flat snake_case names round-trip cleanly through the gateway.
    name: 'apply_discount',
    description: 'Apply a discount code to the current cart.',
    parameters: {
      type: 'object',
      properties: { code: { type: 'string' } },
      required: ['code'],
    },
    run: async ({ code }: { code: string }) => cart.applyDiscount(code),
  }], []);

  useRegisterBrainActions(actions);  // no-op if no provider is mounted
  return null;
}
```

`BrainAction` is the contract: `{ name, description, parameters (JSON Schema), run }`.
Registrations are last-writer-wins by `name` and auto-unregister on unmount.

## Auth

First-party surfaces sign in with the user's own session token, supplied through
`BrainTransport.getToken`. The Brain is never embedded in other websites.

## Persistence adapter

`config.persistence` must implement `BrainPersistenceAdapter`
(`listChats`, `getChat`, `createChat`, `updateChat`, `deleteChat`,
`archiveChat`, `summarizeChat`, `getMessages`, `sendMessages`, `setMessageFeedback`, `upload`,
`uploadUrl`). The Builderforce `/api/brain` client matches it as-is; a surface
with a different store (local-first, extension host) conforms to the same
signatures. `createBrainRestPersistence` and `createLocalBrainPersistence` are ready-made adapters.

These methods are optional. Leave one out and that feature is off or falls back:

| Method | Adds |
|---|---|
| `listArchivedChats` | The archived chats list |
| `getMessagesForChats` | Reading several chats at once |
| `subscribeMessages`, `markChatRead` | Live message updates and unread badges |
| `requestAgentReply` | Replies from an invited agent |
| `bindChat` | Linking a local chat to a server chat |
| `keepLocal`, `signedUploadUrl` | Attachments that stay on the device, and short-lived links for large images |

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.

The package contains code ported from OpenClaw: any copy must also keep the notices in [THIRD_PARTY_NOTICES](./THIRD_PARTY_NOTICES).
