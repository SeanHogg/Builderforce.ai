import { describe, expect, it } from 'vitest';
import { glossaryOf, splitIdentifier } from './glossary.js';

describe('glossary', () => {
    it('splits identifiers and ranks the distinctive terms', () => {
        expect(splitIdentifier('parseHTMLInvoice2_total-sum')).toEqual(['parse', 'html', 'invoice', '2', 'total', 'sum']);
        expect(glossaryOf(['invoiceTotal', 'getInvoice'], ['invoiceTotal', 'getInvoice', 'userName', 'userTotal'], 2)).toEqual(['invoice', 'total']);
    });
});
