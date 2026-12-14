import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { StudioProjectRoute } from '@/components/studio/StudioProjectRoute';

export default async function StudioProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const projectId = Number((await params).id);
  if (!Number.isInteger(projectId) || projectId <= 0) notFound();
  return <Suspense fallback={null}><StudioProjectRoute projectId={projectId} /></Suspense>;
}
