'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { setMarkAction } from './actions';

type Kind = 'revisiter' | 'fermee';
const MarksCtx = createContext<{ marks: Map<string, Kind> } | null>(null);
export const useMarks = () => useContext(MarksCtx)?.marks ?? new Map<string, Kind>();

/**
 * Long press anywhere on a room (any element with data-room="<id>"): « Pas pu ouvrir » (red, shared, sent to the
 * Google Sheet) or « À revisiter » (black, personal). Marks are painted on every element of that room.
 */
export function MarksLayer({ initial, children }: { initial: [string, Kind][]; children: React.ReactNode }) {
  const [marks, setMarks] = useState(() => new Map(initial));
  const [menu, setMenu] = useState<{ id: string; num: string } | null>(null);
  const marksRef = useRef(marks);
  marksRef.current = marks;

  const paint = useCallback(() => {
    document.querySelectorAll<HTMLElement>('[data-room]').forEach((el) => {
      const k = marksRef.current.get(el.dataset.room!);
      el.classList.toggle('marked', k === 'revisiter');
      el.classList.toggle('marked-closed', k === 'fermee');
    });
  }, []);
  useEffect(() => { paint(); }, [marks, paint]);
  useEffect(() => {
    const mo = new MutationObserver(() => paint());
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [paint]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null, start: { x: number; y: number } | null = null, fired = false;
    const cancel = () => { if (timer) clearTimeout(timer); timer = null; };
    const down = (e: PointerEvent) => {
      fired = false;
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-room]');
      if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
      start = { x: e.clientX, y: e.clientY };
      cancel();
      timer = setTimeout(() => {
        timer = null; fired = true;
        if (navigator.vibrate) navigator.vibrate(30);
        setMenu({ id: el.dataset.room!, num: el.dataset.roomNumber || '' });
      }, 550);
    };
    const move = (e: PointerEvent) => { if (timer && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel(); };
    // After a long press, the following "click" does not open the room.
    const click = (e: MouseEvent) => { if (fired) { fired = false; e.preventDefault(); e.stopPropagation(); } };
    const ctxMenu = (e: MouseEvent) => { if ((e.target as HTMLElement).closest('[data-room]')) e.preventDefault(); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'scroll'].forEach((ev) => document.addEventListener(ev, cancel, true));
    document.addEventListener('click', click, true);
    document.addEventListener('contextmenu', ctxMenu);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointermove', move);
      ['pointerup', 'pointercancel', 'scroll'].forEach((ev) => document.removeEventListener(ev, cancel, true));
      document.removeEventListener('click', click, true);
      document.removeEventListener('contextmenu', ctxMenu);
    };
  }, []);

  async function setMark(id: string, kind: Kind | null) {
    setMenu(null);
    const before = marks.get(id);
    const apply = (k: Kind | null | undefined) => setMarks((m) => { const n = new Map(m); if (k) n.set(id, k); else n.delete(id); return n; });
    apply(kind);
    const r = await setMarkAction(id, kind);
    if (!r.ok) { apply(before); toast.error(r.error); return; }
    toast(t(kind ? `marks.on_${kind}` : 'marks.off', { n: r.data.number }));
  }

  const cur = menu ? marks.get(menu.id) : undefined;
  return (
    <MarksCtx.Provider value={{ marks }}>
      {children}
      <Dialog open={!!menu} onClose={() => setMenu(null)} title={menu?.num ? t('room.title', { n: menu.num }) : t('marks.title')}>
        {menu ? (
          <div className="flex flex-col gap-2">
            <Button className={cn('justify-start', cur === 'fermee' && 'border-bad bg-bad-bg')} onClick={() => setMark(menu.id, 'fermee')}>🔒 {t('marks.fermee')}</Button>
            <Button className={cn('justify-start', cur === 'revisiter' && 'border-primary bg-selected')} onClick={() => setMark(menu.id, 'revisiter')}>◼ {t('marks.revisiter')}</Button>
            {cur ? <Button className="justify-start" onClick={() => setMark(menu.id, null)}>✕ {t('marks.remove')}</Button> : null}
            <Button variant="ghost" onClick={() => setMenu(null)}>{t('common.cancel')}</Button>
          </div>
        ) : null}
      </Dialog>
    </MarksCtx.Provider>
  );
}
