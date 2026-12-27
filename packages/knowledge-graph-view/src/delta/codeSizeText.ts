/**
 * The run card's code-size line: "Code: 12,340 → 12,100 lines (−240, −1.9%)". Pure: the card's numbers and the host's
 * number formatter go in, the catalog's template comes out. A rise reads with a `+`, a change of nothing as `0`.
 */

import type { RunDeltaCodeSize } from '@builderforce/agent-tools/run-delta/contract';
import { fillTemplate } from '../template';
import { defaultFormatNumber } from './history/formatters';
import type { RunDeltaLabels } from './labels';

const MINUS = '−';

/** `+240`, `−240`, `0`: the sign is always written, with a true minus. */
const signed = (value: number, format: (n: number) => string): string => (value === 0 ? format(0) : `${value > 0 ? '+' : MINUS}${format(Math.abs(value))}`);

/** The change in percent of `before`, one decimal; 0 when there was no code before. */
export const codeSizePercent = (before: number, after: number): number => (before === 0 ? 0 : Math.round(((after - before) / before) * 1000) / 10);

export function codeSizeText(
    labels: Pick<RunDeltaLabels, 'codeSize'>,
    size: Pick<RunDeltaCodeSize, 'beforeLines' | 'afterLines'>,
    formatNumber: (value: number) => string = defaultFormatNumber,
): string {
    const change = size.afterLines - size.beforeLines;
    return fillTemplate(labels.codeSize, {
        before: formatNumber(size.beforeLines),
        after: formatNumber(size.afterLines),
        change: signed(change, formatNumber),
        percent: `${signed(codeSizePercent(size.beforeLines, size.afterLines), formatNumber)}%`,
    });
}
