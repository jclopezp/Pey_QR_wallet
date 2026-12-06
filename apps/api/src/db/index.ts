import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from './schema';
export function openDatabase(filename: string) {
  if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), { recursive: true });
  const sqlite = new Database(filename);
  // SQLite table rebuilds require foreign_keys to be disabled before the migration transaction.
  sqlite.pragma('foreign_keys = OFF');
  sqlite.pragma('journal_mode = WAL');
  const db = drizzle(sqlite, { schema });
  try {
    migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
  } finally {
    sqlite.pragma('foreign_keys = ON');
  }
  if ((sqlite.pragma('foreign_key_check') as unknown[]).length) {
    sqlite.close();
    throw new Error('Database foreign key integrity check failed');
  }
  return { db, sqlite };
}
export type Store = ReturnType<typeof openDatabase>;
