import Link from 'next/link';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { Pill, PriorityPill } from '@/components/ui/pill';
import { t } from '@/lib/i18n';
import { fmtDate } from '@/lib/utils';
import type { DefectView } from '@/server/rooms';
import { PrintButton } from './print-button';

export function DefectBlock({ d, showRoom }: { d: DefectView; showRoom?: boolean }) {
  return (
    <div className="border-t border-line-2 py-3 break-inside-avoid">
      <div className="flex flex-wrap items-center gap-2"><b>{d.title}</b><PriorityPill priority={d.priority} />{d.status !== 'ouvert' ? <Pill>{t(`defects.status.${d.status}`)}</Pill> : null}</div>
      <div className="text-xs text-ink-2">{d.ref} · {d.categoryLabel}{showRoom ? ` · ${t('reports.room', { n: d.roomNumber })}` : ''} · {fmtDate(d.identifiedAt, false)}</div>
      {d.description ? <p className="mt-1 text-sm">{d.description}</p> : null}
      {d.photos.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {d.photos.map((p) => <img key={p.id} src={`/api/files/${p.fileId}`} alt={d.title} className="h-32 rounded-md border border-line object-cover print:h-40" />)}
        </div>
      ) : null}
    </div>
  );
}

export function ReportShell({ title, hotel, address, who, back, status, basePath, counts, children }: {
  title: string; hotel: string; address?: string | null; who: string; back: { href: string; label: string }; status: string; basePath: string;
  counts: { open: number; critical: number; rooms: number; total: number }; children: ReactNode;
}) {
  return (
    <>
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <Link href={back.href} className="text-sm">← {back.label}</Link>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex">
            <Link href={`${basePath}?statut=ouvert`} className={`rounded-l-md border px-3 py-2 text-sm font-semibold no-underline ${status === 'ouvert' ? 'border-ink bg-ink text-white' : 'border-line bg-card text-ink'}`}>{t('reports.onlyOpen')}</Link>
            <Link href={`${basePath}?statut=tous`} className={`rounded-r-md border px-3 py-2 text-sm font-semibold no-underline ${status === 'tous' ? 'border-ink bg-ink text-white' : 'border-line bg-card text-ink'}`}>{t('reports.all')}</Link>
          </div>
          <PrintButton />
        </div>
      </div>
      <p className="no-print text-xs text-ink-2">{t('reports.pdfHint')}</p>
      <Card className="print-plain">
        <div className="mb-4 border-b border-line pb-3">
          <div className="text-sm text-ink-2">{hotel}{address ? ` · ${address}` : ''}</div>
          <h1>{title}</h1>
          <div className="text-xs text-ink-2">{t('reports.generated', { d: fmtDate(new Date()), who })}</div>
          <div className="mt-2 flex flex-wrap gap-3 text-sm">
            <span><b>{counts.open}</b> {t('reports.openDefects').toLowerCase()}</span>
            <span><b>{counts.critical}</b> {t('reports.critical')}</span>
            <span><b>{counts.rooms}</b> {t('reports.rooms')}</span>
          </div>
        </div>
        {children}
      </Card>
    </>
  );
}

export function FloorsBody({ floors }: { floors: { name: string; rooms: { id: string; number: string; defects: DefectView[] }[] }[] }) {
  if (!floors.length) return <p className="text-ink-2">{t('reports.nothing')}</p>;
  return (
    <>
      {floors.map((f) => (
        <section key={f.name} className="mb-4">
          <h2 className="border-b-2 border-ink pb-1">{f.name}</h2>
          {f.rooms.map((r) => (
            <div key={r.id} className="mb-3 break-inside-avoid">
              <h3 className="mt-2"><Link href={`/chambres/${r.id}`}>{t('reports.room', { n: r.number })}</Link> <span className="text-sm font-normal text-ink-2">· {t('reports.nDefects', { n: r.defects.length })}</span></h3>
              {r.defects.map((d) => <DefectBlock key={d.id} d={d} />)}
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
