// Keep the staff login endpoint explicit in Vercel's file-system routing.
// It delegates to the shared Express router and normalizes both platform URL forms.
export { dispatchApi as default } from "../[...path].js";
