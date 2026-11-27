'use server';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { act, req, str } from '@/server/action';
import { log } from '@/server/audit';
import { actionCtx } from '@/server/context';
import { rooms, settings } from '@/server/db/schema';
import { bad } from '@/server/errors';
import { account, callScript, config, headers, SHEET_KEYS, syncProject } from '@/server/sheet-sync';
import { getSetting, setSetting } from '@/server/settings';

export async function saveSheetSettingsAction(input: { link?: string; url?: string; token?: string; appUrl?: string; enabled?: boolean }) {
  return act(async () => {
    const ctx = await actionCtx('manage_project');
    const pid = ctx.project.id;
    const url = str(input.url, { max: 300, field: 'Adresse du script' });
    if (url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) throw bad('Adresse du script : elle doit commencer par https://script.google.com/');
    const link = str(input.link, { max: 300, field: 'Lien de la Google Sheet' });
    if (link && !/^https:\/\/docs\.google\.com\/spreadsheets\//.test(link)) throw bad('Lien de la Google Sheet invalide');
    if (!(await getSetting(ctx.db, pid, 'sheet_id'))) await setSetting(ctx.db, pid, 'sheet_url', url);
    if (input.token) await setSetting(ctx.db, pid, 'sheet_token', str(input.token, { max: 200, field: 'Code secret' }));
    await setSetting(ctx.db, pid, 'sheet_link', link);
    if (input.appUrl) await setSetting(ctx.db, pid, 'app_url', str(input.appUrl, { max: 200, field: 'Adresse de l’application' }));
    await setSetting(ctx.db, pid, 'sheet_enabled', input.enabled ? '1' : '0');
    await log(ctx.db, ctx, 'update', 'sheet', null, null, { url, link, enabled: !!input.enabled });
    return true;
  });
}

export async function testSheetAction() {
  return act(async () => {
    const ctx = await actionCtx('manage_project', { write: false });
    const cfg = await config(ctx.db, ctx.project.id);
    try { return (await callScript(cfg, { action: 'ping' })) as { title?: string; rows?: number }; }
    catch (e) { throw bad(`La Google Sheet ne répond pas : ${(e as Error).message}`); }
  }, { revalidate: false });
}

export async function syncNowAction() {
  return act(async () => {
    const ctx = await actionCtx('manage_project');
    const st = await syncProject(ctx.db, ctx.project, { force: true });
    if (!st) throw bad('Synchronisation désactivée ou pas encore configurée');
    if (!st.ok) throw bad(`Synchronisation impossible : ${st.error}`);
    return st;
  });
}

/** The Code.gs script with a fresh secret code, to paste in script.google.com on the manager's Gmail. */
export async function googleScriptAction() {
  return act(async () => {
    const ctx = await actionCtx('manage_project', { write: false });
    let token = await getSetting(ctx.db, null, 'google_pending_token');
    if (!token) { token = crypto.randomBytes(24).toString('base64url'); await setSetting(ctx.db, null, 'google_pending_token', token); }
    const code = (await fs.readFile(path.join(process.cwd(), 'google-sheet', 'Code.gs'), 'utf8'))
      .replace(/^var TOKEN = '[^']*';/m, `var TOKEN = '${token}';`)
      .replace(/^var SHEET_ID = '[^']*';/m, "var SHEET_ID = 'REMPLACER_PAR_ID_DE_LA_SHEET';");
    return { code };
  }, { revalidate: false });
}

export async function connectGoogleAction(input: { url: string; gmail?: string; template?: string }) {
  return act(async () => {
    const ctx = await actionCtx('manage_project', { write: false });
    const url = req(input.url, { max: 300, field: 'URL de l’application Web' });
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+\/exec$/.test(url)) throw bad('Collez l’URL de l’application Web : elle commence par https://script.google.com/ et finit par /exec');
    const gmail = str(input.gmail, { max: 120, field: 'Gmail' });
    const tplLink = str(input.template, { max: 300, field: 'Lien de la Sheet modèle' });
    const tplId = tplLink ? (tplLink.match(/\/spreadsheets\/d\/([\w-]{20,})/) || [])[1] : null;
    if (tplLink && !tplId) throw bad('Lien de la Sheet modèle : collez le lien complet (https://docs.google.com/spreadsheets/d/…)');
    const token = await getSetting(ctx.db, null, 'google_pending_token');
    if (!token) throw bad('Copiez d’abord le script (étape 2)');
    try { await callScript({ url, token }, { action: 'ping' }); }
    catch (e) { throw bad(`Le script ne répond pas : ${(e as Error).message}. Vérifiez qu’il est bien déployé en « Application Web », accès « Tout le monde ».`); }
    await ctx.db.transaction(async (tx) => {
      // New Google account: no hotel stays linked (each one recreates its Sheet with the button).
      for (const k of SHEET_KEYS) await tx.delete(settings).where(eq(settings.key, k));
      await setSetting(tx, null, 'google_url', url); await setSetting(tx, null, 'google_token', token);
      await setSetting(tx, null, 'google_account', gmail || ''); await setSetting(tx, null, 'google_template_id', tplId || null);
      await tx.delete(settings).where(eq(settings.key, 'google_pending_token'));
    });
    await log(ctx.db, ctx, 'update', 'google_account', null, null, { gmail, url });
    return true;
  });
}

export async function createSheetAction() {
  return act(async () => {
    const ctx = await actionCtx('manage_project');
    const { db, project: p } = ctx;
    const cfg = await config(db, p.id);
    if (cfg.url && cfg.token) throw bad('Cet hôtel a déjà sa Google Sheet');
    const acc = await account(db);
    if (!acc.url || !acc.token) throw bad('Connectez d’abord un compte Google (bouton « Changer de compte Google »)');
    // Template: the last Sheet created by the script (else the script's own Sheet, else a blank one).
    const [tpl] = await db.select({ value: settings.value }).from(settings).where(and(eq(settings.key, 'sheet_id'), isNotNull(settings.value))).orderBy(desc(settings.updatedAt)).limit(1);
    let res: { id: string; url: string; name: string; from?: string };
    try {
      res = await callScript({ url: acc.url, token: acc.token }, { action: 'create', name: `Audit chambres — ${p.hotelName}`, templateId: tpl?.value || '',
        sharedTemplateId: (await getSetting(db, null, 'google_template_id')) || '', headers: headers(p.hotelName) }) as typeof res;
    } catch (e) {
      throw bad(/Action inconnue/.test((e as Error).message) ? 'Le script Google est une ancienne version : utilisez « Changer de compte Google » pour installer la nouvelle' : `Création impossible : ${(e as Error).message}`);
    }
    await db.transaction(async (tx) => {
      for (const k of ['sheet_url', 'sheet_token', 'sheet_status', 'sheet_last_pull']) await tx.delete(settings).where(and(eq(settings.projectId, p.id), eq(settings.key, k)));
      await setSetting(tx, p.id, 'sheet_id', res.id); await setSetting(tx, p.id, 'sheet_link', res.url); await setSetting(tx, p.id, 'sheet_enabled', '1');
      await tx.update(rooms).set({ sheetDirty: true }).where(eq(rooms.projectId, p.id));
    });
    await log(db, ctx, 'create', 'google_sheet', res.id, null, { name: res.name, from: res.from });
    return { name: res.name, url: res.url };
  });
}
