/**
 * The per-source option fields of the Build dataset panel — registry DATA keyed by the API's
 * source id (`api/src/application/dataset/sources/*`: each source reads its own `options` keys).
 * A source with no entry builds with no options. `canvas-import` takes rows, never typed fields,
 * so it is offered only through a host source that supplies them (`HOST_ONLY_SOURCE_IDS`).
 */

export type SourceFieldKind = 'text' | 'list' | 'checkbox' | 'number';

export interface SourceField {
  /** The `options` key the API source reads. */
  key: string;
  kind: SourceFieldKind;
  /** Key under `modelStudio.build.field.*`. */
  labelKey: string;
  min?: number;
  max?: number;
}

export const SOURCE_FIELDS: Readonly<Record<string, readonly SourceField[]>> = {
  'knowledge-pack': [{ key: 'rootIds', kind: 'list', labelKey: 'rootIds' }],
  'run-traces': [
    { key: 'requireMerged', kind: 'checkbox', labelKey: 'requireMerged' },
    { key: 'requireCiGreen', kind: 'checkbox', labelKey: 'requireCiGreen' },
  ],
  generate: [
    { key: 'capabilityPrompt', kind: 'text', labelKey: 'capabilityPrompt' },
    { key: 'exampleCount', kind: 'number', labelKey: 'exampleCount', min: 1, max: 200 },
  ],
};

/** API sources a person cannot drive from typed fields: their input arrives from a host. */
export const HOST_ONLY_SOURCE_IDS: ReadonlySet<string> = new Set(['canvas-import']);

export type SourceOptionValue = string | number | boolean | string[];

/** The `options` body for `source` from the raw field values (blank fields are left out). */
export function sourceOptions(source: string, values: Readonly<Record<string, SourceOptionValue | undefined>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of SOURCE_FIELDS[source] ?? []) {
    const value = values[field.key];
    if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) continue;
    out[field.key] = value;
  }
  return out;
}

/** A comma- or newline-separated list field, trimmed, blanks dropped. */
export function parseListField(text: string): string[] {
  return text.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
}
