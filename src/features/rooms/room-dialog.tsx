'use client';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Check, Field, FormError, Input, Select, Textarea } from '@/components/ui/field';
import { PRIORITIES, VUE_OPTIONS } from '@/domain/labels';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { createRoomAction, updateRoomAction } from './actions';

export type ListsProp = {
  types: { code: string; label: string; active: boolean }[];
  blocks: { code: string; label: string; phase: string; active: boolean }[];
};
export type EditableRoom = {
  id: string; number: string; floorId: string; type: string; blockCode: string | null; priority: string; notes: string | null;
  clientVisible: boolean; vue: string | null; pmr: boolean;
};

export function RoomDialog({ open, onClose, room, floors, lists, presetFloor }: {
  open: boolean; onClose: () => void; room?: EditableRoom | null; floors: { id: string; name: string }[]; lists: ListsProp; presetFloor?: string;
}) {
  const router = useRouter();
  const save = useAction((body: Parameters<typeof createRoomAction>[0]) => (room ? updateRoomAction(room.id, body) : createRoomAction(body)),
    { success: t('common.saved') });
  const types = lists.types.filter((x) => x.active || x.code === room?.type);
  return (
    <Dialog open={open} onClose={onClose} title={room ? t('room.edit') : t('rooms.add')}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        const out = await save.run({ number: f.number, floor_id: f.floor_id, type: f.type, block_code: f.block_code, priority: f.priority, vue: f.vue,
          notes: f.notes, pmr: !!f.pmr, client_visible: room ? room.clientVisible : false });
        if (out) { onClose(); if (!room) router.push(`/chambres/${out.id}`); }
      }}>
        <FormError error={save.error} />
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label={t('rooms.number')} required><Input name="number" defaultValue={room?.number} maxLength={20} required /></Field>
          <Field label={t('rooms.floor')} required>
            <Select name="floor_id" defaultValue={room?.floorId ?? presetFloor} required>
              {floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
          </Field>
          <Field label={t('rooms.type')}>
            <Select name="type" defaultValue={room?.type ?? 'standard'}>{types.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</Select>
          </Field>
          <Field label={t('rooms.block')}>
            <Select name="block_code" defaultValue={room?.blockCode ?? ''}>
              <option value="">—</option>
              {lists.blocks.filter((b) => b.active).map((b) => <option key={b.code} value={b.code}>{b.label} · {b.phase}</option>)}
            </Select>
          </Field>
          <Field label={t('rooms.priority')}>
            <Select name="priority" defaultValue={room?.priority ?? 'moyenne'}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`priorities.${p}`)}</option>)}</Select>
          </Field>
          <Field label={t('rooms.vue')}>
            <Select name="vue" defaultValue={room?.vue ?? ''}><option value="">—</option>{VUE_OPTIONS.map((v) => <option key={v}>{v}</option>)}</Select>
          </Field>
        </div>
        <Check name="pmr" value="1" defaultChecked={!!room?.pmr} label={t('rooms.pmr')} />
        <Field label={t('rooms.notes')}><Textarea name="notes" defaultValue={room?.notes ?? ''} maxLength={2000} /></Field>
        <DialogActions>
          <Button variant="primary" type="submit" disabled={save.pending}>{t('common.save')}</Button>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
