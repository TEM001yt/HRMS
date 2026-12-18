import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { createWorkbook } from "../src/export.js";

test("workbook export includes the expected sheets and payroll values", () => {
  const workbook = createWorkbook({
    employees: [{
      employee_code: "EMP-001",
      first_name: "=1+1",
      last_name: "Patel",
      phone: "9876543210",
      email: "",
      department: "Kitchen",
      designation: "Chef",
      date_of_joining: "2026-01-01",
      status: "active",
      monthly_gross: 30000
    }],
    attendance: [],
    leaves: [],
    advances: [],
    advanceRecoveries: [],
    historicalPayroll: [],
    payroll: [{
      employee_code: "EMP-001",
      employee_name: "Patel",
      calendarDays: 31,
      monthlyGross: 30000,
      unpaidDays: 0.5,
      lopDeduction: 483.87,
      advanceAmount: 1000,
      advanceOutstanding: 800,
      advanceRecovery: 200,
      overtime: 0,
      bonus: 0,
      otherDeductions: 0,
      netPay: 29316.13,
      status: "active"
    }],
    month: "2026-01"
  });

  assert.deepEqual(workbook.SheetNames, [
    "Employee Master",
    "Attendance",
    "Leave Register",
    "Employee Advances",
    "Advance Recoveries",
    "Payroll History",
    "Payroll Summary"
  ]);

  const employeeCell = workbook.Sheets["Employee Master"].B2;
  assert.equal(employeeCell.v, "=1+1");
  assert.equal(employeeCell.t, "s");
  assert.equal(employeeCell.f, undefined);

  const [payrollRow] = XLSX.utils.sheet_to_json(workbook.Sheets["Payroll Summary"]);
  assert.equal(payrollRow.Employee_ID, "EMP-001");
  assert.equal(payrollRow.Month, "2026-01");
  assert.equal(payrollRow.Advance_Recovery, 200);
  assert.equal(payrollRow.Net_Pay, 29316.13);
});
