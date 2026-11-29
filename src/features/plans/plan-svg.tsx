'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t } from '@/lib/i18n';

export type ViewZone = { id: string; number: string | null; room_id: string | null; polys: [number, number][][]; c: [number, number]; status: string | null; typo?: string | null; closed?: boolean };
export type ViewPlan = { id: string; label: string; floorName: string | null; floorId: string | null; width: number; height: number; bgFileId: string | null; zones: ViewZone[] };

export const zonePath = (z: { polys: [number, number][][] }, W: number, H: number) =>
  z.polys.map((p) => `M${p.map(([x, y]) => `${(x * W).toFixed(1)} ${(y * H).toFixed(1)}`).join('L')}Z`).join('');

function zoneDims(z: { polys: [number, number][][] }, W: number, H: number) {
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (const p of z.polys) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { w: (x1 - x0) * W, h: (y1 - y0) * H };
}
/** Same number size everywhere, sized on a usual room. */
export function fontSize(zones: ViewZone[], W: number, H: number) {
  const dims = zones.map((z) => zoneDims(z, W, H));
  const med = (arr: number[]) => { const a = arr.slice().sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
  const digits = Math.max(2, ...zones.map((z) => (z.number ? String(z.number).length : 0)));
  return Math.max(4, Math.min((0.8 * med(dims.map((d) => d.w))) / (0.6 * digits), 0.5 * med(dims.map((d) => d.h))));
}
function zonesBox(zones: ViewZone[], W: number, H: number) {
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (const z of zones) for (const p of z.polys) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 <= x0 || y1 <= y0) return { x: 0, y: 0, w: W, h: H };
  const m = 0.03;
  return { x: (x0 - m) * W, y: (y0 - m) * H, w: (x1 - x0 + 2 * m) * W, h: (y1 - y0 + 2 * m) * H };
}

/** Zoom (wheel, pinch, buttons) and pan (drag). onTap(zone id) for a press without dragging. */
export function PanZoomSvg({ plan, onTap, renderZone, overlay }: {
  plan: ViewPlan; onTap?: (zoneId: string) => void; renderZone: (z: ViewZone, fs: number) => ReactNode; overlay?: ReactNode;
}) {
  const W = plan.width, H = plan.height;
  const fit = useMemo(() => zonesBox(plan.zones, W, H), [plan.zones, W, H]);
  const [vb, setVb] = useState(fit);
  const vbRef = useRef(vb); vbRef.current = vb;
  const svgRef = useRef<SVGSVGElement>(null);
  const fs = useMemo(() => fontSize(plan.zones, W, H), [plan.zones, W, H]);
  useEffect(() => { setVb(fit); }, [plan.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toSvg = (cx: number, cy: number) => {
    const m = svgRef.current?.getScreenCTM(); const v = vbRef.current;
    if (!m) return { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    const pt = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return { x: pt.x, y: pt.y };
  };
  const zoom = useCallback((f: number, cx?: number, cy?: number) => {
    const v = vbRef.current;
    const nw = Math.min(W * 1.2, Math.max(W / 40, v.w / f));
    const k = nw / v.w, p = cx == null || cy == null ? { x: v.x + v.w / 2, y: v.y + v.h / 2 } : toSvg(cx, cy);
    setVb({ x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k, w: nw, h: v.h * k });
  }, [W]);

  useEffect(() => {
    const svg = svgRef.current; if (!svg) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY); };
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => svg.removeEventListener('wheel', wheel);
  }, [zoom]);

  const g = useRef({ pts: new Map<number, { x: number; y: number }>(), start: null as null | { x: number; y: number; vb: typeof vb }, moved: 0,
    pinch: null as null | { d: number; w: number }, target: null as Element | null, at: 0, slop: 6 });

  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-white" style={{ aspectRatio: `${fit.w} / ${fit.h}`, maxHeight: '75vh' }}>
      <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet" className="size-full touch-none select-none"
        onPointerDown={(e) => {
          const s = g.current; s.slop = e.pointerType === 'mouse' ? 6 : 14;
          s.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (s.pts.size === 1) { s.start = { x: e.clientX, y: e.clientY, vb: { ...vbRef.current } }; s.moved = 0; s.target = e.target as Element; s.at = Date.now(); }
          if (s.pts.size === 2) { const [a, b] = [...s.pts.values()]; s.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), w: vbRef.current.w }; s.moved = 99; }
        }}
        onPointerMove={(e) => {
          const s = g.current; if (!s.pts.has(e.pointerId)) return;
          s.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (s.pts.size === 2 && s.pinch) {
            const [a, b] = [...s.pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (d > 0) zoom(vbRef.current.w / ((s.pinch.w * s.pinch.d) / d), (a.x + b.x) / 2, (a.y + b.y) / 2);
            return;
          }
          if (!s.start) return;
          s.moved = Math.max(s.moved, Math.hypot(e.clientX - s.start.x, e.clientY - s.start.y));
          if (s.moved < s.slop) return;
          const r = svgRef.current!.getBoundingClientRect(), k = Math.max(s.start.vb.w / r.width, s.start.vb.h / r.height);
          setVb({ ...s.start.vb, x: s.start.vb.x - (e.clientX - s.start.x) * k, y: s.start.vb.y - (e.clientY - s.start.y) * k });
        }}
        onPointerUp={(e) => {
          const s = g.current;
          const tap = s.pts.size === 1 && s.moved < s.slop && s.start && Date.now() - s.at < 500;
          s.pts.delete(e.pointerId); if (s.pts.size < 2) s.pinch = null; if (!s.pts.size) s.start = null;
          const zone = tap && s.target ? s.target.closest('[data-zone]') : null;
          if (zone && onTap) onTap(zone.getAttribute('data-zone')!);
        }}
        onPointerCancel={(e) => { const s = g.current; s.pts.delete(e.pointerId); s.start = null; s.pinch = null; }}
      >
        <rect x="0" y="0" width={W} height={H} fill="#fff" />
        {plan.bgFileId ? <image href={`/api/files/${plan.bgFileId}`} x="0" y="0" width={W} height={H} preserveAspectRatio="none" /> : null}
        {plan.zones.map((z) => renderZone(z, fs))}
      </svg>
      <div className="absolute right-2 bottom-2 flex flex-col gap-1">
        {([['＋', 1.4, 'plans.zoomIn'], ['−', 1 / 1.4, 'plans.zoomOut']] as const).map(([l, f, k]) => (
          <button key={k} type="button" aria-label={t(k)} onClick={() => zoom(f)} className="size-9 rounded-xl border border-line bg-card text-lg font-bold shadow">{l}</button>
        ))}
        <button type="button" aria-label={t('plans.reset')} onClick={() => setVb(fit)} className="size-9 rounded-xl border border-line bg-card font-bold shadow">⟲</button>
      </div>
      {overlay}
    </div>
  );
}

/**
 * Read-only plan (Structure): zones are invisible (transparent, no outline), only the numbers show.
 * Numbers are black; rooms we could not get into (« Pas pu ouvrir ») are red. Tap a room to open its sheet.
 */
export function PlanViewer({ plan, onOpen }: { plan: ViewPlan; onOpen: (roomId: string) => void }) {
  const byId = useMemo(() => new Map(plan.zones.map((z) => [z.id, z])), [plan.zones]);
  const W = plan.width, H = plan.height;
  return (
    <PanZoomSvg plan={plan}
      onTap={(id) => { const z = byId.get(id); if (z?.room_id) onOpen(z.room_id); }}
      renderZone={(z, fs) => (
        <g key={z.id} data-zone={z.id} {...(z.room_id ? { 'data-room': z.room_id, 'data-room-number': z.number ?? '' } : {})} className={z.room_id ? 'cursor-pointer' : ''}>
          <title>{z.number ? `${t('room.title', { n: z.number })}${z.status ? ` · ${t(`roomStatuses.${z.status}`)}` : ''}` : ''}</title>
          {/* Transparent (still clickable), no outline. */}
          <path d={zonePath(z, W, H)} fill="transparent" stroke="none" />
          {z.number ? (
            <text x={z.c[0] * W} y={z.c[1] * H} fontSize={fs} textAnchor="middle" dominantBaseline="central" fontFamily="ui-monospace, monospace" fontWeight="700"
              fill={z.closed ? '#cf222e' : '#1f2328'} pointerEvents="none">{z.number}</text>
          ) : null}
        </g>
      )}
    />
  );
}
