/**
 * The ONLY two places a heavy dependency is named. Each is a lazy `import()` — the library is
 * fetched when a reply actually carries a block that needs it, never with the chat — and each is
 * injectable (`loadMermaid` / `loadThree` props) so a test drives the failure and success paths
 * without the real library.
 */

/** The slice of mermaid's API the card uses. */
export interface MermaidApi {
  initialize(config: { startOnLoad: boolean; theme: string; securityLevel: 'strict' }): void;
  render(id: string, source: string): Promise<{ svg: string }>;
}

export type LoadMermaid = () => Promise<MermaidApi>;
export type ThreeModule = typeof import('three');
export type LoadThree = () => Promise<ThreeModule>;

export const loadMermaid: LoadMermaid = async () => (await import('mermaid')).default as unknown as MermaidApi;
export const loadThree: LoadThree = () => import('three');
