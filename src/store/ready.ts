interface Persisted {
  persist: { hasHydrated: () => boolean; onFinishHydration: (fn: () => void) => () => void };
}

/** Runs `fn` once a persisted store has loaded. Writing earlier would overwrite what is stored with defaults. */
export function whenReady(store: Persisted, fn: () => void): () => void {
  if (store.persist.hasHydrated()) {
    fn();
    return () => {};
  }
  return store.persist.onFinishHydration(fn);
}
