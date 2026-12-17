import { app } from "../server/index.js";
import { normalizeApiUrl, normalizeNamespaceApiUrl } from "../server/normalizePath.js";

export { normalizeApiUrl, normalizeNamespaceApiUrl };

export function dispatchApi(req: any, res: any) {
  req.url = normalizeApiUrl(req);
  return app(req, res);
}

export function dispatchNamespaceApi(req: any, res: any, namespace: string) {
  req.url = normalizeNamespaceApiUrl(req, namespace);
  return app(req, res);
}

export function dispatchAuthApi(req: any, res: any) {
  return dispatchNamespaceApi(req, res, "auth");
}

export function dispatchCustomerApi(req: any, res: any) {
  return dispatchNamespaceApi(req, res, "customer");
}

export function dispatchLedgerApi(req: any, res: any) {
  return dispatchNamespaceApi(req, res, "ledger");
}

export function dispatchStaffApi(req: any, res: any) {
  return dispatchNamespaceApi(req, res, "staff");
}

export default dispatchApi;
