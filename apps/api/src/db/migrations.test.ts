import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { expect, it } from 'vitest';
import { openDatabase } from './index';
it('upgrades populated databases without losing payments and can run twice', () => {
  const dir = mkdtempSync(join(tmpdir(), 'buzzqr-migration-'));
  try {
    const initial = join(dir, 'initial');
    mkdirSync(join(initial, 'meta'), { recursive: true });
    const source = fileURLToPath(new URL('../../drizzle', import.meta.url));
    const journal = JSON.parse(readFileSync(join(source, 'meta/_journal.json'), 'utf8'));
    journal.entries = journal.entries.slice(0, 1);
    writeFileSync(join(initial, 'meta/_journal.json'), JSON.stringify(journal));
    writeFileSync(
      join(initial, '0000_true_gamma_corps.sql'),
      readFileSync(join(source, '0000_true_gamma_corps.sql')),
    );
    const filename = join(dir, 'test.db');
    const original = new Database(filename);
    migrate(drizzle(original), { migrationsFolder: initial });
    original.exec(
      "INSERT INTO users VALUES ('user','test@example.com','test-hash',1); INSERT INTO businesses (id,userId) VALUES ('business','user'); INSERT INTO qrs (id,businessId,type,amountCents,qrString,createdAt) VALUES ('qr','business','generic',0,'fixture',1); INSERT INTO payments (id,qrId,peyTransactionId,webhookId,amountCents,datePaid,raw,createdAt) VALUES ('payment','qr','txn','event',10,1,'{}',1);",
    );
    original.close();
    for (let attempt = 0; attempt < 2; attempt++) {
      const store = openDatabase(filename);
      expect(store.sqlite.prepare('SELECT amountCents FROM payments').get()).toEqual({
        amountCents: 10,
      });
      expect(store.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
      expect(store.sqlite.pragma('foreign_key_check')).toEqual([]);
      store.sqlite.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
