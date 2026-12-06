/** Development-only fixtures, excluded from the production entry point. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QrPresent } from './QrPresent';
import { QrCode } from './QrCode';
import { messages, type QrLocale } from './messages';

if (import.meta.env.DEV) {
  const params = new URLSearchParams(location.search);
  const locale: QrLocale = params.get('locale') === 'en' ? 'en' : 'es-MX';
  document.documentElement.lang = locale;
  document.documentElement.dataset.theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  const root = document.getElementById('root');
  if (root)
    createRoot(root).render(
      <StrictMode>
        <main className="qr-feature">
          <QrPresent
            businessName="DEMO — Fixture"
            locale={locale}
            qr={{ type: 'generic', amountCents: 0, qrString: 'DEMO-NOT-A-PAYMENT' }}
          />
          <QrPresent
            businessName="DEMO — Fixture"
            locale={locale}
            qr={{
              type: 'custom',
              amountCents: 15000,
              concept: 'DEMO',
              qrString: 'DEMO-NOT-A-PAYMENT',
            }}
          />
          <QrCode value="" label={messages[locale].title} locale={locale} />
        </main>
      </StrictMode>,
    );
}
