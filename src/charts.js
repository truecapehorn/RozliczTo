// Proste wykresy SVG/HTML bez zewnętrznych bibliotek, żeby PWA działała offline.
// Kolory osi i siatki pochodzą z klas CSS (motyw jasny/ciemny), kolory serii z danych.

export const PALETTE = [
  "#2a8f6a", "#d9674f", "#3b82c4", "#e0a82e", "#8a5fbf", "#4fb3bf",
  "#d9779c", "#7a8b99", "#8fb339", "#b5651d", "#5b7db1", "#9c9c9c"
];

const W = 900;
const H = 320;
const M = { top: 14, right: 14, bottom: 30, left: 58 };

function esc(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[ch]);
}

const axisFormat = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 });

export function niceScale(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1; }
  if (max === min) max = min + 1;
  const raw = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let value = lo; value <= hi + step / 2; value += step) ticks.push(Math.round(value * 1e6) / 1e6);
  return { min: lo, max: hi, ticks };
}

function frame({ labels, scale, formatLabel, xAt, bandWidth }) {
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const y = value => M.top + plotH - ((value - scale.min) / (scale.max - scale.min)) * plotH;
  const every = Math.max(1, Math.ceil(labels.length / 10));
  const grid = scale.ticks.map(tick => `
    <line class="chart-grid${tick === 0 ? " chart-zero" : ""}" x1="${M.left}" x2="${W - M.right}" y1="${y(tick)}" y2="${y(tick)}"></line>
    <text class="chart-text" x="${M.left - 8}" y="${y(tick) + 4}" text-anchor="end">${axisFormat.format(tick / 100)}</text>`).join("");
  const xLabels = labels.map((label, index) => index % every === 0
    ? `<text class="chart-text" x="${xAt(index) + bandWidth / 2}" y="${H - 9}" text-anchor="middle">${esc(formatLabel(label))}</text>`
    : "").join("");
  return { plotW, plotH, y, grid, xLabels };
}

function tooltip(label, series, index, formatValue, formatLabel) {
  const lines = series
    .filter(item => item.values[index])
    .map(item => `${item.name}: ${formatValue(item.values[index])}`);
  return `${formatLabel(label)}${lines.length ? `\n${lines.join("\n")}` : "\nbrak danych"}`;
}

function svgWrap(content, description) {
  return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(description)}" preserveAspectRatio="xMidYMid meet">${content}</svg>`;
}

export function barChart({ labels, series, stacked = false, formatLabel = String, formatValue = String, description = "Wykres słupkowy" }) {
  if (!labels.length) return "";
  const totals = labels.map((_, index) => series.reduce((sum, item) => sum + (item.values[index] || 0), 0));
  const maxValue = stacked ? Math.max(...totals) : Math.max(...series.flatMap(item => item.values));
  const scale = niceScale(0, maxValue || 1);
  const plotW = W - M.left - M.right;
  const band = plotW / labels.length;
  const xAt = index => M.left + index * band;
  const { y, grid, xLabels } = frame({ labels, scale, formatLabel, xAt, bandWidth: band });
  const inner = band * 0.74;
  const offset = (band - inner) / 2;

  const bars = labels.map((label, index) => {
    let cursor = 0;
    return series.map((item, seriesIndex) => {
      const value = item.values[index] || 0;
      if (!value) return "";
      if (stacked) {
        const top = y(cursor + value);
        const height = y(cursor) - top;
        cursor += value;
        return `<rect x="${xAt(index) + offset}" y="${top}" width="${inner}" height="${Math.max(height, 0)}" fill="${item.color}"></rect>`;
      }
      const width = inner / series.length;
      const top = y(value);
      return `<rect x="${xAt(index) + offset + width * seriesIndex}" y="${top}" width="${Math.max(width - 0.5, 1)}" height="${y(0) - top}" fill="${item.color}"></rect>`;
    }).join("");
  }).join("");

  const hits = labels.map((label, index) =>
    `<rect class="chart-hit" x="${xAt(index)}" y="${M.top}" width="${band}" height="${H - M.top - M.bottom}"><title>${esc(tooltip(label, series, index, formatValue, formatLabel))}</title></rect>`
  ).join("");

  return svgWrap(`${grid}${bars}${xLabels}${hits}`, description);
}

export function lineChart({ labels, series, area = false, formatLabel = String, formatValue = String, description = "Wykres liniowy" }) {
  if (!labels.length) return "";
  const all = series.flatMap(item => item.values);
  const scale = niceScale(Math.min(...all, 0), Math.max(...all, 0));
  const plotW = W - M.left - M.right;
  const count = labels.length;
  const xAt = index => count === 1 ? M.left + plotW / 2 : M.left + (index * plotW) / (count - 1);
  const { y, grid, xLabels } = frame({ labels, scale, formatLabel, xAt, bandWidth: 0 });
  const baseline = y(Math.min(Math.max(0, scale.min), scale.max));

  const paths = series.map(item => {
    const points = item.values.map((value, index) => `${xAt(index).toFixed(1)},${y(value).toFixed(1)}`);
    const line = `<polyline class="chart-line" fill="none" stroke="${item.color}" stroke-width="2" stroke-linejoin="round" points="${points.join(" ")}"></polyline>`;
    if (!area || count < 2) return line;
    const fill = `${xAt(0).toFixed(1)},${baseline} ${points.join(" ")} ${xAt(count - 1).toFixed(1)},${baseline}`;
    return `<polygon points="${fill}" fill="${item.color}" fill-opacity=".16"></polygon>${line}`;
  }).join("");

  const dots = count <= 40
    ? series.map(item => item.values.map((value, index) =>
      `<circle cx="${xAt(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="2.4" fill="${item.color}"></circle>`).join("")).join("")
    : "";

  const slot = count === 1 ? plotW : plotW / (count - 1);
  const hits = labels.map((label, index) =>
    `<rect class="chart-hit" x="${(xAt(index) - slot / 2).toFixed(1)}" y="${M.top}" width="${slot.toFixed(1)}" height="${H - M.top - M.bottom}"><title>${esc(tooltip(label, series, index, formatValue, formatLabel))}</title></rect>`
  ).join("");

  return svgWrap(`${grid}${paths}${dots}${xLabels}${hits}`, description);
}

export function legend(series) {
  return `<ul class="chart-legend">${series.map(item =>
    `<li><span class="chart-swatch" style="background:${item.color}"></span>${esc(item.name)}</li>`).join("")}</ul>`;
}

// Poziome słupki jako HTML (czytelne na wąskich ekranach, długie etykiety się zawijają).
export function barList(items, { formatValue = String, color = PALETTE[0], total = 0 } = {}) {
  const max = Math.max(...items.map(item => item.value), 1);
  return `<ul class="bar-list">${items.map((item, index) => {
    const share = total > 0 ? ` <small>${((item.value / total) * 100).toFixed(1).replace(".", ",")}%</small>` : "";
    return `<li>
      <span class="bar-list-label">${esc(item.label)}</span>
      <span class="bar-list-track"><span class="bar-list-fill" style="width:${(item.value / max) * 100}%;background:${item.color || (color === "palette" ? PALETTE[index % PALETTE.length] : color)}"></span></span>
      <span class="bar-list-value">${formatValue(item.value)}${share}</span>
    </li>`;
  }).join("")}</ul>`;
}
