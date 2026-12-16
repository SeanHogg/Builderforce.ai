---
summary: "Install BuilderForce Agents — installer script, npm/pnpm, from source, Docker, and more"
read_when:
  - You need an install method other than the Getting Started quickstart
  - You want to deploy to a cloud platform
  - You need to update, migrate, or uninstall
title: "Install"
---

# Install

Already followed [Getting Started](/start/getting-started)? You're all set — this page is for alternative install methods, platform-specific instructions, and maintenance.

## System requirements

- **[Node 22+](/install/node)** (the [installer script](#install-methods) will install it if missing)
- macOS, Linux, or Windows
- `pnpm` only if you build from source

<Note>
On Windows, we strongly recommend running BuilderForce Agents under [WSL2](https://learn.microsoft.com/en-us/windows/wsl/install).
</Note>

## Install methods

<Tip>
The **installer script** is the recommended way to install BuilderForce Agents. It handles Node detection, installation, and onboarding in one step.
</Tip>

<AccordionGroup>
  <Accordion title="Installer script" icon="rocket" defaultOpen>
    Installs the `@seanhogg/builderforce-agents` npm package (the `builderforce` CLI) globally. With a workspace token from [builderforce.ai/workforce](https://builderforce.ai/workforce), it also registers this machine and starts the gateway.

    <Tabs>
      <Tab title="macOS / Linux / WSL2">
        ```bash
        curl -fsSL https://builderforce.ai/install.sh | bash
        ```
      </Tab>
      <Tab title="Windows (PowerShell)">
        ```powershell
        iwr -useb https://builderforce.ai/install.ps1 | iex
        ```
      </Tab>
    </Tabs>

    The script needs Node.js 20+ and npm already on your `PATH`. Without a workspace token it stops after installing; run `builderforce onboard --install-daemon` next.

    To register with a token but not start the gateway yet:

    <Tabs>
      <Tab title="macOS / Linux / WSL2">
        ```bash
        curl -fsSL https://builderforce.ai/install.sh | BUILDERFORCE_NO_START=1 bash
        ```
      </Tab>
      <Tab title="Windows (PowerShell)">
        ```powershell
        & ([scriptblock]::Create((iwr -useb https://builderforce.ai/install.ps1))) -NoStart
        ```
      </Tab>
    </Tabs>

    For all flags, env vars, and CI/automation options, see [Installer internals](/install/installer).

  </Accordion>

  <Accordion title="npm / pnpm" icon="package">
    If you already have Node 22+ and prefer to manage the install yourself:

    <Tabs>
      <Tab title="npm">
        ```bash
        npm install -g @seanhogg/builderforce-agents@latest
        builderforce onboard --install-daemon
        ```

        <Accordion title="sharp build errors?">
          If you have libvips installed globally (common on macOS via Homebrew) and `sharp` fails, force prebuilt binaries:

          ```bash
          SHARP_IGNORE_GLOBAL_LIBVIPS=1 npm install -g @seanhogg/builderforce-agents@latest
          ```

          If you see `sharp: Please add node-gyp to your dependencies`, either install build tooling (macOS: Xcode CLT + `npm install -g node-gyp`) or use the env var above.
        </Accordion>
      </Tab>
      <Tab title="pnpm">
        ```bash
        pnpm add -g @seanhogg/builderforce-agents@latest
        pnpm approve-builds -g        # approve @seanhogg/builderforce-agents, node-llama-cpp, sharp, etc.
        builderforce onboard --install-daemon
        ```

        <Note>
        pnpm requires explicit approval for packages with build scripts. After the first install shows the "Ignored build scripts" warning, run `pnpm approve-builds -g` and select the listed packages.
        </Note>
      </Tab>
    </Tabs>

  </Accordion>

  <Accordion title="From source" icon="github">
    For contributors or anyone who wants to run from a local checkout.

    <Steps>
      <Step title="Clone and build">
        Clone the [BuilderForce Agents repo](https://github.com/SeanHogg/Builderforce.ai) and build:

        ```bash
        git clone https://github.com/SeanHogg/Builderforce.ai.git
        cd Builderforce.ai
        pnpm install --filter "{./agent-runtime/**}..."
        pnpm --dir agent-runtime ui:build
        pnpm --dir agent-runtime build
        ```
      </Step>
      <Step title="Link the CLI">
        Make the `builderforce` command available globally:

        ```bash
        pnpm --dir agent-runtime link --global
        ```

        Alternatively, skip the link and run commands via `pnpm --dir agent-runtime builderforce ...` from the repo root.
      </Step>
      <Step title="Run onboarding">
        ```bash
        builderforce onboard --install-daemon
        ```
      </Step>
    </Steps>

    For deeper development workflows, see [Setup](/start/setup).

  </Accordion>
</AccordionGroup>

## Other install methods

<CardGroup cols={2}>
  <Card title="Docker" href="/install/docker" icon="container">
    Containerized or headless deployments.
  </Card>
  <Card title="Podman" href="/install/podman" icon="container">
    Rootless container: run `setup-podman.sh` once, then the launch script.
  </Card>
  <Card title="Nix" href="/install/nix" icon="snowflake">
    Declarative install via Nix.
  </Card>
  <Card title="Ansible" href="/install/ansible" icon="server">
    Automated fleet provisioning.
  </Card>
  <Card title="Bun" href="/install/bun" icon="zap">
    CLI-only usage via the Bun runtime.
  </Card>
</CardGroup>

## After install

Verify everything is working:

```bash
builderforce doctor         # check for config issues
builderforce status         # gateway status
builderforce dashboard      # open the browser UI
```

If you need custom runtime paths, use:

- `BUILDERFORCE_AGENTS_HOME` for home-directory based internal paths
- `BUILDERFORCE_AGENTS_STATE_DIR` for mutable state location
- `BUILDERFORCE_AGENTS_CONFIG_PATH` for config file location

See [Environment vars](/help/environment) for precedence and full details.

## Troubleshooting: `builderforce` not found

<Accordion title="PATH diagnosis and fix">
  Quick diagnosis:

```bash
node -v
npm -v
npm prefix -g
echo "$PATH"
```

If `$(npm prefix -g)/bin` (macOS/Linux) or `$(npm prefix -g)` (Windows) is **not** in your `$PATH`, your shell can't find global npm binaries (including `builderforce`).

Fix — add it to your shell startup file (`~/.zshrc` or `~/.bashrc`):

```bash
export PATH="$(npm prefix -g)/bin:$PATH"
```

On Windows, add the output of `npm prefix -g` to your PATH.

Then open a new terminal (or `rehash` in zsh / `hash -r` in bash).
</Accordion>

## Update / uninstall

<CardGroup cols={3}>
  <Card title="Updating" href="/install/updating" icon="refresh-cw">
    Keep BuilderForce Agents up to date.
  </Card>
  <Card title="Migrating" href="/install/migrating" icon="arrow-right">
    Move to a new machine.
  </Card>
  <Card title="Uninstall" href="/install/uninstall" icon="trash-2">
    Remove BuilderForce Agents completely.
  </Card>
</CardGroup>
