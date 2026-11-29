import type { CustomerView } from '../../../server/view-types.ts';
import type { Connection } from '../lib/live.ts';
import type { UiLocale } from '../lib/locale.ts';
import { both } from './strings.ts';
import { useShowEn } from '../ui/bilingual.tsx';

function Bi({ hi, en, locale }: { hi: string; en: string; locale: UiLocale }) {
  const showEn = useShowEn() || locale === 'en';
  return (
    <>
      <span lang="hi" className="bi-native-twin">
        {hi}
      </span>
      {showEn && (
        <span className="twin" lang="en">
          {en}
        </span>
      )}
    </>
  );
}

export function Banners({ view, connection, locale }: { view: CustomerView; connection: Connection; locale: UiLocale }) {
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
        <p className="banner banner-stale" role="alert" data-banner="price_changed">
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
