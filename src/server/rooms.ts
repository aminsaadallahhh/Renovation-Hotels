import 'server-only';
import { and, asc, count, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { plain, parseType } from '@/domain/labels';
import type { Q } from '@/server/db';
import {
  blocks, defectCategories, defectPhotos, defectProofs, defects, files, floors, roomTypes, rooms, trades, users, type Room,
} from '@/server/db/schema';
import type { Ctx } from '@/server/context';
import { log } from '@/server/audit';
import { bad } from '@/server/errors';

export async function getRoom(q: Q, id: string): Promise<Room | undefined> {
  const [r] = await q.select().from(rooms).where(eq(rooms.id, id));
  return r;
}

export const roomTypesOf = (q: Q, projectId: string) =>
  q.select({ code: roomTypes.code, label: roomTypes.label, surface: roomTypes.surface, active: roomTypes.active })
    .from(roomTypes).where(eq(roomTypes.projectId, projectId)).orderBy(asc(roomTypes.sort), asc(roomTypes.label));

export const blocksOf = (q: Q, projectId: string) =>
  q.select({ code: blocks.code, baseCode: blocks.baseCode, label: blocks.label, phase: blocks.phase, active: blocks.active })
    .from(blocks).where(eq(blocks.projectId, projectId)).orderBy(asc(blocks.sort), asc(blocks.label));

export type TypeRow = Awaited<ReturnType<typeof roomTypesOf>>[number];
export type BlockRow = Awaited<ReturnType<typeof blocksOf>>[number];

/** Code or label of a type (« suite », « Standard 20,9 m² ») → code; null if unknown. Empty → standard. */
export function typeCode(list: TypeRow[], v: unknown): string | null {
  if (v == null || String(v).trim() === '') return 'standard';
  const k = plain(v);
  const hit = list.find((x) => plain(x.code) === k || plain(x.label) === k);
  if (hit) return hit.code;
  const alias = parseType(v);
  return alias && list.some((x) => x.code === alias) ? alias : null;
}
/** Block code; null = no block; undefined = unknown block. */
export function blockCode(list: BlockRow[], v: unknown): string | null | undefined {
  if (v == null || String(v).trim() === '') return null;
  const k = plain(v);
  const hit = list.find((x) => plain(x.code) === k || plain(x.baseCode || '') === k || plain(x.label) === k);
  return hit ? hit.code : undefined;
}

/** Floor filter for the user's zone (manager limited to some floors). */
export function scopeWhere(ctx: Ctx): SQL | undefined {
  if (ctx.scope === null) return undefined;
  if (!ctx.scope.length) return sql`false`;
  return inArray(rooms.floorId, ctx.scope);
}

/** What still prevents a room from being "finished". */
export async function reservesOf(q: Q, room: Room) {
  const reasons: string[] = [];
  const [{ open }] = await q.select({ open: count() }).from(defects).where(and(eq(defects.roomId, room.id), eq(defects.status, 'ouvert')));
  const [{ toVerify }] = await q.select({ toVerify: count() }).from(defects)
    .where(and(eq(defects.roomId, room.id), eq(defects.status, 'ouvert'), eq(defects.workStatus, 'termine')));
  if (open) reasons.push(toVerify ? `${open} défaut(s) ouvert(s), dont ${toVerify} à vérifier` : `${open} défaut(s) ouvert(s)`);
  if (room.pasOuverte) reasons.push('pas pu ouvrir');
  if (room.status === 'non_inspectee' && !room.survey) reasons.push('jamais relevée');
  return reasons;
}

export async function markInspected(q: Q, ctx: Ctx, room: Room) {
  if (room.status !== 'non_inspectee') return;
  await q.update(rooms).set({ status: 'inspectee', updatedAt: new Date() }).where(eq(rooms.id, room.id));
  await log(q, ctx, 'status', 'room', room.id, { status: room.status }, { status: 'inspectee' });
}

export const LOT_MAX = 20;
export function lotNumber(v: unknown) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > LOT_MAX) throw bad(`Phase : un numéro de 1 à ${LOT_MAX}`);
  return n;
}

/** Natural order of rooms: floor level, numeric part, text. */
export const ROOM_ORDER = [asc(floors.level), sql`NULLIF(regexp_replace(${rooms.number}, '\\D.*$', ''), '')::numeric NULLS LAST`, asc(rooms.number)];

// ---------- Defects with their photos and proofs ----------
const workBy = alias(users, 'wu');
const verifiedBy = alias(users, 'vu');

export async function listDefects(q: Q, where: SQL | undefined, order: 'room' | 'report' = 'report') {
  const rows = await q.select({
    id: defects.id, ref: defects.ref, roomId: defects.roomId, sourceKey: defects.sourceKey, categoryCode: defects.categoryCode,
    tradeCode: defects.tradeCode, title: defects.title, description: defects.description, priority: defects.priority,
    status: defects.status, statusReason: defects.statusReason, identifiedAt: defects.identifiedAt, updatedAt: defects.updatedAt,
    identifiedByName: users.name, categoryLabel: defectCategories.labelFr, tradeLabel: trades.labelFr,
    roomNumber: rooms.number, floorName: floors.name, floorLevel: floors.level,
    workStatus: defects.workStatus, workNote: defects.workNote, workAt: defects.workAt, verifiedAt: defects.verifiedAt,
    verifyNote: defects.verifyNote, workByName: workBy.name, verifiedByName: verifiedBy.name,
  }).from(defects)
    .innerJoin(users, eq(users.id, defects.identifiedBy))
    .leftJoin(workBy, eq(workBy.id, defects.workBy))
    .leftJoin(verifiedBy, eq(verifiedBy.id, defects.verifiedBy))
    .innerJoin(defectCategories, eq(defectCategories.code, defects.categoryCode))
    .innerJoin(trades, eq(trades.code, defects.tradeCode))
    .innerJoin(rooms, eq(rooms.id, defects.roomId))
    .innerJoin(floors, eq(floors.id, rooms.floorId))
    .where(where)
    .orderBy(...(order === 'room'
      ? [sql`${defects.status} = 'ouvert' DESC`, PRIORITY_ORDER, asc(defects.identifiedAt)]
      : [...ROOM_ORDER, PRIORITY_ORDER, asc(defects.identifiedAt)]));
  return withPhotos(q, rows);
}
export const PRIORITY_ORDER = sql`CASE ${defects.priority} WHEN 'critique' THEN 0 WHEN 'haute' THEN 1 WHEN 'moyenne' THEN 2 ELSE 3 END`;

export type DefectView = Awaited<ReturnType<typeof listDefects>>[number];

async function withPhotos<T extends { id: string }>(q: Q, list: T[]) {
  const ids = list.map((d) => d.id);
  const photos = ids.length ? await q.select({
    id: defectPhotos.id, defectId: defectPhotos.defectId, fileId: defectPhotos.fileId, kind: defectPhotos.kind,
    createdAt: defectPhotos.createdAt, originalFileId: files.originalFileId, takenAt: files.takenAt,
  }).from(defectPhotos).innerJoin(files, eq(files.id, defectPhotos.fileId))
    .where(and(isNull(defectPhotos.removedAt), inArray(defectPhotos.defectId, ids))).orderBy(asc(defectPhotos.createdAt)) : [];
  const proofs = ids.length ? await q.select({ id: defectProofs.id, defectId: defectProofs.defectId, fileId: defectProofs.fileId, createdAt: defectProofs.createdAt })
    .from(defectProofs).where(inArray(defectProofs.defectId, ids)).orderBy(asc(defectProofs.createdAt)) : [];
  return list.map((d) => ({ ...d, photos: photos.filter((p) => p.defectId === d.id), proofs: proofs.filter((p) => p.defectId === d.id) }));
}

/** Next reference of a defect in a room: D-<room>-001, D-<room>-002… */
export async function nextDefectRef(q: Q, room: Room) {
  // Must run inside a transaction: the per-room lock (released at commit) makes two simultaneous additions
  // in the same room take turns, so they can never compute the same reference.
  await q.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`defect-ref:${room.id}`}))`);
  const [{ n }] = await q.select({ n: count() }).from(defects).where(eq(defects.roomId, room.id));
  return `D-${room.number}-${String(n + 1).padStart(3, '0')}`;
}

export function counts(list: { status: string; priority: string; roomId: string }[]) {
  return {
    total: list.length, open: list.filter((d) => d.status === 'ouvert').length,
    resolved: list.filter((d) => d.status === 'resolu').length,
    critical: list.filter((d) => d.priority === 'critique' && d.status === 'ouvert').length,
    rooms: new Set(list.map((d) => d.roomId)).size,
  };
}

/** Defects of the current hotel, limited to the user's zone, optionally by status ("tous" = all). */
export function defectsWhere(ctx: Ctx & { project: { id: string } }, extra: (SQL | undefined)[], status?: string) {
  return and(eq(defects.projectId, ctx.project.id), isNull(rooms.archivedAt), scopeWhere(ctx), status && status !== 'tous' ? eq(defects.status, status as 'ouvert') : undefined, ...extra);
}

