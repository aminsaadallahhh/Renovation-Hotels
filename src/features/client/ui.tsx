import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { Pill, Progress } from '@/components/ui/pill';
import { cn } from '@/lib/utils';
import type { ClientRoom, LotSummary, Status } from './queries';

export const STATUS_LABEL: Record<Status, string> = { termine: 'Terminé', en_cours: 'En cours', pas_commence: 'Pas commencé' };
const TONE = { termine: 'ok', en_cours: 'info', pas_commence: 'grey' } as const;
const BAR = { termine: 'ok', en_cours: 'info', pas_commence: undefined } as const;

export const StatusTag = ({ status }: { status: Status }) => <Pill tone={TONE[status]}>{STATUS_LABEL[status]}</Pill>;
export const phaseName = (n: number) => `Phase ${String(n).padStart(2, '0')}`;
/** Phase 02 has its own neutral colour (dark grey in light mode, white in dark mode); phase 01 keeps the status colours. */
const barTone = (status: Status, phase?: number) => (phase === 2 ? 'phase2' : BAR[status]);

export function PhaseTag({ n }: { n: number }) {
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', n === 2 ? 'bg-phase2-bg text-phase2' : 'bg-ok-bg text-ok')}>{phaseName(n)}</span>;
}

/** Big percentage with its bar: the first thing the client reads. */
export function BigPct({ pct, status, label, phase }: { pct: number; status: Status; label: ReactNode; phase?: number }) {
  return (
    <div>
      <div className="text-[13px] font-medium tracking-wide text-ink-2 uppercase">{label}</div>
      <div className="mt-1 mb-3 flex items-end gap-3">
        <span className={cn('text-[48px] leading-none font-semibold tracking-[-0.03em] tabular-nums', phase === 2 ? 'text-phase2' : status === 'termine' ? 'text-ok' : 'text-ink')}>{pct}%</span>
        <span className="mb-1.5"><StatusTag status={status} /></span>
      </div>
      <Progress value={pct} tone={barTone(status, phase)} />
    </div>
  );
}

/** A label, its bar and its percentage on one line. */
export function PctRow({ label, pct, status, sub, href, phase }: { label: ReactNode; pct: number; status: Status; sub?: ReactNode; href?: string; phase?: number }) {
  const inner = (
    <>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[15px] font-medium text-ink">{label}</span>
        <span className="text-[15px] font-semibold tabular-nums text-ink">{pct}%</span>
      </div>
      <Progress value={pct} tone={barTone(status, phase)} />
      {sub ? <div className="mt-1 text-xs text-ink-2">{sub}</div> : null}
    </>
  );
  return href
    ? <Link href={href} className="press -mx-2 block rounded-[12px] px-2 py-2.5 no-underline hover:bg-hover hover:no-underline">{inner}</Link>
    : <div className="py-2.5">{inner}</div>;
}

/** Three counters: finished / in progress / not started. */
export function Counts({ counts, noun }: { counts: Record<Status, number>; noun: string }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {(['termine', 'en_cours', 'pas_commence'] as const).map((s) => (
        <div key={s} className={cn('rounded-[14px] p-3', s === 'termine' ? 'bg-ok-bg' : s === 'en_cours' ? 'bg-info-bg' : 'bg-sunken')}>
          <b className="block text-[22px] leading-tight tabular-nums">{counts[s]}</b>
          <span className="text-xs text-ink-2">{noun} · {STATUS_LABEL[s].toLowerCase()}</span>
        </div>
      ))}
    </div>
  );
}

/** Room colours, as on the site's room grid: finished = green, in progress = blue, not started = light grey. */
const TILE: Record<Status, string> = {
  termine: 'border-ok/40 bg-ok-bg',
  en_cours: 'border-info/40 bg-info-bg',
  pas_commence: 'border-line bg-sunken',
};
const DOT: Record<Status, string> = { termine: 'bg-ok', en_cours: 'bg-info', pas_commence: 'bg-ink-3/50' };

export function RoomTile({ room }: { room: ClientRoom }) {
  return (
    <Link href={`/client/chambre/${room.id}`}
      className={cn('press flex flex-col gap-2 rounded-card border p-4 text-ink no-underline hover:-translate-y-0.5 hover:no-underline hover:shadow-[var(--shadow-float)]', TILE[room.status])}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2"><span className={cn('size-2 rounded-full', DOT[room.status])} /><b className="text-[22px] leading-none tracking-[-0.02em]">{room.number}</b></span>
        <span className="text-[15px] font-semibold tabular-nums">{room.pct}%</span>
      </div>
      <span className="truncate text-xs text-ink-2">{room.type}</span>
      <Progress value={room.pct} tone={BAR[room.status] || 'info'} />
      <span className="text-xs font-medium text-ink-2">{STATUS_LABEL[room.status]}</span>
    </Link>
  );
}

/** Colour legend of the room grid, with the count of each status. */
export function TileLegend({ counts }: { counts: Record<Status, number> }) {
  return (
    <div className="flex flex-wrap gap-2">
      {(['termine', 'en_cours', 'pas_commence'] as const).map((s) => (
        <span key={s} className={cn('inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px]', TILE[s])}>
          <span className={cn('size-2 rounded-full', DOT[s])} />{STATUS_LABEL[s]} <b className="tabular-nums">{counts[s]}</b>
        </span>
      ))}
    </div>
  );
}

export function LotsCard({ lots, title = 'Avancement par lot', empty, phase }: { lots: LotSummary[]; title?: string; empty?: string; phase?: number }) {
  return (
    <Card>
      <h2>{title}</h2>
      {lots.length ? lots.map((l) => (
        <PctRow key={l.code} label={l.label} pct={l.pct} status={l.status} phase={phase}
          sub={`${l.done} / ${l.rooms} chambre${l.rooms > 1 ? 's' : ''} terminée${l.rooms > 1 ? 's' : ''} pour ce lot`} />
      )) : <p className="text-ink-2">{empty || 'Aucun travail planifié pour le moment.'}</p>}
    </Card>
  );
}

export function Legend() {
  return (
    <p className="mt-2 text-xs text-ink-3">
      Le pourcentage suit l’avancement réel des travaux saisi par l’équipe de chantier et se met à jour automatiquement.
    </p>
  );
}
