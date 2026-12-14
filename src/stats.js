// Czyste funkcje liczące statystyki operacji. Bez DOM, żeby dało się je testować.

export function normalizeText(value) {
  return String(value || "")
    .toLocaleLowerCase("pl")
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

// Kolejność ma znaczenie: pierwsza pasująca reguła wygrywa.
export const CATEGORY_RULES = [
  { name: "Opłaty stałe", pattern: /oplaty stale|^stale$/ },
  { name: "Pożyczki / korekty", pattern: /pozyczk|korekt/ },
  { name: "Gaz", pattern: /\bgaz|pgnig/ },
  { name: "Prąd", pattern: /\bprad|\bpge\b|\bpgw\b/ },
  { name: "Woda", pattern: /\bwoda|\bwody\b/ },
  { name: "Podatki", pattern: /podat|melioracj/ },
  { name: "Ubezpieczenia", pattern: /uniqa|warta|\bpzu\b|ubezpiecz/ },
  { name: "TV / Internet / Telefon", pattern: /ncp|nc plus|nc\+|cyfra|canal|polsat|\btv\b|internet|telefon|tmobile|t-mobile/ },
  { name: "Odpady", pattern: /\bmpo\b|odpady|smieci/ },
  { name: "Auto / paliwo", pattern: /paliwo|opony|klocki|lakier|alkometr|kanistr|bateria|\bauto\b/ },
  { name: "Dom / drewno / kosiarka", pattern: /drewno|kosiark|kibel/ }
];

export const OTHER_CATEGORY = "Inne";

export const PROPERTY_RULES = [
  { name: "Czerwonego Kapturka", pattern: /czerwon|kapturk|\bczerw\b|\bczere\b|\bczer\b/ },
  { name: "Kleosin", pattern: /kleosin|klosin|kolsin|klosi\b|kleo/ },
  { name: "Traugutta", pattern: /traugut/ },
  { name: "Rajgród", pattern: /rajgr/ },
  { name: "Zambrowska", pattern: /zambr|\bzamb\b/ },
  { name: "Dobrzyniewo", pattern: /dobrzyn/ },
  { name: "Białystok", pattern: /bialystok/ }
];

export const UTILITY_CATEGORIES = ["Prąd", "Gaz", "Woda"];

export function categorize(description) {
  const text = normalizeText(description);
  return CATEGORY_RULES.find(rule => rule.pattern.test(text))?.name || OTHER_CATEGORY;
}

export function propertyOf(description) {
  const text = normalizeText(description);
  return PROPERTY_RULES.find(rule => rule.pattern.test(text))?.name || null;
}

export function monthKey(date) {
  return String(date || "").slice(0, 7);
}

export function monthRange(firstKey, lastKey) {
  if (!firstKey || !lastKey) return [];
  const result = [];
  let [year, month] = firstKey.split("-").map(Number);
  const [lastYear, lastMonth] = lastKey.split("-").map(Number);
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    result.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return result;
}

function entityOf(item) {
  return typeof item.entity === "string" && item.entity.trim() ? item.entity.trim() : "Nieprzypisane";
}

function sortedByValue(map) {
  return [...map].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents);
}

function add(map, key, cents) {
  map.set(key, (map.get(key) || 0) + cents);
}

/**
 * @param {Array} operations wszystkie operacje
 * @param {{entity?: string, year?: string}} options filtr nazwy i roku ("" = wszystko)
 */
export function computeStats(operations, { entity = "", year = "" } = {}) {
  const byEntity = operations.filter(item => !entity || entityOf(item) === entity);
  const scoped = year ? byEntity.filter(item => item.date.startsWith(`${year}-`)) : byEntity;

  const payments = scoped.filter(item => item.type === "payment");
  const returns = scoped.filter(item => item.type === "return");
  const sum = items => items.reduce((total, item) => total + item.amountCents, 0);
  const paymentsTotal = sum(payments);
  const returnsTotal = sum(returns);

  // Oś czasu: pełny zakres miesięcy (z lukami wypełnionymi zerami).
  const keys = byEntity.map(item => monthKey(item.date)).sort();
  const allMonths = monthRange(keys[0], keys[keys.length - 1]);
  const paymentsByMonth = new Map();
  const returnsByMonth = new Map();
  byEntity.forEach(item => add(item.type === "payment" ? paymentsByMonth : returnsByMonth, monthKey(item.date), item.amountCents));

  // Saldo narastające liczone od początku danych, dopiero potem przycięte do roku.
  let running = 0;
  const fullBalance = allMonths.map(month => {
    running += (paymentsByMonth.get(month) || 0) - (returnsByMonth.get(month) || 0);
    return running;
  });
  const keep = allMonths.map(month => !year || month.startsWith(`${year}-`));
  const months = allMonths.filter((_, index) => keep[index]);
  const pick = values => values.filter((_, index) => keep[index]);

  const monthlyPayments = months.map(month => paymentsByMonth.get(month) || 0);
  const monthlyReturns = months.map(month => returnsByMonth.get(month) || 0);

  // Kategorie (tylko opłaty).
  const categoryTotals = new Map();
  payments.forEach(item => add(categoryTotals, categorize(item.description), item.amountCents));
  const categories = sortedByValue(categoryTotals);

  // Kategorie w czasie: lata (wszystko) albo miesiące (wybrany rok).
  const periods = year ? months : [...new Set(payments.map(item => item.date.slice(0, 4)))].sort();
  const periodOf = item => year ? monthKey(item.date) : item.date.slice(0, 4);
  const categoryByPeriod = {};
  categories.forEach(({ name }) => { categoryByPeriod[name] = periods.map(() => 0); });
  payments.forEach(item => {
    const index = periods.indexOf(periodOf(item));
    if (index >= 0) categoryByPeriod[categorize(item.description)][index] += item.amountCents;
  });

  // Media miesięcznie.
  const utilities = {};
  UTILITY_CATEGORIES.forEach(name => { utilities[name] = months.map(() => 0); });
  payments.forEach(item => {
    const category = categorize(item.description);
    if (!UTILITY_CATEGORIES.includes(category)) return;
    const index = months.indexOf(monthKey(item.date));
    if (index >= 0) utilities[category][index] += item.amountCents;
  });

  // Nieruchomości (tylko wpisy, w których opis wskazuje lokalizację).
  const propertyTotals = new Map();
  payments.forEach(item => {
    const property = propertyOf(item.description);
    if (property) add(propertyTotals, property, item.amountCents);
  });

  // Rozbicie wg nazwy (osoby / projektu) — całość danych w wybranym roku.
  const entityTotals = new Map();
  const entityReturns = new Map();
  (year ? operations.filter(item => item.date.startsWith(`${year}-`)) : operations).forEach(item => {
    add(item.type === "payment" ? entityTotals : entityReturns, entityOf(item), item.amountCents);
  });
  const entities = [...new Set([...entityTotals.keys(), ...entityReturns.keys()])].map(name => ({
    name,
    payments: entityTotals.get(name) || 0,
    returns: entityReturns.get(name) || 0,
    balance: (entityTotals.get(name) || 0) - (entityReturns.get(name) || 0)
  })).sort((a, b) => b.payments - a.payments);

  const top = [...payments].sort((a, b) => b.amountCents - a.amountCents || b.date.localeCompare(a.date)).slice(0, 10);

  const activeMonths = months.filter((_, index) => monthlyPayments[index] > 0 || monthlyReturns[index] > 0).length;
  let peakIndex = -1;
  monthlyPayments.forEach((value, index) => { if (peakIndex < 0 || value > monthlyPayments[peakIndex]) peakIndex = index; });

  const years = [...new Set(byEntity.map(item => item.date.slice(0, 4)))].sort();
  const dates = scoped.map(item => item.date).sort();

  return {
    totals: {
      payments: paymentsTotal,
      returns: returnsTotal,
      balance: paymentsTotal - returnsTotal,
      count: scoped.length,
      paymentCount: payments.length,
      returnCount: returns.length,
      averageMonthlyPayments: months.length ? Math.round(paymentsTotal / months.length) : 0,
      peakMonth: peakIndex >= 0 && monthlyPayments[peakIndex] > 0
        ? { month: months[peakIndex], cents: monthlyPayments[peakIndex] }
        : null,
      activeMonths,
      first: dates[0] || "",
      last: dates[dates.length - 1] || ""
    },
    years,
    months,
    monthlyPayments,
    monthlyReturns,
    balanceSeries: pick(fullBalance),
    categories,
    periods,
    periodsAreMonths: Boolean(year),
    categoryByPeriod,
    utilities,
    properties: sortedByValue(propertyTotals),
    entities,
    top
  };
}
