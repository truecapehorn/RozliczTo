import test from "node:test";
import assert from "node:assert/strict";
import {
  filterOperations,
  getPeriodRange,
  moneyToCents,
  operationBalance,
  periodLabel
} from "../src/core.js";

test("moneyToCents supports comma and dot", () => {
  assert.equal(moneyToCents("123,45"), 12345);
  assert.equal(moneyToCents("123.45"), 12345);
  assert.equal(moneyToCents("1 234,50"), 123450);
});

test("operationBalance subtracts returns", () => {
  const operations = [
    { type: "payment", amountCents: 80000 },
    { type: "payment", amountCents: 25000 },
    { type: "return", amountCents: 30000 }
  ];
  assert.equal(operationBalance(operations), 75000);
});

test("monthly filter selects only current month", () => {
  const date = new Date(2026, 0, 15);
  const operations = [
    { date: "2025-12-31", amountCents: 100, type: "payment" },
    { date: "2026-01-10", amountCents: 200, type: "payment" },
    { date: "2026-02-01", amountCents: 300, type: "payment" }
  ];
  assert.deepEqual(filterOperations(operations, "monthly", 0, date).map(item => item.date), ["2026-01-10"]);
});

test("quarter range covers three months", () => {
  const range = getPeriodRange("quarterly", 0, new Date(2026, 1, 10));
  assert.equal(range.start, "2026-01-01");
  assert.equal(range.end, "2026-03-31");
});

test("periodLabel is Polish and human readable", () => {
  assert.equal(periodLabel("yearly", 0, new Date(2026, 5, 1)), "2026");
  assert.match(periodLabel("monthly", 0, new Date(2026, 5, 1)), /2026/);
});
