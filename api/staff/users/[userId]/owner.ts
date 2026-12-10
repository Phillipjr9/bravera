// Explicit Vercel route for customer ownership changes; forwards to the shared API dispatcher.
export { dispatchApi as default } from "../../../[...path].js";
