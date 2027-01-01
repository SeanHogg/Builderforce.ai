/** Which anatomy reads which kind. One row per kind that has its own; every other kind is read by the default. */
import { renameLegacyKind } from '../objectKinds.js';
import { defaultAnatomy } from './defaultAnatomy.js';
import { chartAnatomy } from './kinds/chart.js';
import { courseAnatomy } from './kinds/course.js';
import { datasetAnatomy } from './kinds/dataset.js';
import { emailCampaignAnatomy } from './kinds/emailCampaign.js';
import { salesCampaignAnatomy } from './kinds/salesCampaign.js';
import { salesPipelineAnatomy } from './kinds/salesPipeline.js';
import { socialCampaignAnatomy } from './kinds/socialCampaign.js';
import { testPlanAnatomy } from './kinds/testPlan.js';
import { websiteAnatomy } from './kinds/website.js';
import { workflowAnatomy } from './kinds/workflow.js';
import type { AnatomyKind } from './readings.js';
import type { AnatomyCheck, AnatomyCheckState, AnatomyFlow, AnatomyInput, ObjectAnatomy, ObjectPart } from './types.js';

export const OBJECT_ANATOMIES: { readonly [K in AnatomyKind]: ObjectAnatomy<K> } = {
  emailCampaign: emailCampaignAnatomy,
  salesCampaign: salesCampaignAnatomy,
  socialCampaign: socialCampaignAnatomy,
  workflow: workflowAnatomy,
  dataset: datasetAnatomy,
  chart: chartAnatomy,
  website: websiteAnatomy,
  salesPipeline: salesPipelineAnatomy,
  course: courseAnatomy,
  testPlan: testPlanAnatomy,
};

export const hasOwnAnatomy = (kind: string): kind is AnatomyKind => Object.hasOwn(OBJECT_ANATOMIES, kind);

export function objectAnatomyOf(kind: string): ObjectAnatomy {
  const current = renameLegacyKind(kind);
  // The readings are typed per kind where they are built; here the kind is only known at run time.
  return hasOwnAnatomy(current) ? OBJECT_ANATOMIES[current] as ObjectAnatomy : defaultAnatomy;
}

export interface ObjectAnatomyReading {
  readonly parts: readonly ObjectPart[];
  readonly flow: AnatomyFlow;
  readonly checks: readonly AnatomyCheck[];
  /** A blocking failure fails it. Otherwise one missing answer leaves it unknown. Advice alone never fails it. */
  readonly state: AnatomyCheckState;
}

/** The three readings of one object, at one moment. */
export function readObjectAnatomy(input: AnatomyInput): ObjectAnatomyReading {
  const anatomy = objectAnatomyOf(input.object.kind);
  const checks = anatomy.checks(input);
  const blocking = checks.some((entry) => entry.state === 'fail' && !entry.advisory);
  return {
    parts: anatomy.parts(input), flow: anatomy.flow(input), checks,
    state: blocking ? 'fail' : checks.some((entry) => entry.state === 'unknown') ? 'unknown' : 'pass',
  };
}
