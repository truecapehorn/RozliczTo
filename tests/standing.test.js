import test from "node:test";
import assert from "node:assert/strict";
import { bookDueOrders, nextDate } from "../src/standing.js";

const order = { id: "s1", entity: "Tata", description: "TV", amountCents: 11700, nextDate: "2027-01-13", frequency: "monthly" };
const base = { operations: [], standingOrders: [order], deletedRecords: [] };

test("przed terminem nic nie księguje", () => {
  assert.equal(bookDueOrders(base, "2027-01-12").changed, false);
});

test("księguje zaległe terminy z ich datami, tylko raz", () => {
  const first = bookDueOrders(base, "2027-02-13");
  assert.deepEqual(first.booked.map(item => item.date), ["2027-01-13", "2027-02-13"]);
  assert.equal(first.data.standingOrders[0].nextDate, "2027-03-13");
  const stale = { ...first.data, standingOrders: [order] };
  assert.equal(bookDueOrders(stale, "2027-02-13").booked.length, 0);
});

test("usunięta operacja nie wraca", () => {
  const deleted = { ...base, deletedRecords: [{ collection: "operations", id: "operation-s1-2027-01-13" }] };
  assert.equal(bookDueOrders(deleted, "2027-01-13").booked.length, 0);
});

test("koniec miesiąca nie przesuwa dnia na stałe", () => {
  assert.equal(nextDate("2027-01-31", "monthly", 31), "2027-02-28");
  assert.equal(nextDate("2027-02-28", "monthly", 31), "2027-03-31");
});
