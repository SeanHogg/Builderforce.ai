import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const replayToolCatalog = named({
  'replay.overview': {
    mutates: false,
  },
  'replay.funnel_evaluate': {
    mutates: false,
  },
  'replay.search_recordings': {
    mutates: false,
  },
  'replay.summarize_recording': {
    description:
      'A cited 3–5 sentence summary of ONE kept recording: what the visitor tried, where they struggled, how it ended. Each sentence ends with #<n>, the timeline moment it describes. '
      + 'Counts against the workspace\'s daily Insights AI limit when it has to be generated.',
    parameters: obj({ projectId: N, recordingId: S }, ['projectId', 'recordingId']),
    mutates: false,
  },
  'replay.prescriptions': {
    mutates: false,
  },
  'replay.prescription_draft': {
    description:
      'One fix\'s draft: the cited prescription, the drafted change (kind, target element, description), the acceptance metric and the finding it rests on. Read-only — '
      + 'applying a fix (a ticket, a preview, a test, a follow-up) is a person\'s action in Insights.',
    parameters: obj({ projectId: N, prescriptionId: S }, ['projectId', 'prescriptionId']),
    mutates: false,
  },
});
