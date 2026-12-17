export type OperationalStaffRole = "super_admin" | "limited_admin";

export function isOperationalStaffRole(role: unknown): role is OperationalStaffRole {
  return role === "super_admin" || role === "limited_admin";
}

/** Full Administrators have global customer scope; Admins only have their assigned customers. */
export function canAccessCustomerScope(role: unknown, staffId: unknown, ownerStaffId: unknown): boolean {
  if (role === "super_admin") return true;
  if (role !== "limited_admin") return false;

  const staffKey = String(staffId ?? "").trim();
  const ownerKey = String(ownerStaffId ?? "").trim();
  return staffKey.length > 0 && staffKey === ownerKey;
}
