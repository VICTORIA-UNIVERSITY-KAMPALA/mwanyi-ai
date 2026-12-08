import { useEffect } from "react";

/**
 * Run a loader after the component mounts, and again when `loader` changes identity
 * (wrap it in useCallback). The call is deferred one tick so that state updates inside
 * the loader never run synchronously in the effect body.
 */
export function useLoad(loader: () => void | Promise<void>): void {
  useEffect(() => {
    const t = setTimeout(() => { void loader(); }, 0);
    return () => clearTimeout(t);
  }, [loader]);
}
