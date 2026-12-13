/** The view's tokens and type scale as the ONE code surface's tones (`@builderforce/code-editor`): every code and diff view in the view draws with these. */
import type { CodeTones, CodeTypeface } from '@builderforce/code-editor';
import { cssVar } from '../../scene/themeColors';
import { TYPE } from './type';

export const KG_CODE_TONES: CodeTones = {
    text: cssVar('text'), muted: cssVar('muted'), accent: cssVar('accent'), partner: cssVar('partner'), string: cssVar('line3'), number: cssVar('line5'),
    panel: cssVar('panel'), bg: cssVar('bg'), border: cssVar('border'), diffAdded: cssVar('diffAdded'), diffRemoved: cssVar('diffRemoved'),
};

export const KG_CODE_TYPEFACE: CodeTypeface = { mono: TYPE.mono, meta: TYPE.meta };
