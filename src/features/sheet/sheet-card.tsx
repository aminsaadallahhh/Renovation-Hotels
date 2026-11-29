'use client';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Confirm } from '@/components/confirm';
import { Button } from '@/components/ui/button';
import { Card, CardHead, Note } from '@/components/ui/card';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { Check, Field, FormError, Input, Textarea } from '@/components/ui/field';
import { t } from '@/lib/i18n';
import { useAction } from '@/lib/use-action';
import { fmtDate } from '@/lib/utils';
import type { SyncStatus } from '@/server/sheet-sync';
import { connectGoogleAction, createSheetAction, googleScriptAction, saveSheetSettingsAction, syncNowAction, testSheetAction } from './actions';

export type SheetInfo = {
  account: { configured: boolean; gmail: string }; sheetId: string | null; configured: boolean; enabled: boolean;
  url: string; link: string; appUrl: string; hasToken: boolean; status: SyncStatus | null; pending: number;
};

export function SheetCard({ s, hotel }: { s: SheetInfo; hotel: string }) {
  const [change, setChange] = useState(false);
  const save = useAction(saveSheetSettingsAction, { success: t('common.saved') });
  const sync = useAction(syncNowAction, { success: (r) => t('sheet.synced', { p: r.pushed || 0, u: (r.updated || 0) + (r.created || 0) }), toastError: true });
  const create = useAction(createSheetAction, { success: (r) => t('sheet.created', { name: r.name }), toastError: true });
  const st = s.status;
  const state: [string, string] = !s.configured ? ['', t('sheet.notConfigured')] : !s.enabled ? ['', t('sheet.disabled')]
    : st && !st.ok ? ['bad', t('sheet.error', { e: st.error })] : st ? ['ok', t('sheet.ok', { d: fmtDate(st.lastOk || st.at) })] : ['', t('sheet.waiting')];
  return (
    <Card>
      <CardHead title={`🔗 ${t('sheet.title')}`}>{s.link ? <a href={s.link} target="_blank" rel="noopener" className="text-sm">{t('sheet.open')} ↗</a> : null}</CardHead>
      <p className="text-sm text-ink-2">{t('sheet.intro')}</p>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sunken p-2 text-sm">
        <span>{t('sheet.account')} : <b>{s.account.gmail || (s.account.configured ? t('sheet.accountOn') : t('sheet.accountNone'))}</b></span>
        <Button size="sm" onClick={() => setChange(true)}>{t('sheet.change')}</Button>
      </div>
      {s.configured ? (
        <>
          <Note tone={state[0] === 'bad' ? 'bad' : state[0] === 'ok' ? 'ok' : 'info'}>
            <b>{state[1]}</b> · {t('sheet.pending', { n: s.pending })}{st?.warnings?.length ? ` · ${t('sheet.warnings', { n: st.warnings.length })}` : ''}
          </Note>
          {st?.warnings?.length ? <details className="mb-3 text-sm"><summary>{t('sheet.warnings', { n: st.warnings.length })}</summary><ul className="list-disc pl-5">{st.warnings.map((w) => <li key={w}>{w}</li>)}</ul></details> : null}
          <div className="flex flex-wrap gap-2">
            <Button onClick={async () => { const r = await testSheetAction(); if (r.ok) toast.success(t('sheet.testOk', { title: r.data.title, n: r.data.rows })); else toast.error(r.error); }}>{t('sheet.test')}</Button>
            <Button disabled={sync.pending} onClick={() => sync.run()}>⟳ {t('sheet.syncNow')}</Button>
          </div>
        </>
      ) : s.account.configured ? (
        <div>
          <Button variant="primary" disabled={create.pending} onClick={() => create.run()}>{create.pending ? t('sheet.creating') : `＋ ${t('sheet.create')}`}</Button>
          <p className="mt-2 text-sm text-ink-2">{t('sheet.createNote', { h: hotel })}</p>
        </div>
      ) : <Note tone="warn">{t('sheet.needAccount')}</Note>}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold">{t('sheet.advanced')}</summary>
        <form className="mt-3" onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          save.run({ link: f.link, url: s.sheetId ? s.url : f.url, token: f.token, appUrl: f.appUrl, enabled: !!f.enabled });
        }}>
          <FormError error={save.error} />
          <Field label={t('sheet.link')}><Input name="link" defaultValue={s.link} placeholder="https://docs.google.com/spreadsheets/d/…" /></Field>
          {s.sheetId ? null : (
            <>
              <Field label={t('sheet.url')}><Input name="url" defaultValue={s.url} placeholder="https://script.google.com/macros/s/…/exec" /></Field>
              <Field label={t('sheet.token')}><Input name="token" type="password" autoComplete="off" placeholder={s.hasToken ? t('sheet.tokenKept') : ''} /></Field>
            </>
          )}
          <Field label={t('sheet.appUrl')}><Input name="appUrl" defaultValue={s.appUrl} /></Field>
          <Check name="enabled" value="1" defaultChecked={s.enabled} label={t('sheet.enabled')} />
          <Button variant="primary" type="submit" disabled={save.pending}>{t('common.save')}</Button>
        </form>
      </details>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm text-ink-2">
        <span>Sauvegarde : la base Neon garde un historique (restauration à un instant donné). Export complet des données :</span>
        <a href="/api/export" className="rounded-xl border border-line px-3 py-1.5 font-semibold text-ink no-underline hover:bg-hover" download>⬇ {t('sheet.exportFull')}</a>
      </div>
      {change ? <GoogleAccountDialog lastLink={s.link} onClose={() => setChange(false)} /> : null}
    </Card>
  );
}

/** Change of Google account: the person in charge installs the script on THEIR Gmail. */
function GoogleAccountDialog({ lastLink, onClose }: { lastLink: string; onClose: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Record<string, string> | null>(null);
  const connect = useAction(connectGoogleAction, { success: t('sheet.connected') });
  useEffect(() => { googleScriptAction().then((r) => (r.ok ? setCode(r.data.code) : toast.error(r.error))); }, []);
  return (
    <Dialog open onClose={onClose} title={t('sheet.change')} wide>
      <p className="text-sm text-ink-2">{t('sheet.chIntro')}</p>
      <ol className="mb-3 list-decimal space-y-2 pl-5 text-sm">
        <li>{t('sheet.ch1')} <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com ↗</a></li>
        <li>{t('sheet.ch2')}
          <div className="my-1"><Button size="sm" onClick={async () => { try { await navigator.clipboard.writeText(code || ''); toast.success(t('sheet.copied')); } catch { /* copy by hand */ } }}>📋 {t('sheet.copyScript')}</Button></div>
          <Textarea readOnly rows={3} value={code ?? '…'} className="font-mono text-xs" />
        </li>
        <li>{t('sheet.ch3')}</li>
        <li>{t('sheet.ch4')}</li>
      </ol>
      <form onSubmit={(e) => { e.preventDefault(); setConfirm(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>); }}>
        <FormError error={connect.error} />
        <Field label={t('sheet.gmail')}><Input name="gmail" type="email" placeholder="architecte@gmail.com" /></Field>
        <Field label={t('sheet.template')} hint={t('sheet.templateHelp')}><Input name="template" defaultValue={lastLink} placeholder="https://docs.google.com/spreadsheets/d/…" /></Field>
        <Field label={t('sheet.execUrl')} required><Input name="url" required placeholder="https://script.google.com/macros/s/…/exec" /></Field>
        <Note tone="warn">{t('sheet.chWarn')}</Note>
        <DialogActions><Button variant="primary" type="submit" disabled={connect.pending}>{t('sheet.connect')}</Button><Button onClick={onClose}>{t('common.cancel')}</Button></DialogActions>
      </form>
      <Confirm open={!!confirm} onClose={() => setConfirm(null)} title={t('sheet.change')} text={t('sheet.chWarn')} okLabel={t('sheet.connect')} danger={false}
        onConfirm={async () => { const f = confirm!; setConfirm(null); if (await connect.run({ url: f.url, gmail: f.gmail, template: f.template })) onClose(); }} />
    </Dialog>
  );
}
