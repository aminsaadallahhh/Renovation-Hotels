import { actionCtx } from '@/server/context';
import { schema } from '@/server/db';
import { toMessage } from '@/server/errors';
import { log } from '@/server/audit';

/** Full export of the data (all hotels) as JSON — photos stay in the photo storage. Admin only. */
export async function GET() {
  let ctx;
  try { ctx = await actionCtx('manage_project', { write: false }); } catch (e) { const m = toMessage(e); return Response.json({ error: m.error }, { status: m.status }); }
  const tables = {
    projects: schema.projects, users: schema.users, project_members: schema.projectMembers, buildings: schema.buildings, floors: schema.floors,
    room_types: schema.roomTypes, blocks: schema.blocks, rooms: schema.rooms, room_inspections: schema.roomInspections, room_marks: schema.roomMarks,
    workers: schema.workers, files: schema.files, defects: schema.defects, defect_photos: schema.defectPhotos, defect_proofs: schema.defectProofs,
    floor_plans: schema.floorPlans, lot_closures: schema.lotClosures, settings: schema.settings, activity_logs: schema.activityLogs,
  };
  const out: Record<string, unknown[]> = {};
  for (const [name, table] of Object.entries(tables)) {
    const rows = await ctx.db.select().from(table);
    // Never export password hashes or Google secrets.
    out[name] = name === 'users' ? rows.map((r) => ({ ...(r as Record<string, unknown>), passwordHash: undefined }))
      : name === 'settings' ? rows.filter((r) => !/token/.test(String((r as { key: string }).key))) : rows;
  }
  await log(ctx.db, ctx, 'backup', 'project', null, null, { export: 'json', tables: Object.keys(out).length });
  return new Response(JSON.stringify({ format: 'renovation-hotel-export', version: 1, created_at: new Date().toISOString(), data: out }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="renovation-export-${new Date().toISOString().slice(0, 10)}.json"` },
  });
}
