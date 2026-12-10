'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

type Opt = { value: string; label: string };

/** A select that changes one filter of the URL (phase, étage, bloc or type); « Tous » removes it. */
export function FilterSelect({ name, label, options }: { name: string; label: string; options: Opt[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-2">
      {label}
      <select value={sp.get(name) || ''} className="rounded-field border border-line bg-card px-3 py-2 text-[15px] text-ink"
        onChange={(e) => {
          const q = new URLSearchParams(sp.toString());
          if (e.target.value) q.set(name, e.target.value); else q.delete(name);
          // Changing the phase resets the étage and the bloc (they may not exist in the other phase).
          if (name === 'phase') { q.delete('etage'); q.delete('bloc'); }
          router.push(`${path}${q.size ? `?${q}` : ''}`);
        }}>
        <option value="">Tous</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
