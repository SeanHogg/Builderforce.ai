import { BRAND } from '@/lib/content/brand';
import { useCopyrightYear } from '@/lib/content/useCopyrightYear';

export function Copyright() {
  const year = useCopyrightYear();
  return <span>{`© ${year} ${BRAND.name}`}</span>;
}
