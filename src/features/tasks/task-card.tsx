'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/field';
import { PriorityPill, WorkPill } from '@/components/ui/pill';
import { addProofAction, workAction } from '@/features/defects/actions';
import { ImageDialog, VerifyButtons } from '@/features/defects/defect-sheet';
import { photoForm, photoUrl } from '@/features/defects/photos';
import { t } from '@/lib/i18n';
import { fmtDate } from '@/lib/utils';
import type { DefectView } from '@/server/rooms';

function Thumbs({ ids, onOpen }: { ids: string[]; onOpen: (id: string) => void }) {
  if (!ids.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {ids.map((id) => (
        <button key={id} type="button" onClick={() => onOpen(id)} className="size-16 overflow-hidden rounded-xl border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl(id)} alt="" className="size-full object-cover" />
        </button>
      ))}
    </div>
  );
}

/** A worker's task: start, add proof photos, mark as done (then the manager verifies). */
export function TaskCard({ d, room }: { d: DefectView; room?: { description: string } }) {
  const router = useRouter();
  const [img, setImg] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const work = async (status: 'en_cours' | 'termine', n?: string) => {
    setBusy(true);
    const r = await workAction(d.id, status, n);
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return false; }
    toast.success(status === 'en_cours' ? t('mytasks.started') : t('mytasks.finished'));
    router.refresh(); return true;
  };
  const waiting = d.workStatus === 'termine';
  return (
    <Card className={d.workStatus === 'a_refaire' ? 'border-bad' : ''}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/chambres/${d.roomId}`} data-room={d.roomId} data-room-number={d.roomNumber} className="text-lg font-bold">{t('room.title', { n: d.roomNumber })}</Link>
          <span className="ml-2 text-sm text-ink-2">{d.floorName}</span>
          {room?.description ? <div className="text-xs text-ink-2">{room.description}</div> : null}
        </div>
        <div className="flex gap-1.5"><PriorityPill priority={d.priority} /><WorkPill status={d.workStatus} /></div>
      </div>
      <h3 className="mt-2 mb-0">{d.title}</h3>
      <div className="text-xs text-ink-2">{d.ref} · {d.categoryLabel} · {fmtDate(d.identifiedAt, false)}</div>
      {d.description ? <p className="mt-1 text-sm">{d.description}</p> : null}
      {d.workStatus === 'a_refaire' && d.verifyNote ? <p className="mt-2 rounded-xl bg-bad-bg p-2 text-sm text-bad">{t('mytasks.redoBy', { who: d.verifiedByName || '—' })} {d.verifyNote}</p> : null}
      {d.photos.length ? <><div className="mt-2 text-xs font-semibold text-ink-2">{t('mytasks.defectPhotos')}</div><Thumbs ids={d.photos.map((p) => p.fileId)} onOpen={setImg} /></> : null}
      <div className="mt-2 text-xs font-semibold text-ink-2">{t('mytasks.proofs')}</div>
      {d.proofs.length ? <Thumbs ids={d.proofs.map((p) => p.fileId)} onOpen={setImg} /> : <p className="text-sm text-ink-2">{t('mytasks.noProof')}</p>}
      {waiting ? <p className="mt-2 font-semibold text-purple">{t('mytasks.waiting')}</p> : (
        <div className="mt-3 flex flex-wrap gap-2">
          {d.workStatus !== 'en_cours' ? <Button disabled={busy} onClick={() => work('en_cours')}>{t('mytasks.start')}</Button> : null}
          <label className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-line bg-card px-3.5 font-semibold hover:bg-hover">
            {t('mytasks.proof')}
            <input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
              setBusy(true);
              try {
                const r = await addProofAction(d.id, await photoForm([f]));
                if (!r.ok) toast.error(r.error); else { toast.success(t('mytasks.proofAdded')); router.refresh(); }
              } catch (err) { toast.error((err as Error).message); }
              setBusy(false);
            }} />
          </label>
          <Button variant="primary" disabled={busy} onClick={() => setDone(true)}>{t('mytasks.done')}</Button>
        </div>
      )}
      <Dialog open={done} onClose={() => setDone(false)} title={t('mytasks.doneTitle')}>
        <p className="text-sm text-ink-2">{t('mytasks.doneHint')}</p>
        <Field label={t('mytasks.doneNote')}><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} /></Field>
        <DialogActions><Button variant="primary" disabled={busy} onClick={async () => { if (await work('termine', note)) setDone(false); }}>{t('mytasks.done')}</Button><Button onClick={() => setDone(false)}>{t('common.cancel')}</Button></DialogActions>
      </Dialog>
      <ImageDialog fileId={img} onClose={() => setImg(null)} />
    </Card>
  );
}

/** A work marked done, for the admin / manager to check on site. */
export function VerifyCard({ d }: { d: DefectView }) {
  const router = useRouter();
  const [img, setImg] = useState<string | null>(null);
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link href={`/chambres/${d.roomId}`} data-room={d.roomId} data-room-number={d.roomNumber} className="text-lg font-bold">{t('room.title', { n: d.roomNumber })}</Link>
        <div className="flex gap-1.5"><PriorityPill priority={d.priority} /><WorkPill status={d.workStatus} /></div>
      </div>
      <h3 className="mt-2 mb-0">{d.title}</h3>
      <div className="text-xs text-ink-2">{d.ref} · {d.tradeLabel} · {t('work.by', { who: d.workByName || '—' })}{d.workAt ? ` · ${fmtDate(d.workAt)}` : ''}</div>
      {d.workNote ? <p className="mt-1 text-sm"><b>{t('work.workerNote')} :</b> {d.workNote}</p> : null}
      <Thumbs ids={d.proofs.map((p) => p.fileId)} onOpen={setImg} />
      <div className="mt-3"><VerifyButtons defectId={d.id} onDone={() => router.refresh()} /></div>
      <ImageDialog fileId={img} onClose={() => setImg(null)} />
    </Card>
  );
}
