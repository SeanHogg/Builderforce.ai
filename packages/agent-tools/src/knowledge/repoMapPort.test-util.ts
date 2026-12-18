/**
 * Test seams over the production repo map port and the fixtures the repo-map tests share. The observer sees what
 * each pass of the held index extracted (through the index's injectable extractor) and the revision of every file
 * it was fed (memory's content hash of the text) — neither is part of the production pass contract.
 */
import { contentHash } from '@seanhogg/builderforce-memory/knowledge';
import { extractFileFacts, repoMapPort } from '@builderforce/code/graph';
import type { CapabilityProvider } from '../capabilities.js';
import { createRepoCapabilities, type WorkspaceFs } from '../workspace.js';
import type { RepoGraphPort } from './workspaceAnalysis.js';

/** A three-file tree with cross-file links: report → billing/invoice → shared/tax. */
export const INVOICE_TREE: Readonly<Record<string, string>> = {
  'src/billing/invoice.ts': "import { taxRate } from '../shared/tax';\n\nexport function computeTotal(amount: number): number {\n  return amount * (1 + taxRate());\n}\n",
  'src/shared/tax.ts': 'export function taxRate(): number {\n  return 0.2;\n}\n',
  'src/report.ts': "import { computeTotal } from './billing/invoice';\n\nexport function renderReport(): string {\n  return String(computeTotal(10));\n}\n",
};

/** The revision the map stamps a file's text with (memory's content hash). */
export const revision = (text: string): string => contentHash(new TextEncoder().encode(text));

/** A host's capabilities over `fs` through the ONE coding provider; every file read is recorded in `reads`. */
export function capsOver(fs: WorkspaceFs): CapabilityProvider & { reads: string[] } {
  const { repoRead } = createRepoCapabilities(fs);
  const reads: string[] = [];
  return {
    capabilities: new Set(),
    reads,
    repoRead: { ...repoRead, readFile: (path: string) => { reads.push(path); return repoRead.readFile(path); } },
  } as unknown as CapabilityProvider & { reads: string[] };
}

/** One observed pass: the files it extracted again, and the revision of each file it was fed. */
export interface ObservedPass {
  extracted: string[];
  revisions: Map<string, string>;
}

/** The production port with its held index observed: one {@link ObservedPass} per pass, in order. */
export function observedRepoMapPort(): RepoGraphPort & { passes: ObservedPass[] } {
  const passes: ObservedPass[] = [];
  let current: ObservedPass | undefined;
  return {
    passes,
    create: repoMapPort.create,
    accepts: repoMapPort.accepts,
    createIndex: () => {
      const indexes = repoMapPort.createIndex({ extract: (path, content) => { current?.extracted.push(path); return extractFileFacts(path, content); } });
      return {
        pass: (scope: string) => {
          const pass = indexes.pass(scope);
          if (!pass) return null;
          const observed: ObservedPass = { extracted: [], revisions: new Map() };
          passes.push(observed);
          current = observed;
          return {
            ...pass,
            addFile: (path: string, content: string) => {
              const added = pass.addFile(path, content);
              if (added) observed.revisions.set(path, revision(content));
              return added;
            },
          };
        },
      };
    },
  };
}

/** The production port without its held index: every read is a fresh build. */
export const freshRepoMapPort: RepoGraphPort = { create: repoMapPort.create, accepts: repoMapPort.accepts };
