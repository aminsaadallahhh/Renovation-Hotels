// Database access for command-line scripts (outside Next.js).
import fs from 'node:fs';
import path from 'node:path';
import { config } from 'dotenv';
import * as schema from '../src/server/db/schema';
import type { DB } from '../src/server/db/index';

config({ path: '.env.local' });
config();

export async function openDb(): Promise<{ db: DB; close: () => Promise<void>; kind: 'neon' | 'pglite' }> {
  const migrationsFolder = path.join(process.cwd(), 'drizzle');
  // Scripts (schema changes, bulk copy) use the direct connection when available.
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import('@neondatabase/serverless');
    const { drizzle } = await import('drizzle-orm/neon-serverless');
    const { migrate } = await import('drizzle-orm/neon-serverless/migrator');
    const pool = new Pool({ connectionString: url });
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder });
    return { db: db as unknown as DB, close: () => pool.end(), kind: 'neon' };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const dir = path.join(process.env.DATA_DIR || path.join(process.cwd(), '.data'), 'pglite');
  fs.mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  return { db: db as unknown as DB, close: () => client.close(), kind: 'pglite' };
}
