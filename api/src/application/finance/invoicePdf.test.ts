import { describe, expect, it } from 'vitest';
import { fakeDocumentsPort } from '../documents/fakeDocumentsPort.test-util';
import { invoiceBlocks, invoicePdfRequest } from './invoicePdf';

const issuer = { name: 'Acme Holdings', accent: '#112233', secondary: '#445566' };
const document = {
  reference: 'INV/42',
  customerName: 'Northwind Ltd',
  currency: 'USD',
  status: 'open',
  amount: 1200,
  paidAmount: 500,
  outstanding: 700,
  issuedAtISO: '2026-01-02T00:00:00Z',
  dueAtISO: '2026-02-01T00:00:00Z',
  ageingDays: 0,
  notes: null,
  paymentLinkUrl: null,
  lines: [],
};

describe('invoicePdfRequest', () => {
  it('sends the blocks, the cover copy and the issuer brand', () => {
    const request = invoicePdfRequest(document, issuer);
    expect(request).toEqual({
      format: 'pdf',
      content: { blocks: invoiceBlocks(document, issuer) },
      title: 'Invoice INV/42',
      subtitle: 'From Acme Holdings to Northwind Ltd',
      badge: { label: 'Amount due', value: '$700.00' },
      footer: 'Invoice INV/42 · Acme Holdings · Due 2026-02-01',
      theme: { accent: '#112233', secondary: '#445566' },
    });
  });

  it('labels a settled invoice "Settled"', () => {
    const request = invoicePdfRequest({ ...document, paidAmount: 1200, outstanding: 0 }, issuer);
    expect(request.badge).toEqual({ label: 'Settled', value: '$0.00' });
  });

  it('regression: the invoice pdf is rendered through the documents port as blocks', async () => {
    const fake = fakeDocumentsPort();
    const bytes = await fake.render(invoicePdfRequest(document, issuer));
    expect(fake.renders).toHaveLength(1);
    const sent = fake.renders[0]!.request;
    expect(sent.format).toBe('pdf');
    expect('blocks' in sent.content).toBe(true);
    expect(new TextDecoder().decode(bytes)).toBe('fake-pdf');
  });
});
