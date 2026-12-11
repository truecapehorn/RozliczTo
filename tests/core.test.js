import test from "node:test";
import assert from "node:assert/strict";
import {
  entitiesWithOutstandingBalance,
  filterOperations,
  getPeriodRange,
  mergeData,
  moneyToCents,
  normalizeData,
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

test("entities with zero balances are excluded from active balance summaries", () => {
  const operations = [
    { entity: "Anna", type: "payment", amountCents: 5000 },
    { entity: "Anna", type: "return", amountCents: 5000 },
    { entity: "Projekt", type: "payment", amountCents: 8000 },
    { type: "payment", amountCents: 1000 }
  ];

  assert.deepEqual(entitiesWithOutstandingBalance(operations), ["Nieprzypisane", "Projekt"]);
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

test("operation filters can be restricted to one person or project", () => {
  const date = new Date(2026, 0, 15);
  const operations = [
    { date: "2026-01-10", entity: "Anna", amountCents: 200, type: "payment" },
    { date: "2026-01-11", entity: "Remont", amountCents: 300, type: "payment" },
    { date: "2026-01-12", amountCents: 400, type: "payment" }
  ];

  assert.deepEqual(filterOperations(operations, "monthly", 0, date, "Anna"), [operations[0]]);
  assert.deepEqual(filterOperations(operations, "all", 0, date, "Nieprzypisane"), [operations[2]]);
});

test("operation filters combine custom dates, partial text, type, and amount", () => {
  const operations = [
    { date: "2026-01-10", entity: "Anna Kowalska", description: "Rachunek za prąd", type: "payment", amountCents: 12500 },
    { date: "2026-01-15", entity: "Anna Kowalska", description: "Zwrot za prąd", type: "return", amountCents: 5000 },
    { date: "2026-01-20", entity: "Jan Nowak", description: "Rachunek za wodę", type: "payment", amountCents: 15000 },
    { date: "2026-02-01", entity: "Anna Kowalska", description: "Rachunek za prąd", type: "payment", amountCents: 12500 }
  ];

  assert.deepEqual(filterOperations(operations, "monthly", 0, new Date(2026, 0, 15), "", {
    dateFrom: "2026-01-01",
    dateTo: "2026-01-31",
    name: "ANNA",
    description: "prąd",
    type: "payment",
    amountFrom: 10000,
    amountTo: 13000
  }), [operations[0]]);
});

test("custom date filters override the selected period and allow open-ended ranges", () => {
  const operations = [
    { date: "2025-12-31", entity: "Anna", description: "A", type: "payment", amountCents: 100 },
    { date: "2026-01-10", entity: "Anna", description: "B", type: "payment", amountCents: 200 }
  ];

  assert.deepEqual(filterOperations(operations, "monthly", 0, new Date(2026, 0, 15), "", {
    dateFrom: "2025-12-01"
  }), [operations[1], operations[0]]);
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

test("normalizeData adds empty deletion metadata to older data", () => {
  assert.deepEqual(normalizeData({ operations: [], standingOrders: [] }).deletedRecords, []);
});

test("normalizeData keeps older entries available as unassigned", () => {
  const normalized = normalizeData({
    operations: [{ id: "old-operation" }, { id: "assigned-operation", entity: "  Anna  " }],
    standingOrders: [{ id: "old-standing-order", entity: "" }]
  });

  assert.equal(normalized.operations[0].entity, "Nieprzypisane");
  assert.equal(normalized.operations[1].entity, "Anna");
  assert.equal(normalized.standingOrders[0].entity, "Nieprzypisane");
});

test("mergeData does not restore records deleted locally", () => {
  const operation = { id: "operation-1", description: "Prąd" };
  const merged = mergeData({
    operations: [],
    standingOrders: [],
    deletedRecords: [{ collection: "operations", id: operation.id, deletedAt: "2026-12-09T10:00:00Z" }]
  }, {
    operations: [operation],
    standingOrders: [],
    deletedRecords: []
  });

  assert.deepEqual(merged.operations, []);
  assert.equal(merged.deletedRecords.length, 1);
});

test("mergeData applies deletion metadata received from cloud", () => {
  const operation = { id: "operation-1", description: "Prąd" };
  const merged = mergeData({
    operations: [operation],
    standingOrders: [],
    deletedRecords: []
  }, {
    operations: [],
    standingOrders: [],
    deletedRecords: [{ collection: "operations", id: operation.id, deletedAt: "2026-12-09T10:00:00Z" }]
  });

  assert.deepEqual(merged.operations, []);
});

test("mergeData only deletes a record from its matching collection", () => {
  const merged = mergeData({
    operations: [{ id: "shared-id" }],
    standingOrders: [{ id: "shared-id" }],
    deletedRecords: [{ collection: "operations", id: "shared-id", deletedAt: "2026-12-09T10:00:00Z" }]
  }, {
    operations: [],
    standingOrders: [],
    deletedRecords: []
  });

  assert.deepEqual(merged.operations, []);
  assert.deepEqual(merged.standingOrders, [{ id: "shared-id", entity: "Nieprzypisane" }]);
});

test("mergeData keeps the newer locally edited operation instead of restoring the cloud copy", () => {
  const merged = mergeData({
    operations: [{
      id: "operation-1",
      description: "Prąd",
      amountCents: 12345,
      date: "2026-12-09",
      type: "payment",
      updatedAt: "2026-12-09T12:00:00Z"
    }],
    standingOrders: [],
    deletedRecords: [],
    updatedAt: "2026-12-09T12:00:00Z"
  }, {
    operations: [{
      id: "operation-1",
      description: "Stara nazwa",
      amountCents: 9999,
      date: "2026-12-08",
      type: "payment",
      updatedAt: "2026-12-09T10:00:00Z"
    }],
    standingOrders: [],
    deletedRecords: [],
    updatedAt: "2026-12-09T10:00:00Z"
  });

  assert.equal(merged.operations[0].amountCents, 12345);
  assert.equal(merged.operations[0].description, "Prąd");
  assert.equal(merged.operations[0].date, "2026-12-09");
});

test("mergeData preserves an explicitly dirty local edit even when device clocks disagree", () => {
  const merged = mergeData({
    operations: [{
      id: "operation-1",
      description: "Edycja z telefonu",
      amountCents: 23456,
      updatedAt: "2026-12-09T10:00:00Z"
    }],
    standingOrders: [],
    deletedRecords: [],
    updatedAt: "2026-12-09T10:00:00Z"
  }, {
    operations: [{
      id: "operation-1",
      description: "Stara wersja z PC",
      amountCents: 9999,
      updatedAt: "2026-12-10T10:00:00Z"
    }],
    standingOrders: [],
    deletedRecords: [],
    updatedAt: "2026-12-10T10:00:00Z"
  }, ["operations:operation-1"]);

  assert.equal(merged.operations[0].description, "Edycja z telefonu");
  assert.equal(merged.operations[0].amountCents, 23456);
});
