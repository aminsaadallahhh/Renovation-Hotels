import 'server-only';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { getDb, type Q } from '@/server/db';
import { fileBlobs, files } from '@/server/db/schema';
import { bad } from '@/server/errors';

// Photo storage. Default « db »: the bytes live in Postgres (table file_blobs), next to their record in `files`,
// so everything is in Neon. Option « local » (STORAGE_DRIVER=local): a folder on disk (./.data/uploads).
interface Driver { put(q: Q, key: string, buf: Buffer): Promise<void>; get(key: string): Promise<Buffer> }

const database: Driver = {
  async put(q, key, buf) {
    await q.insert(fileBlobs).values({ storageKey: key, data: buf });
  },
  async get(key) {
    const db = await getDb();
    const [row] = await db.select({ data: fileBlobs.data }).from(fileBlobs).where(eq(fileBlobs.storageKey, key));
    if (!row) throw new Error('Photo absente du stockage');
    return row.data;
  },
};

const localRoot = () => path.join(process.env.DATA_DIR || path.join(process.cwd(), '.data'), 'uploads');
const local: Driver = {
  async put(_q, key, buf) {
    const full = path.join(localRoot(), key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buf, { flag: 'wx' });
  },
  async get(key) {
    const full = path.normalize(path.join(localRoot(), key));
    if (!full.startsWith(localRoot())) throw new Error('Chemin interdit');
    return fs.readFile(full);
  },
};

export const storage = (): Driver => (process.env.STORAGE_DRIVER === 'local' ? local : database);

const IMAGE_TYPES = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b: Buffer) => b.readUInt32BE(0) === 0x89504e47 },
  { mime: 'image/webp', ext: 'webp', test: (b: Buffer) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
];
export const UPLOAD_LIMIT = 15 * 1024 * 1024;

/** Checks the image (JPEG, PNG or WebP by its bytes, not its name), stores it, records it in `files`. */
export async function storeFile(q: Q, userId: string, buf: Buffer, { originalId, takenAt }: { originalId?: string | null; takenAt?: string | null } = {}) {
  if (!buf || buf.length < 12) throw bad('Photo vide');
  if (buf.length > UPLOAD_LIMIT) throw bad('Fichier ou requête trop volumineux');
  const type = IMAGE_TYPES.find((tp) => tp.test(buf));
  if (!type) throw bad('Format de photo non pris en charge (JPEG, PNG ou WebP)');
  const id = crypto.randomUUID();
  const now = new Date();
  const key = `${now.toISOString().slice(0, 7)}/${id}.${type.ext}`;
  await storage().put(q, key, buf);
  let taken: Date | null = null;
  if (takenAt && !Number.isNaN(Date.parse(takenAt)) && Date.parse(takenAt) <= Date.now() + 864e5) taken = new Date(takenAt);
  await q.insert(files).values({ id, storageKey: key, mime: type.mime, size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    originalFileId: originalId || null, takenAt: taken, createdBy: userId });
  return id;
}
