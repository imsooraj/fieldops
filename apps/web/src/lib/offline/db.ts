// Minimal promise wrapper over IndexedDB. Everything here is cleared on logout.

export type StoreName = "drafts" | "queue" | "snapshots";

let connection: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("fieldops", 1);

    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts");
      request.result.createObjectStore("queue", { keyPath: "id" });
      request.result.createObjectStore("snapshots");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return connection;
}

async function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  operation: (objectStore: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const database = await open();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, mode);
    const request = operation(transaction.objectStore(store));

    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
  });
}

// IndexedDB can be unavailable (private mode, tests); offline support then
// switches off instead of breaking the online app.
export const offlineSupported = () => typeof indexedDB !== "undefined";

export const idb = {
  get: <T>(store: StoreName, key: string) =>
    run<T | undefined>(store, "readonly", (s) => s.get(key)),
  all: <T>(store: StoreName) => run<T[]>(store, "readonly", (s) => s.getAll()),
  put: (store: StoreName, value: unknown, key?: string) =>
    run(store, "readwrite", (s) => s.put(value, key)),
  delete: (store: StoreName, key: string) => run(store, "readwrite", (s) => s.delete(key)),
  clear: (store: StoreName) => run(store, "readwrite", (s) => s.clear()),
};

export async function clearOfflineData(): Promise<void> {
  if (!offlineSupported()) return;
  await Promise.all([idb.clear("drafts"), idb.clear("queue"), idb.clear("snapshots")]);
}

/*
 * Network first. When the network is unreachable (not when the server says no),
 * fall back to the last copy saved on this device.
 */
export async function withSnapshot<T>(key: string, load: () => Promise<T>): Promise<T> {
  try {
    const value = await load();
    if (offlineSupported()) await idb.put("snapshots", value, key).catch(() => undefined);
    return value;
  } catch (error) {
    if (error instanceof TypeError && offlineSupported()) {
      const saved = await idb.get<T>("snapshots", key);
      if (saved !== undefined) return saved;
    }
    throw error;
  }
}
