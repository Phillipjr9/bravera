import { test, expect } from "@playwright/test";
import { canAccessCustomerScope, isOperationalStaffRole } from "../server/staffAccess.js";
import { ROLE_CAPABILITIES } from "../src/data/admin.js";

test.describe("staff customer-scope authorization", () => {
  test("Full Administrators and Admins have the same global customer scope", () => {
    expect(canAccessCustomerScope("super_admin", "full-admin", "other-admin")).toBe(true);
    expect(canAccessCustomerScope("limited_admin", "admin-one", "admin-one")).toBe(true);
    expect(canAccessCustomerScope("limited_admin", "admin-one", "admin-two")).toBe(true);
    expect(canAccessCustomerScope("limited_admin", "admin-one", null)).toBe(true);
    expect(canAccessCustomerScope("compliance", "compliance-one", "compliance-one")).toBe(false);
    expect(canAccessCustomerScope("teller", "teller-one", "teller-one")).toBe(false);
  });

  test("only Full Administrators and Admins have operational customer access", () => {
    expect(isOperationalStaffRole("super_admin")).toBe(true);
    expect(isOperationalStaffRole("limited_admin")).toBe(true);
    expect(isOperationalStaffRole("compliance")).toBe(false);
    expect(isOperationalStaffRole("teller")).toBe(false);
  });

  test("Full Administrator and Admin capability lists stay identical", () => {
    expect(ROLE_CAPABILITIES.limited_admin).toEqual(ROLE_CAPABILITIES.super_admin);
    expect(ROLE_CAPABILITIES.compliance).not.toEqual(ROLE_CAPABILITIES.super_admin);
    expect(ROLE_CAPABILITIES.teller).not.toEqual(ROLE_CAPABILITIES.super_admin);
  });
});
