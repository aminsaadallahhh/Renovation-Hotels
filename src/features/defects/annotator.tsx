'use client';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { addPhotosAction } from './actions';
import { photoUrl } from './photos';

type Shape =
  | { type: 'pen'; color: string; pts: [number, number][] }
  | { type: 'circle' | 'arrow'; color: string; x0: number; y0: number; x1: number; y1: number }
  | { type: 'text'; color: string; x0: number; y0: number; text: string };
type Tool = 'pen' | 'circle' | 'arrow' | 'text';
const COLORS = ['#e5221c', '#ffd400', '#1e6bff', '#ffffff'];

/** Draw on a photo: pen, circle, arrow and text. The original photo is always kept. */
export function Annotator({ defectId, photo, onClose, onSaved }: { defectId: string; photo: { id: string; fileId: string } | null; onClose: () => void; onSaved: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [tool, setTool] = useState<Tool>('circle');
  const [color, setColor] = useState(COLORS[0]);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [textAt, setTextAt] = useState<[number, number] | null>(null);
  const [saving, setSaving] = useState(false);
  const current = useRef<Shape | null>(null);

  useEffect(() => {
    if (!photo) return;
    setShapes([]); setBmp(null);
    fetch(photoUrl(photo.fileId)).then((r) => r.blob()).then(createImageBitmap).then(setBmp).catch(() => toast.error(t('defects.badPhoto')));
  }, [photo]);

  const lw = bmp ? Math.max(4, Math.round(Math.max(bmp.width, bmp.height) / 220)) : 4;
  const draw = (ctx: CanvasRenderingContext2D, s: Shape) => {
    ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (s.type === 'pen') { ctx.beginPath(); s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
    if (s.type === 'circle') { ctx.beginPath(); ctx.ellipse((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, Math.abs(s.x1 - s.x0) / 2 || 1, Math.abs(s.y1 - s.y0) / 2 || 1, 0, 0, Math.PI * 2); ctx.stroke(); }
    if (s.type === 'arrow') {
      const a = Math.atan2(s.y1 - s.y0, s.x1 - s.x0), h = lw * 5;
      ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x1 - h * Math.cos(a - 0.45), s.y1 - h * Math.sin(a - 0.45));
      ctx.lineTo(s.x1 - h * Math.cos(a + 0.45), s.y1 - h * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill();
    }
    if (s.type === 'text') {
      ctx.font = `bold ${lw * 7}px system-ui, sans-serif`; ctx.lineWidth = lw * 1.2; ctx.strokeStyle = s.color === '#ffffff' ? '#000' : '#fff';
      ctx.strokeText(s.text, s.x0, s.y0); ctx.fillText(s.text, s.x0, s.y0);
    }
  };
  const redraw = (list = shapes) => {
    const c = cv.current; if (!c || !bmp) return;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0); list.forEach((s) => draw(ctx, s)); if (current.current) draw(ctx, current.current);
  };
  useEffect(() => { if (bmp && cv.current) { cv.current.width = bmp.width; cv.current.height = bmp.height; redraw(); } }, [bmp]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { redraw(); }, [shapes]); // eslint-disable-line react-hooks/exhaustive-deps

  const pos = (e: React.PointerEvent): [number, number] => {
    const c = cv.current!, r = c.getBoundingClientRect();
    return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)];
  };

  async function save() {
    if (!shapes.length || !photo) { onClose(); return; }
    setSaving(true);
    const blob = await new Promise<Blob | null>((res) => cv.current!.toBlob(res, 'image/jpeg', 0.85));
    const fd = new FormData();
    fd.append('photo', new File([blob!], 'annot.jpg', { type: 'image/jpeg' }));
    fd.append('replaces', photo.id);
    const r = await addPhotosAction(defectId, fd);
    setSaving(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(t('annot.saved'));
    onSaved(); onClose();
  }

  return (
    <Dialog open={!!photo} onClose={onClose} wide>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {(['pen', 'circle', 'arrow', 'text'] as const).map((x) => <Button key={x} size="sm" variant={tool === x ? 'primary' : 'default'} onClick={() => setTool(x)}>{t(`annot.${x}`)}</Button>)}
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={c} onClick={() => setColor(c)} className={cn('size-8 rounded-full border-2', color === c ? 'border-ink' : 'border-line')} style={{ background: c }} />
        ))}
        <Button size="sm" onClick={() => setShapes((s) => s.slice(0, -1))}>↶ {t('annot.undo')}</Button>
      </div>
      <canvas ref={cv} className="max-h-[65vh] w-full touch-none rounded-xl object-contain"
        onPointerDown={(e) => {
          const [x, y] = pos(e);
          if (tool === 'text') { setTextAt([x, y]); return; }
          e.currentTarget.setPointerCapture(e.pointerId);
          current.current = tool === 'pen' ? { type: 'pen', color, pts: [[x, y]] } : { type: tool, color, x0: x, y0: y, x1: x, y1: y };
        }}
        onPointerMove={(e) => {
          const s = current.current; if (!s) return;
          const [x, y] = pos(e);
          if (s.type === 'pen') s.pts.push([x, y]); else if (s.type !== 'text') { s.x1 = x; s.y1 = y; }
          redraw();
        }}
        onPointerUp={() => { if (current.current) { const s = current.current; current.current = null; setShapes((l) => [...l, s]); } }}
      />
      {textAt ? (
        <form className="mt-2 flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          const v = String(new FormData(e.currentTarget).get('text') || '').trim();
          if (v) setShapes((l) => [...l, { type: 'text', color, x0: textAt[0], y0: textAt[1], text: v }]);
          setTextAt(null);
        }}>
          <input name="text" maxLength={60} autoFocus placeholder={t('annot.textPh')} className="min-h-10 flex-1 rounded-xl border border-line px-3" />
          <Button variant="primary" type="submit">OK</Button>
        </form>
      ) : null}
      <p className="mt-2 text-sm text-ink-2">{t('annot.hint')}</p>
      <DialogActions>
        <Button variant="primary" onClick={save} disabled={saving || !bmp}>{t('annot.save')}</Button>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}
