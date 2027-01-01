/**
 * The web catalogs around a canvas screen in the editor. Its two callbacks are built once: `use-intl` rebuilds every translator when
 * one of them is another function, and everything kept per translator on a board (each object's place in the World) with it.
 */
import type { ComponentProps, ReactNode } from 'react';
import { IntlProvider } from 'use-intl';
import { post } from '../bridge/vscodeBridge';

type IntlProps = ComponentProps<typeof IntlProvider>;

// A missing key must not blank the board: `use-intl` throws on lookup failure by default, and one stale key would take the whole
// canvas down inside an editor panel where there is no reload button.
const reportMissing: NonNullable<IntlProps['onError']> = (error) => post('canvas.i18nError', { message: String(error) });
const keyItself: NonNullable<IntlProps['getMessageFallback']> = ({ key }) => key;

export function CanvasIntlProvider({ locale, messages, children }: Pick<IntlProps, 'locale' | 'messages'> & { children: ReactNode }) {
  return <IntlProvider locale={locale} messages={messages} onError={reportMissing} getMessageFallback={keyItself}>{children}</IntlProvider>;
}
