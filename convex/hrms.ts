import { mutation, query } from "./_generated/server";
import {
  activeProfileForUser,
  attendanceRoles,
  employeeRoles,
  projectEmployeeForRole,
  requireEmployee,
  requireProfile,
} from "./authz";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";

const attendanceStatus = v.union(
  v.literal("present"),
  v.literal("absent"),
  v.literal("half_day"),
  v.literal("paid_leave"),
  v.literal("unpaid_leave"),
  v.literal("weekly_off"),
  v.literal("holiday"),
);
const maxWorkspaceRows = 1000;

function assertWorkspaceSize<T>(rows: T[], table: string) {
  if (rows.length > maxWorkspaceRows) {
    throw new Error(`This branch has more than ${maxWorkspaceRows} records in ${table}; narrow the query before loading.`);
  }
  return rows;
}

function isMoneyAmountValid(amount: number) {
  return Number.isFinite(amount) && amount >= 0;
}

function monthEnd(monthStart: string) {
  const match = /^(\d{4})-(\d{2})-01$/.exec(monthStart);
  if (!match) throw new Error("Payroll month must be the first day of a valid month.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) throw new Error("Payroll month is invalid.");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}`;
}

function unpaidDays(records: Array<{
  status: string;
  morning_status?: string | null;
  evening_status?: string | null;
}>) {
  return records.reduce((days, record) => {
    if (record.morning_status || record.evening_status) {
      return days + [record.morning_status, record.evening_status].reduce(
        (shiftDays, status) => shiftDays +
          (status === "absent" || status === "unpaid_leave" ? 0.5 : status === "half_day" ? 0.25 : 0),
        0,
      );
    }
    return days + (record.status === "absent" || record.status === "unpaid_leave"
      ? 1
      : record.status === "half_day" ? 0.5 : 0);
  }, 0);
}

export const getWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const active = await activeProfileForUser(ctx, userId);
    if (!active) return { status: "pending" as const };
    const { profile, branch } = active;
    if (profile.role === "employee") return { status: "employee" as const };

    const [employeeDocs, attendanceDocs, leaveDocs] = await Promise.all([
      ctx.db.query("employees")
        .withIndex("by_branch", (q) => q.eq("branchId", profile.branch_id))
        .take(maxWorkspaceRows + 1),
      ctx.db.query("attendanceRecords")
        .withIndex("by_branch", (q) => q.eq("branchId", profile.branch_id))
        .take(maxWorkspaceRows + 1),
      ctx.db.query("leaveRecords")
        .withIndex("by_branch", (q) => q.eq("branchId", profile.branch_id))
        .take(maxWorkspaceRows + 1),
    ]);
    assertWorkspaceSize(employeeDocs, "employees");
    assertWorkspaceSize(attendanceDocs, "attendance");
    assertWorkspaceSize(leaveDocs, "leave");
    const employeeRows = employeeDocs.map((employee) => projectEmployeeForRole(profile.role, employee));
    const attendanceRows = attendanceDocs.map(({ _id, _creationTime, branchId, ...row }) => row);
    const leaveRows = leaveDocs.map(({ _id, _creationTime, branchId, ...row }) => row);

    if (profile.role === "manager") {
      return {
        status: "ready" as const,
        profile: { full_name: profile.full_name, role: profile.role },
        branchName: branch.name,
        employees: employeeRows,
        attendance: attendanceRows,
        leaves: leaveRows,
        advances: [],
        advanceRecoveries: [],
        historicalPayroll: [],
      };
    }

    const [advanceDocs, recoveryDocs, historyDocs] = await Promise.all([
      ctx.db.query("employeeAdvances")
        .withIndex("by_branch", (q) => q.eq("branchId", profile.branch_id))
        .take(maxWorkspaceRows + 1),
      ctx.db.query("advanceRepayments")
        .withIndex("by_branch", (q) => q.eq("branchId", profile.branch_id))
        .take(maxWorkspaceRows + 1),
      ctx.db.query("payrollHistory")
        .withIndex("by_branch", (q) => q.eq("branchId", profile.branch_id))
        .take(maxWorkspaceRows + 1),
    ]);
    assertWorkspaceSize(advanceDocs, "advances");
    assertWorkspaceSize(recoveryDocs, "advance recoveries");
    assertWorkspaceSize(historyDocs, "payroll history");
    return {
      status: "ready" as const,
      profile: { full_name: profile.full_name, role: profile.role },
      branchName: branch.name,
      employees: employeeRows,
      attendance: attendanceRows,
      leaves: leaveRows,
      advances: advanceDocs.map(({ _id, _creationTime, branchId, ...row }) => row),
      advanceRecoveries: recoveryDocs.map(({ _id, _creationTime, branchId, ...row }) => row),
      historicalPayroll: historyDocs.map(({ _id, _creationTime, branchId, ...row }) => row),
    };
  },
});

const employeeInput = v.object({
  id: v.string(),
  employee_code: v.string(),
  first_name: v.string(),
  last_name: v.string(),
  phone: v.string(),
  email: v.string(),
  department: v.string(),
  designation: v.string(),
  date_of_joining: v.string(),
  status: v.union(v.literal("active"), v.literal("inactive"), v.literal("terminated")),
  monthly_gross: v.number(),
});

export const saveEmployee = mutation({
  args: { employee: employeeInput },
  handler: async (ctx, { employee }) => {
    const { profile } = await requireProfile(ctx, employeeRoles);
    if (!employee.id || !employee.employee_code || !employee.first_name || employee.monthly_gross < 0) {
      throw new Error("Employee details are invalid.");
    }
    const duplicateCode = await ctx.db
      .query("employees")
      .withIndex("by_branch_code", (q) =>
        q.eq("branchId", profile.branch_id).eq("employee_code", employee.employee_code),
      )
      .unique();
    if (duplicateCode && duplicateCode.id !== employee.id) {
      throw new Error("An employee with this code already exists in the branch.");
    }
    const existing = await ctx.db
      .query("employees")
      .withIndex("by_branch_id", (q) =>
        q.eq("branchId", profile.branch_id).eq("id", employee.id),
      )
      .unique();
    const value = { ...employee, branchId: profile.branch_id };
    if (existing) await ctx.db.patch(existing._id, value);
    else await ctx.db.insert("employees", value);
  },
});

const attendanceInput = v.object({
  id: v.string(),
  employee_id: v.string(),
  employee_code: v.string(),
  employee_name: v.string(),
  work_date: v.string(),
  status: attendanceStatus,
  morning_status: v.union(attendanceStatus, v.null()),
  evening_status: v.union(attendanceStatus, v.null()),
  check_in: v.union(v.string(), v.null()),
  check_out: v.union(v.string(), v.null()),
  evening_check_in: v.union(v.string(), v.null()),
  evening_check_out: v.union(v.string(), v.null()),
  notes: v.string(),
});

export const saveAttendanceBatch = mutation({
  args: { records: v.array(attendanceInput) },
  handler: async (ctx, { records }) => {
    const { profile } = await requireProfile(ctx, attendanceRoles);
    for (const record of records) {
      await requireEmployee(ctx, profile.branch_id, record.employee_id);
      const byDate = await ctx.db
        .query("attendanceRecords")
        .withIndex("by_branch_employee_date", (q) =>
          q.eq("branchId", profile.branch_id)
            .eq("employee_id", record.employee_id)
            .eq("work_date", record.work_date),
        )
        .unique();
      const byId = await ctx.db
        .query("attendanceRecords")
        .withIndex("by_branch_id", (q) =>
          q.eq("branchId", profile.branch_id).eq("id", record.id),
        )
        .unique();
      const existing = byDate || byId;
      if (existing && existing.employee_id !== record.employee_id) {
        throw new Error("The attendance record ID belongs to another employee.");
      }
      const value = { ...record, branchId: profile.branch_id };
      if (existing) await ctx.db.patch(existing._id, value);
      else await ctx.db.insert("attendanceRecords", value);
    }
  },
});

const leaveInput = v.object({
  id: v.string(),
  employee_id: v.string(),
  employee_code: v.string(),
  employee_name: v.string(),
  leave_type: v.string(),
  start_date: v.string(),
  end_date: v.string(),
  day_count: v.number(),
  paid: v.boolean(),
  reason: v.string(),
  status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.literal("cancelled")),
});

export const saveLeave = mutation({
  args: { leave: leaveInput },
  handler: async (ctx, { leave }) => {
    const { profile } = await requireProfile(ctx, attendanceRoles);
    await requireEmployee(ctx, profile.branch_id, leave.employee_id);
    if (leave.day_count <= 0 || leave.end_date < leave.start_date) {
      throw new Error("Leave dates and day count are invalid.");
    }
    const existing = await ctx.db
      .query("leaveRecords")
      .withIndex("by_branch_id", (q) =>
        q.eq("branchId", profile.branch_id).eq("id", leave.id),
      )
      .unique();
    const value = { ...leave, status: "pending" as const, branchId: profile.branch_id };
    if (existing) await ctx.db.patch(existing._id, value);
    else await ctx.db.insert("leaveRecords", value);
  },
});

export const updateLeaveStatus = mutation({
  args: { id: v.string(), status: v.union(v.literal("approved"), v.literal("rejected")) },
  handler: async (ctx, { id, status }) => {
    const { profile } = await requireProfile(ctx, attendanceRoles);
    const leave = await ctx.db
      .query("leaveRecords")
      .withIndex("by_branch_id", (q) =>
        q.eq("branchId", profile.branch_id).eq("id", id),
      )
      .unique();
    if (!leave) throw new Error("Leave record not found in your branch.");
    await ctx.db.patch(leave._id, { status });
  },
});

const advanceInput = v.object({
  id: v.string(),
  employee_id: v.string(),
  employee_code: v.string(),
  employee_name: v.string(),
  amount: v.number(),
  issue_date: v.string(),
  notes: v.string(),
});

export const saveAdvance = mutation({
  args: { advance: advanceInput },
  handler: async (ctx, { advance }) => {
    const { profile } = await requireProfile(ctx, employeeRoles);
    await requireEmployee(ctx, profile.branch_id, advance.employee_id);
    if (!Number.isFinite(advance.amount) || advance.amount <= 0) {
      throw new Error("Advance amount must be greater than zero.");
    }
    const existing = await ctx.db
      .query("employeeAdvances")
      .withIndex("by_branch_id", (q) =>
        q.eq("branchId", profile.branch_id).eq("id", advance.id),
      )
      .unique();
    const value = { ...advance, branchId: profile.branch_id };
    if (existing) await ctx.db.patch(existing._id, value);
    else await ctx.db.insert("employeeAdvances", value);
  },
});

const repaymentInput = v.object({
  id: v.string(),
  employee_id: v.string(),
  employee_code: v.string(),
  employee_name: v.string(),
  payroll_month: v.string(),
  amount: v.number(),
});

export const saveAdvanceRecoveries = mutation({
  args: { recoveries: v.array(repaymentInput) },
  handler: async (ctx, { recoveries }) => {
    const { profile } = await requireProfile(ctx, employeeRoles);
    for (const recovery of recoveries) {
      await requireEmployee(ctx, profile.branch_id, recovery.employee_id);
      if (!isMoneyAmountValid(recovery.amount)) throw new Error("Recovery amount is invalid.");
      const end = monthEnd(recovery.payroll_month);
      const advances = await ctx.db
        .query("employeeAdvances")
        .withIndex("by_branch_employee_date", (q) =>
          q.eq("branchId", profile.branch_id).eq("employee_id", recovery.employee_id),
        )
        .collect();
      const repayments = await ctx.db
        .query("advanceRepayments")
        .withIndex("by_branch_employee_month", (q) =>
          q.eq("branchId", profile.branch_id).eq("employee_id", recovery.employee_id),
        )
        .collect();
      const issued = advances
        .filter((advance) => advance.issue_date <= end)
        .reduce((sum, advance) => sum + advance.amount, 0);
      const repaidBeforeMonth = repayments
        .filter((item) => item.payroll_month < recovery.payroll_month)
        .reduce((sum, item) => sum + item.amount, 0);
      const outstanding = Math.max(0, Math.round((issued - repaidBeforeMonth + Number.EPSILON) * 100) / 100);
      const employee = await requireEmployee(ctx, profile.branch_id, recovery.employee_id);
      const [yearText, monthText] = recovery.payroll_month.split("-");
      const year = Number(yearText);
      const month = Number(monthText);
      const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const attendance = await ctx.db
        .query("attendanceRecords")
        .withIndex("by_branch_employee_date", (q) =>
          q.eq("branchId", profile.branch_id)
            .eq("employee_id", recovery.employee_id)
            .gte("work_date", `${yearText}-${monthText}-01`)
            .lte("work_date", end),
        )
        .collect();
      const unpaid = unpaidDays(attendance);
      const basePay = Math.max(
        0,
        Math.round((employee.monthly_gross - employee.monthly_gross / days * unpaid + Number.EPSILON) * 100) / 100,
      );
      if (recovery.amount > Math.min(outstanding, basePay)) {
        throw new Error("Recovery cannot exceed the outstanding advance balance or this month's net pay.");
      }
      const sameMonth = repayments.find((item) => item.payroll_month === recovery.payroll_month);
      const byId = await ctx.db
        .query("advanceRepayments")
        .withIndex("by_branch_id", (q) =>
          q.eq("branchId", profile.branch_id).eq("id", recovery.id),
        )
        .unique();
      const existing = sameMonth || byId;
      if (existing && existing.employee_id !== recovery.employee_id) {
        throw new Error("The recovery record belongs to another employee.");
      }
      const value = { ...recovery, branchId: profile.branch_id };
      if (existing) await ctx.db.patch(existing._id, value);
      else await ctx.db.insert("advanceRepayments", value);
    }
  },
});

const payrollHistoryInput = v.object({
  id: v.string(),
  employee_id: v.string(),
  employee_code: v.string(),
  employee_name: v.string(),
  payroll_month: v.string(),
  gross_earnings: v.number(),
  lop_deduction: v.number(),
  advance_recovery: v.number(),
  other_deductions: v.number(),
  net_pay: v.number(),
  payment_date: v.union(v.string(), v.null()),
  notes: v.string(),
});

export const savePayrollHistory = mutation({
  args: { record: payrollHistoryInput },
  handler: async (ctx, { record }) => {
    const { profile } = await requireProfile(ctx, employeeRoles);
    await requireEmployee(ctx, profile.branch_id, record.employee_id);
    monthEnd(record.payroll_month);
    const amounts = [
      record.gross_earnings,
      record.lop_deduction,
      record.advance_recovery,
      record.other_deductions,
      record.net_pay,
    ];
    if (amounts.some((amount) => !isMoneyAmountValid(amount))) {
      throw new Error("Payroll history amounts must be valid non-negative numbers.");
    }
    const byMonth = await ctx.db
      .query("payrollHistory")
      .withIndex("by_branch_employee_month", (q) =>
        q.eq("branchId", profile.branch_id)
          .eq("employee_id", record.employee_id)
          .eq("payroll_month", record.payroll_month),
      )
      .unique();
    const byId = await ctx.db
      .query("payrollHistory")
      .withIndex("by_branch_id", (q) =>
        q.eq("branchId", profile.branch_id).eq("id", record.id),
      )
      .unique();
    const existing = byMonth || byId;
    if (existing && existing.employee_id !== record.employee_id) {
      throw new Error("The payroll history record belongs to another employee.");
    }
    const value = { ...record, branchId: profile.branch_id };
    if (existing) await ctx.db.patch(existing._id, value);
    else await ctx.db.insert("payrollHistory", value);
  },
});
