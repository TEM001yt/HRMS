import assert from "node:assert/strict";
import test from "node:test";
import { advanceLedgerForMonth, availableAdvanceBalance } from "../src/advances.js";
import { calculatePayroll } from "../src/payroll.js";

const advances = [
  { id: "advance-1", employee_id: "employee-1", issue_date: "2026-01-15", amount: 100 },
  { id: "advance-2", employee_id: "employee-1", issue_date: "2026-02-05", amount: 200 }
];

test("available balance excludes this month's recovery until it is saved", () => {
  const recoveries = [
    { employee_id: "employee-1", payroll_month: "2026-02-01", amount: 50 }
  ];

  assert.equal(availableAdvanceBalance("employee-1", "2026-02", advances, recoveries), 300);
  assert.equal(availableAdvanceBalance("employee-1", "2026-03", advances, recoveries), 250);
});

test("monthly recoveries reduce the oldest eligible advance first", () => {
  const recoveries = [
    { employee_id: "employee-1", payroll_month: "2026-02-01", amount: 50 },
    { employee_id: "employee-1", payroll_month: "2026-03-01", amount: 100 }
  ];
  const ledger = advanceLedgerForMonth(advances, recoveries, "2026-03");

  assert.deepEqual(
    ledger.map(({ id, recovered, balance }) => ({ id, recovered, balance })),
    [
      { id: "advance-1", recovered: 100, balance: 0 },
      { id: "advance-2", recovered: 50, balance: 150 }
    ]
  );
});

test("saved advance recovery reduces payroll net pay", () => {
  const payroll = calculatePayroll({
    monthlyGross: 31000,
    year: 2026,
    monthZeroBased: 0,
    advanceRecovery: 500
  });

  assert.equal(payroll.totalDeductions, 500);
  assert.equal(payroll.netPay, 30500);
});
