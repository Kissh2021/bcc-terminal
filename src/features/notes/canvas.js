function rectsOverlap(sel, note) {
  return (
    sel.x < note.x + note.w &&
    sel.x + sel.w > note.x &&
    sel.y < note.y + note.h &&
    sel.y + sel.h > note.y
  );
}

export function bindCanvas({ canvas, world, activePage, applyPan, persist, selection, signal,
  clearSelection, deselectConnection, closeContextMenu, updateSelectionVisuals, renderConnections }) {
  // ── Right-click canvas panning ─────────────────────────────────────────────────
  // Uses Pointer Events + setPointerCapture so the browser (Vivaldi, Opera…)
  // cannot intercept the drag for its own gesture/rocker navigation.

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 1 && e.button !== 2) return;
    e.preventDefault(); // blocks middle-click auto-scroll and right-click browser gestures
    canvas.setPointerCapture(e.pointerId); // claim the pointer before browser gestures fire

    const startButton = e.button; // remember which button started the pan
    const page   = activePage();
    const startX = e.clientX - page.panX;
    const startY = e.clientY - page.panY;
    canvas.classList.add('panning');

    function onMove(e) {
      page.panX = e.clientX - startX;
      page.panY = e.clientY - startY;
      applyPan();
    }
    function onUp(e) {
      if (e.button !== startButton) return; // only stop on the button that started the pan
      canvas.classList.remove('panning');
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      persist();
    }
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
  });

  // ── Deselect on click on canvas background ────────────────────────────────────

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && e.target === canvas) { clearSelection(); deselectConnection(); closeContextMenu(); }
  });

  // ── Rubber-band selection (left click on canvas background) ────────────────────

  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target !== canvas) return;
    e.preventDefault();

    const page       = activePage();
    const canvasRect = canvas.getBoundingClientRect();
    // Convert viewport coords to world coords (subtract pan)
    const startX = e.clientX - canvasRect.left - page.panX;
    const startY = e.clientY - canvasRect.top  - page.panY;
    let hasMoved = false;

    const selEl = document.createElement('div');
    selEl.className = 'selection-rect';
    world.appendChild(selEl);

    function onMove(ev) {
      hasMoved = true;
      const curX = ev.clientX - canvasRect.left - page.panX;
      const curY = ev.clientY - canvasRect.top  - page.panY;

      const x = Math.min(startX, curX);
      const y = Math.min(startY, curY);
      const w = Math.abs(curX - startX);
      const h = Math.abs(curY - startY);

      selEl.style.left   = x + 'px';
      selEl.style.top    = y + 'px';
      selEl.style.width  = w + 'px';
      selEl.style.height = h + 'px';

      selection.selectedIds = new Set();
      page.notes.forEach(note => {
        if (rectsOverlap({ x, y, w, h }, note)) selection.selectedIds.add(note.id);
      });
      // Select waypoints inside rubber-band
      selection.selectedWaypoints = [];
      page.connections.forEach(conn => {
        conn.waypoints.forEach((wp, wpIdx) => {
          if (wp.x >= x && wp.x <= x + w && wp.y >= y && wp.y <= y + h) {
            selection.selectedWaypoints.push({ connId: conn.id, wpIdx });
          }
        });
      });
      updateSelectionVisuals();
      renderConnections();
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      selEl.remove();
      if (!hasMoved) clearSelection();
    }
    document.addEventListener('mousemove', onMove, { signal });
    document.addEventListener('mouseup', onUp, { signal });
  });
}
