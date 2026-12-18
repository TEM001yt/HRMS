import * as XLSX from "xlsx";
export function createWorkbook({ employees, attendance, leaves, advances, advanceRecoveries, historicalPayroll, payroll, month }) {
  const wb = XLSX.utils.book_new();
  const add = (name, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
  add("Employee Master", employees.map(e => ({
    Employee_ID:e.employee_code, First_Name:e.first_name, Last_Name:e.last_name,
    Phone:e.phone, Email:e.email, Department:e.department, Designation:e.designation,
    Joining_Date:e.date_of_joining, Status:e.status, Monthly_Gross_Salary:e.monthly_gross
  })));
  add("Attendance", attendance.map(a => ({
    Employee_ID:a.employee_code, Employee:a.employee_name, Date:a.work_date,
    Status:a.status, Morning_Status:a.morning_status||a.status, Evening_Status:a.evening_status||a.status,
    Morning_Check_In:a.check_in, Morning_Check_Out:a.check_out,
    Evening_Check_In:a.evening_check_in, Evening_Check_Out:a.evening_check_out, Notes:a.notes
  })));
  add("Leave Register", leaves.map(l => ({
    Employee_ID:l.employee_code, Employee:l.employee_name, Type:l.leave_type,
    Start_Date:l.start_date, End_Date:l.end_date, Days:l.day_count,
    Paid:l.paid ? "Yes":"No", Status:l.status
  })));
  add("Employee Advances", advances.map(a => ({
    Employee_ID:a.employee_code, Employee:a.employee_name, Issue_Date:a.issue_date,
    Advance_Amount:a.amount, Notes:a.notes
  })));
  add("Advance Recoveries", advanceRecoveries.map(r => ({
    Employee_ID:r.employee_code, Employee:r.employee_name, Payroll_Month:r.payroll_month,
    Recovered_Amount:r.amount
  })));
  add("Payroll History", historicalPayroll.map(p => ({
    Employee_ID:p.employee_code, Employee:p.employee_name, Payroll_Month:p.payroll_month,
    Gross_Earnings:p.gross_earnings, LOP_Deduction:p.lop_deduction,
    Advance_Recovery:p.advance_recovery, Other_Deductions:p.other_deductions,
    Net_Pay:p.net_pay, Payment_Date:p.payment_date, Notes:p.notes
  })));
  add("Payroll Summary", payroll.map(p => ({
    Employee_ID:p.employee_code, Employee:p.employee_name, Month:month,
    Calendar_Days:p.calendarDays, Monthly_Gross:p.monthlyGross,
    Unpaid_Days:p.unpaidDays, LOP_Deduction:p.lopDeduction,
    Advance_Amount:p.advanceAmount, Advance_Outstanding:p.advanceOutstanding,
    Advance_Recovery:p.advanceRecovery,
    Overtime:p.overtime, Bonus:p.bonus, Other_Deductions:p.otherDeductions,
    Net_Pay:p.netPay, Status:p.status
  })));
  return wb;
}

export function exportWorkbook(data) {
  const wb = createWorkbook(data);
  XLSX.writeFile(wb, `Restaurant-HRMS-${data.month}.xlsx`);
}
