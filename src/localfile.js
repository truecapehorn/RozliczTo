// Magazyn danych w pliku lokalnym (telefon / komputer) oparty o File System Access API.
// Uchwyt do pliku jest zapamiętywany w IndexedDB, dzięki czemu po ponownym otwarciu
// aplikacji wystarczy jedno kliknięcie, aby przywrócić zgodę na dostęp do pliku.

const DB_NAME = "rozliczto-files";
const STORE_NAME = "handles";
const HANDLE_KEY = "data-file";
const PICKER_TYPES = [{ description: "RozliczTo (JSON)", accept: { "application/json": [".json"] } }];
const PERMISSION = { mode: "readwrite" };

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = action(db.transaction(STORE_NAME, mode).objectStore(STORE_NAME));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export const indexedDbPersistence = {
  get: () => withStore("readonly", store => store.get(HANDLE_KEY)),
  set: handle => withStore("readwrite", store => store.put(handle, HANDLE_KEY)),
  clear: () => withStore("readwrite", store => store.delete(HANDLE_KEY))
};

export class LocalFileStore {
  constructor({ persistence = indexedDbPersistence, env = globalThis } = {}) {
    this.persistence = persistence;
    this.env = env;
    this.handle = null;
  }

  // Chrome/Edge na komputerze. Chrome na Androidzie tego API nie udostępnia.
  get isSupported() {
    return typeof this.env.showOpenFilePicker === "function"
      && typeof this.env.showSaveFilePicker === "function";
  }

  get name() {
    return this.handle?.name || "";
  }

  async load() {
    try {
      this.handle = (await this.persistence.get()) || null;
    } catch {
      this.handle = null;
    }
    return this.handle;
  }

  async setHandle(handle) {
    this.handle = handle;
    await this.persistence.set(handle);
  }

  async clear() {
    this.handle = null;
    await this.persistence.clear();
  }

  async pickExisting() {
    const [handle] = await this.env.showOpenFilePicker({ types: PICKER_TYPES, multiple: false });
    await this.setHandle(handle);
    await this.requestPermission();
    return handle;
  }

  async createNew(suggestedName = "RozliczTo.json") {
    const handle = await this.env.showSaveFilePicker({ suggestedName, types: PICKER_TYPES });
    await this.setHandle(handle);
    await this.requestPermission();
    return handle;
  }

  async hasPermission() {
    if (!this.handle) return false;
    if (typeof this.handle.queryPermission !== "function") return true;
    return (await this.handle.queryPermission(PERMISSION)) === "granted";
  }

  // Musi być wywołane w reakcji na kliknięcie użytkownika.
  async requestPermission() {
    if (!this.handle) return false;
    if (typeof this.handle.requestPermission !== "function") return true;
    return (await this.handle.requestPermission(PERMISSION)) === "granted";
  }

  requireHandle() {
    if (!this.handle) throw new Error("Nie wybrano pliku z danymi.");
    return this.handle;
  }

  async read() {
    const file = await this.requireHandle().getFile();
    return file.text();
  }

  async write(data) {
    const writable = await this.requireHandle().createWritable();
    try {
      await writable.write(JSON.stringify(data, null, 2));
    } finally {
      await writable.close();
    }
  }
}
