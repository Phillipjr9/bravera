// Preserve Vercel's ledger namespace when it supplies only the catch-all tail.
export { dispatchLedgerApi as default } from "../[...path].js";
