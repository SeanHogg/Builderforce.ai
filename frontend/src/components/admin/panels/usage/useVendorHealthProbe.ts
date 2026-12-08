import { useCallback, useState } from 'react';
import { adminApi, type VendorHealthSnapshot, type VendorId } from '@/lib/adminApi';

/**
 * Manual per-vendor health probes, keyed by vendor id. `result` holds the
 * snapshot from the last probe (it overrides the page-load `latest` row),
 * `running` toggles per vendor while a probe is in flight, and `error` holds the
 * last failure message for that vendor.
 */
export function useVendorHealthProbe() {
  const [result, setResult] = useState<Record<string, VendorHealthSnapshot>>({});
  const [running, setRunning] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<Record<string, string>>({});

  const probe = useCallback(async (vendor: VendorId) => {
    setRunning((prev) => ({ ...prev, [vendor]: true }));
    setError((prev) => ({ ...prev, [vendor]: '' }));
    try {
      const snapshot = await adminApi.probeVendorHealth(vendor);
      setResult((prev) => ({ ...prev, [vendor]: snapshot }));
    } catch (err) {
      setError((prev) => ({
        ...prev,
        [vendor]: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      setRunning((prev) => ({ ...prev, [vendor]: false }));
    }
  }, []);

  return { result, running, error, probe };
}
