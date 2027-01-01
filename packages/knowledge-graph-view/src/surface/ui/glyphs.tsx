/**
 * Which registry icon a camera, a question or a panel wears, by id, and the action glyphs of the selection card (Go inside,
 * Callers, Simulate, Restructure). An icon row (`IconBar`) takes the NAME (`cameraIcon`, `questionIcon`, `chromeIcon`); a menu
 * item or a card takes the drawing (`...Glyph`). Either is decorative: the accessible name is the control's label. An id with no
 * icon of its own gives undefined, and its control keeps its words.
 */

import type { ReactNode } from 'react';
import { Icon, type IconName } from '@builderforce/design-system/react';
import { Glyph } from '@builderforce/stage3d/stage';

const CAMERA_ICONS: Readonly<Record<string, IconName>> = {
    transit: 'sheets', system: 'depth', graph: 'graph-nodes', map: 'mind-map', '3d': 'three-d', heat: 'insights', style: 'swatch', features: 'flag',
    flow: 'steps', sequence: 'sequence', data: 'database', list: 'menu',
    // The 3D / Flat switch (not cameras).
    depth3d: 'tilted-sheet', flat: 'flat-sheet',
};

const QUESTION_ICONS: Readonly<Record<string, IconName>> = {
    look: 'eye', missing: 'missing', where: 'route', wrong: 'warning', untested: 'untested', patterns: 'patterns', changed: 'clock', callers: 'callers',
    copied: 'copy', unused: 'unused', claims: 'document', layers: 'depth', knowledge: 'knowledge', more: 'more-horizontal',
};

/** The header's own icons, the answer column's tabs (the panel ids plus `act`) and a host's view switch. */
const CHROME_ICONS: Readonly<Record<string, IconName>> = {
    out: 'arrow-up', search: 'search', panels: 'side-panel', act: 'target', coverage: 'shield', patterns: 'patterns', api: 'braces', simulate: 'play',
    resolve: 'tools', run: 'review', agentRuns: 'bot', domains: 'folder', canvas: 'canvas', changes: 'diff', diff: 'diff',
};

const own = (icons: Readonly<Record<string, IconName>>) => (id: string): IconName | undefined => (Object.hasOwn(icons, id) ? icons[id] : undefined);
const drawn = (name: IconName | undefined): ReactNode => (name ? <Icon name={name} size={16} /> : undefined);

export const cameraIcon = own(CAMERA_ICONS);
export const questionIcon = own(QUESTION_ICONS);
export const chromeIcon = own(CHROME_ICONS);

export const cameraGlyph = (id: string): ReactNode => drawn(cameraIcon(id));
export const questionGlyph = (id: string): ReactNode => drawn(questionIcon(id));
export const chromeGlyph = (id: string): ReactNode => drawn(chromeIcon(id));

/** The action glyph names: what a card action, a lens or a fact can show. */
export const ACTION_GLYPHS = ['inside', 'out', 'callers', 'simulate', 'restructure', 'warning', 'testMissing', 'close', 'chevronUp'] as const;
export type ActionGlyphName = (typeof ACTION_GLYPHS)[number];

/** The icon for an action or fact; every name has one. */
export function actionGlyph(name: ActionGlyphName): ReactNode {
    switch (name) {
        // Go inside: an arrow dropping into a box.
        case 'inside': return <Glyph><path d="M8 2.5v6.5M5 6.5 8 9.5l3-3" /><path d="M3 10.5v2h10v-2" /></Glyph>;
        // Out: an arrow leaving upward (the camera bar's Out icon).
        case 'out': return <Glyph><path d="M8 13V3.5M4.5 7 8 3.5 11.5 7" /></Glyph>;
        // Callers: arrows coming in to a node.
        case 'callers': return <Glyph><circle cx="11.5" cy="8" r="2" /><path d="M2.5 4.5h4.5l2.2 2M2.5 11.5h4.5l2.2-2" /></Glyph>;
        // Simulate: a play triangle.
        case 'simulate': return <Glyph><path d="M5 3l8 5-8 5V3z" /></Glyph>;
        // Restructure: a box splitting into two.
        case 'restructure': return <Glyph><rect x="2.5" y="2.5" width="11" height="4" rx="1" /><rect x="2.5" y="9.5" width="4.5" height="4" rx="1" /><rect x="9" y="9.5" width="4.5" height="4" rx="1" /><path d="M5 6.5v3M11.2 6.5v3" /></Glyph>;
        // Warning (anti-pattern): a triangle with a mark.
        case 'warning': return <Glyph><path d="M8 2.5 14 13H2L8 2.5z" /><path d="M8 6.5v3" /><circle cx="8" cy="11.3" r="0.5" fill="currentColor" /></Glyph>;
        // Test missing: a dashed square.
        case 'testMissing': return <Glyph><rect x="3" y="3" width="10" height="10" rx="1.5" strokeDasharray="2.2 2" /></Glyph>;
        // Close: a cross.
        case 'close': return <Glyph><path d="M4 4l8 8M12 4l-8 8" /></Glyph>;
        // Chevron up: a card's collapse toggle (rotated half a turn when collapsed).
        case 'chevronUp': return <Glyph><path d="M4 10l4-4 4 4" /></Glyph>;
    }
}
