import type { SurveyValue, SurveyValues } from '@/domain/survey';
import type { DefectView } from '@/server/rooms';

// What the room sheet (phone) and the server exchange when saving.
export type RoomIdent = { type: string; vue: string | null; pmr: boolean };
/** `id` is chosen by the phone, so the same defect sent twice is recorded once. */
export type NewDefect = { id: string; category: string; title: string };
export type EntryChanges = { survey?: Record<string, SurveyValue | null>; ident?: Partial<RoomIdent>; adds?: NewDefect[] };
/** State of the room as read by the server at time `at` (ms). */
export type EntryState = { at: number; survey: SurveyValues; ident: RoomIdent; defects: DefectView[] };
