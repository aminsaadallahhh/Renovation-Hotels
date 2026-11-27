import { fr } from './fr';

type Dict = { [k: string]: string | Dict };
const T = fr as unknown as Dict;

/** t('rooms.count', { n: 3 }) → « 3 chambre(s) ». Unknown key → the key itself. */
export function t(key: string, vars?: Record<string, string | number | null | undefined>): string {
  let s: unknown = key.split('.').reduce<unknown>((o, k) => (o == null ? o : (o as Dict)[k]), T);
  if (typeof s !== 'string') s = key;
  return vars ? String(s).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : String(s);
}

export { fr };
