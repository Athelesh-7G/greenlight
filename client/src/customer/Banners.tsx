import type { CustomerView } from '../../../server/view-types.ts';
import type { Connection } from '../lib/live.ts';
import type { UiLocale } from '../lib/locale.ts';
import { both } from './strings.ts';
import { Tx } from '../ui/tx.tsx';

function Bi({ hi, te, en }: { hi?: string; te?: string; en: string; locale?: UiLocale }) {
  return <Tx p={{ ...(hi !== undefined ? { hi } : {}), ...(te !== undefined ? { te } : {}), en }} />;
}

export function Banners({ view, connection, locale, attention = false }: { view: CustomerView; connection: Connection; locale: UiLocale; attention?: boolean }) {
  const changed = view.banners.includes('price_changed');
  const stale = view.banners.includes('stale_selection');
  return (
    <div className="banners" aria-live="polite">
      {connection === 'reconnecting' && (
        <p className="banner banner-pending" role="status">
          <span className="banner-icon" aria-hidden="true">
            ↻
          </span>
          <Bi {...both('reconnecting')} locale={locale} />
        </p>
      )}
      {changed && (
        <p className={`banner banner-stale${attention ? ' banner-attention' : ''}`} role="alert" data-banner="price_changed" data-attention={attention ? 'yes' : undefined}>
          <span className="banner-icon" aria-hidden="true">
            !
          </span>
          <Bi {...both('priceChanged')} locale={locale} />
        </p>
      )}
      {stale && !changed && (
        <p className="banner banner-stale" role="alert" data-banner="stale_selection">
          <span className="banner-icon" aria-hidden="true">
            !
          </span>
          <Bi hi={view.texts.stale.text} en={view.texts.stale.en} locale={locale} />
        </p>
      )}
      {view.integrity === 'BROKEN' && (
        <p className="banner banner-stale" role="alert">
          <Bi {...both('broken')} locale={locale} />
        </p>
      )}
    </div>
  );
}

/** Lane T (DEC-367): on every screen of a Telugu case while any Telugu label or core string is not reviewed by a native
 * Telugu speaker. Persistent: it has no close control and no setting hides it. */
export function TeluguDraftBanner({ view }: { view: Pick<CustomerView, 'language' | 'telugu_draft'> }) {
  if (view.language !== 'te' || !view.telugu_draft) return null;
  return (
    <p className="banner banner-pending" role="note" lang="en" data-telugu-draft="yes">
      Draft translation, not yet reviewed by a native speaker
    </p>
  );
}
