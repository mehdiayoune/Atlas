// drag.js — glisser-déposer réutilisable : souris (HTML5) et doigt (pointer events).
let activeId = null;

export function makeDragSource(el, id, { targetSelector, onDrop, ghostClass = 'drag-ghost' }) {
  el.setAttribute('draggable', 'true');

  el.addEventListener('dragstart', (event) => {
    activeId = id;
    el.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    try { event.dataTransfer.setData('application/x-atlas-id', id); } catch { /* noop */ }
    try { event.dataTransfer.setData('text/plain', ''); } catch { /* noop */ }
  });
  el.addEventListener('dragend', () => {
    el.classList.remove('dragging');
    activeId = null;
    document.querySelectorAll('.drop-target').forEach((node) => node.classList.remove('drop-target'));
  });

  // Tactile : appui long, fantôme, cible surlignée.
  el.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    if (event.target.closest('button, a, input, select, textarea')) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let ghost = null;
    let target = null;
    let active = false;

    const moveGhost = (x, y) => { if (ghost) { ghost.style.left = `${x - 20}px`; ghost.style.top = `${y - 20}px`; } };
    const cleanup = () => {
      clearTimeout(timer);
      ghost?.remove();
      el.classList.remove('dragging');
      target?.classList.remove('drop-target');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
    };
    const onMove = (moveEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return;
      if (!active) { if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 10) cleanup(); return; }
      moveEvent.preventDefault();
      moveGhost(moveEvent.clientX, moveEvent.clientY);
      const found = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest(targetSelector) || null;
      if (found !== target) { target?.classList.remove('drop-target'); target = found; target?.classList.add('drop-target'); }
    };
    const onUp = (upEvent) => {
      if (upEvent.pointerId !== event.pointerId) return;
      if (active && target) onDrop(id, target);
      cleanup();
    };
    const timer = setTimeout(() => {
      active = true;
      el.classList.add('dragging');
      ghost = el.cloneNode(true);
      ghost.classList.add(ghostClass);
      ghost.style.width = `${el.offsetWidth}px`;
      document.body.appendChild(ghost);
      moveGhost(startX, startY);
      if (navigator.userActivation?.isActive) navigator.vibrate?.(15);
    }, 240);

    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  });
}

export function makeDropTarget(el, { onDrop }) {
  el.addEventListener('dragover', (event) => {
    if (!activeId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    el.classList.add('drop-target');
  });
  el.addEventListener('dragleave', () => el.classList.remove('drop-target'));
  el.addEventListener('drop', (event) => {
    event.preventDefault();
    el.classList.remove('drop-target');
    const id = event.dataTransfer.getData('application/x-atlas-id') || activeId;
    if (id) onDrop(id, el);
  });
}
