import assert from "node:assert/strict";
import test from "node:test";
import { unpaidDaysFromAttendance } from "../src/payroll.js";

test("payroll counts unpaid morning and evening shifts independently", () => {
  const unpaidDays = unpaidDaysFromAttendance([
    { morning_status: "absent", evening_status: "present" },
    { morning_status: "half_day", evening_status: "unpaid_leave" },
    { status: "absent" }
  ]);

  assert.equal(unpaidDays, 2.25);
});
