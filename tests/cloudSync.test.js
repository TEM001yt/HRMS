import assert from "node:assert/strict";
import test from "node:test";
import { fetchAllRows, mergePendingChanges, permittedSyncTables, syncPendingChanges } from "../src/cloudSync.js";
import { getQueue, queueOffline } from "../src/storage.js";

function installLocalStorage() {
  const values = new Map();
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value))
  };
}

test("offline changes are scoped to their signed-in user", async () => {
  installLocalStorage();
  queueOffline("employees", "upsert", { id: "employee-a" }, "user-a");
  queueOffline("employees", "upsert", { id: "employee-b" }, "user-b");
  const saved = [];
  const client = {
    from: table => ({
      upsert: async payload => {
        saved.push({ table, payload });
        return { error: null };
      }
    })
  };

  assert.equal(await syncPendingChanges(client, "user-a"), 1);
  assert.deepEqual(saved, [{ table: "employees", payload: { id: "employee-a" } }]);
  assert.deepEqual(getQueue("user-a"), []);
  assert.equal(getQueue("user-b").length, 1);
});

test("queued upserts overlay cloud rows without duplicating matching IDs", () => {
  const merged = mergePendingChanges(
    { employees: [{ id: "employee-1", first_name: "Old" }] },
    [
      { table: "employees", operation: "upsert", payload: { id: "employee-1", first_name: "Updated" } },
      { table: "employees", operation: "upsert", payload: { id: "employee-2", first_name: "New" } }
    ]
  );

  assert.deepEqual(merged.employees, [
    { id: "employee-1", first_name: "Updated" },
    { id: "employee-2", first_name: "New" }
  ]);
});

test("sync skips queued records outside the signed-in role's permissions", async () => {
  installLocalStorage();
  queueOffline("attendance_records", "upsert", { id: "attendance-1" }, "manager");
  queueOffline("payroll_history", "upsert", { id: "payroll-1" }, "manager");
  const saved = [];
  const client = {
    from: table => ({
      upsert: async payload => {
        saved.push({ table, payload });
        return { error: null };
      }
    })
  };

  assert.equal(await syncPendingChanges(client,"manager",permittedSyncTables("manager")),1);
  assert.deepEqual(saved,[{table:"attendance_records",payload:{id:"attendance-1"}}]);
  assert.deepEqual(getQueue("manager").map(change=>change.table),["payroll_history"]);
});

test("cloud reads fetch every page instead of stopping at the first page", async () => {
  const rows = Array.from({ length: 501 }, (_, id) => ({ id: String(id) }));
  let pageCount = 0;
  const client = {
    from: () => ({
      select() { return this; },
      order() { return this; },
      range(start, end) {
        pageCount += 1;
        return Promise.resolve({ data: rows.slice(start, end + 1), error: null });
      }
    })
  };

  const fetched = await fetchAllRows(client, "employees");
  assert.equal(fetched.length, 501);
  assert.equal(pageCount, 2);
});
