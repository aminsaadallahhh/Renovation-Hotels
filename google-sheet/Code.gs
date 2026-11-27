/**
 * Lien entre la Google Sheet « Audit chambres » et l'application Rénovation hôtel.
 * À coller dans Extensions → Apps Script de la Sheet, puis déployer en « Application Web ».
 *
 * L'application envoie ses chambres (action « push ») et lit les lignes modifiées dans la Sheet
 * (action « pull »). Chaque ligne est retrouvée par l'ID application (colonne AO), sinon par le n° de chambre.
 * La colonne AN « Modifié le » est remplie automatiquement à chaque modification à la main.
 *
 * Plusieurs hôtels : l'application peut demander une nouvelle Sheet (action « create ») ; chaque demande
 * précise ensuite la Sheet de l'hôtel (sheetId). Le script peut aussi être un projet seul sur script.google.com.
 */
var TOKEN = 'REMPLACER_PAR_LE_CODE_SECRET';
var SHEET_ID = 'REMPLACER_PAR_ID_DE_LA_SHEET'; // l'identifiant dans le lien : docs.google.com/spreadsheets/d/<ID>/edit
var SHEET_NAME = 'Audit chambres';
var FIRST_ROW = 3;      // lignes 1 et 2 : titres
var NCOL = 41;          // A à AO
var COL_PHASE = 4, COL_SURFACE = 6, COL_MODIFIED = 40, COL_APP_ID = 41;

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out_({ error: 'Requête illisible' }); }
  return handle_(body);
}

function doGet(e) {
  return handle_({ token: e.parameter.token, action: 'ping' });
}

function handle_(p) {
  if (!p || p.token !== TOKEN) return out_({ error: 'Code secret incorrect' });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return out_({ error: 'Google Sheet occupée par un envoi précédent — nouvel essai automatique' });
  try {
    if (p.action === 'create') return out_(create_(p));
    var book = book_(p.sheetId);
    if (!book) {
      if (p.action === 'ping') return out_({ ok: true, title: null, rows: 0 }); // compte Google relié, pas encore de Sheet
      return out_({ error: 'Aucune Google Sheet reliée à cet hôtel : cliquez « Créer la Google Sheet » dans l’application' });
    }
    var sheet = book.getSheetByName(SHEET_NAME);
    if (!sheet) return out_({ error: 'Onglet « ' + SHEET_NAME + ' » introuvable' });
    ensureHeaders_(sheet);
    if (p.action === 'ping') return out_({ ok: true, title: book.getName(), rows: dataRows_(sheet).length });
    if (p.action === 'pull') { sortRows_(sheet); return out_({ ok: true, now: new Date().toISOString(), rows: pull_(sheet) }); }
    if (p.action === 'push') { var res = push_(sheet, p.rows || [], p.remove || []); sortRows_(sheet); return out_(res); }
    return out_({ error: 'Action inconnue' });
  } catch (err) {
    return out_({ error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// Plusieurs hôtels : chaque hôtel a sa Sheet. Le script n'ouvre que sa Sheet d'origine (SHEET_ID)
// et les Sheets qu'il a créées lui-même (liste gardée dans les propriétés du script).
function legacyId_() { return SHEET_ID && SHEET_ID.indexOf('REMPLACER') !== 0 ? SHEET_ID : ''; }
function created_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('sheets') || '[]'); } catch (e) { return []; }
}
function allowed_(id) { return !!id && (id === legacyId_() || created_().indexOf(id) >= 0); }

function book_(sheetId) {
  if (sheetId) {
    if (!allowed_(sheetId)) throw new Error('Cette Google Sheet n’a pas été créée par ce script');
    return SpreadsheetApp.openById(sheetId);
  }
  if (legacyId_()) return SpreadsheetApp.openById(legacyId_());
  return SpreadsheetApp.getActive(); // null quand le script n'est rattaché à aucune Sheet
}

// Nouvelle Sheet pour un hôtel : copie d'une Sheet modèle (mêmes onglets, formules, couleurs) vidée de ses chambres,
// ou, si aucun modèle n'est accessible (nouveau compte Google), une Sheet neuve avec les mêmes colonnes.
function create_(p) {
  var name = String(p.name || 'Audit chambres').slice(0, 150), tpl = null, from = 'vierge', book, i;
  // Modèle : une Sheet de ce script, ou une Sheet partagée avec ce Gmail (sharedTemplateId, seulement lue puis copiée).
  var candidates = [p.templateId, p.sharedTemplateId, legacyId_()];
  for (i = 0; i < candidates.length && !tpl; i++) {
    if (!candidates[i] || (!allowed_(candidates[i]) && candidates[i] !== p.sharedTemplateId)) continue;
    try { tpl = SpreadsheetApp.openById(candidates[i]); if (!tpl.getSheetByName(SHEET_NAME)) tpl = null; } catch (e) { tpl = null; }
  }
  if (tpl) {
    book = tpl.copy(name); from = 'copie';
    clearRooms_(book.getSheetByName(SHEET_NAME));
  } else {
    book = SpreadsheetApp.create(name);
    buildSheet_(book.getSheets()[0], p.headers || {});
  }
  var list = created_(); list.push(book.getId());
  PropertiesService.getScriptProperties().setProperty('sheets', JSON.stringify(list));
  return { ok: true, id: book.getId(), url: book.getUrl(), name: name, from: from };
}

// On vide les chambres sans supprimer de lignes : les formules (Phase, Superficie, Synthèse) restent en place.
function clearRooms_(sheet) {
  var last = sheet.getLastRow();
  if (last < FIRST_ROW) return;
  var n = last - FIRST_ROW + 1;
  sheet.getRange(FIRST_ROW, 1, n, 3).clearContent();
  sheet.getRange(FIRST_ROW, 5, n, 1).clearContent();
  sheet.getRange(FIRST_ROW, 7, n, NCOL - 6).clearContent();
  var bg = sheet.getRange(FIRST_ROW, 1, n, 1).getBackgrounds();
  for (var i = 0; i < n; i++) if (String(bg[i][0]).toLowerCase() === CLOSED_RED) paintClosed_(sheet.getRange(FIRST_ROW + i, 1), false);
}

function buildSheet_(sheet, h) {
  sheet.setName(SHEET_NAME);
  if (sheet.getMaxColumns() < NCOL) sheet.insertColumnsAfter(sheet.getMaxColumns(), NCOL - sheet.getMaxColumns());
  sheet.getRange(1, 1).setValue(h.title || 'AUDIT CHAMBRES').setFontWeight('bold').setFontSize(13);
  var labels = (h.labels || []).slice(0, NCOL);
  while (labels.length < NCOL) labels.push('');
  sheet.getRange(2, 1, 1, NCOL).setValues([labels]).setFontWeight('bold').setBackground('#1f3a68').setFontColor('#ffffff').setWrap(true);
  sheet.setFrozenRows(2); sheet.setFrozenColumns(1);
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ensureHeaders_(sheet) {
  var h = sheet.getRange(2, COL_MODIFIED, 1, 2).getValues()[0];
  if (h[0] !== 'Modifié le (auto)' || h[1] !== 'ID application (auto)') {
    sheet.getRange(1, COL_MODIFIED, 1, 2).setValues([['SYNCHRO', '']]);
    sheet.getRange(2, COL_MODIFIED, 1, 2).setValues([['Modifié le (auto)', 'ID application (auto)']]);
  }
}

function cell_(v) {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : v;
}

// Lignes contenant un n° de chambre : [{ row, values[41] }]
function dataRows_(sheet) {
  var last = sheet.getLastRow();
  if (last < FIRST_ROW) return [];
  var values = sheet.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, NCOL).getValues();
  var rows = [];
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() !== '') rows.push({ row: FIRST_ROW + i, values: values[i].map(cell_) });
  }
  return rows;
}

// Toutes les lignes sont renvoyées : l'application compare leur contenu avec ses propres données.
function pull_(sheet) {
  return dataRows_(sheet);
}

function findRow_(rows, appId, number) {
  var i;
  if (appId) for (i = 0; i < rows.length; i++) if (String(rows[i].values[COL_APP_ID - 1]) === appId) return rows[i].row;
  for (i = 0; i < rows.length; i++) {
    if (String(rows[i].values[0]).trim() === String(number) && !rows[i].values[COL_APP_ID - 1]) return rows[i].row;
  }
  return 0;
}

// Les colonnes Phase (D) et Superficie (F) restent des formules : une nouvelle ligne reprend celles d'une ligne existante.
// Tout est lu en une fois (un appel par colonne) : un envoi de dizaines de chambres reste rapide.
function push_(sheet, rows, remove) {
  var existing = dataRows_(sheet), written = 0, added = 0, removed = 0;
  var last = Math.max(sheet.getLastRow(), FIRST_ROW), n = last - FIRST_ROW + 1;
  var fD = sheet.getRange(FIRST_ROW, COL_PHASE, n, 1).getFormulasR1C1();
  var fF = sheet.getRange(FIRST_ROW, COL_SURFACE, n, 1).getFormulasR1C1();
  var bgA = sheet.getRange(FIRST_ROW, 1, n, 1).getBackgrounds();
  var modelD = '', modelF = '', i;
  for (i = 0; i < n; i++) { if (!modelD && fD[i][0]) modelD = fD[i][0]; if (!modelF && fF[i][0]) modelF = fF[i][0]; }
  var at = function (arr, row) { var k = row - FIRST_ROW; return k >= 0 && k < arr.length ? arr[k][0] : ''; };
  var nextRow = existing.length ? existing[existing.length - 1].row + 1 : FIRST_ROW;
  var plan = {};
  rows.forEach(function (r) {
    var target = findRow_(existing, r.appId, r.number);
    if (!target) {
      // Juste après la dernière ligne qui a un n° de chambre (les formules pré-remplies plus bas ne comptent pas).
      target = nextRow++;
      existing.push({ row: target, values: [r.number].concat(new Array(NCOL - 1).fill('')).map(function (x, j) { return j === COL_APP_ID - 1 ? r.appId : x; }) });
      added++;
    }
    plan[target] = r;
    written++;
  });
  // Écriture groupée : les lignes qui se suivent sont écrites en 3 appels (A:C, E, G:AO), pas 3 appels par chambre.
  var targets = Object.keys(plan).map(Number).sort(function (a, b) { return a - b; });
  for (var s = 0; s < targets.length;) {
    var e = s;
    while (e + 1 < targets.length && targets[e + 1] === targets[e] + 1) e++;
    var start = targets[s], run = targets.slice(s, e + 1).map(function (t) { return plan[t].values; });
    sheet.getRange(start, 1, run.length, 3).setValues(run.map(function (v) { return v.slice(0, 3); }));
    sheet.getRange(start, 5, run.length, 1).setValues(run.map(function (v) { return [v[4]]; }));
    sheet.getRange(start, 7, run.length, NCOL - 6).setValues(run.map(function (v) { return v.slice(6, NCOL); }));
    s = e + 1;
  }
  targets.forEach(function (target) {
    var r = plan[target];
    // Phase et Superficie : formule de la Sheet si elle en a une, sinon la valeur envoyée par l'application.
    if (!at(fD, target)) { if (modelD) sheet.getRange(target, COL_PHASE).setFormulaR1C1(modelD); else if (r.values[3] !== '' && r.values[3] != null) sheet.getRange(target, COL_PHASE).setValue(r.values[3]); }
    if (!at(fF, target)) { if (modelF) sheet.getRange(target, COL_SURFACE).setFormulaR1C1(modelF); else if (r.values[5] !== '' && r.values[5] != null) sheet.getRange(target, COL_SURFACE).setValue(r.values[5]); }
    var bg = String(at(bgA, target) || '').toLowerCase();
    if (r.closed && bg !== CLOSED_RED) paintClosed_(sheet.getRange(target, 1), true);
    else if (!r.closed && bg === CLOSED_RED) paintClosed_(sheet.getRange(target, 1), false);
  });
  // Chambres supprimées dans l'application : seule la ligne qui porte exactement leur ID application est retirée,
  // jamais une ligne retrouvée par son seul numéro (une autre chambre peut porter le même numéro).
  var toDelete = [];
  remove.forEach(function (r) {
    if (!r.appId) return;
    for (var i = 0; i < existing.length; i++) if (String(existing[i].values[COL_APP_ID - 1]) === r.appId) { toDelete.push(existing[i].row); break; }
  });
  toDelete.sort(function (a, b) { return b - a; }).forEach(function (row) { sheet.deleteRow(row); removed++; });
  return { ok: true, written: written, added: added, removed: removed, now: new Date().toISOString() };
}

// « Pas pu ouvrir » dans l'application : le n° de chambre passe en rouge, écrit en blanc.
// On n'efface que notre propre rouge, jamais une couleur mise à la main.
var CLOSED_RED = '#c62828';
function paintClosed_(cell, closed) {
  if (closed) { cell.setBackground(CLOSED_RED).setFontColor('#ffffff').setFontWeight('bold'); return; }
  cell.setBackground(null).setFontColor(null).setFontWeight(null);
}

// Chambres rangées par numéro (1, 2, 3… n), sans ligne vide entre elles.
// Les numéros écrits comme du texte (« 12 ») sont convertis en nombres pour que le tri soit numérique.
function sortKey_(v) {
  if (v === '' || v === null || v === undefined) return [2, ''];
  if (typeof v === 'number') return [0, v];
  return [1, String(v)];
}
function before_(a, b) {
  var x = sortKey_(a), y = sortKey_(b);
  if (x[0] !== y[0]) return x[0] < y[0];
  return x[1] <= y[1];
}
function sortRows_(sheet) {
  var last = sheet.getLastRow();
  if (last <= FIRST_ROW) return;
  var colA = sheet.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, 1).getValues(), changed = false;
  for (var i = 0; i < colA.length; i++) {
    var t = colA[i][0];
    if (typeof t === 'string' && /^\s*[1-9]\d{0,6}\s*$/.test(t)) { colA[i][0] = Number(t); changed = true; }
  }
  if (changed) sheet.getRange(FIRST_ROW, 1, colA.length, 1).setValues(colA);
  var sorted = true;
  for (var j = 1; j < colA.length; j++) if (!before_(colA[j - 1][0], colA[j][0])) { sorted = false; break; }
  if (!sorted) sheet.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, NCOL).sort({ column: 1, ascending: true });
}

// Modification à la main dans la Sheet : on note l'heure dans « Modifié le » pour que l'application la reprenne.
function onEdit(e) {
  var range = e && e.range;
  if (!range || range.getSheet().getName() !== SHEET_NAME) return;
  if (range.getLastRow() < FIRST_ROW || range.getColumn() >= COL_MODIFIED) return;
  var start = Math.max(range.getRow(), FIRST_ROW), n = range.getLastRow() - start + 1, stamp = new Date().toISOString(), vals = [];
  for (var i = 0; i < n; i++) vals.push([stamp]);
  range.getSheet().getRange(start, COL_MODIFIED, n, 1).setValues(vals);
}
