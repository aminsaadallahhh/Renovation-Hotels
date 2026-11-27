import { sql } from 'drizzle-orm';
import { CATEGORIES, ROLE_LABELS, TRADES } from '@/domain/catalog';
import { DEFAULT_BLOCKS, DEFAULT_TYPES } from '@/domain/survey';
import type { Q } from './index';
import { blocks, defectCategories, roles, roomTypes, trades } from './schema';

/** Roles, trades and defect categories (idempotent). */
export async function seedReferenceData(db: Q) {
  await db.insert(roles).values(ROLE_LABELS.map(([code, label]) => ({ code, label })))
    .onConflictDoUpdate({ target: roles.code, set: { label: sql`excluded.label` } });
  await db.insert(trades).values(TRADES.map(([code, labelFr], sort) => ({ code, labelFr, sort })))
    .onConflictDoUpdate({ target: trades.code, set: { labelFr: sql`excluded.label_fr`, sort: sql`excluded.sort` } });
  await db.insert(defectCategories).values(CATEGORIES.map(([code, labelFr, defaultTrade], sort) => ({ code, labelFr, defaultTrade, sort })))
    .onConflictDoNothing();
}

/** A globally unique block code derived from `base` (block codes are referenced by rooms). */
export async function uniqueBlockCode(db: Q, base: string) {
  const taken = new Set((await db.select({ code: blocks.code }).from(blocks)).map((b) => b.code));
  let code = base, n = 2;
  while (taken.has(code)) code = `${base}_${n++}`;
  return code;
}

/** Default room types and blocks of a hotel (only the missing ones). */
export async function seedProjectLists(db: Q, projectId: string) {
  await db.insert(roomTypes).values(DEFAULT_TYPES.map(([code, label, surface], sort) => ({ projectId, code, label, surface, sort })))
    .onConflictDoNothing();
  const existing = new Set((await db.select({ base: blocks.baseCode }).from(blocks).where(sql`${blocks.projectId} = ${projectId}`)).map((b) => b.base));
  for (const [i, [base, label, phase]] of DEFAULT_BLOCKS.entries()) {
    if (existing.has(base)) continue;
    await db.insert(blocks).values({ code: await uniqueBlockCode(db, base), label, phase, sort: i, projectId, baseCode: base });
  }
}
