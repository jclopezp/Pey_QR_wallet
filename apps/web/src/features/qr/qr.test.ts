import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { QrCode } from './QrCode';
import { QrPresentationContent } from './QrPresent';
import { encodeQr } from './encode';

describe('QR rendering', () => {
  it.each(['codi:fixture-123', ' Pago de prueba: café $150.00 — México '])(
    'AC1/AC2/AC8: decodes the actual SVG path and preserves opaque input: %s',
    (value) => {
      const markup = renderToStaticMarkup(createElement(QrCode, { value, label: 'QR' }));
      const size = Number(markup.match(/viewBox="0 0 (\d+)/)?.[1]);
      const path = markup.match(/ d="([^"]+)"/)?.[1] ?? '';
      expect(size).toBeGreaterThan(8);
      expect(markup).toContain('class="qr-paper"');
      const scale = Math.floor(288 / size); // 320 px viewport minus 16 px gutters.
      const width = size * scale;
      const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
      for (const match of path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
        const x = Number(match[1]);
        const y = Number(match[2]);
        expect(x).toBeGreaterThanOrEqual(4);
        expect(y).toBeGreaterThanOrEqual(4);
        expect(x).toBeLessThan(size - 4);
        expect(y).toBeLessThan(size - 4);
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++) {
            const index = ((y * scale + dy) * width + x * scale + dx) * 4;
            pixels[index] = pixels[index + 1] = pixels[index + 2] = 0;
          }
      }
      expect(jsQR(pixels, width, width)?.data).toBe(value);
    },
  );
  it.each([undefined, null, '', '   ', 'a'.repeat(10000)])(
    'AC10: rejects missing or unencodable data',
    (value) => {
      expect(encodeQr(value)).toBeNull();
      const markup = renderToStaticMarkup(createElement(QrCode, { value, label: 'QR' }));
      expect(markup).toContain('role="alert"');
      expect(markup).not.toContain('<svg');
    },
  );
  it('AC4/AC7/AC9/BR2: displays business, amount, concept and accessible alternative', () => {
    const markup = renderToStaticMarkup(
      createElement(QrPresentationContent, {
        qr: {
          type: 'custom',
          qrString: 'fixture',
          amountCents: 15000,
          concept: 'Corte de cabello',
        },
        businessName: 'Mi negocio',
        logoUrl: '/logo.svg',
      }),
    );
    expect(markup).toContain('Mi negocio');
    expect(markup).toContain('150.00');
    expect(markup).toContain('MXN');
    expect(markup).toContain('Corte de cabello');
    expect(markup).toContain('Código QR de pago para Mi negocio');
    expect(markup).toContain('src="/logo.svg"');
  });
  it('AC9/BR3: explains generic QR in English without a fixed amount', () => {
    const markup = renderToStaticMarkup(
      createElement(QrPresentationContent, {
        qr: { type: 'generic', qrString: 'fixture', amountCents: 0 },
        businessName: 'Shop',
        locale: 'en',
      }),
    );
    expect(markup).toContain('The customer enters the amount');
    expect(markup).not.toContain('qr-amount');
  });
  it.each([0, -1, 1.5, NaN, Infinity])('rejects invalid custom cents: %s', (amountCents) => {
    const markup = renderToStaticMarkup(
      createElement(QrPresentationContent, {
        qr: { type: 'custom', qrString: 'fixture', amountCents, concept: 'Item' },
        businessName: 'Shop',
      }),
    );
    expect(markup).toContain('role="alert"');
    expect(markup).not.toContain('<svg');
  });
});
