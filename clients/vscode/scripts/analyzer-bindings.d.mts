export interface BindingSpec { name: string; version: string; integrity: string }
type LockPackages = Record<string, { version?: string; integrity?: string }>;
export const OXC_BINDING_SUFFIX: Record<string, string>;
export const NATIVE_BINDING_SCOPES: string[];
export function analyzerBindingSpecs(lockPackages: LockPackages, target: string | undefined): BindingSpec[];
export function bindingMismatches(specs: BindingSpec[], installed: LockPackages): string[];
