---
title: Pi 开发工作流程
x-i18n:
  generated_at: "2026-02-03T10:07:59Z"
  model: claude-opus-4-5
  provider: pi
  source_hash: 65bd0580dd03df05321ced35a036ce6fb815ce3ddac1d35c9976279adcbf87c0
  source_path: pi-dev.md
  workflow: 15
---

# Pi 开发工作流程

本指南总结了在 BuilderForce Agents 中开发 Pi 集成的合理工作流程。

## 类型检查和代码检查

- 类型检查和构建：`pnpm --dir agent-runtime build`
- 代码检查：`pnpm --dir agent-runtime lint`
- 格式检查：`pnpm --dir agent-runtime format`
- 推送前完整检查：`pnpm --dir agent-runtime lint && pnpm --dir agent-runtime build && pnpm --dir agent-runtime test`

## 运行 Pi 测试

Pi 集成没有专用的测试脚本。Pi 集成位于 `agent-runtime/src/agents/embedded-*`（嵌入式运行器和 `subscribeEmbeddedSession`），其测试通过 `agent-runtime` 自身的测试脚本运行，并筛选到这些文件：

```bash
# 单元测试
pnpm --dir agent-runtime test:fast src/agents/embedded-

# 端到端测试（embedded-runner.*.e2e.test.ts、embedded-subscribe.*.e2e.test.ts）
pnpm --dir agent-runtime test:e2e src/agents/embedded-
```

要包含执行真实提供商行为的实时测试（`test:live` 会设置 `BUILDERFORCE_AGENTS_LIVE_TEST=1`）：

```bash
pnpm --dir agent-runtime test:live src/agents/embedded-runner
```

## 手动测试

推荐流程：

- 以开发模式运行 Gateway 网关：
  - `pnpm --dir agent-runtime gateway:dev`
- 直接触发智能体：
  - `pnpm --dir agent-runtime builderforce agent --message "Hello" --thinking low`
- 使用 TUI 进行交互式调试：
  - `pnpm --dir agent-runtime tui`

对于工具调用行为，提示执行 `read` 或 `exec` 操作，以便查看工具流式传输和负载处理。

## 完全重置

状态存储在 BuilderForce Agents 状态目录下。默认为 `~/.builderforce`。如果设置了 `BUILDERFORCE_AGENTS_STATE_DIR`，则使用该目录。

要重置所有内容：

- `builderforce.json` 用于配置
- `credentials/` 用于认证配置文件和 token
- `agents/<agentId>/sessions/` 用于智能体会话历史
- `agents/<agentId>/sessions.json` 用于会话索引
- `sessions/` 如果存在旧版路径
- `workspace/` 如果你想要一个空白工作区

如果只想重置会话，删除该智能体的 `agents/<agentId>/sessions/` 和 `agents/<agentId>/sessions.json`。如果不想重新认证，保留 `credentials/`。

## 参考资料

- https://builderforce.ai/docs/help/testing
- https://builderforce.ai/docs/start/getting-started
