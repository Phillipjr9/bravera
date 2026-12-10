// Explicit Vercel function route for the bulk customer-access action.
// The shared dispatcher normalizes this path and delegates to Express.
export { dispatchApi as default } from "../../[...path].js";
