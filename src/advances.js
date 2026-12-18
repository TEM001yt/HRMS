function monthDates(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, "0")}`
  };
}

export function availableAdvanceBalance(employeeId, month, advances, recoveries) {
  const { start, end } = monthDates(month);
  const issued = advances
    .filter(advance => advance.employee_id === employeeId && advance.issue_date <= end)
    .reduce((total, advance) => total + Number(advance.amount || 0), 0);
  const repaid = recoveries
    .filter(recovery => recovery.employee_id === employeeId && recovery.payroll_month < start)
    .reduce((total, recovery) => total + Number(recovery.amount || 0), 0);
  return Math.max(0, Math.round((issued - repaid + Number.EPSILON) * 100) / 100);
}

export function advanceLedgerForMonth(advances, recoveries, month) {
  const { start, end } = monthDates(month);
  const eligible = advances.filter(advance => advance.issue_date <= end);
  const balances = new Map(eligible.map(advance => [advance.id, Number(advance.amount || 0)]));
  const orderedRecoveries = recoveries
    .filter(recovery => recovery.payroll_month <= start)
    .slice()
    .sort((a, b) => a.payroll_month.localeCompare(b.payroll_month));

  for (const recovery of orderedRecoveries) {
    let remaining = Number(recovery.amount || 0);
    const recoveryEnd = monthDates(recovery.payroll_month.slice(0, 7)).end;
    const employeeAdvances = eligible
      .filter(advance => advance.employee_id === recovery.employee_id && advance.issue_date <= recoveryEnd)
      .slice()
      .sort((a, b) => a.issue_date.localeCompare(b.issue_date) || a.id.localeCompare(b.id));

    for (const advance of employeeAdvances) {
      if (remaining <= 0) break;
      const balance = balances.get(advance.id) || 0;
      const applied = Math.min(balance, remaining);
      balances.set(advance.id, balance - applied);
      remaining -= applied;
    }
  }

  return eligible.map(advance => {
    const balance = Math.max(0, balances.get(advance.id) || 0);
    return {
      ...advance,
      recovered: Math.round((Number(advance.amount || 0) - balance + Number.EPSILON) * 100) / 100,
      balance: Math.round((balance + Number.EPSILON) * 100) / 100
    };
  });
}
