// Route all staff catch-all requests through a namespace-aware normalizer so
// Vercel path-tail variants retain the /api/staff prefix.
export { dispatchStaffApi as default } from "../[...path].js";
