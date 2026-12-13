import type { Metadata } from 'next';
import { catalogPageMetadata } from '@/lib/seo';
import SkillsBrowser from './SkillsBrowser';
import { fetchSkills } from './skillsData';

export async function generateMetadata(): Promise<Metadata> {
  return catalogPageMetadata('agents.skills', '/agents/skills', { title: 'metaTitle', description: 'metaDescription' });
}

export default async function SkillsPage() {
  const skills = await fetchSkills();
  return <SkillsBrowser skills={skills} />;
}
