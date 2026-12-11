export function moneyToCents(value) {
  if (typeof value === "number") return Math.round(value * 100);
  const normalized = String(value).trim().replace(/\s/g, "").replace(",", ".");
  if (!normalized) return NaN;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? Math.round(amount * 100) : NaN;
}

export function centsToMoney(cents) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function formatMoney(cents) {
  return new Intl.NumberFormat("pl-PL", {
    style: "currency",
    currency: "PLN",
    minimumFractionDigits: 2
  }).format(cents / 100);
}

export function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export function createId(prefix = "item") {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function operationBalance(operations) {
  return operations.reduce((sum, item) => sum + (item.type === "payment" ? item.amountCents : -item.amountCents), 0);
}

export function entitiesWithOutstandingBalance(operations) {
  const balances = new Map();
  operations.forEach(item => {
    const entity = typeof item.entity === "string" && item.entity.trim() ? item.entity.trim() : "Nieprzypisane";
    const change = item.type === "payment" ? item.amountCents : -item.amountCents;
    balances.set(entity, (balances.get(entity) || 0) + change);
  });
  return [...balances]
    .filter(([, balance]) => balance !== 0)
    .map(([entity]) => entity)
    .sort((a, b) => a.localeCompare(b, "pl"));
}

export function getPeriodRange(cycle, offset = 0, date = new Date()) {
  if (cycle === "all") return null;
  const year = date.getFullYear();
  const month = date.getMonth();

  if (cycle === "monthly") {
    const start = new Date(year, month + offset, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    return { start: dateToISO(start), end: dateToISO(end) };
  }

  if (cycle === "quarterly") {
    const currentQuarter = Math.floor(month / 3);
    const quarterOffset = currentQuarter + offset;
    const start = new Date(year + Math.floor(quarterOffset / 4), ((quarterOffset % 4 + 4) % 4) * 3, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 3, 0);
    return { start: dateToISO(start), end: dateToISO(end) };
  }

  const start = new Date(year + offset, 0, 1);
  const end = new Date(year + offset, 11, 31);
  return { start: dateToISO(start), end: dateToISO(end) };
}

export function filterOperations(operations, cycle, offset = 0, date = new Date(), entityName = "", filters = {}) {
  const hasCustomDateRange = Boolean(filters.dateFrom || filters.dateTo);
  const range = hasCustomDateRange
    ? { start: filters.dateFrom || "", end: filters.dateTo || "9999-12-31" }
    : getPeriodRange(cycle, offset, date);
  const normalizedName = String(filters.name || "").trim().toLocaleLowerCase("pl");
  const normalizedDescription = String(filters.description || "").trim().toLocaleLowerCase("pl");
  return operations
    .filter(item => (!entityName || (item.entity || "Nieprzypisane") === entityName)
      && (!range || (item.date >= range.start && item.date <= range.end)))
    .filter(item => (!normalizedName || String(item.entity || "Nieprzypisane").toLocaleLowerCase("pl").includes(normalizedName))
      && (!normalizedDescription || String(item.description || "").toLocaleLowerCase("pl").includes(normalizedDescription))
      && (!filters.type || item.type === filters.type)
      && (filters.amountFrom == null || item.amountCents >= filters.amountFrom)
      && (filters.amountTo == null || item.amountCents <= filters.amountTo))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function periodLabel(cycle, offset = 0, date = new Date()) {
  const range = getPeriodRange(cycle, offset, date);
  if (!range) return "Wszystkie operacje";
  const start = new Date(`${range.start}T12:00:00`);
  if (cycle === "monthly") {
    return new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric" }).format(start);
  }
  if (cycle === "quarterly") {
    const quarter = Math.floor(start.getMonth() / 3) + 1;
    return `Kwartał ${quarter} ${start.getFullYear()}`;
  }
  return String(start.getFullYear());
}

export function defaultData() {
  return { version: 1, operations: [], standingOrders: [], deletedRecords: [], updatedAt: new Date().toISOString() };
}

export function normalizeData(data) {
  const base = defaultData();
  if (!data || typeof data !== "object") return base;
  const normalizeEntities = items => items.map(item => {
    if (!item || typeof item !== "object") return item;
    const entity = typeof item.entity === "string" ? item.entity.trim() : "";
    return { ...item, entity: entity || "Nieprzypisane" };
  });
  return {
    version: 1,
    operations: Array.isArray(data.operations) ? normalizeEntities(data.operations) : [],
    standingOrders: Array.isArray(data.standingOrders) ? normalizeEntities(data.standingOrders) : [],
    deletedRecords: Array.isArray(data.deletedRecords)
      ? data.deletedRecords.filter(record =>
        record
        && typeof record.id === "string"
        && ["operations", "standingOrders"].includes(record.collection)
      )
      : [],
    updatedAt: data.updatedAt || base.updatedAt
  };
}

export function mergeData(local, cloud, localPreferredKeys = []) {
  const localData = normalizeData(local);
  const cloudData = normalizeData(cloud);
  const preferredKeys = new Set(
    Array.isArray(localPreferredKeys) ? localPreferredKeys : [...localPreferredKeys]
  );
  const deletionMap = new Map();
  [...localData.deletedRecords, ...cloudData.deletedRecords].forEach(record => {
    deletionMap.set(`${record.collection}:${record.id}`, record);
  });
  const deletedRecords = [...deletionMap.values()];
  const isDeleted = (collection, item) => deletionMap.has(`${collection}:${item.id}`);
  const recordTimestamp = (item, fallback) => {
    const timestamp = item.updatedAt || item.createdAt || fallback;
    const parsed = Date.parse(timestamp);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const mergeById = (collection, localItems, cloudItems) => {
    const itemsById = new Map();
    [
      ...localItems.map(item => ({ item, timestamp: recordTimestamp(item, localData.updatedAt), source: "local" })),
      ...cloudItems.map(item => ({ item, timestamp: recordTimestamp(item, cloudData.updatedAt), source: "cloud" }))
    ].forEach(candidate => {
      if (!candidate.item?.id) return;
      const existing = itemsById.get(candidate.item.id);
      if (!existing) {
        itemsById.set(candidate.item.id, candidate);
        return;
      }
      const key = `${collection}:${candidate.item.id}`;
      const existingIsPreferred = existing.source === "local" && preferredKeys.has(key);
      if (existingIsPreferred) return;
      const candidateIsPreferred = candidate.source === "local" && preferredKeys.has(key);
      if (candidateIsPreferred
        || candidate.timestamp > existing.timestamp
        || (candidate.timestamp === existing.timestamp && candidate.source === "local")) {
        itemsById.set(candidate.item.id, candidate);
      }
    });
    return [...itemsById.values()]
      .map(candidate => candidate.item)
      .filter(item => !isDeleted(collection, item));
  };

  return {
    version: 1,
    operations: mergeById("operations", localData.operations, cloudData.operations),
    standingOrders: mergeById("standingOrders", localData.standingOrders, cloudData.standingOrders),
    deletedRecords,
    updatedAt: new Date().toISOString()
  };
}

function dateToISO(date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}
