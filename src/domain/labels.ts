// Allowed values and parsing of free input (Excel import). Pure, usable on server and client.

export const PRIORITIES = ['basse', 'moyenne', 'haute', 'critique'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ROOM_STATUSES = ['non_inspectee', 'inspectee', 'en_renovation', 'attente_inspection_finale', 'prete_remise'] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

export const INSPECTION_KINDS = ['initiale', 'suivi'] as const;
export const INSPECTION_RESULTS = ['a_renover', 'conforme'] as const;
export const DEFECT_STATUSES = ['ouvert', 'resolu', 'annule'] as const;

export const ROLES = ['admin', 'chef_chantier', 'ouvrier', 'client'] as const;
export type Role = (typeof ROLES)[number];

export const VUE_OPTIONS = ['Vue mer', 'Vue jardin', 'Vue piscine', 'Vue mer partielle', 'Vue piscine partielle', 'Vue jardin partielle', 'Sans vue'] as const;

/** Lower-case, accents removed, trimmed. */
export const plain = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const TYPE_ALIASES: Record<string, string> = {
  standard: 'standard', simple: 'standard', single: 'standard', std: 'standard',
  double: 'double', dbl: 'double', twin: 'twin', 'lits jumeaux': 'twin',
  suite: 'suite', 'junior suite': 'suite', familiale: 'familiale', family: 'familiale', famille: 'familiale',
  pmr: 'pmr', handicape: 'pmr', accessible: 'pmr', autre: 'autre', other: 'autre',
};
const PRIORITY_ALIASES: Record<string, Priority> = {
  basse: 'basse', faible: 'basse', low: 'basse',
  moyenne: 'moyenne', normale: 'moyenne', medium: 'moyenne', moyen: 'moyenne',
  haute: 'haute', elevee: 'haute', high: 'haute', haut: 'haute',
  critique: 'critique', urgente: 'critique', urgent: 'critique', critical: 'critique',
};

export function parseType(v: unknown): string | null {
  if (v == null || String(v).trim() === '') return 'standard';
  return TYPE_ALIASES[plain(v)] || null;
}
export function parsePriority(v: unknown): Priority | null {
  if (v == null || String(v).trim() === '') return 'moyenne';
  return PRIORITY_ALIASES[plain(v)] || null;
}

/** « RDC », « 0 », « R+1 », « 1er étage », « 2 » → level number; otherwise null. */
export function parseLevel(v: unknown): number | null {
  const s = plain(v).replace(/\s+/g, ' ');
  if (/^(rdc|rez[- ]de[- ]chaussee|rez)$/.test(s)) return 0;
  let m = s.match(/^r\s*\+\s*(\d+)$/) || s.match(/^(-?\d+)$/) || s.match(/^(\d+)\s*(er|re|e|eme)?\s*(etage)?$/) || s.match(/^etage\s*(-?\d+)$/);
  if (m) return parseInt(m[1], 10);
  m = s.match(/^(sous[- ]sol|ss)\s*(\d+)?$/);
  if (m) return -parseInt(m[2] || '1', 10);
  return null;
}

export function floorName(level: number): string {
  if (level === 0) return 'Rez-de-chaussée';
  if (level < 0) return `Sous-sol ${-level}`;
  return level === 1 ? '1er étage' : `${level}e étage`;
}

export const validRoomNumber = (n: unknown) => /^[A-Za-z0-9][A-Za-z0-9\-_. /]{0,19}$/.test(String(n || ''));

// Headers recognised in an import file.
const HEADER_ALIASES: Record<string, string[]> = {
  floor: ['etage', 'etage ▼', 'floor', 'niveau', 'level'],
  number: ['numero', 'n°', 'n° chambre', 'no', 'num', 'chambre', 'numero de chambre', 'numero chambre', 'room', 'room number'],
  type: ['type', 'type de chambre', 'type de chambre ▼', 'categorie'],
  priority: ['priorite', 'priority', 'urgence'],
  notes: ['notes', 'note', 'remarques', 'remarque', 'commentaire', 'commentaires'],
  block: ['bloc', 'bloc ▼', 'block', 'batiment', 'bâtiment'],
};
export function mapHeaders(row: unknown[]): Partial<Record<'floor' | 'number' | 'type' | 'priority' | 'notes' | 'block', number>> {
  const map: Record<string, number> = {};
  row.forEach((h, i) => {
    const k = plain(h);
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (map[field] === undefined && aliases.includes(k)) map[field] = i;
    }
  });
  return map;
}

/** Natural room order: by level, then numeric part, then text. */
export function compareRoomNumbers(a: string, b: string) {
  const na = parseInt(a, 10), nb = parseInt(b, 10);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
  return a.localeCompare(b, 'fr', { numeric: true });
}
