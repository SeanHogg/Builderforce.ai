/**
 * rules/codeLinesMetric.ts — `code.lines` and `code.godFiles` (quality metrics): production code lines (non-blank,
 * non-comment) and files over {@link GOD_FILE_LINES} physical lines across the changed files, before vs after. The
 * counts come from `@builderforce/code/measure`, the same algorithm `measure_code_size` and `/loc` use, so a run's
 * delta here is exactly the whole-tree change.
 */

import { codeLineCount, GOD_FILE_LINES, isProductionCodePath, physicalLineCount } from '@builderforce/code/measure';
import type { MetricRule } from '../contract.js';
import { sideMetric } from './support/metric.js';

export const codeLinesMetric: MetricRule = {
    id: 'code-lines',
    version: 1,
    dimension: 'quality',
    reads: ['content'],
    derive(input) {
        return [
            sideMetric(input, {
                metricId: 'code.lines', unit: 'lines', threshold: { warn: 200, error: 1000, kind: 'abs' }, files: isProductionCodePath, combine: 'sum',
                value: (view) => codeLineCount(view.text, view.path),
            }),
            sideMetric(input, {
                metricId: 'code.godFiles', unit: 'count', threshold: { warn: 1, error: 5, kind: 'abs' }, files: isProductionCodePath, combine: 'sum',
                value: (view) => (physicalLineCount(view.text) > GOD_FILE_LINES ? 1 : 0),
            }),
        ];
    },
};
