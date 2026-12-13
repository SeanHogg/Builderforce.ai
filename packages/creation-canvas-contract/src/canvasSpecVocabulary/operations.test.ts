import { describe, expect, it } from 'vitest';
import { OPERATIONS_SPEC_FLAGS } from './operations.js';

describe('operations spec flags', () => {
  it('regression: a visit\'s check-in and check-out are mechanism-written and the on-site minutes are computed', () => {
    const visit = OPERATIONS_SPEC_FLAGS.visit;
    expect(visit.checkInAt).toEqual({ derived: true });
    expect(visit.checkOutAt).toEqual({ derived: true });
    expect(visit.onSiteMinutes).toEqual({ computed: true });
    expect(visit.evidence).toEqual({ bookkeeping: true });
  });

  it('regression: a work order\'s refs are bookkeeping, its cost is computed and its first-time-fix is derived', () => {
    const order = OPERATIONS_SPEC_FLAGS.workOrder;
    expect(order.assetRef).toEqual({ bookkeeping: true });
    expect(order.discipline).toEqual({ bookkeeping: true });
    expect(order.costToServe).toEqual({ computed: true });
    expect(order.firstTimeFix).toEqual({ derived: true });
    expect(order.site).toEqual({});
  });

  it('regression: a purchase order\'s approval and receipt cannot be asserted by a model patch', () => {
    const order = OPERATIONS_SPEC_FLAGS.purchaseOrder;
    expect(order.approvedBy).toEqual({ derived: true });
    expect(order.receivedAt).toEqual({ derived: true });
    expect(order.total).toEqual({ computed: true });
  });
});
