/**
 * THE REALIZATION, as a card act — what a realization website DOES once a person signs it.
 *
 * `canvas_realize` lands a website that stands for a planned realization and leaves it
 * waiting on a signature. `website.build` is the human half of DEP-G003: a gated act, so
 * the Approval desk offers "Approve and build" for it, and one click stamps the approval
 * and runs this through the single card-act runner. The server resolves the tenant from
 * the session and refuses another tenant's realization, so nothing here is trusted from
 * the card beyond the id it carries.
 */

import { realizationApi } from '@/lib/realizationApi';
import { cardText, type CardAct } from '@/domains/canvas/application/CardAct';
import type { CreationObjectKind } from '@/domains/canvas/domain/canvasObject';

/** `website.build` — build the realization a website stands for. */
export const buildRealizationAct: CardAct = {
  kind: 'website' as CreationObjectKind,
  actions: ['build'],
  accountRequired: 'noticeRealizationBuildNeedsAccount',
  failureNotice: 'noticeRealizationBuildFailed',
  async run({ object, t }) {
    const realizationId = cardText(object.data as Record<string, unknown>, 'realizationId');
    if (!realizationId) return { notice: t('noticeRealizationNotLinked') };
    const { result } = await realizationApi.build(realizationId);
    const url = result.liveUrl ?? result.ingressUrl;
    return {
      patch: { realizationBuiltAt: new Date().toISOString(), ...(url ? { realizationUrl: url } : {}) },
      notice: url ? t('noticeRealizationBuilt', { url }) : t('noticeRealizationBuiltNoUrl'),
    };
  },
};

export const REALIZATION_CARD_ACTS: readonly CardAct[] = [buildRealizationAct];
