import { useEffect, useState } from "react";

export interface JsonState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

/**
 * Loads a JSON asset from `public/` under the configured Vite base, so the same
 * code works at `/` and at `/panloom/` on Pages or Gitee.
 */
export function useJson<T>(path: string, optional = false): JsonState<T> {
  const [state, setState] = useState<JsonState<T>>({ data: null, error: null, loading: true });

  useEffect(() => {
    if (!path) {
      setState({ data: null, error: null, loading: false });
      return;
    }
    let alive = true;
    const controller = new AbortController();
    const url = `${import.meta.env.BASE_URL}${path.replace(/^\//, "")}`;

    setState({ data: null, error: null, loading: true });
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (optional && response.status === 404) return null;
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
        return response.json() as Promise<T>;
      })
      .then((data) => {
        if (alive) setState({ data, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (!alive || controller.signal.aborted) return;
        setState({ data: null, error: String(error), loading: false });
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [path, optional]);

  return state;
}
