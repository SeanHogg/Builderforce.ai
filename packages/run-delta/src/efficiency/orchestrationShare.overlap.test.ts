/**
 * regression: orchestration time is the time the stage spans cover, each millisecond once, less the model time inside it.
 * - A stage span that ran inside another (a tool's `dispatch`, a `finish` check, inside the `kernel` loop) was added to it.
 * - A model request that began in the millisecond its stage's span closed was taken for covered: its whole time was subtracted from
 *   a total that never held it, and the run read as (almost) no orchestration.
 */
import { describe, expect, it } from 'vitest';
import type { TraceSpan } from './contract.js';
import { analyzeRunEfficiency } from './index.js';
import { orchestrationMs, orchestrationShare } from './rules/orchestrationShare.js';

const stage = (name: string, startedAt: number, ms: number): TraceSpan => ({ stage: name, startedAt, ms });
const request = (startedAt: number, ms: number, op = 'model_request'): TraceSpan => ({ stage: 'kernel', op, model: true, startedAt, ms });
const reasonsOf = (spans: TraceSpan[]) => analyzeRunEfficiency({ trace: { spans }, budgets: { orchestrationP50Ms: 0 } })
    .unmeasured.filter((u) => u.ruleId === orchestrationShare.id).map((u) => u.reason);

const OPENING = [stage('start', 0, 40), stage('compose', 40, 60)];
/** One 657 ms kernel loop: two requests of 80 ms, and a 226 ms tool call between them. */
const KERNEL = stage('kernel', 100, 657);
const REQUESTS = [request(110, 80), request(430, 80)];

describe('regression: a stage span inside another is counted once', () => {
    it('a tool call and a finish check inside the kernel loop add nothing to it', () => {
        const alone = [...OPENING, KERNEL, ...REQUESTS];
        expect(orchestrationMs({ spans: alone })).toBe(100 + 657 - 160);
        const nested = [...alone, stage('dispatch', 200, 226), stage('finish', 520, 30), stage('ledger', 550, 5)];
        expect(orchestrationMs({ spans: nested })).toBe(597);
        expect(orchestrationMs({ spans: [...nested].reverse() })).toBe(597);
    });

    it('spans that overlap in part, tool calls or model requests that ran in parallel, count each millisecond once', () => {
        expect(orchestrationMs({ spans: [stage('surface', 0, 100), stage('start', 60, 80)] })).toBe(140);
        expect(orchestrationMs({ spans: [KERNEL, stage('dispatch', 200, 100), stage('dispatch', 200, 150)] })).toBe(657);
        expect(orchestrationMs({ spans: [KERNEL, request(110, 100), request(150, 100)] })).toBe(657 - 140);
    });

    it('time between two stages, which no span covers, is not counted', () => {
        expect(orchestrationMs({ spans: [stage('start', 0, 10), stage('compose', 50, 10)] })).toBe(20);
    });
});

describe('regression: a model request its stage span does not hold whole', () => {
    it('one that starts in the millisecond the kernel span closed is not covered by it', () => {
        const spans = [...OPENING, KERNEL, ...REQUESTS, request(757, 900, 'model_synthesis')];
        expect(orchestrationMs({ spans })).toBeUndefined();
        expect(reasonsOf(spans)).toEqual(['stage-span-missing']);
    });

    it('nor is one that runs past the end of the kernel span, or that another stage\'s span holds', () => {
        expect(orchestrationMs({ spans: [KERNEL, request(700, 100)] })).toBeUndefined();
        expect(orchestrationMs({ spans: [KERNEL, stage('finish', 757, 900), request(757, 900)] })).toBeUndefined();
    });

    it('a closing turn inside the kernel span is measured, up to the span\'s last millisecond', () => {
        const spans = [...OPENING, stage('kernel', 100, 1_557), ...REQUESTS, request(757, 900, 'model_synthesis')];
        expect(orchestrationMs({ spans })).toBe(597);
        expect(reasonsOf(spans)).toEqual([]);
    });

    it('a kernel loop per step, each opening in the millisecond the last one closed, holds each request in its own', () => {
        expect(orchestrationMs({ spans: [stage('kernel', 0, 100), stage('kernel', 100, 100), request(10, 90), request(100, 50)] })).toBe(60);
    });
});
