import { randomUUID } from 'node:crypto';
import { hash, argon2id } from 'argon2';
import { eq } from 'drizzle-orm';
import { loadConfig } from '../config';
import { openDatabase } from './index';
import { users, businesses, settings } from './schema';
const config = loadConfig();
if (config.NODE_ENV === 'production' || config.PEY_MODE !== 'mock')
  throw new Error('Seed is available only in local mock mode');
const store = openDatabase(config.DATABASE_URL);
const mode = store.db.select().from(settings).where(eq(settings.key, 'pey_mode')).get();
if (mode && mode.value !== 'mock') throw new Error('Cannot seed a live database');
store.db.insert(settings).values({ key: 'pey_mode', value: 'mock' }).onConflictDoNothing().run();
if (!store.db.select().from(users).where(eq(users.email, 'demo@example.com')).get()) {
  const userId = randomUUID();
  const passwordHash = await hash('demo-buzzqr-2026', { type: argon2id });
  store.db.transaction((tx) => {
    tx.insert(users)
      .values({ id: userId, email: 'demo@example.com', passwordHash, createdAt: Date.now() })
      .run();
    tx.insert(businesses)
      .values({
        id: randomUUID(),
        userId,
        name: 'Café Demo',
        peyBankAccountId: `mock-${randomUUID()}`,
        bankAccountStatus: 'active',
        bankAlias: 'Demo',
        clabeLast4: '9719',
      })
      .run();
  });
}
store.sqlite.close();
console.log('Local demo account ready. See README for the public demo credentials.');
