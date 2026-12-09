// router.js — routage par hash (#/chemin?param=valeur) avec paramètres dynamiques

let renderer = null;
export function setRenderer(fn) { renderer = fn; }
export function refresh() { renderCurrent(); }
export function renderCurrent() { if (renderer) renderer(); }

export function parseRoute() {
  let raw = (location.hash || '').replace(/^#/, '') || '/';
  let sectionPart = '';
  // Dans les URLs Atlas, `#/notes/id#Section`, le second `#` appartient à la route hash.
  const sectionIndex = raw.indexOf('#');
  if (sectionIndex !== -1) { sectionPart = raw.slice(sectionIndex + 1); raw = raw.slice(0, sectionIndex); }
  const [pathPart, queryPart = ''] = raw.split('?');
  const query = {};
  for (const [k, v] of new URLSearchParams(queryPart)) query[k] = v;
  let path = pathPart || '/';
  if (!path.startsWith('/')) path = '/' + path;
  // normaliser trailing slash
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  let section = '';
  if (sectionPart) { try { section = decodeURIComponent(sectionPart); } catch { section = sectionPart; } }
  return { path, query, section };
}

export function matchPath(pattern, path) {
  const pSeg = pattern.split('/').filter(Boolean);
  const pathSeg = path.split('/').filter(Boolean);
  if (pSeg.length !== pathSeg.length) return null;
  const params = {};
  for (let i = 0; i < pSeg.length; i++) {
    const p = pSeg[i]; const actual = decodeURIComponent(pathSeg[i]);
    if (p.startsWith(':')) params[p.slice(1)] = actual;
    else if (p !== actual) return null;
  }
  return params;
}

export function buildQuery(query = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v != null && v !== '') params.set(k, v);
  const s = params.toString();
  return s ? '?' + s : '';
}

export function navigate(path, { replace = false, query = null } = {}) {
  let target = String(path || '/');
  if (!target.startsWith('/')) target = '/' + target;
  if (query) target += buildQuery(query);
  const hash = '#' + target;
  if (location.hash === hash) { renderCurrent(); return; }
  if (replace) { location.replace(hash); renderCurrent(); }
  else location.hash = hash; // déclenche hashchange
}

export function navigateQuery(patch = {}, baseQuery = {}) {
  const route = parseRoute();
  const query = { ...route.query, ...patch };
  for (const k of Object.keys(query)) if (query[k] == null || query[k] === '') delete query[k];
  navigate(route.path, { query });
}

export function currentPath() { return parseRoute().path; }
