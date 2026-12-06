import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, index, uniqueIndex, check } from 'drizzle-orm/sqlite-core';
export const users = sqliteTable('users', {
  id: text().primaryKey(),
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  createdAt: integer().notNull(),
});
export const sessions = sqliteTable(
  'sessions',
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer().notNull(),
    createdAt: integer().notNull(),
  },
  (t) => [index('sessions_user').on(t.userId)],
);
export const businesses = sqliteTable('businesses', {
  id: text().primaryKey(),
  userId: text()
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text(),
  logoUrl: text(),
  color: text(),
  peyBankAccountId: text().unique(),
  bankAlias: text(),
  bankHolderName: text(),
  bankHolderType: text(),
  clabeLast4: text(),
  bankAccountStatus: text({ enum: ['none', 'pending', 'active', 'rejected'] })
    .notNull()
    .default('none'),
  bankAccountStatusUpdatedAt: integer(),
});
export const qrs = sqliteTable(
  'qrs',
  {
    id: text().primaryKey(),
    businessId: text()
      .notNull()
      .references(() => businesses.id),
    type: text({ enum: ['generic', 'custom'] }).notNull(),
    amountCents: integer().notNull(),
    concept: text(),
    peyQrId: text().unique(),
    qrString: text().notNull(),
    expiresAt: integer(),
    walletStatus: text({ enum: ['none', 'apple', 'google'] })
      .notNull()
      .default('none'),
    active: integer({ mode: 'boolean' }).notNull().default(true),
    createdAt: integer().notNull(),
    requestKey: text().unique(),
  },
  (t) => [
    index('qrs_business').on(t.businessId),
    uniqueIndex('one_generic')
      .on(t.businessId)
      .where(sql`${t.type} = 'generic' AND ${t.active} = 1`),
    check('integer_cents', sql`typeof(${t.amountCents}) = 'integer'`),
    check(
      'qr_rules',
      sql`(${t.type} = 'generic' AND ${t.amountCents} = 0 AND ${t.concept} IS NULL AND ${t.expiresAt} IS NULL) OR (${t.type} = 'custom' AND ${t.amountCents} > 0 AND ${t.concept} IS NOT NULL AND length(trim(${t.concept})) > 0)`,
    ),
  ],
);
export const payments = sqliteTable(
  'payments',
  {
    id: text().primaryKey(),
    qrId: text()
      .notNull()
      .references(() => qrs.id),
    peyTransactionId: text().notNull().unique(),
    webhookId: text().notNull().unique(),
    amountCents: integer().notNull(),
    concept: text(),
    numRef: text(),
    datePaid: integer().notNull(),
    raw: text().notNull(),
    createdAt: integer().notNull(),
    simulated: integer({ mode: 'boolean' }).notNull().default(false),
  },
  (t) => [
    index('payments_qr_date').on(t.qrId, t.datePaid),
    check('positive_amount', sql`${t.amountCents} > 0 AND typeof(${t.amountCents}) = 'integer'`),
  ],
);
export const webhookEvents = sqliteTable('webhook_events', {
  id: text().primaryKey(),
  type: text().notNull(),
  receivedAt: integer().notNull(),
  outcome: text({ enum: ['processed', 'ignored', 'failed'] }).notNull(),
});
export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
});
