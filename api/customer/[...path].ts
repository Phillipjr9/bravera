// Preserve Vercel's customer namespace when it supplies only the catch-all tail.
export { dispatchCustomerApi as default } from "../[...path].js";
