import { useEffect, useState } from "react";

export function useLocalStore<T>(
  key: string,
  initialValue: T,
  migrate?: (raw: unknown) => T,
) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = window.localStorage.getItem(key);
      if (saved === null) return initialValue;
      const parsed = JSON.parse(saved) as unknown;
      return migrate ? migrate(parsed) : (parsed as T);
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* Private mode or full storage: values stay in memory. */
    }
  }, [key, value]);

  return [value, setValue] as const;
}
