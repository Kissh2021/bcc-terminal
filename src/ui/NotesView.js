import { focusManager } from '../core/focusManager.js';
import { router } from '../core/router.js';
import { soundManager } from '../core/soundManager.js';
import { makePage, makeNote } from '../features/notes/model.js';
import { loadBook, createWriter, hasUnsavedNotes } from '../features/notes/repository.js';
import { exportNotes, importNotes } from '../features/notes/files.js';
import { createNoteEl, bringToFront } from '../features/notes/Note.js';
import { createConnections } from '../features/notes/connections.js';
import { bindCanvas } from '../features/notes/canvas.js';

function showFeedback(container, message) {
  container.querySelector('.notes-feedback')?.remove();
  const el = document.createElement('div');
  el.className   = 'notes-feedback';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

// ── Main mount ─────────────────────────────────────────────────────────────────

export function mountNotesView(container, { signal = new AbortController().signal } = {}) {
  const data = loadBook();
  const selection = { selectedIds: new Set(), selectedWaypoints: [], selectedConnId: null };

  // ── DOM ────────────────────────────────────────────────────────────────────────

  const view = document.createElement('div');
  view.id = 'notes-view';
  view.innerHTML = `
    <div class="notes-toolbar">
      <div class="notes-pages-bar" id="notes-pages-bar"></div>
      <div class="notes-toolbar-sep"></div>
      <span class="notes-toolbar-label">NOTES</span>
      <button class="notes-btn primary" id="notes-new">+ NOUVELLE</button>
      <button class="notes-btn" id="notes-reset-view" title="Réinitialiser la position de la vue">⌖ VUE</button>
      <button class="notes-btn" id="notes-export">SAUVEGARDER TOUT</button>
      <button class="notes-btn" id="notes-import">IMPORTER</button>
      <button class="notes-btn" id="notes-help-btn">? AIDE</button>
      <span class="notes-sel-bar" id="notes-sel-bar">
        <span class="notes-sel-info" id="notes-sel-info"></span>
        <button class="notes-btn danger" id="notes-sel-delete">SUPPRIMER</button>
        <button class="notes-btn" id="notes-sel-export">EXPORTER</button>
        <button class="notes-btn dim" id="notes-sel-clear">✕ DÉSÉLECTIONNER</button>
      </span>
      <span class="notes-count" id="notes-count"></span>
    </div>
    <div class="notes-canvas" id="notes-canvas">
      <div class="canvas-world" id="canvas-world"></div>
    </div>
  `;
  container.appendChild(view);

  const canvas   = view.querySelector('#notes-canvas');
  const world    = view.querySelector('#canvas-world');
  const countEl  = view.querySelector('#notes-count');
  const selBar   = view.querySelector('#notes-sel-bar');
  const selInfo  = view.querySelector('#notes-sel-info');
  const pagesBar = view.querySelector('#notes-pages-bar');

  // ── Page helpers ───────────────────────────────────────────────────────────────

  function activePage() {
    return data.pages.find(p => p.id === data.activePageId) ?? data.pages[0];
  }

  // ── Pan ────────────────────────────────────────────────────────────────────────

  function applyPan() {
    const { panX, panY } = activePage();
    world.style.transform = `translate(${panX}px, ${panY}px)`;
    // Scroll the grid background in sync with the world pan
    canvas.style.backgroundPosition = `${panX}px ${panY}px`;
  }

  // ── Selection ──────────────────────────────────────────────────────────────────

  function updateSelectionVisuals() {
    world.querySelectorAll('.note').forEach(el => {
      el.classList.toggle('selected', selection.selectedIds.has(el.dataset.id));
    });
    const count = selection.selectedIds.size;
    if (count > 0) {
      selInfo.textContent = `${count} SÉLECTIONNÉE${count > 1 ? 'S' : ''}`;
      selBar.classList.add('active');
    } else {
      selBar.classList.remove('active');
    }
  }

  function clearSelection() {
    selection.selectedIds = new Set();
    selection.selectedWaypoints = [];
    updateSelectionVisuals();
    renderConnections();
  }

  // ── Persistence ────────────────────────────────────────────────────────────────

  function updateCount() {
    const n = activePage().notes.length;
    countEl.textContent = n + ' NOTE' + (n !== 1 ? 'S' : '');
  }


  const warning = document.createElement('button');
  warning.className = 'notes-warning notes-btn danger';
  warning.textContent = 'NON ENREGISTRÉ — Réessayer ou exporter avant fermeture';
  warning.hidden = !hasUnsavedNotes();
  view.appendChild(warning);
  const writer = createWriter(data, ok => { warning.hidden = ok; });
  warning.onclick = writer.flush;
  window.addEventListener('pagehide', writer.finish, { signal });
  window.addEventListener('beforeunload', event => {
    writer.finish();
    if (hasUnsavedNotes()) event.preventDefault();
  }, { signal });
  signal.addEventListener('abort', writer.finish, { once: true });

  function persist() {
    if (signal.aborted) return false;
    updateCount();
    return writer.flush();
  }

  // ── Canvas rendering ───────────────────────────────────────────────────────────

  // Returns all notes that should move together when dragging noteId.
  // If noteId is in the current selection → return all selected notes.
  // Otherwise → return just the one note (single drag).
  function getSelection(noteId) {
    const page = activePage();
    const ids  = selection.selectedIds.has(noteId) ? [...selection.selectedIds] : [noteId];
    return ids.map(id => ({
      noteData: page.notes.find(n => n.id === id),
      noteEl:   world.querySelector(`[data-id="${id}"]`),
    })).filter(({ noteData, noteEl }) => noteData && noteEl);
  }

  // ── Connection state ────────────────────────────────────────────────────────

  let connectMode = false;
  let clipboard = null;              // {notes, connections} for Ctrl+C/V

  const { createSvgLayer, renderConnections, updateConnectionPaths,
    startConnectionDraw, closeContextMenu, deselectConnection } =
    createConnections({ canvas, activePage, persist, selection, signal });
  function updateConnectModeIndicator() {
    const existing = view.querySelector('.connect-mode-indicator');
    if (connectMode && !existing) {
      const ind = document.createElement('span');
      ind.className = 'connect-mode-indicator';
      ind.textContent = '⚡ CONNEXION';
      view.querySelector('.notes-toolbar').appendChild(ind);
    } else if (!connectMode && existing) {
      existing.remove();
    }
  }

  // ── Drag opts for notes ───────────────────────────────────────────────────

  const connStart = (noteId, e) => startConnectionDraw(noteId, e);
  connStart.shouldConnect = (e) => e.shiftKey || connectMode;

  const dragOpts = {
    signal, debouncedSave: writer.schedule,
    onDragMove: () => updateConnectionPaths(),
    onConnStart: connStart,
  };

  function addNote(noteData) {
    const page = activePage();
    const el = createNoteEl(
      noteData,
      persist,
      (id) => {
        page.notes = page.notes.filter(n => n.id !== id);
        page.connections = page.connections.filter(c => c.fromId !== id && c.toId !== id);
        selection.selectedIds.delete(id);
        updateSelectionVisuals();
        persist();
        renderConnections();
      },
      getSelection,
      dragOpts
    );
    world.appendChild(el);
    bringToFront(el);
  }

  function renderPage() {
    world.innerHTML = '';
    selection.selectedIds     = new Set();
    selection.selectedConnId  = null;
    selection.selectedWaypoints = [];
    updateSelectionVisuals();
    // First time this page is displayed: centre the origin in the viewport.
    const page = activePage();
    if (page.panX === null || page.panY === null) {
      page.panX = canvas.offsetWidth  / 2;
      page.panY = canvas.offsetHeight / 2;
    }
    applyPan();
    // Origin marker at world (0,0) — moves with the canvas when panning
    const originMarker = document.createElement('div');
    originMarker.className = 'canvas-center-marker';
    world.appendChild(originMarker);
    // SVG layer for connections (behind notes)
    world.appendChild(createSvgLayer());
    activePage().notes.forEach(addNote);
    renderConnections();
    updateCount();
    renderPageTabs();
  }

  // ── Page tabs ──────────────────────────────────────────────────────────────────

  function renderPageTabs() {
    pagesBar.innerHTML = '';

    data.pages.forEach((page) => {
      const isActive = page.id === data.activePageId;
      const tab = document.createElement('button');
      tab.className   = 'notes-page-tab' + (isActive ? ' active' : '');
      tab.dataset.id  = page.id;

      const label = document.createElement('span');
      label.textContent = page.name;
      tab.appendChild(label);

      // Delete button (hidden when only one page)
      if (data.pages.length > 1) {
        const del = document.createElement('span');
        del.className   = 'notes-page-del';
        del.textContent = '✕';
        del.title       = 'Supprimer cette page';
        del.addEventListener('click', (e) => { e.stopPropagation(); deletePage(page.id); });
        tab.appendChild(del);
      }

      tab.addEventListener('click', () => {
        if (page.id !== data.activePageId) switchPage(page.id);
      });
      pagesBar.appendChild(tab);
    });

    const addBtn = document.createElement('button');
    addBtn.className   = 'notes-page-add';
    addBtn.textContent = '+';
    addBtn.title       = 'Nouvelle page';
    addBtn.addEventListener('click', addPage);
    pagesBar.appendChild(addBtn);
  }

  // ── Page management ────────────────────────────────────────────────────────────

  function switchPage(pageId) {
    soundManager.playNavigate();
    data.activePageId = pageId;
    renderPage();
    persist();
  }

  function addPage() {
    soundManager.playNavigate();
    const page = makePage(`PAGE ${data.pages.length + 1}`);
    data.pages.push(page);
    data.activePageId = page.id;
    renderPage();
    persist();
  }

  function deletePage(pageId) {
    if (data.pages.length <= 1) return;
    soundManager.playBack();
    const idx = data.pages.findIndex(p => p.id === pageId);
    data.pages.splice(idx, 1);
    if (data.activePageId === pageId) {
      data.activePageId = data.pages[Math.max(0, idx - 1)].id;
    }
    renderPage();
    persist();
  }


  bindCanvas({ canvas, world, activePage, applyPan, persist, selection, signal,
    clearSelection, deselectConnection, closeContextMenu, updateSelectionVisuals, renderConnections });

  // ── Toolbar: note actions ──────────────────────────────────────────────────────

  view.querySelector('#notes-new').addEventListener('click', () => {
    soundManager.playNavigate();
    clearSelection();
    const page = activePage();
    // Place the note in the top-left of the visible viewport regardless of pan.
    // Visible top-left in world coords = (-panX, -panY).
    // Add a small random offset so stacked notes don't perfectly overlap.
    const note = makeNote({
      x: -page.panX + 20 + Math.random() * 40,
      y: -page.panY + 60 + Math.random() * 30, // 60px: clears the 40px toolbar
    });
    page.notes.push(note);
    persist();
    addNote(note);
    setTimeout(() => {
      world.querySelector(`[data-id="${note.id}"] .note-textarea`)?.focus();
    }, 50);
  });

  view.querySelector('#notes-reset-view').addEventListener('click', () => {
    soundManager.playBack();
    const page = activePage();
    // Center the view on world origin (0,0): pan = half canvas dimensions
    page.panX = canvas.offsetWidth  / 2;
    page.panY = canvas.offsetHeight / 2;
    applyPan();
    persist();
  });

  view.querySelector('#notes-export').addEventListener('click', async () => {

    if (await exportNotes(data)) showFeedback(view, 'Sauvegarde complète exportée');
  });

  view.querySelector('#notes-import').addEventListener('click', () => {
    importNotes(({ book, notes }) => {
      if (signal.aborted) return;
      if (book) {
        // Keep existing work. Remap page IDs so the same backup can be imported twice.
        const empty = data.pages.length === 1 && !activePage().notes.length;
        if (empty) data.pages = [];
        for (const page of book.pages) {
          const id = crypto.randomUUID();
          if (page.id === book.activePageId) data.activePageId = id;
          data.pages.push({ ...page, id });
        }
      } else {
        const page = activePage();
        const ids = new Set(page.notes.map(n => n.id));
        const additions = notes.filter(n => !ids.has(n.id));
        if (!additions.length) return showFeedback(view, 'Aucune nouvelle note');
        page.notes = page.notes.concat(additions);
      }
      renderPage();
      if (persist()) showFeedback(view, 'Import enregistré');
    }, message => showFeedback(view, 'ERREUR — ' + message));
  });

  // ── Toolbar: selection actions ─────────────────────────────────────────────────

  function deleteSelected() {
    const count = selection.selectedIds.size;
    if (count === 0) return;
    soundManager.playBack();
    selection.selectedIds.forEach(id => {
      const el = world.querySelector(`[data-id="${id}"]`);
      if (el) {
        el.style.transition = 'opacity 0.15s ease';
        el.style.opacity    = '0';
        setTimeout(() => el.remove(), 150);
      }
    });
    const page = activePage();
    page.notes = page.notes.filter(n => !selection.selectedIds.has(n.id));
    page.connections = page.connections.filter(c => !selection.selectedIds.has(c.fromId) && !selection.selectedIds.has(c.toId));
    selection.selectedIds = new Set();
    persist();
    updateSelectionVisuals();
    renderConnections();
    showFeedback(view, `${count} note(s) supprimée(s)`);
  }

  view.querySelector('#notes-sel-delete').addEventListener('click', deleteSelected);

  view.querySelector('#notes-sel-export').addEventListener('click', async () => {
    const selected = activePage().notes.filter(n => selection.selectedIds.has(n.id));
    const result = await exportNotes(selected);
    if (result) showFeedback(view, `${selected.length} note(s) exportée(s)`);
  });

  view.querySelector('#notes-sel-clear').addEventListener('click', clearSelection);
  view.querySelector('#notes-help-btn').addEventListener('click', toggleHelp);

  // ── Focus manager ──────────────────────────────────────────────────────────────

  // ── Help panel ───────────────────────────────────────────────────────────

  let helpVisible = false;

  function toggleHelp() {
    helpVisible = !helpVisible;
    const existing = view.querySelector('.notes-help-panel');
    if (existing) { existing.remove(); helpVisible = false; return; }
    const panel = document.createElement('div');
    panel.className = 'notes-help-panel';
    panel.innerHTML = `
      <div class="notes-help-title">RACCOURCIS</div>
      <div class="notes-help-row"><kbd>Shift + Drag</kbd> Connecter deux notes</div>
      <div class="notes-help-row"><kbd>C</kbd> Mode connexion (toggle)</div>
      <div class="notes-help-row"><kbd>Dbl-clic ligne</kbd> Ajouter un point</div>
      <div class="notes-help-row"><kbd>Clic droit ligne</kbd> Supprimer / Couleur</div>
      <div class="notes-help-row"><kbd>Sélection rect.</kbd> Sélectionne notes + points</div>
      <div class="notes-help-row"><kbd>Ctrl + C</kbd> Copier la sélection</div>
      <div class="notes-help-row"><kbd>Ctrl + V</kbd> Coller</div>
      <div class="notes-help-row"><kbd>Suppr</kbd> Supprimer sélection</div>
      <div class="notes-help-row"><kbd>Esc</kbd> Désélectionner / Quitter</div>
      <div class="notes-help-row"><kbd>Clic droit canvas</kbd> Déplacer la vue</div>
      <div class="notes-help-row"><kbd>?</kbd> Afficher / masquer l'aide</div>
    `;
    view.querySelector('.notes-canvas').appendChild(panel);
    helpVisible = true;
  }

  const component = {
    id: 'notes',
    handleKeydown(e) {
      const inTextarea = document.activeElement?.tagName === 'TEXTAREA';

      if (e.key === 'Escape') {
        closeContextMenu();
        if (connectMode) { connectMode = false; updateConnectModeIndicator(); return true; }
        if (selection.selectedConnId) { e.preventDefault(); deselectConnection(); return true; }
        if (selection.selectedIds.size > 0) { e.preventDefault(); clearSelection(); return true; }
        if (helpVisible) { toggleHelp(); return true; }
        if (inTextarea) { e.preventDefault(); document.activeElement.blur(); return true; }
        e.preventDefault();
        soundManager.playBack();
        router.pop();
        return true;
      }

      if (!inTextarea) {
        if (e.key === '?' || e.key === 'F1') {
          e.preventDefault();
          toggleHelp();
          return true;
        }
        if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'c') {
          e.preventDefault();
          connectMode = !connectMode;
          soundManager.playToggle(connectMode);
          updateConnectModeIndicator();
          return true;
        }
        // Ctrl+C — copy selected notes (+ internal connections)
        if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
          if (selection.selectedIds.size > 0) {
            e.preventDefault();
            const page = activePage();
            const copiedNotes = page.notes.filter(n => selection.selectedIds.has(n.id)).map(n => ({ ...n, blocks: n.blocks.map(b => ({ ...b })) }));
            const copiedConns = page.connections
              .filter(c => selection.selectedIds.has(c.fromId) && selection.selectedIds.has(c.toId))
              .map(c => ({ ...c, waypoints: c.waypoints.map(wp => ({ ...wp })) }));
            clipboard = { notes: copiedNotes, connections: copiedConns };
            soundManager.playConfirm();
            showFeedback(view, `${copiedNotes.length} note(s) copiée(s)`);
            return true;
          }
        }
        // Ctrl+V — paste
        if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
          if (clipboard && clipboard.notes.length > 0) {
            e.preventDefault();
            const page = activePage();
            const idMap = new Map(); // old id → new id
            const offset = 30;
            const newNotes = clipboard.notes.map(n => {
              const newId = crypto.randomUUID();
              idMap.set(n.id, newId);
              return { ...structuredClone(n), id: newId, x: n.x + offset, y: n.y + offset };
            });
            const newConns = clipboard.connections.map(c => ({
              ...c,
              id: crypto.randomUUID(),
              fromId: idMap.get(c.fromId),
              toId: idMap.get(c.toId),
              waypoints: c.waypoints.map(wp => ({ x: wp.x + offset, y: wp.y + offset })),
            })).filter(c => c.fromId && c.toId);
            page.notes.push(...newNotes);
            page.connections.push(...newConns);
            // Select pasted notes
            selection.selectedIds = new Set(newNotes.map(n => n.id));
            persist();
            newNotes.forEach(addNote);
            renderConnections();
            updateSelectionVisuals();
            soundManager.playConfirm();
            showFeedback(view, `${newNotes.length} note(s) collée(s)`);
            return true;
          }
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (selection.selectedWaypoints.length > 0) {
            e.preventDefault();
            const page = activePage();
            // Remove waypoints in reverse index order to keep indices valid
            const byConn = new Map();
            selection.selectedWaypoints.forEach(({ connId, wpIdx }) => {
              if (!byConn.has(connId)) byConn.set(connId, []);
              byConn.get(connId).push(wpIdx);
            });
            byConn.forEach((indices, connId) => {
              const conn = page.connections.find(c => c.id === connId);
              if (!conn) return;
              indices.sort((a, b) => b - a).forEach(i => conn.waypoints.splice(i, 1));
            });
            selection.selectedWaypoints = [];
            soundManager.playBack();
            persist();
            renderConnections();
            return true;
          }
          if (selection.selectedConnId) {
            e.preventDefault();
            const page = activePage();
            page.connections = page.connections.filter(c => c.id !== selection.selectedConnId);
            selection.selectedConnId = null;
            soundManager.playBack();
            persist();
            renderConnections();
            return true;
          }
          if (selection.selectedIds.size > 0) {
            e.preventDefault();
            deleteSelected();
            return true;
          }
        }
      }
      return false;
    },
    focus() {},
  };

  focusManager.claim(component);

  // ── Initial render ─────────────────────────────────────────────────────────────

  renderPage();
}
