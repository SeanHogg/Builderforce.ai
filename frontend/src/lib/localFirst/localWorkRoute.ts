export const LOCAL_WORK_ROUTE = '/work/local';

export function isLocalWorkRoute(pathname: string | null): boolean {
  return pathname === LOCAL_WORK_ROUTE || pathname === `${LOCAL_WORK_ROUTE}/`;
}
