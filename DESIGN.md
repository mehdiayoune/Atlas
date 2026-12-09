# Atlas System — DA + UX

## Source + intent

**Mode :** `inspired-by`, scope `full`. Source references are used for **general design principles**, not copied proprietary brand identity, logos, assets, code, screenshots, or protected copy. No external packages/fonts/assets are added. Publicly accessible source pages were consulted where accessible; screenshots/images were not read; original computed-DOM + code checks + tests are used in verification. Licensing/permission for exact reproduction is not assumed. Reference check date: current session.

Atlas keeps its original local-first French identity, `atlas-os-v1`, no backend, Mode simple + Mode avancé, all pages + data. Visual direction is **Atlas System**, an original interface inspired by the *principles* of Apple’s Human Interface Guidelines: clarity, content first, restrained depth, generous spacing, a system-sans type hierarchy, pill controls, grouped lists, soft radii, and short spring-like motion. A final **spatial-glass layer** adds layered translucency, specular highlights, floating navigation panels, and soft ambient light, in the spirit of visionOS / Liquid Glass. It is not a copy of Apple’s assets, logos, fonts, screenshots, copy, or brand identity, and Atlas does not present itself as an Apple product.

Separate `app/css/atlas-unique.css`, loaded after `app/css/styles.css`. No copied assets, logos, code, screenshots, fonts, or protected copy.

## Requested inspirations → implemented patterns

### Things 3 — simplicity + progressive disclosure + prochaine action

- `renderSimpleDashboard`: one clear question, short instruction, one primary capture, quick-add preview, **max 3 priorités**, concrete `renderSimpleNextStep`.
- `renderCapturePreview`: explains what was recognized before user commits.
- `renderDailyRitualCard`, `openDailyRitual`, `renderSimpleDashboard`, `renderCurrent`.
- `renderSimpleTasks`, `renderSimpleProjects`, `renderProject`, `renderNote`, `renderSimpleDashboard`.
- Secondary project/reminder/journal entry in `simple-more-options`; `note-metadata`, `note-knowledge`, `note-outline`, quick-add details, page-intro secondary detail; `simple-orientation`.
- `renderSimpleNextStep`, `renderDailyRitualCard`, `renderProject` project next action, Focus intention + outcome, `openGuidedStart`.
- Keep required vs optional explicit; nothing forces full task fields.

### Linear — précision + motion + keyboard + component polish

- Consistent `.card`, `.btn`, `.input`, `.chip`, `.modal`, `.toast`, `.nav-item`, `.task-card`, `.kanban-card`, `.page-intro`, empty states.
- `.btn`, `.icon-btn`, `.card`, `.input`, `.modal`, `.kanban-card`, `.task-check`, `.page-intro`, `.renderSimple...`.
- `.content-enter`, `.content-update`, `.page`, `.atlas-press`, `.click-ripple`, `.simple-next-step`, `.guided-step`, `.daily-ritual`, `.note-*`; short restrained transitions; no gratuitous noise.
- `renderCurrent` preserves scroll + focus + selection + field value for in-place renders; route change resets + animates; no render replacement losing state.
- Keyboard: `Ctrl+K`, `N`, `P`, `J`, `G` navigation, task Kanban `M`, `Enter`, checklist `Enter` + `Space`, calendar keyboard, modal `Esc`, focus trap + restore, `renderSimple...`; shortcuts discoverable in `renderHelp`, `renderShell`, `renderCurrent`.
- Status/priority + success/warning/danger; contrast checked; accent contrast calculated; output remains stable in light + dark + custom accent.
- Feedback: `toast`, `toastUndo`, `renderSaveStatus`, `renderCurrent`, `renderCapturePreview`, `renderSimpleNextStep`, rendered `aria-live`, Kanban announcements, Focus + reminder feedback.

### Superhuman — commands + onboarding + feedback

- `openPalette`, `registerAtlasCommands`, `openQuickAdd`, `renderShell` `Ctrl+K`, `renderSimpleDashboard`.
- `registerAtlasCommands`: `guided-start`, `daily-ritual`, `add-task`, `add-project`, `add-note`, `add-reminder`, `renderReview`, `renderHelp`, etc.
- `openGuidedStart`: 4-step **Capture → Clarifier → Choisir → Vérifier** first action + result + when/duration + next; `renderOnboarding`, `renderSimpleOrientation`, `renderSimpleDashboard`, `renderHelp`.
- `openDailyRitual`: 3-step daily planning + review + shutdown + next.
- `renderCapturePreview`, `renderSimpleNextStep`, `renderFocus` intention + outcome + interruptions + abandoned/completed + feedback.
- Success + error + warning + `undoLast`, `toastUndo`, empty state recovery, saved status, no false “done”.

### Apple HIG — clarity + accessibility + contrast + reduce-motion

- Plain French labels + helper + examples + honest empty states + clear required/facultative.
- Semantic buttons/links/inputs, `<label>`, `field-label`, `aria-label`, `aria-live`, `role`, `focus-visible`, skip link, keyboard, screen-reader structure, contrast WCAG AA checked light + dark + custom accent.
- `applyTheme` accent contrast + light/dark, `renderCurrent`, `renderShell`, `renderModal`, `renderToast`.
- `.reduce-motion`, `prefers-reduced-motion`, app `reduce-motion`, `renderSettings` **Réduire les animations**; no animation hides required content; disabled/focus states; responsive + touch targets + mobile + safe print; `renderCurrent` restoration.
- No forced cloud + no false promises + local data; no affiliation or copied identity.

### Bear — calm + typography + Notes

- `renderNote`, `renderNotes`, `renderMarkdown`, `renderNoteMarkdown`, `renderNotePreview`, `renderNoteMarkdown` `[[Note]]`, `[[Note|label]]`, `[[Note#Section]]`, checklists, tables, code, quotes, images, `renderNoteOutline`.
- `note-title-input`, `note-content`, `note-preview`, `.markdown-body`, `--font-serif`, `--font`, `--mono`, readable measure + line height, `max-width`, French accents, calm panels.
- `renderNote` metadata + backlinks progressive disclosure; tags + folders; `noteBacklinks`, `noteLinkTargets`, `noteOutline`, `NOTE_TEMPLATES`, checklist toggle + rename propagation.
- No encryption/cloud promise; data remains `localStorage`, export/import.

### Sunsama — guided day + ritual + review + realistic workload

- `renderDailyRitualCard`, `openDailyRitual`; intention + one action + outcome + next + shutdown; create `oneThing` scheduled today + `next` scheduled tomorrow without duplicate + preserve existing journal + preserve `[[...]]`? `renderMarkdown`.
- `renderSimpleDashboard` max 3 + overdue handling + what can wait; `renderCalendar` + `renderDayPanel`, schedule + `renderCalendar`, event + reminder.
- `renderReview`, `renderWeeklyReview`, `renderStats`, `renderChronicle`, `renderJournal`, `renderFocus` `sessionStats`, `renderSimpleDashboard`.
- `renderSimpleNextStep`, `renderProjectHealth`, `renderProject`, `renderTaskCard`, `scheduleTaskQuick`, `renderSmartViews`, `renderCalendar`.
- Don’t take on everything; no punishment for missed tasks; `renderDailyRitual`, `renderReview`, `renderFocus`, `renderHabit` skipped/rest + honest incomplete; `renderProjectHealth` blockers + next action.

## Design tokens + components

CSS variables in `app/css/styles.css`: `--bg`, `--bg-2`, `--panel`, `--panel-2`, `--panel-3`, `--border`, `--border-strong`, `--text`, `--muted`, `--faint`, `--accent`, `--accent-2`, `--accent-soft`, `--accent-contrast`, `--success`, `--warning`, `--danger`, `--info`, `--radius`, `--radius-sm`, `--radius-lg`, `--shadow`, `--shadow-sm`, `--font`, `--font-serif`, `--mono`, `--ease`, `--ease-spring`, `--sidebar-w`, `--topbar-h`. `applyTheme` sets `--accent` + `--accent-contrast`.

Components: shell `renderShell`, `renderCurrent`, `renderPageIntro`, `renderSimpleDashboard`, `renderSimpleTasks`, `renderSimpleProjects`, `renderProjectCard`, `renderProjectCardMini`, `renderTaskCard`, `renderTaskLine`, `renderKanbanCard`, `renderKanban`, `renderNote`, `renderNotes`, `renderMarkdown`, `renderCalendar`, `renderReminder`, `renderReminders`, `renderFocus`, `renderHabit`, `renderGoal`, `renderJournal`, `renderChronicle`, `renderReview`, `renderStats`, `renderSearch`, `renderSettings`, `renderHelp`, `openModal`, `confirmDialog`, `toast`, `toastUndo`, `emptyState`, `renderCapturePreview`, `renderSimpleNextStep`, `openGuidedStart`, `openDailyRitual`, `renderDailyRitualCard`.

## Anti-generic / anti-AI checklist

Apply these checks in addition to accessibility. Research sources inspected include SiteInspire, Minimal Gallery, Httpster, Awwwards, Recent, Mobbin, Refero, Component Gallery, Fonts In Use, Typewolf, Anti Web Slop, Codex Design, Sitepeel, InterfaceKit, Maxiality, Superhero Design, Studio Maydit. Reimplement principles only; no copied sections, assets, code, words, identity, or templates.

- **Identity:** cover logo test + five-reference test + `Could this serve any company?` test + `What only Atlas can say?`. Specific French local-first product truth; no `Unlock`, `Elevate`, `Seamless`, `Powerful`, `Revolutionary`, `All-in-one`, `Modern`, `Fast. Secure. Simple`, `Not this. That`, `Supercharge`, `Streamline`, invented testimonials, fake numbers, fake screenshots, placeholder names.
- **Content:** title + body + action tell real state + result + next step; no filler, repeated claims, `New`, `Sparkle`, invented proof, invented metrics, fake social proof, `AI`, `AI generated`, `Built by AI`, robot/sparkle/rocket icons as decoration. Real data + empty states + errors + loading + disabled + success + blocked + recurring + long content.
- **Typography:** real type hierarchy + scale + measure + `Fonts In Use`, `Typewolf`; not one size/font everywhere, not accent word on every heading, not uppercase kicker on every section, not Playfair/Inter/system-only by default, not one word in italic/color; French accents + keyboard + long titles. No external fonts without license.
- **Color:** named tokens + roles + contrast + `renderSimpleDashboard`; no unchosen purple/indigo + blue gradient, gradient text, gradient buttons, glows, blurred blobs, colored stripe on every card, template dark mode, washed gray; accent + semantic separate + light/dark + custom accent.
- **Surface:** no `rounded + shadow + border` applied identically everywhere, no nested cards, no card kit, no icon tile + two-word title + vague sentence repeated in perfect grid, no `same large radius`, no `same fade-up`, no hover on every card, no unnecessary motion; hierarchy + spacing + rows/tables + real product content + reduced-motion.
- **Layout:** first screen has most characteristic actual content + clear primary next action; no stock hero (`pill + headline + subheading + two buttons`), no centered everything, no three identical features, no uniform rhythm, no text-only stack, no `features + benefits + why choose + pricing + CTA` template order; deliberately vary spacing + asymmetry + measure + density + order + responsive, not merely stack desktop; app `renderSimpleDashboard`, `renderSimpleProjects`, `renderSimpleTasks`, `renderKanban`, `renderNote`, `renderCalendar`, `renderProject`, `renderReview`.
- **Interaction:** no numbered `1 2 3` unless actual sequence, no arrow on every link, no status dot pulsing without meaning, no logo strip scroll, no `fade-up on scroll`, no `hover` decoration, no generic Lucide icons; `renderCurrent`, `renderShell`, `mount*`, `data-action`, `renderKanban`, keyboard + focus + screen reader + announce + mobile + reduce-motion + field + scroll + rendered.
- **Decoration-off test:** remove gradients/glows/shadows/icons/illustrations/cards; hierarchy + content + layout still communicate. No generated shapes replacing product screenshots; Atlas local data + actual UI + no cloud + no fake cloud sync.
- **Review:** human review + contrast + responsive + real content + claims check + test states + no artifacts; no copying + no `render` accidental leftovers; no false test/render/Lighthouse claims.

## Verification

Run `app/js/tests.js`, render every route simple + advanced, console `level="error"`, targeted `openGuidedStart`, `openDailyRitual`, `renderCurrent`, `renderNote`, `renderKanban`, `renderReview`, keyboard + mouse + checklist + modal + undo + field + scroll + focus + rendered + aria + responsive + reduced-motion + light/dark + contrast, Lighthouse, PWA `CACHE`, export/import + raw `localStorage` restoration + test artifact cleanup. Cache is bumped after CSS/JS changes.
