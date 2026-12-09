// charts.js — graphiques SVG / HTML sans dépendance
import { escapeHtml, clamp, todayStr, addDays, startOfWeek, FR_DAYS_MIN, formatDateShortFr, FR_MONTHS_SHORT, pad } from './core.js';

function fmtNum(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1).replace('.', ',')}k`;
  if (!Number.isInteger(v)) return v.toFixed(1).replace('.', ',');
  return String(v);
}

// ---------- Histogramme ----------
export function barChart(data, opts = {}) {
  const { width = 640, height = 260, color = 'var(--accent)', valueSuffix = '', labelEvery = 1, showValues = false } = opts;
  const padL = 34; const padR = 12; const padT = 18; const padB = 34;
  const innerW = width - padL - padR; const innerH = height - padT - padB;
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  const niceMax = niceCeil(max);
  const slot = innerW / Math.max(1, data.length);
  const barW = Math.max(4, Math.min(46, slot * 0.62));

  let grid = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = (niceMax / ticks) * i;
    const y = padT + innerH - (innerH * i) / ticks;
    grid += `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" class="chart-grid"/>`;
    grid += `<text x="${padL - 6}" y="${y + 3}" class="chart-axis" text-anchor="end">${fmtNum(val)}</text>`;
  }

  let bars = '';
  data.forEach((d, i) => {
    const v = Number(d.value) || 0;
    const h = (v / niceMax) * innerH;
    const x = padL + i * slot + (slot - barW) / 2;
    const y = padT + innerH - h;
    const c = d.color || color;
    bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="3" fill="${c}" class="chart-bar"><title>${escapeHtml(d.label)} : ${fmtNum(v)}${valueSuffix}</title></rect>`;
    if (showValues && v > 0) bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" class="chart-value" text-anchor="middle">${fmtNum(v)}</text>`;
    if (i % labelEvery === 0) {
      bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${height - padB + 16}" class="chart-axis" text-anchor="middle">${escapeHtml(truncateLabel(d.label, slot))}</text>`;
    }
  });

  const chartLabel = opts.ariaLabel || 'Histogramme';
  return `<svg viewBox="0 0 ${width} ${height}" class="chart" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(chartLabel)}"><title>${escapeHtml(chartLabel)}</title>${grid}${bars}</svg>`;
}

function truncateLabel(s, slot) {
  const str = String(s ?? '');
  const maxChars = Math.max(3, Math.floor(slot / 6));
  return str.length > maxChars ? str.slice(0, maxChars - 1) + '…' : str;
}

function niceCeil(v) {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nice * exp;
}

// ---------- Courbes ----------
export function lineChart(series, opts = {}) {
  const { width = 640, height = 260, valueSuffix = '', labelEvery = 1, area = true } = opts;
  const padL = 34; const padR = 12; const padT = 18; const padB = 34;
  const innerW = width - padL - padR; const innerH = height - padT - padB;
  const labels = series[0]?.data.map((d) => d.label) || [];
  const n = Math.max(1, labels.length);
  const allValues = series.flatMap((s) => s.data.map((d) => Number(d.value) || 0));
  const max = Math.max(1, ...allValues);
  const niceMax = niceCeil(max);
  const stepX = innerW / Math.max(1, n - 1);

  let grid = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = (niceMax / ticks) * i;
    const y = padT + innerH - (innerH * i) / ticks;
    grid += `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" class="chart-grid"/>`;
    grid += `<text x="${padL - 6}" y="${y + 3}" class="chart-axis" text-anchor="end">${fmtNum(val)}</text>`;
  }

  let xLabels = '';
  labels.forEach((lab, i) => {
    if (i % labelEvery !== 0 && i !== labels.length - 1) return;
    const x = padL + i * stepX;
    xLabels += `<text x="${x.toFixed(1)}" y="${height - padB + 16}" class="chart-axis" text-anchor="middle">${escapeHtml(truncateLabel(lab, stepX * labelEvery))}</text>`;
  });

  let lines = '';
  series.forEach((s, si) => {
    const color = s.color || ['var(--accent)', 'var(--accent-2)', '#34d399', '#fbbf24'][si % 4];
    const pts = s.data.map((d, i) => {
      const x = padL + i * stepX;
      const y = padT + innerH - ((Number(d.value) || 0) / niceMax) * innerH;
      return [x, y];
    });
    if (!pts.length) return;
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    if (area && series.length === 1) {
      const areaPath = `${path} L${pts[pts.length - 1][0].toFixed(1)},${(padT + innerH).toFixed(1)} L${pts[0][0].toFixed(1)},${(padT + innerH).toFixed(1)} Z`;
      lines += `<path d="${areaPath}" fill="${color}" opacity="0.12"/>`;
    }
    lines += `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    pts.forEach((p, i) => {
      lines += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="${color}"><title>${escapeHtml(s.data[i].label)} : ${fmtNum(Number(s.data[i].value) || 0)}${valueSuffix}</title></circle>`;
    });
  });

  const chartLabel = opts.ariaLabel || 'Graphique en courbes';
  return `<svg viewBox="0 0 ${width} ${height}" class="chart" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(chartLabel)}"><title>${escapeHtml(chartLabel)}</title>${grid}${xLabels}${lines}</svg>`;
}

// ---------- Anneau (donut) ----------
export function donutChart(data, opts = {}) {
  const { size = 200, thickness = 26, centerLabel = '', centerSub = '' } = opts;
  const total = data.reduce((a, d) => a + (Number(d.value) || 0), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const cx = size / 2; const cy = size / 2;
  let acc = 0;
  let segments = '';
  if (total > 0) {
    for (const d of data) {
      const v = Number(d.value) || 0;
      if (v <= 0) continue;
      const frac = v / total;
      const dash = frac * c;
      segments += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${d.color || 'var(--accent)'}" stroke-width="${thickness}"
        stroke-dasharray="${dash.toFixed(2)} ${(c - dash).toFixed(2)}" stroke-dashoffset="${(-acc * c).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})" stroke-linecap="butt"><title>${escapeHtml(d.label)} : ${fmtNum(v)} (${Math.round(frac * 100)} %)</title></circle>`;
      acc += frac;
    }
  } else {
    segments = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border)" stroke-width="${thickness}"/>`;
  }
  const center = centerLabel
    ? `<text x="${cx}" y="${cy - 2}" class="donut-center" text-anchor="middle">${escapeHtml(centerLabel)}</text>${centerSub ? `<text x="${cx}" y="${cy + 15}" class="donut-sub" text-anchor="middle">${escapeHtml(centerSub)}</text>` : ''}`
    : `<text x="${cx}" y="${cy + 4}" class="donut-center" text-anchor="middle">${total ? fmtNum(total) : '0'}</text>`;
  const legend = `<ul class="chart-legend">${data.filter((d) => (Number(d.value) || 0) > 0).map((d) => `
      <li><span class="legend-dot" style="background:${d.color || 'var(--accent)'}"></span>${escapeHtml(d.label)}<strong>${fmtNum(Number(d.value) || 0)}</strong></li>`).join('')}</ul>`;
  const chartLabel = opts.ariaLabel || 'Répartition';
  return `<div class="donut-wrap"><svg viewBox="0 0 ${size} ${size}" class="chart donut" style="max-width:${size}px" role="img" aria-label="${escapeHtml(chartLabel)}"><title>${escapeHtml(chartLabel)}</title>${segments}${center}</svg>${legend}</div>`;
}

// ---------- Heatmap calendrier ----------
export function heatmapHTML(values = {}, weeks = 12, endDate = todayStr(), opts = {}) {
  const { color = 'var(--accent)', label = '' } = opts;
  const end = startOfWeek(endDate);
  const totalDays = weeks * 7;
  const start = addDays(end, -(totalDays - 7)); // reculer de (weeks-1) semaines
  // on part du lundi de la semaine contenant (endDate - (weeks-1) semaines)
  const firstDay = addDays(startOfWeek(endDate), -(weeks - 1) * 7);
  const counts = Object.values(values).map((v) => Number(v) || 0);
  const max = Math.max(1, ...counts);

  let cells = '';
  // en-tête des jours
  let dayLabels = `<div class="hm-corner"></div>${FR_DAYS_MIN.map((d) => `<div class="hm-daylabel">${d}</div>`).join('')}`;
  let columns = '';
  let cur = firstDay;
  for (let w = 0; w < weeks; w++) {
    let col = `<div class="hm-col">`;
    // mois au début de la colonne
    const firstOfCol = cur;
    const showMonth = firstOfCol.endsWith('-01') || w === 0 || firstOfCol.slice(5, 7) !== addDays(firstOfCol, -7).slice(5, 7);
    col += `<div class="hm-month">${showMonth ? FR_MONTHS_SHORT[Number(firstOfCol.slice(5, 7)) - 1] : ''}</div>`;
    for (let d = 0; d < 7; d++) {
      const date = cur;
      const v = Number(values[date]) || 0;
      const level = v === 0 ? 0 : clamp(Math.ceil((v / max) * 4), 1, 4);
      const inRange = date <= endDate;
      col += `<div class="hm-cell ${inRange ? '' : 'hm-future'}" data-level="${level}" title="${formatDateShortFr(date)} — ${v}${label ? ' ' + label : ''}"></div>`;
      cur = addDays(cur, 1);
    }
    col += '</div>';
    columns += col;
  }
  cells = `<div class="hm-scroll"><div class="hm-grid-days">${dayLabels}</div><div class="hm-weeks" style="--hm-color:${color}">${columns}</div></div>`;
  const legend = `<div class="hm-legend">Moins <span class="hm-cell" data-level="0"></span><span class="hm-cell" data-level="1"></span><span class="hm-cell" data-level="2"></span><span class="hm-cell" data-level="3"></span><span class="hm-cell" data-level="4"></span> Plus</div>`;
  return cells + legend;
}

// ---------- Sparkline ----------
export function sparkline(values = [], opts = {}) {
  const { width = 120, height = 32, color = 'var(--accent)' } = opts;
  if (!values.length) return '';
  const max = Math.max(1, ...values); const min = 0;
  const stepX = width / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => [i * stepX, height - ((Number(v) || 0) - min) / (max - min || 1) * height]);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${width} ${height}" class="sparkline" preserveAspectRatio="none"><path d="${path}" fill="none" stroke="${color}" stroke-width="1.5"/></svg>`;
}

export { pad };
