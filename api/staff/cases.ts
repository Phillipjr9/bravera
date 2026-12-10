// Explicit Vercel function route for the staff API; delegates to the shared Express app.
export { dispatchApi as default } from "../[...path].js";
