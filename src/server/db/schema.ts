// Database schema (Postgres / Neon). Same model as the desktop app's SQLite migrations v1 → v11,
// rewritten in Drizzle. Append-only rules (audit log, inspections, photos, proofs, defects) and the
// "row must be re-sent to the Google Sheet" flags are enforced by triggers in drizzle/0001_triggers.sql.
import { sql } from 'drizzle-orm';
import {
  boolean, customType, date, index, integer, jsonb, pgTable, primaryKey, real, serial, text, timestamp, unique, uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { SurveyValues } from '@/domain/survey';

const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID());
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();

// ---------- Accounts ----------
export const roles = pgTable('roles', {
  code: text('code').primaryKey(),
  label: text('label').notNull(),
});

export const users = pgTable('users', {
  id: id(),
  name: text('name').notNull(),
  phone: text('phone').notNull().unique(),
  email: text('email'),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().references(() => roles.code),
  language: text('language').notNull().default('fr'),
  active: boolean('active').notNull().default(true),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  currentProjectId: text('current_project_id'),
  createdAt: createdAt(),
  createdBy: text('created_by'),
  updatedAt: updatedAt(),
});

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
  expiresAt: ts('expires_at').notNull(),
}, (t) => [index('sessions_user').on(t.userId)]);

// Brute-force protection shared by every server instance (8 failures in 15 minutes block the number).
export const loginAttempts = pgTable('login_attempts', {
  key: text('key').primaryKey(),
  firstAt: ts('first_at').notNull(),
  count: integer('count').notNull().default(0),
});

// ---------- Hotels (projects) ----------
export const projects = pgTable('projects', {
  id: id(),
  name: text('name').notNull(),
  hotelName: text('hotel_name').notNull(),
  address: text('address'),
  startDate: date('start_date', { mode: 'string' }),
  endDate: date('end_date', { mode: 'string' }),
  status: text('status').notNull().default('en_cours'),
  currentLot: integer('current_lot').notNull().default(1),
  archivedAt: ts('archived_at'),
  createdAt: createdAt(),
  createdBy: text('created_by'),
  updatedAt: updatedAt(),
});

// zones: allowed floor ids for a manager; null = the whole hotel.
export const projectMembers = pgTable('project_members', {
  projectId: text('project_id').notNull().references(() => projects.id),
  userId: text('user_id').notNull().references(() => users.id),
  zones: jsonb('zones').$type<string[] | null>(),
  createdAt: createdAt(),
  createdBy: text('created_by'),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] })]);

export const buildings = pgTable('buildings', {
  id: id(),
  projectId: text('project_id').notNull().references(() => projects.id),
  name: text('name').notNull(),
  sort: integer('sort').notNull().default(0),
  createdAt: createdAt(),
  createdBy: text('created_by'),
  updatedAt: updatedAt(),
});

export const floors = pgTable('floors', {
  id: id(),
  projectId: text('project_id').notNull().references(() => projects.id),
  buildingId: text('building_id').notNull().references(() => buildings.id),
  name: text('name').notNull(),
  level: integer('level').notNull(),
  archivedAt: ts('archived_at'),
  createdAt: createdAt(),
  createdBy: text('created_by'),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('floors_level').on(t.buildingId, t.level).where(sql`archived_at IS NULL`)]);

export const roomTypes = pgTable('room_types', {
  projectId: text('project_id').notNull().references(() => projects.id),
  code: text('code').notNull(),
  label: text('label').notNull(),
  surface: real('surface'),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
}, (t) => [primaryKey({ columns: [t.projectId, t.code] })]);

// Block codes stay globally unique (rooms point to them); base_code = original block ("bloc_central"…).
export const blocks = pgTable('blocks', {
  code: text('code').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id),
  baseCode: text('base_code'),
  label: text('label').notNull(),
  phase: text('phase').notNull(),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
});

export const rooms = pgTable('rooms', {
  id: id(),
  projectId: text('project_id').notNull().references(() => projects.id),
  floorId: text('floor_id').notNull().references(() => floors.id),
  number: text('number').notNull(),
  type: text('type').notNull().default('standard'),
  priority: text('priority').notNull().default('moyenne'),
  status: text('status').notNull().default('non_inspectee'),
  notes: text('notes'),
  clientVisible: boolean('client_visible').notNull().default(false),
  blockCode: text('block_code').references(() => blocks.code),
  survey: jsonb('survey').$type<SurveyValues | null>(),
  surveyUpdatedAt: ts('survey_updated_at'),
  sheetDirty: boolean('sheet_dirty').notNull().default(true),
  sheetSyncedAt: ts('sheet_synced_at'),
  pasOuverte: boolean('pas_ouverte').notNull().default(false),
  vue: text('vue'),
  pmr: boolean('pmr').notNull().default(false),
  lot: integer('lot'),
  livreeAt: ts('livree_at'),
  livreeBy: text('livree_by').references(() => users.id),
  archivedAt: ts('archived_at'),
  createdAt: createdAt(),
  createdBy: text('created_by'),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('rooms_number').on(t.projectId, t.number).where(sql`archived_at IS NULL`),
  index('rooms_floor').on(t.floorId),
  index('rooms_project').on(t.projectId),
]);

// Append-only.
export const roomInspections = pgTable('room_inspections', {
  id: id(),
  roomId: text('room_id').notNull().references(() => rooms.id),
  kind: text('kind', { enum: ['initiale', 'suivi', 'finale'] }).notNull(),
  result: text('result', { enum: ['a_renover', 'conforme', 'non_conforme', 'validee'] }).notNull(),
  notes: text('notes'),
  inspectorId: text('inspector_id').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index('room_inspections_room').on(t.roomId, t.createdAt)]);

// "À revisiter": personal mark of each user (long press on a room).
export const roomMarks = pgTable('room_marks', {
  userId: text('user_id').notNull().references(() => users.id),
  roomId: text('room_id').notNull().references(() => rooms.id),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.roomId] })]);

// ---------- Reference data ----------
export const trades = pgTable('trades', {
  code: text('code').primaryKey(),
  labelFr: text('label_fr').notNull(),
  labelAr: text('label_ar'),
  labelEn: text('label_en'),
  sort: integer('sort').notNull(),
});

export const defectCategories = pgTable('defect_categories', {
  code: text('code').primaryKey(),
  labelFr: text('label_fr').notNull(),
  defaultTrade: text('default_trade').references(() => trades.code),
  sort: integer('sort').notNull(),
});

export const workers = pgTable('workers', {
  userId: text('user_id').primaryKey().references(() => users.id),
  tradeCode: text('trade_code').notNull().references(() => trades.code),
  company: text('company'),
  status: text('status', { enum: ['salarie', 'sous_traitant'] }).notNull().default('salarie'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------- Files & defects ----------
// Never deleted. original_file_id links an annotated photo to its original.
export const files = pgTable('files', {
  id: id(),
  storageKey: text('storage_key').notNull(),
  mime: text('mime').notNull(),
  size: integer('size').notNull(),
  sha256: text('sha256').notNull(),
  originalFileId: text('original_file_id'),
  takenAt: ts('taken_at'),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: createdAt(),
});

// Photo bytes stored in Postgres (default storage). Keyed by files.storage_key; never deleted.
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (v) => Buffer.from(v),
});
export const fileBlobs = pgTable('file_blobs', {
  storageKey: text('storage_key').primaryKey(),
  data: bytea('data').notNull(),
  createdAt: createdAt(),
});

export const WORK_STATUSES = ['a_faire', 'en_cours', 'termine', 'verifie', 'a_refaire'] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

export const defects = pgTable('defects', {
  id: id(),
  ref: text('ref').notNull(),
  projectId: text('project_id').notNull().references(() => projects.id),
  roomId: text('room_id').notNull().references(() => rooms.id),
  categoryCode: text('category_code').notNull().references(() => defectCategories.code),
  tradeCode: text('trade_code').notNull().references(() => trades.code),
  title: text('title').notNull(),
  description: text('description'),
  priority: text('priority').notNull().default('moyenne'),
  status: text('status', { enum: ['ouvert', 'resolu', 'annule'] }).notNull().default('ouvert'),
  statusReason: text('status_reason'),
  sourceKey: text('source_key'),
  identifiedBy: text('identified_by').notNull().references(() => users.id),
  identifiedAt: ts('identified_at').notNull().defaultNow(),
  workStatus: text('work_status', { enum: WORK_STATUSES }).notNull().default('a_faire'),
  workNote: text('work_note'),
  workBy: text('work_by').references(() => users.id),
  workAt: ts('work_at'),
  verifiedBy: text('verified_by').references(() => users.id),
  verifiedAt: ts('verified_at'),
  verifyNote: text('verify_note'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  unique('defects_ref').on(t.projectId, t.ref),
  index('defects_room').on(t.roomId),
  index('defects_trade').on(t.tradeCode, t.status),
  index('defects_work').on(t.workStatus),
]);

export const defectPhotos = pgTable('defect_photos', {
  id: id(),
  defectId: text('defect_id').notNull().references(() => defects.id),
  fileId: text('file_id').notNull().references(() => files.id),
  kind: text('kind', { enum: ['general', 'detail', 'reference'] }).notNull().default('detail'),
  removedAt: ts('removed_at'),
  removedBy: text('removed_by'),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index('defect_photos_defect').on(t.defectId)]);

// "Proof of work" photos sent by the worker: never modified or deleted.
export const defectProofs = pgTable('defect_proofs', {
  id: id(),
  defectId: text('defect_id').notNull().references(() => defects.id),
  fileId: text('file_id').notNull().references(() => files.id),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index('defect_proofs_defect').on(t.defectId)]);

// ---------- Audit log (append-only) ----------
export const activityLogs = pgTable('activity_logs', {
  id: id(),
  projectId: text('project_id'),
  actorId: text('actor_id'),
  action: text('action').notNull(),
  objectType: text('object_type').notNull(),
  objectId: text('object_id'),
  before: jsonb('before_json'),
  after: jsonb('after_json'),
  ip: text('ip'),
  createdAt: createdAt(),
}, (t) => [
  index('activity_logs_object').on(t.objectType, t.objectId),
  index('activity_logs_created').on(t.createdAt),
]);

// ---------- Settings: global (project_id NULL) or per hotel ----------
export const settings = pgTable('settings', {
  id: serial('id').primaryKey(),
  projectId: text('project_id'),
  key: text('key').notNull(),
  value: text('value'),
  updatedAt: updatedAt(),
}, (t) => [unique('settings_key').on(t.projectId, t.key).nullsNotDistinct()]);

// ---------- Floor plans ----------
export type PlanZone = { id: string; number: string | null; room_id: string | null; polys: [number, number][][]; c: [number, number]; typo?: string; lp?: [number, number] };

export const floorPlans = pgTable('floor_plans', {
  id: id(),
  projectId: text('project_id').notNull().references(() => projects.id),
  planKey: text('plan_key').notNull(),
  label: text('label').notNull(),
  floorId: text('floor_id').references(() => floors.id),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  bgFileId: text('bg_file_id').references(() => files.id),
  zones: jsonb('zones').$type<PlanZone[]>().notNull(),
  sourceFile: text('source_file'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [unique('floor_plans_key').on(t.projectId, t.planKey)]);

// ---------- Work phases (lots) ----------
export const lotClosures = pgTable('lot_closures', {
  id: id(),
  projectId: text('project_id').notNull().references(() => projects.id),
  lot: integer('lot').notNull(),
  closedAt: ts('closed_at').notNull(),
  closedBy: text('closed_by').references(() => users.id),
  delivered: integer('delivered').notNull(),
  reserves: integer('reserves').notNull(),
  moved: integer('moved').notNull(),
});

export type User = typeof users.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Room = typeof rooms.$inferSelect;
export type Floor = typeof floors.$inferSelect;
export type Defect = typeof defects.$inferSelect;

// ---------- Planning ----------
/** Planned dates of a work lot (defect category) for one phase of a hotel: one bar of the Gantt. */
export const lotSchedule = pgTable('lot_schedule', {
  id: id(),
  projectId: text('project_id').notNull().references(() => projects.id),
  phase: integer('phase').notNull(), // 1 or 2
  categoryCode: text('category_code').notNull().references(() => defectCategories.code),
  startDate: date('start_date', { mode: 'string' }).notNull(),
  endDate: date('end_date', { mode: 'string' }).notNull(),
  updatedBy: text('updated_by').references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [unique('lot_schedule_project_phase_lot').on(t.projectId, t.phase, t.categoryCode)]);
export type LotScheduleRow = typeof lotSchedule.$inferSelect;
