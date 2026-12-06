import { useEffect, useId, useRef, useState } from 'react';
import type { QrPresentation } from '@buzzqr/shared';
import { QrCode, QrError } from './QrCode';
import { messages, type QrLocale } from './messages';
import { keepScreenAwake } from './wakeLock';

export type QrPresentProps = {
  qr: QrPresentation;
  businessName: string;
  logoUrl?: string;
  locale?: QrLocale;
  initialOpen?: boolean;
  notice?: string;
};

export function QrPresentationContent({
  qr,
  businessName,
  logoUrl,
  locale = 'es-MX',
}: QrPresentProps) {
  const text = messages[locale];
  if (qr.type !== 'generic' && qr.type !== 'custom') return <QrError locale={locale} />;
  if (
    qr.type === 'custom' &&
    (!Number.isSafeInteger(qr.amountCents) || qr.amountCents <= 0 || !qr.concept?.trim())
  )
    return <QrError locale={locale} />;
  const amount =
    qr.type === 'custom'
      ? new Intl.NumberFormat(locale === 'en' ? 'en-US' : locale, {
          style: 'currency',
          currency: 'MXN',
          currencyDisplay: 'narrowSymbol',
        }).format(qr.amountCents / 100) + ' MXN'
      : undefined;
  const description = amount ? `${text.custom}: ${amount}. ${qr.concept}` : text.generic;
  return (
    <div className="qr-content">
      {logoUrl && <img className="qr-logo" src={logoUrl} alt="" />}
      <h3>{businessName}</h3>
      <QrCode
        value={qr.qrString}
        label={`${text.alt.replace('{business}', businessName)}. ${description}`}
        size={640}
        locale={locale}
      />
      {amount ? (
        <>
          <p className="qr-amount">{amount}</p>
          <p>{qr.concept}</p>
        </>
      ) : (
        <p>{text.generic}</p>
      )}
    </div>
  );
}

/** Native modal dialog supplies focus containment and makes the background inert. */
export function QrPresent(props: QrPresentProps) {
  const [open, setOpen] = useState(props.initialOpen ?? false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const locale = props.locale ?? 'es-MX';
  const text = messages[locale];
  useEffect(() => {
    if (!open || !dialog.current) return;
    const element = dialog.current;
    const previousOverflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    const stop = keepScreenAwake(document, navigator);
    return () => {
      stop();
      element.close();
      document.body.style.overflow = previousOverflow;
      trigger.current?.focus();
    };
  }, [open]);
  return (
    <div className="qr-feature" lang={locale}>
      <button ref={trigger} type="button" onClick={() => setOpen(true)}>
        {text.present}
      </button>
      <dialog
        className="qr-present"
        ref={dialog}
        aria-modal="true"
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          setOpen(false);
        }}
      >
        {open && (
          <>
            <header className="qr-header">
              <h2 id={titleId}>{text.title}</h2>
              <button type="button" autoFocus onClick={() => setOpen(false)}>
                {text.close}
              </button>
            </header>
            {props.notice && <p className="notice">{props.notice}</p>}
            <QrPresentationContent {...props} />
          </>
        )}
      </dialog>
    </div>
  );
}
