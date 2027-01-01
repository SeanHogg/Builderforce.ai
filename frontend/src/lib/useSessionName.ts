import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { givenBoardName } from '@builderforce/creation-canvas-contract';

/** A session's name as a person reads it, from the title a store or the API has for it. */
export type SessionNamer = (title: unknown) => string;

/** The name somebody gave a session, else the default in the person's own language. Every list of sessions names them with this. */
export function useSessionName(): SessionNamer {
  const t = useTranslations('creationCanvas');
  return useCallback((title) => givenBoardName(title) ?? t('untitledSession'), [t]);
}
