import { getAuthUserId } from "@convex-dev/auth/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

export type HrRole = "owner" | "admin" | "hr" | "manager" | "employee";
type ReadContext = QueryCtx | MutationCtx;

export const employeeRoles = ["owner", "admin", "hr"] as const;
export const attendanceRoles = ["owner", "admin", "hr", "manager"] as const;

export function assertRoleAllowed(
  role: HrRole,
  roles: readonly Exclude<HrRole, "employee">[],
) {
  if (!roles.some((allowedRole) => allowedRole === role)) {
    throw new Error("Your role is not permitted to perform this action.");
  }
}

export async function activeProfileForUser(ctx: ReadContext, userId: Id<"users">) {
  const profile = await ctx.db
    .query("hrProfiles")
    .withIndex("by_auth_user", (q) => q.eq("authUserId", userId))
    .unique();
  if (!profile || !profile.is_active) return null;
  const branch = await ctx.db.get("branches", profile.branch_id);
  if (!branch?.is_active) return null;
  return { profile, branch };
}

export async function requireProfile(
  ctx: ReadContext,
  roles: readonly Exclude<HrRole, "employee">[],
) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Sign in is required.");
  const active = await activeProfileForUser(ctx, userId);
  if (!active) {
    throw new Error("This account is awaiting an active branch and role assignment.");
  }
  assertRoleAllowed(active.profile.role, roles);
  return active;
}

export async function requireEmployee(
  ctx: ReadContext,
  branchId: Id<"branches">,
  employeeId: string,
) {
  const employee = await ctx.db
    .query("employees")
    .withIndex("by_branch_id", (q) => q.eq("branchId", branchId).eq("id", employeeId))
    .unique();
  if (!employee) throw new Error("The employee does not belong to your branch.");
  return employee;
}

export function projectEmployeeForRole(role: HrRole, employee: Doc<"employees">) {
  const { _id, _creationTime, branchId, ...record } = employee;
  if (role === "manager") {
    const { monthly_gross, ...directoryRecord } = record;
    return directoryRecord;
  }
  return record;
}
