/**
 * The cameras as a vertical menu (mockup Views menu, M:3500-3505): one row per camera of the registry (`CAMERAS`, minus
 * any marked `switcher: false`), its glyph and name, the one on show marked current. The world shell's Views and More
 * menus draw it; `CameraBar`'s segment stays for the other hosts.
 */
import type { KnowledgeGraphLabels } from '../labels';
import { MenuItem } from '../viewSpec/PopMenu';
import { DATA_VIEW } from '../viewSpec/worldGraph';
import type { CameraDef } from './registry';
import { cameraGlyph } from './ui/glyphs';

/** A menu row; `disabled` = listed but not available now (its menu's `note` says why). */
export interface CameraMenuItem { id: string; label: string; disabled?: boolean }

/** The registry's switcher cameras as menu rows, named by `labels`. */
export function cameraMenuItems(labels: KnowledgeGraphLabels, cameras: readonly CameraDef[]): CameraMenuItem[] {
    return cameras.filter((c) => c.switcher !== false).map((c) => ({ id: c.id, label: labels[c.labelKey] }));
}

/** The camera that stays listed, disabled with why, when it is not available (the Data camera without schema files). */
const LISTED_WHEN_OFF: ReadonlySet<string> = new Set([DATA_VIEW]);

/**
 * The world's camera rows: the registry filtered ONCE, in its order — every available camera, plus the ones listed while off
 * (Data) — with `enabled` saying which can be picked now. An available camera outside the registry (a host's) comes last.
 */
export function worldCameraRows(registry: readonly CameraDef[], available: readonly CameraDef[]): { defs: CameraDef[]; enabled(id: string): boolean } {
    const on = new Set<string>(available.map((c) => c.id));
    const known = new Set(registry.map((c) => c.id));
    const defs = [...registry.filter((c) => on.has(c.id) || LISTED_WHEN_OFF.has(c.id)), ...available.filter((c) => !known.has(c.id))];
    return { defs, enabled: (id) => on.has(id) };
}

/** The world's ONE Views list (mockup VIEWS, drawn by the Views menu and More › Views alike): `worldCameraRows` as named rows. */
export function worldViewItems(labels: KnowledgeGraphLabels, registry: readonly CameraDef[], available: readonly CameraDef[]): CameraMenuItem[] {
    const rows = worldCameraRows(registry, available);
    return cameraMenuItems(labels, rows.defs).map((item) => (rows.enabled(item.id) ? item : { ...item, disabled: true }));
}

export interface CameraMenuProps {
    items: readonly CameraMenuItem[];
    /** The camera on show (marked current). */
    current: string | null;
    onPick(id: string): void;
    /** A camera that cannot be picked now stays listed, disabled, with `note` as its reason. */
    enabled?: ((id: string) => boolean) | undefined;
    note?: string | undefined;
    /** The rows' test id prefix (`${prefix}-${id}`). */
    testId?: string;
}

export function CameraMenu({ items, current, onPick, enabled, note, testId = 'kg-camera' }: CameraMenuProps) {
    return <>{items.map((item) => {
        const off = !!item.disabled || (enabled ? !enabled(item.id) : false);
        return <MenuItem key={item.id} icon={cameraGlyph(item.id)} current={item.id === current} disabled={off} title={off ? note : undefined}
            testId={`${testId}-${item.id}`} onClick={() => onPick(item.id)}>{item.label}</MenuItem>;
    })}</>;
}
