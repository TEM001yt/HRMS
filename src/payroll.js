export function daysInMonth(year, monthZeroBased) {
  return new Date(year, monthZeroBased + 1, 0).getDate();
}
export function unpaidDaysFromAttendance(records) {
  return records.reduce((days,record)=>{
    if(record.morning_status||record.evening_status){
      return days+[record.morning_status,record.evening_status].reduce((shiftDays,status)=>
        shiftDays+(status==="absent"||status==="unpaid_leave"?0.5:status==="half_day"?0.25:0),0);
    }
    return days+(record.status==="absent"||record.status==="unpaid_leave"?1:record.status==="half_day"?0.5:0);
  },0);
}
export function calculatePayroll({ monthlyGross, year, monthZeroBased, unpaidDays = 0,
  overtime = 0, bonus = 0, advanceRecovery = 0, statutoryDeductions = 0, otherDeductions = 0 }) {
  const calendarDays = daysInMonth(year, monthZeroBased);
  const dailyRate = Number(monthlyGross || 0) / calendarDays;
  const lop = dailyRate * Number(unpaidDays || 0);
  const grossEarnings = Number(monthlyGross || 0) + Number(overtime || 0) + Number(bonus || 0);
  const deductions = lop + Number(advanceRecovery || 0) +
    Number(statutoryDeductions || 0) + Number(otherDeductions || 0);
  return {
    calendarDays, dailyRate: round2(dailyRate), unpaidDays: Number(unpaidDays || 0),
    lopDeduction: round2(lop), grossEarnings: round2(grossEarnings),
    totalDeductions: round2(deductions), netPay: round2(Math.max(0, grossEarnings - deductions))
  };
}
export function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
