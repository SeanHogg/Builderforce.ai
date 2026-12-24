import PageContainer from '@/components/PageContainer';

export function ReadablePage({ title, lede, children }: { title: string; lede: string; children: React.ReactNode }) {
  return (
    <PageContainer width="readable" style={{ padding: '40px 24px 72px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: 'var(--font-size-page-title)', fontWeight: 700, color: 'var(--text-primary)' }}>
          {title}
        </h1>
        <p style={{ margin: 0, fontSize: 'var(--font-size-lede)', color: 'var(--text-secondary)', maxWidth: '60ch' }}>
          {lede}
        </p>
      </header>
      {children}
    </PageContainer>
  );
}
