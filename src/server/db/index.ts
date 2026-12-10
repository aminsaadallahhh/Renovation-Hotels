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
    // Idle sockets are closed early (Neon drops them on its side), and a broken socket never crashes the server.
    const pool = new Pool({ connectionString: url, max: 10, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000 });
    pool.on('error', (e: unknown) => console.warn('[db] connexion perdue, elle sera rouverte :', (e as Error)?.message || e));
    resilientReads(pool);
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

/** A dropped WebSocket shows up as an ErrorEvent or a « connection terminated » error, not as an SQL error. */
function isConnectionError(e: unknown) {
  const err = e as { constructor?: { name?: string }; message?: string; code?: string } | null;
  if (!err) return false;
  if (err.constructor?.name === 'ErrorEvent' || err.constructor?.name === 'CloseEvent') return true;
  return /connection terminated|websocket|ECONNRESET|ETIMEDOUT|EPIPE|socket hang up|timeout exceeded when trying to connect/i.test(`${err.message || ''} ${err.code || ''}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Client = { query: (...args: unknown[]) => Promise<unknown>; release: (destroy?: unknown) => void };

/**
 * The WebSocket to Neon sometimes fails to open or drops (≈ 1 connection in 8 on a weak network).
 * - Opening a connection is retried up to 3 times: nothing has reached the database yet, so it is safe for every query
 *   and for transactions (drizzle opens them with pool.connect()).
 * - A read (SELECT) whose connection drops mid-way is retried up to twice on a fresh connection.
 *   A write is never re-sent: it might have reached the database before the socket broke.
 */
function resilientReads(pool: Pool) {
  const p = pool as unknown as { connect: (...a: unknown[]) => Promise<Client>; query: (...a: unknown[]) => Promise<unknown> };
  const connect = p.connect.bind(pool);
  const connectRetry = async (): Promise<Client> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await connect();
      } catch (e) {
        if (attempt >= 3 || !isConnectionError(e)) throw e;
        await sleep(250 * (attempt + 1));
      }
    }
  };
  p.connect = (...args: unknown[]) => (typeof args[0] === 'function' ? connect(...args) : connectRetry());
  p.query = async (...args: unknown[]) => {
    const a0 = args[0] as string | { text?: string };
    const text = typeof a0 === 'string' ? a0 : a0?.text || '';
    const isRead = /^\s*(select|with)\b/i.test(text) && !/\b(insert|update|delete)\b/i.test(text);
    for (let attempt = 0; ; attempt++) {
      const client = await connectRetry();
      try {
        const res = await client.query(...args);
        client.release();
        return res;
      } catch (e) {
        const broken = isConnectionError(e);
        client.release(broken ? true : undefined); // a broken connection is thrown away, never reused
        if (!isRead || !broken || attempt >= 2) throw e;
        await sleep(300 * (attempt + 1));
      }
    }
  };
}

export function getDb(): Promise<DB> {
  if (!g.__db) g.__db = open().catch((e) => { g.__db = undefined; throw e; });
  return g.__db;
}

export { schema };
