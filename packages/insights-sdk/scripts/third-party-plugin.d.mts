export interface BundledCode {
  entryName: string;
  /** The entry is in THIRD_PARTY_BUNDLES, so its banner names the notices. */
  declared: boolean;
  packages: Map<string, string | null>;
  notices: string;
}

/** What is wrong with a bundle that contains `packages`. */
export function thirdPartyProblems(bundle: BundledCode): string[];
/** esbuild plugin that fails a bundle whose third-party code THIRD_PARTY_NOTICES does not cover. */
export function thirdPartyNotices(options: { root: string; entryName: string; declared: boolean }): {
  name: string;
  setup(build: unknown): void;
};
