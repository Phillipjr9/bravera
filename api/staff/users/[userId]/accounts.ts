import { dispatchApi } from "../../../[...path].js";

// Explicit route entry for account listing and creation. This avoids relying on
// nested catch-all matching for the core staff account-management endpoints.
export default dispatchApi;
