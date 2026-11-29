'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Input } from '@/components/ui/field';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export function RoomFinder({ rooms }: { rooms: { id: string; number: string; open: number }[] }) {
  const [q, setQ] = useState('');
  const list = rooms.filter((r) => !q || r.number.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.open - a.open).slice(0, 60);
  return (
    <>
      <Input type="search" inputMode="search" placeholder={t('rooms.searchNumber')} value={q} onChange={(e) => setQ(e.target.value.trim())} />
      <div className="mt-3 flex flex-wrap gap-1.5">
        {list.length ? list.map((r) => (
          <Link key={r.id} href={`/rapports/chambre/${r.id}`} data-room={r.id} data-room-number={r.number}
            className={cn('rounded-xl border px-2.5 py-1 text-sm font-semibold no-underline', r.open ? 'border-accent bg-accent-bg text-accent' : 'border-line bg-card text-ink')}>
            {r.number}{r.open ? ` · ${r.open}` : ''}
          </Link>
        )) : <span className="text-ink-2">{t('rooms.empty')}</span>}
      </div>
    </>
  );
}
