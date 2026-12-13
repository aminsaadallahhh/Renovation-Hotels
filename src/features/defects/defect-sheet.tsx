'use client';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Confirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Chip, Field, Textarea } from '@/components/ui/field';
import { WorkPill } from '@/components/ui/pill';
import { PRIORITIES } from '@/domain/labels';
import { t } from '@/lib/i18n';
import { fmtDate } from '@/lib/utils';
import type { DefectView } from '@/server/rooms';
import { addPhotosAction, removePhotoAction, setDefectStatusAction, updateDefectAction, verifyAction } from './actions';
import { Annotator } from './annotator';
import { photoForm, photoUrl } from './photos';

type Photo = DefectView['photos'][number];

export function ImageDialog({ fileId, onClose }: { fileId: string | null; onClose: () => void }) {
  return (
    <Dialog open={!!fileId} onClose={onClose} wide>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {fileId ? <img src={photoUrl(fileId)} alt="" className="max-h-[75vh] w-full rounded-xl object-contain" /> : null}
      <DialogActions><Button onClick={onClose}>{t('common.close')}</Button></DialogActions>
    </Dialog>
  );
}

/** « À refaire » or « Valider » on work marked done by a worker. */
export function VerifyButtons({ defectId, onDone }: { defectId: string; onDone: () => void }) {
  const [ko, setKo] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (ok: boolean) => {
    setBusy(true);
    const r = await verifyAction(defectId, ok, ok ? undefined : note).catch(() => ({ ok: false as const, error: t('defects.notSent') }));
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(ok ? t('work.validated') : t('work.sentBack'));
    setKo(false); onDone();
  };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={() => send(true)}>{t('work.ok')}</Button>
        <Button disabled={busy} onClick={() => setKo(true)}>{t('work.ko')}</Button>
      </div>
      <Dialog open={ko} onClose={() => setKo(false)} title={t('work.koTitle')}>
        <Field label={t('work.koNote')} required><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} autoFocus /></Field>
        <DialogActions><Button variant="primary" disabled={busy || !note.trim()} onClick={() => send(false)}>{t('work.ko')}</Button><Button onClick={() => setKo(false)}>{t('common.cancel')}</Button></DialogActions>
      </Dialog>
    </>
  );
}

export function DefectSheet({ defect: d, onClose, onChanged, canVerify }: { defect: DefectView | null; onClose: () => void; onChanged: () => void; canVerify: boolean }) {
  const [note, setNote] = useState('');
  const [prio, setPrio] = useState('moyenne');
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<Photo | null>(null);
  const [annot, setAnnot] = useState<Photo | null>(null);
  const [rmPhoto, setRmPhoto] = useState<Photo | null>(null);
  const [proof, setProof] = useState<string | null>(null);
  // Only when another defect is opened: a page refresh must not erase the note being typed.
  useEffect(() => { if (d) { setNote(d.description || ''); setPrio(d.priority); } }, [d?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = async () => {
    if (!d || (note === (d.description || '') && prio === d.priority)) return true;
    const r = await updateDefectAction(d.id, { category_code: d.categoryCode, trade_code: d.tradeCode, title: d.title, description: note, priority: prio });
    if (!r.ok) toast.error(r.error);
    return r.ok;
  };
  const wrap = async (fn: () => Promise<boolean>) => { setBusy(true); try { if (await fn()) { onChanged(); } } catch { toast.error(t('defects.notSent')); } finally { setBusy(false); } };

  return (
    <>
      <Dialog open={!!d && !viewer && !annot && !rmPhoto && !proof} onClose={onClose} title={d?.title}>
        {d ? (
          <>
            <p className="text-sm text-ink-2">{d.ref} · {d.categoryLabel} · {t('defects.tradeIs', { trade: d.tradeLabel })}{d.sourceKey ? ` · ${t('entry.autoDefect')}` : ''}</p>
            <Field label={t('defects.note')}><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} placeholder={t('defects.notePh')} /></Field>
            <div className="mb-1 text-[13px] font-semibold text-ink-2">{t('rooms.priority')}</div>
            <div className="mb-3 flex flex-wrap gap-1.5">{PRIORITIES.map((p) => <Chip key={p} on={prio === p} onClick={() => setPrio(p)}>{t(`priorities.${p}`)}</Chip>)}</div>
            <div className="mb-1 text-[13px] font-semibold text-ink-2">{t('defects.photos')}</div>
            <div className="mb-3 flex flex-wrap gap-2">
              {d.photos.map((p) => (
                <button key={p.id} type="button" onClick={() => setViewer(p)} className="relative size-20 overflow-hidden rounded-xl border border-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoUrl(p.fileId)} alt="" className="size-full object-cover" />
                  {p.originalFileId ? <span className="absolute top-0.5 right-0.5 rounded bg-primary px-1 text-xs text-on-primary">✎</span> : null}
                </button>
              ))}
              <label className="grid size-20 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line text-center text-xs text-ink-2 hover:bg-hover">
                <span>📷<br />{t('defects.photo')}</span>
                <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
                  const files = [...(e.target.files || [])]; e.target.value = '';
                  if (!files.length) return;
                  await wrap(async () => {
                    if (!(await persist())) return false;
                    toast(t('defects.uploading', { n: 0, total: files.length }));
                    try {
                      const r = await addPhotosAction(d.id, await photoForm(files));
                      if (!r.ok) { toast.error(r.error); return false; }
                    } catch (err) { toast.error((err as Error).message); return false; }
                    toast.success(t('common.saved'));
                    return true;
                  });
                }} />
              </label>
            </div>
            {d.workStatus !== 'a_faire' ? (
              <div className="mb-3 rounded-xl border border-line bg-sunken p-3">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-sm font-semibold">{t('nav.mytasks')} · <WorkPill status={d.workStatus} />{d.workByName ? <span className="font-normal text-ink-2">{t('work.by', { who: d.workByName })}</span> : null}</div>
                {d.workNote ? <p className="text-sm"><b>{t('work.workerNote')} :</b> {d.workNote}</p> : null}
                {d.verifyNote ? <p className="text-sm text-ink-2">↩ {d.verifyNote}</p> : null}
                <div className="mb-2 flex flex-wrap gap-2">
                  {d.proofs.map((p) => (
                    <button key={p.id} type="button" onClick={() => setProof(p.fileId)} className="size-16 overflow-hidden rounded-xl border border-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoUrl(p.fileId)} alt="" className="size-full object-cover" />
                    </button>
                  ))}
                </div>
                {d.workStatus === 'termine' && canVerify ? <VerifyButtons defectId={d.id} onDone={() => { onClose(); onChanged(); }} /> : null}
              </div>
            ) : null}
            <DialogActions>
              <Button variant="primary" disabled={busy} onClick={() => wrap(async () => { const ok = await persist(); if (ok) { toast.success(t('common.saved')); onClose(); } return ok; })}>{t('common.save')}</Button>
              {d.sourceKey ? null : (
                <Button size="sm" variant="danger" disabled={busy} onClick={() => wrap(async () => {
                  const r = await setDefectStatusAction(d.id, 'annule', t('entry.removedReason'));
                  if (!r.ok) { toast.error(r.error); return false; }
                  onClose(); return true;
                })}>{t('entry.removeDefect')}</Button>
              )}
              <Button size="sm" disabled={busy} onClick={() => wrap(async () => {
                if (!(await persist())) return false;
                const r = await setDefectStatusAction(d.id, 'resolu');
                if (!r.ok) { toast.error(r.error); return false; }
                toast.success(t('common.saved')); onClose(); return true;
              })}>✓ {t('defects.resolve')}</Button>
            </DialogActions>
          </>
        ) : null}
      </Dialog>

      <Dialog open={!!viewer} onClose={() => setViewer(null)} wide>
        {viewer && d ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(viewer.fileId)} alt={d.title} className="max-h-[70vh] w-full rounded-xl object-contain" />
            <p className="mt-2 text-sm text-ink-2">{d.ref} · {t('defects.addedOn', { d: fmtDate(viewer.createdAt) })}{viewer.takenAt ? ` · ${t('defects.takenOn', { d: fmtDate(viewer.takenAt) })}` : ''}</p>
            <DialogActions>
              <Button variant="primary" onClick={() => { setAnnot(viewer); setViewer(null); }}>✎ {t('annot.open')}</Button>
              {viewer.originalFileId ? <a className="inline-flex min-h-10 items-center rounded-xl border border-line px-3.5 font-semibold no-underline" href={photoUrl(viewer.originalFileId)} target="_blank" rel="noopener">{t('defects.original')}</a> : null}
              <Button variant="danger" onClick={() => { setRmPhoto(viewer); setViewer(null); }}>{t('defects.removePhoto')}</Button>
              <Button onClick={() => setViewer(null)}>{t('common.close')}</Button>
            </DialogActions>
          </>
        ) : null}
      </Dialog>

      <Annotator defectId={d?.id ?? ''} photo={annot} onClose={() => setAnnot(null)} onSaved={onChanged} />
      <ImageDialog fileId={proof} onClose={() => setProof(null)} />
      <Confirm open={!!rmPhoto} onClose={() => setRmPhoto(null)} title={t('defects.removePhoto')} text={t('defects.removeText')} okLabel={t('defects.removePhoto')}
        onConfirm={async () => {
          if (!d || !rmPhoto) return;
          const r = await removePhotoAction(d.id, rmPhoto.id);
          setRmPhoto(null);
          if (!r.ok) toast.error(r.error); else { toast.success(t('common.saved')); onChanged(); }
        }} />
    </>
  );
}
