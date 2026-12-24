/**
 * The facts behind `/download` — the one page that says how to get bfi, our local-model
 * engine: Synapse, the desktop app, first, and the standalone `bfi` command line second.
 *
 * Literal data only (paths, URLs, shell lines), the same in every language; every sentence
 * the page shows is the `download` catalog. The repository, install line and releases page
 * are read off the `builderforce-inference` row of the open-source registry, so the
 * download page, `/open-source/builderforce-inference` and the installer fallback can never
 * name two different repositories.
 */
import { openSourceBySlug } from '@/lib/openSourcePackages';

/** THE download page. Every "Download" call to action that has no installer to hand
 *  (a phone, a failed `/api/spawn/downloads` read) links here rather than to GitHub. */
export const DOWNLOAD_PAGE_PATH = '/download';

const inference = openSourceBySlug('builderforce-inference');

/** The engine's source repository. */
export const BFI_REPO_URL = inference?.repoUrl ?? 'https://github.com/SeanHogg/builderforce-inference';

/** Where the release binaries and their SHA256SUMS are published. */
export const BFI_RELEASES_URL = `${BFI_REPO_URL}/releases`;

/** Build the CLI from source — the registry's own install line. */
export const BFI_CARGO_INSTALL = inference?.install ?? `cargo install --git ${BFI_REPO_URL} bfi`;

/** The example model the quick start fits, pulls and serves. */
export const BFI_EXAMPLE_MODEL = 'Qwen/Qwen3-0.6B-GGUF:Q4_K_M';

/** Check it fits, download it, serve it. */
export const BFI_QUICK_START = [
  `bfi fit ${BFI_EXAMPLE_MODEL}`,
  `bfi pull ${BFI_EXAMPLE_MODEL}`,
  'bfi serve',
].join('\n');

/** The server's default address. The port it actually bound is written to `~/.builderforce/bfi.json`. */
export const BFI_DEFAULT_ORIGIN = 'http://127.0.0.1:11434';

/** Base URL for OpenAI- and Anthropic-style clients. */
export const BFI_OPENAI_BASE_URL = `${BFI_DEFAULT_ORIGIN}/v1`;

/** Base URL for Ollama-style clients. */
export const BFI_OLLAMA_BASE_URL = BFI_DEFAULT_ORIGIN;

/** Where bfi records the port it is listening on. */
export const BFI_STATE_FILE = '~/.builderforce/bfi.json';
