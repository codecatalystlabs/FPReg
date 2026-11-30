import { useCallback, useEffect, useRef, useState } from 'react';

export type ListStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * A list fetched for a picker (facilities, districts). The picker shows each state: loading,
 * failed with a way to try again, and loaded. Nothing is fetched while `enabled` is false.
 */
export function useAsyncList<T>(load: () => Promise<T[]>, enabled = true) {
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<ListStatus>(enabled ? 'loading' : 'idle');
  const loader = useRef(load);
  loader.current = load;
  /** Only the latest request may write: a slow first try must not overwrite a retry */
  const run = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++run.current;
    setStatus('loading');
    try {
      const result = await loader.current();
      if (mine !== run.current) return;
      setItems(result);
      setStatus('ready');
    } catch {
      if (mine === run.current) setStatus('error');
    }
  }, []);

  useEffect(() => {
    if (enabled) reload();
    return () => {
      run.current += 1;
    };
  }, [enabled, reload]);

  return { items, status, loading: status === 'loading', failed: status === 'error', reload };
}
