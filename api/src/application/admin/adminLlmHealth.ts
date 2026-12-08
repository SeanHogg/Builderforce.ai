/**
 * The superadmin's manual vendor health probe: probe, then persist the result on
 * the operational database so the `llm-health` operation can diff against it.
 */
import type { Env } from '../../env';
import { buildTransactionalDatabase } from '../../infrastructure/database/connection';
import { probeVendor } from '../llm/vendorHealthProbe';
import { persistProbe } from '../llm/vendorProbeStore';
import type { VendorId } from '../llm/vendors';

export async function runManualVendorProbe(env: Env, vendor: VendorId) {
  const result = await probeVendor(env, vendor);
  await persistProbe(buildTransactionalDatabase(env), result, 'manual');
  return result;
}
