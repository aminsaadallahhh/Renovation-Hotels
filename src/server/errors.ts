export class AppError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}

export const bad = (message: string, details?: unknown) => new AppError(400, message, details);
export const notFound = (message: string) => new AppError(404, message);
export const forbidden = (message = "Vous n'avez pas le droit de faire cette action") => new AppError(403, message);

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string; details?: unknown };

/** Turns any error into a message the user can read (French, like the desktop app). */
export function toMessage(e: unknown): { error: string; details?: unknown; status: number } {
  if (e instanceof AppError) return { error: e.message, details: e.details, status: e.status };
  const err = e as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = err?.code || err?.cause?.code;
  if (code === '23505') return { error: 'Cet élément existe déjà', status: 409 };
  // Messages raised by the append-only triggers.
  if (code === 'P0001') return { error: err.cause?.message || err.message || 'Action refusée', status: 409 };
  console.error(new Date().toISOString(), e);
  return { error: 'Erreur interne du serveur. Réessayez ; si le problème continue, prévenez l’administrateur.', status: 500 };
}
