import test from "node:test";
import assert from "node:assert/strict";
import { LocalFileStore } from "../src/localfile.js";

function memoryPersistence() {
  let stored = null;
  return {
    get: async () => stored,
    set: async handle => { stored = handle; },
    clear: async () => { stored = null; }
  };
}

function fakeHandle({ text = "", permission = "granted" } = {}) {
  const handle = {
    name: "RozliczTo.json",
    text,
    permission,
    async queryPermission() { return handle.permission; },
    async requestPermission() { handle.permission = "granted"; return "granted"; },
    async getFile() { return { text: async () => handle.text }; },
    async createWritable() {
      let buffer = "";
      return { write: async chunk => { buffer += chunk; }, close: async () => { handle.text = buffer; } };
    }
  };
  return handle;
}

test("isSupported wymaga obu okien wyboru pliku", () => {
  assert.equal(new LocalFileStore({ env: {} }).isSupported, false);
  assert.equal(new LocalFileStore({ env: { showOpenFilePicker() {}, showSaveFilePicker() {} } }).isSupported, true);
});

test("zapisuje i odczytuje dane z pliku", async () => {
  const store = new LocalFileStore({ persistence: memoryPersistence(), env: {} });
  await store.setHandle(fakeHandle());
  await store.write({ version: 1, operations: [] });
  assert.deepEqual(JSON.parse(await store.read()), { version: 1, operations: [] });
});

test("uchwyt pliku jest przywracany z pamięci trwałej", async () => {
  const persistence = memoryPersistence();
  await new LocalFileStore({ persistence, env: {} }).setHandle(fakeHandle());
  const restored = new LocalFileStore({ persistence, env: {} });
  assert.equal(restored.handle, null);
  await restored.load();
  assert.equal(restored.name, "RozliczTo.json");
});

test("zgoda na dostęp: query nie prosi, request przywraca", async () => {
  const store = new LocalFileStore({ persistence: memoryPersistence(), env: {} });
  await store.setHandle(fakeHandle({ permission: "prompt" }));
  assert.equal(await store.hasPermission(), false);
  assert.equal(await store.requestPermission(), true);
  assert.equal(await store.hasPermission(), true);
});

test("bez wybranego pliku odczyt zgłasza błąd", async () => {
  const store = new LocalFileStore({ persistence: memoryPersistence(), env: {} });
  await assert.rejects(() => store.read(), /Nie wybrano pliku/);
});
