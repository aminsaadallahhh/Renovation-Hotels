import type { EntryChanges, EntryState, NewDefect, RoomIdent } from '@/domain/room-entry';
import type { SurveyValue, SurveyValues } from '@/domain/survey';

/**
 * Save queue of one room sheet. Rules:
 *  - what is on screen = last server state + everything touched since, so an answer never erases newer input;
 *  - only the touched boxes are sent;
 *  - they are also kept on the device until the server confirms, and re-sent alone after a network failure.
 */
type Queue = { survey: Record<string, SurveyValue | null>; ident: Partial<RoomIdent>; adds: NewDefect[] };
export type SaveStatus = 'idle' | 'editing' | 'saving' | 'saved' | 'offline' | 'error';
export type EntryView = {
  survey: SurveyValues; ident: RoomIdent; defects: EntryState['defects']; pendingAdds: NewDefect[];
  status: SaveStatus; error: string | null;
};

const DEBOUNCE = 600, TIMEOUT = 20_000, RETRY = [2, 4, 8, 15, 30], DRAFT_DAYS = 7;
const emptyQueue = (): Queue => ({ survey: {}, ident: {}, adds: [] });
const isEmpty = (q: Queue) => !Object.keys(q.survey).length && !Object.keys(q.ident).length && !q.adds.length;
/** Older changes, then newer ones on top. */
const merge = (a: Queue, b: Queue): Queue => ({ survey: { ...a.survey, ...b.survey }, ident: { ...a.ident, ...b.ident }, adds: [...a.adds, ...b.adds] });

function uuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); // http:// on the local network has no randomUUID
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** « 12 » typed as « 12 » or « 12.0 », « abc  » saved as « abc »: same value, keep what the person is typing. */
const sameValue = (typed: SurveyValue, saved: SurveyValue | undefined) => {
  const a = String(typed).trim();
  return a === String(saved ?? '') || (a !== '' && typeof saved === 'number' && Number(a.replace(',', '.')) === saved);
};

export class EntryStore {
  private queue = emptyQueue();
  private sending = emptyQueue();
  private typed: Record<string, SurveyValue> = {};
  private busy = false;
  private fails = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  private waiting: (() => void)[] = [];
  private status: SaveStatus = 'idle';
  private error: string | null = null;
  /** True when something was saved since the page around the sheet was last loaded. */
  pageStale = false;
  view: EntryView;

  constructor(private roomId: string, private base: EntryState) { this.view = this.build(); }

  private get draftKey() { return `saisie:${this.roomId}`; }
  get clean() { return !this.busy && isEmpty(this.queue); }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getView = () => this.view;

  private build(): EntryView {
    const all = merge(this.sending, this.queue);
    const survey: SurveyValues = { ...this.base.survey };
    for (const [k, v] of Object.entries(this.typed)) if (sameValue(v, survey[k])) survey[k] = v;
    for (const [k, v] of Object.entries(all.survey)) { if (v === null) delete survey[k]; else survey[k] = v; }
    const known = new Set(this.base.defects.map((d) => d.id));
    return { survey, ident: { ...this.base.ident, ...all.ident }, defects: this.base.defects, pendingAdds: all.adds.filter((a) => !known.has(a.id)), status: this.status, error: this.error };
  }
  private emit() { this.view = this.build(); this.listeners.forEach((f) => f()); }

  /** State read by the page: ignored when older than what this device already received. */
  sync(s: EntryState) {
    if (s.at <= this.base.at) return;
    this.base = s; this.pageStale = false;
    this.emit();
  }

  restoreDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(this.draftKey) || 'null') as { t: number; q: Queue } | null;
      if (!d || !this.clean) return false;
      if (Date.now() - d.t > DRAFT_DAYS * 864e5) { localStorage.removeItem(this.draftKey); return false; }
      this.queue = merge(emptyQueue(), d.q);
      this.schedule(0); this.emit();
      return true;
    } catch { return false; }
  }
  private keepDraft() {
    try {
      const q = merge(this.sending, this.queue);
      if (isEmpty(q)) localStorage.removeItem(this.draftKey); else localStorage.setItem(this.draftKey, JSON.stringify({ t: Date.now(), q }));
    } catch { /* storage unavailable */ }
  }

  private touch(delay = DEBOUNCE) {
    this.keepDraft();
    if (this.status !== 'offline') this.status = this.busy ? 'saving' : 'editing';
    this.schedule(delay);
    this.emit();
  }
  setField(key: string, v: SurveyValue | undefined) {
    const empty = v === undefined || v === '';
    this.queue.survey[key] = empty ? null : v;
    if (empty) delete this.typed[key]; else this.typed[key] = v;
    this.touch();
  }
  setIdent(patch: Partial<RoomIdent>) { Object.assign(this.queue.ident, patch); this.touch(); }
  /** Returns the id of the defect, usable at once (its sheet opens as soon as it is saved). */
  addDefect(category: string, title: string) {
    const id = uuid();
    this.queue.adds.push({ id, category, title });
    this.touch(150);
    return id;
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, ms);
  }

  async flush() {
    if (this.busy || isEmpty(this.queue)) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.busy = true; this.sending = this.queue; this.queue = emptyQueue();
    if (this.status !== 'offline') this.status = 'saving';
    this.emit();
    const abort = new AbortController(), limit = setTimeout(() => abort.abort(), TIMEOUT);
    let failure: { text: string | null; retry: boolean } | null = null;
    try {
      const body: EntryChanges = this.sending, json = JSON.stringify(body);
      // keepalive: the request finishes even if the page is closed meanwhile (64 KB at most).
      const res = await fetch(`/api/chambres/${this.roomId}/saisie`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: json, signal: abort.signal, keepalive: json.length < 15_000 });
      const data = await res.json().catch(() => null) as (EntryState & { error?: string }) | null;
      if (res.ok && data?.at) this.base = data;
      else if (res.status === 401) failure = { text: 'Session expirée : reconnectez-vous. Vos saisies sont gardées sur cet appareil.', retry: false };
      else failure = { text: res.status < 500 ? data?.error ?? null : null, retry: res.status >= 500 };
    } catch { failure = { text: null, retry: true }; }
    clearTimeout(limit);

    if (failure) {
      this.queue = merge(this.sending, this.queue); this.sending = emptyQueue(); this.busy = false;
      this.status = failure.retry ? 'offline' : 'error'; this.error = failure.text;
      this.keepDraft();
      if (failure.retry) this.schedule(RETRY[Math.min(this.fails++, RETRY.length - 1)] * 1000);
      this.emit();
      return;
    }
    this.sending = emptyQueue(); this.busy = false; this.fails = 0; this.error = null; this.pageStale = true;
    this.keepDraft();
    const more = !isEmpty(this.queue);
    this.status = more ? 'editing' : 'saved';
    this.emit();
    if (more) { if (!this.timer) this.schedule(0); } else { const w = this.waiting; this.waiting = []; w.forEach((f) => f()); }
  }

  /** Calls back once everything is saved. */
  whenClean(fn: () => void) { if (this.clean) fn(); else this.waiting.push(fn); }
}

// One queue per room for the whole visit: leaving a room never drops or duplicates what is still being sent.
const stores = new Map<string, EntryStore>();
export function entryStore(roomId: string, initial: EntryState) {
  if (typeof window === 'undefined') return new EntryStore(roomId, initial); // server rendering: never shared
  let s = stores.get(roomId);
  if (!s) {
    if (!stores.size) listen();
    s = new EntryStore(roomId, initial); stores.set(roomId, s);
  }
  return s;
}
function listen() {
  const all = () => stores.forEach((s) => void s.flush());
  window.addEventListener('online', all);
  window.addEventListener('pagehide', all);
  document.addEventListener('visibilitychange', all); // phone locked or other app opened: send now
  window.addEventListener('beforeunload', (e) => { if ([...stores.values()].some((s) => !s.clean && s.view.status === 'offline')) e.preventDefault(); });
}
