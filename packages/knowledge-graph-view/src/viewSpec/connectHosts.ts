/** The tools an agent can come from (mockup 697-703). Everything ships inside the VSIX; Connect installs the adapter from it. */
import type { ConnectHost } from './agentWorldTypes';

export const CONNECT_HOSTS: readonly ConnectHost[] = [
    { id: 'builderforce', title: 'BuilderForce chats', tag: 'built in', detail: 'Every chat in the VSIX appears with its Lead and subagents. Clicking a Lead switches the chat.' },
    { id: 'claude-code', title: 'Claude Code', tag: 'automatic · subagents', connectable: true, detail: "Adds the VSIX's hooks plugin to Claude Code's settings. Sessions, tool calls and subagents report themselves." },
    { id: 'mcp', title: 'Cursor · Codex · Cline · Copilot agent mode', tag: 'self-reported', connectable: true, detail: "Registers the VSIX's bundled MCP server (world_report) in each tool's MCP config. The hub's file watcher still attributes their edits." },
    { id: 'extensions', title: 'Other VS Code extensions', tag: 'automatic', detail: "Through the BuilderForce extension's exported API: join(), tool(), spawn(), leave()." },
    { id: 'workforces', title: 'Workforces', tag: 'built in', detail: "A workforce's events fold into the same world: departments, messages, sources, approvals and budget." },
];
