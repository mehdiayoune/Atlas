// search.js — recherche globale dans toutes les données
import { stripMarkdown, truncate, escapeHtml } from './core.js';
import { getState, ACTIVITY_TYPES } from './store.js';

function includes(hay, q) { return String(hay ?? '').toLowerCase().includes(q); }
function tagsMatch(tags, q) { return (tags || []).some((t) => includes(t, q)); }

export function searchAll(query, limit = 50) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const s = getState();
  const results = [];

  for (const p of s.projects) {
    let score = 0;
    if (includes(p.name, q)) score += 3;
    if (includes(p.description, q)) score += 1;
    if (includes(p.notes, q)) score += 1;
    if (tagsMatch(p.tags, q)) score += 1;
    if (includes(p.category, q)) score += 1;
    if (score) results.push({ type: 'project', id: p.id, title: p.name || 'Sans nom', subtitle: p.description || '', path: `/projects/${p.id}`, icon: p.emoji || '📁', score, color: p.color });
  }

  for (const t of s.tasks) {
    let score = 0;
    if (includes(t.title, q)) score += 3;
    if (includes(t.description, q)) score += 1;
    if (tagsMatch(t.tags, q)) score += 1;
    if ((t.subtasks || []).some((x) => includes(x.title, q))) score += 1;
    if ((t.comments || []).some((x) => includes(x.content, q))) score += 1;
    if (score) {
      const project = s.projects.find((p) => p.id === t.projectId);
      results.push({ type: 'task', id: t.id, title: t.title || 'Sans titre', subtitle: project?.name || truncate(stripMarkdown(t.description), 80) || '', path: `/tasks/${t.id}`, icon: t.status === 'done' ? '✅' : '☑️', score });
    }
  }

  for (const h of s.habits) {
    let score = 0;
    if (includes(h.name, q)) score += 3;
    if (includes(h.description, q)) score += 1;
    if (score) results.push({ type: 'habit', id: h.id, title: h.name || 'Sans nom', subtitle: h.description || '', path: `/habits/${h.id}`, icon: h.emoji || '🔁', score, color: h.color });
  }

  for (const j of s.journal) {
    let score = 0;
    if (includes(j.title, q)) score += 3;
    if (includes(j.content, q)) score += 1;
    if (tagsMatch(j.tags, q)) score += 1;
    if (includes(j.date, q)) score += 1;
    if (score) results.push({ type: 'journal', id: j.id, title: j.title || `Journal du ${j.date}`, subtitle: truncate(stripMarkdown(j.content), 90), path: `/journal/${j.date}`, icon: '📓', score });
  }

  for (const n of s.notes) {
    let score = 0;
    if (includes(n.title, q)) score += 3;
    if (includes(n.content, q)) score += 1;
    if (tagsMatch(n.tags, q)) score += 1;
    if (includes(n.folder, q)) score += 1;
    if (score) results.push({ type: 'note', id: n.id, title: n.title || 'Sans titre', subtitle: truncate(stripMarkdown(n.content), 90), path: `/notes/${n.id}`, icon: '🗒️', score });
  }

  for (const g of s.goals) {
    let score = 0;
    if (includes(g.title, q)) score += 3;
    if (includes(g.description, q)) score += 1;
    if (score) results.push({ type: 'goal', id: g.id, title: g.title || 'Sans titre', subtitle: g.description || '', path: `/goals/${g.id}`, icon: '🎯', score });
  }

  for (const e of s.events) {
    let score = 0;
    if (includes(e.title, q)) score += 3;
    if (includes(e.description, q)) score += 1;
    if (includes(e.date, q)) score += 1;
    if (score) results.push({ type: 'event', id: e.id, title: e.title || 'Sans titre', subtitle: e.date || '', path: `/calendar?day=${e.date}`, icon: '📅', score });
  }

  for (const a of s.activities) {
    if (a.type === 'system') continue;
    let score = 0;
    if (includes(a.message, q)) score += 1;
    if (a.meta && includes(a.meta.note, q)) score += 1;
    if (score) {
      const typeInfo = ACTIVITY_TYPES[a.type] || ACTIVITY_TYPES.system;
      results.push({ type: 'activity', id: a.id, title: a.message, subtitle: typeInfo.label, path: '/chronicle', icon: typeInfo.emoji, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

export const TYPE_LABELS = {
  project: 'Projet', task: 'Tâche', habit: 'Habitude', journal: 'Journal', note: 'Note', goal: 'Objectif', event: 'Événement', activity: 'Chronique',
};

export function highlight(text, query) {
  const t = escapeHtml(text || '');
  const q = String(query || '').trim();
  if (!q) return t;
  const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');
  return t.replace(re, '<mark>$1</mark>');
}
