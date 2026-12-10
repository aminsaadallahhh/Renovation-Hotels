// Phase 02 rooms as planned in « TYPES DES CHAMBRES SAISON 2026 PAR BLOC ET PAR ETAGE 2.xlsx » (counts per floor and type).
// The room numbers of phase 02 are not known yet: these counts are shown in the client portal for the zones of phase 02
// that have no room in the database. As soon as rooms are created in a zone, the real rooms replace these counts.
// No room of the database is created or changed from this file.

export type PlannedFloor = { floor: string; level: number; types: [string, number][] };
export type PlannedArea = { block: string; floors: PlannedFloor[] };

export const PHASE2_PLAN: PlannedArea[] = [
  { block: 'extension', floors: [
    { floor: 'Rez-de-chaussée', level: 0, types: [['Triples', 31], ['CQ', 1]] },
    { floor: '1er étage', level: 1, types: [['Triples', 13], ['CQ', 15], ['Suites', 2]] },
    { floor: '2e étage', level: 2, types: [['Triples', 23], ['CQ', 9], ['Suites', 2]] },
  ] },
  { block: 'bloc_a', floors: [
    { floor: 'Rez-de-chaussée', level: 0, types: [['CQ', 36], ['Suites', 3]] },
    { floor: '1er étage', level: 1, types: [['CQ', 19], ['Quintuples', 17], ['Suites', 3]] },
    { floor: '2e étage', level: 2, types: [['CQ', 19], ['Quintuples', 17], ['Suites', 3]] },
    { floor: '3e étage', level: 3, types: [['Triples', 2], ['CQ', 17], ['Duplex', 17], ['Suites', 3]] },
  ] },
  { block: 'bloc_b', floors: [
    { floor: '1er étage', level: 1, types: [['Triples', 9], ['Suites', 1]] },
    { floor: '2e étage', level: 2, types: [['Triples', 20], ['CQ', 3], ['Suites', 5]] },
    { floor: '3e étage', level: 3, types: [['Triples', 2], ['Duplex', 23], ['Suites', 4]] },
  ] },
];

export const plannedTotal = (a: PlannedArea | PlannedFloor): number =>
  'types' in a ? a.types.reduce((s, [, n]) => s + n, 0) : a.floors.reduce((s: number, f) => s + plannedTotal(f), 0);
