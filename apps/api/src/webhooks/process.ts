import { randomUUID } from 'node:crypto';
import { eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { parseMxn, type Payment } from '@buzzqr/shared';
import type { Store } from '../db';
import { businesses, payments, qrs, webhookEvents } from '../db/schema';
import { bankStatus } from '../integrations/pey';
const Envelope = z.object({ type: z.string() });
const PaymentEvent = z.object({
  type: z.literal('codi.qr.payment_received'),
  codiQrId: z.string().min(1),
  transactionId: z.string().min(1),
  amount: z.union([z.number(), z.string()]),
  concept: z.string().optional(),
  numRef: z.string().optional(),
  datePaid: z.number().int().positive().max(8640000000000),
  metadata: z
    .object({ externalMetadata: z.object({ qrId: z.string().optional() }).optional() })
    .optional(),
});
const BankEvent = z
  .object({
    type: z.literal('bank.account.updated'),
    id: z.string().optional(),
    bankAccountId: z.string().optional(),
    codiStatus: z.enum(['PENDING', 'PROCESSING', 'ACTIVE', 'ERROR']),
  })
  .refine((v) => v.id || v.bankAccountId);
export type SavedEvent = {
  businessId: string;
  name: 'payment.received' | 'bank.updated';
  data: Payment | { status: string };
};
export function processWebhook(
  store: Store,
  id: string,
  raw: string,
  simulated: boolean,
): SavedEvent | undefined {
  const payload: unknown = JSON.parse(raw);
  const envelope = Envelope.parse(payload);
  return store.db.transaction((tx) => {
    if (tx.select().from(webhookEvents).where(eq(webhookEvents.id, id)).get()) return;
    let outcome: 'processed' | 'ignored' | 'failed' = 'ignored';
    let event: SavedEvent | undefined;
    if (envelope.type === 'codi.qr.payment_received') {
      const parsed = PaymentEvent.safeParse(payload);
      if (!parsed.success) outcome = 'failed';
      else {
        const data = parsed.data;
        const qr = tx.select().from(qrs).where(eq(qrs.peyQrId, data.codiQrId)).get();
        if (qr) {
          let cents: number | undefined;
          try {
            cents = parseMxn(String(data.amount));
          } catch {
            outcome = 'failed';
          }
          if (cents !== undefined) {
            const duplicate = tx
              .select()
              .from(payments)
              .where(
                or(eq(payments.peyTransactionId, data.transactionId), eq(payments.webhookId, id)),
              )
              .get();
            if (!duplicate) {
              const payment = {
                id: randomUUID(),
                qrId: qr.id,
                amountCents: cents,
                concept: data.concept ?? qr.concept,
                datePaid: data.datePaid * 1000,
                simulated,
              };
              tx.insert(payments)
                .values({
                  ...payment,
                  peyTransactionId: data.transactionId,
                  webhookId: id,
                  numRef: data.numRef,
                  raw,
                  createdAt: Date.now(),
                })
                .run();
              event = { businessId: qr.businessId, name: 'payment.received', data: payment };
            }
            outcome = 'processed';
          }
        }
      }
    } else if (envelope.type === 'bank.account.updated') {
      const parsed = BankEvent.safeParse(payload);
      if (!parsed.success) outcome = 'failed';
      else {
        const data = parsed.data;
        const business = tx
          .select()
          .from(businesses)
          .where(eq(businesses.peyBankAccountId, data.bankAccountId ?? data.id!))
          .get();
        if (business) {
          const status = bankStatus(data.codiStatus);
          if (!(business.bankAccountStatus === 'active' && status === 'pending')) {
            tx.update(businesses)
              .set({ bankAccountStatus: status, bankAccountStatusUpdatedAt: Date.now() })
              .where(eq(businesses.id, business.id))
              .run();
            event = { businessId: business.id, name: 'bank.updated', data: { status } };
          }
          outcome = 'processed';
        }
      }
    }
    tx.insert(webhookEvents)
      .values({ id, type: envelope.type, receivedAt: Date.now(), outcome })
      .run();
    return event;
  });
}
