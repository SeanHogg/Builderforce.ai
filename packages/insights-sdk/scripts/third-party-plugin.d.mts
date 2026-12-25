export interface BundledCode {
  entryName: string;
  /** The entry is in THIRD_PARTY_BUNDLES, so its banner names the notices. */
  declared: boolean;
  packages: Map<string, string | null>;
  /** The packages esbuild itself read → their installed version. */
  direct?: Map<string, string | null>;
  /** The packages with a bundled file that no source map describes. */
  unmapped?: string[];
  notices: string;
}

/** Packages whose files have no source map to look inside → why that hides nothing. */
export const WITHOUT_SOURCE_MAP: Record<string, string>;
/** What is wrong with a bundle that contains `packages`. */
export function thirdPartyProblems(bundle: BundledCode): string[];
/** esbuild plugin that fails a bundle whose third-party code THIRD_PARTY_NOTICES does not cover. */
export function thirdPartyNotices(options: { root: string; entryName: string; declared: boolean }): {
  name: string;
  setup(build: unknown): void;
};
