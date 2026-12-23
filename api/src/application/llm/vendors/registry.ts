/**
 * Vendor registry — single source of truth for which vendor owns which model,
 * how to classify a model's tier, and how to walk a multi-vendor cascade.
 *
 * Thin composer: state lives in `./registry/modules`, reads in `./registry/lookups`,
 * the cascade walk in `./registry/dispatch` (contract in `./registry/dispatchTypes`).
 * Adding a new vendor: add its `VendorModule` to `./registry/modules`.
 */

import { registerSchemaDialectResolver } from '../jsonSchemaSanitize';
import { registerStrictShapeResolver } from '../messageShapeSanitizer';
import type { VendorModule } from './types';
import { MODULES_BY_ID } from './registry/modules';
import { strictSchemaSupport } from './registry/lookups';

/** Wire the JSON-Schema sanitizer to read each vendor's `schemaDialect` from
 *  the registry (metadata-driven strip sets, no hardcoded vendor-id list).
 *  Done at module-init to avoid a circular import (the sanitizer is imported by
 *  the vendor modules themselves). Unknown ids resolve to no strip set. */
/** Same injection, same reason: the message-shape sanitizer is imported BY the
 *  vendor body builders, so it cannot import the registry back. A vendor whose
 *  constrained decoder is `limited` is a vendor whose request validator is strict —
 *  one piece of catalog metadata answers both questions. */
registerStrictShapeResolver((model: string): boolean => strictSchemaSupport(model) !== 'full');

registerSchemaDialectResolver((vendorId: string) => {
  const mod = (MODULES_BY_ID as Record<string, VendorModule | undefined>)[vendorId];
  return mod?.schemaDialect;
});

export {
  parseVendorPrefix,
  vendorForModel,
  vendorKeyBound,
  vendorRequiresLocalEgress,
  vendorRunsOnDevice, vendorOutputCeiling,
  tierForModel,
  modelSupportsTools,
  strictSchemaSupport,
  catalogEntry,
  isRoutableModel,
  getCatalog,
  getModule,
  getAllVendorIds,
  autoRoutableModelsByTier,
  catalogSupersessions,
  vendorFlagship,
  vendorGatedCoders,
  allVendorFlagships,
} from './registry/lookups';
export { CascadeExhaustedError, kindForStatus } from './registry/dispatchTypes';
export type { DispatchAttempt, DispatchResult } from './registry/dispatchTypes';
export { dispatchVendor, dispatchVendorStream } from './registry/dispatch';
