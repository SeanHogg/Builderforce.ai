/** The Brain's transcript summary samples as the ONE role table's utility row (pipeline-bench D4), stated on the stream call. */
import { describe, expect, it } from 'vitest';
import { ROLE_SAMPLING } from '@builderforce/agent-run';
import { streamSummaryCompletion, type SummaryStreamFn } from './transcriptSummarizer';

describe('streamSummaryCompletion sampling', () => {
  it('regression: the summary stream call states the utility row\'s temperature, not the stream\'s default', async () => {
    const calls: Array<Parameters<SummaryStreamFn>[0]> = [];
    const stream: SummaryStreamFn = async (opts) => { calls.push(opts); return { text: 'note' }; };
    await streamSummaryCompletion(stream, undefined)({ system: 's', user: 'u', maxTokens: 100 });
    expect(calls[0]).toMatchObject({ role: 'utility', temperature: ROLE_SAMPLING.utility.temperature });
    expect(calls[0]).not.toHaveProperty('topP');
  });
});
