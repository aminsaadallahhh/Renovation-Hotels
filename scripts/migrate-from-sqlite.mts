// Copies everything from the desktop app (SQLite base + photos) into the new database (Neon, or local PGlite).
// Hotels, rooms, surveys, defects, photos, plans, phases, accounts AND passwords (same hash format), audit log, settings.
//
// Usage:
//   npm run migrate:sqlite -- "..\renovation hotel\data\renovation.db"
// Photos are read from the « uploads » folder next to the .db file and sent to the configured photo storage.
// Stop the desktop app first (so the .db file is complete). The target database must be empty (no accounts).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { count } from 'drizzle-orm';
import * as S from '../src/server/db/schema';
import { seedReferenceData } from '../src/server/db/seed';
import { openDb } from './db.mts';

const dbFile = path.resolve(process.argv[2] || '../renovation hotel/data/renovation.db');
if (!fs.existsSync(dbFile)) { console.error(`Base SQLite introuvable : ${dbFile}`); process.exit(1); }
const uploadsDir = path.join(path.dirname(dbFile), 'uploads');

const src = new DatabaseSync(dbFile, { readOnly: true });
const all = (sql: string) => src.prepare(sql).all() as Record<string, unknown>[];
const has = (table: string) => !!src.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
const d = (v: unknown) => (v == null || v === '' ? null : new Date(String(v)));
const dn = (v: unknown) => d(v) ?? new Date();
const b = (v: unknown) => !!Number(v);
const j = <T>(v: unknown, fallback: T): T => { if (v == null || v === '') return fallback; try { return JSON.parse(String(v)) as T; } catch { return fallback; } };
const s = (v: unknown) => (v == null ? null : String(v));

const { db, close, kind } = await openDb();
const [{ n: existing }] = await db.select({ n: count() }).from(S.users);
if (existing > 0) { console.error('La base de destination contient déjà des comptes : la reprise se fait sur une base vide.'); await close(); process.exit(1); }
await seedReferenceData(db);

async function insertAll<T extends Record<string, unknown>>(name: string, table: Parameters<typeof db.insert>[0], rows: T[]) {
  for (let i = 0; i < rows.length; i += 500) await db.insert(table).values(rows.slice(i, i + 500) as never);
  console.log(`  ${name} : ${rows.length}`);
}

console.log(`Reprise de ${dbFile} → ${kind === 'neon' ? 'Neon' : 'PGlite local'}`);
const projects = all('SELECT rowid AS _rowid, * FROM projects ORDER BY created_at, rowid');
const firstProject = projects[0]?.id as string | undefined;

// Extra trades / categories / roles that may exist only in the old base.
for (const r of all('SELECT * FROM roles')) await db.insert(S.roles).values({ code: String(r.code), label: String(r.label) }).onConflictDoNothing();
for (const r of all('SELECT * FROM trades')) await db.insert(S.trades).values({ code: String(r.code), labelFr: String(r.label_fr), labelAr: s(r.label_ar), labelEn: s(r.label_en), sort: Number(r.sort) }).onConflictDoNothing();
for (const r of all('SELECT * FROM defect_categories')) await db.insert(S.defectCategories).values({ code: String(r.code), labelFr: String(r.label_fr), defaultTrade: s(r.default_trade), sort: Number(r.sort) }).onConflictDoNothing();

await insertAll('comptes', S.users, all('SELECT * FROM users').map((u) => ({
  id: String(u.id), name: String(u.name), phone: String(u.phone), email: s(u.email), passwordHash: String(u.password_hash), role: String(u.role),
  language: String(u.language || 'fr'), active: b(u.active), mustChangePassword: b(u.must_change_password), currentProjectId: s(u.current_project_id),
  createdAt: dn(u.created_at), createdBy: s(u.created_by), updatedAt: dn(u.updated_at),
})));
await insertAll('hôtels', S.projects, projects.map((p) => ({
  id: String(p.id), name: String(p.name), hotelName: String(p.hotel_name), address: s(p.address), startDate: s(p.start_date), endDate: s(p.end_date),
  status: String(p.status || 'en_cours'), currentLot: Number(p.current_lot ?? 1), archivedAt: d(p.archived_at), createdAt: dn(p.created_at), createdBy: s(p.created_by), updatedAt: dn(p.updated_at),
})));
await insertAll('accès aux hôtels', S.projectMembers, all('SELECT * FROM project_members').map((m) => ({
  projectId: String(m.project_id), userId: String(m.user_id), zones: j<string[] | null>(m.zones, null), createdAt: dn(m.created_at), createdBy: s(m.created_by),
})));
await insertAll('bâtiments', S.buildings, all('SELECT * FROM buildings').map((x) => ({ id: String(x.id), projectId: String(x.project_id), name: String(x.name), sort: Number(x.sort || 0), createdAt: dn(x.created_at), createdBy: s(x.created_by), updatedAt: dn(x.updated_at) })));
await insertAll('étages', S.floors, all('SELECT * FROM floors').map((x) => ({ id: String(x.id), projectId: String(x.project_id), buildingId: String(x.building_id), name: String(x.name), level: Number(x.level), archivedAt: d(x.archived_at), createdAt: dn(x.created_at), createdBy: s(x.created_by), updatedAt: dn(x.updated_at) })));
await insertAll('types de chambre', S.roomTypes, all('SELECT * FROM room_types').map((x) => ({ projectId: String(x.project_id), code: String(x.code), label: String(x.label), surface: x.surface == null ? null : Number(x.surface), sort: Number(x.sort || 0), active: b(x.active) })));
await insertAll('blocs', S.blocks, all('SELECT * FROM blocks').map((x) => ({ code: String(x.code), projectId: String(x.project_id || firstProject), baseCode: s(x.base_code), label: String(x.label), phase: String(x.phase), sort: Number(x.sort || 0), active: b(x.active) })));
await insertAll('chambres', S.rooms, all('SELECT * FROM rooms').map((r) => ({
  id: String(r.id), projectId: String(r.project_id), floorId: String(r.floor_id), number: String(r.number), type: String(r.type), priority: String(r.priority), status: String(r.status),
  notes: s(r.notes), clientVisible: b(r.client_visible), blockCode: s(r.block_code), survey: j(r.survey_json, null), surveyUpdatedAt: d(r.survey_updated_at),
  sheetDirty: b(r.sheet_dirty), sheetSyncedAt: d(r.sheet_synced_at), pasOuverte: b(r.pas_ouverte), vue: s(r.vue), pmr: b(r.pmr), lot: r.lot == null ? null : Number(r.lot),
  livreeAt: d(r.livree_at), livreeBy: s(r.livree_by), archivedAt: d(r.archived_at), createdAt: dn(r.created_at), createdBy: s(r.created_by), updatedAt: dn(r.updated_at),
})));
await insertAll('inspections', S.roomInspections, all('SELECT * FROM room_inspections').map((x) => ({ id: String(x.id), roomId: String(x.room_id), kind: String(x.kind) as 'initiale', result: String(x.result) as 'conforme', notes: s(x.notes), inspectorId: String(x.inspector_id), createdAt: dn(x.created_at) })));
if (has('room_marks')) await insertAll('repères « à revisiter »', S.roomMarks, all('SELECT * FROM room_marks').map((x) => ({ userId: String(x.user_id), roomId: String(x.room_id), createdAt: dn(x.created_at) })));
await insertAll('ouvriers', S.workers, all('SELECT * FROM workers').map((x) => ({ userId: String(x.user_id), tradeCode: String(x.trade_code), company: s(x.company), status: String(x.status) as 'salarie', createdAt: dn(x.created_at), updatedAt: dn(x.updated_at) })));

// ---------- Photos: database rows + the files themselves ----------
const files = all('SELECT * FROM files');
await insertAll('fichiers', S.files, files.map((f) => ({ id: String(f.id), storageKey: String(f.storage_key), mime: String(f.mime), size: Number(f.size), sha256: String(f.sha256), originalFileId: s(f.original_file_id), takenAt: d(f.taken_at), createdBy: String(f.created_by), createdAt: dn(f.created_at) })));
let copied = 0, missing = 0;
// Same storage as the app: in the database (default) or a local folder (STORAGE_DRIVER=local).
for (const f of files) {
  const from = path.join(uploadsDir, String(f.storage_key));
  if (!fs.existsSync(from)) { missing++; continue; }
  const buf = fs.readFileSync(from);
  if (process.env.STORAGE_DRIVER !== 'local') {
    await db.insert(S.fileBlobs).values({ storageKey: String(f.storage_key), data: buf }).onConflictDoNothing();
  } else {
    const to = path.join(process.env.DATA_DIR || path.join(process.cwd(), '.data'), 'uploads', String(f.storage_key));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
  copied++;
}
console.log(`  photos copiées : ${copied}${missing ? ` (${missing} introuvable(s) dans ${uploadsDir})` : ''}`);

await insertAll('défauts', S.defects, all('SELECT * FROM defects').map((x) => ({
  id: String(x.id), ref: String(x.ref), projectId: String(x.project_id), roomId: String(x.room_id), categoryCode: String(x.category_code), tradeCode: String(x.trade_code),
  title: String(x.title), description: s(x.description), priority: String(x.priority), status: String(x.status) as 'ouvert', statusReason: s(x.status_reason), sourceKey: s(x.source_key),
  identifiedBy: String(x.identified_by), identifiedAt: dn(x.identified_at), workStatus: String(x.work_status || 'a_faire') as 'a_faire', workNote: s(x.work_note), workBy: s(x.work_by),
  workAt: d(x.work_at), verifiedBy: s(x.verified_by), verifiedAt: d(x.verified_at), verifyNote: s(x.verify_note), createdAt: dn(x.created_at), updatedAt: dn(x.updated_at),
})));
await insertAll('photos de défauts', S.defectPhotos, all('SELECT * FROM defect_photos').map((x) => ({ id: String(x.id), defectId: String(x.defect_id), fileId: String(x.file_id), kind: String(x.kind) as 'detail', removedAt: d(x.removed_at), removedBy: s(x.removed_by), createdBy: String(x.created_by), createdAt: dn(x.created_at) })));
if (has('defect_proofs')) await insertAll('preuves de travail', S.defectProofs, all('SELECT * FROM defect_proofs').map((x) => ({ id: String(x.id), defectId: String(x.defect_id), fileId: String(x.file_id), createdBy: String(x.created_by), createdAt: dn(x.created_at) })));
if (has('floor_plans')) await insertAll('plans d’étage', S.floorPlans, all('SELECT * FROM floor_plans').map((x) => ({ id: String(x.id), projectId: String(x.project_id), planKey: String(x.plan_key), label: String(x.label), floorId: s(x.floor_id), width: Number(x.width), height: Number(x.height), bgFileId: s(x.bg_file_id), zones: j(x.zones_json, []), sourceFile: s(x.source_file), createdAt: dn(x.created_at), updatedAt: dn(x.updated_at) })));
if (has('lot_closures')) await insertAll('clôtures de phase', S.lotClosures, all('SELECT * FROM lot_closures').map((x) => ({ id: String(x.id), projectId: String(x.project_id), lot: Number(x.lot), closedAt: dn(x.closed_at), closedBy: s(x.closed_by), delivered: Number(x.delivered), reserves: Number(x.reserves), moved: Number(x.moved) })));

// ---------- Audit log: each entry gets its hotel when it can be found ----------
const roomProject = new Map(all('SELECT id, project_id FROM rooms').map((r) => [String(r.id), String(r.project_id)]));
const defectProject = new Map(all('SELECT id, project_id FROM defects').map((r) => [String(r.id), String(r.project_id)]));
const floorProject = new Map(all('SELECT id, project_id FROM floors').map((r) => [String(r.id), String(r.project_id)]));
await insertAll('journal d’activité', S.activityLogs, all('SELECT * FROM activity_logs ORDER BY created_at').map((a) => {
  const oid = s(a.object_id);
  const pid = !oid ? null : a.object_type === 'room' ? roomProject.get(oid) : a.object_type === 'defect' ? defectProject.get(oid) : a.object_type === 'floor' ? floorProject.get(oid) : a.object_type === 'project' ? oid : null;
  return { id: String(a.id), projectId: pid ?? firstProject ?? null, actorId: s(a.actor_id), action: String(a.action), objectType: String(a.object_type), objectId: oid, before: j(a.before_json, null), after: j(a.after_json, null), ip: s(a.ip), createdAt: dn(a.created_at) };
}));

// ---------- Settings: « <hotel id>:key » → that hotel; hotel keys without prefix → first hotel; the rest → global ----------
const HOTEL_KEYS = new Set(['sheet_url', 'sheet_token', 'sheet_id', 'sheet_link', 'sheet_status', 'sheet_enabled', 'sheet_last_pull', 'app_url', 'referentiel', 'detection', 'hebergement_file']);
const projectIds = new Set(projects.map((p) => String(p.id)));
const settingsRows: { projectId: string | null; key: string; value: string | null; updatedAt: Date }[] = [];
for (const r of all('SELECT * FROM settings')) {
  const key = String(r.key);
  const i = key.indexOf(':');
  const prefix = i > 0 ? key.slice(0, i) : null;
  if (prefix && projectIds.has(prefix)) settingsRows.push({ projectId: prefix, key: key.slice(i + 1), value: s(r.value), updatedAt: dn(r.updated_at) });
  else if (HOTEL_KEYS.has(key)) settingsRows.push({ projectId: firstProject ?? null, key, value: s(r.value), updatedAt: dn(r.updated_at) });
  else settingsRows.push({ projectId: null, key, value: s(r.value), updatedAt: dn(r.updated_at) });
}
// Before any Google account change, the first hotel's script was the account's script.
if (!settingsRows.some((x) => x.projectId === null && x.key === 'google_url')) {
  const u = settingsRows.find((x) => x.projectId === firstProject && x.key === 'sheet_url'), t = settingsRows.find((x) => x.projectId === firstProject && x.key === 'sheet_token');
  if (u?.value && t?.value) settingsRows.push({ projectId: null, key: 'google_url', value: u.value, updatedAt: new Date() }, { projectId: null, key: 'google_token', value: t.value, updatedAt: new Date() });
}
await insertAll('réglages', S.settings, settingsRows);

src.close();
await close();
console.log('Reprise terminée. Connectez-vous avec vos numéros et mots de passe habituels.');
