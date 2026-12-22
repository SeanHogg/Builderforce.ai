/**
 * The cameras as a vertical menu (mockup Views menu, M:3500-3505): one row per camera of the registry (`CAMERAS`, minus
 * any marked `switcher: false`), its glyph and name, the one on show marked current. The world shell's Views and More
 * menus draw it; `CameraBar`'s segment stays for the other hosts.
 */
import type { KnowledgeGraphLabels } from '../labels';
import { MenuItem } from '../viewSpec/PopMenu';
import type { CameraDef } from './registry';
import { cameraGlyph } from './ui/glyphs';

export interface CameraMenuItem { id: string; label: string }

/** The registry's switcher cameras as menu rows, named by `labels`. */
export function cameraMenuItems(labels: KnowledgeGraphLabels, cameras: readonly CameraDef[]): CameraMenuItem[] {
    return cameras.filter((c) => c.switcher !== false).map((c) => ({ id: c.id, label: labels[c.labelKey] }));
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
        const off = enabled ? !enabled(item.id) : false;
        return <MenuItem key={item.id} icon={cameraGlyph(item.id)} current={item.id === current} disabled={off} title={off ? note : undefined}
            testId={`${testId}-${item.id}`} onClick={() => onPick(item.id)}>{item.label}</MenuItem>;
    })}</>;
}
