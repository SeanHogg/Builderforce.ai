/**
 * The addresses another tool on this machine points at to use the local model server
 * (`bfi serve`). It speaks two dialects on one port:
 *
 *  - OpenAI- and Anthropic-style clients take the `/v1` root;
 *  - Ollama-style clients take the bare root (they add `/api/...` themselves).
 *
 * Loopback only: `bfi serve` binds `127.0.0.1` unless told otherwise, and the discovery
 * file carries no host.
 */

/** bfi's default port; it walks upward when the port is taken (read the real one from discovery). */
export const BFI_DEFAULT_PORT = 11434;

export interface LocalServerUrls {
  /** For OpenAI- and Anthropic-style tools. */
  openAi: string;
  /** For Ollama-style tools. */
  ollama: string;
}

export function localServerUrls(port: number): LocalServerUrls {
  const root = `http://127.0.0.1:${port}`;
  return { openAi: `${root}/v1`, ollama: root };
}

/** What the "Copy" action puts on the clipboard: one address per line, labelled. */
export function localServerUrlsClipboard(urls: LocalServerUrls, labels: { openAi: string; ollama: string }): string {
  return `${labels.openAi}: ${urls.openAi}\n${labels.ollama}: ${urls.ollama}\n`;
}
