import 'server-only';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Ctx } from '@/server/context';
import { defects, floors, rooms, trades, users, workers, type Project } from '@/server/db/schema';
import { counts, defectsWhere, listDefects, ROOM_ORDER, scopeWhere, type DefectView } from '@/server/rooms';

type PCtx = Ctx & { project: Project };

export function groupByFloorRoom(list: DefectView[]) {
  const out: { name: string; level: number; rooms: { id: string; number: string; defects: DefectView[] }[] }[] = [];
  for (const d of list) {
    let fl = out.find((f) => f.name === d.floorName);
    if (!fl) { fl = { name: d.floorName, level: d.floorLevel, rooms: [] }; out.push(fl); }
    let rm = fl.rooms.find((r) => r.id === d.roomId);
    if (!rm) { rm = { id: d.roomId, number: d.roomNumber, defects: [] }; fl.rooms.push(rm); }
    rm.defects.push(d);
  }
  return out;
}

export async function reportsIndex(ctx: PCtx) {
  const all = await listDefects(ctx.db, defectsWhere(ctx, [], 'tous'));
  const tradeList = await ctx.db.select({ code: trades.code, label: trades.labelFr }).from(trades).orderBy(asc(trades.sort));
  const workerList = await ctx.db.select({ id: users.id, name: users.name, active: users.active, tradeCode: workers.tradeCode, company: workers.company, tradeLabel: trades.labelFr })
    .from(users).innerJoin(workers, eq(workers.userId, users.id)).innerJoin(trades, eq(trades.code, workers.tradeCode))
    .where(eq(users.role, 'ouvrier')).orderBy(asc(trades.sort), asc(users.name));
  const roomList = await ctx.db.select({ id: rooms.id, number: rooms.number }).from(rooms).innerJoin(floors, eq(floors.id, rooms.floorId))
    .where(and(eq(rooms.projectId, ctx.project.id), isNull(rooms.archivedAt), scopeWhere(ctx))).orderBy(...ROOM_ORDER);
  return {
    counts: counts(all),
    trades: tradeList.map((tr) => ({ ...tr, ...counts(all.filter((d) => d.tradeCode === tr.code)) })),
    workers: workerList.map((w) => ({ ...w, open: all.filter((d) => d.tradeCode === w.tradeCode && d.status === 'ouvert').length })),
    rooms: roomList.map((r) => ({ ...r, open: all.filter((d) => d.roomId === r.id && d.status === 'ouvert').length })),
  };
}

export async function tradeReport(ctx: PCtx, code: string, status: string) {
  const [trade] = await ctx.db.select({ code: trades.code, label: trades.labelFr }).from(trades).where(eq(trades.code, code));
  if (!trade) return null;
  const list = await listDefects(ctx.db, defectsWhere(ctx, [eq(defects.tradeCode, trade.code)], status));
  return { trade, counts: counts(list), floors: groupByFloorRoom(list) };
}

export async function workerReport(ctx: PCtx, id: string, status: string) {
  const [w] = await ctx.db.select({ id: users.id, name: users.name, phone: users.phone, tradeCode: workers.tradeCode, company: workers.company, tradeLabel: trades.labelFr })
    .from(users).innerJoin(workers, eq(workers.userId, users.id)).innerJoin(trades, eq(trades.code, workers.tradeCode)).where(eq(users.id, id));
  if (!w) return null;
  const list = await listDefects(ctx.db, defectsWhere(ctx, [eq(defects.tradeCode, w.tradeCode)], status));
  return { worker: w, counts: counts(list), floors: groupByFloorRoom(list) };
}

export async function roomReport(ctx: PCtx, roomId: string, status: string) {
  const list = await listDefects(ctx.db, defectsWhere(ctx, [eq(defects.roomId, roomId)], status));
  const byCategory: { code: string; label: string; defects: DefectView[] }[] = [];
  for (const d of list) {
    let c = byCategory.find((x) => x.code === d.categoryCode);
    if (!c) { c = { code: d.categoryCode, label: d.categoryLabel, defects: [] }; byCategory.push(c); }
    c.defects.push(d);
  }
  return { counts: counts(list), byCategory };
}
