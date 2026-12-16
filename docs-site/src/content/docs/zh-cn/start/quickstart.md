---
read_when:
  - 你希望以最快的方式从安装到运行一个可用的 Gateway 网关
summary: 安装 BuilderForce Agents，完成 Gateway 网关新手引导，并配对你的第一个渠道。
title: 快速开始
x-i18n:
  generated_at: "2026-02-04T17:53:21Z"
  model: claude-opus-4-5
  provider: pi
  source_hash: 3c5da65996f89913cd115279ae21dcab794eadd14595951b676d8f7864fbbe2d
  source_path: start/quickstart.md
  workflow: 15
---

<Note>
BuilderForce Agents 需要 Node 22 或更新版本。
</Note>

## 安装

<Tabs>
  <Tab title="npm">
    ```bash
    npm install -g @seanhogg/builderforce-agents@latest
    ```
  </Tab>
  <Tab title="pnpm">
    ```bash
    pnpm add -g @seanhogg/builderforce-agents@latest
    ```
  </Tab>
</Tabs>

## 新手引导并运行 Gateway 网关

<Steps>
  <Step title="新手引导并安装服务">
    ```bash
    builderforce onboard --install-daemon
    ```
  </Step>
  <Step title="配对 WhatsApp">
    ```bash
    builderforce channels login
    ```
  </Step>
  <Step title="启动 Gateway 网关">
    ```bash
    builderforce gateway --port 18789
    ```
  </Step>
</Steps>

完成新手引导后，Gateway 网关将通过用户服务运行。你也可以使用 `builderforce gateway` 手动启动。

<Info>
之后在 npm 安装和 git 安装之间切换非常简单。安装另一种方式后，运行
`builderforce doctor` 即可更新 Gateway 网关服务入口点。
</Info>

## 从源码安装（开发）

```bash
git clone https://github.com/SeanHogg/Builderforce.ai.git
cd Builderforce.ai
pnpm install --filter "{./agent-runtime/**}..."
pnpm --dir agent-runtime ui:build
pnpm --dir agent-runtime build
builderforce onboard --install-daemon
```

如果你还没有全局安装，可以在仓库根目录中通过 `pnpm --dir agent-runtime builderforce ...` 运行新手引导。

## 多实例快速开始（可选）

```bash
BUILDERFORCE_AGENTS_CONFIG_PATH=~/.builderforce/a.json \
BUILDERFORCE_AGENTS_STATE_DIR=~/.builderforce-a \
builderforce gateway --port 19001
```

## 发送测试消息

需要一个正在运行的 Gateway 网关。

```bash
builderforce message send --target +15555550123 --message "Hello from BuilderForce Agents"
```
