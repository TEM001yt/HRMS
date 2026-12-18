import { defineSchema, defineTable } from "convex/server";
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

export default defineSchema({
  users: defineTable({}),
  branches: defineTable({
    branch_code: v.string(),
    name: v.string(),
    address: v.optional(v.string()),
    timezone: v.string(),
    is_active: v.boolean(),
  }).index("by_branch_code", ["branch_code"]),
  hrProfiles: defineTable({
    authUserId: v.id("users"),
    full_name: v.string(),
    role: v.union(
      v.literal("owner"),
      v.literal("admin"),
      v.literal("hr"),
      v.literal("manager"),
      v.literal("employee"),
    ),
    branch_id: v.id("branches"),
    is_active: v.boolean(),
  }).index("by_auth_user", ["authUserId"]),
  employees: defineTable({
    id: v.string(),
    branchId: v.id("branches"),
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
  })
    .index("by_branch", ["branchId"])
    .index("by_branch_id", ["branchId", "id"])
    .index("by_branch_code", ["branchId", "employee_code"]),
  attendanceRecords: defineTable({
    id: v.string(),
    branchId: v.id("branches"),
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
  })
    .index("by_branch", ["branchId"])
    .index("by_branch_id", ["branchId", "id"])
    .index("by_branch_employee_date", ["branchId", "employee_id", "work_date"]),
  leaveRecords: defineTable({
    id: v.string(),
    branchId: v.id("branches"),
    employee_id: v.string(),
    employee_code: v.string(),
    employee_name: v.string(),
    leave_type: v.string(),
    start_date: v.string(),
    end_date: v.string(),
    day_count: v.number(),
    paid: v.boolean(),
    reason: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("cancelled"),
    ),
  })
    .index("by_branch", ["branchId"])
    .index("by_branch_id", ["branchId", "id"]),
  employeeAdvances: defineTable({
    id: v.string(),
    branchId: v.id("branches"),
    employee_id: v.string(),
    employee_code: v.string(),
    employee_name: v.string(),
    amount: v.number(),
    issue_date: v.string(),
    notes: v.string(),
  })
    .index("by_branch", ["branchId"])
    .index("by_branch_id", ["branchId", "id"])
    .index("by_branch_employee_date", ["branchId", "employee_id", "issue_date"]),
  advanceRepayments: defineTable({
    id: v.string(),
    branchId: v.id("branches"),
    employee_id: v.string(),
    employee_code: v.string(),
    employee_name: v.string(),
    payroll_month: v.string(),
    amount: v.number(),
  })
    .index("by_branch", ["branchId"])
    .index("by_branch_id", ["branchId", "id"])
    .index("by_branch_employee_month", ["branchId", "employee_id", "payroll_month"]),
  payrollHistory: defineTable({
    id: v.string(),
    branchId: v.id("branches"),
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
  })
    .index("by_branch", ["branchId"])
    .index("by_branch_id", ["branchId", "id"])
    .index("by_branch_employee_month", ["branchId", "employee_id", "payroll_month"]),
});