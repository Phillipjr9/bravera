// Preserve Vercel's auth namespace when it supplies only the catch-all tail.
export { dispatchAuthApi as default } from "../[...path].js";
