import type { Metadata } from 'next';
import { catalogPageMetadata } from '@/lib/seo';
import PhonePageClient from './PhonePageClient';

export async function generateMetadata(): Promise<Metadata> {
  return catalogPageMetadata('phonePage', '/crm/phone', { title: 'seoTitle', description: 'seoDescription' });
}

export default function PhonePage() { return <PhonePageClient />; }
