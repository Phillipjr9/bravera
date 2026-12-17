export type HashPathLocation = {
  protocol: string;
  pathname: string;
  search: string;
  hash: string;
};

const NON_FRONTEND_PATH = /^\/(?:api|assets|images|fonts)(?:\/|$)/;

/**
 * Convert a direct frontend URL to the equivalent HashRouter URL without a
 * network redirect. API paths, static files, and existing hash routes are left
 * untouched. The Vercel rewrite in vercel.json applies the same exclusions.
 */
export function directPathToHash(location: HashPathLocation): string | null {
  if (!/^https?:$/.test(location.protocol) || location.hash) return null;

  const { pathname, search } = location;
  if (
    pathname === "/"
    || pathname === "/index.html"
    || NON_FRONTEND_PATH.test(pathname)
    || pathname.includes(".")
  ) return null;

  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  return `/#${normalizedPath}${search}`;
}

/** Apply the direct-path fallback before HashRouter reads the location. */
export function applyHashPathFallback(): string | null {
  if (typeof window === "undefined") return null;
  const destination = directPathToHash(window.location);
  if (destination) window.history.replaceState(window.history.state, "", destination);
  return destination;
}
