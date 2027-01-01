import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import { kindSettingsFields, type SettingsControl, type SettingsField } from '@/lib/canvasKindSettings';
import { specObjectSpec, type SpecFieldRender } from '@/lib/specObjects';
import { listEntriesOf } from '../listField/listEntries';
import { SettingsFieldControl } from '../SettingsFieldControl';
import type { CreationNodeData } from '../types';
import styles from '../styles/inspector.module.css';

/** Text longer than this is written in a box, not on a line. */
const ONE_LINE = 80;

export interface AnatomyField {
  field: SettingsField;
  /** Which of the kind's two vocabularies its labels are in; absent ⇒ the part's own name is the label. */
  words?: 'full' | 'compact';
}

const listControl = (value: unknown): SettingsControl | null => (listEntriesOf(value) ? 'chips' : null);

/** What a spec field is changed with, by how its registry entry says it is drawn; null for a value that control cannot hold. */
const SPEC_CONTROL: Partial<Record<SpecFieldRender, (value: unknown) => SettingsControl | null>> = {
  text: (value) => {
    if (value !== undefined && typeof value !== 'string') return null;
    return value && (value.length > ONE_LINE || value.includes('\n')) ? 'textarea' : 'text';
  },
  chips: listControl,
  list: listControl,
};

/**
 * The control a part's field is changed with: the one the kind's own settings declare, else the one its spec entry is drawn as
 * (text, a list). Null for everything else (a website's pages, a table): only the object's own editor can change that.
 */
export function anatomyFieldOf(data: CreationNodeData, name: string): AnatomyField | null {
  const value = (data as Record<string, unknown>)[name];
  for (const words of ['full', 'compact'] as const) {
    const field = kindSettingsFields(data.kind, data, words).find((entry) => entry.name === name);
    if (field) return field.control === 'chips' && !listEntriesOf(value) ? null : { field, words };
  }
  const spec = specObjectSpec(data.kind)?.fields.find((entry) => entry.name === name);
  if (!spec || spec.derived || spec.derive) return null;
  const control = SPEC_CONTROL[spec.render]?.(value);
  const { editable, readValue, emptyKey, toPatch } = spec;
  return control ? { field: {
    name, control, section: 'basic', labelKey: name, surface: 'both',
    ...(editable && { editable }), ...(readValue && { readValue }), ...(emptyKey && { emptyKey }), ...(toPatch && { toPatch }),
  } } : null;
}

/** The editor a host offers for one part of an object, or null when only the object's own editor can change it. Every host's `InteriorSource.editor` is this call. Keyed: what is half typed for one part is not carried to the next. */
export function anatomyFieldEditor({ id, data }: { id: string; data: CreationNodeData }, name: string, label: string, onChange: (patch: Partial<CreationNodeData>) => void): ReactElement | null {
  const control = anatomyFieldOf(data, name);
  return control && <AnatomyFieldEditor key={`${id}:${name}`} data={data} label={label} control={control} onChange={onChange} />;
}

/**
 * One field of an object, edited from inside it: the same control and the same writer as the object's own panel. `editable` is the
 * person's part (a reader is offered no editor at all); whether the FIELD may be changed is its own `editable`, which the control asks.
 */
export function AnatomyFieldEditor({ data, label, control, onChange }: {
  data: CreationNodeData; label: string; control: AnatomyField; onChange: (patch: Partial<CreationNodeData>) => void;
}) {
  const full = useTranslations('creationCanvas');
  const compact = useTranslations('creationCanvas.nodePanel');
  const { field, words } = control;
  const t = (words === 'compact' ? compact : full) as unknown as (key: string) => string;
  return <div className={styles.inspector}>
    <SettingsFieldControl field={field} data={data} editable variant="full" translate={(key) => (!words || key === field.labelKey ? label : t(key))} onChange={onChange} />
  </div>;
}
