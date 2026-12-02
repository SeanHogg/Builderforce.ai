import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

// This changes only the user-visible VS Code consent dialog in the disposable profile. The
// provider still creates the session through its real device-code flow and SecretStorage.
const ALLOW_BUILDERFORCE_SIGN_IN = `(() => {
  for (const dialog of document.querySelectorAll('.monaco-dialog-box')) {
    const text = dialog.textContent ?? '';
    if (!text.includes('BuilderForce') || !/sign in/i.test(text)) continue;
    for (const button of dialog.querySelectorAll('.monaco-button')) {
      const label = (button.textContent ?? '').trim().toLowerCase();
      if (label !== 'allow' && label !== 'sign in') continue;
      button.click();
      return true;
    }
  }
  return false;
})()`;

const WRITE_DETECTED_MANIFEST = `(() => {
  for (const dialog of document.querySelectorAll('.monaco-dialog-box')) {
    if (!dialog.textContent?.includes('Write the detected builderforce.json shown in the preview?')) continue;
    for (const button of dialog.querySelectorAll('.monaco-button')) {
      if (button.textContent?.trim() === 'Write') { button.click(); return true; }
    }
  }
  return false;
})()`;

// Keep the certificate inside the disposable profile. This selects the normal "without trusting" action.
const SKIP_LAUNCHER_TRUST = `(() => {
  for (const dialog of document.querySelectorAll('.monaco-dialog-box')) {
    if (!dialog.textContent?.includes('The launcher shows your app over HTTPS.')) continue;
    for (const button of dialog.querySelectorAll('.monaco-button')) {
      if (button.textContent?.trim() === 'Launch without trusting') { button.click(); return true; }
    }
  }
  return false;
})()`;
const choices = { signIn: ALLOW_BUILDERFORCE_SIGN_IN, writeManifest: WRITE_DETECTED_MANIFEST, skipTrust: SKIP_LAUNCHER_TRUST };
interface DebugTarget { type?: string; url?: string; webSocketDebuggerUrl?: string }

async function workbenchSocket(portFile: string): Promise<URL | undefined> {
  const portText = (await readFile(portFile, 'utf8')).split(/\r?\n/, 1)[0];
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid VS Code debugger port');
  const origin = `127.0.0.1:${port}`;
  const result = await fetch(`http://${origin}/json/list`, { signal: AbortSignal.timeout(1_000) });
  if (!result.ok) return undefined;
  const targets = await result.json() as DebugTarget[];
  const target = targets.find((candidate) => candidate.type === 'page' && candidate.url?.includes('/workbench/') && candidate.webSocketDebuggerUrl);
  if (!target?.webSocketDebuggerUrl) return undefined;
  const url = new URL(target.webSocketDebuggerUrl);
  if (url.protocol !== 'ws:' || url.host !== origin || !url.pathname.startsWith('/devtools/page/')) {
    throw new Error('unexpected VS Code debugger endpoint');
  }
  return url;
}

async function clickConsent(url: URL, choice: keyof typeof choices): Promise<boolean> {
  const socket = new WebSocket(url);
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('VS Code debugger did not answer')), 2_000);
      socket.addEventListener('open', () => socket.send(JSON.stringify({
        id: 1, method: 'Runtime.evaluate', params: { expression: choices[choice], returnByValue: true },
      })));
      socket.addEventListener('error', () => {
        clearTimeout(timeout);
        reject(new Error('VS Code debugger connection failed'));
      });
      socket.addEventListener('message', ({ data }) => {
        const response = JSON.parse(String(data)) as { id?: number; result?: { result?: { value?: boolean } } };
        if (response.id !== 1) return;
        clearTimeout(timeout);
        resolve(response.result?.result?.value === true);
      });
    });
  } finally {
    socket.close();
  }
}

export async function approveNativeConsent(portFile: string, signal: AbortSignal, choice: keyof typeof choices = 'signIn'): Promise<void> {
  const deadline = Date.now() + 45_000;
  let lastError: unknown;
  while (!signal.aborted && Date.now() < deadline) {
    try {
      const url = await workbenchSocket(portFile);
      if (url && await clickConsent(url, choice)) return;
    } catch (error) {
      lastError = error;
    }
    await delay(300);
  }
  if (!signal.aborted) throw new Error(`BuilderForce ${choice} consent dialog was not accepted`, { cause: lastError });
}
