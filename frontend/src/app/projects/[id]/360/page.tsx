import { redirect } from 'next/navigation';

/** The project Insights kiosk owns the health wheel, diagnostics, spend and run history. */
export default async function Project360Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/projects/${encodeURIComponent(id)}?surface=insights`);
}
