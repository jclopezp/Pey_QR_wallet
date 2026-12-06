/** Presentation input; E2-2 will adapt its authenticated API response to this shape. */
export type QrPresentation = {
  qrString: string;
} & (
  | { type: 'generic'; amountCents: 0; concept?: never }
  | { type: 'custom'; amountCents: number; concept: string }
);
