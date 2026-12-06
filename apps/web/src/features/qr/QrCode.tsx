import { useMemo } from 'react';
import { encodeQr } from './encode';
import { messages, type QrLocale } from './messages';
import './qr.css';

export function QrError({ locale = 'es-MX' }: { locale?: QrLocale }) {
  return (
    <p className="qr-feature qr-error" role="alert">
      <span aria-hidden="true">⚠ </span>
      {messages[locale].error}
    </p>
  );
}

export function QrCode({
  value,
  label,
  size = 320,
  locale = 'es-MX',
}: {
  value: string | null | undefined;
  label: string;
  size?: number;
  locale?: QrLocale;
}) {
  const encoded = useMemo(() => encodeQr(value), [value]);
  if (!encoded) return <QrError locale={locale} />;
  const dimension = Number.isFinite(size) && size > 0 ? size : 320;
  return (
    <svg
      className="qr-code"
      role="img"
      aria-label={label}
      width={dimension}
      height={dimension}
      viewBox={`0 0 ${encoded.size} ${encoded.size}`}
      shapeRendering="crispEdges"
    >
      <rect className="qr-paper" width={encoded.size} height={encoded.size} />
      <path className="qr-ink" d={encoded.path} />
    </svg>
  );
}
