import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("wersja w stopce PDF zgadza się z wersją cache", () => {
  const cache = read("../service-worker.js").match(/rozliczto-(v\d+)/)[1];
  assert.match(read("../styles.css"), new RegExp(`content: "RozliczTo ${cache}"`));
});

test("wersja w panelu bocznym zgadza się z wersją cache", () => {
  const cache = read("../service-worker.js").match(/rozliczto-(v\d+)/)[1];
  assert.match(read("../index.html"), new RegExp(`class="app-version">${cache}<`));
});
