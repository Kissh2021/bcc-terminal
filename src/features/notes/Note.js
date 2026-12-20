import { soundManager } from '../../core/soundManager.js';
import { mergeAdjacentTextBlocks, readImageFile } from './images.js';

let topZ = 10;
export function bringToFront(el) { el.style.zIndex = ++topZ; }

// ── Drag (unclamped — infinite canvas, supports multi-selection drag) ─────────
// getSelection(noteId) → [{noteData, noteEl}] for all notes to move together.

function makeDraggable(noteEl, noteData, onUpdate, getSelection, { onDragMove, onConnStart, signal } = {}) {
  const header = noteEl.querySelector('.note-header');

  header.addEventListener('mousedown', (e) => {
    if (e.target.classList.contains('note-delete')) return;
    // Shift+drag or connect mode → start connection instead of moving
    if (e.button === 0 && onConnStart && onConnStart.shouldConnect(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      onConnStart(noteData.id, e);
      return;
    }
    e.preventDefault();
    bringToFront(noteEl);

    const group = getSelection(noteData.id);
    group.forEach(({ noteEl: el }) => el?.classList.add('dragging'));

    const startX = e.clientX;
    const startY = e.clientY;
    const initPos = group.map(({ noteData: nd }) => ({ nd, ix: nd.x, iy: nd.y }));

    function onMove(e) {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      initPos.forEach(({ nd, ix, iy }) => {
        nd.x = ix + dx;
        nd.y = iy + dy;
      });
      group.forEach(({ noteData: nd, noteEl: el }) => {
        if (el) { el.style.left = nd.x + 'px'; el.style.top = nd.y + 'px'; }
      });
      if (onDragMove) onDragMove();
    }
    function onUp() {
      group.forEach(({ noteEl: el }) => el?.classList.remove('dragging'));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      onUpdate();
    }
    document.addEventListener('mousemove', onMove, { signal });
    document.addEventListener('mouseup', onUp, { signal });
  });

  // Touch support
  header.addEventListener('touchstart', (e) => {
    if (e.target.classList.contains('note-delete')) return;
    const t = e.touches[0];

    const group = getSelection(noteData.id);
    const startX = t.clientX;
    const startY = t.clientY;
    const initPos = group.map(({ noteData: nd }) => ({ nd, ix: nd.x, iy: nd.y }));

    function onMove(e) {
      const t  = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      initPos.forEach(({ nd, ix, iy }) => { nd.x = ix + dx; nd.y = iy + dy; });
      group.forEach(({ noteData: nd, noteEl: el }) => {
        if (el) { el.style.left = nd.x + 'px'; el.style.top = nd.y + 'px'; }
      });
      if (onDragMove) onDragMove();
    }
    function onEnd() {
      header.removeEventListener('touchmove', onMove);
      header.removeEventListener('touchend', onEnd);
      onUpdate();
    }
    header.addEventListener('touchmove', onMove, { passive: true });
    header.addEventListener('touchend', onEnd);
  }, { passive: true });
}

// ── Resize watcher ─────────────────────────────────────────────────────────────

function watchResize(noteEl, noteData, onUpdate, onDragMove) {
  noteEl.addEventListener('mouseup', () => {
    const w = noteEl.offsetWidth;
    const h = noteEl.offsetHeight;
    if (w > 0 && h > 0 && (w !== noteData.w || h !== noteData.h)) {
      noteData.w = w;
      noteData.h = h;
      onUpdate();
      if (onDragMove) onDragMove();
    }
  });
}
export function createNoteEl(noteData, onUpdate, onDelete, getSelection, dragOpts = {}) {
  const el = document.createElement('div');
  el.className    = 'note';
  el.style.left   = noteData.x + 'px';
  el.style.top    = noteData.y + 'px';
  el.style.width  = noteData.w + 'px';
  el.style.height = noteData.h + 'px';
  el.dataset.id   = noteData.id;

  el.innerHTML = `
    <div class="note-header">
      <span class="note-drag-dots">· · · · · · · ·</span>
      <button class="note-add-image" title="Ajouter une image">IMG</button>
      <button class="note-delete" title="Supprimer">✕</button>
    </div>
    <div class="note-body"></div>
  `;

  const body = el.querySelector('.note-body');
  const { signal, debouncedSave } = dragOpts;

  function autoResize(ta) {
    ta.style.height = '0';
    ta.style.height = ta.scrollHeight + 'px';
  }

  function insertImage(dataUrl, width, height, afterIdx) {
    if (!el.isConnected) return;
    const maxW = noteData.w - 20;
    let w = width, h = height;
    if (w > maxW) { h = h * (maxW / w); w = maxW; }
    const imgBlock = { type: 'image', dataUrl, width: Math.round(w), height: Math.max(1, Math.round(h)) };
    const newText  = { type: 'text', value: '' };
    noteData.blocks.splice(afterIdx + 1, 0, imgBlock, newText);
    onUpdate();
    renderBlocks();
    const newTa = body.querySelector(`[data-block-idx="${afterIdx + 2}"]`);
    if (newTa) newTa.focus();
  }

  function renderBlocks() {
    body.innerHTML = '';
    const singleText = noteData.blocks.length === 1 && noteData.blocks[0].type === 'text';

    noteData.blocks.forEach((block, idx) => {
      if (block.type === 'text') {
        const ta = document.createElement('textarea');
        ta.className = 'note-textarea';
        ta.placeholder = idx === 0 ? 'Note…' : '';
        ta.spellcheck = false;
        ta.value = block.value;
        ta.dataset.blockIdx = idx;

        if (singleText) {
          ta.style.flex = '1';
        }

        ta.addEventListener('input', () => {
          block.value = ta.value;
          if (!singleText) autoResize(ta);
          debouncedSave();
        });

        // Paste image from clipboard
        ta.addEventListener('paste', (e) => {
          const items = e.clipboardData?.items;
          if (!items) return;
          for (const item of items) {
            if (item.type.startsWith('image/')) {
              e.preventDefault();
              readImageFile(item.getAsFile()).then(({ dataUrl, width, height }) => {
                insertImage(dataUrl, width, height, idx);
              }).catch(error => alert(error.message));
              return;
            }
          }
        });

        body.appendChild(ta);
        if (!singleText) requestAnimationFrame(() => autoResize(ta));

      } else if (block.type === 'image') {
        const wrapper = document.createElement('div');
        wrapper.className = 'note-image-block';
        wrapper.dataset.blockIdx = idx;

        // Action buttons (visible on hover)
        const actions = document.createElement('div');
        actions.className = 'note-image-actions';

        if (idx > 0) {
          const up = document.createElement('button');
          up.className = 'note-image-action-btn';
          up.textContent = '↑';
          up.title = 'Monter';
          up.addEventListener('click', (e) => {
            e.stopPropagation();
            [noteData.blocks[idx - 1], noteData.blocks[idx]] = [noteData.blocks[idx], noteData.blocks[idx - 1]];
            onUpdate(); renderBlocks();
          });
          actions.appendChild(up);
        }

        if (idx < noteData.blocks.length - 1) {
          const down = document.createElement('button');
          down.className = 'note-image-action-btn';
          down.textContent = '↓';
          down.title = 'Descendre';
          down.addEventListener('click', (e) => {
            e.stopPropagation();
            [noteData.blocks[idx], noteData.blocks[idx + 1]] = [noteData.blocks[idx + 1], noteData.blocks[idx]];
            onUpdate(); renderBlocks();
          });
          actions.appendChild(down);
        }

        const del = document.createElement('button');
        del.className = 'note-image-action-btn danger';
        del.textContent = '✕';
        del.title = 'Supprimer l\'image';
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          noteData.blocks.splice(idx, 1);
          mergeAdjacentTextBlocks(noteData.blocks);
          if (noteData.blocks.length === 0) noteData.blocks.push({ type: 'text', value: '' });
          onUpdate(); renderBlocks();
        });
        actions.appendChild(del);
        wrapper.appendChild(actions);

        // Image with resize handle
        const imgWrap = document.createElement('div');
        imgWrap.className = 'note-image-wrap';

        const img = document.createElement('img');
        img.src = block.dataUrl;
        img.style.width  = block.width + 'px';
        img.style.height = block.height + 'px';
        img.draggable = false;
        imgWrap.appendChild(img);

        const handle = document.createElement('div');
        handle.className = 'note-image-resize-handle';
        imgWrap.appendChild(handle);

        handle.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const startX = e.clientX;
          const startW = block.width;
          const ratio  = block.height / block.width;
          function onMove(ev) {
            const newW = Math.max(50, startW + (ev.clientX - startX));
            block.width  = Math.round(newW);
            block.height = Math.max(1, Math.round(newW * ratio));
            img.style.width  = block.width + 'px';
            img.style.height = block.height + 'px';
          }
          function onUp() {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            onUpdate();
          }
          document.addEventListener('mousemove', onMove, { signal });
          document.addEventListener('mouseup', onUp, { signal });
        });

        wrapper.appendChild(imgWrap);
        body.appendChild(wrapper);
      }
    });
  }

  // Image add button (file picker)
  el.querySelector('.note-add-image').addEventListener('click', (e) => {
    e.stopPropagation();
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', () => {
      const file = input.files[0];
      if (!file) return;
      readImageFile(file).then(({ dataUrl, width, height }) => {
        // Insert before last block position (so text follows)
        const insertIdx = noteData.blocks.length - 1;
        insertImage(dataUrl, width, height, insertIdx);
      }).catch(error => alert(error.message));
    });
    input.click();
  });

  el.addEventListener('mousedown', () => bringToFront(el));

  el.querySelector('.note-delete').addEventListener('click', (e) => {
    e.stopPropagation();
    soundManager.playBack();
    el.style.transition = 'opacity 0.15s ease';
    el.style.opacity    = '0';
    onDelete(noteData.id);
    setTimeout(() => el.remove(), 150);
  });

  renderBlocks();
  makeDraggable(el, noteData, onUpdate, getSelection, dragOpts);
  watchResize(el, noteData, onUpdate, dragOpts.onDragMove);
  return el;
}
