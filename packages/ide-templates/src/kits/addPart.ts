/**
 * `addKitPart` — merge ONE extra part (an agent team, the postgres extra) into an EXISTING
 * project's manifest and files. The use case behind the `workspace_add_agent_team` and
 * `canvas_add_agent_team` model tools. Pure: no I/O; hosts write `writes` and the manifest.
 *
 * Idempotent: an entry or file already identical to the part's is neither an issue nor a
 * write, so applying a part twice changes nothing. It refuses rather than clobbers: an agent,
 * capability, resource or file that exists with DIFFERENT content is an issue, and any issue
 * means the host writes nothing. The path mapping and issue wording are `compose.ts`'s own.
 */
import { kitIssue, partFiles } from './compose';
import { findKitPart, listKitOptions } from './registry';
import type { KitIssue, KitPart } from './types';

export interface AddKitPartResult {
  /** Non-empty ⇒ nothing may be written. */
  issues: KitIssue[];
  /** The part is already fully present (an idempotent no-op). */
  unchanged: boolean;
  /** The merged manifest (equals the input when unchanged). */
  manifest: Record<string, unknown>;
  /** Project-relative paths → content, only files missing or different. */
  writes: Record<string, string>;
}

export interface AddKitPartProject {
  manifest: Record<string, unknown>;
  /** The project's files the part would write, by project-relative path; undefined when absent. */
  existingFiles: Readonly<Record<string, string | undefined>>;
}

/** JSON with sorted keys, so two equal values compare equal whatever their key order. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

type Section = 'agents' | 'capabilities' | 'resources';
const SECTION_CODE = { agents: 'agent-conflict', capabilities: 'capability-conflict', resources: 'resource-conflict' } as const;

export function addKitPart(project: AddKitPartProject, partId: string): AddKitPartResult {
  const part: KitPart | undefined = findKitPart(partId, 'extra');
  if (!part) {
    const extras = listKitOptions().extras.map((option) => option.id);
    return {
      issues: [kitIssue('unknown-extra', partId, { extra: partId, extras })],
      unchanged: false,
      manifest: project.manifest,
      writes: {},
    };
  }

  return mergePart(project, part);
}

/** {@link addKitPart} for a part already in hand (exported for tests of parts that are not in the registry). */
export function mergePart(project: AddKitPartProject, part: KitPart): AddKitPartResult {
  const issues: KitIssue[] = [];
  const manifest: Record<string, unknown> = { ...project.manifest };
  let changed = false;

  for (const section of ['agents', 'capabilities', 'resources'] as const satisfies readonly Section[]) {
    const wanted = (part.manifest[section] ?? {}) as Record<string, unknown>;
    const current = isRecord(manifest[section]) ? (manifest[section] as Record<string, unknown>) : {};
    const merged: Record<string, unknown> = { ...current };
    for (const [id, entry] of Object.entries(wanted)) {
      if (!(id in current)) {
        merged[id] = entry;
        changed = true;
      } else if (canonical(current[id]) !== canonical(entry)) {
        issues.push(kitIssue(SECTION_CODE[section], id, { key: id, kept: 'project', dropped: part.id }));
      }
    }
    if (Object.keys(wanted).length > 0) manifest[section] = merged;
  }

  // What the part adds to services the project already declares (the postgres extra's `uses`).
  // Works on a COPY of `services` and assigns it once: the caller's manifest is never mutated.
  const current = isRecord(manifest.services) ? (manifest.services as Record<string, unknown>) : {};
  const services: Record<string, unknown> = { ...current };
  let servicesChanged = false;
  for (const [id, attachment] of Object.entries(part.attach ?? {})) {
    const service = services[id];
    if (!isRecord(service)) {
      issues.push(kitIssue('unknown-service', id, { part: part.id, service: id }));
      continue;
    }
    const uses = Array.isArray(service.uses) ? (service.uses as string[]) : [];
    const added = (attachment.uses ?? []).filter((use) => !uses.includes(use));
    if (added.length === 0) continue;
    services[id] = { ...service, uses: [...uses, ...added] };
    servicesChanged = true;
    changed = true;
  }
  if (servicesChanged) manifest.services = services;

  // A part that declares its own services cannot be merged into an existing app: refused, never dropped silently.
  for (const [id, service] of Object.entries(part.manifest.services ?? {})) {
    if (canonical(current[id]) === canonical(service)) continue;
    issues.push(kitIssue('service-conflict', id, { key: id, kept: 'project', dropped: part.id }));
  }
  // A part that needs another kind (a backend) needs the service of that kind in the project.
  const requirementService: Record<string, string> = { frontend: 'web', backend: 'api' };
  const unmet = (part.requires ?? []).filter((kind) => !!requirementService[kind] && !isRecord(current[requirementService[kind]!]));
  // An `attach` onto the missing service already said so (`unknown-service`): not said twice.
  if (!issues.some((issue) => issue.code === 'unknown-service')) {
    for (const kind of unmet) issues.push(kitIssue('missing-requirement', part.id, { part: part.id, kind }));
  }

  const writes: Record<string, string> = {};
  for (const [path, content] of Object.entries(partFiles(part))) {
    const existing = project.existingFiles[path];
    if (existing === undefined) writes[path] = content;
    else if (existing !== content) issues.push(kitIssue('path-conflict', path, { key: path, kept: 'project', dropped: part.id }));
  }

  if (issues.length > 0) return { issues, unchanged: false, manifest: project.manifest, writes: {} };
  const unchanged = !changed && Object.keys(writes).length === 0;
  return { issues, unchanged, manifest: unchanged ? project.manifest : manifest, writes };
}
