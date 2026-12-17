import { test, expect } from "@playwright/test";
import { canAccessCustomerScope, isOperationalStaffRole } from "../server/staffAccess.js";

test.describe("staff customer-scope authorization", () => {
  test("Full Administrators have global scope while Admins are limited to assigned customers", () => {
    expect(canAccessCustomerScope("super_admin", "full-admin", "other-admin")).toBe(true);
    expect(canAccessCustomerScope("limited_admin", "admin-one", "admin-one")).toBe(true);
    expect(canAccessCustomerScope("limited_admin", "admin-one", "admin-two")).toBe(false);
    expect(canAccessCustomerScope("limited_admin", "admin-one", null)).toBe(false);
    expect(canAccessCustomerScope("compliance", "compliance-one", "compliance-one")).toBe(false);
  });

  test("only Full Administrators and Admins have operational customer access", () => {
    expect(isOperationalStaffRole("super_admin")).toBe(true);
    expect(isOperationalStaffRole("limited_admin")).toBe(true);
    expect(isOperationalStaffRole("compliance")).toBe(false);
    expect(isOperationalStaffRole("teller")).toBe(false);
  });
});
