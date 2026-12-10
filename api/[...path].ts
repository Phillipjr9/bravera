import { app } from "../server/index.js";

// Vercel's catch-all function can expose the route tail without the /api prefix.
// Normalize both forms so Express sees the same paths in production and locally.
export function dispatchApi(req: any, res: any) {
  const requestUrl = typeof req.url === "string" ? req.url : "/";
  const parsed = new URL(requestUrl, "http://vercel.local");
  let pathname = parsed.pathname;
  const catchAll = req.query?.path;
  if ((pathname === "/" || pathname === "/api") && catchAll) {
    const tail = Array.isArray(catchAll) ? catchAll.join("/") : String(catchAll);
    pathname = `/api/${tail.replace(/^\/+|\/+$/g, "")}`;
    parsed.searchParams.delete("path");
  } else if (!pathname.startsWith("/api/")) {
    pathname = `/api${pathname.startsWith("/") ? "" : "/"}${pathname}`;
  }
  req.url = `${pathname}${parsed.search}`;
  return app(req, res);
}

export default dispatchApi;
