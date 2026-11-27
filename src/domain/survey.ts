// Room survey sheet: same sections, columns and lists as the "Audit chambres" tab of the Google Sheet.
// `col` = column letter in the Sheet. Pure module (server + client).

export type SurveyValue = string | number;
export type SurveyValues = Record<string, SurveyValue>;

export type SurveyField = {
  key: string;
  col: string;
  label: string;
  type: 'count' | 'choice' | 'text' | 'number' | 'longtext';
  options?: readonly string[];
  def?: number;
  help: string;
};
export type SurveySection = { title: string; icon: string; categories: string[]; fields: SurveyField[] };

const ETAT = ['Bon', 'Moyen', 'À remplacer'] as const;

export const SECTIONS: SurveySection[] = [
  { title: 'Chambre', icon: '🚪', categories: [], fields: [
    { key: 'nb_pieces', col: 'G', label: 'Pièces', type: 'count', def: 1, help: 'Pièces avec lit, salle de bain non comptée.' },
    { key: 'communique', col: 'H', label: 'Communique avec la chambre n°', type: 'text', help: 'Laisser vide s’il n’y a pas de porte de communication.' },
  ] },
  { title: 'Couchage', icon: '🛏', categories: ['mobilier', 'maconnerie'], fields: [
    { key: 'lits_king', col: 'I', label: 'Lit King', type: 'count', help: '' },
    { key: 'lits_queen', col: 'J', label: 'Lit Queen', type: 'count', help: '' },
    { key: 'lits_simples', col: 'K', label: 'Lit simple', type: 'count', help: '' },
    { key: 'canapes_lits', col: 'L', label: 'Canapé-lit / appoint', type: 'count', help: '' },
    { key: 'lits_batis', col: 'M', label: 'Lit bâti', type: 'count', help: 'Tout lit bâti est à démolir : la tâche part au maçon' },
    { key: 'tete_lit', col: 'N', label: 'Tête de lit', type: 'choice', options: ['Bois', 'Métal'], help: '' },
  ] },
  { title: 'Électricité et clim', icon: '⚡', categories: ['electricite', 'eclairage', 'climatisation'], fields: [
    { key: 'appliques', col: 'O', label: 'Applique', type: 'count', help: 'Chambre et entrée.' },
    { key: 'interrupteurs', col: 'P', label: 'Interrupteur', type: 'count', help: 'Hors salle de bain.' },
    { key: 'prises', col: 'Q', label: 'Prise', type: 'count', help: 'Hors salle de bain.' },
    { key: 'point_lumineux', col: 'R', label: 'Point lumineux au plafond', type: 'choice', options: ['Oui', 'Non'], help: '' },
    { key: 'poutre_clim', col: 'S', label: 'Poutre devant la clim', type: 'choice', options: ['Oui', 'Non'], help: '' },
  ] },
  { title: 'Sol', icon: '▦', categories: ['sol'], fields: [
    { key: 'carrelage_sol', col: 'T', label: 'Carrelage du sol', type: 'choice', options: ['Blanc', 'Autre'], help: '' },
    { key: 'carreaux_casses', col: 'U', label: 'Carreaux cassés', type: 'choice', options: ['Oui', 'Non'], help: '' },
  ] },
  { title: 'Murs et plafond', icon: '🎨', categories: ['peinture', 'faux_plafond', 'mural'], fields: [] },
  { title: 'Salle de bain', icon: '🚿', categories: ['plomberie', 'sanitaires'], fields: [
    { key: 'nb_sdb', col: 'V', label: 'Salle de bain', type: 'count', def: 1, help: '' },
    { key: 'baignoire_douche', col: 'W', label: 'Baignoire ou douche', type: 'choice', options: ['Baignoire', 'Douche', 'Baignoire et douche'], help: '' },
    { key: 'dim_baignoire', col: 'X', label: 'Dimensions baignoire / douche (cm)', type: 'text', help: 'Exemple : 170x70' },
    { key: 'carrelage_sdb', col: 'Y', label: 'Carrelage salle de bain', type: 'choice', options: ['Blanc', 'Autre'], help: '' },
  ] },
  { title: 'Ouverture', icon: '🪟', categories: ['menuiserie_alu'], fields: [
    { key: 'type_ouverture', col: 'Z', label: 'Type d’ouverture', type: 'choice', options: ['Fenêtre', 'Porte-fenêtre', 'Baie coulissante', 'Moucharabieh'], help: '' },
    { key: 'menuiserie', col: 'AA', label: 'Menuiserie', type: 'choice', options: ['Bois', 'Aluminium', 'PVC'], help: '' },
    { key: 'largeur_ouverture', col: 'AB', label: 'Largeur (cm)', type: 'number', help: 'Vide de maçonnerie.' },
    { key: 'hauteur_ouverture', col: 'AC', label: 'Hauteur (cm)', type: 'number', help: 'Vide de maçonnerie.' },
    { key: 'etat_menuiserie', col: 'AD', label: 'État de la menuiserie', type: 'choice', options: ETAT, help: '' },
  ] },
  { title: 'Balcon', icon: '🏞', categories: [], fields: [
    { key: 'balcon', col: 'AE', label: 'Balcon', type: 'choice', options: ['Balcon', 'Loggia', 'Aucun'], help: '' },
    { key: 'balcon_agrandissable', col: 'AF', label: 'Agrandissable', type: 'choice', options: ['Oui', 'Non'], help: 'Sans obstacle (poteau, voisin, façade).' },
    { key: 'longueur_gc', col: 'AG', label: 'Garde-corps : longueur (cm)', type: 'number', help: 'Retours compris.' },
    { key: 'hauteur_gc', col: 'AH', label: 'Garde-corps : hauteur (cm)', type: 'number', help: '' },
    { key: 'etat_gc', col: 'AI', label: 'État du garde-corps', type: 'choice', options: ETAT, help: '' },
  ] },
  { title: 'Porte et serrure', icon: '🔑', categories: ['menuiserie_bois', 'serrurerie'], fields: [
    { key: 'porte_entree', col: 'AK', label: 'Porte d’entrée', type: 'choice', options: ['Bon', 'À réparer', 'À remplacer'], help: 'Porte, huisserie et serrure.' },
  ] },
  { title: 'Humidité', icon: '💧', categories: ['etancheite'], fields: [
    { key: 'humidite', col: 'AJ', label: 'Traces d’humidité', type: 'choice', options: ['Aucune', 'Plafond', 'Murs', 'Salle de bain', 'Plusieurs endroits'], help: '' },
  ] },
  { title: 'Autres', icon: '…', categories: ['autres'], fields: [
    { key: 'observations', col: 'AM', label: 'Note libre', type: 'longtext', help: 'Ce qui ne rentre nulle part. Les défauts et problèmes cochés s’ajoutent seuls aux Observations de la Sheet.' },
  ] },
];

export const FIELDS: SurveyField[] = SECTIONS.flatMap((s) => s.fields);
export const FIELD_BY_KEY: Record<string, SurveyField> = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

// Problems already stated by a survey box: a defect is created (or cancelled) automatically.
export type AutoDefectRule = {
  key: string;
  when: (v: SurveyValue) => boolean;
  category: string | ((s: SurveyValues) => string);
  title: (v: SurveyValue) => string;
};
export const AUTO_DEFECTS: AutoDefectRule[] = [
  { key: 'carreaux_casses', when: (v) => v === 'Oui', category: 'sol', title: () => 'Carreaux cassés ou fissurés au sol' },
  { key: 'humidite', when: (v) => !!v && v !== 'Aucune', category: 'etancheite', title: (v) => `Humidité / infiltration : ${String(v).toLowerCase()}` },
  { key: 'etat_menuiserie', when: (v) => v === 'À remplacer', category: (s) => (s.menuiserie === 'Bois' ? 'menuiserie_bois' : 'menuiserie_alu'), title: () => 'Menuiserie de l’ouverture à remplacer' },
  { key: 'etat_gc', when: (v) => v === 'À remplacer', category: 'serrurerie', title: () => 'Garde-corps à remplacer' },
  { key: 'porte_entree', when: (v) => v === 'À réparer' || v === 'À remplacer', category: 'menuiserie_bois', title: (v) => `Porte d’entrée : ${String(v).toLowerCase()}` },
  { key: 'poutre_clim', when: (v) => v === 'Oui', category: 'climatisation', title: () => 'Poutre devant l’unité de clim' },
  // Project rule: every built-in bed is demolished, by the mason.
  { key: 'lits_batis', when: (v) => Number(v) > 0, category: 'maconnerie', title: (v) => (Number(v) === 1 ? 'Lit bâti à démolir' : `${v} lits bâtis à démolir`) },
];

// Sheet "Observations" = free note + open defects. The marker separates both when reading back.
export const OBS_MARK = '— Défauts :';
export function observationsText(free: unknown, defects: { category_label: string; title: string; description?: string | null }[]) {
  const list = defects.map((d) => `${d.category_label} : ${d.title}${d.description ? ` (${d.description})` : ''}`).join(' ; ');
  return [free ? String(free) : '', list ? `${OBS_MARK} ${list}` : ''].filter(Boolean).join('\n');
}
export function freeObservations(text: unknown) {
  const t = String(text || '');
  const i = t.indexOf(OBS_MARK);
  return (i < 0 ? t : t.slice(0, i)).trim();
}

// Sheet colours: green = good, orange = average, red = to replace.
export const TONE: Record<string, 'ok' | 'warn' | 'bad'> = {
  'Bon': 'ok', 'Légère': 'ok', 'Moyen': 'warn', 'Moyenne': 'warn', 'À réparer': 'warn', 'En partie': 'warn', 'Mauvais': 'bad', 'À remplacer': 'bad', 'Lourde': 'bad',
};

export const DEFAULT_BLOCKS: [string, string, string][] = [
  ['bloc_central', 'Bloc central', 'Phase 1'], ['cuisine', 'Au-dessus de la cuisine', 'Phase 1'],
  ['spa', 'Au-dessus du spa / piscine couverte', 'Phase 1'], ['extension', 'Extension', 'Phase 2'],
  ['bloc_a', 'Bloc A', 'Phase 2'], ['bloc_b', 'Bloc B', 'Phase 2'], ['autre', 'Autre', 'À confirmer'],
];

export const DEFAULT_TYPES: [string, string, number | null][] = [
  ['std_20_9', 'Standard 20,9 m²', 20.9], ['std_21', 'Standard 21 m² (côté mer)', 21.0], ['std_23_2', 'Standard 23,2 m² (sans balcon)', 23.2],
  ['std_26_7', 'Standard 26,7 m² (balcon réuni)', 26.7], ['std_27_5', 'Standard 27,5 m² (loggia)', 27.5], ['std_35_7', 'Standard 35,7 m² (loggia réunie)', 35.7],
  ['duplex_27_5', 'Duplex 27,5 m² (niveau bas)', 27.5], ['grande', 'Grande chambre', null], ['comm_2', 'Communicante 2 pièces', null],
  ['comm_3', 'Communicante 3 pièces', null], ['autre', 'Autre', null],
  ['standard', 'Standard', null], ['double', 'Double', null], ['twin', 'Twin', null], ['suite', 'Suite', null],
  ['familiale', 'Familiale', null], ['pmr', 'PMR', null],
  ['triple', 'Triple', null], ['quintuple', 'Quintuple', null], ['duplex', 'Duplex', null],
];
export const SHEET_TYPES = new Set(DEFAULT_TYPES.slice(0, 11).map((x) => x[0]).concat(['autre']));

// Sheet floor (RDC, 1er, 2e…) ↔ app level.
export const floorLabel = (level: number) => (level === 0 ? 'RDC' : level === 1 ? '1er' : level < 0 ? `SS${-level}` : `${level}e`);

export class SurveyError extends Error {}

/** Validates and normalises survey values. Throws SurveyError with a French message. */
export function cleanSurvey(values: Record<string, unknown> | null | undefined, { fill = true } = {}): SurveyValues {
  const out: SurveyValues = {};
  for (const f of FIELDS) {
    const raw = values ? values[f.key] : undefined;
    if (raw === undefined || raw === null || String(raw).trim() === '') continue;
    const v = String(raw).trim();
    if (f.type === 'number' || f.type === 'count') {
      const n = Number(v.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0 || n > 100000) throw new SurveyError(`${f.label} : nombre attendu`);
      out[f.key] = n;
    } else if (f.type === 'choice') {
      const opt = f.options!.find((o) => o.toLowerCase() === v.toLowerCase());
      if (!opt) throw new SurveyError(`${f.label} : « ${v} » ne fait pas partie de la liste`);
      out[f.key] = opt;
    } else {
      out[f.key] = v.slice(0, f.type === 'longtext' ? 4000 : 120);
    }
  }
  // A started sheet: counters never touched are worth 0 (or their default).
  if (fill && Object.keys(out).some((k) => k !== 'observations')) {
    for (const f of FIELDS) if (f.type === 'count' && out[f.key] === undefined) out[f.key] = f.def ?? 0;
  }
  return out;
}

// Same indicators as the "Synthèse" tab, computed per phase.
export type QuantRow = { s: SurveyValues; surveyed: boolean };
const num = (s: SurveyValues, k: string) => Number(s[k]) || 0;
export const INDICATORS: { group: string; rows: [string, (r: QuantRow) => number, number?][] }[] = [
  { group: 'Avancement', rows: [['Chambres relevées', (r) => (r.surveyed ? 1 : 0)]] },
  { group: 'Couchage', rows: [
    ['Lits King', (r) => num(r.s, 'lits_king')], ['Lits Queen', (r) => num(r.s, 'lits_queen')], ['Lits simples', (r) => num(r.s, 'lits_simples')],
    ['Canapés-lits et lits d’appoint', (r) => num(r.s, 'canapes_lits')], ['Lits bâtis à démolir', (r) => num(r.s, 'lits_batis')],
    ['Chambres avec au moins un lit bâti', (r) => (num(r.s, 'lits_batis') > 0 ? 1 : 0)],
    ['Têtes de lit en bois', (r) => (r.s.tete_lit === 'Bois' ? 1 : 0)], ['Têtes de lit en métal', (r) => (r.s.tete_lit === 'Métal' ? 1 : 0)],
  ] },
  { group: 'Électricité et clim', rows: [
    ['Appliques', (r) => num(r.s, 'appliques')], ['Interrupteurs', (r) => num(r.s, 'interrupteurs')], ['Prises', (r) => num(r.s, 'prises')],
    ['Chambres sans point lumineux au plafond', (r) => (r.s.point_lumineux === 'Non' ? 1 : 0)],
    ['Chambres avec une poutre devant la clim', (r) => (r.s.poutre_clim === 'Oui' ? 1 : 0)],
  ] },
  { group: 'Sol de la chambre', rows: [
    ['Chambres à carrelage blanc', (r) => (r.s.carrelage_sol === 'Blanc' ? 1 : 0)], ['Chambres à carrelage d’une autre couleur', (r) => (r.s.carrelage_sol === 'Autre' ? 1 : 0)],
    ['Chambres avec des carreaux cassés', (r) => (r.s.carreaux_casses === 'Oui' ? 1 : 0)],
  ] },
  { group: 'Salle de bain', rows: [
    ['Salles de bain', (r) => num(r.s, 'nb_sdb')], ['Chambres avec baignoire', (r) => (r.s.baignoire_douche === 'Baignoire' ? 1 : 0)],
    ['Chambres avec douche', (r) => (r.s.baignoire_douche === 'Douche' ? 1 : 0)], ['Chambres avec baignoire et douche', (r) => (r.s.baignoire_douche === 'Baignoire et douche' ? 1 : 0)],
    ['Salles de bain à carrelage blanc', (r) => (r.s.carrelage_sdb === 'Blanc' ? 1 : 0)],
  ] },
  { group: 'Ouvertures', rows: [
    ['Menuiseries en bois', (r) => (r.s.menuiserie === 'Bois' ? 1 : 0)], ['Menuiseries en aluminium', (r) => (r.s.menuiserie === 'Aluminium' ? 1 : 0)],
    ['Menuiseries en PVC', (r) => (r.s.menuiserie === 'PVC' ? 1 : 0)], ['Menuiseries à remplacer', (r) => (r.s.etat_menuiserie === 'À remplacer' ? 1 : 0)],
  ] },
  { group: 'Balcons', rows: [
    ['Chambres avec balcon', (r) => (r.s.balcon === 'Balcon' ? 1 : 0)], ['Chambres avec loggia', (r) => (r.s.balcon === 'Loggia' ? 1 : 0)],
    ['Chambres sans balcon ni loggia', (r) => (r.s.balcon === 'Aucun' ? 1 : 0)], ['Balcons agrandissables', (r) => (r.s.balcon_agrandissable === 'Oui' ? 1 : 0)],
    ['Garde-corps, longueur totale (m)', (r) => num(r.s, 'longueur_gc') / 100, 1], ['Garde-corps à remplacer', (r) => (r.s.etat_gc === 'À remplacer' ? 1 : 0)],
  ] },
  { group: 'État général', rows: [
    ['Humidité au plafond', (r) => (r.s.humidite === 'Plafond' ? 1 : 0)], ['Humidité sur les murs', (r) => (r.s.humidite === 'Murs' ? 1 : 0)],
    ['Humidité en salle de bain', (r) => (r.s.humidite === 'Salle de bain' ? 1 : 0)], ['Humidité à plusieurs endroits', (r) => (r.s.humidite === 'Plusieurs endroits' ? 1 : 0)],
    ['Portes d’entrée à réparer', (r) => (r.s.porte_entree === 'À réparer' ? 1 : 0)], ['Portes d’entrée à remplacer', (r) => (r.s.porte_entree === 'À remplacer' ? 1 : 0)],
  ] },
];

// Characteristics (fixed) then observed state, for the room entry screen.
export const CHAR_GROUPS: { icon: string; title: string; keys: string[]; identity?: boolean }[] = [
  { icon: '🏷', title: 'Type, vue et PMR', keys: ['nb_pieces', 'nb_sdb', 'communique'], identity: true },
  { icon: '🛏', title: 'Couchage', keys: ['lits_king', 'lits_queen', 'lits_simples', 'canapes_lits', 'lits_batis', 'tete_lit'] },
  { icon: '🛁', title: 'Salle de bain', keys: ['baignoire_douche', 'dim_baignoire', 'carrelage_sdb'] },
  { icon: '🪟', title: 'Ouverture et balcon', keys: ['type_ouverture', 'menuiserie', 'largeur_ouverture', 'hauteur_ouverture', 'balcon', 'balcon_agrandissable', 'longueur_gc', 'hauteur_gc'] },
  { icon: '▦', title: 'Sol', keys: ['carrelage_sol'] },
];
export const CHAR_KEYS = CHAR_GROUPS.flatMap((g) => g.keys);
export const STATE_KEYS = ['appliques', 'interrupteurs', 'prises', 'point_lumineux', 'poutre_clim', 'humidite', 'carreaux_casses', 'etat_menuiserie', 'etat_gc', 'porte_entree'];

// Never copied to "identical" rooms: observed state, electrical counts, communication, note.
export const NOT_COPIED = new Set(['humidite', 'carreaux_casses', 'etat_menuiserie', 'etat_gc', 'porte_entree', 'poutre_clim', 'lits_batis',
  'appliques', 'interrupteurs', 'prises', 'communique', 'observations']);
export const COPYABLE = FIELDS.map((f) => f.key).filter((k) => !NOT_COPIED.has(k));

/** « Familiale · Vue mer · Balcon · Baignoire ». */
export function describeRoom(typeLabel: string | null, vue: string | null, pmr: boolean, survey: SurveyValues | null | undefined) {
  const s = survey || {};
  const parts = [typeLabel, vue, pmr ? 'PMR' : null,
    s.balcon === 'Balcon' ? 'Balcon' : s.balcon === 'Loggia' ? 'Loggia' : s.balcon === 'Aucun' ? 'Sans balcon' : null,
    s.baignoire_douche ? String(s.baignoire_douche) : null,
    Number(s.nb_pieces) > 1 ? `${s.nb_pieces} pièces` : null,
    Number(s.nb_sdb) > 1 ? `${s.nb_sdb} salles de bain` : null,
    s.communique ? `Communique avec ${s.communique}` : null];
  return parts.filter(Boolean).join(' · ');
}
