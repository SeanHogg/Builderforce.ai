# @seanhogg/builderforce-agent-tools

The Builderforce agent tool contract: tool definitions, capability gating, the
registry and the built-in toolset. The cloud (Worker) and on-prem (Node) engines
share it.

```bash
npm install @seanhogg/builderforce-agent-tools
```

ESM only. Requires Node 22.15 or newer.

## Use

```ts
import { defineTool, ToolRegistry } from '@seanhogg/builderforce-agent-tools';

const echo = defineTool({
  name: 'echo',
  description: 'Return the given text.',
  parameters: {
    type: 'object',
    properties: { text: { type: 'string' } },
    required: ['text'],
  },
  execute: async ({ text }) => ({ data: { ok: true, text } }),
});

const registry = new ToolRegistry([echo]);
// The schemas to offer the model on a surface with these capabilities.
const schemas = registry.schemasForCapabilities(new Set());
```

A tool lists the capabilities it needs in `requires`. The registry offers and runs
it only where the host provides them.

## Entry points

- **The package root** imports no Node builtins, so it also runs in a Worker.
- **The `./node-*` subpaths** need Node. They cover the file system, processes, Git,
  the code index and the scanner, for example
  `@seanhogg/builderforce-agent-tools/node-symbols`.

All subpaths have type declarations except `./node-scan`, which is plain JavaScript.

### Browser and Worker

| Area | Subpaths |
|---|---|
| Built-in tools: catalog, schemas and cloud selection | `./builtin`, `./builtin/definitions`, `./builtin/builtinToolSchema`, `./builtin/cloudAgentToolset` |
| Browser tab tools | `./browser` |
| Coding tools over a file system you supply | `./workspace`, `./memory-workspace-fs`, `./watch-port` |
| Agent-to-agent messages over HTTP | `./a2a`, `./a2a/sse` |
| Loop and progress guards for a run | `./run-guards`, `./gate-lowering` |
| What a change did to the code, and predictions about it | `./run-delta`, `./run-delta/contract`, `./run-delta/predict`, `./run-delta/run-ids`, `./commit-intent` |
| Code scanning and security checks | `./scan`, `./code-shield`, `./code-shield/sha256` |
| Engineering standards a run reads | `./standards` |
| Code knowledge graph, index and recorded runs | `./knowledge`, `./knowledge-index`, `./run-traces` |
| Text from PDF, Office and OpenDocument files | `./documents` |
| Answers and actions that need no model call | `./prefetch` |
| Helpers | `./sampling`, `./time-budgeted-yield`, `./gateway-error` |

### Node only

| Area | Subpaths |
|---|---|
| Workspace MCP server | `./workspace-mcp` |
| Files and paths | `./node-workspace`, `./node-workspace-fs`, `./node-path`, `./node-watch-port`, `./node-index-layout` |
| Search and symbols | `./node-text-search`, `./node-symbols`, `./node-file-facts`, `./node-code-index`, `./node-code-index/sqlite-memory` |
| Git | `./node-git-history`, `./node-git-ignore`, `./node-git-remote`, `./node-git-start-gate` |
| Processes and shells | `./node-process`, `./node-posix-shell` |
| Scanner | `./node-scan` |
| Knowledge and local storage | `./node-knowledge-store`, `./node-local-sqlite` |
| Local models and research | `./node-bfi-host`, `./node-research` |
| Tool detection for prefetch | `./node-prefetch` |
| Builderforce Desktop client | `./node-desktop` |

## Source

This folder only builds and publishes the package. The source is in
[`packages/agent-tools`](https://github.com/SeanHogg/Builderforce.ai/tree/main/packages/agent-tools),
bundled with the private `@builderforce/*` packages it uses. Its version must match the
source package's version, so bump both `package.json` files for a release.

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.
