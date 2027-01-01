/**
 * A single FIFO lock for multi-step read-modify-write operations on cards (lookup lapse,
 * save, enrichment, import, set changes) so they never interleave in the service worker.
 */
export type Lock = <T>(fn: () => Promise<T>) => Promise<T>;

export function createLock(): Lock {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };
}
