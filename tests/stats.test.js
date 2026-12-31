import test from "node:test";
import assert from "node:assert/strict";
import { categorize, computeStats, monthRange, propertyOf } from "../src/stats.js";
import { niceScale } from "../src/charts.js";

const op = (type, description, amountCents, date, entity = "Tata") =>
  ({ id: `${type}-${description}-${date}-${amountCents}`, type, description, amountCents, date, entity });

test("categorize rozpoznaje kategorie mimo literówek i polskich znaków", () => {
  assert.equal(categorize("Gaz Czerwonego Kapturka"), "Gaz");
  assert.equal(categorize("PGNiG czerwonego"), "Gaz");
  assert.equal(categorize("pge klosin"), "Prąd");
  assert.equal(categorize("Prąd zambrowska"), "Prąd");
  assert.equal(categorize("woda dobrzyniewo"), "Woda");
  assert.equal(categorize("Podatek rolny"), "Podatki");
  assert.equal(categorize("Opłaty stałe"), "Opłaty stałe");
  assert.equal(categorize("Pożyczka"), "Pożyczki / korekty");
  assert.equal(categorize("Śmieci rajgród"), "Odpady");
  assert.equal(categorize("ncplus tv"), "TV / Internet / Telefon");
  assert.equal(categorize("uniqa przyczepa 1"), "Ubezpieczenia");
  assert.equal(categorize("Paliwo"), "Auto / paliwo");
  assert.equal(categorize("Bez opisu"), "Inne");
});

test("propertyOf wyciąga lokalizację z opisu", () => {
  assert.equal(propertyOf("Gaz Czerwonego Kapturka"), "Czerwonego Kapturka");
  assert.equal(propertyOf("pge kleosin"), "Zambrowska");
  assert.equal(propertyOf("Woda klosin"), "Zambrowska");
  assert.equal(propertyOf("PGE kolsin"), "Zambrowska");
  assert.equal(propertyOf("Prąd zambrowska"), "Zambrowska");
  assert.equal(propertyOf("Woda Rajgród"), "Rajgród");
  assert.equal(propertyOf("Paliwo"), null);
});

test("monthRange wypełnia luki i przechodzi przez granicę roku", () => {
  assert.deepEqual(monthRange("2022-11", "2023-02"), ["2022-11", "2022-12", "2023-01", "2023-02"]);
  assert.deepEqual(monthRange("", ""), []);
});

test("computeStats liczy sumy, saldo narastające i kategorie", () => {
  const ops = [
    op("payment", "gaz czerwonego", 10000, "2024-01-31"),
    op("payment", "pge czerwonego", 5000, "2024-01-15"),
    op("return", "oddane", 8000, "2024-03-10"),
    op("payment", "gaz czerwonego", 2000, "2025-02-01")
  ];
  const stats = computeStats(ops);
  assert.equal(stats.totals.payments, 17000);
  assert.equal(stats.totals.returns, 8000);
  assert.equal(stats.totals.balance, 9000);
  assert.equal(stats.months[0], "2024-01");
  assert.equal(stats.months.length, 14);
  assert.equal(stats.balanceSeries[0], 15000);
  assert.equal(stats.balanceSeries[1], 15000);
  assert.equal(stats.balanceSeries[2], 7000);
  assert.equal(stats.balanceSeries.at(-1), 9000);
  assert.deepEqual(stats.categories.map(c => [c.name, c.cents]), [["Gaz", 12000], ["Prąd", 5000]]);
  assert.deepEqual(stats.periods, ["2024", "2025"]);
  assert.deepEqual(stats.categoryByPeriod.Gaz, [10000, 2000]);
  assert.equal(stats.totals.peakMonth.month, "2024-01");
});

test("filtr roku ogranicza zestawienie, ale saldo liczy od początku danych", () => {
  const ops = [
    op("payment", "gaz", 10000, "2023-12-31"),
    op("payment", "gaz", 3000, "2024-02-10"),
    op("return", "oddane", 1000, "2024-02-20")
  ];
  const stats = computeStats(ops, { year: "2024" });
  assert.equal(stats.totals.payments, 3000);
  assert.equal(stats.months.length, 2);
  assert.equal(stats.balanceSeries.at(-1), 12000);
  assert.equal(stats.periodsAreMonths, true);
});

test("filtr nazwy pomija operacje innych osób", () => {
  const ops = [
    op("payment", "gaz", 10000, "2024-01-10", "Tata"),
    op("payment", "gaz", 4000, "2024-01-11", "Mama")
  ];
  const stats = computeStats(ops, { entity: "Mama" });
  assert.equal(stats.totals.payments, 4000);
  assert.equal(computeStats(ops).entities.length, 2);
});

test("puste dane nie powodują błędów", () => {
  const stats = computeStats([]);
  assert.equal(stats.totals.count, 0);
  assert.deepEqual(stats.months, []);
  assert.equal(stats.totals.peakMonth, null);
});

test("niceScale zwraca okrągłe wartości osi", () => {
  const scale = niceScale(0, 87);
  assert.equal(scale.min, 0);
  assert.ok(scale.max >= 87);
  assert.ok(scale.ticks.length >= 3);
});

test("pozycje „Stale” i literówka pgw trafiają do właściwych kategorii", () => {
  assert.equal(categorize("Stale"), "Opłaty stałe");
  assert.equal(categorize("pgw klosin"), "Prąd");
});
