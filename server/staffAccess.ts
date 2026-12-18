export type OperationalStaffRole = "super_admin" | "limited_admin";

export function isOperationalStaffRole(role: unknown): role is OperationalStaffRole {
  return role === "super_admin" || role === "limited_admin";
}

/** Full Administrators and Admins have the same global customer scope. */
export function canAccessCustomerScope(role: unknown, _staffId?: unknown, _ownerStaffId?: unknown): boolean {
  return isOperationalStaffRole(role);
}
