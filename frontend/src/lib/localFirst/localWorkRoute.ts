import { isLocale, type Locale } from '@/i18n/config';

export const LOCAL_WORK_ROUTE = '/work/local';

export function localWorkRouteLocale(pathname: string | null): Locale | undefined {
  if (!pathname) return undefined;
  const [, locale, ...rest] = pathname.replace(/\/$/, '').split('/');
  return isLocale(locale) && `/${rest.join('/')}` === LOCAL_WORK_ROUTE ? locale : undefined;
}

export function isLocalWorkRoute(pathname: string | null): boolean {
  return pathname === LOCAL_WORK_ROUTE || pathname === `${LOCAL_WORK_ROUTE}/` || localWorkRouteLocale(pathname) !== undefined;
}
