import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import { kindSettingsFields, type SettingsField } from '@/lib/canvasKindSettings';
import { specObjectSpec } from '@/lib/specObjects';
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

/**
 * The control a part's field is changed with: the one the kind's own settings declare, else a plain text box for a field its spec
 * says is text. Null for everything else (a list of pages, a course): only the object's own editor can change that.
 */
export function anatomyFieldOf(data: CreationNodeData, name: string): AnatomyField | null {
  for (const words of ['full', 'compact'] as const) {
    const field = kindSettingsFields(data.kind, data, words).find((entry) => entry.name === name);
    if (field) return { field, words };
  }
  const spec = specObjectSpec(data.kind)?.fields.find((entry) => entry.name === name);
  const value = (data as Record<string, unknown>)[name];
  if (spec?.render !== 'text' || spec.derived || spec.derive || (value !== undefined && typeof value !== 'string')) return null;
  return { field: { name, control: typeof value === 'string' && (value.length > ONE_LINE || value.includes('\n')) ? 'textarea' : 'text', section: 'basic', labelKey: name, surface: 'both' } };
}

/** The editor a host offers for one part of an object, or null when only the object's own editor can change it. Every host's `InteriorSource.editor` is this call. */
export function anatomyFieldEditor(data: CreationNodeData, name: string, label: string, onChange: (patch: Partial<CreationNodeData>) => void): ReactElement | null {
  const control = anatomyFieldOf(data, name);
  return control && <AnatomyFieldEditor data={data} label={label} control={control} onChange={onChange} />;
}

/** One field of an object, edited from inside it: the same control and the same writer as the object's own panel. */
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
