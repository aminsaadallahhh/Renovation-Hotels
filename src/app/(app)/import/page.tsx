import { ImportView } from '@/features/import/import-views';
import { pageCtx } from '@/server/context';

export const metadata = { title: 'Importer des chambres' };

export default async function ImportPage() {
  await pageCtx('manage_structure');
  return <ImportView />;
}
