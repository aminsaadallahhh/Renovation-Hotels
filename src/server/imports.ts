import 'server-only';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { floorName, parseLevel, parsePriority, plain, validRoomNumber } from '@/domain/labels';
import { log } from '@/server/audit';
import type { Ctx } from '@/server/context';
import type { Q } from '@/server/db';
import { buildings, floors, rooms, type Project } from '@/server/db/schema';
import { bad } from '@/server/errors';
import { blockCode, blocksOf, roomTypesOf, typeCode } from '@/server/rooms';

export type ImportRow = { line: number; number: unknown; floor: unknown; type?: unknown; block?: unknown; priority?: unknown; notes?: unknown };
export type AnalysedRow = {
  line: number; number: string; floor: string; type: string; block: string | null; priority: string; notes: string | null;
  floorId: string | null; floorName: string | null; level: number | null; createsFloor: boolean; errors: string[];
};

/** Checks every row (duplicate number, unknown floor/type/block…) before anything is saved. */
export async function analyseImport(q: Q, projectId: string, rows: ImportRow[]): Promise<AnalysedRow[]> {
  const floorList = await q.select({ id: floors.id, name: floors.name, level: floors.level }).from(floors).where(and(eq(floors.projectId, projectId), isNull(floors.archivedAt)));
  const existing = new Set((await q.select({ number: rooms.number }).from(rooms).where(and(eq(rooms.projectId, projectId), isNull(rooms.archivedAt)))).map((r) => r.number.toLowerCase()));
  const [types, blockList] = await Promise.all([roomTypesOf(q, projectId), blocksOf(q, projectId)]);
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const errors: string[] = [];
    const number = String(r.number ?? '').trim();
    if (!number) errors.push('Numéro manquant');
    else if (!validRoomNumber(number)) errors.push('Numéro invalide');
    else if (existing.has(number.toLowerCase())) errors.push('Chambre déjà enregistrée');
    else if (seen.has(number.toLowerCase())) errors.push(`En double avec la ligne ${seen.get(number.toLowerCase())}`);
    if (number) seen.set(number.toLowerCase(), r.line);

    let floor: (typeof floorList)[number] | undefined, level: number | null = null, createsFloor = false;
    const rawFloor = String(r.floor ?? '').trim();
    if (!rawFloor) errors.push('Étage manquant');
    else {
      floor = floorList.find((f) => plain(f.name) === plain(rawFloor));
      if (!floor) {
        level = parseLevel(rawFloor);
        if (level === null) errors.push(`Étage « ${rawFloor} » inconnu`);
        else if (level < -10 || level > 200) errors.push('Niveau hors limites');
        else { floor = floorList.find((f) => f.level === level); if (!floor) createsFloor = true; }
      }
    }
    const type = typeCode(types, r.type);
    const block = blockCode(blockList, r.block);
    if (block === undefined) errors.push(`Bloc « ${r.block} » inconnu`);
    if (!type) errors.push(`Type « ${r.type} » inconnu`);
    const priority = parsePriority(r.priority);
    if (!priority) errors.push(`Priorité « ${r.priority} » inconnue`);
    return {
      line: r.line, number, floor: rawFloor, type: type || String(r.type ?? ''), block: block || null, priority: priority || String(r.priority ?? ''),
      notes: String(r.notes ?? '').trim().slice(0, 2000) || null,
      floorId: floor ? floor.id : null, floorName: floor ? floor.name : createsFloor && level !== null ? floorName(level) : null,
      level: floor ? floor.level : level, createsFloor, errors,
    };
  });
}

export function summarize(rows: AnalysedRow[]) {
  const valid = rows.filter((r) => !r.errors.length);
  return { total: rows.length, valid: valid.length, errors: rows.length - valid.length, newFloors: [...new Set(valid.filter((r) => r.createsFloor).map((r) => r.floorName!))] };
}

/** Creates the rooms (and missing floors). Everything is checked again on the server: the preview is not trusted. */
export async function commitRooms(tx: Q, ctx: Ctx & { project: Project }, input: ImportRow[], lot: number | null) {
  const p = ctx.project;
  const analysed = await analyseImport(tx, p.id, input);
  const errors = analysed.filter((r) => r.errors.length);
  if (errors.length) throw bad(`${errors.length} ligne(s) contiennent des erreurs`, errors.map((r) => ({ line: r.line, errors: r.errors })));
  const [b] = await tx.select().from(buildings).where(eq(buildings.projectId, p.id)).orderBy(asc(buildings.sort), asc(buildings.createdAt)).limit(1);
  const createdFloors = new Map<number, string>();
  const ids: string[] = [];
  for (const r of analysed) {
    let floorId = r.floorId;
    if (!floorId) {
      floorId = createdFloors.get(r.level!) ?? null;
      if (!floorId) {
        floorId = crypto.randomUUID();
        await tx.insert(floors).values({ id: floorId, projectId: p.id, buildingId: b.id, name: r.floorName!, level: r.level!, createdBy: ctx.user.id });
        createdFloors.set(r.level!, floorId);
        await log(tx, ctx, 'create', 'floor', floorId, null, { name: r.floorName, level: r.level, source: 'import' });
      }
    }
    const id = crypto.randomUUID();
    await tx.insert(rooms).values({ id, projectId: p.id, floorId, number: r.number, type: r.type, blockCode: r.block, priority: r.priority, notes: r.notes, lot, createdBy: ctx.user.id });
    await log(tx, ctx, 'create', 'room', id, null, { number: r.number, type: r.type, priority: r.priority, lot, source: 'import' });
    ids.push(id);
  }
  return { created: ids.length, floorsCreated: createdFloors.size, ids };
}

/** « 213, 250-255 » → numbers to skip. */
function parseExclusions(text: unknown) {
  const out = new Set<number>();
  for (const part of String(text || '').split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) { for (let n = +m[1]; n <= +m[2] && n - +m[1] < 2000; n++) out.add(n); }
    else if (/^\d+$/.test(part)) out.add(+part);
    else throw bad(`Numéros à sauter : « ${part} » n'est pas compris (exemple : 213, 250-255)`);
  }
  return out;
}

export type GenerateInput = { from: string; to: string; exclude?: string; prefix?: string; floor_id?: string; floor?: string; type?: string; block_code?: string; priority?: string };

/** A series of rooms « from 201 to 300 » on one floor (the floor is always given, never guessed from the number). */
export async function generatedRows(q: Q, projectId: string, body: GenerateInput): Promise<ImportRow[]> {
  const fromS = String(body.from ?? '').trim(), toS = String(body.to ?? '').trim();
  if (!/^\d{1,6}$/.test(fromS) || !/^\d{1,6}$/.test(toS)) throw bad('Numéros de début et de fin : chiffres uniquement');
  const from = +fromS, to = +toS;
  if (to < from) throw bad('Le numéro de fin doit être plus grand que le numéro de début');
  if (to - from + 1 > 1000) throw bad('1000 chambres maximum par génération');
  const skip = parseExclusions(body.exclude);
  const width = fromS.length > 1 && fromS.startsWith('0') ? fromS.length : 0;
  const prefix = String(body.prefix ?? '').trim();
  if (prefix.length > 5) throw bad('Préfixe : 5 caractères maximum');
  if (prefix && !/^[A-Za-z0-9-]+$/.test(prefix)) throw bad('Préfixe : lettres, chiffres ou tiret');
  let floorLabel: string;
  if (body.floor_id) {
    const [f] = await q.select().from(floors).where(and(eq(floors.id, body.floor_id), eq(floors.projectId, projectId), isNull(floors.archivedAt)));
    if (!f) throw bad('Étage : choisissez un étage existant');
    floorLabel = f.name;
  } else {
    floorLabel = String(body.floor ?? '').trim();
    if (!floorLabel) throw bad('Étage : indiquez l’étage de ces chambres');
    if (floorLabel.length > 40) throw bad('Étage : 40 caractères maximum');
    if (parseLevel(floorLabel) === null) throw bad(`Étage « ${floorLabel} » non compris (exemples : RDC, 1, 2, 3e étage)`);
  }
  const rows: ImportRow[] = [];
  for (let n = from; n <= to; n++) {
    if (skip.has(n)) continue;
    rows.push({ line: rows.length + 1, number: prefix + (width ? String(n).padStart(width, '0') : String(n)), floor: floorLabel,
      type: body.type || 'standard', block: body.block_code || '', priority: body.priority || 'moyenne', notes: '' });
  }
  if (!rows.length) throw bad('Aucun numéro à créer');
  return rows;
}
