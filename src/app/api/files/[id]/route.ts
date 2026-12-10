import { eq, or } from 'drizzle-orm';
import { canSeeRoom, getCtx, hasPerm } from '@/server/context';
import { defectPhotos, defectProofs, defects, files, floorPlans, rooms } from '@/server/db/schema';
import { storage } from '@/server/storage';

/**
 * A photo is visible if it (or the annotated version derived from it) belongs to a defect of a room the user can see,
 * or if it is the background of a floor plan.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return Response.json({ error: 'Connexion requise' }, { status: 401 });
  const { id } = await params;
  const [file] = await ctx.db.select().from(files).where(eq(files.id, id));
  if (!file) return Response.json({ error: 'Photo introuvable' }, { status: 404 });
  const linked = [
    ...(await ctx.db.select({ room: rooms }).from(defectPhotos).innerJoin(defects, eq(defects.id, defectPhotos.defectId))
      .innerJoin(files, eq(files.id, defectPhotos.fileId)).innerJoin(rooms, eq(rooms.id, defects.roomId))
      .where(or(eq(defectPhotos.fileId, file.id), eq(files.originalFileId, file.id)))),
    ...(await ctx.db.select({ room: rooms }).from(defectProofs).innerJoin(defects, eq(defects.id, defectProofs.defectId))
      .innerJoin(rooms, eq(rooms.id, defects.roomId)).where(eq(defectProofs.fileId, file.id))),
  ];
  const [planBg] = await ctx.db.select({ projectId: floorPlans.projectId }).from(floorPlans).where(eq(floorPlans.bgFileId, file.id));
  const ok = (planBg && (hasPerm(ctx, 'view_structure') || hasPerm(ctx, 'view_client_portal')) && planBg.projectId === ctx.project?.id)
    || (hasPerm(ctx, 'view_structure') && linked.some((l) => canSeeRoom(ctx, l.room)));
  if (!ok) return Response.json({ error: 'Photo non autorisée' }, { status: 403 });
  const buf = await storage().get(file.storageKey);
  return new Response(new Uint8Array(buf), { headers: { 'content-type': file.mime, 'cache-control': 'private, max-age=86400' } });
}
