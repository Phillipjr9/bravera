import { app } from "../server/index.js";

// Vercel's catch-all function can expose the route tail without the /api prefix.
// Normalize both forms so Express sees the same paths in production and locally.
export default function handler(req: any, res: any) {
  const requestUrl = typeof req.url === "string" ? req.url : "/";
  if (requestUrl !== "/api" && !requestUrl.startsWith("/api/")) {
    req.url = `/api${requestUrl.startsWith("/") ? "" : "/"}${requestUrl}`;
  }
  return app(req, res);
}
