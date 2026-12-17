import { app } from "../server/index.js";
import { normalizeApiUrl, normalizeNamespaceApiUrl } from "../server/normalizePath.js";

export { normalizeApiUrl, normalizeNamespaceApiUrl };

export function dispatchApi(req: any, res: any) {
  req.url = normalizeApiUrl(req);
  return app(req, res);
}

export function dispatchStaffApi(req: any, res: any) {
  req.url = normalizeNamespaceApiUrl(req, "staff");
  return app(req, res);
}

export default dispatchApi;
