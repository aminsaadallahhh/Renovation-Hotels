'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, Note, PageHead } from '@/components/ui/card';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Check, Field, FormError, Input, Select } from '@/components/ui/field';
import { Pill } from '@/components/ui/pill';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { genPassword } from '@/lib/utils';
import type { UserRow } from './queries';
import { createUserAction, resetPasswordAction, updateUserAction, type UserInput } from './actions';

type Opt = { id: string; name: string };

function UserDialog({ user, open, onClose, roles, floors, hotels, tradeList, currentHotel }: {
  user: UserRow | null; open: boolean; onClose: () => void; roles: string[]; floors: Opt[]; hotels: Opt[]; tradeList: { code: string; label: string }[]; currentHotel: string;
}) {
  const [role, setRole] = useState(user?.role ?? 'ouvrier');
  const [allZones, setAllZones] = useState(user ? user.zones === null : true);
  const [password, setPassword] = useState(() => genPassword());
  const [created, setCreated] = useState<string | null>(null);
  const save = useAction((b: UserInput) => (user ? updateUserAction(user.id, b) : createUserAction(b)), { success: user ? t('common.saved') : undefined });
  if (created) {
    return (
      <Dialog open={open} onClose={onClose} title={t('users.add')}>
        <Note tone="ok">{t('users.created')}</Note>
        <p className="text-lg"><b>{created}</b> · <code className="rounded bg-sunken px-2 py-1">{password}</code></p>
        <DialogActions><Button variant="primary" onClick={onClose}>{t('common.close')}</Button></DialogActions>
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onClose={onClose} title={user ? t('users.edit') : t('users.add')} wide>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const f = Object.fromEntries(fd) as Record<string, string>;
        const body: UserInput = {
          name: f.name, phone: f.phone, email: f.email, role, password: user ? undefined : password,
          active: user ? f.active === '1' : undefined,
          zones: role === 'chef_chantier' && !allZones ? fd.getAll('zones').map(String) : null,
          projects: fd.getAll('projects').map(String), trade_code: f.trade_code, company: f.company, worker_status: f.worker_status,
        };
        const out = await save.run(body);
        if (out) { if (user) onClose(); else setCreated(`${f.name} — ${f.phone}`); }
      }}>
        <FormError error={save.error} />
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label={t('users.name')} required><Input name="name" defaultValue={user?.name} required maxLength={100} /></Field>
          <Field label={t('users.phone')} required><Input name="phone" type="tel" inputMode="tel" defaultValue={user?.phone} required /></Field>
          <Field label={t('users.email')}><Input name="email" type="email" defaultValue={user?.email ?? ''} /></Field>
          <Field label={t('users.role')} required>
            <Select value={role} onChange={(e) => setRole(e.target.value)}>{roles.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}</Select>
          </Field>
        </div>
        {!user ? (
          <Field label={t('users.password')} required>
            <span className="flex gap-2"><Input value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required /><Button onClick={() => setPassword(genPassword())}>{t('users.generate')}</Button></span>
          </Field>
        ) : (
          <Field label={t('users.active')}><Select name="active" defaultValue={user.active ? '1' : '0'}><option value="1">{t('users.active')}</option><option value="0">{t('users.inactive')}</option></Select></Field>
        )}
        {role === 'ouvrier' ? (
          <fieldset className="mb-3 rounded-xl border border-line p-3">
            <legend className="px-1 text-sm font-semibold">{t('users.workerInfo')}</legend>
            <div className="grid gap-x-3 sm:grid-cols-3">
              <Field label={t('users.trade')} required><Select name="trade_code" defaultValue={user?.tradeCode ?? ''} required><option value="">—</option>{tradeList.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</Select></Field>
              <Field label={t('users.company')}><Input name="company" defaultValue={user?.company ?? ''} maxLength={120} /></Field>
              <Field label={t('users.workerStatus')}><Select name="worker_status" defaultValue={user?.workerStatus ?? 'salarie'}><option value="salarie">{t('users.salarie')}</option><option value="sous_traitant">{t('users.sousTraitant')}</option></Select></Field>
            </div>
          </fieldset>
        ) : null}
        {role === 'chef_chantier' ? (
          <fieldset className="mb-3 rounded-xl border border-line p-3">
            <legend className="px-1 text-sm font-semibold">{t('users.zones')}</legend>
            <Check label={t('users.allZones')} checked={allZones} onChange={(e) => setAllZones(e.target.checked)} />
            {!allZones ? <div className="grid gap-x-3 sm:grid-cols-3">{floors.map((f) => <Check key={f.id} name="zones" value={f.id} defaultChecked={user?.zones?.includes(f.id)} label={f.name} className="mb-1.5" />)}</div> : null}
          </fieldset>
        ) : null}
        {hotels.length > 1 && role !== 'admin' ? (
          <fieldset className="mb-3 rounded-xl border border-line p-3">
            <legend className="px-1 text-sm font-semibold">{t('hotels.access')}</legend>
            {hotels.map((h) => <Check key={h.id} name="projects" value={h.id} defaultChecked={user ? user.projects.includes(h.id) : h.id === currentHotel} label={h.name} className="mb-1.5" />)}
          </fieldset>
        ) : null}
        <DialogActions><Button variant="primary" type="submit" disabled={save.pending}>{t('common.save')}</Button><Button onClick={onClose}>{t('common.cancel')}</Button></DialogActions>
      </form>
    </Dialog>
  );
}

function ResetDialog({ user, onClose }: { user: UserRow | null; onClose: () => void }) {
  const [password] = useState(() => genPassword());
  const run = useAction(resetPasswordAction, { success: t('common.saved') });
  return (
    <Dialog open={!!user} onClose={onClose} title={t('users.reset')}>
      {user ? (
        <>
          <p>{t('users.resetText', { name: user.name })}</p>
          <p className="text-lg"><code className="rounded bg-sunken px-2 py-1">{password}</code></p>
          <FormError error={run.error} />
          <DialogActions><Button variant="primary" disabled={run.pending} onClick={async () => { if (await run.run(user.id, password)) onClose(); }}>{t('common.confirm')}</Button><Button onClick={onClose}>{t('common.cancel')}</Button></DialogActions>
        </>
      ) : null}
    </Dialog>
  );
}

export function UsersView({ users, all, hotelName, roles, floors, hotels, tradeList, currentHotel, openAdd }: {
  users: UserRow[]; all: boolean; hotelName: string; roles: string[]; floors: Opt[]; hotels: Opt[]; tradeList: { code: string; label: string }[]; currentHotel: string; openAdd: boolean;
}) {
  const [dlg, setDlg] = useState<{ user: UserRow | null; key: number } | null>(openAdd ? { user: null, key: 0 } : null);
  const [reset, setReset] = useState<UserRow | null>(null);
  return (
    <>
      <PageHead title={t('users.title')} subtitle={all ? t('users.allHotels') : t('users.thisHotel', { h: hotelName })}>
        <ButtonLink href={all ? '/utilisateurs' : '/utilisateurs?tous=1'}>{all ? t('users.showThis') : t('users.showAll')}</ButtonLink>
        <Button variant="primary" onClick={() => setDlg({ user: null, key: Date.now() })}>＋ {t('users.add')}</Button>
      </PageHead>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-sunken text-left text-xs text-ink-2"><tr><th className="p-2.5">{t('users.name')}</th><th className="p-2.5">{t('users.phone')}</th><th className="p-2.5">{t('users.role')}</th><th className="p-2.5" /><th className="p-2.5" /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={`border-t border-line-2 ${u.active ? '' : 'opacity-60'}`}>
                <td className="p-2.5"><b>{u.name}</b>{u.role === 'ouvrier' && u.tradeLabel ? <div className="text-xs text-ink-2">{u.tradeLabel}{u.company ? ` · ${u.company}` : ''}</div> : null}</td>
                <td className="p-2.5">{u.phone}</td>
                <td className="p-2.5"><Pill tone={u.role === 'admin' ? 'purple' : u.role === 'chef_chantier' ? 'info' : u.role === 'ouvrier' ? 'accent' : 'grey'}>{t(`roles.${u.role}`)}</Pill></td>
                <td className="p-2.5">{!u.active ? <Pill tone="bad">{t('users.inactive')}</Pill> : u.mustChangePassword ? <Pill tone="warn">{t('users.mustChange')}</Pill> : null}</td>
                <td className="p-2.5 text-right whitespace-nowrap">
                  {u.role === 'ouvrier' ? <Link href={`/rapports/ouvrier/${u.id}`} className="mr-3 text-sm">{t('reports.short')}</Link> : null}
                  <Button size="sm" onClick={() => setDlg({ user: u, key: Date.now() })}>✎</Button>{' '}
                  <Button size="sm" onClick={() => setReset(u)}>🔑</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {dlg ? <UserDialog key={dlg.key} open user={dlg.user} onClose={() => setDlg(null)} roles={roles} floors={floors} hotels={hotels} tradeList={tradeList} currentHotel={currentHotel} /> : null}
      <ResetDialog key={reset?.id} user={reset} onClose={() => setReset(null)} />
    </>
  );
}
