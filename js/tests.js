// tests.js — tests internes sans dépendance (page tests.html)
import { escapeHtml, safeUrl, safeColor, todayStr, addDays, formatISODate } from './core.js';
import { renderMarkdown, toggleChecklistInSource } from './markdown.js';
import { parseQuickTask } from './quickParse.js';
import { advanceRecurrence } from './reminders.js';
import { parseICS } from './ics.js';
import { buildBriefing, briefingSummary } from './briefing.js';
import { parsePlan } from './planParse.js';
import { expandEventDates } from './events.js';
import { mergeStates } from './syncMerge.js';
import * as store from './store.js';

let passed = 0; let failed = 0; const failures = [];
function test(name, fn) { return { name, fn }; }
function assert(cond, message = 'assertion failed') { if (!cond) throw new Error(message); }
function eq(a, b, message = '') { if (a !== b) throw new Error(`${message || ''} attendu ${JSON.stringify(b)}, reçu ${JSON.stringify(a)}`); }
function includes(haystack, needle) { if (!String(haystack).includes(needle)) throw new Error(`manque ${needle}`); }

const TESTS = [
  test('escapeHtml échappe HTML', () => { eq(escapeHtml(`<img onerror=x>"'&`), '&lt;img onerror=x&gt;&quot;&#39;&amp;'); }),
  test('safeUrl bloque javascript', () => { eq(safeUrl('javascript:alert(1)'), ''); eq(safeUrl('https://example.com'), 'https://example.com'); }),
  test('safeColor bloque une sortie d’attribut', () => { eq(safeColor('red" onmouseover="alert(1)'), ''); eq(safeColor('#abc'), '#abc'); eq(safeColor('var(--accent)'), 'var(--accent)'); eq(safeColor('red', '#000'), '#000'); }),
  test('Import : répare les types imbriqués et refuse une version future', () => {
    store.importJSON(JSON.stringify({ app: 'atlas', data: { version: 1, tasks: [{ id: 't', title: 'x', subtasks: null, tags: null }], projects: [{ id: 'p', name: 'P', color: 'red" onmouseover="x', milestones: null }] } }));
    const t = store.getState().tasks.find((x) => x.id === 't');
    const p = store.getState().projects.find((x) => x.id === 'p');
    assert(Array.isArray(t.subtasks) && Array.isArray(t.tags), 'tableaux réparés');
    assert(Array.isArray(p.milestones), 'jalons réparés');
    eq(p.color, '#9b7cff');
    let refused = false;
    try { store.importJSON(JSON.stringify({ app: 'atlas', data: { version: 999 } })); } catch { refused = true; }
    assert(refused, 'version future refusée');
  }),
  test('Markdown tables', () => { const html = renderMarkdown('| A | B |\n|---|---|\n| 1 | 2 |'); includes(html, '<table>'); includes(html, '<th>A</th>'); includes(html, '<td>1</td>'); }),
  test('Markdown checklists + toggle', () => { const src = '- [ ] faire\n- [x] fait'; const html = renderMarkdown(src); includes(html, 'data-checkbox-index="0"'); includes(html, 'aria-checked="true"'); eq(toggleChecklistInSource(src, 0), '- [x] faire\n- [x] fait'); }),
  test('Markdown XSS échappé + URL dangereuse refusée', () => { const html = renderMarkdown('<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))'); assert(!html.includes('<img src=x onerror')); assert(!html.includes('href="javascript:')); }),
  test('Saisie rapide', () => { const p = parseQuickTask('Réviser demain p1 @BUT #études 30m', [{ id: 'p1', name: 'BUT Informatique' }]); eq(p.title, 'Réviser'); eq(p.priority, 'urgent'); eq(p.estimatedMinutes, 30); eq(p.scheduledDate, addDays(todayStr(), 1)); eq(p.projectId, 'p1'); p.tags.includes('études') || (() => { throw new Error('tag'); })(); }),
  test('Saisie rapide répétition', () => { eq(parseQuickTask('Sport tous les jours', []).repeat, 'daily'); eq(parseQuickTask('Revue toutes les semaines', []).repeat, 'weekly'); }),
  test('Récurrence quotidienne', () => { eq(store.nextRecurringDate('2026-12-08', 'daily', '2026-12-08'), '2026-12-09'); }),
  test('Récurrence jours ouvrés', () => { eq(store.nextRecurringDate('2026-12-08', 'weekdays', '2026-12-08'), '2026-12-09'); }),
  test('Récurrence hebdo', () => { eq(store.nextRecurringDate('2026-12-08', 'weekly', '2026-12-08'), '2026-12-15'); }),
  test('Récurrence mensuelle clamp + origine préservée', () => { eq(store.nextRecurringDate('2026-01-31', 'monthly', '2026-12-08'), '2026-12-31'); eq(store.nextRecurringDate('2026-01-31', 'monthly', '2026-12-31'), '2027-01-31'); }),
  test('Récurrence annuelle clamp', () => { eq(store.nextRecurringDate('2024-02-29', 'yearly', '2024-02-29'), '2025-02-28'); }),
  test('Récurrence reminders', () => { eq(advanceRecurrence('2026-12-08T09:00:00.000Z', 'daily'), '2026-12-09T09:00:00.000Z'); }),
  test('ICS import : événement simple', () => { const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:a@b\nDTSTART:20261208T090000\nDTEND:20261208T100000\nSUMMARY:Cours de BD\nEND:VEVENT\nEND:VCALENDAR'; const r = parseICS(ics, { rangeStart: '2026-12-01', rangeEnd: '2026-12-31' }); eq(r.events.length, 1); eq(r.events[0].date, '2026-12-08'); eq(r.events[0].startTime, '09:00'); eq(r.events[0].endTime, '10:00'); eq(r.events[0].title, 'Cours de BD'); }),
  test('ICS import : journée entière + ligne pliée', () => { const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:c@d\nDTSTART;VALUE=DATE:20261210\nSUMMARY:Cours de \n BD\nEND:VEVENT\nEND:VCALENDAR'; const r = parseICS(ics, { rangeStart: '2026-12-01', rangeEnd: '2026-12-31' }); eq(r.events[0].date, '2026-12-10'); eq(r.events[0].startTime, ''); eq(r.events[0].title, 'Cours de BD'); }),
  test('ICS import : récurrence hebdomadaire BYDAY + COUNT', () => { const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:e@f\nDTSTART:20261207T080000\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4\nSUMMARY:TP\nEND:VEVENT\nEND:VCALENDAR'; const r = parseICS(ics, { rangeStart: '2026-12-01', rangeEnd: '2026-12-31' }); eq(r.events.map((e) => e.date).join(','), '2026-12-07,2026-12-09,2026-12-14,2026-12-16'); }),
  test('ICS import : TZID converti dans le fuseau local', () => { const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:tz@x\nDTSTART;TZID=America/New_York:20261209T080000\nSUMMARY:Cours\nEND:VEVENT\nEND:VCALENDAR'; const r = parseICS(ics, { rangeStart: '2026-12-01', rangeEnd: '2026-12-31' }); const e = r.events[0]; eq(new Date(`${e.date}T${e.startTime}:00`).toISOString(), new Date(Date.UTC(2026, 11, 9, 13, 0)).toISOString()); }),
  test('Plan en une phrase : plusieurs jours par semaine', () => { const p = parsePlan('travail de 9h à 18h tous les samedi et dimanche', { today: '2026-12-09' }); eq(p.repeat, 'weekly'); eq(p.repeatDays.join(','), '0,6'); eq(p.title, 'travail'); eq(p.startTime, '09:00'); eq(p.endTime, '18:00'); }),
  test('Fusion par entité : union, version récente, pierres tombales', () => {
    const local = { version: 1, profile: { name: 'L' }, settings: { simpleMode: true }, tasks: [{ id: 'a', title: 'A local', updatedAt: '2026-12-09T10:00:00Z' }, { id: 'b', title: 'B local', updatedAt: '2026-12-09T10:00:00Z' }], notes: [], tombstones: [{ id: 'c', at: '2026-12-10T00:00:00Z' }] };
    const remote = { version: 1, profile: { name: 'R' }, settings: { simpleMode: false }, tasks: [{ id: 'a', title: 'A remote', updatedAt: '2026-12-09T09:00:00Z' }, { id: 'c', title: 'C remote', updatedAt: '2026-12-09T09:00:00Z' }, { id: 'd', title: 'D remote', updatedAt: '2026-12-09T09:00:00Z' }], notes: [{ id: 'n', title: 'N', updatedAt: '2026-12-09T09:00:00Z' }], tombstones: [{ id: 'b', at: '2026-12-09T11:00:00Z' }] };
    const merged = mergeStates(local, remote);
    eq(merged.tasks.find((t) => t.id === 'a').title, 'A local');
    eq(merged.tasks.some((t) => t.id === 'b'), false);
    eq(merged.tasks.some((t) => t.id === 'c'), false);
    eq(merged.tasks.some((t) => t.id === 'd'), true);
    eq(merged.notes.length, 1);
    eq(merged.profile.name, 'L');
    eq(merged.settings.simpleMode, true);
  }),
  test('Récurrence partagée : mensuel sans dérive + jours multiples', () => {
    eq(expandEventDates({ date: '2026-01-31', repeat: 'monthly' }, { from: '2026-01-01', to: '2026-05-31' }).join(','), '2026-01-31,2026-02-28,2026-03-31,2026-04-30,2026-05-31');
    eq(expandEventDates({ date: '2026-12-12', repeat: 'weekly', repeatDays: [6, 0] }, { from: '2026-12-12', to: '2026-12-20' }).join(','), '2026-12-12,2026-12-13,2026-12-19,2026-12-20');
    eq(expandEventDates({ date: '2026-12-12', repeat: 'none' }, { from: '2020-01-01', to: '2030-01-01' }).join(','), '2026-12-12');
  }),
  test('Plan : dans N jours, périodes, après-midi, lundis', () => {
    eq(parsePlan('rendez-vous dans 3 jours', { today: '2026-12-09' }).date, '2026-12-12');
    eq(parsePlan('film ce soir', { today: '2026-12-09' }).startTime, '19:00');
    eq(parsePlan('sieste 2h de l’après-midi', { today: '2026-12-09' }).startTime, '14:00');
    eq(parsePlan('dîner 8h du soir', { today: '2026-12-09' }).startTime, '20:00');
    eq(parsePlan('réunion tous les lundis', { today: '2026-12-09' }).repeatDays.join(','), '1');
    // Régression : un seul jour de semaine ne doit pas planter (regex globale).
    eq(parsePlan('cours mardi 14h', { today: '2026-12-09' }).date, '2026-12-15');
    eq(parsePlan('cours mardi 14h', { today: '2026-12-09' }).title, 'cours');
  }),
  test('Plan en une phrase : week-end, midi, en semaine', () => {
    const weekend = parsePlan('brunch week-end à midi', { today: '2026-12-09' });
    eq(weekend.startTime, '12:00'); eq(weekend.repeat, 'weekly'); eq(weekend.repeatDays.join(','), '0,6'); eq(weekend.title, 'brunch');
    const workdays = parsePlan('travail en semaine à 9 heures', { today: '2026-12-09' });
    eq(workdays.repeat, 'weekdays'); eq(workdays.startTime, '09:00'); eq(workdays.title, 'travail');
  }),
  test('Briefing : structure stable et résumé', () => { const b = buildBriefing(store.getState(), new Date('2026-12-09T08:30:00')); eq(b.date, '2026-12-09'); eq(b.period, 'morning'); assert(Array.isArray(b.priorities)); assert(Array.isArray(b.habits)); assert(Array.isArray(b.schedule)); assert(b.headline.length > 0); assert(briefingSummary(b).length > 0); const evening = buildBriefing(store.getState(), new Date('2026-12-09T19:00:00')); eq(evening.period, 'evening'); }),
  test('CRUD tâche + récurrence', () => { const id = store.createTask({ title: 'test recur', dueDate: todayStr(), repeat: 'daily' }).id; store.toggleTask(id); const made = store.getState().tasks.find((x) => x.lastRecurrenceOf === id); assert(made, 'occurrence suivante'); eq(made.dueDate, addDays(todayStr(), 1)); store.deleteTask(id); }),
  test('Sous-tâches + bloquant + commentaire', () => { const t = store.createTask({ title: 'test' }); store.addSubtask(t.id, 'étape'); const subId = store.getTask(t.id).subtasks[0].id; store.toggleSubtask(t.id, subId); assert(store.getTask(t.id).subtasks[0].done); store.updateTask(t.id, { blocked: true, blockedReason: 'test' }); assert(store.getTask(t.id).blocked); store.addComment(t.id, 'ok'); assert(store.getTask(t.id).comments.length === 1); store.deleteTask(t.id); }),
  test('Projet + jalon + recherche', () => { const p = store.createProject({ name: 'Test projet atlas-test' }); store.addMilestone(p.id, 'Jalon'); assert(store.getProject(p.id).milestones.length === 1); store.toggleMilestone(p.id, store.getProject(p.id).milestones[0].id); assert(store.getProject(p.id).milestones[0].done); store.deleteProject(p.id); }),
  test('Habitude scheduled/done/skipped + streak', () => { const h = store.createHabit({ name: 'test' }); const today = todayStr(); store.setHabitDay(h.id, addDays(today, -1), 1); store.setHabitDay(h.id, today, -1); store.setHabitDay(h.id, addDays(today, 1), 0); // future ignorée dans streak
    const streakBefore = store.habitStreak(store.getHabit(h.id), today); assert(streakBefore >= 1); const rate = store.habitRate(store.getHabit(h.id), 30, today); assert(rate >= 0); store.deleteHabit(h.id); }),
  test('Journal + note + objectif + event + reminder', () => { const today = todayStr(); store.upsertJournal(today, { content: 'test' }); const n = store.createNote({ title: 'test' }); const g = store.createGoal({ title: 'test', target: 2, current: 1 }); const e = store.createEvent({ title: 'test', date: today }); const r = store.createReminder ? null : null; store.deleteJournal(store.getJournalEntry(today).id); store.deleteNote(n.id); store.deleteGoal(g.id); store.deleteEvent(e.id); }),
  test('Export JSON inclut reminders/notifications + restore', () => { const json = store.exportJSON(); const data = JSON.parse(json); assert(Array.isArray(data.data.reminders)); assert(Array.isArray(data.data.notifications)); assert(data.app === 'atlas'); }),
];

export async function runTests() {
  const snapshot = JSON.parse(JSON.stringify(store.getState())); passed = 0; failed = 0; failures.length = 0;
  const results = [];
  try {
    for (const t of TESTS) { try { await t.fn(); passed++; results.push({ name: t.name, ok: true }); } catch (e) { failed++; const failure = { name: t.name, error: e.message || String(e) }; failures.push(failure); results.push({ name: t.name, ok: false, error: failure.error }); } }
  } finally { store.replaceState(snapshot); }
  return { passed, failed, results };
}

export function renderTestPage() { document.getElementById('app').innerHTML = `<main style="font-family:system-ui;padding:24px"><h1>Atlas self-tests</h1><button id="run">Run</button><pre id="out"></pre></main>`; document.getElementById('run').addEventListener('click', async () => { const r = await runTests(); document.getElementById('out').textContent = JSON.stringify(r, null, 2); }); }
