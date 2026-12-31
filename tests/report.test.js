import test from "node:test";
import assert from "node:assert/strict";
import { buildPrintReport } from "../src/report.js";

const ops = [
  { type: "payment", description: "Gaz", entity: "Tata", amountCents: 71428, date: "2026-12-09" },
  { type: "return", description: "Oddane", entity: "Tata", amountCents: 50000, date: "2026-12-07" },
  { type: "payment", description: "Prąd", entity: "Mama", amountCents: 10000, date: "2026-12-08" }
];

test("raport zawiera osobę, okres, saldo i wykaz", () => {
  const html = buildPrintReport(ops, { periodName: "grudzień 2026", rangeFrom: "2026-12-01", rangeTo: "2026-12-31", filters: {} });
  assert.match(html, /Zestawienie rozliczeń/);
  assert.match(html, /01\.12\.2026 – 31\.12\.2026/);
  assert.match(html, /Wszyscy \(2\)/);
  assert.match(html, /Podsumowanie według osób/);
  assert.match(html, /Oddane/);
});

test("raport dla jednej osoby nie ma kolumny Z kim i escapuje HTML", () => {
  const html = buildPrintReport([{ ...ops[0], description: "<b>x</b>" }], { periodName: "x", filters: { name: "Tata" } });
  assert.doesNotMatch(html, /<th>Z kim<\/th>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
});

test("raport dodaje kolumnę salda narastającego", () => {
  const html = buildPrintReport([
    { type: "payment", description: "Nowsza opłata", entity: "Tata", amountCents: 10000, date: "2026-12-09" },
    { type: "return", description: "Zwrot", entity: "Tata", amountCents: 3000, date: "2026-12-07" }
  ], { periodName: "grudzień 2026", filters: { name: "Tata" } });
  assert.match(html, /<th class="r pr-balance">Saldo<\/th>/);
  assert.match(html, /Nowsza opłata[\s\S]*100,00\s*zł[\s\S]*70,00\s*zł/);
  assert.match(html, /Zwrot[\s\S]*−30,00\s*zł[\s\S]*-30,00\s*zł/);
});

test("raport zawiera wykresy statystyk dla operacji okresu", () => {
  const html = buildPrintReport(ops, { periodName: "grudzień 2026", filters: {} });
  assert.match(html, /Statystyki okresu/);
  assert.match(html, /Opłaty i zwroty miesięcznie/);
  assert.match(html, /Saldo narastające/);
  assert.match(html, /Opłaty według kategorii/);
  assert.match(html, /Koszty mediów miesięcznie/);
  assert.match(html, /<svg/);
});

test("saldo w obrębie jednego dnia narasta od dołu tabeli", () => {
  const item = (date, type, amountCents) => ({ date, type, amountCents, description: "x", entity: "Tata" });
  const html = buildPrintReport([
    item("2026-12-07", "return", 50000),
    item("2026-11-30", "payment", 11700),
    item("2026-11-30", "return", 130000)
  ], {});
  const balances = [...html.matchAll(/pr-balance"><strong>([^<]*)/g)].map(match => match[1].replace(/\s/g, ""));
  assert.deepEqual(balances, ["-1683,00zł", "-1183,00zł", "-1300,00zł"]);
});
