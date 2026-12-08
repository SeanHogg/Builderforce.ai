import React from 'react';

/** Rule drawn above the first row of every vendor group after the first. */
export const VENDOR_BREAK_BORDER = '2px solid var(--border-subtle)';

/** Whether row `i` starts a new vendor group in a vendor-sorted list. */
export function startsVendorGroup(rows: ReadonlyArray<{ vendor: string }>, i: number): boolean {
  return i === 0 || rows[i].vendor !== rows[i - 1].vendor;
}

/** Vendor label cell — shown only on the first row of each vendor group. */
export function VendorCell({ vendor, show }: { vendor: string; show: boolean }) {
  return (
    <td style={{ textTransform: 'uppercase', fontSize: 11, color: 'var(--text-muted)' }}>{show ? vendor : ''}</td>
  );
}
