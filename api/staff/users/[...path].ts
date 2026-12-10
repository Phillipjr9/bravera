// Dedicated nested-user route so Vercel reliably dispatches PIN, access, profile,
// account, and bulk-action requests without creating one function per endpoint.
export { dispatchApi as default } from "../../[...path].js";
