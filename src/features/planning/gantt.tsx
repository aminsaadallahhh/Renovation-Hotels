'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Empty } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';

/** One bar: a work lot in one phase. Dates are « YYYY-MM-DD »; pct = real progress of the lot (null = no room yet). */
export type GanttRow = { phase: 1 | 2; code: string; label: string; start: string | null; end: string | null; pct: number | null };
type Scale = 'jour' | 'semaine' | 'mois';

const DAY = 86_400_000;
/** Width of one day, in pixels, for each scale. */
const PPD: Record<Scale, number> = { jour: 34, semaine: 15, mois: 4 };
const LABEL_W = 180;
const ROW_H = 32;

const toDay = (s: string) => Math.floor(Date.parse(`${s}T00:00:00Z`) / DAY);
const fromDay = (d: number) => new Date(d * DAY);
const todayDay = () => { const n = new Date(); return Math.floor(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / DAY); };
const fmt = (d: number, o: Intl.DateTimeFormatOptions) => fromDay(d).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...o });
export const fmtShort = (s: string) => fmt(toDay(s), { day: '2-digit', month: '2-digit', year: '2-digit' });
const weekday = (d: number) => (fromDay(d).getUTCDay() + 6) % 7; // 0 = Monday
function isoWeek(d: number) {
  const thu = d + 3 - weekday(d); // the Thursday of that week gives its year
  return 1 + Math.floor((thu - Date.UTC(fromDay(thu).getUTCFullYear(), 0, 1) / DAY) / 7);
}
const monthStart = (d: number) => { const x = fromDay(d); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1) / DAY; };
const nextMonth = (d: number) => { const x = fromDay(d); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 1) / DAY; };

type Unit = { from: number; days: number; top: string; sub: string; shade?: boolean };
function units(scale: Scale, from: number, to: number): Unit[] {
  const out: Unit[] = [];
  if (scale === 'jour') for (let d = from; d <= to; d++) out.push({ from: d, days: 1, top: fmt(d, { day: 'numeric' }), sub: fmt(d, { weekday: 'narrow' }), shade: weekday(d) >= 5 });
  if (scale === 'semaine') for (let d = from; d <= to; d += 7) out.push({ from: d, days: 7, top: `S${isoWeek(d)}`, sub: fmt(d, { day: '2-digit', month: '2-digit' }) });
  if (scale === 'mois') for (let d = from; d <= to; d = nextMonth(d)) out.push({ from: d, days: nextMonth(d) - d, top: fmt(d, { month: 'short' }), sub: fmt(d, { year: 'numeric' }) });
  return out;
}
/** Months band above the days / weeks. */
function months(from: number, to: number) {
  const out: { from: number; days: number; label: string }[] = [];
  for (let d = from; d <= to;) { const n = Math.min(nextMonth(d), to + 1); out.push({ from: d, days: n - d, label: fmt(d, { month: 'long', year: 'numeric' }) }); d = n; }
  return out;
}

/**
 * Gantt of the work lots, by day, week or month. Rows follow the site order of the lots (first in → last out),
 * grouped by phase. Each bar is filled with the lot's real progress. editable: click a row to set its dates.
 */
export function Gantt({ rows, deadline = null, onEdit, showEmpty = false, defaultScale = 'semaine' }: {
  rows: GanttRow[]; deadline?: string | null; onEdit?: (r: GanttRow) => void; showEmpty?: boolean; defaultScale?: Scale;
}) {
  const [scale, setScale] = useState<Scale>(defaultScale);
  const [phase, setPhase] = useState<1 | 2>(1); // Phase 01 first; Phase 02 on demand
  const scroller = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);
  // Width available, so the Months view can fit the whole project without scrolling.
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth)); ro.observe(el); setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, [rows.length]);
  // Phone: narrow lot column (names on two lines) so the bars keep most of the width.
  const compact = boxW > 0 && boxW < 480;
  const lw = compact ? 112 : LABEL_W;
  // Phone: open on Mois, the only scale where the whole project fits.
  useEffect(() => { if (window.matchMedia('(max-width: 767px)').matches) setScale('mois'); }, []);
  const today = todayDay();
  const end = deadline ? toDay(deadline) : null; // final deadline of the works

  const shown = rows.filter((r) => r.phase === phase && (showEmpty || (r.start && r.end)));
  const dated = shown.filter((r) => r.start && r.end);
  const { from, to } = useMemo(() => {
    const s = dated.map((r) => toDay(r.start!)), e = dated.map((r) => toDay(r.end!));
    let a = s.length ? Math.min(...s) : today, b = e.length ? Math.max(...e) : today + 30;
    if (end != null) b = Math.max(b, end); // the deadline is always in view
    if (b - a < 20) b = a + 20;
    if (scale === 'jour') { a -= 2; b += 2; }
    if (scale === 'semaine') { a -= weekday(a) + 7; b += 13 - weekday(b); }
    if (scale === 'mois') { a = monthStart(a); b = nextMonth(b) - 1; }
    return { from: a, to: b };
  }, [dated.map((r) => `${r.start}${r.end}`).join(), scale, today, end]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = to - from + 1;
  const ppd = scale === 'mois' && boxW > lw ? Math.max(0.5, (boxW - lw - 2) / days) : PPD[scale], width = days * ppd;
  const cols = units(scale, from, to);
  const x = (d: number) => (d - from) * ppd;

  // Open on today (or on the first bar) rather than on the left edge.
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const focus = today >= from && today <= to ? today : from;
    el.scrollLeft = Math.max(0, x(focus) - (el.clientWidth - lw) / 3);
  }, [scale, from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = ([1, 2] as const).map((p) => ({ p, rows: shown.filter((r) => r.phase === p) })).filter((g) => g.rows.length);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Segmented label="Phase" items={([[1, 'Phase 01'], [2, 'Phase 02']] as const).map(([k, l]) => ({ key: String(k), label: l, active: phase === k, onClick: () => setPhase(k) }))} />
        <Segmented label="Échelle" items={([['jour', 'Jours'], ['semaine', 'Semaines'], ['mois', 'Mois']] as const).map(([k, l]) => ({ key: k, label: l, active: scale === k, onClick: () => setScale(k) }))} />
      </div>
      {!groups.length ? <Empty>Aucun lot planifié pour le moment.</Empty> : (
        <div ref={scroller} className="overflow-x-auto rounded-[14px] border border-line">
          <div className="relative" style={{ width: lw + width }}>
            {/* Header: months band, then days / weeks / months. */}
            <div className="sticky top-0 z-20 flex border-b border-line bg-card">
              <div className="sticky left-0 z-30 flex shrink-0 items-end border-r border-line bg-card px-3 pb-2 text-xs font-semibold text-ink-2" style={{ width: lw }}>Lot</div>
              <div className="relative" style={{ width }}>
                {scale !== 'mois' ? (
                  <div className="flex h-7 border-b border-line">
                    {months(from, to).map((m) => (
                      <div key={m.from} className="truncate border-l border-line px-2 text-xs leading-7 font-semibold capitalize first:border-l-0" style={{ width: m.days * ppd }}>{m.label}</div>
                    ))}
                  </div>
                ) : null}
                <div className="flex">
                  {cols.map((u) => (
                    <div key={u.from} className={cn('border-l border-line py-1 text-center first:border-l-0', u.shade && 'bg-sunken')} style={{ width: u.days * ppd }}>
                      <div className="text-xs font-semibold tabular-nums capitalize">{u.top}</div>
                      <div className="text-[11px] text-ink-3 capitalize tabular-nums">{u.sub}</div>
                    </div>
                  ))}
                </div>
                {today >= from && today <= to ? (
                  <span className="absolute -bottom-px z-10 -translate-x-1/2 rounded-full bg-accent px-1.5 text-[11px] leading-4 font-semibold whitespace-nowrap text-on-accent" style={{ left: Math.max(x(today) + ppd / 2, 34) }}>Aujourd’hui</span>
                ) : null}
                {end != null && end >= from && end <= to ? (
                  <span className="absolute -bottom-px z-10 -translate-x-full rounded-full bg-bad px-1.5 text-[11px] leading-4 font-semibold whitespace-nowrap text-on-bad" style={{ left: x(end) + ppd }}>Fin des travaux</span>
                ) : null}
              </div>
            </div>

            {/* Rows */}
            <div className="relative">
              {/* Column lines and weekends, behind the bars. */}
              <div className="pointer-events-none absolute inset-y-0 flex" style={{ left: lw, width }}>
                {cols.map((u) => <div key={u.from} className={cn('h-full border-l border-line/60 first:border-l-0', u.shade && 'bg-sunken/70')} style={{ width: u.days * ppd }} />)}
              </div>
              {today >= from && today <= to ? <div className="pointer-events-none absolute inset-y-0 z-10 w-px bg-accent" style={{ left: lw + x(today) + ppd / 2 }} /> : null}
              {end != null && end >= from && end <= to ? <div className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-bad" style={{ left: lw + x(end) + ppd }} title={`Fin des travaux : ${fmtShort(deadline!)}`} /> : null}
              {groups.map((g) => (
                <div key={g.p}>
                  {g.rows.map((r) => {
                    const has = !!(r.start && r.end);
                    const left = has ? x(toDay(r.start!)) : 0, w = has ? (toDay(r.end!) - toDay(r.start!) + 1) * ppd : 0;
                    const done = r.pct ?? 0, late = has && end != null && toDay(r.end!) > end;
                    const tone = r.phase === 2 ? { track: 'bg-phase2/20 ring-1 ring-inset ring-phase2', fill: 'bg-phase2' } : { track: 'bg-ok/25 ring-1 ring-inset ring-ok', fill: 'bg-ok' };
                    const title = has ? `${r.label} · ${fmtShort(r.start!)} → ${fmtShort(r.end!)}${r.pct != null ? ` · ${r.pct} % réalisé` : ''}` : `${r.label} · pas encore planifié`;
                    const Tag = onEdit ? 'button' : 'div';
                    return (
                      <Tag key={`${r.phase}:${r.code}`} {...(onEdit ? { type: 'button' as const, onClick: () => onEdit(r) } : {})} title={title}
                        className={cn('relative flex w-full border-b border-line/60 text-left last:border-b-0', onEdit && 'press cursor-pointer hover:bg-hover')} style={{ height: ROW_H }}>
                        <div className="sticky left-0 z-10 flex shrink-0 items-center border-r border-line bg-card px-3 text-[13px]" style={{ width: lw }}>
                          <span className={compact ? 'line-clamp-2 text-[12px] leading-tight' : 'truncate'}>{r.label}</span>
                        </div>
                        <div className="relative" style={{ width }}>
                          {has ? (
                            <>
                              <div className={cn('absolute top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-full', tone.track, late && 'ring-2 ring-bad')} style={{ left, width: w }}>
                                <div className={cn('h-full rounded-full', tone.fill)} style={{ width: `${done}%` }} />
                              </div>
                              <span className={cn('absolute top-1/2 -translate-y-1/2 pl-2 text-xs whitespace-nowrap tabular-nums', late ? 'font-semibold text-bad' : 'text-ink-2')} style={{ left: left + w }}>
                                {late ? 'Après la fin des travaux · ' : ''}
                                {scale === 'mois' ? '' : `${fmtShort(r.start!)} → ${fmtShort(r.end!)} · `}{r.pct != null ? `${r.pct} %` : '—'}
                              </span>
                            </>
                          ) : onEdit ? (
                            <span className="absolute top-1/2 -translate-y-1/2 text-xs text-ink-3" style={{ left: Math.max(8, x(today) + 8) }}>＋ Planifier</span>
                          ) : null}
                        </div>
                      </Tag>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      <p className="mt-3 text-xs text-ink-3">Barre = dates prévues du lot · partie pleine = avancement réel des chambres pour ce lot{deadline ? ` · ligne rouge = fin des travaux (${fmtShort(deadline)})` : ''}.</p>
    </div>
  );
}
