import { describe, it, expect } from 'vitest';
import type { DeckSpec, RenderRequest, SlideSpec } from '@builderforce/document-contract';
import { fakeDocumentsPort } from '../documents/fakeDocumentsPort.test-util';
import { renderRfpDocHtml, renderRfpDocPdf, renderRfpDocPptx, rfpDocSections, rfpDocSlides } from './rfpBranding';
import type { BrandPalette, RfpResponseBody } from './types';

const palette: BrandPalette = {
  primary: '#ff6b4a',
  secondary: '#0e7490',
  accent: '#22d3ee',
  text: '#111827',
  background: '#ffffff',
};

function sampleBody(): RfpResponseBody {
  return {
    executiveSummary: 'We raise to scale the product.',
    grounding: { mode: 'existing', projectId: 1, projectName: 'Acme' },
    capabilityRoster: {
      capabilities: ['billing'],
      keyComponents: [{ name: 'Ledger', responsibility: 'Money in' }],
      frameworks: ['Hono'],
      primaryLanguages: ['TypeScript'],
      valueProps: ['Deterministic quotes'],
      source: 'diagnostics',
    },
    costModel: {
      buildCostUsd: 80000,
      agenticCostUsd: 2000,
      marketingCostUsd: 8200,
      contingencyUsd: 9020,
      subtotalCostUsd: 99220,
      marginPct: 0.25,
      marginUsd: 25780,
      quotedPriceUsd: 125000,
      effortWeeks: 10,
      lineItems: [{ label: 'Build', category: 'build', amountUsd: 80000 }],
    },
    plan: {
      phases: [{
        name: 'Build',
        startDate: '2026-01-01',
        endDate: '2026-03-01',
        milestones: [{ name: 'Beta', date: '2026-02-01' }],
      }],
    },
    risks: [{ title: 'Key-person', severity: 'medium', mitigation: 'Documented runbooks' }],
    dependencies: [{ title: 'Bank feed', type: 'external', note: 'Plaid' }],
    timeline: { startDate: '2026-01-01', endDate: '2026-03-01', weeks: 8 },
    branding: { requester: palette, tenant: palette, blended: palette },
  };
}

describe('rfpDocSections / rfpDocSlides', () => {
  it('splits the body into one slide per heading, sharing the quoted price with HTML', () => {
    const body = sampleBody();
    const slides = rfpDocSlides(body);
    expect(slides.map((s) => s.title)).toEqual([
      'Executive summary',
      'Capabilities & approach',
      'Investment & commercials',
      'Delivery plan',
      'Key risks',
      'Dependencies',
    ]);

    const investment = rfpDocSections(body).find((b) => b.kind === 'table' && b.head[0] === 'Line item');
    expect(investment).toMatchObject({
      kind: 'table',
      rows: expect.arrayContaining([['Quoted price', '$125,000']]),
    });
    expect(renderRfpDocHtml({
      title: 'Fundraising pack — Acme',
      requesterOrgName: 'Lead fund',
      tenantName: 'Acme',
      body,
      generatedAtIso: '2026-04-01',
    })).toContain('$125,000');
  });
});

const opts = () => ({
  title: 'Fundraising pack — Acme',
  requesterOrgName: 'Lead fund',
  tenantName: 'Acme',
  body: sampleBody(),
  generatedAtIso: '2026-04-01',
});

describe('renderRfpDocPptx', () => {
  it('sends a title slide plus one slide per section as a pptx slides request', async () => {
    const fake = fakeDocumentsPort();
    const bytes = await renderRfpDocPptx(opts(), fake);
    expect(new TextDecoder().decode(bytes)).toBe('fake-pptx');

    const request = fake.renders[0]!.request;
    expect(request.format).toBe('pptx');
    const deck = (request.content as { slides: DeckSpec }).slides;
    expect(deck.layout).toBe('LAYOUT_16x9');
    expect(deck.slides).toHaveLength(1 + rfpDocSlides(sampleBody()).length);

    const [title, summary, , investment] = deck.slides;
    const text = (slide: SlideSpec | undefined) =>
      (slide?.elements ?? []).flatMap((e) => (e.type === 'text' && typeof e.content === 'string' ? [e.content] : []));
    expect(title!.background).toBe('FF6B4A');
    expect(text(title)).toContain('Fundraising pack — Acme');
    expect(text(title)).toContain('$125,000');
    expect(text(summary)).toContain('Executive summary');

    const tables = investment!.elements.filter((e) => e.type === 'table');
    expect(tables.length).toBeGreaterThan(0);
    const header = (tables[0] as { rows: Array<Array<{ options?: Record<string, unknown> }>> }).rows[0]![0]!;
    expect(header.options?.fill).toEqual({ color: '0E7490' });
    expect(JSON.stringify(deck)).not.toContain('#');
  });

  it('regression: the rfp proposal pdf and pptx are rendered through the documents port', async () => {
    const fake = fakeDocumentsPort();
    const pdf = await renderRfpDocPdf(opts(), fake);
    await renderRfpDocPptx(opts(), fake);
    expect(new TextDecoder().decode(pdf)).toBe('fake-pdf');
    expect(fake.renders.map((r) => r.request.format)).toEqual(['pdf', 'pptx']);

    const pdfRequest = fake.renders[0]!.request as Extract<RenderRequest, { format: 'pdf' }>;
    expect(pdfRequest.content).toEqual({ blocks: rfpDocSections(sampleBody()) });
    expect(pdfRequest.badge).toEqual({ label: 'Quoted price', value: '$125,000' });
    expect(pdfRequest.theme).toEqual({ accent: '#ff6b4a', secondary: '#0e7490' });
    expect(pdfRequest.subtitle).toBe('Prepared for Lead fund by Acme');
  });
});
