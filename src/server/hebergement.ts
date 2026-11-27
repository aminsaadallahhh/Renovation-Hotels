import 'server-only';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { characteristics, normNumber, parseRooms, type Rule } from '@/domain/hebergement';
import { floorName } from '@/domain/labels';
import { cleanSurvey, describeRoom, type SurveyValues } from '@/domain/survey';
import { log } from '@/server/audit';
import type { Ctx } from '@/server/context';
import type { Q } from '@/server/db';
import { buildings, defects, floorPlans, floors, roomTypes, rooms, type Project } from '@/server/db/schema';
import { bad } from '@/server/errors';
import { getJson, setSetting } from '@/server/settings';
import { blockCode, blocksOf, roomTypesOf } from '@/server/rooms';
import { readSheet } from '@/server/xlsx';

type PCtx = Pick<Ctx, 'user' | 'ip'> & { project: Project };

export const getRules = (q: Q, projectId: string) => getJson<Rule[]>(q, projectId, 'referentiel');

/** The hotel's last housekeeping file is kept: rooms added later are filled with it. */
export async function storedHebergement(q: Q, projectId: string) {
  const v = await getJson<{ name: string; at: string; b64: string }>(q, projectId, 'hebergement_file');
  return v?.b64 ? { name: v.name, at: v.at, buf: Buffer.from(v.b64, 'base64') } : null;
}
export async function keepHebergementFile(q: Q, projectId: string, name: string, buf: Buffer) {
  await setSetting(q, projectId, 'hebergement_file', JSON.stringify({ name: name.slice(0, 200), at: new Date().toISOString(), b64: buf.toString('base64') }));
}

/** lot: '' = all, a number, 'none'; ids: only these rooms. */
export async function hebergementPlan(q: Q, project: Project, buf: Buffer, filename: string, opts: { lot?: string; ids?: Set<string> } = {}) {
  let rows: string[][];
  try { rows = readSheet(buf, filename); } catch (e) { throw bad((e as Error).message); }
  const { rooms: fileRooms, warnings } = parseRooms(rows);
  if (!fileRooms.length) throw bad('Aucune chambre trouvée : le fichier doit avoir des lignes « chambres | ETAGE | DOUBLES | TRIPLES | FAMILIALE | SUITES | OBSERVATIONS »');
  const [typeList, blockList, rules] = await Promise.all([roomTypesOf(q, project.id), blocksOf(q, project.id), getRules(q, project.id)]);
  const types = Object.fromEntries(typeList.map((x) => [x.code, x.label]));
  const appRooms = await q.select({ room: rooms, level: floors.level }).from(rooms).innerJoin(floors, eq(floors.id, rooms.floorId))
    .where(and(eq(rooms.projectId, project.id), isNull(rooms.archivedAt)));
  const byNumber = new Map(appRooms.map((r) => [normNumber(r.room.number), r]));
  const lotQ = String(opts.lot ?? '');
  const inScope = (r: { id: string; lot: number | null }) => (!opts.ids || opts.ids.has(r.id)) && (!lotQ || (lotQ === 'none' ? r.lot == null : r.lot === Number(lotQ)));
  const seen = new Set<string>();
  const items: { id: string; number: string; floorMismatch: string | null; typeFrom: string; typeTo: string; vue: string | null; pmr: boolean; block: string | null;
    filled: SurveyValues; kept: string[]; note: string | null; description: string; changes: number;
    next: { type: string; vue: string | null; pmr: boolean; blockCode: string | null } }[] = [];
  const missing: { number: string; level: number | null; etage: string; type: string | null; block: string | null; vue: string | null; pmr: boolean; survey: SurveyValues; note: string | null }[] = [];
  let finished = 0, outOfScope = 0;
  for (const fr of fileRooms) {
    const bcode = (fr.block && blockCode(blockList, fr.block)) || null;
    const c = characteristics(fr, rules, bcode);
    const hit = byNumber.get(fr.number);
    if (hit) seen.add(hit.room.id);
    if (hit && hit.room.livreeAt) { finished++; continue; }
    if (hit && !inScope(hit.room)) { outOfScope++; continue; }
    if (!hit) { missing.push({ number: fr.number, level: fr.level, etage: fr.etage, type: fr.type, block: bcode, vue: fr.vue, pmr: c.pmr, survey: c.survey, note: c.note }); continue; }
    const room = hit.room;
    const cur = (room.survey || {}) as SurveyValues;
    const filled: SurveyValues = {}, kept: string[] = [];
    for (const [k, v] of Object.entries(c.survey)) {
      if (cur[k] === undefined || cur[k] === null || cur[k] === '') filled[k] = v;
      else if (String(cur[k]) !== String(v)) kept.push(k);
    }
    const note = c.note && !String(cur.observations || '').includes(c.note) ? c.note : null;
    const next = { type: fr.type || room.type, vue: fr.vue || room.vue || null, pmr: c.pmr, blockCode: bcode || room.blockCode };
    const changed = (['type', 'vue', 'pmr', 'blockCode'] as const).filter((k) => String(next[k] ?? '') !== String(room[k] ?? '')).length;
    items.push({
      id: room.id, number: room.number, floorMismatch: fr.level !== null && fr.level !== hit.level ? fr.etage : null,
      typeFrom: room.type, typeTo: next.type, vue: next.vue, pmr: next.pmr, block: next.blockCode, filled, kept, note,
      description: describeRoom(types[next.type] || next.type, next.vue, next.pmr, { ...c.survey, ...cur, ...filled }),
      changes: Object.keys(filled).length + (note ? 1 : 0) + changed, next,
    });
  }
  const notInFile = appRooms.filter((r) => !seen.has(r.room.id)).map((r) => r.room.number).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  return { items, missing, notInFile, warnings, finished, outOfScope };
}

/** Applies the file: fills only empty boxes; type, view, PMR and block come from the file. */
export async function applyHebergement(tx: Q, ctx: PCtx, buf: Buffer, filename: string, opts: { lot?: string; ids?: Set<string>; create?: boolean } = {}) {
  const p = ctx.project;
  const { items, missing } = await hebergementPlan(tx, p, buf, filename, opts);
  const t = new Date();
  let updated = 0, created = 0;
  for (const it of items) {
    if (!it.changes) continue;
    const [room] = await tx.select().from(rooms).where(eq(rooms.id, it.id));
    if (room.livreeAt) continue;
    const cur = (room.survey || {}) as SurveyValues;
    const survey: SurveyValues = { ...cur, ...it.filled };
    if (it.note) survey.observations = [cur.observations, it.note].filter(Boolean).join('\n');
    await tx.update(rooms).set({ type: it.next.type, vue: it.next.vue, pmr: it.next.pmr, blockCode: it.next.blockCode, survey: cleanSurvey(survey), surveyUpdatedAt: t, updatedAt: t })
      .where(eq(rooms.id, room.id));
    await log(tx, ctx, 'update', 'room', room.id, { type: room.type, vue: room.vue, pmr: room.pmr, block: room.blockCode },
      { type: it.next.type, vue: it.next.vue, pmr: it.next.pmr, block: it.next.blockCode, filled: Object.keys(it.filled), source: 'fichier hébergement' });
    updated++;
  }
  if (opts.create) {
    const [b] = await tx.select({ id: buildings.id }).from(buildings).where(eq(buildings.projectId, p.id)).limit(1);
    for (const m of missing) {
      if (m.level === null) continue;
      let [f] = await tx.select({ id: floors.id }).from(floors).where(and(eq(floors.projectId, p.id), eq(floors.level, m.level), isNull(floors.archivedAt)));
      if (!f) {
        f = { id: crypto.randomUUID() };
        await tx.insert(floors).values({ id: f.id, projectId: p.id, buildingId: b.id, name: floorName(m.level), level: m.level });
        await log(tx, ctx, 'create', 'floor', f.id, null, { name: floorName(m.level), source: 'fichier hébergement' });
      }
      const id = crypto.randomUUID();
      await tx.insert(rooms).values({ id, projectId: p.id, floorId: f.id, number: m.number, type: m.type || 'autre', blockCode: m.block, vue: m.vue, pmr: m.pmr,
        survey: cleanSurvey({ ...m.survey, ...(m.note ? { observations: m.note } : {}) }), surveyUpdatedAt: t, createdBy: ctx.user?.id ?? null });
      await log(tx, ctx, 'create', 'room', id, null, { number: m.number, source: 'fichier hébergement' });
      created++;
    }
  }
  if (!opts.ids) {
    // The hotel's types become: double, triple, quintuple, familiale, suite, duplex (old ones stay readable on rooms).
    const NEW_TYPES = ['double', 'triple', 'quintuple', 'familiale', 'suite', 'duplex'];
    await tx.update(roomTypes).set({ active: sql`${roomTypes.code} IN (${sql.join(NEW_TYPES.map((c) => sql`${c}`), sql`, `)})` }).where(eq(roomTypes.projectId, p.id));
    for (const [i, c] of NEW_TYPES.entries()) await tx.update(roomTypes).set({ sort: i }).where(and(eq(roomTypes.code, c), eq(roomTypes.projectId, p.id)));
  }
  return { updated, created };
}

/** Rooms absent from the file are archived — except those already surveyed, with an open defect, or placed on a plan. */
export async function archiveAbsent(tx: Q, ctx: PCtx, buf: Buffer, filename: string) {
  const { notInFile } = await hebergementPlan(tx, ctx.project, buf, filename);
  const archived: string[] = [], kept: string[] = [];
  if (!notInFile.length) return { archived, kept };
  const list = await tx.select().from(rooms).where(and(eq(rooms.projectId, ctx.project.id), isNull(rooms.archivedAt), inArray(rooms.number, notInFile)));
  for (const room of list) {
    const hasSurvey = room.survey && Object.keys(room.survey).length;
    const [hasDefects] = await tx.select({ id: defects.id }).from(defects).where(and(eq(defects.roomId, room.id), eq(defects.status, 'ouvert'))).limit(1);
    const [onPlan] = await tx.select({ id: floorPlans.id }).from(floorPlans).where(sql`${floorPlans.zones}::text LIKE ${`%${room.id}%`}`).limit(1);
    if (hasSurvey || hasDefects || onPlan) { kept.push(room.number); continue; }
    await tx.update(rooms).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(rooms.id, room.id));
    await log(tx, ctx, 'archive', 'room', room.id, { number: room.number }, { source: 'absente du fichier hébergement' });
    archived.push(room.number);
  }
  return { archived, kept };
}
