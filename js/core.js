// core.js — utilitaires : dates, texte, identifiants, sécurité
// Tout est local, zéro dépendance.

export const FR_MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];
export const FR_MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const FR_DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const FR_DAYS_SHORT = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
export const FR_DAYS_MIN = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export const PALETTE = [
  '#7c5cff', '#22d3ee', '#34d399', '#fbbf24', '#f87171', '#f472b6',
  '#60a5fa', '#a78bfa', '#fb923c', '#2dd4bf', '#e879f9', '#94a3b8',
  '#facc15', '#4ade80', '#38bdf8', '#fb7185',
];

export function pickColor(i = 0) { return PALETTE[i % PALETTE.length]; }

export function pad(n) { return String(n).padStart(2, '0'); }

export function formatISODate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayStr(d = new Date()) { return formatISODate(d); }

export function nowIso() { return new Date().toISOString(); }

export function isValidDateStr(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const d = parseISODate(str);
  return formatISODate(d) === str;
}

export function parseISODate(str) {
  const [y, m, d] = String(str).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(str, n) {
  const d = parseISODate(str);
  d.setDate(d.getDate() + n);
  return formatISODate(d);
}

export function addMonths(str, n) {
  const d = parseISODate(str);
  d.setMonth(d.getMonth() + n);
  return formatISODate(d);
}

export function diffDays(a, b) {
  return Math.round((parseISODate(a) - parseISODate(b)) / 86400000);
}

export function startOfWeek(str, weekStart = 1) {
  // weekStart: 0 = dimanche, 1 = lundi (défaut ISO). Retourne le premier jour (lundi) au format ISO.
  const d = parseISODate(str);
  const day = d.getDay(); // 0 dimanche … 6 samedi
  const diff = (day - weekStart + 7) % 7;
  d.setDate(d.getDate() - diff);
  return formatISODate(d);
}

export function endOfWeek(str, weekStart = 1) { return addDays(startOfWeek(str, weekStart), 6); }

export function weekDaysOf(str) {
  const start = startOfWeek(str);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function monthMatrix(year, month) {
  // month 0-11 ; retourne 6 semaines (42 jours), lundi en premier, incluant les jours adjacents.
  const first = formatISODate(new Date(year, month, 1));
  let cur = startOfWeek(first);
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) { week.push(cur); cur = addDays(cur, 1); }
    weeks.push(week);
  }
  return weeks;
}

export function daysInMonth(year, month) { return new Date(year, month + 1, 0).getDate(); }

export function formatFrenchDate(str, opts = {}) {
  if (!str) return '';
  const key = str.slice(0, 10);
  if (!isValidDateStr(key)) return '';
  const d = parseISODate(key);
  const { weekday = false, year = true } = opts;
  let out = `${d.getDate()} ${FR_MONTHS[d.getMonth()]}`;
  if (year) out += ` ${d.getFullYear()}`;
  if (weekday) out = `${FR_DAYS[(d.getDay() + 6) % 7]} ${out}`;
  return out;
}

export function formatDateFr(str, withWeekday = false) {
  if (!str) return '';
  const key = str.slice(0, 10);
  if (!isValidDateStr(key)) return '';
  const d = parseISODate(key);
  const base = `${d.getDate()} ${FR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  if (!withWeekday) return base;
  return `${FR_DAYS[(d.getDay() + 6) % 7]} ${base}`;
}

export function formatDateShortFr(str) {
  if (!str) return '';
  const key = str.slice(0, 10);
  if (!isValidDateStr(key)) return '';
  const d = parseISODate(key);
  return `${pad(d.getDate())} ${FR_MONTHS_SHORT[d.getMonth()]}`;
}

export function formatTimeFr(isoOrStr, withDate = false) {
  if (!isoOrStr) return '';
  const d = new Date(isoOrStr);
  if (isNaN(d.getTime())) return '';
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (!withDate) return time;
  return `${formatISODate(d)} ${time}`;
}

export function relativeTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  const diffSec = Math.round((Date.now() - d.getTime()) / 1000);
  if (diffSec < 5) return 'à l’instant';
  if (diffSec < 60) return `il y a ${diffSec} s`;
  const min = Math.round(diffSec / 60);
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const days = Math.round(h / 24);
  if (days === 1) return 'hier';
  if (days < 30) return `il y a ${days} j`;
  const months = Math.round(days / 30);
  if (months < 12) return `il y a ${months} mois`;
  return `il y a ${Math.round(months / 12)} an${months >= 24 ? 's' : ''}`;
}

export function dueLabel(dateStr, done = false) {
  if (!dateStr || done) return '';
  const today = todayStr();
  if (dateStr < today) {
    const n = diffDays(today, dateStr);
    return n === 1 ? 'en retard de 1 jour' : `en retard de ${n} jours`;
  }
  if (dateStr === today) return 'aujourd’hui';
  if (dateStr === addDays(today, 1)) return 'demain';
  return `dans ${diffDays(dateStr, today)} jours`;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function escapeAttr(s) { return escapeHtml(s); }

export function stripMarkdown(s) {
  return String(s ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~`-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncate(s, n = 120) {
  const str = String(s ?? '');
  if (str.length <= n) return str;
  return str.slice(0, n - 1).trimEnd() + '…';
}

export function wordCount(s) {
  const t = stripMarkdown(s).trim();
  return t ? t.split(/\s+/).length : 0;
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

export function debounce(fn, ms = 300) {
  let t = null;
  const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  wrapped.cancel = () => clearTimeout(t);
  wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
  return wrapped;
}

export function groupBy(arr, fn) {
  const out = {};
  for (const item of arr) {
    const key = typeof fn === 'function' ? fn(item) : item[fn];
    (out[key] = out[key] || []).push(item);
  }
  return out;
}

export function uniq(arr) { return [...new Set(arr)]; }

export function clone(obj) { return obj == null ? obj : JSON.parse(JSON.stringify(obj)); }

export function plural(n, one, many) { return `${n} ${n > 1 ? many : one}`; }

export function formatMinutes(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${pad(rest)}` : `${h} h`;
}

export function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h} h ${pad(m)}`;
  return `${pad(m)}:${pad(r)}`;
}

export function formatClock(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h}:${pad(m)}:${pad(r)}`;
  return `${pad(m)}:${pad(r)}`;
}

// Accepte « 8:3 », « 8h30 », « 0830 » et renvoie « 08:30 » ; renvoie '' si invalide.
export function normalizeTimeInput(value) {
  let raw = String(value || '').trim().toLowerCase().replace('h', ':').replace(/[^0-9:]/g, '');
  let [hourPart, minutePart] = raw.split(':');
  if (minutePart === undefined) {
    if (raw.length !== 4) return '';
    hourPart = raw.slice(0, 2); minutePart = raw.slice(2);
  }
  const hour = Number(hourPart); const minute = Number(minutePart);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 23 || minute > 59) return '';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

// Une couleur stockée ne doit jamais pouvoir sortir de son attribut HTML.
export function safeColor(value, fallback = '') {
  const v = String(value ?? '').trim();
  if (/^#[0-9a-f]{3,8}$/i.test(v)) return v;
  if (/^var\(--[a-z0-9-]+\)$/i.test(v)) return v;
  if (/^(rgba?|hsla?)\([0-9.,%\s/]+\)$/i.test(v) && v.length < 80) return v;
  return fallback;
}

export function safeUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return ''; // protocole inconnu (ex. javascript:)
  return u; // relatif / ancre
}

export function downloadFile(filename, content, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

export function pickTagColor(tag) {
  let h = 0;
  for (const ch of String(tag)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 70% 60%)`;
}
