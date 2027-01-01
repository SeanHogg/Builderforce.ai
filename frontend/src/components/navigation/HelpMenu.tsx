import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import LegalDocLink from '@/components/legal/LegalDocLink';
import LegalDocModal, { type LegalDocType } from '@/components/legal/LegalDocModal';
import { useLegalDocs } from '@/components/legal/useLegalDocs';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useAuth } from '@/lib/AuthContext';
import { useProductUpdatesUnread } from '@/lib/betaPrograms';
import { openFeedback } from '@/lib/feedbackEvents';
import { openProductUpdates } from '@/lib/productUpdates';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { ACCOUNT_KEY, MENU_CHORD_KEY, MENU_KEY, SEARCH_KEY, TOWN_KEYS, WORLD_KEY } from '@/lib/shellKeys';
import { useModKeyLabel } from '@/lib/shortcutLabel';

const DOCS_HREF = '/docs';
const SUPPORT_HREF = '/agents/contact';

/** What the help popover is showing; a legal document replaces it with the reader. */
type View = 'menu' | 'keys' | LegalDocType;
const isDoc = (view: View): view is LegalDocType => view === 'terms' || view === 'privacy';

function RowBody({ icon, children }: { icon: IconName; children: ReactNode }) {
  return <><Icon name={icon} size={17} className="ui-icon account-menu__row-icon" /><span className="account-menu__row-label">{children}</span></>;
}

/** The form lives with a project's feedback, so it is offered where there is a project to send it to. */
function useCanSendFeedback(): boolean {
  const { hasTenant } = useAuth();
  const scope = useOptionalProjectScope();
  return hasTenant && (scope?.currentProjectId ?? scope?.projects[0]?.id ?? null) !== null;
}

function Shortcuts() {
  const t = useTranslations('nav.help');
  const ta = useTranslations('accountMenu');
  const mod = useModKeyLabel();
  const keys = [
    [t('keySearch'), `${mod} ${SEARCH_KEY}`],
    [t('keyWorld'), WORLD_KEY],
    [t('keyTowns'), `${TOWN_KEYS[0]} – ${TOWN_KEYS.at(-1)}`],
    [ta('myAccount'), ACCOUNT_KEY],
    [t('keyUp'), 'Esc'],
    [t('keyMenu'), `${MENU_KEY} · ${mod} ${MENU_CHORD_KEY}`],
  ] as const;
  return (
    <dl className="nav-help__keys">
      {keys.map(([name, key]) => <div key={name}><dt>{name}</dt><dd><kbd className="nav-item__kbd">{key}</kbd></dd></div>)}
    </dl>
  );
}

function HelpPanel({ anchorRef, view, show, close, leave }: {
  anchorRef: RefObject<HTMLElement | null>;
  view: View;
  show: (view: View) => void;
  close: () => void;
  /** A row that opens something else was chosen. */
  leave: () => void;
}) {
  const t = useTranslations('nav.help');
  const tf = useTranslations('footer');
  const unread = useProductUpdatesUnread();
  const canSendFeedback = useCanSendFeedback();
  const { appVersion, apiVersion, legal, termsVersion, privacyVersion } = useLegalDocs();
  const layer = useRef<HTMLDivElement | null>(null);
  // The layer is drawn at the end of the page: the keyboard is brought to it, a frame later, once it is placed and can take it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => layer.current?.querySelector<HTMLElement>('a, button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [view]);
  const run = (act: () => void) => () => { leave(); act(); };

  return (
    <>
      <AnchoredPopover
        open={!isDoc(view)}
        anchorRef={anchorRef}
        layerRef={layer}
        onDismiss={close}
        placement="above"
        className="nav-help"
        role="dialog"
        aria-label={t('open')}
      >
        {view === 'keys' ? (
          <>
            <button type="button" className="account-menu__row" onClick={() => show('menu')}><RowBody icon="chevron-left">{t('shortcuts')}</RowBody></button>
            <Shortcuts />
          </>
        ) : (
          <>
            <Link href={DOCS_HREF} className="account-menu__row" onClick={leave}><RowBody icon="document">{t('docs')}</RowBody></Link>
            {canSendFeedback && <button type="button" className="account-menu__row" onClick={run(openFeedback)}><RowBody icon="message">{t('feedback')}</RowBody></button>}
            <Link href={SUPPORT_HREF} className="account-menu__row" onClick={leave}><RowBody icon="mail">{t('support')}</RowBody></Link>
            <button type="button" className="account-menu__row" onClick={run(openProductUpdates)}>
              <RowBody icon="sparkles">{t('whatsNew')}</RowBody>
              {unread > 0 && <span className="account-menu__row-hint">{tf('whatsNewUnread', { count: unread })}</span>}
            </button>
            <button type="button" className="account-menu__row" onClick={() => show('keys')}><RowBody icon="grip">{t('shortcuts')}</RowBody></button>
            <div className="account-menu__section nav-help__legal">
              <LegalDocLink type="terms" docVersion={termsVersion} className="account-menu__row" onOpen={show} compact />
              <LegalDocLink type="privacy" docVersion={privacyVersion} className="account-menu__row" onOpen={show} />
              <p className="nav-help__versions">{t('versions', { app: appVersion ?? '…', api: apiVersion ?? '…' })}</p>
            </div>
          </>
        )}
      </AnchoredPopover>
      <LegalDocModal type={isDoc(view) ? view : null} legal={legal} onClose={close} />
    </>
  );
}

/** "?" beside the version: docs, feedback, support, what's new, shortcuts and the legal documents, in both widths of the menu. */
export function HelpMenu({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const t = useTranslations('nav.help');
  const unread = useProductUpdatesUnread();
  const [view, setView] = useState<View | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const close = () => { setView(null); button.current?.focus(); };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="nav-mini"
        onClick={() => setView((shown) => (shown === null ? 'menu' : null))}
        aria-label={t('open')}
        title={t('open')}
        aria-haspopup="dialog"
        aria-expanded={view !== null}
      >
        <Icon name="help" size={18} />
        {unread > 0 && <span className="nav-mini__dot" aria-hidden="true" />}
      </button>
      {view !== null && <HelpPanel anchorRef={button} view={view} show={setView} close={close} leave={() => { close(); onNavigate?.(); }} />}
    </>
  );
}
