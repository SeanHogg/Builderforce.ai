import { describe, expect, it } from 'vitest';
import { ratingFailureLabelOf } from './chatLabels';

describe('ratingFailureLabelOf', () => {
  it('regression: VSIX passes the localized rating-failure label', () => {
    const label = ratingFailureLabelOf({ 'app.ratingSaveFailed': 'Deine Bewertung konnte nicht gespeichert werden: {reason}' });
    expect(label('500')).toBe('Deine Bewertung konnte nicht gespeichert werden: 500');
  });

  it('falls back to the English wording when the host bundle lacks the key', () => {
    expect(ratingFailureLabelOf({})('boom')).toBe('Could not save your rating: boom');
  });
});
