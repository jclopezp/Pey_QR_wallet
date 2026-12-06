import QRCode from 'qrcode';

/** Treat the payment instruction as opaque: never trim or otherwise rewrite it. */
export function encodeQr(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 10000) return null;
  try {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const quietZone = 4;
    const paths: string[] = [];
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col)) paths.push(`M${col + quietZone} ${row + quietZone}h1v1h-1z`);
      }
    }
    return { size: modules.size + quietZone * 2, path: paths.join('') };
  } catch {
    // Encoder failures can include payment data. Do not log the exception.
    return null;
  }
}
