// router.js — routage par hash (#/chemin?param=valeur) avec paramètres dynamiques

let renderer = null;
export function setRenderer(fn) { renderer = fn; }
export function refresh() { renderCurrent(); }
export function renderCurrent() { if (renderer) renderer(); }

// Transition native entre deux pages (progressive enhancement).
export function renderWithTransition() {
  const reduce = document.documentElement.classList.contains('reduce-motion') || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const tourOpen = !!document.querySelector('.tour-overlay');
  if (!document.startViewTransition || reduce || tourOpen) { renderCurrent(); return; }
  const root = document.documentElement;
  try {
    root.classList.add('vt-running');
    const transition = document.startViewTransition(() => renderCurrent());
    // Une transition interrompue rejette ready/finished : ce n’est pas une erreur utilisateur.
    transition.ready?.catch(() => {});
    transition.finished.catch(() => {}).finally(() => root.classList.remove('vt-running'));
  } catch { root.classList.remove('vt-running'); renderCurrent(); }
}

export function parseRoute() {
  let path = location.pathname || '/';
  if (path.endsWith('/index.html')) path = path.slice(0, -'/index.html'.length) || '/';
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  const query = {};
  for (const [k, v] of new URLSearchParams(location.search)) query[k] = v;
  // Le fragment ne sert plus au routage : seulement aux sections d’une note (/notes/id#Section).
  let section = '';
  const fragment = (location.hash || '').replace(/^#/, '');
  if (fragment && !fragment.startsWith('/')) { try { section = decodeURIComponent(fragment); } catch { section = fragment; } }
  return { path: path || '/', query, section };
}

// Anciens liens #/tasks : on les convertit en /tasks sans perdre la destination.
export function redirectLegacyHash() {
  if (!(location.hash || '').startsWith('#/')) return false;
  history.replaceState({}, '', location.hash.slice(1));
  return true;
}

export function matchPath(pattern, path) {
  const pSeg = pattern.split('/').filter(Boolean);
  const pathSeg = path.split('/').filter(Boolean);
  if (pSeg.length !== pathSeg.length) return null;
  const params = {};
  for (let i = 0; i < pSeg.length; i++) {
    const p = pSeg[i];
    let actual = pathSeg[i];
    try { actual = decodeURIComponent(actual); } catch { return null; } // % mal formé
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
  const current = location.pathname + location.search;
  if (current === target) { renderCurrent(); return; }
  const pathChanged = target.split('?')[0] !== location.pathname;
  if (replace) history.replaceState({}, '', target);
  else history.pushState({}, '', target);
  if (pathChanged) renderWithTransition();
  else renderCurrent();
}

export function navigateQuery(patch = {}, baseQuery = {}) {
  const route = parseRoute();
  const query = { ...route.query, ...patch };
  for (const k of Object.keys(query)) if (query[k] == null || query[k] === '') delete query[k];
  navigate(route.path, { query });
}

export function currentPath() { return parseRoute().path; }
