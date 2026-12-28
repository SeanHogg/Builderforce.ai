import { cyclicComponents } from '@builderforce/code/graph';
import { moduleFileOf } from '../knowledge/codeRollup.js';
import {
  CONTENT_HASH_RULE, EXTRACTOR_VERSION, MAX_NODES_CAP, srcRef, identityOf, resolveRelativePath, type Extracted,
} from '@seanhogg/builderforce-memory/knowledge';
import { codeParser, createCodePack, isCodePath } from '../knowledge/codePack.js';
import { buildCodeGraph } from '../knowledge/codeGraph.js';
import type { SideFacts } from '../run-delta/contract.js';
import { memberPath } from '../run-delta/engine/findingFacts.js';
import { graphShape } from '../run-delta/graphShape.js';

/** Find a shortest closed walk through the first member, using actual import edges. */
function cycleChain(start: string, members: string[], links: ReadonlyMap<string, string[]>): string | undefined {
  const allowed = new Set(members);
  const previous = new Map<string, string>();
  const queue = [start];
  for (const file of queue) {
    for (const target of [...(links.get(file) ?? [])].sort()) {
      if (target === start) {
        const chain = [start, file];
        while (chain.at(-1) !== start) chain.push(previous.get(chain.at(-1)!)!);
        return chain.reverse().join(' -> ');
      }
      if (allowed.has(target) && !previous.has(target)) {
        previous.set(target, file);
        queue.push(target);
      }
    }
  }
}

export function snapshotExtractor() {
  const context = { rootId: 'scan', knownKeys: new Map(), resolvePath: resolveRelativePath };
  const parser = codeParser();
  return (id: string, text: string) => {
    const doc = { id, tenantId: 'local', content: { kind: 'text' as const, text } };
    return parser.extract!(doc, [], context);
  };
}

/** A scan has its own immutable snapshot. No store, ingest job or previously reviewed root is required. */
export function snapshotFacts(texts: ReadonlyMap<string, string>, signal?: AbortSignal, imports: ReadonlyMap<string, string[]> = new Map(), rows?: ReadonlyMap<string, Extracted>): SideFacts {
  const rootId = 'scan';
  const extract = snapshotExtractor();
  const extracted: Extracted[] = [];
  const links = new Map<string, string[]>();
  for (const [file, specs] of imports) {
    const targets = new Set<string>();
    for (const spec of specs) {
      if (!spec.startsWith('.')) continue;
      const path = resolveRelativePath(file, spec);
      const target = path && moduleFileOf(path, p => texts.has(p));
      if (target && target !== file) targets.add(target);
    }
    links.set(file, [...targets]);
  }
  const cycles = new Map<string, string[]>();
  for (const group of cyclicComponents([...links.keys()], links)) {
    for (const file of group) cycles.set(file, group);
  }
  for (const [id, text] of texts) {
    signal?.throwIfAborted();
    if (!isCodePath(id)) continue;
    const row = rows?.get(id) ?? extract(id, text);
    const references = (links.get(id) ?? []).map(target => ({
      from: srcRef(rootId, id), to: srcRef(rootId, target), kind: 'references', weight: 0,
      origin: 'extracted' as const, cycle: cycles.has(id) && cycles.get(id) === cycles.get(target),
    }));
    extracted.push({ ...row, edges: [...row.edges, ...references] });
  }
  const graph = buildCodeGraph({ rootId, extracted, facts: [], relations: [], packs: [createCodePack()] }, { maxNodes: MAX_NODES_CAP });
  return {
    manifestGeneration: '', merkleRoot: '',
    findings: graph.findings.map(f => {
      const identity = identityOf(f);
      // Finding identities may abbreviate large groups. Walk the full component.
      const anchor = f.kind === 'cycle' && identity.members[0] && memberPath(identity.members[0]);
      const component = anchor && cycles.get(anchor);
      const chain = anchor && component && cycleChain(anchor, component, links);
      return { identity, kind: f.kind, severity: f.severity, nodes: f.nodes, params: chain ? { ...f.params, chain } : f.params };
    }),
    ...graphShape(graph),
    meta: { extractorVersion: EXTRACTOR_VERSION, contentHashRule: CONTENT_HASH_RULE },
  };
}
