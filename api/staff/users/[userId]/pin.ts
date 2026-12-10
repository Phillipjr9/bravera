// Explicit Vercel route for the customer PIN mutation; forwards to the shared API dispatcher.
export { dispatchApi as default } from "../../../[...path].js";
