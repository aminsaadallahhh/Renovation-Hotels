'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Confirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Check, Field, FormError, Input, Select, Textarea } from '@/components/ui/field';
import { INSPECTION_KINDS, INSPECTION_RESULTS } from '@/domain/labels';
import { SECTIONS, COPYABLE, type SurveyValues } from '@/domain/survey';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { fmtDate } from '@/lib/utils';
import { copyRoomAction, deleteRoomAction, inspectRoomAction, reopenRoomAction, setLotAction } from './actions';
import { RoomDialog, type EditableRoom, type ListsProp } from './room-dialog';
import { useFinish } from './rooms-dialogs';

export function RoomTopActions({ room, survey, typeLabel, floors, lists, can }: {
  room: EditableRoom; survey: SurveyValues; typeLabel: string; floors: { id: string; name: string }[]; lists: ListsProp;
  can: { edit: boolean; manage: boolean };
}) {
  const router = useRouter();
  const [dlg, setDlg] = useState<null | 'edit' | 'copy' | 'delete'>(null);
  const del = useAction(deleteRoomAction, { toastError: true, refresh: false });
  if (!can.edit) return null;
  return (
    <>
      <Button size="sm" onClick={() => setDlg('copy')}>⧉ {t('copy.button')}</Button>
      <Button size="sm" onClick={() => setDlg('edit')}>✎ {t('common.edit')}</Button>
      {can.manage ? <Button size="sm" variant="danger" onClick={() => setDlg('delete')}>{t('common.delete')}</Button> : null}
      <RoomDialog open={dlg === 'edit'} onClose={() => setDlg(null)} room={room} floors={floors} lists={lists} />
      <CopyDialog open={dlg === 'copy'} onClose={() => setDlg(null)} roomId={room.id} number={room.number} typeLabel={typeLabel} survey={survey} />
      <Confirm open={dlg === 'delete'} onClose={() => setDlg(null)} title={t('room.delete')} text={t('room.deleteText', { n: room.number })} okLabel={t('common.delete')}
        pending={del.pending} onConfirm={async () => { if (await del.run(room.id)) { toast.success(t('common.saved')); router.push('/chambres'); router.refresh(); } }} />
    </>
  );
}

/** Copy the characteristics of this room to identical rooms (never the observed state, defects or electrical counts). */
function CopyDialog({ open, onClose, roomId, number, typeLabel, survey }: { open: boolean; onClose: () => void; roomId: string; number: string; typeLabel: string; survey: SurveyValues }) {
  const [targets, setTargets] = useState('');
  const [withType, setWithType] = useState(true);
  const [fields, setFields] = useState<Set<string>>(() => new Set(COPYABLE.filter((k) => survey[k] !== undefined)));
  const [preview, setPreview] = useState<{ count: number; numbers: string[]; unknown: string[] } | null>(null);
  const run = useAction(copyRoomAction, { refresh: true });
  const sections = SECTIONS.map((s) => ({ title: s.title, fields: s.fields.filter((f) => COPYABLE.includes(f.key)) })).filter((s) => s.fields.length);
  return (
    <Dialog open={open} onClose={onClose} title={t('copy.title', { n: number })} wide>
      <p className="text-sm text-ink-2">{t('copy.hint')}</p>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const body = { targets, fields: [...fields], type: withType };
        if (!preview) {
          const p = await run.run(roomId, body);
          if (p) setPreview(p);
          return;
        }
        const out = await run.run(roomId, { ...body, confirm: true });
        if (out) { toast.success(t('copy.done', { n: out.copied })); onClose(); }
      }}>
        <FormError error={run.error} />
        <Field label={t('copy.targets')} required><Input value={targets} onChange={(e) => { setTargets(e.target.value); setPreview(null); }} required placeholder="101-110, 115, 120" autoComplete="off" /></Field>
        <Check checked={withType} onChange={(e) => setWithType(e.target.checked)} label={<>{t('rooms.type')} : <b>{typeLabel}</b></>} />
        <div className="grid gap-3 sm:grid-cols-2">
          {sections.map((s) => (
            <fieldset key={s.title} className="rounded-xl border border-line p-3">
              <legend className="px-1 text-sm font-semibold">{s.title}</legend>
              {s.fields.map((f) => (
                <Check key={f.key} className="mb-1.5 text-sm" checked={fields.has(f.key)}
                  onChange={(e) => setFields((x) => { const n = new Set(x); if (e.target.checked) n.add(f.key); else n.delete(f.key); return n; })}
                  label={<>{f.label} <span className="text-ink-2">{survey[f.key] === undefined || survey[f.key] === '' ? '—' : String(survey[f.key])}</span></>} />
              ))}
            </fieldset>
          ))}
        </div>
        <p className="mt-2 text-sm text-ink-2">{t('copy.never')}</p>
        {preview ? (
          <p className="rounded-xl bg-info-bg p-2 text-sm">
            {t('copy.preview', { n: preview.count, list: preview.numbers.slice(0, 30).join(', ') + (preview.numbers.length > 30 ? '…' : '') })}
            {preview.unknown.length ? ` ${t('copy.unknown', { list: preview.unknown.join(', ') })}` : ''}
          </p>
        ) : null}
        <DialogActions>
          <Button variant="primary" type="submit" disabled={run.pending || (!!preview && !preview.count)}>{preview ? t('copy.apply', { n: preview.count }) : t('copy.check')}</Button>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/** Phase selector + « Terminée » / « Rouvrir ». */
export function RoomLotBar({ roomId, number, lot, maxLot, livree, reasons, can }: {
  roomId: string; number: string; lot: number | null; maxLot: number;
  livree: { at: Date; by: string | null } | null; reasons: string[]; can: { editLot: boolean; deliver: boolean; reopen: boolean };
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<null | 'deliver' | 'reopen'>(null);
  const finish = useFinish(() => router.refresh());
  const reopen = useAction(reopenRoomAction, { success: t('lots.reopened'), toastError: true });
  const setLot = useAction(setLotAction, { success: t('common.saved'), toastError: true });
  if (livree) {
    return (
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-card border border-ok bg-ok-bg p-3 text-sm text-ok">
        ✓ {t('lots.roomDelivered', { d: fmtDate(livree.at, false), n: lot ?? '', who: livree.by || '—' })}
        {can.reopen ? <Button size="sm" onClick={() => setConfirm('reopen')}>{t('lots.reopen')}</Button> : null}
        <Confirm open={confirm === 'reopen'} onClose={() => setConfirm(null)} title={t('lots.reopen')} text={t('lots.reopenText', { n: number })} okLabel={t('lots.reopen')} danger={false}
          pending={reopen.pending} onConfirm={async () => { if (await reopen.run(roomId)) setConfirm(null); }} />
      </div>
    );
  }
  if (!can.editLot && !can.deliver) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3 rounded-card border border-line bg-card p-3">
      <label className="flex items-center gap-2 text-sm font-semibold">
        {t('lots.lot')}
        <Select className="min-h-9 w-auto py-1" disabled={!can.editLot || setLot.pending} defaultValue={lot ?? ''}
          onChange={(e) => setLot.run([roomId], e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t('lots.noLot')}</option>
          {Array.from({ length: Math.max(maxLot + 1, lot || 0, 1) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{t('lots.lotN', { n })}</option>)}
        </Select>
      </label>
      {can.deliver ? <Button size="sm" variant="primary" disabled={finish.pending} onClick={() => (reasons.length ? finish.start([roomId]) : setConfirm('deliver'))}>✓ {t('lots.deliver')}</Button> : null}
      <Confirm open={confirm === 'deliver'} onClose={() => setConfirm(null)} title={t('lots.deliverTitle', { n: number })} text={t('lots.deliverText', { n: number })} okLabel={t('lots.deliver')} danger={false}
        onConfirm={() => { setConfirm(null); finish.start([roomId]); }} />
      {finish.dialog}
    </div>
  );
}

export function InspectionForm({ roomId, firstTime }: { roomId: string; firstTime: boolean }) {
  const save = useAction((input: { kind: string; result: string; notes: string }) => inspectRoomAction(roomId, input), { success: t('room.inspected') });
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
      if (await save.run({ kind: f.kind, result: f.result, notes: f.notes })) form.reset();
    }}>
      <FormError error={save.error} />
      <Field label={t('room.kind')}><Select name="kind" defaultValue={firstTime ? 'initiale' : 'suivi'}>{INSPECTION_KINDS.map((k) => <option key={k} value={k}>{t(`inspectionKinds.${k}`)}</option>)}</Select></Field>
      <Field label={t('room.result')} required><Select name="result" required defaultValue=""><option value="">—</option>{INSPECTION_RESULTS.map((k) => <option key={k} value={k}>{t(`inspectionResults.${k}`)}</option>)}</Select></Field>
      <Field label={t('room.observations')}><Textarea name="notes" maxLength={4000} /></Field>
      <Button variant="primary" type="submit" disabled={save.pending}>{t('common.save')}</Button>
    </form>
  );
}
