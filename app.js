import {
  centsToMoney,
  createId,
  defaultData,
  entitiesWithOutstandingBalance,
  filterOperations,
  formatMoney,
  getPeriodRange,
  mergeData,
  moneyToCents,
  normalizeData,
  operationBalance,
  periodLabel,
  todayISO
} from "./src/core.js";
import { barChart, barList, legend, lineChart, PALETTE } from "./src/charts.js";
import { advanceOrder, bookDueOrders, occurrenceId } from "./src/standing.js";
import { computeStats, UTILITY_CATEGORIES } from "./src/stats.js";
import { buildPrintReport } from "./src/report.js";
import { GoogleDriveStore } from "./src/drive.js";
import { LocalFileStore } from "./src/localfile.js";

const STORAGE_KEY = "rozliczto:data:v1";
const SETTINGS_KEY = "rozliczto:settings:v1";
const DIRTY_KEY = "rozliczto:dirty:v1";
const VIEWS = ["dashboard", "operations", "standing", "stats"];
let data = loadData();
let settings = loadSettings();
let dirtyRecords = loadDirtyRecords();
let cycle = "monthly";
let periodOffset = 0;
let statsEntity = "";
let statsYear = "";
let driveStore = new GoogleDriveStore();
const fileStore = new LocalFileStore();
let autoSyncTimer;
let syncPromise;
let syncRequested = false;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function loadData() {
  try {
    return normalizeData(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return defaultData();
  }
}

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}

function loadDirtyRecords() {
  try {
    const value = JSON.parse(localStorage.getItem(DIRTY_KEY));
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

function saveDirtyRecords() {
  localStorage.setItem(DIRTY_KEY, JSON.stringify([...dirtyRecords]));
}

function markDirty(collection, id) {
  dirtyRecords.add(`${collection}:${id}`);
  saveDirtyRecords();
}

function clearDirtyRecords() {
  dirtyRecords.clear();
  saveDirtyRecords();
}

function saveData(showStatus = true) {
  data.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  render();
  if (showStatus) {
    setSyncStatus("local");
    scheduleAutoSync();
  }
}

function setSyncStatus(state, text, needsAuth = false) {
  const status = $("#syncStatus");
  status.classList.remove("synced", "syncing");
  status.classList.toggle("needs-auth", needsAuth);
  if (state === "synced") status.classList.add("synced");
  if (state === "syncing") status.classList.add("syncing");
  const label = text || (state === "synced" ? "Zsynchronizowane" : state === "syncing" ? "Synchronizacja..." : "Tryb lokalny");
  status.querySelector("span:last-child").textContent = label;
  status.title = label;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);
}

function formatDate(dateString) {
  if (!dateString) return "";
  return new Intl.DateTimeFormat("pl-PL", { day: "2-digit", month: "2-digit", year: "numeric" })
    .format(new Date(`${dateString}T12:00:00`));
}

function render() {
  renderDashboard();
  renderOperations();
  renderStanding();
  renderStats();
  renderSuggestions();
}

function renderDashboard() {
  const balance = operationBalance(data.operations);
  $("#balanceAmount").textContent = formatMoney(balance);
  $("#balanceHint").textContent = balance > 0
    ? "Kwota oczekująca na zwrot"
    : balance < 0
      ? "Saldo po uwzględnieniu zwrotów"
      : "Brak zaległych opłat";

  const current = filterOperations(data.operations, "monthly", 0);
  const payments = current.filter(item => item.type === "payment").reduce((sum, item) => sum + item.amountCents, 0);
  const returns = current.filter(item => item.type === "return").reduce((sum, item) => sum + item.amountCents, 0);
  $("#periodPayments").textContent = formatMoney(payments);
  $("#periodReturns").textContent = formatMoney(returns);
  $("#dashboardMonth").textContent = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric" }).format(new Date());

  const entities = entitiesWithOutstandingBalance(data.operations);
  $("#entityCount").textContent = entities.length;
  $("#entitySummary").innerHTML = entities.map(entity => {
    const entityOperations = data.operations.filter(item => entityName(item) === entity);
    const entityBalance = operationBalance(entityOperations);
    const monthlyOperations = current.filter(item => entityName(item) === entity);
    const monthlyPayments = monthlyOperations.filter(item => item.type === "payment")
      .reduce((sum, item) => sum + item.amountCents, 0);
    const monthlyReturns = monthlyOperations.filter(item => item.type === "return")
      .reduce((sum, item) => sum + item.amountCents, 0);
    return `<button class="entity-card" type="button" data-filter-entity="${escapeHtml(entity)}">
      <span class="entity-card-icon" aria-hidden="true">${escapeHtml(entity.slice(0, 1).toUpperCase())}</span>
      <span class="entity-card-name">${escapeHtml(entity)}</span>
      <span class="entity-card-balance">${formatMoney(entityBalance)}</span>
      <span class="entity-card-caption">saldo do rozliczenia</span>
      <span class="entity-card-detail"><span>Opłaty w tym miesiącu</span><strong>${formatMoney(monthlyPayments)}</strong></span>
      <span class="entity-card-detail"><span>Zwroty w tym miesiącu</span><strong>${formatMoney(monthlyReturns)}</strong></span>
      <span class="entity-card-link">Zobacz operacje <span aria-hidden="true">→</span></span>
    </button>`;
  }).join("");
  $("#entityEmpty").classList.toggle("visible", entities.length === 0);

  const recent = [...data.operations].sort((a, b) =>
    b.date.localeCompare(a.date) || String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  ).slice(0, 6);
  $("#recentOperations").innerHTML = recent.map(operationRow).join("");
  $("#recentEmpty").classList.toggle("visible", recent.length === 0);
}

function operationRow(item) {
  const isPayment = item.type === "payment";
  return `<tr>
    <td>${formatDate(item.date)}</td>
    <td>${escapeHtml(entityName(item))}</td>
    <td><strong>${escapeHtml(item.description)}</strong></td>
    <td><span class="type-pill ${item.type}">${isPayment ? "Opłata" : "Zwrot"}</span></td>
    <td class="align-right ${isPayment ? "amount-positive" : "amount-negative"}">${isPayment ? "+" : "-"}${formatMoney(item.amountCents)}</td>
  </tr>`;
}

function entityName(item) {
  return typeof item.entity === "string" && item.entity.trim() ? item.entity.trim() : "Nieprzypisane";
}

function renderEntityOptions() {
  const entities = [...new Set(data.operations.map(entityName))].sort((a, b) => a.localeCompare(b, "pl"));
  $("#entitySuggestions").innerHTML = entities
    .map(entity => `<option value="${escapeHtml(entity)}"></option>`).join("");
}

function getOperationFilters() {
  const amountValue = selector => {
    const value = $(selector).value;
    if (!value) return null;
    const amount = moneyToCents(value);
    return Number.isFinite(amount) && amount >= 0 ? amount : null;
  };
  return {
    dateFrom: $("#dateFromFilter").value,
    dateTo: $("#dateToFilter").value,
    name: $("#entityFilter").value,
    description: $("#descriptionFilter").value,
    type: $("#typeFilter").value,
    amountFrom: amountValue("#amountFromFilter"),
    amountTo: amountValue("#amountToFilter")
  };
}

function renderOperations() {
  renderEntityOptions();
  const filters = getOperationFilters();
  const operations = filterOperations(data.operations, cycle, periodOffset, new Date(), "", filters);
  const payments = operations.filter(item => item.type === "payment").reduce((sum, item) => sum + item.amountCents, 0);
  const returns = operations.filter(item => item.type === "return").reduce((sum, item) => sum + item.amountCents, 0);
  $("#filteredPayments").textContent = formatMoney(payments);
  $("#filteredReturns").textContent = formatMoney(returns);
  $("#filteredBalance").textContent = formatMoney(operationBalance(operations));
  const period = filters.dateFrom || filters.dateTo
    ? `${filters.dateFrom ? formatDate(filters.dateFrom) : "od początku"} – ${filters.dateTo ? formatDate(filters.dateTo) : "bez daty końcowej"}`
    : periodLabel(cycle, periodOffset);
  $("#periodLabel").textContent = period;

  $("#operationsTable").innerHTML = operations.map(item => {
    const isPayment = item.type === "payment";
    return `<tr>
      <td>${formatDate(item.date)}</td>
      <td>${escapeHtml(entityName(item))}</td>
      <td><strong>${escapeHtml(item.description)}</strong></td>
      <td><span class="type-pill ${item.type}">${isPayment ? "Opłata" : "Zwrot"}</span></td>
      <td class="align-right ${isPayment ? "amount-positive" : "amount-negative"}">${isPayment ? "+" : "-"}${formatMoney(item.amountCents)}</td>
      <td><div class="row-actions">
        <button type="button" data-edit-operation="${item.id}" aria-label="Edytuj">✎</button>
        <button type="button" data-delete-operation="${item.id}" aria-label="Usuń">×</button>
      </div></td>
    </tr>`;
  }).join("");
  $("#operationsEmpty").classList.toggle("visible", operations.length === 0);

  $$("#cycleControl button").forEach(button => button.classList.toggle("active", button.dataset.cycle === cycle));
  $("#previousPeriod").disabled = cycle === "all" || Boolean(filters.dateFrom || filters.dateTo);
  $("#nextPeriod").disabled = cycle === "all" || Boolean(filters.dateFrom || filters.dateTo);
}

function renderStanding() {
  const sorted = [...data.standingOrders].sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  $("#standingList").innerHTML = sorted.map(item => {
    const frequency = { monthly: "Co miesiąc", quarterly: "Co kwartał", yearly: "Co rok" }[item.frequency] || "Co miesiąc";
    return `<article class="standing-card">
      <div class="standing-card-head">
        <div><span class="standing-entity">${escapeHtml(entityName(item))}</span><h3>${escapeHtml(item.description)}</h3></div>
        <span class="type-pill">${frequency}</span>
      </div>
      <strong>${formatMoney(item.amountCents)}</strong>
      <p>Następna płatność: ${formatDate(item.nextDate)}</p>
      <div class="standing-actions">
        <button class="book-button" type="button" data-book-standing="${item.id}">Zaksięguj</button>
        <button type="button" data-edit-standing="${item.id}">Edytuj</button>
        <button type="button" data-delete-standing="${item.id}">Usuń</button>
      </div>
    </article>`;
  }).join("");
  $("#standingEmpty").classList.toggle("visible", sorted.length === 0);
}

const UTILITY_COLORS = { "Prąd": "#e0a82e", "Gaz": "#d9674f", "Woda": "#3b82c4" };

function formatMonthLabel(key) {
  if (/^\d{4}$/.test(key)) return key;
  const [year, month] = key.split("-");
  return `${month}.${year.slice(2)}`;
}

function formatMonthLong(key) {
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  return new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric" }).format(new Date(`${key}-15T12:00:00`));
}

function fillSelect(select, options, value) {
  const html = options.map(([optionValue, label]) =>
    `<option value="${escapeHtml(optionValue)}">${escapeHtml(label)}</option>`).join("");
  if (select.dataset.html !== html) {
    select.innerHTML = html;
    select.dataset.html = html;
  }
  select.value = options.some(([optionValue]) => optionValue === value) ? value : options[0][0];
  return select.value;
}

function renderStats() {
  // Zakres filtrów zależy od danych: lista nazw i lat jest zawsze aktualna.
  const entityOptions = [["", "Wszystkie"], ...[...new Set(data.operations.map(entityName))]
    .sort((a, b) => a.localeCompare(b, "pl")).map(name => [name, name])];
  statsEntity = fillSelect($("#statsEntity"), entityOptions, statsEntity);
  const years = [...new Set(data.operations
    .filter(item => !statsEntity || entityName(item) === statsEntity)
    .map(item => item.date.slice(0, 4)))].sort().reverse();
  statsYear = fillSelect($("#statsYear"), [["", "Wszystkie lata"], ...years.map(year => [year, year])], statsYear);

  const stats = computeStats(data.operations, { entity: statsEntity, year: statsYear });
  const empty = stats.totals.count === 0;
  $("#statsEmpty").classList.toggle("visible", empty);
  $("#statsContent").hidden = empty;
  $("#statsRange").textContent = empty ? "" : `${formatDate(stats.totals.first)} – ${formatDate(stats.totals.last)} · ${stats.totals.count} operacji (${stats.totals.paymentCount} opłat, ${stats.totals.returnCount} zwrotów)`;
  if (empty) return;

  const kpis = [
    ["Suma opłat", formatMoney(stats.totals.payments), ""],
    ["Suma zwrotów", formatMoney(stats.totals.returns), ""],
    ["Saldo", formatMoney(stats.totals.balance), stats.totals.balance > 0 ? "czeka na zwrot" : stats.totals.balance < 0 ? "nadwyżka zwrotów" : "rozliczone"],
    ["Średnio miesięcznie", formatMoney(stats.totals.averageMonthlyPayments), `opłaty, ${stats.months.length} mies.`],
    ["Najdroższy miesiąc", stats.totals.peakMonth ? formatMoney(stats.totals.peakMonth.cents) : "–", stats.totals.peakMonth ? formatMonthLong(stats.totals.peakMonth.month) : ""]
  ];
  $("#statsKpis").innerHTML = kpis.map(([label, value, hint]) =>
    `<article class="stat-card"><p>${escapeHtml(label)}</p><h3>${escapeHtml(value)}</h3><span>${escapeHtml(hint) || "&nbsp;"}</span></article>`).join("");

  const money = cents => formatMoney(cents);

  $("#chartBalance").innerHTML = lineChart({
    labels: stats.months,
    series: [{ name: "Saldo", values: stats.balanceSeries, color: PALETTE[2] }],
    area: true,
    formatLabel: formatMonthLabel,
    formatValue: money,
    description: "Saldo narastająco"
  });

  const monthlySeries = [
    { name: "Opłaty", values: stats.monthlyPayments, color: PALETTE[1] },
    { name: "Zwroty", values: stats.monthlyReturns, color: PALETTE[0] }
  ];
  $("#chartMonthly").innerHTML = legend(monthlySeries) + barChart({
    labels: stats.months,
    series: monthlySeries,
    formatLabel: formatMonthLabel,
    formatValue: money,
    description: "Opłaty i zwroty miesięcznie"
  });

  $("#chartCategories").innerHTML = stats.categories.length
    ? barList(stats.categories.map(category => ({ label: category.name, value: category.cents })), {
      formatValue: money, color: "palette", total: stats.totals.payments
    })
    : '<p class="chart-empty">Brak opłat w wybranym zakresie.</p>';

  $("#categoryTrendTitle").textContent = statsYear ? `Kategorie miesięcznie, ${statsYear}` : "Kategorie rok do roku";
  const trendSeries = stats.categories.map((category, index) => ({
    name: category.name, values: stats.categoryByPeriod[category.name], color: PALETTE[index % PALETTE.length]
  }));
  $("#chartCategoryTrend").innerHTML = trendSeries.length
    ? legend(trendSeries) + barChart({
      labels: stats.periods, series: trendSeries, stacked: true,
      formatLabel: formatMonthLabel, formatValue: money, description: "Kategorie w czasie"
    })
    : '<p class="chart-empty">Brak opłat w wybranym zakresie.</p>';

  const utilitySeries = UTILITY_CATEGORIES.map(name => ({ name, values: stats.utilities[name], color: UTILITY_COLORS[name] }));
  $("#chartUtilities").innerHTML = legend(utilitySeries) + lineChart({
    labels: stats.months, series: utilitySeries,
    formatLabel: formatMonthLabel, formatValue: money, description: "Koszty mediów miesięcznie"
  });

  $("#chartProperties").innerHTML = stats.properties.length
    ? barList(stats.properties.map(property => ({ label: property.name, value: property.cents })), {
      formatValue: money, color: "palette"
    })
    : '<p class="chart-empty">Żaden opis nie wskazuje lokalizacji.</p>';

  $("#entityStatsCard").hidden = Boolean(statsEntity);
  $("#statsEntities").innerHTML = stats.entities.map(entity => `<tr>
    <td><strong>${escapeHtml(entity.name)}</strong></td>
    <td class="align-right">${money(entity.payments)}</td>
    <td class="align-right">${money(entity.returns)}</td>
    <td class="align-right ${entity.balance > 0 ? "amount-positive" : entity.balance < 0 ? "amount-negative" : ""}">${money(entity.balance)}</td>
  </tr>`).join("");

  $("#statsTop").innerHTML = stats.top.map(item => `<tr>
    <td>${formatDate(item.date)}</td>
    <td>${escapeHtml(entityName(item))}</td>
    <td><strong>${escapeHtml(item.description)}</strong></td>
    <td class="align-right amount-positive">${money(item.amountCents)}</td>
  </tr>`).join("");
}

function renderSuggestions() {
  const descriptions = new Set();
  data.operations.forEach(item => descriptions.add(item.description));
  data.standingOrders.forEach(item => descriptions.add(item.description));
  $("#descriptionSuggestions").innerHTML = [...descriptions].sort((a, b) => a.localeCompare(b, "pl"))
    .map(description => `<option value="${escapeHtml(description)}"></option>`).join("");
}

function openOperation(type = "payment", operation = null) {
  $("#operationId").value = operation?.id || "";
  $("#operationDescription").value = operation?.description || "";
  $("#operationEntity").value = operation ? entityName(operation) : $("#entityFilter").value;
  $("#operationAmount").value = operation ? centsToMoney(operation.amountCents) : "";
  $("#operationDate").value = operation?.date || todayISO();
  const selectedType = operation?.type || type;
  $$('#operationType input').forEach(input => input.checked = input.value === selectedType);
  $("#operationDialogTitle").textContent = operation ? "Edytuj operację" : selectedType === "payment" ? "Dodaj opłatę" : "Dodaj zwrot";
  $("#operationDialog").showModal();
  setTimeout(() => $("#operationDescription").focus(), 50);
}

function openStanding(order = null) {
  $("#standingId").value = order?.id || "";
  $("#standingEntity").value = order ? entityName(order) : $("#entityFilter").value;
  $("#standingDescription").value = order?.description || "";
  $("#standingAmount").value = order ? centsToMoney(order.amountCents) : "";
  $("#standingDate").value = order?.nextDate || todayISO();
  $("#standingFrequency").value = order?.frequency || "monthly";
  $("#standingDialogTitle").textContent = order ? "Edytuj zlecenie" : "Dodaj zlecenie";
  $("#standingDialog").showModal();
  setTimeout(() => $("#standingDescription").focus(), 50);
}

function bookDue() {
  const result = bookDueOrders(data, todayISO());
  if (!result.changed) return 0;
  data = result.data;
  if (result.booked.length) showToast(`Zaksięgowano automatycznie: ${result.booked.length}.`);
  return result.booked.length;
}

// Bez synchronizacji księguje od razu; z synchronizacją dopiero po scaleniu danych (performSync).
function bookDueLocally() {
  if (storageMode() !== "none") return;
  const before = data;
  bookDue();
  if (data !== before) saveData(false);
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("visible"), 3000);
}

function navigate(view) {
  $$(".view").forEach(section => section.classList.remove("active"));
  $$(".nav-link").forEach(link => link.classList.toggle("active", link.dataset.view === view));
  const titles = { dashboard: "Dashboard", operations: "Operacje", standing: "Zlecenia stałe", stats: "Statystyki" };
  $("#pageTitle").textContent = titles[view];
  $(`#${view}View`).classList.add("active");
  setSidebarOpen(false);
}

function setSidebarOpen(isOpen) {
  $(".sidebar").classList.toggle("open", isOpen);
  $("#sidebarBackdrop").classList.toggle("visible", isOpen);
  $("#menuButton").setAttribute("aria-expanded", String(isOpen));
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("rozliczto:theme", theme);
  $("#themeButton").textContent = theme === "dark" ? "☀" : "☾";
}

function setupEvents() {
  $("#themeButton").addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
  $("#menuButton").addEventListener("click", () => {
    setSidebarOpen(!$(".sidebar").classList.contains("open"));
  });
  $("#sidebarBackdrop").addEventListener("click", () => setSidebarOpen(false));
  $("#settingsButton").addEventListener("click", () => {
    $("#clientId").value = settings.clientId || "";
    renderSettings();
    $("#settingsDialog").showModal();
  });

  $$(".nav-link, [data-view]").forEach(link => link.addEventListener("click", event => {
    const view = event.currentTarget.dataset.view;
    if (view) navigate(view);
  }));
  $$("[data-open-form]").forEach(button => button.addEventListener("click", () => openOperation(button.dataset.openForm)));
  $("#addStanding").addEventListener("click", () => openStanding());

  $("#operationForm").addEventListener("submit", event => {
    if (event.submitter?.value === "cancel") return;
    event.preventDefault();
    const amountCents = moneyToCents($("#operationAmount").value);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      showToast("Podaj poprawną kwotę większą od zera.");
      return;
    }
    const type = $('#operationType input:checked').value;
    const id = $("#operationId").value;
    const entity = $("#operationEntity").value.trim();
    const operation = {
      id: id || createId("operation"),
      type,
      description: $("#operationDescription").value.trim(),
      entity,
      amountCents,
      date: $("#operationDate").value,
      createdAt: id ? (data.operations.find(item => item.id === id)?.createdAt || new Date().toISOString()) : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (!operation.description) {
      showToast("Podaj opis operacji.");
      return;
    }
    if (!entity) {
      showToast("Podaj nazwę osoby lub projektu.");
      return;
    }
    data.operations = id
      ? data.operations.map(item => item.id === id ? operation : item)
      : [...data.operations, operation];
    markDirty("operations", operation.id);
    saveData();
    $("#operationDialog").close();
    showToast(id ? "Operacja została zaktualizowana." : "Operacja została dodana.");
  });

  $("#standingForm").addEventListener("submit", event => {
    if (event.submitter?.value === "cancel") return;
    event.preventDefault();
    const amountCents = moneyToCents($("#standingAmount").value);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      showToast("Podaj poprawną kwotę większą od zera.");
      return;
    }
    const description = $("#standingDescription").value.trim();
    const entity = $("#standingEntity").value.trim();
    if (!description) {
      showToast("Podaj opis zlecenia.");
      return;
    }
    if (!entity) {
      showToast("Podaj nazwę osoby lub projektu.");
      return;
    }
    const id = $("#standingId").value;
    const order = {
      id: id || createId("standing"),
      entity,
      description,
      amountCents,
      nextDate: $("#standingDate").value,
      day: Number($("#standingDate").value.slice(8, 10)),
      frequency: $("#standingFrequency").value,
      updatedAt: new Date().toISOString()
    };
    data.standingOrders = id
      ? data.standingOrders.map(item => item.id === id ? order : item)
      : [...data.standingOrders, order];
    markDirty("standingOrders", order.id);
    saveData();
    bookDueLocally();
    $("#standingDialog").close();
    showToast(id ? "Zlecenie zostało zaktualizowane." : "Zlecenie zostało dodane.");
  });

  $("#settingsForm").addEventListener("submit", event => {
    if (event.submitter?.value === "cancel" || event.submitter?.value === "default") {
      saveClientId();
    }
  });

  $("#operationsTable").addEventListener("click", event => {
    const editButton = event.target.closest("[data-edit-operation]");
    const deleteButton = event.target.closest("[data-delete-operation]");
    if (editButton) {
      const operation = data.operations.find(item => item.id === editButton.dataset.editOperation);
      if (operation) openOperation(operation.type, operation);
    }
    if (deleteButton && confirm("Usunąć tę operację?")) {
      const operation = data.operations.find(item => item.id === deleteButton.dataset.deleteOperation);
      if (operation) {
        data.deletedRecords = [...data.deletedRecords, {
          collection: "operations",
          id: operation.id,
          deletedAt: new Date().toISOString()
        }];
        data.operations = data.operations.filter(item => item.id !== operation.id);
        markDirty("operations", operation.id);
        saveData();
        showToast(`Usunięto operację: ${operation.description}.`);
      }
    }
  });

  $("#entitySummary").addEventListener("click", event => {
    const entityCard = event.target.closest("[data-filter-entity]");
    if (!entityCard) return;
    navigate("operations");
    $("#entityFilter").value = entityCard.dataset.filterEntity;
    renderOperations();
  });

  $("#standingList").addEventListener("click", event => {
    const bookButton = event.target.closest("[data-book-standing]");
    const editButton = event.target.closest("[data-edit-standing]");
    const deleteButton = event.target.closest("[data-delete-standing]");
    if (bookButton) {
      const order = data.standingOrders.find(item => item.id === bookButton.dataset.bookStanding);
      if (order) {
        const id = occurrenceId(order);
        const taken = [...data.operations, ...data.deletedRecords].some(item => item.id === id);
        const operationId = taken ? createId("operation") : id;
        data.operations = [...data.operations, {
          id: operationId,
          type: "payment",
          entity: entityName(order),
          description: order.description,
          amountCents: order.amountCents,
          date: todayISO(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }];
        data.standingOrders = data.standingOrders.map(item => item.id === order.id
          ? advanceOrder(item)
          : item);
        markDirty("standingOrders", order.id);
        markDirty("operations", operationId);
        saveData();
        showToast("Zlecenie zostało zaksięgowane.");
      }
    }
    if (editButton) {
      const order = data.standingOrders.find(item => item.id === editButton.dataset.editStanding);
      if (order) openStanding(order);
    }
    if (deleteButton && confirm("Usunąć to zlecenie stałe?")) {
      const order = data.standingOrders.find(item => item.id === deleteButton.dataset.deleteStanding);
      if (order) {
        data.deletedRecords = [...data.deletedRecords, {
          collection: "standingOrders",
          id: order.id,
          deletedAt: new Date().toISOString()
        }];
        data.standingOrders = data.standingOrders.filter(item => item.id !== order.id);
        markDirty("standingOrders", order.id);
        saveData();
        showToast(`Usunięto zlecenie: ${order.description}.`);
      }
    }
  });

  $$("#cycleControl button").forEach(button => button.addEventListener("click", () => {
    cycle = button.dataset.cycle;
    periodOffset = 0;
    renderOperations();
  }));
  $("#previousPeriod").addEventListener("click", () => { periodOffset -= 1; renderOperations(); });
  $("#nextPeriod").addEventListener("click", () => { periodOffset += 1; renderOperations(); });
  $$("#operationsView .operations-filter-grid input, #operationsView .operations-filter-grid select")
    .forEach(input => input.addEventListener("input", renderOperations));
  $("#typeFilter").addEventListener("change", renderOperations);
  $("#clearOperationFilters").addEventListener("click", () => {
    $$("#operationsView .operations-filter-grid input").forEach(input => { input.value = ""; });
    $("#typeFilter").value = "";
    cycle = "all";
    periodOffset = 0;
    renderOperations();
  });
  $("#exportPdf").addEventListener("click", exportPdf);
  $("#statsEntity").addEventListener("change", event => { statsEntity = event.target.value; renderStats(); });
  $("#statsYear").addEventListener("change", event => { statsYear = event.target.value; renderStats(); });

  $("#storageMode").addEventListener("change", changeStorageMode);
  $("#pickFile").addEventListener("click", () => chooseLocalFile("pick"));
  $("#createFile").addEventListener("click", () => chooseLocalFile("create"));
  $("#forgetFile").addEventListener("click", forgetLocalFile);
  $("#saveFileManual").addEventListener("click", () => exportJson());
  $("#shareFileManual").addEventListener("click", shareJson);
  $("#loadFileManual").addEventListener("click", () => $("#loadFileManualInput").click());
  $("#loadFileManualInput").addEventListener("change", mergeJsonFile);
  $("#connectGoogle").addEventListener("click", connectGoogle);
  $("#syncNow").addEventListener("click", () => syncStorage());
  $("#syncStatus").addEventListener("click", () => {
    if ($("#syncStatus").classList.contains("needs-auth")) syncStorage();
  });
  window.addEventListener("online", () => {
    prepareGoogleIdentity();
    scheduleAutoSync();
  });
  window.addEventListener("focus", () => { bookDueLocally(); scheduleAutoSync(); });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { bookDueLocally(); scheduleAutoSync(); }
  });
  $("#exportJson").addEventListener("click", exportJson);
  $("#importJson").addEventListener("click", () => $("#importJsonFile").click());
  $("#importJsonFile").addEventListener("change", importJson);

  window.addEventListener("hashchange", () => {
    const view = location.hash.slice(1);
    if (VIEWS.includes(view)) navigate(view);
  });
}

async function connectGoogle() {
  saveClientId();
  await syncStorage();
}

function persistSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function saveClientId() {
  const clientId = $("#clientId").value.trim();
  if (settings.clientId !== clientId) settings.driveConnectedAt = null;
  settings.clientId = clientId;
  persistSettings();
}

// "drive" | "file" | "none". Starsze ustawienia z samym Client ID oznaczają Google Drive.
function storageMode() {
  if (settings.storageMode) return settings.storageMode;
  return settings.clientId ? "drive" : "none";
}

function isSyncConfigured() {
  const mode = storageMode();
  if (mode === "drive") return Boolean(settings.clientId);
  if (mode === "file") return fileStore.isSupported && Boolean(fileStore.handle);
  return false;
}

function renderSettings() {
  const mode = storageMode();
  $("#storageMode").value = mode;
  $("#driveSettings").hidden = mode !== "drive";
  $("#fileSettings").hidden = mode !== "file";
  $("#fileAuto").hidden = !(mode === "file" && fileStore.isSupported);
  $("#fileManual").hidden = !(mode === "file" && !fileStore.isSupported);
  $("#syncActions").hidden = !(mode === "drive" || (mode === "file" && fileStore.isSupported));
  $("#fileName").textContent = fileStore.name || "brak";
  $("#forgetFile").hidden = !fileStore.handle;
  const canShare = typeof navigator.canShare === "function"
    && navigator.canShare({ files: [new File(["{}"], "RozliczTo.json", { type: "application/json" })] });
  $("#shareFileManual").hidden = !canShare;
}

function changeStorageMode() {
  settings.storageMode = $("#storageMode").value;
  persistSettings();
  setSyncStatus("local");
  renderSettings();
  if (settings.storageMode === "drive") prepareGoogleIdentity();
  scheduleAutoSync();
}

async function chooseLocalFile(kind) {
  try {
    if (kind === "pick") await fileStore.pickExisting();
    else await fileStore.createNew();
    renderSettings();
    await syncStorage();
  } catch (error) {
    if (error?.name !== "AbortError") showToast(error.message || "Nie udało się wybrać pliku.");
  }
}

async function forgetLocalFile() {
  await fileStore.clear();
  setSyncStatus("local");
  renderSettings();
  showToast("Plik został odłączony. Dane pozostają na tym urządzeniu.");
}

async function shareJson() {
  const file = new File([JSON.stringify(data, null, 2)], "RozliczTo.json", { type: "application/json" });
  try {
    await navigator.share({ files: [file], title: "RozliczTo" });
  } catch (error) {
    if (error?.name !== "AbortError") showToast("Nie udało się udostępnić pliku.");
  }
}

async function mergeJsonFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const imported = normalizeData(JSON.parse(await file.text()));
    data = mergeData(data, imported, dirtyRecords);
    saveData();
    showToast("Dane z pliku zostały scalone z obecnymi.");
  } catch {
    showToast("Nie udało się odczytać pliku JSON.");
  } finally {
    event.target.value = "";
  }
}

function scheduleAutoSync() {
  if (!isSyncConfigured()) return;
  if (storageMode() === "drive" && !navigator.onLine) return;
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => syncStorage({ automatic: true }), 1000);
}

function prepareGoogleIdentity() {
  if (storageMode() !== "drive" || !settings.clientId || !navigator.onLine) return;
  driveStore.loadIdentityServices().catch(error => {
    setSyncStatus("local", "Google niedostępne");
    $("#syncStatus").title = error.message;
  });
}

function syncStorage({ automatic = false } = {}) {
  if (syncPromise) {
    syncRequested = true;
    return syncPromise;
  }

  syncPromise = performSync(automatic).finally(() => {
    syncPromise = null;
    if (syncRequested) {
      syncRequested = false;
      scheduleAutoSync();
    }
  });
  return syncPromise;
}

// Zwraca { label, read, write } albo null, gdy synchronizacja nie może ruszyć
// (brak konfiguracji lub potrzebne jest kliknięcie użytkownika).
async function openBackend(mode, automatic) {
  if (mode === "drive") {
    if (!settings.clientId) {
      if (!automatic) showToast("Najpierw podaj OAuth Client ID.");
      return null;
    }
    if (!driveStore.hasValidToken(settings.clientId)) {
      if (automatic) {
        setSyncStatus(
          "local",
          settings.driveConnectedAt ? "Zaloguj ponownie" : "Połącz Google",
          true
        );
        return null;
      }
      await driveStore.connect(settings.clientId);
    }
    const fileId = await driveStore.findOrCreateFile(settings.driveFileId);
    settings.driveFileId = fileId;
    persistSettings();
    return {
      label: "Google Drive",
      read: () => driveStore.readFile(fileId),
      write: payload => driveStore.writeFile(fileId, payload)
    };
  }

  if (mode === "file") {
    if (!fileStore.isSupported || !fileStore.handle) {
      if (!automatic) showToast("Najpierw wybierz plik w Ustawieniach.");
      return null;
    }
    if (!(await fileStore.hasPermission())) {
      if (automatic) {
        setSyncStatus("local", "Zezwól na dostęp do pliku", true);
        return null;
      }
      if (!(await fileStore.requestPermission())) {
        const error = new Error("Brak zgody na dostęp do pliku.");
        error.needsAuth = true;
        throw error;
      }
    }
    return {
      label: `plik ${fileStore.name}`,
      read: () => fileStore.read(),
      write: payload => fileStore.write(payload)
    };
  }

  return null;
}

async function performSync(automatic) {
  const mode = storageMode();
  if (mode === "none") return;
  try {
    setSyncStatus("syncing");
    const backend = await openBackend(mode, automatic);
    if (!backend) {
      if (!$("#syncStatus").classList.contains("needs-auth")) setSyncStatus("local");
      return;
    }
    const remoteText = await backend.read();
    let remoteData = defaultData();
    if (remoteText.trim()) {
      try {
        remoteData = normalizeData(JSON.parse(remoteText));
      } catch {
        throw new Error("Wybrany plik nie jest poprawnym plikiem RozliczTo (JSON).");
      }
    }
    data = mergeData(data, remoteData, dirtyRecords);
    bookDue();
    const snapshot = source => JSON.stringify({
      operations: source.operations,
      standingOrders: source.standingOrders,
      deletedRecords: source.deletedRecords
    });
    if (snapshot(data) !== snapshot(remoteData)) {
      await backend.write(data);
    }
    clearDirtyRecords();
    if (mode === "drive") settings.driveConnectedAt = new Date().toISOString();
    else settings.fileSyncedAt = new Date().toISOString();
    persistSettings();
    saveData(false);
    setSyncStatus("synced");
    if (!automatic) showToast(`Dane zostały zsynchronizowane: ${backend.label}.`);
  } catch (error) {
    const needsAuth = error.status === 401 || error.needsAuth === true;
    setSyncStatus(
      "local",
      needsAuth ? (mode === "file" ? "Zezwól na dostęp do pliku" : "Zaloguj ponownie")
        : automatic ? "Błąd synchronizacji" : "Tryb lokalny",
      needsAuth
    );
    if (automatic) $("#syncStatus").title = error.message;
    if (!automatic) showToast(error.message);
  }
}

function exportJson() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  downloadBlob(blob, "RozliczTo-kopia.json");
}

async function importJson(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    data = normalizeData(JSON.parse(await file.text()));
    saveData();
    showToast("Kopia JSON została zaimportowana.");
  } catch {
    showToast("Nie udało się odczytać pliku JSON.");
  } finally {
    event.target.value = "";
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportPdf() {
  const filters = getOperationFilters();
  const operations = filterOperations(data.operations, cycle, periodOffset, new Date(), "", filters);
  const customRange = Boolean(filters.dateFrom || filters.dateTo);
  const range = customRange ? null : getPeriodRange(cycle, periodOffset);
  const periodName = customRange ? "Zakres własny" : periodLabel(cycle, periodOffset);
  $("#printReport").innerHTML = buildPrintReport(operations, {
    periodName,
    rangeFrom: customRange ? filters.dateFrom : range?.start,
    rangeTo: customRange ? filters.dateTo : range?.end,
    filters
  });
  const previousTitle = document.title;
  document.title = `RozliczTo - ${filters.name || "Wszystkie"} - ${customRange ? `${filters.dateFrom || "początek"}_${filters.dateTo || "koniec"}` : periodName}`;
  const cleanup = () => {
    $("#printReport").innerHTML = "";
    document.title = previousTitle;
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

function init() {
  applyTheme(localStorage.getItem("rozliczto:theme") || "light");
  setupEvents();
  render();
  const initialView = location.hash.slice(1);
  navigate(VIEWS.includes(initialView) ? initialView : "dashboard");

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  }
  prepareGoogleIdentity();
  fileStore.load().finally(() => {
    renderSettings();
    bookDueLocally();
    scheduleAutoSync();
  });
}

init();
