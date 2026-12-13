'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Chip, Field, FormError, Input, Textarea } from '@/components/ui/field';
import { CATEGORY_LABEL, DEFECT_TEMPLATES } from '@/domain/catalog';
import { VUE_OPTIONS } from '@/domain/labels';
import type { EntryState, RoomIdent } from '@/domain/room-entry';
import { CHAR_GROUPS, FIELD_BY_KEY, SECTIONS, TONE, type SurveyField } from '@/domain/survey';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { DefectSheet } from './defect-sheet';
import { entryStore } from './entry-store';

const WORK_MARK: Record<string, string> = { en_cours: ' 🔧', termine: ' ⏳', a_refaire: ' ↩' };
const charKeys = new Set(CHAR_GROUPS.flatMap((g) => g.keys));
const STATE_SECS = SECTIONS.map((sec, i) => ({ ...sec, i, fields: sec.fields.filter((f) => !charKeys.has(f.key)) })).filter((s) => s.fields.length || s.categories.length);

/** Quiet time before the rest of the page (status, history) is brought up to date. */
const PAGE_REFRESH_AFTER = 6000;

export function RoomEntry({ roomId, initial, types, canEditRoom, canVerify }: {
  roomId: string; initial: EntryState; types: { code: string; label: string }[]; canEditRoom: boolean; canVerify: boolean;
}) {
  const router = useRouter();
  const [store] = useState(() => entryStore(roomId, initial));
  const v = useSyncExternalStore(store.subscribe, store.getView, store.getView);
  const { survey: val, ident, defects } = v;
  const [openId, setOpenId] = useState<string | null>(null);
  const [other, setOther] = useState<string | null>(null);

  // Fresh page data (older data, e.g. after « back », is ignored by the store).
  useEffect(() => { store.sync(initial); }, [store, initial]);
  useEffect(() => {
    if (store.restoreDraft()) toast(t('entry.restored'));
    else if (store.pageStale) router.refresh();
    return () => {
      // Leaving the room: send what is left, then let the next page show it.
      void store.flush();
      if (store.pageStale || !store.clean) store.whenClean(() => { store.pageStale = false; router.refresh(); });
    };
  }, [store, router]);
  // The page is refreshed only once the person has stopped, never between two touches.
  useEffect(() => {
    if (v.status !== 'saved' || !store.pageStale) return;
    const timer = setTimeout(() => router.refresh(), PAGE_REFRESH_AFTER);
    return () => clearTimeout(timer);
  }, [v, store, router]);

  const open = defects.filter((d) => d.status === 'ouvert');
  const openDefect = defects.find((d) => d.id === openId) || null;
  const countOf = (f: SurveyField) => { const c = store.getView().survey[f.key]; return c === undefined ? f.def ?? 0 : Number(c); };
  const setField = (key: string, x: string | number | undefined) => store.setField(key, x);
  const setIdentity = (patch: Partial<RoomIdent>) => store.setIdent(patch);
  const addDefect = (category: string, title: string) => store.addDefect(category, title);
  const saveState: { text: string; tone?: 'ok' | 'bad' } =
    v.status === 'saved' ? { text: t('entry.saved'), tone: 'ok' }
      : v.status === 'offline' ? { text: t('entry.offline'), tone: 'bad' }
        : v.status === 'error' ? { text: v.error || t('entry.failed'), tone: 'bad' }
          : { text: t(v.status === 'saving' ? 'entry.saving' : v.status === 'editing' ? 'entry.unsaved' : 'entry.autosave') };

  const fieldEl = (f: SurveyField) => {
    if (f.type === 'count') {
      const n = countOf(f);
      return (
        <div key={f.key} className={cn('flex overflow-hidden rounded-xl border', n ? 'border-primary' : 'border-line')}>
          <button type="button" onClick={() => setField(f.key, countOf(f) + 1)} className={cn('flex min-h-11 flex-1 items-center justify-between gap-2 px-3 text-left text-sm font-semibold', n ? 'bg-primary text-on-primary' : 'bg-card hover:bg-hover')}>
            <span>＋ {f.label}</span><b className="text-base tabular-nums">{n}</b>
          </button>
          <button type="button" aria-label={`${t('entry.minus')} ${f.label}`} onClick={() => setField(f.key, Math.max(0, countOf(f) - 1))} className="w-11 border-l border-line bg-card text-lg font-bold hover:bg-hover">−</button>
        </div>
      );
    }
    if (f.type === 'choice') {
      return (
        <div key={f.key} className="mb-2">
          <div className="mb-1 text-[13px] font-semibold text-ink-2">{f.label}</div>
          <div className="flex flex-wrap gap-1.5">
            {f.options!.map((o) => <Chip key={o} on={val[f.key] === o} tone={TONE[o]} onClick={() => setField(f.key, val[f.key] === o ? undefined : o)}>{o}</Chip>)}
          </div>
        </div>
      );
    }
    if (f.type === 'longtext') {
      return <Field key={f.key} label={f.label} className="sm:col-span-2"><Textarea maxLength={4000} placeholder={f.help} value={String(val[f.key] ?? '')} onChange={(e) => setField(f.key, e.target.value)} /></Field>;
    }
    return (
      <Field key={f.key} label={f.label}>
        <Input {...(f.type === 'number' ? { type: 'number', inputMode: 'decimal' as const, min: 0, step: 'any' } : { maxLength: 120 })} placeholder={f.help}
          value={String(val[f.key] ?? '')} onChange={(e) => setField(f.key, e.target.value)} />
      </Field>
    );
  };
  const fieldsBlock = (fields: SurveyField[]) => (
    <>
      {fields.some((f) => f.type === 'count') ? <div className="mb-3 grid gap-2 sm:grid-cols-2">{fields.filter((f) => f.type === 'count').map(fieldEl)}</div> : null}
      <div className="grid gap-x-4 sm:grid-cols-2">{fields.filter((f) => f.type !== 'count').map(fieldEl)}</div>
    </>
  );
  const identityChips = (label: string, list: [string, string][], cur: string, onPick: (v: string) => void) => (
    <div className="mb-2">
      <div className="mb-1 text-[13px] font-semibold text-ink-2">{label}</div>
      <div className="flex flex-wrap gap-1.5">{list.map(([v, l]) => <Chip key={v} on={cur === v} disabled={!canEditRoom} onClick={() => onPick(v)}>{l}</Chip>)}</div>
    </div>
  );

  return (
    <div>
      <nav className="glass no-print sticky top-14 z-10 mb-4 flex gap-1.5 overflow-x-auto rounded-full border border-line px-2 py-2 text-sm shadow-[var(--shadow-float)] md:top-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary font-semibold text-on-primary">1</span>
        {CHAR_GROUPS.map((g, i) => <a key={g.title} href={`#c-${i}`} className="press shrink-0 rounded-full bg-sunken px-3.5 py-1.5 text-[13px] font-medium text-ink no-underline hover:no-underline hover:bg-hover">{g.icon} {g.title}</a>)}
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary font-semibold text-on-primary">2</span>
        {STATE_SECS.map((s) => <a key={s.title} href={`#rub-${s.i}`} className="press shrink-0 rounded-full bg-sunken px-3.5 py-1.5 text-[13px] font-medium text-ink no-underline hover:no-underline hover:bg-hover">{s.icon} {s.title}</a>)}
      </nav>

      <h2 className="mt-2">{t('entry.partChar')}</h2>
      <p className="text-sm text-ink-2">{t('entry.partCharHint')}</p>
      {CHAR_GROUPS.map((g, i) => (
        <section key={g.title} id={`c-${i}`} className="mb-3 scroll-mt-28 rounded-card border border-line bg-card p-6">
          <h3><span className="mr-1">{g.icon}</span> {g.title}</h3>
          {g.identity ? (
            <>
              {identityChips(t('rooms.type'), types.map((x) => [x.code, x.label]), ident.type, (v) => setIdentity({ type: v }))}
              {identityChips(t('rooms.vue'), VUE_OPTIONS.map((x) => [x, x]), ident.vue ?? '', (v) => setIdentity({ vue: ident.vue === v ? null : v }))}
              {identityChips(t('rooms.pmr'), [['1', t('common.yes')], ['0', t('common.no')]], ident.pmr ? '1' : '0', (v) => setIdentity({ pmr: v === '1' }))}
            </>
          ) : null}
          {fieldsBlock(g.keys.map((k) => FIELD_BY_KEY[k]).filter(Boolean))}
        </section>
      ))}

      <h2 className="mt-6">{t('entry.partState')}</h2>
      <p className="text-sm text-ink-2">{t('entry.partStateHint')}</p>
      {STATE_SECS.map((sec) => {
        const mine = open.filter((d) => sec.categories.includes(d.categoryCode));
        const adding = v.pendingAdds.filter((d) => sec.categories.includes(d.category));
        const total = mine.length + adding.length;
        return (
          <section key={sec.title} id={`rub-${sec.i}`} className="mb-3 scroll-mt-28 rounded-card border border-line bg-card p-6">
            <h3><span className="mr-1">{sec.icon}</span> {sec.title} {total ? <small className="font-normal text-ink-2">· {t('defects.nOpen', { n: total })}</small> : null}</h3>
            {sec.fields.length ? fieldsBlock(sec.fields) : null}
            {sec.categories.length ? (
              <div className="mt-2">
                <div className="mb-1 text-[13px] font-semibold text-ink-2">{t('entry.problems')}</div>
                {sec.categories.map((code) => {
                  const tpl = DEFECT_TEMPLATES[code] || [];
                  const extra = mine.filter((d) => d.categoryCode === code && !tpl.includes(d.title));
                  return (
                    <div key={code} className="mb-2 flex flex-wrap items-center gap-1.5">
                      {sec.categories.length > 1 ? <span className="mr-1 text-xs font-bold tracking-wide text-ink-2 uppercase">{CATEGORY_LABEL[code]}</span> : null}
                      {tpl.map((title) => {
                        const d = mine.find((x) => x.categoryCode === code && x.title === title);
                        const p = d ? null : adding.find((x) => x.category === code && x.title === title);
                        return p ? <Chip key={title} on tone="bad" onClick={() => setOpenId(p.id)}>✓ {title}</Chip> : d ? (
                          <Chip key={title} on tone="bad" onClick={() => setOpenId(d.id)}>
                            ✓ {title}{d.photos.length ? ` 📷${d.photos.length}` : ''}{d.description ? ' ✎' : ''}{WORK_MARK[d.workStatus] || ''}
                          </Chip>
                        ) : <Chip key={title} onClick={() => addDefect(code, title)}>{title}</Chip>;
                      })}
                      {extra.map((d) => (
                        <Chip key={d.id} on tone="bad" className={d.sourceKey ? 'italic' : ''} onClick={() => setOpenId(d.id)}>
                          ✓ {d.title}{d.photos.length ? ` 📷${d.photos.length}` : ''}{WORK_MARK[d.workStatus] || ''}
                        </Chip>
                      ))}
                      {adding.filter((x) => x.category === code && !tpl.includes(x.title)).map((x) => <Chip key={x.id} on tone="bad" onClick={() => setOpenId(x.id)}>✓ {x.title}</Chip>)}
                      <Chip className="border-dashed" onClick={() => setOther(code)}>＋ {t('defects.otherShort')}</Chip>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
      <div className={cn('sticky bottom-3 z-10 mx-auto w-fit rounded-full border bg-card px-4 py-1.5 text-sm shadow',
        saveState.tone === 'ok' ? 'border-ok text-ok' : saveState.tone === 'bad' ? 'border-bad text-bad' : 'border-line text-ink-2')}>
        {saveState.text}
      </div>

      <DefectSheet defect={openDefect} onClose={() => setOpenId(null)} onChanged={() => router.refresh()} canVerify={canVerify} />
      <OtherDefect category={other} onClose={() => setOther(null)} onAdd={addDefect} />
    </div>
  );
}

function OtherDefect({ category, onClose, onAdd }: { category: string | null; onClose: () => void; onAdd: (c: string, title: string) => void }) {
  const [err, setErr] = useState<string | null>(null);
  return (
    <Dialog open={!!category} onClose={onClose} title={category ? CATEGORY_LABEL[category] : ''}>
      <form onSubmit={(e) => {
        e.preventDefault();
        const title = String(new FormData(e.currentTarget).get('title') || '').trim();
        if (!title) { setErr(`${t('defects.title')} : ${t('common.required')}`); return; }
        setErr(null); onAdd(category!, title); onClose();
      }}>
        <FormError error={err} />
        <Field label={t('defects.title')} required><Input name="title" maxLength={160} required autoFocus /></Field>
        <DialogActions><Button variant="primary" type="submit">{t('common.add')}</Button><Button onClick={onClose}>{t('common.cancel')}</Button></DialogActions>
      </form>
    </Dialog>
  );
}
