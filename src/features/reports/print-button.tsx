'use client';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';

/** « Exporter en PDF »: choose « Enregistrer au format PDF » in the print window. */
export function PrintButton({ label }: { label?: string }) {
  return <Button variant="primary" onClick={() => window.print()}>📄 {label || t('reports.pdf')}</Button>;
}
