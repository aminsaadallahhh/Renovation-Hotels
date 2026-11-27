'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Confirm } from '@/components/confirm';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, Empty, PageHead } from '@/components/ui/card';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Field, FormError, Input } from '@/components/ui/field';
import { StatusPill } from '@/components/ui/pill';
import { ROOM_STATUSES } from '@/domain/labels';
import { useMarks } from '@/features/rooms/marks';
import { RoomDialog, type ListsProp } from '@/features/rooms/room-dialog';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { cn, fmtDate } from '@/lib/utils';
import { createFloorAction, deleteFloorAction, updateFloorAction } from './actions';

type Floor = { id: string; name: string; level: number; rooms: number; inspected: number };
type Room = { id: string; number: string; floorId: string; status: string; livreeAt: Date | null; lot: number | null };

function FloorDialog({ floor, open, onClose }: { floor: Floor | null; open: boolean; onClose: () => void }) {
  const save = useAction((b: { level: string; name: string }) => (floor ? updateFloorAction(floor.id, b) : createFloorAction(b)), { success: t('common.saved') });
  return (
    <Dialog open={open} onClose={onClose} title={floor ? t('structure.editFloor') : t('structure.addFloor')}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        if (await save.run({ level: f.level, name: f.name })) onClose();
      }}>
        <FormError error={save.error} />
        <Field label={t('structure.level')} required><Input name="level" type="number" step={1} min={-10} max={200} inputMode="numeric" defaultValue={floor?.level} required /></Field>
        <Field label={t('structure.floorName')}><Input name="name" defaultValue={floor?.name} /></Field>
        <DialogActions><Button variant="primary" type="submit" disabled={save.pending}>{t('common.save')}</Button><Button onClick={onClose}>{t('common.cancel')}</Button></DialogActions>
      </form>
    </Dialog>
  );
}

export function StructureView({ floors, rooms, lists, admin, plans }: { floors: Floor[]; rooms: Room[]; lists: ListsProp; admin: boolean; plans?: React.ReactNode }) {
  const marks = useMarks();
  const [floorDlg, setFloorDlg] = useState<{ floor: Floor | null } | null>(null);
  const [roomDlg, setRoomDlg] = useState<string | null>(null);
  const [del, setDel] = useState<Floor | null>(null);
  const remove = useAction((f: Floor) => deleteFloorAction(f.id, f.rooms > 0), { success: (d) => t('structure.floorDeleted', { n: d.rooms }), toastError: true });

  return (
    <>
      <PageHead title={t('structure.title')} subtitle={t('rooms.count', { n: rooms.length })}>
        {admin ? (
          <>
            <ButtonLink href="/generer" variant="primary">{t('gen.title')}</ButtonLink>
            <Button size="sm" onClick={() => setFloorDlg({ floor: null })}>＋ {t('structure.addFloor')}</Button>
            <ButtonLink href="/import" size="sm">{t('structure.import')}</ButtonLink>
          </>
        ) : null}
      </PageHead>
      {plans}
      <div className="mb-4 flex flex-wrap gap-1.5">{ROOM_STATUSES.map((s) => <StatusPill key={s} status={s} />)}</div>
      {floors.length ? floors.map((f) => {
        const list = rooms.filter((r) => r.floorId === f.id);
        return (
          <Card key={f.id}>
            <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="mb-0">{f.name}</h3>
                <span className="text-sm text-ink-2">{t('rooms.count', { n: list.length })} · {t('dashboard.inspected')} {f.inspected}</span>
              </div>
              {admin ? (
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => setRoomDlg(f.id)}>＋ {t('structure.addRoom')}</Button>
                  <Button size="sm" onClick={() => setFloorDlg({ floor: f })} aria-label={t('structure.editFloor')}>✎</Button>
                  <Button size="sm" variant="danger" onClick={() => setDel(f)} aria-label={t('common.delete')}>🗑</Button>
                </div>
              ) : null}
            </header>
            <div className="flex flex-wrap gap-1.5">
              {list.length ? list.map((r) => (
                <Link key={r.id} href={`/chambres/${r.id}`} data-room={r.id} data-room-number={r.number}
                  title={marks.get(r.id) === 'fermee' ? t('rooms.closed') : r.livreeAt ? t('lots.deliveredOn', { d: fmtDate(r.livreeAt, false), n: r.lot }) : t(`roomStatuses.${r.status}`)}
                  className={cn(marks.get(r.id) === 'fermee' ? '[--st:var(--color-bad)] [--st-bg:var(--color-bad-bg)] text-bad' : `st-${r.livreeAt ? 'livree' : r.status}`, 'min-w-14 rounded-md border-2 border-[var(--st)] bg-[var(--st-bg)] px-2.5 py-1.5 text-center text-sm font-bold text-ink no-underline select-none hover:brightness-95')}>
                  {r.livreeAt ? '✓ ' : ''}{r.number}
                </Link>
              )) : <span className="text-sm text-ink-2">{t('common.none')}</span>}
            </div>
          </Card>
        );
      }) : <Empty>{t('structure.empty')}</Empty>}

      <FloorDialog open={!!floorDlg} floor={floorDlg?.floor ?? null} onClose={() => setFloorDlg(null)} />
      <RoomDialog open={!!roomDlg} onClose={() => setRoomDlg(null)} floors={floors} lists={lists} presetFloor={roomDlg ?? undefined} />
      <Confirm open={!!del} onClose={() => setDel(null)} title={t('structure.deleteFloor')} okLabel={t('common.delete')} pending={remove.pending}
        text={del ? (del.rooms ? t('structure.deleteFloorRooms', { name: del.name, n: del.rooms }) : t('structure.deleteFloorText', { name: del.name })) : ''}
        onConfirm={async () => { if (del && (await remove.run(del))) setDel(null); }} />
    </>
  );
}
