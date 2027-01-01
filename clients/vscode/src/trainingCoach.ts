import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import * as vscode from "vscode";
import { resolveBfiBinary } from "./localServer/bfiBinary";
import { isFile } from "./localServer/nodeServerChild";
import { ModelStudioPanel } from "./panels/modelStudioPanel";
import { boundedCoach } from "./trainingCoachPolicy";

async function offline(context: vscode.ExtensionContext, label: string) {
  const binary = await resolveBfiBinary({ appRoot: vscode.env.appRoot, homedir: homedir(), platform: process.platform, env: process.env, isFile });
  if (!binary) {
    await vscode.window.showErrorMessage(vscode.l10n.t("Install BFI to use an offline coach."));
    return;
  }
  const [uri] = await vscode.window.showOpenDialog({
    title: label, canSelectMany: false, canSelectFolders: false, filters: { GGUF: ["gguf"] },
    defaultUri: vscode.Uri.file(join(homedir(), ".builderforce", "models")),
  }) ?? [];
  if (!uri || uri.scheme !== "file" || !/\.gguf$/i.test(uri.fsPath)) return;
  const path = uri.fsPath;
  const source = await stat(path);
  if (!source.isFile()) return;
  const id = createHash("sha256").update(JSON.stringify([path, source.size, source.mtimeMs])).digest("hex");
  const controller = new AbortController();
  const recommend = boundedCoach(async question => {
    const now = await stat(path);
    if (!now.isFile() || now.size !== source.size || now.mtimeMs !== source.mtimeMs) return "";
    // BFI's raw mode decodes greedily. Suppress reasoning for the Qwen3 coaching fixture.
    const prompt = /qwen3[-_.]/i.test(basename(path))
      ? "<|im_start|>user\n" + question + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
      : question + "\nAnswer: ";
    const { stdout } = await promisify(execFile)(binary, ["run", path, prompt, "--raw", "--prefix-cache-mb", "0"],
      { timeout: 25000, signal: controller.signal, maxBuffer: 65536, windowsHide: true, encoding: "utf8" });
    return stdout;
  });
  ModelStudioPanel.coached(context, { id: "bfi-" + id, label: label + " · " + basename(path), recommend, close: () => controller.abort() });
}

async function online(context: vscode.ExtensionContext, label: string) {
  const models = await vscode.lm.selectChatModels();
  if (!models.length) {
    await vscode.window.showInformationMessage(vscode.l10n.t("Connect a chat model provider to use an online coach."));
    return;
  }
  const chosen = await vscode.window.showQuickPick(models.map(model => ({
    label: model.name, description: model.vendor + " · " + model.id, model,
  })), { title: label });
  if (!chosen) return;
  const { model } = chosen;
  const accept = vscode.l10n.t("Use online coach");
  const disclosure = vscode.l10n.t("Send row and run counts, epoch settings and past scores to {0} for each plan in this panel? Training files and weights stay local. Provider charges may apply.", chosen.description);
  if (await vscode.window.showWarningMessage(disclosure, { modal: true }, accept) !== accept) return;
  let pending: vscode.CancellationTokenSource | undefined;
  const recommend = boundedCoach(async question => {
    const cancel = pending = new vscode.CancellationTokenSource();
    const timer = setTimeout(() => cancel.cancel(), 25000);
    try {
      const response = await model.sendRequest([vscode.LanguageModelChatMessage.User(question)], {}, cancel.token);
      let text = "";
      for await (const part of response.text) {
        text += part;
        if (text.length > 32) return "";
      }
      return text;
    } finally {
      clearTimeout(timer);
      cancel.cancel();
      cancel.dispose();
      pending = undefined;
    }
  });
  ModelStudioPanel.coached(context, {
    id: JSON.stringify([model.vendor, model.id, model.version]), label: label + " · " + model.name, recommend, close: () => pending?.cancel(),
  });
}

export async function trainingCoach(context: vscode.ExtensionContext, mode?: unknown): Promise<void> {
  const choices = [
    { label: vscode.l10n.t("Offline coach · Local GGUF"), mode: "offline", open: offline },
    { label: vscode.l10n.t("Online coach · Choose provider"), mode: "online", open: online },
  ];
  const selected = choices.find(item => item.mode === mode) ?? await vscode.window.showQuickPick(choices);
  if (selected) await selected.open(context, selected.label);
}
