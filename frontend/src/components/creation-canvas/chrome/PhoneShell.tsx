// No 'use client' directive: rendered only inside the `CreationCanvas` and World page client boundaries.
import { BrandLockup } from '@/components/BrandLockup';
import { useBrandDoor } from '@/components/navigation/useBrandDoor';
import { usePhoneViewport } from '@/lib/usePhoneViewport';

/**
 * The product's mark, which shows the whole World. The shell draws it beside the World's header everywhere but on a phone, where it
 * has no brand cell (`data-phone-chrome`): there the header holds it, at the same width as that rule (`usePhoneViewport`).
 */
export function PhoneLogo() {
  const brand = useBrandDoor();
  if (!usePhoneViewport()) return null;
  return <span data-header-part="logo">
    <BrandLockup {...brand} size={22} className="aw-header__btn aw-header__logo">{null}</BrandLockup>
  </span>;
}
