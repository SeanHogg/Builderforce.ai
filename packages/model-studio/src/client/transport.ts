/**
 * The HTTP port the Model Studio client runs on. Each host injects its own authenticated transport:
 * the web passes its `apiClient` (`apiRequest`, `apiRequestText`, `apiRequestStream`); the VS Code
 * webview passes its bearer fetch over the same `/api/*` contract. `json` and `text` throw on a
 * non-2xx answer, so the client never inspects a status it was not handed; `stream` does NOT throw —
 * it hands back the raw `Response`, and its caller checks `ok` (a download names its own failure).
 */

export interface StudioRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: BodyInit | null;
  signal?: AbortSignal;
  /** Statuses the caller handles itself (a 404 meaning "there is none"): the host does not report them as failures. */
  expectedErrors?: number[];
}

export interface StudioTransport {
  /** A JSON answer (204 → undefined). */
  json<T>(path: string, init?: StudioRequestInit): Promise<T>;
  /** A text answer (a dataset's JSONL). */
  text(path: string, init?: StudioRequestInit): Promise<string>;
  /** The raw response: an SSE stream or a binary download. Never throws on a status: the caller checks `res.ok`. */
  stream(path: string, init?: StudioRequestInit): Promise<Response>;
  /** Where a failed read the client falls back from is reported (`what` names the read); the host's error reporter. */
  reportError(what: string, error: unknown): void;
}

/** What the client needs besides the transport: how a host reads a server-named download. */
export interface StudioClientDeps {
  transport: StudioTransport;
  /** The `Content-Disposition` filename, else `fallback` (the web's `lib/download` helper). */
  filenameFromResponse(res: Response, fallback: string): string;
}

/** JSON body headers, spelled once. */
export const JSON_HEADERS: Record<string, string> = { 'Content-Type': 'application/json' };

/** The IDE route prefix the dataset and training routes live under. */
export const IDE = '/api/ide';
