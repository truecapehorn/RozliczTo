import { formatMoney, operationBalance } from "./core.js";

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

  const showWho = entities.length > 1;
  const rows = operations.map((item, i) => `
      <tr>
        <td class="c">${i + 1}</td>
        <td class="nw">${fmtDate(item.date)}</td>
        ${showWho ? `<td>${esc(entityOf(item))}</td>` : ""}
        <td>${esc(item.description)}</td>
        <td class="c">${item.type === "payment" ? "Opłata" : "Zwrot"}</td>
        <td class="r nw"><strong>${signed(item)}</strong></td>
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

  <h2>Wykaz rozliczeń</h2>
  ${operations.length === 0 ? `<p class="pr-empty">Brak operacji w wybranym okresie.</p>` : `
  <table class="pr-table pr-list">
    <thead><tr><th class="c">Lp.</th><th>Data</th>${showWho ? "<th>Z kim</th>" : ""}<th>Opis</th><th class="c">Typ</th><th class="r">Kwota</th></tr></thead>
    <tbody>${rows}
      <tr class="pr-total"><td colspan="${showWho ? 5 : 4}" class="r">Saldo okresu (opłaty − zwroty)</td><td class="r nw">${formatMoney(balance)}</td></tr>
    </tbody>
  </table>`}
  <p class="pr-note">Saldo dodatnie = kwota, którą rozliczana osoba nadal jest winna zwrócić. Opłaty oznaczono „+”, zwroty „−”.</p>`;
}
