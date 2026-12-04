import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { composerCommandMetadata, type BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { MessageActions } from './MessageActions';

const labels = { replay: 'Send again', rateUp: 'Good', rateDown: 'Bad', copy: 'Copy', copied: 'Copied' } as never;
const row = (role: string, metadata: string | null): BrainMessage =>
  ({ id: 1, role, content: 'some text', metadata, seq: 1, createdAt: '' });
const render = (message: BrainMessage, role: 'user' | 'assistant') =>
  renderToStaticMarkup(<MessageActions message={message} role={role} text="some text" labels={labels} onReplay={() => undefined} onRate={() => undefined} />);

describe('MessageActions', () => {
  it('offers a model reply its copy, send-again and rating actions', () => {
    const html = render(row('assistant', null), 'assistant');
    expect(html).toContain('Send again');
    expect(html).toContain('Good');
    expect(html).toContain('Bad');
  });

  it('regression: a composer command\'s host reply offers none of them (it is not a model answer)', () => {
    const html = render(row('assistant', composerCommandMetadata({ kind: 'reply', jobId: 'j1' })), 'assistant');
    expect(html).toBe('');
  });

  it('still offers the person\'s typed command line copy and send-again (which re-runs it)', () => {
    const html = render(row('user', composerCommandMetadata({ kind: 'input', jobId: 'j1' })), 'user');
    expect(html).toContain('Send again');
    expect(html).not.toContain('Good');
  });
});
