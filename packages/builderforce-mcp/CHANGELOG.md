# Changelog

## 0.2.0

- **Breaking: the `./canvas` export is removed** (`canvasMcpCatalog`, `canvasMcpToolEntries`, `canvasApiHost`, `CanvasMcpHost`, `CANVAS_MCP_SURFACE`). It had no production caller: the platform `/mcp` server already serves the same `canvas.*` catalog as built-in tools (`api/src/application/llm/builtin/canvasBoardTools.ts`), and a headless workforce reaches a board through `POST /api/workforce/canvas-tool` (`createCanvasToolHttpClient` in `@builderforce/agent-workforce`). Migrate by connecting to the platform MCP server for the canvas tools.
