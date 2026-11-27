'use client';
import { t } from '@/lib/i18n';

/** Reads the shooting date (EXIF DateTimeOriginal) of a JPEG photo, if any. */
export async function exifDate(file: Blob): Promise<string | null> {
  try {
    const buf = new DataView(await file.slice(0, 128 * 1024).arrayBuffer());
    if (buf.getUint16(0) !== 0xffd8) return null;
    let o = 2;
    while (o < buf.byteLength - 4) {
      const marker = buf.getUint16(o), len = buf.getUint16(o + 2);
      if (marker === 0xffe1 && buf.getUint32(o + 4) === 0x45786966) {
        const tiff = o + 10, le = buf.getUint16(tiff) === 0x4949;
        const u16 = (p: number) => buf.getUint16(p, le), u32 = (p: number) => buf.getUint32(p, le);
        const findTag = (ifd: number, tag: number) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return null; };
        const ifd0 = tiff + u32(tiff + 4);
        const exifPtr = findTag(ifd0, 0x8769);
        const entry = exifPtr ? findTag(tiff + u32(exifPtr + 8), 0x9003) : findTag(ifd0, 0x0132);
        if (!entry) return null;
        const at = tiff + u32(entry + 8);
        let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(buf.getUint8(at + i));
        const m = s.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
        return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).toISOString() : null;
      }
      if ((marker & 0xff00) !== 0xff00) return null;
      o += 2 + len;
    }
  } catch { /* photo without EXIF */ }
  return null;
}

/** Shrinks the photo to 1600 px (fast upload on site, reasonable storage). */
export async function preparePhoto(file: File): Promise<{ blob: Blob; takenAt: string | null }> {
  const takenAt = await exifDate(file);
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error(t('defects.badPhoto')); }
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(t('defects.badPhoto')))), 'image/jpeg', 0.82));
  return { blob, takenAt };
}

/** FormData ready for addPhotosAction / addProofAction. */
export async function photoForm(files: File[], extra: Record<string, string> = {}) {
  const fd = new FormData();
  for (const f of files) {
    const { blob, takenAt } = await preparePhoto(f);
    fd.append('photo', new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
    fd.append('takenAt', takenAt || '');
  }
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return fd;
}

export const photoUrl = (fileId: string) => `/api/files/${encodeURIComponent(fileId)}`;
