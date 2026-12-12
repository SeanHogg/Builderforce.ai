import { describe, expect, it } from 'vitest';
import type { AgentTrigger as CoreAgentTrigger } from '@seanhogg/builderforce-webcontainers-core/manifest';
import type { ManifestAgentTrigger } from '@builderforce/creation-canvas-contract';
import type { AgentTrigger as WorkforceAgentTrigger } from '@builderforce/agent-workforce';
import type { KitAgentDeclaration } from '@builderforce/ide-templates/kits';

/**
 * ONE `AgentTrigger` (Agent World C3). The source-only packages cannot import core (the Workers that compile them
 * install none), so the contract keeps the one in-repo copy (`ManifestAgentTrigger`) and the workforce and the kits
 * alias it. The frontend installs core: this file does not COMPILE (`tsc`) if any of them drifts from core's.
 */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

const parity: {
  contract: Same<ManifestAgentTrigger, CoreAgentTrigger>;
  workforce: Same<WorkforceAgentTrigger, CoreAgentTrigger>;
  kits: Same<NonNullable<KitAgentDeclaration['triggers']>[number], CoreAgentTrigger>;
} = { contract: true, workforce: true, kits: true };

describe('AgentTrigger parity with core', () => {
  it('the contract, the workforce and the kits read the one trigger type core declares', () => {
    expect(parity).toEqual({ contract: true, workforce: true, kits: true });
    const every: ManifestAgentTrigger[] = [{ manual: true }, { cron: '0 9 * * 1' }, { service: 'api', event: 'ready' }, { event: 'lead.found' }];
    const core: CoreAgentTrigger[] = every;
    expect(core).toHaveLength(4);
  });
});
