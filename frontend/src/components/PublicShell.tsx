import Sidebar from './Sidebar';
import TopBar from './TopBar';
import MobileBottomNav from './MobileBottomNav';
import AppFooter from './AppFooter';
import BetaBanner from './beta/BetaBanner';
import { useSidebarCollapse } from '@/lib/useSidebarCollapse';

/**
 * Shell for public marketing + browse pages. Reuses the same `.shell` grid +
 * Sidebar + TopBar as the app, but WITHOUT the OnboardingGate / emulation
 * chrome — so it renders for logged-out visitors (the gate returns null
 * pre-auth). The Sidebar and TopBar are auth-aware, so this one shell serves
 * both: marketing nav when logged out, app nav when signed in.
 *
 * Mobile: the Sidebar is not drawn; the bottom bar is the menu (`MobileBottomNav`).
 */
export default function PublicShell({ children }: { children: React.ReactNode }) {
  const { collapsed, toggle, collapse } = useSidebarCollapse();

  return (
    <div className="app-frame">
      {/* Same offer as in the app: a signed-in reader on a marketing/browse page
          is still someone who can join the beta. Renders nothing when signed out. */}
      <BetaBanner />
      <div className={`shell ${collapsed ? 'nav-collapsed' : ''}`} style={{ position: 'relative' }}>
        <TopBar />
        <Sidebar collapsed={collapsed} onToggleCollapsed={toggle} onCollapse={collapse} />
        <main id="main-content" className="content">
          {children}
          {/* One canonical site footer for every marketing/browse route. */}
          <AppFooter variant="full" />
        </main>
      </div>
      <MobileBottomNav />
    </div>
  );
}
