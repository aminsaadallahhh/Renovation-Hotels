import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { t } from './i18n';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/**
 * The site's time zone. Servers (Vercel) run in UTC: every date shown is converted to Tunisia time,
 * so « Établi le… », history and day boundaries match the clock on site.
 */
export const TIME_ZONE = 'Africa/Tunis';

export function fmtDate(v: Date | string | null | undefined, withTime = true) {
  if (!v) return '';
  // A plain date (« 2026-11-27 », project start/end) is a calendar day: never shift it.
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-');
    return `${d}/${m}/${y}`;
  }
  const d = typeof v === 'string' ? new Date(v) : v;
  return d.toLocaleString('fr-FR', withTime
    ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE }
    : { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TIME_ZONE });
}

/** Calendar day (YYYY-MM-DD) of a moment, in Tunisia time. */
export function localDay(v: Date | number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(v);
}

export function timeAgo(v: Date | string) {
  const s = Math.max(0, (Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60) return t('time.now');
  if (s < 3600) return t('time.min', { n: Math.floor(s / 60) });
  if (s < 86400) return t('time.hour', { n: Math.floor(s / 3600) });
  return t('time.day', { n: Math.floor(s / 86400) });
}

/** Temporary password for a new account (no ambiguous characters). */
export function genPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}
