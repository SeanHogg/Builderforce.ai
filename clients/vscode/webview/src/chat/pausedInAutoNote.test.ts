import { describe, expect, it } from 'vitest';
import { pausedInAutoNote } from './chatLabels';

const card = { name: 'run_command', args: { command: 'git reset --hard' } };

describe('pausedInAutoNote', () => {
  it('regression: the note is the host\'s reason, shown only when the pending confirm carries one', () => {
    expect(pausedInAutoNote({ ...card, autoPauseReason: 'Still asks.' } as never)).toEqual({ note: 'Still asks.' });
  });

  it('regression: an ordinary approval card (no reason) gets no note, whatever the Auto switch says', () => {
    expect(pausedInAutoNote(card)).toEqual({});
    expect(pausedInAutoNote(null)).toEqual({});
    expect(pausedInAutoNote(undefined)).toEqual({});
    expect(pausedInAutoNote({ ...card, autoPauseReason: '' } as never)).toEqual({});
  });
});
