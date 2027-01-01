import { describe, expect, it } from 'vitest';
import { guidedCampaignRun } from '../../guidedCampaign.js';
import type { EmailCampaignReadings, SocialCampaignReadings } from '../readings.js';
import { connect, faultsOf, hopOf, objectOf, partOf, read, states } from '../testSupport.js';

const NOT_MEASURED = { state: 'not_measured' };
const counted = (count: number) => ({ state: 'measured', count });

const journey = (over: Partial<Parameters<typeof guidedCampaignRun>[0]> = {}) => guidedCampaignRun({
  brand: null, audienceName: null, accounts: {}, intake: { channels: ['email'] }, persistence: 'server', ...over,
});
const live = (over: Partial<NonNullable<EmailCampaignReadings['live']>> = {}) =>
  ({ startedAt: '2026-03-01T10:00:00Z', sent: 120, failed: 0, opened: 40, clicked: 9, blockers: ['status'], ...over });

describe('an email campaign', () => {
  const campaign = objectOf('emailCampaign', { subject: 'Spring', bodyHtml: '<p>Hi</p>' });

  it('measures the hops its own counters cover and no others', () => {
    const reading = read(campaign, { readings: { live: live() } });
    expect(hopOf(reading, 'audience', 'email')).toEqual(counted(120));
    expect(hopOf(reading, 'email', 'click')).toEqual(counted(9));
    for (const [from, to] of [['click', 'landing'], ['landing', 'lead'], ['lead', 'revenue']] as const) expect(hopOf(reading, from, to)).toEqual(NOT_MEASURED);
  });

  it('regression: a campaign that never started is not measured, whatever zeros it stores', () => {
    const draft = read(objectOf('emailCampaign', { sent: 0, opened: 0, clicked: 0 }));
    const serverDraft = read(campaign, { readings: { live: live({ startedAt: null, sent: 0, opened: 0, clicked: 0, blockers: [] }) } });
    for (const reading of [draft, serverDraft]) {
      expect(reading.flow.edges.map((edge) => edge.measure)).toEqual(Array(5).fill(NOT_MEASURED));
      expect(partOf(reading, 'results')).toMatchObject({ filled: false, detail: { key: 'objectAnatomy.detail.not_sent' } });
    }
  });

  it('keeps a zero that a real send counted', () => {
    expect(hopOf(read(campaign, { readings: { live: live({ clicked: 0 }) } }), 'email', 'click')).toEqual(counted(0));
  });

  it('holds the board to the campaign checklist, and leaves what only the server knows unknown', () => {
    const reading = read(campaign, { readings: { journey: journey() } });
    expect(states(reading)).toEqual({
      brand: 'fail', audience: 'fail', sender: 'unknown', offer: 'fail', copy: 'fail', suppression: 'unknown', reachable: 'unknown', can_send: 'unknown',
    });
    expect(reading.checks[0]).toMatchObject({ partId: 'brand', detail: { key: 'objectAnatomy.detail.no_brand' } });
    expect(faultsOf(reading)).toEqual([]);
  });

  it('passes a campaign that is ready, and fails one with nobody left to send to', () => {
    const ready = journey({
      brand: { voice: 'Warm', doNotSay: ['cheap'] } as never, audienceName: 'Customers', audienceConsent: 'optIn', size: 10, suppressedCount: 2,
      accounts: { email: true }, intake: { channels: ['email'], offer: '10% off' }, copyBody: 'Hello',
    });
    expect(read(campaign, { readings: { journey: ready, live: live() } }).state).toBe('pass');
    const nobody = journey({ size: 2, suppressedCount: 5 });
    expect(states(read(campaign, { readings: { journey: nobody } }))).toMatchObject({ suppression: 'pass', reachable: 'fail' });
  });

  it('points each server refusal at the part that fixes it', () => {
    const reading = read(campaign, { readings: { journey: journey(), live: live({ startedAt: null, blockers: ['sender', 'audience', 'schedule'] }) } });
    expect(reading.checks.filter(({ rule }) => rule.startsWith('can_send')).map(({ rule, partId }) => [rule, partId]))
      .toEqual([['can_send:sender', 'sender'], ['can_send:audience', 'audience'], ['can_send:schedule', 'results']]);
    expect(states(reading).sender).toBe('fail');
    expect(reading.checks.find(({ rule }) => rule === 'can_send:sender')?.detail).toEqual({ key: 'growth.campaigns.blocker.sender' });
  });

  it('opens the landing page and the audience it is connected to', () => {
    const others = [objectOf('website', {}, 'site'), objectOf('audience', {}, 'people')];
    const reading = read(campaign, { others, connections: [connect('it', 'site'), connect('people', 'it')] });
    expect(partOf(reading, 'landing')).toMatchObject({ objectId: 'site', filled: true });
    expect(partOf(reading, 'audience')).toMatchObject({ objectId: 'people', filled: true });
    // Neither is listed a second time.
    expect(partOf(reading, 'connections')).toBeUndefined();
  });
});

describe('a sales campaign', () => {
  it('asks for a market, a subject, an owner and a date', () => {
    expect(states(read(objectOf('salesCampaign')))).toEqual({ market: 'fail', subject: 'fail', owner: 'fail', schedule: 'fail' });
    const full = { market: 'Clinics', subject: 'Hello', ownerUserId: 'u1', scheduledAt: '2026-03-01T10:00:00Z' };
    const reading = read(objectOf('salesCampaign', full));
    expect(reading.state).toBe('pass');
    // The owner's id is not shown.
    expect(partOf(reading, 'owner')).toMatchObject({ detail: { key: 'objectAnatomy.value.set' } });
  });

  it('counts what went out and came back, and not which reply became a meeting', () => {
    const others = [objectOf('salesMeeting', {}, 'm1')];
    const reading = read(objectOf('salesCampaign', { sent: 30, replies: 4 }), { others, connections: [connect('it', 'm1')] });
    expect(reading.flow.edges.map((edge) => edge.measure)).toEqual([counted(30), counted(4), NOT_MEASURED]);
    expect(states(reading).schedule).toBe('pass');
    expect(partOf(reading, 'object:m1')).toMatchObject({ objectId: 'm1' });
    expect(faultsOf(reading)).toEqual([]);
  });

  it('regression: an unsent campaign is not measured', () => {
    expect(read(objectOf('salesCampaign', { sent: 0, replies: 0 })).flow.edges.map((edge) => edge.measure)).toEqual(Array(3).fill(NOT_MEASURED));
  });
});

describe('a social campaign', () => {
  const post = (id: number, status: string, over = {}) => ({ id, network: 'linkedin', accountName: `Acme ${id}`, status, uploadPercent: null, error: null, ...over });
  const withLive = (value: NonNullable<SocialCampaignReadings['live']>) => read(objectOf('socialCampaign', { body: 'Hello' }), { readings: { live: value } });

  it('knows nothing about publishing until the server answers', () => {
    expect(states(read(objectOf('socialCampaign', { body: 'Hello' })))).toEqual({ can_publish: 'unknown', posted: 'unknown' });
  });

  it('counts only the posts that are out', () => {
    const reading = withLive({ posts: [post(1, 'published'), post(2, 'queued'), post(3, 'failed', { error: 'Token expired' })], blockers: [] });
    expect(reading.flow.edges.map((edge) => edge.measure)).toEqual([counted(1), NOT_MEASURED, NOT_MEASURED]);
    expect(states(reading)).toEqual({ can_publish: 'pass', posted: 'fail' });
    expect(partOf(reading, 'post:3')?.detail).toEqual({ join: 'sentences', list: [{ key: 'creationCanvas.node.socialStatus.failed' }, { literal: 'Token expired' }] });
    expect(faultsOf(reading)).toEqual([]);
  });

  it('leaves waiting posts unknown, and an upload of unknown progress without a percentage', () => {
    const reading = withLive({ posts: [post(1, 'published'), post(2, 'uploading')], blockers: [] });
    expect(states(reading).posted).toBe('unknown');
    expect(JSON.stringify(partOf(reading, 'post:2'))).not.toContain('percent');
    expect(states(withLive({ posts: [post(1, 'published')], blockers: [] })).posted).toBe('pass');
  });

  it('points a refusal at the copy, the media or the accounts', () => {
    const reading = withLive({ posts: [], blockers: [{ code: 'noCopy' }, { code: 'needsMedia', account: 'Acme' }, { code: 'noAccounts' }] });
    expect(reading.checks.filter(({ state }) => state === 'fail').map(({ partId }) => partId)).toEqual(['copy', 'media', 'accounts']);
  });
});
