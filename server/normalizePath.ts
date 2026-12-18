export type VercelRequestPath = {
  url?: string;
  query?: Record<string, string | string[] | undefined>;
};

function pathTail(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value.join("/") : value || "").replace(/^\/+|\/+$/g, "");
}

function removeApiPrefix(value: string) {
  return value.startsWith("api/") ? value.slice("api/".length) : value;
}

function removeNamespacePrefix(value: string, namespace: string) {
  if (value === namespace) return "";
  return value.startsWith(`${namespace}/`) ? value.slice(namespace.length + 1) : value;
}

function requestUrl(req: VercelRequestPath) {
  return new URL(typeof req.url === "string" ? req.url : "/", "http://vercel.local");
}

/** Normalize a root Vercel catch-all path for the shared Express router. */
export function normalizeApiUrl(req: VercelRequestPath) {
  const parsed = requestUrl(req);
  let pathname = parsed.pathname;
  const tail = pathTail(
    req.query?.path
    ?? req.query?.["...path"]
    ?? parsed.searchParams.get("path")
    ?? parsed.searchParams.get("...path")
    ?? undefined,
  );
  const isRootCatchall = pathname === "/"
    || pathname === "/api"
    || /^\/api\/\[\.\.\.[^\]]+\]\/?$/.test(pathname);

  if (isRootCatchall && tail) {
    pathname = `/api/${removeApiPrefix(tail)}`;
    parsed.searchParams.delete("path");
    parsed.searchParams.delete("...path");
  } else if (!pathname.startsWith("/api/")) {
    pathname = `/api${pathname.startsWith("/") ? "" : "/"}${pathname}`;
  }

  return `${pathname}${parsed.search}`;
}

/**
 * Normalize a namespaced Vercel catch-all even when Vercel supplies only the
 * route tail in req.url. Namespace-specific functions use this to keep their
 * API prefix while forwarding to the shared Express router.
 */
export function normalizeNamespaceApiUrl(req: VercelRequestPath, namespace: string) {
  const parsed = requestUrl(req);
  const prefix = `/api/${namespace}`;
  let pathname = parsed.pathname;

  const normalizeTail = (value: string) => removeNamespacePrefix(removeApiPrefix(value), namespace);
  const catchAllTail = normalizeTail(pathTail(req.query?.path));

  if (pathname === prefix || pathname === `${prefix}/`) {
    if (catchAllTail) pathname = `${prefix}/${catchAllTail}`;
  } else if (pathname === "/" || pathname === "/api") {
    pathname = `${prefix}${catchAllTail ? `/${catchAllTail}` : ""}`;
  } else if (!pathname.startsWith(`${prefix}/`)) {
    const tail = normalizeTail(pathname.replace(/^\/+|\/+$/g, ""));
    pathname = `${prefix}${tail ? `/${tail}` : ""}`;
  }

  parsed.searchParams.delete("path");
  return `${pathname}${parsed.search}`;
}
