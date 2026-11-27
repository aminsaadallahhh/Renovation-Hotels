// Housekeeping manager's file « Types des chambres par bloc et par étage » → characteristics of each room,
// plus the hotel's rule base ("référentiel"). Pure port of server/hebergement.js.
import { parseLevel, plain } from './labels';
import type { SurveyValues } from './survey';

const TYPE_COLS: Record<string, string> = {
  doubles: 'double', triples: 'triple', familiale: 'familiale', familiales: 'familiale', suites: 'suite', suite: 'suite',
  quintiples: 'quintuple', quintuples: 'quintuple', duplex: 'duplex',
};
const VUES: Record<string, string> = { VJ: 'Vue jardin', VM: 'Vue mer', VP: 'Vue piscine', 'SANS VUE': 'Sans vue' };

const up = (v: unknown) => String(v ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
function parseVue(v: unknown) {
  const t = up(v);
  if (!t) return null;
  const partiel = /PARTIEL/.test(t);
  const base = t.replace(/PARTIEL(LE)?/, '').trim();
  const label = VUES[base];
  if (!label) return null;
  return partiel ? `${label} partielle` : label;
}
function blockFromTitle(t: string) {
  const s = up(t);
  if (/PISCINE/.test(s)) return 'spa';
  if (/CUISINE/.test(s)) return 'cuisine';
  if (/CENTRAL/.test(s)) return 'bloc_central';
  if (/EXTENSION/.test(s)) return 'extension';
  if (/BLOC\s+A\b/.test(s)) return 'bloc_a';
  if (/BLOC\s+B\b/.test(s)) return 'bloc_b';
  return null;
}
export const normNumber = (v: unknown) => { const s = String(v ?? '').trim(); return /^\d+$/.test(s) ? String(Number(s)) : s; };

export type HebRoom = {
  number: string; block: string | null; etage: string; level: number | null; type: string | null;
  vueRaw: string; vue: string | null; obs: string; pairBalcon?: string;
};

export function parseRooms(rows: unknown[][]): { rooms: HebRoom[]; warnings: string[] } {
  const out: HebRoom[] = [], warnings: string[] = [];
  let header: { num: number; etage: number; obs: number; types: [number, string][] } | null = null;
  let block: string | null = null;
  for (const raw of rows) {
    const cells = raw.map((c) => String(c ?? '').trim());
    if (cells.findIndex((c) => c !== '') < 0) continue;
    const titled = cells.find((c) => /\bBLOC\b/i.test(c));
    if (titled && cells.filter((c) => c).length === 1) { block = blockFromTitle(titled); header = null; continue; }
    const lower = cells.map((c) => plain(c));
    const iNum = lower.indexOf('chambres');
    if (iNum >= 0) {
      header = { num: iNum, etage: lower.indexOf('etage'), obs: lower.findIndex((c) => c.startsWith('observation')), types: [] };
      lower.forEach((c, i) => { const k = c.replace(/\s+/g, ''); if (TYPE_COLS[k]) header!.types.push([i, TYPE_COLS[k]]); });
      continue;
    }
    if (!header) continue;
    const number = normNumber(cells[header.num]);
    if (!/^\d{1,5}$/.test(number)) continue;
    const typeHit = header.types.find(([i]) => cells[i]);
    const obs = header.obs >= 0 ? up(cells[header.obs]) : '';
    out.push({
      number, block,
      etage: header.etage >= 0 ? cells[header.etage] : '',
      level: header.etage >= 0 && cells[header.etage] ? parseLevel(cells[header.etage]) : null,
      type: typeHit ? typeHit[1] : null,
      vueRaw: typeHit ? cells[typeHit[0]] : '',
      vue: typeHit ? parseVue(cells[typeHit[0]]) : null,
      obs,
    });
    if (!typeHit) warnings.push(`Chambre ${number} : aucun type coché dans le fichier`);
  }
  // « COMMUNICATE EN BALCON » on two consecutive rooms: they communicate through the balcony.
  for (let i = 0; i + 1 < out.length; i++) {
    if (/COMMUNI\w* EN BALCON/.test(out[i].obs) && /COMMUNI\w* EN BALCON/.test(out[i + 1].obs)) {
      out[i].pairBalcon = out[i + 1].number; out[i + 1].pairBalcon = out[i].number; i++;
    }
  }
  return { rooms: out, warnings };
}

// ---------- Rule base (per hotel, editable in its settings) ----------
export const GROUPS: Record<string, string[]> = {
  ouverture: ['type_ouverture', 'largeur_ouverture', 'hauteur_ouverture'],
  menuiserie: ['menuiserie'],
  garde_corps: ['longueur_gc', 'hauteur_gc'],
  baignoire: ['dim_baignoire'],
};
export const RULE_FIELDS = Object.values(GROUPS).flat();
export const WHEN_KEYS = ['type', 'vue', 'pmr', 'balcon', 'baignoire', 'bloc', 'etage'] as const;
export type Rule = { when: Partial<Record<(typeof WHEN_KEYS)[number], string | number>>; set: Record<string, string | number> };

export const DEFAULT_RULES: Rule[] = [
  { when: {}, set: { type_ouverture: 'Moucharabieh', largeur_ouverture: 265, hauteur_ouverture: 225 } },
  { when: { vue: 'Sans vue' }, set: { type_ouverture: 'Fenêtre' } },
  { when: { pmr: 'oui' }, set: { type_ouverture: 'Fenêtre', largeur_ouverture: 140, hauteur_ouverture: 140 } },
  { when: { balcon: 'oui' }, set: { type_ouverture: 'Porte-fenêtre', longueur_gc: 320, hauteur_gc: 55 } },
  { when: { baignoire: 'oui' }, set: { dim_baignoire: '155x70' } },
];

export type Facts = { type: string | null; vue: string | null; pmr: boolean; balcon: boolean; bain: string | null; block: string | null; level: number | null };

const filled = (v: unknown) => v !== undefined && v !== null && v !== '';
function matches(when: Rule['when'], f: Facts) {
  for (const k of WHEN_KEYS) {
    const w = when[k];
    if (!filled(w)) continue;
    if (k === 'pmr' && (w === 'oui') !== !!f.pmr) return false;
    if (k === 'balcon' && (w === 'oui') !== !!f.balcon) return false;
    if (k === 'baignoire' && (w === 'oui') !== (!!f.bain && f.bain !== 'Douche')) return false;
    if (k === 'etage' && Number(w) !== f.level) return false;
    if (k === 'type' && w !== f.type) return false;
    if (k === 'vue' && w !== f.vue) return false;
    if (k === 'bloc' && w !== f.block) return false;
  }
  return true;
}
const precision = (r: Rule) => WHEN_KEYS.filter((k) => filled(r.when[k])).length;

/** Values given by the rule base for a room described by its facts. Most precise wins; ties → lowest in list. */
export function applyRules(f: Facts, rules: Rule[] | null) {
  const ordered = (rules || DEFAULT_RULES).map((r, i) => ({ r, i })).sort((a, b) => precision(a.r) - precision(b.r) || a.i - b.i);
  const out: Record<string, string | number> = {};
  for (const { r } of ordered) {
    if (!matches(r.when || {}, f)) continue;
    for (const keys of Object.values(GROUPS)) {
      if (!keys.some((k) => filled(r.set[k]))) continue;
      for (const k of keys) { if (filled(r.set[k])) out[k] = r.set[k]; else delete out[k]; }
    }
  }
  return out;
}

export function facts(r: HebRoom) {
  const o = r.obs;
  const pmr = /HANDICAP/.test(o);
  const s: SurveyValues = {};
  const douche = /DOUCHE/.test(o), bain = /(?<!S,)(?<!S\.)\bBAIN\b/.test(o);
  s.baignoire_douche = douche && bain ? 'Baignoire et douche' : douche ? 'Douche' : 'Baignoire';
  const sdb = /(\d+)\s*S\s*[,.]?\s*BAIN/.exec(o);
  if (sdb) s.nb_sdb = Number(sdb[1]);
  const pieces = /(\d+)\s*PIECES?\b/.exec(o);
  const nPiece = (o.match(/\bPIECE\b/g) || []).length;
  if (pieces) s.nb_pieces = Number(pieces[1]); else if (nPiece) s.nb_pieces = nPiece;
  const comm = /COMMUNI\w*\s+AVEC\s+(\d+)/.exec(o);
  if (comm) s.communique = normNumber(comm[1]);
  else if (r.pairBalcon) s.communique = `${r.pairBalcon} (par le balcon)`;
  const balcon = !/SANS BALCON/.test(o) && !(pmr && !/AVEC BALCON/.test(o));
  s.balcon = balcon ? 'Balcon' : 'Aucun';
  const fullyUsed = /^(DOUCHE|HANDICAPPE?|COMMUNI\w* AVEC \d+)$/.test(o);
  const note = o && !fullyUsed ? `Hébergement : ${o.charAt(0)}${o.slice(1).toLowerCase()}` : null;
  return { survey: s, pmr, balcon, bain: String(s.baignoire_douche), note };
}

export function characteristics(r: HebRoom, rules: Rule[] | null, block: string | null) {
  const f = facts(r);
  const set = applyRules({ type: r.type, vue: r.vue, pmr: f.pmr, balcon: f.balcon, bain: f.bain, block: block || null, level: r.level }, rules);
  return { survey: { ...f.survey, ...set } as SurveyValues, pmr: f.pmr, note: f.note };
}

export function roomFacts(room: { type: string; vue: string | null; pmr: boolean; blockCode: string | null }, survey: SurveyValues | null, level: number | null): Facts {
  const s = survey || {};
  return { type: room.type, vue: room.vue || null, pmr: !!room.pmr, balcon: s.balcon === 'Balcon' || s.balcon === 'Loggia',
    bain: s.baignoire_douche ? String(s.baignoire_douche) : null, block: room.blockCode || null, level };
}

export function cleanRules(list: unknown): Rule[] {
  if (!Array.isArray(list)) throw new Error('Référentiel illisible');
  if (list.length > 200) throw new Error('200 règles maximum');
  return list.map((r: { when?: Record<string, unknown>; set?: Record<string, unknown> }) => {
    const when: Rule['when'] = {}, set: Rule['set'] = {};
    for (const k of WHEN_KEYS) {
      const v = r?.when?.[k];
      if (v === undefined || v === null || String(v).trim() === '') continue;
      if (['pmr', 'balcon', 'baignoire'].includes(k)) { if (!['oui', 'non'].includes(String(v))) throw new Error(`Condition ${k} : oui ou non`); when[k] = String(v); }
      else if (k === 'etage') { const n = Number(v); if (!Number.isInteger(n)) throw new Error('Condition étage : un numéro'); when[k] = n; }
      else when[k] = String(v).slice(0, 80);
    }
    for (const k of RULE_FIELDS) {
      const v = r?.set?.[k];
      if (v === undefined || v === null || String(v).trim() === '') continue;
      if (['largeur_ouverture', 'hauteur_ouverture', 'longueur_gc', 'hauteur_gc'].includes(k)) {
        const n = Number(String(v).replace(',', '.'));
        if (!Number.isFinite(n) || n <= 0 || n > 5000) throw new Error(`Valeur « ${v} » : un nombre de centimètres`);
        set[k] = n;
      } else set[k] = String(v).slice(0, 40);
    }
    if (!Object.keys(set).length) throw new Error('Chaque règle doit donner au moins une valeur');
    return { when, set };
  });
}
