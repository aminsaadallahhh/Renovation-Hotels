import 'server-only';
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm';
import { floorName, parseLevel, plain } from '@/domain/labels';
import { cleanSurvey, FIELDS, floorLabel, freeObservations, observationsText, type SurveyValues } from '@/domain/survey';
import { log } from '@/server/audit';
import type { DB, Q } from '@/server/db';
import { activityLogs, blocks, buildings, defectCategories, defectPhotos, defects, floors, projects, roomTypes, rooms, type Project, type Room } from '@/server/db/schema';
import { uniqueBlockCode } from '@/server/db/seed';
import { getSetting, setSetting } from '@/server/settings';

// Two-way sync with the « Audit chambres » Google Sheet, through the Apps Script (google-sheet/Code.gs).
// Each room is one row of 41 columns (A → AO). AN = « Modifié le », AO = « ID application ».
const NCOL = 41;
const COL = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const C_MODIFIED = 39, C_APPID = 40, C_PHOTOS = COL('AL');

export type SheetConfig = { url: string | null; token: string | null; sheetId: string | null; enabled: boolean; link: string | null; appUrl: string };
export type SyncStatus = { at: string; ok: boolean; error?: string; pushed?: number; removed?: number; created?: number; updated?: number; warnings?: string[]; pending?: number; lastOk?: string };

/** The Google account (Code.gs deployed on the manager's Gmail): one for the whole application. */
export async function account(q: Q) {
  return { url: await getSetting(q, null, 'google_url'), token: await getSetting(q, null, 'google_token'), gmail: (await getSetting(q, null, 'google_account')) || '' };
}

export async function config(q: Q, projectId: string): Promise<SheetConfig> {
  let url = await getSetting(q, projectId, 'sheet_url'), token = await getSetting(q, projectId, 'sheet_token');
  const sheetId = await getSetting(q, projectId, 'sheet_id');
  // Sheet created by the button: the account's script, with this hotel's Sheet id. Never another hotel's Sheet.
  if ((!url || !token) && sheetId) { const a = await account(q); url = a.url; token = a.token; }
  return { url, token, sheetId: sheetId || null, enabled: (await getSetting(q, projectId, 'sheet_enabled')) === '1', link: await getSetting(q, projectId, 'sheet_link'),
    appUrl: (await getSetting(q, projectId, 'app_url')) || process.env.APP_URL || 'http://localhost:3000' };
}

export async function status(q: Q, projectId: string): Promise<SyncStatus | null> {
  const v = await getSetting(q, projectId, 'sheet_status');
  try { return v ? JSON.parse(v) : null; } catch { return null; }
}

/** Headers of a Sheet created from scratch (when no template Sheet is reachable by the script). */
export function headers(hotel: string) {
  const labels: string[] = new Array(NCOL).fill('');
  Object.assign(labels, { 0: 'N° chambre', 1: 'Bloc', 2: 'Étage', 3: 'Phase', 4: 'Type', 5: 'Superficie (m²)' });
  for (const f of FIELDS) labels[COL(f.col)] = f.key === 'observations' ? 'Observations' : f.label;
  labels[C_PHOTOS] = 'Photos'; labels[C_MODIFIED] = 'Modifié le (auto)'; labels[C_APPID] = 'ID application (auto)';
  return { title: `AUDIT CHAMBRES — ${hotel}`, labels };
}

export async function callScript(cfg: { url: string | null; token: string | null; sheetId?: string | null }, payload: Record<string, unknown>) {
  if (!cfg.url || !cfg.token) throw new Error('Renseignez d’abord l’adresse du script et le code secret');
  const res = await fetch(cfg.url, {
    method: 'POST', redirect: 'follow', headers: { 'content-type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: cfg.token, ...(cfg.sheetId ? { sheetId: cfg.sheetId } : {}), ...payload }),
    signal: AbortSignal.timeout(280_000), // Google may take minutes (Google limit: 6 min)
  });
  const text = await res.text();
  let data: { error?: string; [k: string]: unknown };
  try { data = JSON.parse(text); } catch { throw new Error(res.ok ? 'Réponse inattendue de la Google Sheet (le script est-il déployé ?)' : `Google a répondu ${res.status}`); }
  if (data.error) throw new Error(data.error);
  return data;
}

async function toRow(q: Q, room: Room, cfg: SheetConfig) {
  const [floor] = await q.select({ level: floors.level }).from(floors).where(eq(floors.id, room.floorId));
  const [block] = room.blockCode ? await q.select({ label: blocks.label, phase: blocks.phase }).from(blocks).where(eq(blocks.code, room.blockCode)) : [];
  const [type] = await q.select({ label: roomTypes.label, surface: roomTypes.surface }).from(roomTypes).where(and(eq(roomTypes.code, room.type), eq(roomTypes.projectId, room.projectId)));
  const s = (room.survey || {}) as SurveyValues;
  const v: (string | number)[] = new Array(NCOL).fill('');
  v[0] = room.number; v[1] = block?.label ?? ''; v[2] = floor ? floorLabel(floor.level) : '';
  v[3] = block?.phase ?? ''; v[4] = type?.label ?? room.type; v[5] = type?.surface ?? '';
  for (const f of FIELDS) v[COL(f.col)] = s[f.key] ?? '';
  // Observations = free note + open defects of the room (entered once).
  const open = await q.select({ title: defects.title, description: defects.description, category_label: defectCategories.labelFr }).from(defects)
    .innerJoin(defectCategories, eq(defectCategories.code, defects.categoryCode)).where(and(eq(defects.roomId, room.id), eq(defects.status, 'ouvert'))).orderBy(asc(defects.identifiedAt));
  v[COL('AM')] = observationsText(s.observations, open);
  const [{ n: photos }] = await q.select({ n: count() }).from(defectPhotos).innerJoin(defects, eq(defects.id, defectPhotos.defectId))
    .where(and(eq(defects.roomId, room.id), isNull(defectPhotos.removedAt)));
  v[C_PHOTOS] = photos ? `${photos} photo(s) : ${cfg.appUrl}/chambres/${room.id}` : '';
  v[C_MODIFIED] = room.updatedAt.toISOString(); v[C_APPID] = room.id;
  return { appId: room.id, number: room.number, values: v, closed: room.pasOuverte };
}

async function push(db: DB, projectId: string, cfg: SheetConfig) {
  // Small batches: each send stays short.
  const dirty = await db.select().from(rooms).where(and(eq(rooms.sheetDirty, true), eq(rooms.projectId, projectId))).orderBy(asc(rooms.updatedAt)).limit(50);
  if (!dirty.length) return { written: 0, removed: 0 };
  const live = dirty.filter((r) => !r.archivedAt), gone = dirty.filter((r) => r.archivedAt);
  const out = await callScript(cfg, { action: 'push', rows: await Promise.all(live.map((r) => toRow(db, r, cfg))), remove: gone.map((r) => ({ appId: r.id })) });
  const t = new Date();
  // Only rooms not changed during the send are marked "up to date".
  for (const r of dirty) {
    await db.update(rooms).set({ sheetDirty: false, sheetSyncedAt: t })
      .where(and(eq(rooms.id, r.id), eq(rooms.updatedAt, r.updatedAt), r.surveyUpdatedAt ? eq(rooms.surveyUpdatedAt, r.surveyUpdatedAt) : isNull(rooms.surveyUpdatedAt)));
  }
  return { written: Number(out.written) || 0, removed: Number(out.removed) || 0 };
}

async function findOrCreate(q: Q, projectId: string, table: 'blocks' | 'room_types', label: string, surface: number | null) {
  if (!label) return null;
  const k = plain(label);
  if (table === 'blocks') {
    const hit = (await q.select({ code: blocks.code, label: blocks.label }).from(blocks).where(eq(blocks.projectId, projectId))).find((x) => plain(x.label) === k || plain(x.code) === k);
    if (hit) return hit.code;
    const base = k.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'x';
    const code = await uniqueBlockCode(q, base);
    await q.insert(blocks).values({ code, label, phase: 'À confirmer', sort: 999, projectId, baseCode: base });
    return code;
  }
  const list = await q.select({ code: roomTypes.code, label: roomTypes.label }).from(roomTypes).where(eq(roomTypes.projectId, projectId));
  const hit = list.find((x) => plain(x.label) === k || plain(x.code) === k);
  if (hit) return hit.code;
  const base = k.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'x';
  let code = base, n = 2;
  while (list.some((x) => x.code === code)) code = `${base}_${n++}`;
  await q.insert(roomTypes).values({ projectId, code, label, surface, sort: 999 });
  return code;
}

async function findOrCreateFloor(q: Q, projectId: string, level: number) {
  const [f] = await q.select({ id: floors.id }).from(floors).where(and(eq(floors.projectId, projectId), eq(floors.level, level), isNull(floors.archivedAt)));
  if (f) return f.id;
  const [b] = await q.select({ id: buildings.id }).from(buildings).where(eq(buildings.projectId, projectId)).limit(1);
  const id = crypto.randomUUID();
  await q.insert(floors).values({ id, projectId, buildingId: b.id, name: floorName(level), level });
  return id;
}

const levelFromLabel = (v: unknown) => parseLevel(String(v || '').replace(/^ss\s*(\d+)$/i, 'sous-sol $1'));

async function pull(db: DB, project: Project, cfg: SheetConfig) {
  const data = await callScript(cfg, { action: 'pull' }) as { rows?: { values: unknown[] }[]; now?: string };
  const warnings: string[] = [];
  let created = 0, updated = 0;
  const who = { user: null, project, ip: null };
  await db.transaction(async (tx) => {
    for (const r of data.rows || []) {
      const values = r.values;
      const number = String(values[0] ?? '').trim();
      if (!number) continue;
      const survey: SurveyValues = {};
      for (const f of FIELDS) {
        let raw = values[COL(f.col)];
        if (f.key === 'observations') raw = freeObservations(raw); // the defects list is generated, not read back
        if (raw === '' || raw == null) continue;
        try { Object.assign(survey, cleanSurvey({ [f.key]: raw }, { fill: false })); } catch (e) { warnings.push(`Chambre ${number} : ${(e as Error).message}`); }
      }
      Object.assign(survey, cleanSurvey(survey));
      const appId = String(values[C_APPID] || '');
      let [room] = appId ? await tx.select().from(rooms).where(eq(rooms.id, appId)) : [];
      if (!room) [room] = await tx.select().from(rooms).where(and(eq(rooms.projectId, project.id), eq(rooms.number, number), isNull(rooms.archivedAt)));
      if (room && (room.archivedAt || room.livreeAt || room.projectId !== project.id)) continue; // finished room: the Sheet no longer changes it
      // Conflict: a room changed in the app and not yet sent keeps its values (they leave on the next push).
      if (room && room.sheetDirty) continue;
      const floorRaw = String(values[2] || '').trim();
      const level = levelFromLabel(floorRaw);
      if (floorRaw && level === null) warnings.push(`Chambre ${number} : étage « ${floorRaw} » non compris`);
      const blockCode = await findOrCreate(tx, project.id, 'blocks', String(values[1] || '').trim(), null);
      const typeLabel = String(values[4] || '').trim();
      const typeCode = typeLabel ? await findOrCreate(tx, project.id, 'room_types', typeLabel, typeof values[5] === 'number' ? values[5] : null) : null;
      const t = new Date();
      const hasSurvey = Object.keys(survey).length > 0;
      if (!room) {
        if (level === null) { warnings.push(`Chambre ${number} : étage manquant, ligne ignorée`); continue; }
        const id = crypto.randomUUID();
        await tx.insert(rooms).values({ id, projectId: project.id, floorId: await findOrCreateFloor(tx, project.id, level), number, type: typeCode || 'standard', blockCode,
          survey: hasSurvey ? survey : null, surveyUpdatedAt: hasSurvey ? t : null, status: hasSurvey ? 'inspectee' : 'non_inspectee', sheetDirty: true, sheetSyncedAt: t });
        await tx.insert(activityLogs).values({ projectId: project.id, action: 'sheet_sync', objectType: 'room', objectId: id, after: { number, created: true, source: 'google_sheet' } });
        created++;
        continue;
      }
      const next = { number, floorId: level === null ? room.floorId : await findOrCreateFloor(tx, project.id, level), blockCode: String(values[1] || '').trim() ? blockCode : null,
        type: typeCode || room.type, survey: hasSurvey ? survey : null };
      const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => JSON.stringify(next[k] ?? null) !== JSON.stringify(room[k] ?? null));
      // A row typed in the Sheet before syncing: send it back its application ID.
      if (!appId || appId !== room.id) await tx.update(rooms).set({ sheetDirty: true }).where(eq(rooms.id, room.id));
      if (!changed.length) continue;
      if (changed.includes('number')) {
        const [dup] = await tx.select({ id: rooms.id }).from(rooms).where(and(eq(rooms.projectId, project.id), eq(rooms.number, next.number), isNull(rooms.archivedAt), sql`${rooms.id} <> ${room.id}`));
        if (dup) { warnings.push(`Chambre ${number} : ce numéro existe déjà dans l'application`); continue; }
      }
      await tx.update(rooms).set({ ...next, surveyUpdatedAt: changed.includes('survey') ? t : room.surveyUpdatedAt, updatedAt: t, sheetSyncedAt: t,
        status: room.status === 'non_inspectee' && next.survey ? 'inspectee' : room.status }).where(eq(rooms.id, room.id));
      await log(tx, who, 'sheet_sync', 'room', room.id, Object.fromEntries(changed.map((k) => [k, room[k]])), { ...Object.fromEntries(changed.map((k) => [k, next[k]])), source: 'google_sheet' });
      updated++;
    }
    await setSetting(tx, project.id, 'sheet_last_pull', String(data.now || new Date().toISOString()));
  });
  return { created, updated, warnings };
}

const pendingCount = async (db: DB, projectId: string) =>
  (await db.select({ n: count() }).from(rooms).where(and(eq(rooms.sheetDirty, true), eq(rooms.projectId, projectId))))[0].n;

/** One sync round for one hotel: push changed rooms, then read the Sheet back. */
export async function syncProject(db: DB, project: Project, { force = false, pullToo = true } = {}): Promise<SyncStatus | null> {
  const cfg = await config(db, project.id);
  if (!cfg.enabled || !cfg.url || !cfg.token) return null;
  const prev = (await status(db, project.id)) || ({} as SyncStatus);
  // After an error, give Google a minute before trying again (except a manual request).
  if (!force && !prev.ok && prev.at && Date.now() - Date.parse(prev.at) < 60_000) return null;
  const st: SyncStatus = { at: new Date().toISOString(), ok: true };
  try {
    const p = await push(db, project.id, cfg);
    st.pushed = p.written; st.removed = p.removed;
    if (pullToo) {
      const q = await pull(db, project, cfg);
      Object.assign(st, { created: q.created, updated: q.updated, warnings: q.warnings.slice(0, 20) });
      if (q.created || q.updated) await push(db, project.id, cfg); // sends back the app ID of new rows
    }
  } catch (e) {
    st.ok = false;
    st.error = /abort|timeout/i.test((e as Error).message) ? 'La Google Sheet met trop de temps à répondre — nouvel essai dans une minute' : (e as Error).message;
  }
  st.pending = await pendingCount(db, project.id);
  if (st.warnings === undefined && prev.warnings) st.warnings = prev.warnings;
  st.lastOk = st.ok ? st.at : prev.lastOk;
  await setSetting(db, project.id, 'sheet_status', JSON.stringify(st));
  return st;
}

/** Every active hotel linked to a Sheet (called by the cron route). */
export async function syncAll(db: DB) {
  const list = await db.select().from(projects).where(isNull(projects.archivedAt));
  const out: Record<string, SyncStatus | null> = {};
  for (const p of list) out[p.hotelName] = await syncProject(db, p).catch((e) => ({ at: new Date().toISOString(), ok: false, error: (e as Error).message }));
  return out;
}

export const SHEET_KEYS = ['sheet_url', 'sheet_token', 'sheet_id', 'sheet_link', 'sheet_status', 'sheet_enabled', 'sheet_last_pull'];
