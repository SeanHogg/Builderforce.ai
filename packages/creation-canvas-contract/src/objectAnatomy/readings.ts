/**
 * What an anatomy is GIVEN, per kind: server records, and the verdicts of rules that already have an owner elsewhere.
 *
 * Every field is optional because each arrives on its own: the board half is ready at once, the server half after a request.
 * Absent means "not read yet", which is why no field here has a default. The shapes are structural and name only what an anatomy
 * uses, so a host passes its own typed records straight in.
 */
import type { GuidedCampaignRun } from '../guidedCampaign.js';
import type { WorkflowGraphShape } from '../workflowGraphProblems.js';
import type { AnatomyText } from './types.js';

export interface EmailCampaignReadings {
  /** The campaign checklist and the send gate, computed from the board. */
  readonly journey?: Pick<GuidedCampaignRun, 'checklist' | 'sendReadiness'>;
  readonly live?: {
    /** Null until the first message goes out; the counters below mean nothing before that. */
    readonly startedAt: string | null;
    readonly sent: number;
    readonly failed: number;
    readonly opened: number;
    readonly clicked: number;
    /** Why the server would refuse to send, as `CAMPAIGN_BLOCKERS` codes. */
    readonly blockers: readonly string[];
  };
}

export interface SocialCampaignReadings {
  readonly live?: {
    readonly posts: readonly {
      readonly id: number;
      readonly network: string;
      readonly accountName: string;
      /** `queued`, `uploading`, `pending`, `published`, `failed` or `skipped`. */
      readonly status: string;
      /** While uploading, how much of the file the network has confirmed. Null before it has said. */
      readonly uploadPercent: number | null;
      readonly error: string | null;
    }[];
    readonly blockers: readonly { readonly code: string; readonly network?: string; readonly account?: string; readonly fields?: string }[];
  };
}

export interface WorkflowReadings {
  readonly live?: {
    readonly definition: {
      readonly edges: WorkflowGraphShape['edges'];
      /** `kindName` is the step kind's label in the host's step catalog. */
      readonly nodes: readonly { readonly id: string; readonly label: string; readonly kindName: AnatomyText }[];
    };
  };
}

export interface DatasetReadings {
  /** Null when the dataset declares no contract. */
  readonly contract?: { readonly columns: readonly { readonly name: string; readonly type: string; readonly required?: boolean }[] } | null;
  readonly violations?: readonly {
    readonly severity: 'error' | 'warning';
    readonly rule: string;
    readonly column?: string;
  }[];
}

export interface ChartReadings {
  readonly series?: readonly { readonly id: string; readonly name: string; readonly points: number }[];
  /** The metric the chart names: its title, null when the board defines no such metric. Absent when the chart names none. */
  readonly metric?: { readonly name: string | null; readonly computed: boolean };
}

export interface SalesPipelineReadings {
  readonly stages?: readonly { readonly stage: string; readonly count: number; readonly unpriced: number }[];
  readonly deals?: readonly { readonly id: string; readonly title: string; readonly stage: string; readonly priced: boolean }[];
}

export interface TestPlanReadings {
  /** The release gate, computed from the runs, defects and sign-offs on the board. */
  readonly gate?: {
    readonly checks: readonly { readonly rule: string; readonly ok: boolean; readonly detail?: Readonly<Record<string, string | number>> }[];
  };
  readonly live?: {
    readonly runs: readonly { readonly id: string; readonly testName: string | null; readonly status: string }[];
  };
}

/** Kinds read from the board alone. */
type NoReadings = Readonly<Record<string, never>>;

export interface AnatomyReadingsByKind {
  emailCampaign: EmailCampaignReadings;
  salesCampaign: NoReadings;
  socialCampaign: SocialCampaignReadings;
  workflow: WorkflowReadings;
  dataset: DatasetReadings;
  chart: ChartReadings;
  website: NoReadings;
  salesPipeline: SalesPipelineReadings;
  course: NoReadings;
  testPlan: TestPlanReadings;
}

/** The kinds with an anatomy of their own. Every other kind is read by the default. */
export type AnatomyKind = keyof AnatomyReadingsByKind;
