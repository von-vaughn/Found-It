import assert from "node:assert/strict";
import { test } from "node:test";
import { isSchoolUserRole, resolveSafeRedirect } from "./schoolUserGuard.ts";

test("identifies school_user as restricted from landing browse", () => {
  assert.equal(isSchoolUserRole("school_user"), true);
});

test("allows guests (undefined/null) to browse", () => {
  assert.equal(isSchoolUserRole(undefined), false);
  assert.equal(isSchoolUserRole(null), false);
});

test("does not restrict staff or admin", () => {
  assert.equal(isSchoolUserRole("staff"), false);
  assert.equal(isSchoolUserRole("admin"), false);
});

test("resolveSafeRedirect blocks school_user from admin paths and open redirects", () => {
  assert.equal(resolveSafeRedirect("/admin/users", "school_user", "/dashboard"), "/dashboard");
  assert.equal(resolveSafeRedirect("/admin/users", "admin", "/admin"), "/admin/users");
  assert.equal(resolveSafeRedirect("/dashboard/profile", "school_user", "/dashboard"), "/dashboard/profile");
  assert.equal(resolveSafeRedirect("//evil.com", "admin", "/admin"), "/admin");
  assert.equal(resolveSafeRedirect("https://evil.com", "admin", "/admin"), "/admin");
  assert.equal(resolveSafeRedirect("/browse", "school_user", "/dashboard"), "/dashboard");
});
