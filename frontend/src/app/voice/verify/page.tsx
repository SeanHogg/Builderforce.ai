import type { Metadata } from 'next';
import { Suspense } from 'react';
import { catalogPageMetadata } from '@/lib/seo';
import VoiceVerifyClient from './VoiceVerifyClient';

export async function generateMetadata(): Promise<Metadata> {
  return catalogPageMetadata('voice.provenance.verifyPage', '/voice/verify', { title: 'metaTitle', description: 'metaDescription' });
}

export default function VoiceVerifyPage() {
  return (
    <Suspense fallback={null}>
      <VoiceVerifyClient />
    </Suspense>
  );
}
