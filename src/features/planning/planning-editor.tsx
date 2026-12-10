'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Field, FormError, Input } from '@/components/ui/field';
import { phaseName } from '@/features/client/ui';
import { useAction } from '@/lib/use-action';
import { saveLotDatesAction } from './actions';
import { Gantt, fmtShort, type GanttRow } from './gantt';

/** Planning page of the management interface: the Gantt, and a click on a lot sets its dates. */
export function PlanningEditor({ rows, deadline, canEdit }: { rows: GanttRow[]; deadline: string | null; canEdit: boolean }) {
  const [edit, setEdit] = useState<GanttRow | null>(null);
  const { run, pending, error, setError } = useAction(saveLotDatesAction, { success: 'Planning enregistré' });
  const close = () => { setEdit(null); setError(null); };
  return (
    <>
      <Gantt rows={rows} deadline={deadline} showEmpty={canEdit} onEdit={canEdit ? setEdit : undefined} />
      <Dialog open={!!edit} onClose={close} title={edit ? `${edit.label} · ${phaseName(edit.phase)}` : ''}>
        {edit ? (
          <form onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const ok = await run({ phase: edit.phase, code: edit.code, start: String(f.get('start') || '') || null, end: String(f.get('end') || '') || null });
            if (ok) close();
          }}>
            <FormError error={error} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Début" required><Input type="date" name="start" defaultValue={edit.start ?? ''} required /></Field>
              <Field label="Fin" required hint={deadline ? `Fin des travaux : ${fmtShort(deadline)}` : undefined}><Input type="date" name="end" defaultValue={edit.end ?? ''} max={deadline ?? undefined} required /></Field>
            </div>
            <DialogActions>
              <Button variant="primary" type="submit" disabled={pending}>Enregistrer</Button>
              {edit.start ? <Button variant="danger" disabled={pending} onClick={async () => { if (await run({ phase: edit.phase, code: edit.code, start: null, end: null })) close(); }}>Retirer du planning</Button> : null}
              <Button onClick={close}>Annuler</Button>
            </DialogActions>
          </form>
        ) : null}
      </Dialog>
    </>
  );
}
