import { useCallback } from 'react';
import { useTranslations } from 'next-intl';

/**
 * The web's wording for a thumb that could not be saved (`useBrainConversation`'s `ratingFailureLabel`): the `brain` catalog's
 * `ratingSaveFailed`, with the reason filled in. One stable function, so it never re-keys the conversation's rating callback.
 */
export function useRatingFailureLabel(): (reason: string) => string {
  const t = useTranslations('brain');
  return useCallback((reason: string) => t('ratingSaveFailed', { reason }), [t]);
}
