import { describe, expect, it } from 'vitest';
import { journeyChecklist, type JourneyChecklistInput } from './guidedCampaign.js';

const ready: JourneyChecklistInput = {
  brand: { name: 'Acme', palette: [], typography: [], voice: 'plain', doNotSay: ['the fastest'] },
  audienceName: 'Founders',
  audienceConsent: 'optIn',
  accounts: { email: true },
  intake: { offer: 'Trial', channels: ['email'] },
  copyBody: 'Start a trial.',
};
const reasons = (patch: Partial<JourneyChecklistInput>) =>
  Object.fromEntries(journeyChecklist({ ...ready, ...patch }).items.map((item) => [item.item, item.reason]));

describe('journeyChecklist reasons (the one campaign checklist)', () => {
  it('answers ok for every ready item', () => {
    expect(reasons({})).toEqual({ brand: 'ok', audience: 'ok', sender: 'ok', offer: 'ok', copy: 'ok' });
  });

  it('says which half of the brand is missing', () => {
    expect(reasons({ brand: null }).brand).toBe('no_brand');
    expect(reasons({ brand: { ...ready.brand!, voice: undefined } }).brand).toBe('voice_missing');
    expect(reasons({ brand: { ...ready.brand!, doNotSay: [] } }).brand).toBe('do_not_say_missing');
  });

  it('tells an unrecorded consent basis from one that is not consent', () => {
    expect(reasons({ audienceName: '' }).audience).toBe('no_audience');
    expect(reasons({ audienceConsent: 'unknown' }).audience).toBe('no_consent_basis');
    expect(reasons({ audienceConsent: null }).audience).toBe('no_consent_basis');
    expect(reasons({ audienceConsent: 'imported' }).audience).toBe('consent_not_affirmative');
  });

  it('names the channels with no sender', () => {
    const { items } = journeyChecklist({ ...ready, intake: { offer: 'Trial', channels: ['email', 'sms'] } });
    expect(items.find((item) => item.item === 'sender')).toEqual({ item: 'sender', ready: false, reason: 'no_sender', channels: ['sms'] });
  });

  it('tells no draft from a draft that breaks the brand', () => {
    expect(reasons({ copyBody: ' ' }).copy).toBe('copy_empty');
    expect(reasons({ copyBody: 'We are the fastest.' }).copy).toBe('copy_forbidden_claim');
  });
});
