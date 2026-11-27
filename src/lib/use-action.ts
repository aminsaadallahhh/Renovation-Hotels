'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useState, useTransition } from 'react';
import { toast } from 'sonner';
import type { ActionResult } from '@/server/errors';

/**
 * Calls a Server Action: pending state, readable error, success toast, page refresh.
 * Returns the data on success, undefined on failure.
 */
export function useAction<A extends unknown[], T>(action: (...args: A) => Promise<ActionResult<T>>, opts: {
  success?: string | ((data: T) => string); refresh?: boolean; toastError?: boolean;
} = {}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<unknown>(null);
  const { success, refresh = true, toastError = false } = opts;

  const run = useCallback((...args: A) => new Promise<T | undefined>((resolve) => {
    setError(null); setDetails(null);
    start(async () => {
      let res: ActionResult<T>;
      try { res = await action(...args); } catch { res = { ok: false, error: 'Pas de connexion au serveur' }; }
      if (!res.ok) {
        setError(res.error); setDetails(res.details ?? null);
        if (toastError) toast.error(res.error);
        resolve(undefined);
        return;
      }
      if (success) toast.success(typeof success === 'function' ? success(res.data) : success);
      if (refresh) router.refresh();
      resolve(res.data);
    });
  }), [action, router, success, refresh, toastError]);

  return { run, pending, error, details, setError };
}
