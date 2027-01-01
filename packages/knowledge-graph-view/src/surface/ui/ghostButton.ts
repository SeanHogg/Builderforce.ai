import type { CSSProperties } from 'react';
import { cssVar } from '../../scene/themeColors';
import { TYPE } from './type';

/** The header's ghost button (design prototype `.btn.ghost`): borderless, 28px; `on` (an open panel) is the accent wash. `icon` makes it square. */
export const ghostButtonStyle = (on = false, icon = false): CSSProperties => ({
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 'calc(var(--kg-control, 40px) - 2px)', minWidth: icon ? 'calc(var(--kg-control, 40px) - 2px)' : 0,
    padding: icon ? 0 : '0 10px', border: '1px solid transparent', borderRadius: 4, background: on ? cssVar('accentSoft') : 'transparent', color: cssVar('text'), font: 'inherit', ...TYPE.pill,
    fontWeight: 400, cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none',
});
