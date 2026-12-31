import { formatMoney, operationBalance } from "./core.js";
import { barChart, barList, legend, lineChart, PALETTE } from "./charts.js";
import { computeStats, UTILITY_CATEGORIES } from "./stats.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
})[c]);

const fmtDate = iso => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
};

const entityOf = item => (typeof item.entity === "string" && item.entity.trim()) || "Nieprzypisane";

function sum(operations, type) {
  return operations.filter(o => o.type === type).reduce((s, o) => s + o.amountCents, 0);
}

function balanceNote(balance) {
  if (balance > 0) return "do zwrotu";
  if (balance < 0) return "nadwyżka zwrotów";
  return "rozliczone";
}

function signed(item) {
  return `${item.type === "payment" ? "+" : "−"}${formatMoney(item.amountCents)}`;
}

/**
 * Buduje HTML raportu do druku na A4.
 * @param {object[]} operations  operacje po filtrach (kolejność jak na ekranie)
 * @param {object}   opts        { periodName, rangeFrom, rangeTo, filters, generatedAt }
 */
export function buildPrintReport(operations, opts = {}) {
  const { periodName = "", filters = {}, generatedAt = new Date() } = opts;
  const dates = operations.map(o => o.date).sort();
  const rangeFrom = opts.rangeFrom || dates[0] || "";
  const rangeTo = opts.rangeTo || dates[dates.length - 1] || "";

  const entities = [...new Set(operations.map(entityOf))].sort((a, b) => a.localeCompare(b, "pl"));
  const who = filters.name
    ? filters.name
    : entities.length === 1 ? entities[0]
    : entities.length === 0 ? "—" : `Wszyscy (${entities.length})`;

  const payments = sum(operations, "payment");
  const returns = sum(operations, "return");
  const balance = operationBalance(operations);

  const extra = [];
  if (filters.description) extra.push(`opis zawiera „${filters.description}”`);
  if (filters.type) extra.push(`typ: ${filters.type === "payment" ? "opłaty" : "zwroty"}`);
  if (filters.amountFrom != null) extra.push(`kwota od ${formatMoney(filters.amountFrom)}`);
  if (filters.amountTo != null) extra.push(`kwota do ${formatMoney(filters.amountTo)}`);

  const generated = new Intl.DateTimeFormat("pl-PL", { dateStyle: "long", timeStyle: "short" }).format(generatedAt);

  const perEntity = entities.length > 1 ? `
    <h2>Podsumowanie według osób</h2>
    <table class="pr-table pr-compact">
      <thead><tr><th>Z kim</th><th class="r">Opłaty</th><th class="r">Zwroty</th><th class="r">Saldo</th><th>Status</th></tr></thead>
      <tbody>${entities.map(name => {
        const rows = operations.filter(o => entityOf(o) === name);
        const b = operationBalance(rows);
        return `<tr><td><strong>${esc(name)}</strong></td><td class="r">${formatMoney(sum(rows, "payment"))}</td><td class="r">${formatMoney(sum(rows, "return"))}</td><td class="r"><strong>${formatMoney(b)}</strong></td><td>${balanceNote(b)}</td></tr>`;
      }).join("")}</tbody>
    </table>` : "";

  const stats = computeStats(operations, { entity: filters.name || "" });
  const money = cents => formatMoney(cents);
  const formatMonth = month => {
    if (!/^\d{4}-\d{2}$/.test(month)) return month;
    return new Intl.DateTimeFormat("pl-PL", { month: "short", year: "numeric" })
      .format(new Date(`${month}-15T12:00:00`));
  };
  const monthlySeries = [
    { name: "Opłaty", values: stats.monthlyPayments, color: PALETTE[1] },
    { name: "Zwroty", values: stats.monthlyReturns, color: PALETTE[0] }
  ];
  const utilityColors = { "Prąd": PALETTE[4], "Gaz": PALETTE[1], "Woda": PALETTE[2] };
  const utilitySeries = UTILITY_CATEGORIES.map(name => ({
    name,
    values: stats.utilities[name],
    color: utilityColors[name]
  }));
  const charts = operations.length ? `
  <h2>Statystyki okresu</h2>
  <div class="pr-charts">
    <section class="pr-chart">
      <h3>Opłaty i zwroty miesięcznie</h3>
      ${legend(monthlySeries)}
      ${barChart({ labels: stats.months, series: monthlySeries, formatLabel: formatMonth, formatValue: money, description: "Opłaty i zwroty miesięcznie" })}
    </section>
    <section class="pr-chart">
      <h3>Saldo narastające</h3>
      ${lineChart({ labels: stats.months, series: [{ name: "Saldo", values: stats.balanceSeries, color: PALETTE[2] }], area: true, formatLabel: formatMonth, formatValue: money, description: "Saldo narastające" })}
    </section>
    <section class="pr-chart">
      <h3>Opłaty według kategorii</h3>
      ${stats.categories.length
        ? barList(stats.categories.map(category => ({ label: category.name, value: category.cents })), { formatValue: money, color: "palette", total: stats.totals.payments })
        : '<p class="pr-empty">Brak opłat w wybranym okresie.</p>'}
    </section>
    <section class="pr-chart">
      <h3>Koszty mediów miesięcznie</h3>
      ${legend(utilitySeries)}
      ${lineChart({ labels: stats.months, series: utilitySeries, formatLabel: formatMonth, formatValue: money, description: "Koszty mediów miesięcznie" })}
    </section>
  </div>` : "";

  const showWho = entities.length > 1;
  const chronological = operations
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (a.item.date || "").localeCompare(b.item.date || "") || b.index - a.index);
  let runningBalance = 0;
  const balances = new Array(operations.length);
  chronological.forEach(({ item, index }) => {
    runningBalance += item.type === "payment" ? item.amountCents : -item.amountCents;
    balances[index] = runningBalance;
  });

  const rows = operations.map((item, i) => `
      <tr>
        <td class="c pr-lp">${i + 1}</td>
        <td class="nw pr-date">${fmtDate(item.date)}</td>
        ${showWho ? `<td class="pr-person">${esc(entityOf(item))}</td>` : ""}
        <td class="pr-description">${esc(item.description)}</td>
        <td class="c pr-type">${item.type === "payment" ? "Opłata" : "Zwrot"}</td>
        <td class="r nw pr-amount"><strong>${signed(item)}</strong></td>
        <td class="r nw pr-balance"><strong>${formatMoney(balances[i])}</strong></td>
      </tr>`).join("");

  return `
  <header class="pr-head">
    <div>
      <div class="pr-brand">RozliczTo</div>
      <h1>Zestawienie rozliczeń</h1>
    </div>
    <div class="pr-generated">Wygenerowano:<br>${esc(generated)}</div>
  </header>

  <dl class="pr-meta">
    <div><dt>Rozliczenie z</dt><dd>${esc(who)}</dd></div>
    <div><dt>Okres</dt><dd>${esc(periodName)}${rangeFrom ? `<small>${fmtDate(rangeFrom)} – ${fmtDate(rangeTo)}</small>` : ""}</dd></div>
    <div><dt>Liczba pozycji</dt><dd>${operations.length}</dd></div>
    ${extra.length ? `<div class="wide"><dt>Dodatkowe filtry</dt><dd>${esc(extra.join("; "))}</dd></div>` : ""}
  </dl>

  <div class="pr-summary">
    <div><span>Opłaty (+)</span><strong>${formatMoney(payments)}</strong></div>
    <div><span>Zwroty (−)</span><strong>${formatMoney(returns)}</strong></div>
    <div class="pr-balance"><span>Saldo okresu</span><strong>${formatMoney(balance)}</strong><em>${balanceNote(balance)}</em></div>
  </div>

  ${perEntity}

  ${charts}

  <h2>Wykaz rozliczeń</h2>
  ${operations.length === 0 ? `<p class="pr-empty">Brak operacji w wybranym okresie.</p>` : `
  <table class="pr-table pr-list${showWho ? " pr-list-with-person" : ""}">
    <thead><tr><th class="c pr-lp">Lp.</th><th class="pr-date">Data</th>${showWho ? '<th class="pr-person">Z kim</th>' : ""}<th class="pr-description">Opis</th><th class="c pr-type">Typ</th><th class="r pr-amount">Kwota</th><th class="r pr-balance">Saldo</th></tr></thead>
    <tbody>${rows}
      <tr class="pr-total"><td colspan="${showWho ? 6 : 5}" class="r">Saldo okresu (opłaty − zwroty)</td><td class="r nw">${formatMoney(balance)}</td></tr>
    </tbody>
  </table>`}
  <p class="pr-note">Saldo dodatnie = kwota, którą rozliczana osoba nadal jest winna zwrócić. Opłaty oznaczono „+”, zwroty „−”.</p>`;
}
