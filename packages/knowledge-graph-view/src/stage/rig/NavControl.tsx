/** The graph's nav column: stage3d's ONE `NavControl`, coloured with this view's tokens. */

import { NavControl as StageNavControl, type NavControlProps, type NavLabels, type NavTheme } from '@builderforce/stage3d/stage';
import { cssVar } from '../../scene/themeColors';

export type { NavLabels };

const THEME: NavTheme = { text: cssVar('text'), border: cssVar('border'), panel: cssVar('panel'), muted: cssVar('muted') };

export function NavControl(props: Omit<NavControlProps, 'theme'>) {
    return <StageNavControl {...props} theme={THEME} />;
}
