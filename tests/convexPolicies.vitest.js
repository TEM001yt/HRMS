import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "../convex/schema.ts";
import {
  activeProfileForUser,
  assertRoleAllowed,
  attendanceRoles,
  employeeRoles,
  projectEmployeeForRole,
  requireEmployee,
} from "../convex/authz.ts";

const modules = import.meta.glob("../convex/**/*.*s");

async function seedWorkspace(t) {
  return await t.run(async (ctx) => {
    const branchA = await ctx.db.insert("branches", {
      branch_code: "A",
      name: "Branch A",
      timezone: "Asia/Kolkata",
      is_active: true,
    });
    const branchB = await ctx.db.insert("branches", {
      branch_code: "B",
      name: "Branch B",
      timezone: "Asia/Kolkata",
      is_active: true,
    });
    const managerUser = await ctx.db.insert("users", {});
    await ctx.db.insert("hrProfiles", {
      authUserId: managerUser,
      full_name: "Branch A Manager",
      role: "manager",
      branch_id: branchA,
      is_active: true,
    });
    const employeeA = await ctx.db.insert("employees", {
      id: "employee-a",
      branchId: branchA,
      employee_code: "EMP-A",
      first_name: "A",
      last_name: "",
      phone: "",
      email: "",
      department: "Kitchen",
      designation: "Chef",
      date_of_joining: "2026-01-01",
      status: "active",
      monthly_gross: 30000,
    });
    const employeeB = await ctx.db.insert("employees", {
      id: "employee-b",
      branchId: branchB,
      employee_code: "EMP-B",
      first_name: "B",
      last_name: "",
      phone: "",
      email: "",
      department: "Service",
      designation: "Server",
      date_of_joining: "2026-01-01",
      status: "active",
      monthly_gross: 20000,
    });
    return { branchA, branchB, managerUser, employeeA, employeeB };
  });
}

describe("Convex branch and role policies", () => {
  it("limits manager capabilities to the manager role set", () => {
    expect(() => assertRoleAllowed("manager", attendanceRoles)).not.toThrow();
    expect(() => assertRoleAllowed("manager", employeeRoles)).toThrow(/not permitted/);
  });

  it("resolves only active branch profiles and blocks cross-branch employee access", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedWorkspace(t);
    const profile = await t.query((ctx) => activeProfileForUser(ctx, seeded.managerUser));

    expect(profile?.branch.name).toBe("Branch A");
    await expect(
      t.query((ctx) => requireEmployee(ctx, seeded.branchA, "employee-b")),
    ).rejects.toThrow(/does not belong to your branch/);
    await expect(
      t.query((ctx) => requireEmployee(ctx, seeded.branchA, "employee-a")),
    ).resolves.toMatchObject({ employee_code: "EMP-A" });
  });

  it("removes salary from the manager directory projection", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedWorkspace(t);
    const employee = await t.run((ctx) => ctx.db.get("employees", seeded.employeeA));
    const managerRow = projectEmployeeForRole("manager", employee);
    const hrRow = projectEmployeeForRole("hr", employee);

    expect(managerRow).not.toHaveProperty("monthly_gross");
    expect(hrRow.monthly_gross).toBe(30000);
  });
});
