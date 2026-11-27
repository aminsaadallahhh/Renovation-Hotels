import 'server-only';
import path from 'node:path';
import { Pool } from '@neondatabase/serverless';
import { drizzle as drizzleNeon, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import * as schema from './schema';
import { seedReferenceData } from './seed';

export type DB = NeonDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];
/** Anything that can run queries: the database or an open transaction. */
export type Q = DB | Tx;

const g = globalThis as unknown as { __db?: Promise<DB> };

async function open(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    // Neon (WebSocket pool: supports interactive transactions).
    const pool = new Pool({ connectionString: url });
    const db = drizzleNeon(pool, { schema });
    await seedReferenceData(db);
    return db;
  }
  // No DATABASE_URL: embedded Postgres on disk, migrated automatically (local development only).
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const dir = path.join(process.env.DATA_DIR || path.join(process.cwd(), '.data'), 'pglite');
  (await import('node:fs')).mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  const typed = db as unknown as DB;
  await seedReferenceData(typed);
  return typed;
}

export function getDb(): Promise<DB> {
  if (!g.__db) g.__db = open().catch((e) => { g.__db = undefined; throw e; });
  return g.__db;
}

export { schema };
