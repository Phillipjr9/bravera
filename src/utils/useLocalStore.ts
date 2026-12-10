import { useEffect, useState } from "react";

export function useLocalStore<T>(
  key: string,
  initialValue: T,
  migrate?: (raw: unknown) => T,
) {
  // Simulator state is browser-local, but must not be shared between users.
  // The session key itself stays global so login and the route guard can use it.
  const storageKey = (() => {
    if (!key.startsWith("bravera-mobile-")) return key;
    try {
      const session = JSON.parse(window.localStorage.getItem("bravera-session") || "null");
      const userId = session?.user?.userId;
      return userId ? `${key}:user:${encodeURIComponent(userId)}` : `${key}:anonymous`;
    } catch { return `${key}:anonymous`; }
  })();
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === null) return initialValue;
      const parsed = JSON.parse(saved) as unknown;
      return migrate ? migrate(parsed) : (parsed as T);
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      /* Private mode or full storage: values stay in memory. */
    }
  }, [storageKey, value]);

  return [value, setValue] as const;
}
