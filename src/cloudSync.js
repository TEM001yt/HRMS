import { clearQueue, getQueue } from "./storage.js";

export const cloudTableState = {
  employees: "employees",
  employee_directory: "employees",
  attendance_records: "attendance",
  leave_records: "leaves",
  employee_advances: "advances",
  advance_repayments: "advanceRecoveries",
  payroll_history: "historicalPayroll"
};

export function permittedSyncTables(role) {
  if (role === "manager") return ["attendance_records","leave_records"];
  if (["owner","admin","hr"].includes(role)) {
    return ["employees","attendance_records","leave_records","employee_advances","advance_repayments","payroll_history"];
  }
  return [];
}

export async function fetchAllRows(client, table) {
  if (!Object.prototype.hasOwnProperty.call(cloudTableState, table)) {
    throw new Error(`Unsupported cloud table: ${table}`);
  }

  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client
      .from(table)
      .select("*")
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`Could not load ${table}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}

export function mergePendingChanges(snapshot, pendingChanges) {
  const merged = { ...snapshot };
  for (const change of pendingChanges) {
    const stateKey = change && Object.prototype.hasOwnProperty.call(cloudTableState,change.table)
      ? cloudTableState[change.table]
      : null;
    if (!change || change.operation !== "upsert" || !stateKey || !change.payload?.id) {
      throw new Error("An offline change cannot be restored because its table or operation is unsupported.");
    }

    const rows = [...(merged[stateKey] || [])];
    const rowIndex = rows.findIndex(row => row.id === change.payload.id);
    if (rowIndex < 0) rows.push(change.payload);
    else rows[rowIndex] = { ...rows[rowIndex], ...change.payload };
    merged[stateKey] = rows;
  }
  return merged;
}

export async function syncPendingChanges(client, userId, allowedTables = permittedSyncTables("hr")) {
  const pending = getQueue(userId);
  for (const change of pending) {
    if (!change || !Object.prototype.hasOwnProperty.call(cloudTableState,change.table)) {
      throw new Error("An offline change cannot be synced because its table is unsupported.");
    }
  }
  const eligible = pending.filter(change => allowedTables.includes(change.table));
  for (const change of eligible) {
    const stateKey = change && Object.prototype.hasOwnProperty.call(cloudTableState,change.table)
      ? cloudTableState[change.table]
      : null;
    if (change.operation !== "upsert" || !stateKey) {
      throw new Error("An offline change cannot be synced because its table or operation is unsupported.");
    }
    const { error } = await client.from(change.table).upsert(change.payload);
    if (error) throw new Error(`Could not sync ${change.table}: ${error.message}`);
  }
  clearQueue(userId,eligible.map(change=>change.id));
  return eligible.length;
}
