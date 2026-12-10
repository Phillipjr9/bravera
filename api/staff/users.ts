// Keep the staff users base endpoint explicitly routed while bulk actions and nested routes
// are handled by the staff catch-all function. This preserves the Hobby function limit.
export { dispatchApi as default } from "../[...path].js";
