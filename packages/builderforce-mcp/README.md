# @seanhogg/builderforce-mcp

Builderforce MCP contracts, tool policy, SDK transports and platform relay.

```bash
npm install @seanhogg/builderforce-mcp
```

## Subpath exports

| Subpath | What it is |
|---|---|
| `.` | Tool entry contracts, tool policy (`protectToolOutput`, `safeToolError`), tool naming the platform relay, and the schema converters `toMcp`, `fromMcp`, `toOpenAI`, `toAnthropic` and `normalizeInputSchema`. |
| `./policy` | Tool policy: a tool's failure text as a model may read it, with secrets redacted and fitted to the tool's output cap. Also `canCallTool`, the approval gate below. |
| `./protocol` | The protocol envelope for rejections at the HTTP boundary, before SDK dispatch. |
| `./server` | `createMcpServer`, stateless and streaming HTTP serving, and `withInProcessMcp`. |
| `./client` | `createMcpHttpClient`, `McpAuthChallenge` and session-expiry checks. |
| `./config` | Reads and writes MCP server entries in each host's config (`readMcpConfig`, `writeMcpConfig`). |
| `./stdio` | `serveStdioMcp` and `createMcpStdioClient`. |

## Approval gate

`createMcpServer` checks every call with `canCallTool(gate, tool, args)`. Your gate has two optional functions:

- `allows(tool)`: whether the caller may use the tool at all.
- `approveWrite(tool, args)`: whether this write may run. Any tool not marked as a read needs it, and is **refused** when the function is missing or does not return `true`.

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.
