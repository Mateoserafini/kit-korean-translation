import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '@renderer/lib/errors';

export type Loaded<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string };

/**
 * Loads data for the novel and reloads it whenever the engine pushes `review:updated` for that novel
 * (loop actions, batch close, entity edits). `load` must be stable (wrap it in `useCallback`).
 * `retry` shows the loading state again; live reloads keep the current data on screen.
 */
export function useLoaded<T>(novelPath: string, load: () => Promise<T>) {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', data });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', message: errorMessage(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [load, tick]);

  useEffect(
    () =>
      window.api.review.onUpdated((update) => {
        if (update.novelDir === novelPath) setTick((t) => t + 1);
      }),
    [novelPath],
  );

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setTick((t) => t + 1);
  }, []);
  return { state, reload, retry };
}
