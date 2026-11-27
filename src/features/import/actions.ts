'use server';
import { mapHeaders } from '@/domain/labels';
import { act } from '@/server/action';
import { actionCtx } from '@/server/context';
import { bad } from '@/server/errors';
import { applyHebergement, storedHebergement } from '@/server/hebergement';
import { analyseImport, commitRooms, generatedRows, summarize, type GenerateInput, type ImportRow } from '@/server/imports';
import { lotNumber } from '@/server/rooms';
import { readSheet } from '@/server/xlsx';

export async function generatePreviewAction(input: GenerateInput) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const rows = await analyseImport(ctx.db, ctx.project.id, await generatedRows(ctx.db, ctx.project.id, input));
    return { rows, summary: summarize(rows) };
  }, { revalidate: false });
}

/** Excel / CSV file: a preview shows every line and its errors before anything is saved. */
export async function importPreviewAction(form: FormData) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) throw bad('Fichier vide');
    if (file.size > 15 * 1024 * 1024) throw bad('Fichier trop volumineux');
    let table: string[][];
    try { table = readSheet(Buffer.from(await file.arrayBuffer()), file.name); } catch (e) { throw bad((e as Error).message); }
    table = table.filter((row) => row.some((c) => String(c).trim() !== ''));
    if (table.length < 2) throw bad('Le fichier ne contient aucune chambre');
    const map = mapHeaders(table[0]);
    if (map.number === undefined || map.floor === undefined) throw bad('Colonnes « Étage » et « Numéro » introuvables sur la première ligne du fichier');
    const at = (row: string[], k: keyof typeof map) => (map[k] !== undefined ? row[map[k]!] : '');
    const rows: ImportRow[] = table.slice(1).map((row, i) => ({ line: i + 2, floor: at(row, 'floor'), number: at(row, 'number'), type: at(row, 'type'),
      priority: at(row, 'priority'), notes: at(row, 'notes'), block: at(row, 'block') }));
    const analysed = await analyseImport(ctx.db, ctx.project.id, rows);
    return { rows: analysed, summary: summarize(analysed) };
  }, { revalidate: false });
}

export async function commitRoomsAction(input: { rows: ImportRow[]; lot?: number | string | null }) {
  return act(async () => {
    const ctx = await actionCtx('manage_structure');
    if (!Array.isArray(input.rows) || !input.rows.length) throw bad('Aucune chambre à importer');
    if (input.rows.length > 5000) throw bad('5000 chambres maximum par import');
    const lot = input.lot === undefined || input.lot === null || input.lot === '' ? null : lotNumber(input.lot);
    return ctx.db.transaction(async (tx) => {
      const out = await commitRooms(tx, ctx, input.rows.map((r, i) => ({ ...r, line: r.line || i + 2 })), lot);
      // New rooms found in the last housekeeping file are filled straight away (type, view, PMR, block, dimensions).
      let filled = 0;
      const heb = await storedHebergement(tx, ctx.project.id);
      if (heb && out.ids.length) {
        try { filled = (await applyHebergement(tx, ctx, heb.buf, heb.name, { ids: new Set(out.ids) })).updated; } catch { /* unreadable file: rooms stay to fill */ }
      }
      return { created: out.created, floorsCreated: out.floorsCreated, filled, hebergementFile: heb ? heb.name : null };
    });
  });
}
