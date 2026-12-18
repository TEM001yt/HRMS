const PREFIX = "restaurant_hrms_v1_";
export function createId() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();

  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === "function") {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function readLocal(key, fallback = []) {
  try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; }
  catch { return fallback; }
}
export function writeLocal(key, value) {
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}
export function queueOffline(table, operation, payload, userId) {
  if (!userId) throw new Error("A signed-in user is required to queue cloud changes.");
  const queue = readLocal("sync_queue", []);
  if (!Array.isArray(queue)) throw new Error("The offline sync queue is invalid and could not be updated.");
  queue.push({ id: createId(), user_id: userId, table, operation, payload, created_at: new Date().toISOString() });
  writeLocal("sync_queue", queue);
}
export function getQueue(userId) {
  if (!userId) return [];
  const queue = readLocal("sync_queue", []);
  return Array.isArray(queue) ? queue.filter(item => item?.user_id === userId) : [];
}
export function clearQueue(userId, syncedIds) {
  if (!userId) throw new Error("A signed-in user is required to clear cloud changes.");
  const queue = readLocal("sync_queue", []);
  if (!Array.isArray(queue)) throw new Error("The offline sync queue is invalid and could not be cleared.");
  const synced = syncedIds ? new Set(syncedIds) : null;
  writeLocal("sync_queue", queue.filter(item =>
    item?.user_id !== userId || (synced && !synced.has(item.id))
  ));
}
