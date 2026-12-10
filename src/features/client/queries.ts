import 'server-only';
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import { PHASE2_PLAN, plannedTotal, type PlannedArea } from '@/domain/phase2-plan';
import type { Ctx } from '@/server/context';
import type { ViewPlan } from '@/features/plans/plan-svg';
import { blocks, defectCategories, defects, floorPlans, floors, roomTypes, rooms, type Project } from '@/server/db/schema';

// Client portal data. PRIVACY: this module is the only door between the internal data and the client.
// It reads counts only (how many work items of each lot are done / in progress / to do), never a title,
// description, note, photo, person or defect reference. Everything it returns is safe to show to the hotel owner.

export type Status = 'termine' | 'en_cours' | 'pas_commence';

/**
 * Work lots as the client sees them, in site order: the first trade in comes first, the last one out comes last
 * (rough work → networks in the walls → waterproofing → ceilings and coverings → joinery and paint → equipment → finishing).
 */
export const LOTS: [string, string][] = [
  ['maconnerie', 'Démolition et maçonnerie'], ['plomberie', 'Plomberie'], ['electricite', 'Électricité'], ['climatisation', 'Climatisation'],
  ['etancheite', 'Étanchéité'], ['faux_plafond', 'Faux plafond'], ['sol', 'Revêtement de sol'], ['mural', 'Revêtement mural'],
  ['menuiserie_alu', 'Menuiserie aluminium'], ['peinture', 'Peinture'], ['menuiserie_bois', 'Menuiserie bois'], ['sanitaires', 'Sanitaires'],
  ['eclairage', 'Éclairage'], ['serrurerie', 'Serrurerie'], ['mobilier', 'Mobilier et agencement'], ['autres', 'Finitions'],
];
const LOT_ORDER = new Map(LOTS.map(([c], i) => [c, i]));

export type Lot = { code: string; label: string; pct: number; status: Status };
export type ClientRoom = {
  id: string; number: string; type: string; floor: string; level: number;
  area: string; phase: number; pct: number; status: Status; lots: Lot[];
};
/** planned: rooms announced for a zone that has no room in the database yet (phase 02 counts, see phase2-plan). */
export type Area = { code: string; label: string; phase: number; rooms: ClientRoom[]; pct: number; status: Status; counts: Record<Status, number>; planned: PlannedArea | null; size: number };
export type Phase = { n: number; pct: number; status: Status; areas: Area[]; rooms: number; planned: number; counts: Record<Status, number> };
export type LotSummary = { code: string; label: string; pct: number; status: Status; rooms: number; done: number };
export type Portal = {
  project: { name: string; hotel: string; address: string | null; start: string | null; end: string | null };
  pct: number; status: Status; counts: Record<Status, number>; total: number;
  phases: Phase[]; unplanned: Area[]; rooms: ClientRoom[];
};

export const statusOf = (pct: number): Status => (pct >= 100 ? 'termine' : pct > 0 ? 'en_cours' : 'pas_commence');
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
const countBy = (rs: { status: Status }[]) => {
  const c: Record<Status, number> = { termine: 0, en_cours: 0, pas_commence: 0 };
  for (const r of rs) c[r.status]++;
  return c;
};
/** 'Phase 1' → 1, 'Phase 2' → 2; anything else (« À confirmer ») → 0. */
const phaseNo = (s: string | null | undefined) => Number(/(\d+)/.exec(s || '')?.[1] || 0);

export async function clientPortal(ctx: Ctx & { project: Project }): Promise<Portal> {
  const { db, project } = ctx;
  const [roomRows, work, blockRows, typeRows, catRows] = await Promise.all([
    db.select({ id: rooms.id, number: rooms.number, type: rooms.type, blockCode: rooms.blockCode, livree: sql<boolean>`${rooms.livreeAt} IS NOT NULL`,
      floor: floors.name, level: floors.level })
      .from(rooms).innerJoin(floors, eq(floors.id, rooms.floorId))
      .where(and(eq(rooms.projectId, project.id), isNull(rooms.archivedAt))),
    // Weighted progress of each lot in each room: verified = 1, finished (awaiting check) = 0.75, started = 0.5, to do = 0.
    db.select({
      roomId: defects.roomId, cat: defects.categoryCode,
      total: sql<number>`count(*)::int`,
      score: sql<number>`sum(CASE WHEN ${defects.status} = 'resolu' OR ${defects.workStatus} = 'verifie' THEN 1
        WHEN ${defects.workStatus} = 'termine' THEN 0.75 WHEN ${defects.workStatus} IN ('en_cours', 'a_refaire') THEN 0.5 ELSE 0 END)::float`,
    }).from(defects).innerJoin(rooms, eq(rooms.id, defects.roomId))
      .where(and(eq(defects.projectId, project.id), isNull(rooms.archivedAt), ne(defects.status, 'annule')))
      .groupBy(defects.roomId, defects.categoryCode),
    db.select({ code: blocks.code, label: blocks.label, phase: blocks.phase }).from(blocks)
      .where(eq(blocks.projectId, project.id)).orderBy(asc(blocks.sort)),
    db.select({ code: roomTypes.code, label: roomTypes.label }).from(roomTypes).where(eq(roomTypes.projectId, project.id)),
    db.select({ code: defectCategories.code, label: defectCategories.labelFr }).from(defectCategories),
  ]);

  const typeLabel = new Map(typeRows.map((r) => [r.code, r.label]));
  const lotLabel = new Map([...catRows.map((c) => [c.code, c.label] as const), ...LOTS]);
  const byRoom = new Map<string, { cat: string; total: number; score: number }[]>();
  for (const w of work) (byRoom.get(w.roomId) ?? byRoom.set(w.roomId, []).get(w.roomId)!).push({ cat: w.cat, total: Number(w.total), score: Number(w.score) });
  const blockOf = new Map(blockRows.map((b) => [b.code, b]));

  // Every lot worked on somewhere in the hotel, in site order.
  const hotelLots = [...new Set(work.map((w) => w.cat))].sort((a, b) => (LOT_ORDER.get(a) ?? 99) - (LOT_ORDER.get(b) ?? 99));

  const all: ClientRoom[] = roomRows.map((r) => {
    const b = r.blockCode ? blockOf.get(r.blockCode) : undefined;
    const phase = phaseNo(b?.phase);
    const items = new Map((byRoom.get(r.id) || []).map((i) => [i.cat, i]));
    // Phase 01: every room goes through every lot. A lot with no work entered yet in a room counts as not started (0 %).
    // Other rooms: only the lots entered for them.
    const codes = phase === 1 ? hotelLots : hotelLots.filter((c) => items.has(c));
    // A room handed over (« livrée ») is complete, whatever its items say.
    const lots: Lot[] = codes.map((c) => {
      const i = items.get(c);
      const pct = r.livree ? 100 : i ? Math.round((i.score / i.total) * 100) : 0;
      return { code: c, label: lotLabel.get(c) || c, pct, status: statusOf(pct) };
    });
    // Room progress = average of its lots, each lot weighing the same.
    const pct = r.livree ? 100 : avg(lots.map((l) => l.pct));
    return { id: r.id, number: r.number, type: typeLabel.get(r.type) || r.type, floor: r.floor, level: r.level,
      area: b?.code || 'sans_zone', phase, pct, status: statusOf(pct), lots };
  }).sort((a, b) => a.level - b.level || a.number.localeCompare(b.number, 'fr', { numeric: true }));

  const area = (code: string, label: string, phase: number): Area => {
    const rs = all.filter((r) => r.area === code);
    const pct = avg(rs.map((r) => r.pct));
    const planned = rs.length ? null : PHASE2_PLAN.find((p) => p.block === code) || null;
    const counts = countBy(rs);
    if (planned) counts.pas_commence = plannedTotal(planned);
    return { code, label, phase, rooms: rs, pct, status: statusOf(pct), counts, planned, size: rs.length || (planned ? plannedTotal(planned) : 0) };
  };
  const areas = blockRows.map((b) => area(b.code, b.label, phaseNo(b.phase)));
  if (all.some((r) => r.area === 'sans_zone')) areas.push(area('sans_zone', 'Autres chambres', 0));

  const phases: Phase[] = [1, 2].map((n) => {
    const as = areas.filter((a) => a.phase === n);
    const rs = as.flatMap((a) => a.rooms);
    const pct = avg(rs.map((r) => r.pct));
    const counts = countBy(rs);
    const planned = as.reduce((s, a) => s + (a.planned ? plannedTotal(a.planned) : 0), 0);
    counts.pas_commence += planned;
    return { n, pct, status: statusOf(pct), areas: as, rooms: rs.length, planned, counts };
  });
  const pct = avg(all.map((r) => r.pct));
  return {
    project: { name: project.name, hotel: project.hotelName, address: project.address, start: project.startDate, end: project.endDate },
    pct, status: statusOf(pct), counts: countBy(all), total: all.length,
    phases, unplanned: areas.filter((a) => a.phase !== 1 && a.phase !== 2 && a.rooms.length), rooms: all,
  };
}

/** Progress of each lot over a set of rooms: average of the rooms where that lot has work. */
export function lotSummary(rs: ClientRoom[]): LotSummary[] {
  const m = new Map<string, { label: string; pcts: number[]; done: number }>();
  for (const r of rs) for (const l of r.lots) {
    const e = m.get(l.code) ?? m.set(l.code, { label: l.label, pcts: [], done: 0 }).get(l.code)!;
    e.pcts.push(l.pct); if (l.status === 'termine') e.done++;
  }
  return [...m.entries()].sort((a, b) => (LOT_ORDER.get(a[0]) ?? 99) - (LOT_ORDER.get(b[0]) ?? 99))
    .map(([code, e]) => { const pct = avg(e.pcts); return { code, label: e.label, pct, status: statusOf(pct), rooms: e.pcts.length, done: e.done }; });
}

/**
 * Floor plans for the client, drawn like on the Structure page. Only the number of rooms shown in the portal
 * (current hotel, not archived) is sent: no internal status, no « Pas pu ouvrir » flag, no zone without a room.
 */
export async function clientPlans(ctx: Ctx & { project: Project }, portalRooms: { id: string; number: string }[]): Promise<ViewPlan[]> {
  const byId = new Map(portalRooms.map((r) => [r.id, r.number]));
  const plans = await ctx.db.select({ plan: floorPlans, floorName: floors.name, floorArchived: floors.archivedAt }).from(floorPlans)
    .leftJoin(floors, eq(floors.id, floorPlans.floorId))
    .where(eq(floorPlans.projectId, ctx.project.id))
    .orderBy(sql`coalesce(${floors.level}, 999)`, asc(floorPlans.planKey));
  return plans.map(({ plan, floorName, floorArchived }) => ({
    id: plan.id, label: plan.label, floorId: null, floorName: floorArchived ? null : floorName,
    width: plan.width, height: plan.height, bgFileId: plan.bgFileId,
    zones: plan.zones.map((z) => {
      const number = z.room_id ? byId.get(z.room_id) ?? null : null;
      return { id: z.id, polys: z.polys, c: z.c, typo: null, number, room_id: number ? z.room_id : null, status: null, closed: false };
    }),
  }));
}
