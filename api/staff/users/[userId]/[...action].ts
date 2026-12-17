// Catch-all for staff actions nested under one customer, including generated history.
// Keep this consolidated with the explicit handlers to stay within Vercel Hobby's function cap.
export { dispatchStaffApi as default } from "../../../[...path].js";
