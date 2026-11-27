import 'server-only';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { bad, toMessage, type ActionResult } from './errors';

/**
 * Wraps a Server Action body: returns { ok, data } or { ok: false, error } with a readable message,
 * and refreshes the pages that show the changed data.
 */
export async function act<T>(fn: () => Promise<T>, { revalidate = '/' }: { revalidate?: string | false } = {}): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    if (revalidate) revalidatePath(revalidate, 'layout');
    return { ok: true, data };
  } catch (e) {
    unstable_rethrow(e);
    const { error, details } = toMessage(e);
    return { ok: false, error, details };
  }
}

// ---------- Input helpers (same rules and French messages as the desktop app) ----------
export function str(v: unknown, { max = 200, required = false, field = 'Champ' } = {}): string | null {
  if (v == null || String(v).trim() === '') {
    if (required) throw bad(`${field} : obligatoire`);
    return null;
  }
  const s = String(v).trim();
  if (s.length > max) throw bad(`${field} : ${max} caractères maximum`);
  return s;
}
export function req(v: unknown, opts: { max?: number; field?: string } = {}): string {
  return str(v, { ...opts, required: true }) as string;
}

export function oneOf<T extends string>(v: unknown, list: readonly T[], field: string, fallback: T): T;
export function oneOf<T extends string>(v: unknown, list: readonly T[], field: string, fallback?: T | null): T | null;
export function oneOf<T extends string>(v: unknown, list: readonly T[], field: string, fallback: T | null = null): T | null {
  if (v == null || v === '') return fallback;
  if (!list.includes(v as T)) throw bad(`${field} : valeur non autorisée`);
  return v as T;
}

export function isoDate(v: unknown, field: string): string | null {
  if (v == null || v === '') return null;
  const s = String(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw bad(`${field} : date invalide`);
  return s;
}
