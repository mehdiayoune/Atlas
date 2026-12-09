// markdown.js — rendu Markdown léger, sûr (échappement HTML systématique), zéro dépendance.
import { escapeHtml, safeUrl } from './core.js';

export function slugifyHeading(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[^\p{Letter}\p{Number}\s-]/gu, '')
    .replace(/\s+/g, '-') || 'section';
}

function renderInline(rawText) {
  let t = escapeHtml(rawText);

  // code inline
  t = t.replace(/`([^`]+)`/g, (_m, c) => `<code>${c}</code>`);

  // images
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_m, alt, url) => {
    const u = safeUrl(url.replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
    if (!u) return alt;
    return `<img src="${escapeHtml(u)}" alt="${alt}" loading="lazy">`;
  });

  // liens
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_m, label, url) => {
    const u = safeUrl(url.replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
    if (!u) return label;
    const external = /^https?:/i.test(u);
    return `<a href="${escapeHtml(u)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>`;
  });

  // liens nus
  t = t.replace(/(^|[\s(])((https?:\/\/)[^\s<)]+)/g, (m, pre, url) => {
    return `${pre}<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${url}</a>`;
  });

  // gras / italique / barré
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  t = t.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
  t = t.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  return t;
}

export function toggleChecklistInSource(src, checkboxIndex) {
  let seen = 0;
  return String(src ?? '').replace(/^(\s*[-*+]\s+\[)( |x|X)(\]\s+)/gm, (m, a, check, c) => { const i = seen++; if (i === checkboxIndex) return a + (check === ' ' ? 'x' : ' ') + c; return m; });
}

function splitTableRow(line) {
  let s = String(line || '').trim(); if (s.startsWith('|')) s = s.slice(1); if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line) {
  const s = String(line || '').trim(); return s.includes('-') && s.replace(/[\s|:-]/g, '') === '';
}

export function renderMarkdown(src) {
  const text = String(src ?? '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  let html = '';
  let paragraph = [];
  let inList = null; // 'ul' | 'ol' | 'task'
  let inBlockquote = false;
  let inCode = false;
  let checklistIndex = 0;
  let codeLang = '';
  let codeBuffer = [];
  let i = 0;
  const usedHeadingIds = new Map();

  function uniqueHeadingId(rawTitle) {
    const base = slugifyHeading(rawTitle);
    const count = usedHeadingIds.get(base) || 0;
    usedHeadingIds.set(base, count + 1);
    return count ? `${base}-${count}` : base;
  }

  function flushParagraph() {
    if (!paragraph.length) return;
    html += `<p>${renderInline(paragraph.join('\n')).replace(/\n/g, '<br>')}</p>`;
    paragraph = [];
  }
  function closeList() {
    if (!inList) return;
    html += inList === 'ol' ? '</ol>' : '</ul>';
    inList = null;
  }
  function startList(type) {
    if (inList === type) return;
    closeList();
    if (type === 'ol') html += '<ol>';
    else if (type === 'task') html += '<ul class="task-list">';
    else html += '<ul>';
    inList = type;
  }
  function closeBlockquote() {
    if (inBlockquote) { flushParagraph(); html += '</blockquote>'; inBlockquote = false; }
  }
  function closeAll() { flushParagraph(); closeList(); closeBlockquote(); }

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // blocs de code
    if (trimmed.startsWith('```')) {
      if (!inCode) {
        closeAll();
        inCode = true;
        codeLang = trimmed.slice(3).trim().replace(/[^a-zA-Z0-9_-]/g, '');
        codeBuffer = [];
      } else {
        html += `<pre><code${codeLang ? ` class="language-${codeLang}"` : ''}>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`;
        inCode = false;
      }
      i++;
      continue;
    }
    if (inCode) { codeBuffer.push(line); i++; continue; }

    // lignes vides
    if (!trimmed) { closeAll(); i++; continue; }

    // séparateur
    if (/^(\*\s*){3,}$/.test(trimmed) || /^(-\s*){3,}$/.test(trimmed) || /^(_\s*){3,}$/.test(trimmed)) {
      closeAll(); html += '<hr>'; i++; continue;
    }

    // titres
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeAll();
      const level = heading[1].length;
      const headingId = uniqueHeadingId(heading[2]);
      html += `<h${level} id="${escapeHtml(headingId)}">${renderInline(heading[2])}</h${level}>`;
      i++; continue;
    }

    // citation
    if (trimmed.startsWith('>')) {
      flushParagraph(); closeList();
      if (!inBlockquote) { html += '<blockquote>'; inBlockquote = true; }
      paragraph.push(trimmed.replace(/^>\s?/, ''));
      i++; continue;
    }
    if (inBlockquote) closeBlockquote();

    // tableaux
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      closeAll();
      const header = splitTableRow(trimmed); i += 2; const rows = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim()) { rows.push(splitTableRow(lines[i])); i++; }
      html += `<table><thead><tr>${header.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${header.map((_h, col) => `<td>${renderInline(row[col] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      continue;
    }

    // liste de tâches
    const task = line.match(/^\s*[-*+]\s+\[( |x|X)\]\s+(.*)$/);
    if (task) {
      flushParagraph();
      startList('task');
      const checked = task[1].toLowerCase() === 'x';
      const checkboxIdx = checklistIndex++;
      html += `<li class="checkbox" data-checked="${checked ? '1' : '0'}" data-checkbox-index="${checkboxIdx}"><span class="checkbox-box" role="checkbox" tabindex="0" aria-checked="${checked}" aria-label="${escapeHtml(task[2])}">${checked ? '☑' : '☐'}</span> ${renderInline(task[2])}</li>`;
      i++; continue;
    }

    // liste à puces
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      startList('ul');
      html += `<li>${renderInline(bullet[1])}</li>`;
      i++; continue;
    }

    // liste numérotée
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (numbered) {
      flushParagraph();
      startList('ol');
      html += `<li>${renderInline(numbered[1])}</li>`;
      i++; continue;
    }

    closeList();
    paragraph.push(trimmed);
    i++;
  }

  if (inCode) html += `<pre><code>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`;
  closeAll();
  return html;
}
