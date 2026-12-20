import { mountNotesView } from './NotesView.js';
import { storage } from '../utils/storage.js';
import { reportError } from '../services/errors.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function mountNotesWindow(app, bar) {
  const dock = document.createElement('button');
  dock.id = 'notes-toggle';
  dock.title = 'Afficher ou réduire les notes (F2)';
  dock.setAttribute('aria-controls', 'notes-window');
  dock.setAttribute('aria-keyshortcuts', 'F2');
  dock.setAttribute('aria-expanded', 'false');
  dock.innerHTML = '<span class="notes-status"></span> NOTES <kbd>F2</kbd>';
  bar.appendChild(dock);

  const frame = document.createElement('section');
  frame.id = 'notes-window';
  frame.tabIndex = -1;
  frame.hidden = true;
  frame.setAttribute('aria-label', 'Notes');
  frame.innerHTML = `
    <div class="notes-titlebar">
      <div class="notes-caption">▤ &nbsp; NOTES <span></span></div>
      <button id="notes-minimize" aria-label="Réduire" title="Réduire (F2)">─</button>
      <button id="notes-maximize" aria-label="Agrandir" title="Agrandir">□</button>
      <button id="notes-close" aria-label="Fermer" title="Fermer">×</button>
    </div>
    <div class="notes-body"></div>
    <div class="notes-grip" title="Redimensionner"></div>`;
  app.appendChild(frame);
  const body = frame.querySelector('.notes-body');
  const caption = frame.querySelector('.notes-caption');
  const maximize = frame.querySelector('#notes-maximize');
  const grip = frame.querySelector('.notes-grip');
  let session;
  let previousFocus;
  let editor;
  let full = false;
  let bounds = storage.get('notes-window');
  if (!['x','y','w','h'].every(key => Number.isFinite(bounds?.[key]))) bounds = null;

  function layout() {
    const width = app.clientWidth;
    const height = app.clientHeight - bar.offsetHeight;
    if (!bounds) {
      const w = clamp(Math.round(width * 0.53), 480, 676);
      bounds = { x: width - w - 16, y: 58, w, h: Math.min(540, height - 76) };
    }
    const w = clamp(bounds.w, 420, width);
    const h = clamp(bounds.h, 330, height);
    const x = clamp(bounds.x, 0, width - w);
    const y = clamp(bounds.y, 0, height - h);
    Object.assign(frame.style, {
      left: (full ? 0 : x) + 'px', top: (full ? 0 : y) + 'px',
      width: (full ? width : w) + 'px', height: (full ? height : h) + 'px',
    });
  }

  function focusNotes() {
    const resume = editor?.isConnected && !frame.querySelector('.note.selected');
    (resume ? editor : frame).focus({ preventScroll: true });
  }

  function show() {
    if (!frame.hidden) {
      frame.focus();
      return;
    }
    previousFocus = document.activeElement;
    frame.hidden = false;
    layout();
    if (!session) {
      const controller = new AbortController();
      try {
        const suspend = mountNotesView(body, { signal: controller.signal, minimize: hide, frame });
        session = { controller, suspend };
      } catch (error) {
        controller.abort();
        body.replaceChildren();
        frame.hidden = true;
        reportError(error);
        return;
      }
    }
    dock.setAttribute('aria-expanded', 'true');
    dock.classList.remove('minimized');
    focusNotes();
  }

  function hide() {
    if (frame.hidden) return;
    session.suspend();
    frame.hidden = true;
    dock.classList.add('minimized');
    dock.setAttribute('aria-expanded', 'false');
    const viewer = app.querySelector('#doc-viewer-overlay .doc-viewer-close');
    const target = previousFocus?.isConnected ? previousFocus : null;
    (viewer || target)?.focus({ preventScroll: true });
  }

  function toggle() {
    if (frame.hidden) show();
    else hide();
  }

  function toggleFull() {
    full = !full;
    grip.hidden = full;
    frame.classList.toggle('maximized', full);
    maximize.title = full ? 'Restaurer' : 'Agrandir';
    maximize.setAttribute('aria-label', maximize.title);
    maximize.textContent = full ? '❐' : '□';
    layout();
    if (!frame.hidden) focusNotes();
  }

  function bindDrag(handle, resize) {
    handle.addEventListener('pointerdown', event => {
      if (full || event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      const { pointerId, clientX, clientY } = event;
      const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = frame;
      handle.setPointerCapture(pointerId);
      function move(e) {
        if (e.pointerId !== pointerId) return;
        const dx = e.clientX - clientX, dy = e.clientY - clientY;
        const width = app.clientWidth, height = app.clientHeight - bar.offsetHeight;
        bounds = resize
          ? { x, y, w: clamp(w + dx, 420, width - x), h: clamp(h + dy, 330, height - y) }
          : { x: clamp(x + dx, 0, width - w), y: clamp(y + dy, 0, height - h), w, h };
        layout();
      }
      handle.addEventListener('pointermove', move);
      handle.addEventListener('lostpointercapture', () => {
        handle.removeEventListener('pointermove', move);
        storage.set('notes-window', bounds);
      }, { once: true });
    });
  }

  bindDrag(caption, false);
  bindDrag(grip, true);
  caption.ondblclick = toggleFull;
  maximize.onclick = toggleFull;
  frame.querySelector('#notes-minimize').onclick = hide;
  frame.querySelector('#notes-close').onclick = () => {
    hide();
    session.controller.abort();
    body.replaceChildren();
    session = editor = null;
    dock.classList.remove('minimized');
    if (full) toggleFull();
  };
  dock.addEventListener('mousedown', event => event.preventDefault());
  dock.onclick = toggle;
  document.addEventListener('bcc:show-notes', show);
  document.addEventListener('keydown', event => {
    if (event.key !== 'F2' || document.getElementById('splash-overlay')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) toggle();
  }, true);
  // Keyboard events stay local to the window. The route and viewer keep their owners.
  frame.addEventListener('keydown', event => event.stopPropagation());
  frame.addEventListener('focusin', event => {
    if (event.target.matches('textarea')) editor = event.target;
  });
  frame.addEventListener('pointerdown', event => {
    if (!event.target.closest('button,textarea')) frame.focus({ preventScroll: true });
  }, true);
  // A page switch replaces the clicked tab. Keep shortcuts local after its removal.
  frame.addEventListener('click', () => {
    if (!frame.hidden && document.activeElement === document.body) frame.focus();
  });
  new ResizeObserver(() => { if (!frame.hidden) layout(); }).observe(app);
}
