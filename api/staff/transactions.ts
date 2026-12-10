// Explicit Vercel function route; delegates to the shared Express API router.
export { dispatchApi as default } from "../[...path].js";
