/**
 * The state the pack-portability acceptance tests' `vi.mock` factories read (MEM-04 / MEM-13): the in-memory platform's
 * ports and its world. A module with NO imports, so a hoisted mock factory can load it without pulling the application in.
 *
 *   - `knowledgePortsFor` (mocked) answers `held.ports`, so the REAL knowledge routes run over the in-memory platform;
 *   - `upsertProjectFacts` (mocked) writes `held.facts`, the project's shared fact table, keeping each fact's `source`
 *     (an uploaded pack's facts carry the pack root, which its removal and its re-install read back).
 */

export interface HeldFact {
  key: string;
  content: string;
  source: string;
  importance: number;
  origin: string;
  fileAnchors: unknown[];
  createdBy: string | null;
}

export const held: { ports: unknown; facts: Map<string, HeldFact> | null } = { ports: undefined, facts: null };

/** The fact writer's double: what the real writer stores, keyed by fact key (the route's ONE writer is mocked to this). */
export async function heldUpsertProjectFacts(
  _env: unknown, _db: unknown, _tenantId: unknown, _projectId: unknown,
  items: Array<{ key: string; content: string; source?: string; opts?: { fileAnchors?: unknown[]; factOrigin?: string } }>,
): Promise<Set<string>> {
  for (const it of items) {
    held.facts!.set(it.key, {
      key: it.key, content: it.content, source: it.source ?? 'agent', importance: 0.5, origin: it.opts?.factOrigin ?? 'model',
      fileAnchors: it.opts?.fileAnchors ?? [], createdBy: null,
    });
  }
  return new Set(items.map((i) => i.key));
}
