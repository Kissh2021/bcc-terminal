import { soundManager } from '../../core/soundManager.js';
import { makeConnection } from './model.js';
const CONN_COLORS = {
  default: null,       // uses CSS var --color-accent
  red:     '#ff4444',
  amber:   '#ffaa00',
  blue:    '#4488ff',
  dim:     null,       // uses CSS var --color-text-dim
};

function resolveConnColor(color) {
  if (!color || color === 'default') return 'var(--color-accent)';
  if (color === 'dim') return 'var(--color-text-dim)';
  return CONN_COLORS[color] || 'var(--color-accent)';
}

export function createConnections({ canvas, activePage, persist, selection, signal }) {
  let svgEl = null;
  let connPathMap = new Map();       // connId → { visible, hit, waypoints: [circle] }
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createSvgLayer() {
    svgEl = document.createElementNS(SVG_NS, 'svg');
    svgEl.classList.add('connections-svg');
    svgEl.setAttribute('width', '100%');
    svgEl.setAttribute('height', '100%');
    svgEl.style.cssText = 'position:absolute;top:0;left:0;overflow:visible;pointer-events:none;';
    // Glow filter
    const defs = document.createElementNS(SVG_NS, 'defs');
    defs.innerHTML = `<filter id="conn-glow"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
    svgEl.appendChild(defs);
    return svgEl;
  }

  function buildPathD(conn, page) {
    const from = page.notes.find(n => n.id === conn.fromId);
    const to   = page.notes.find(n => n.id === conn.toId);
    if (!from || !to) return null;
    const pts = [
      { x: from.x + from.w / 2, y: from.y + from.h / 2 },
      ...conn.waypoints,
      { x: to.x + to.w / 2, y: to.y + to.h / 2 },
    ];
    return 'M ' + pts.map(p => `${p.x},${p.y}`).join(' L ');
  }

  function renderConnections() {
    if (!svgEl) return;
    // Remove old paths
    connPathMap.forEach(({ visible, hit, wpCircles }) => {
      visible.remove();
      hit.remove();
      wpCircles.forEach(c => c.remove());
    });
    connPathMap.clear();

    const page = activePage();
    page.connections.forEach(conn => {
      const d = buildPathD(conn, page);
      if (!d) return;
      const color = resolveConnColor(conn.color);

      // Visible path
      const vis = document.createElementNS(SVG_NS, 'path');
      vis.setAttribute('d', d);
      vis.setAttribute('stroke', color);
      vis.setAttribute('stroke-width', '1.5');
      vis.setAttribute('fill', 'none');
      vis.setAttribute('filter', 'url(#conn-glow)');
      vis.setAttribute('opacity', '0.7');
      vis.dataset.connId = conn.id;
      if (conn.id === selection.selectedConnId) {
        vis.setAttribute('stroke-width', '2.5');
        vis.setAttribute('opacity', '1');
      }
      svgEl.appendChild(vis);

      // Invisible hit area
      const hit = document.createElementNS(SVG_NS, 'path');
      hit.setAttribute('d', d);
      hit.setAttribute('stroke', 'transparent');
      hit.setAttribute('stroke-width', '14');
      hit.setAttribute('fill', 'none');
      hit.setAttribute('opacity', '0');
      hit.style.pointerEvents = 'stroke';
      hit.style.cursor = 'pointer';
      hit.dataset.connId = conn.id;
      svgEl.appendChild(hit);

      // Event handlers on hit area
      hit.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); showConnContextMenu(conn, e); });
      hit.addEventListener('dblclick', (e) => { e.stopPropagation(); addWaypoint(conn, e); });
      hit.addEventListener('click', (e) => { e.stopPropagation(); selectConnection(conn.id); });

      // Waypoint circles
      const wpCircles = conn.waypoints.map((wp, idx) => {
        const isSelected = selection.selectedWaypoints.some(sw => sw.connId === conn.id && sw.wpIdx === idx);
        const circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('cx', wp.x);
        circle.setAttribute('cy', wp.y);
        circle.setAttribute('r', isSelected ? '7' : '5');
        circle.setAttribute('fill', isSelected ? 'var(--color-accent)' : 'var(--color-bg-surface)');
        circle.setAttribute('stroke', color);
        circle.setAttribute('stroke-width', isSelected ? '2' : '1.5');
        circle.setAttribute('filter', 'url(#conn-glow)');
        circle.style.pointerEvents = 'auto';
        circle.style.cursor = 'grab';
        svgEl.appendChild(circle);

        circle.addEventListener('mousedown', (e) => {
          if (e.button === 2) return; // let context menu through
          e.preventDefault();
          e.stopPropagation();
          startWaypointDrag(conn, idx, wp, e);
        });
        circle.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          showWaypointContextMenu(conn, idx, e);
        });

        return circle;
      });

      connPathMap.set(conn.id, { visible: vis, hit, wpCircles });
    });
  }

  function updateConnectionPaths() {
    const page = activePage();
    page.connections.forEach(conn => {
      const entry = connPathMap.get(conn.id);
      if (!entry) return;
      const d = buildPathD(conn, page);
      if (!d) return;
      entry.visible.setAttribute('d', d);
      entry.hit.setAttribute('d', d);
      // Update waypoint positions
      conn.waypoints.forEach((wp, i) => {
        if (entry.wpCircles[i]) {
          entry.wpCircles[i].setAttribute('cx', wp.x);
          entry.wpCircles[i].setAttribute('cy', wp.y);
        }
      });
    });
  }

  function selectConnection(connId) {
    selection.selectedConnId = connId === selection.selectedConnId ? null : connId;
    renderConnections();
  }

  function deselectConnection() {
    if (selection.selectedConnId) { selection.selectedConnId = null; renderConnections(); }
  }

  // ── Connection creation (Shift+drag from note header) ─────────────────────

  function startConnectionDraw(fromId, e) {
    const page = activePage();
    const fromNote = page.notes.find(n => n.id === fromId);
    if (!fromNote) return;

    const canvasRect = canvas.getBoundingClientRect();
    const fx = fromNote.x + fromNote.w / 2;
    const fy = fromNote.y + fromNote.h / 2;

    const tempLine = document.createElementNS(SVG_NS, 'line');
    tempLine.setAttribute('x1', fx);
    tempLine.setAttribute('y1', fy);
    tempLine.setAttribute('x2', fx);
    tempLine.setAttribute('y2', fy);
    tempLine.setAttribute('stroke', 'var(--color-accent)');
    tempLine.setAttribute('stroke-width', '1.5');
    tempLine.setAttribute('stroke-dasharray', '6,4');
    tempLine.setAttribute('opacity', '0.6');
    tempLine.setAttribute('filter', 'url(#conn-glow)');
    tempLine.style.pointerEvents = 'none';
    svgEl.appendChild(tempLine);

    function onMove(ev) {
      const wx = ev.clientX - canvasRect.left - page.panX;
      const wy = ev.clientY - canvasRect.top - page.panY;
      tempLine.setAttribute('x2', wx);
      tempLine.setAttribute('y2', wy);
    }
    function onUp(ev) {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      tempLine.remove();

      // Find target note under cursor
      const elUnder = document.elementFromPoint(ev.clientX, ev.clientY);
      const noteEl = elUnder?.closest?.('.note');
      const toId = noteEl?.dataset?.id;

      if (toId && toId !== fromId) {
        // Check no duplicate
        const exists = page.connections.some(c =>
          (c.fromId === fromId && c.toId === toId) || (c.fromId === toId && c.toId === fromId)
        );
        if (!exists) {
          page.connections.push(makeConnection(fromId, toId));
          soundManager.playConfirm();
          persist();
          renderConnections();
          return;
        }
      }
      soundManager.playBack();
    }
    document.addEventListener('mousemove', onMove, { signal });
    document.addEventListener('mouseup', onUp, { signal });
  }

  // ── Waypoints ─────────────────────────────────────────────────────────────

  function addWaypoint(conn, e) {
    const page = activePage();
    const canvasRect = canvas.getBoundingClientRect();
    const wx = e.clientX - canvasRect.left - page.panX;
    const wy = e.clientY - canvasRect.top  - page.panY;

    // Find which segment is closest to insert the waypoint
    const from = page.notes.find(n => n.id === conn.fromId);
    const to   = page.notes.find(n => n.id === conn.toId);
    if (!from || !to) return;

    const pts = [
      { x: from.x + from.w / 2, y: from.y + from.h / 2 },
      ...conn.waypoints,
      { x: to.x + to.w / 2, y: to.y + to.h / 2 },
    ];

    let bestIdx = 0, bestDist = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const d = distToSegment(wx, wy, pts[i], pts[i + 1]);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }

    conn.waypoints.splice(bestIdx, 0, { x: wx, y: wy });
    soundManager.playConfirm();
    persist();
    renderConnections();
  }

  function distToSegment(px, py, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - a.x, py - a.y);
    let t = ((px - a.x) * dx + (py - a.y) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  }

  function startWaypointDrag(conn, wpIdx, wp, e) {
    const canvasRect = canvas.getBoundingClientRect();
    const page = activePage();

    function onMove(ev) {
      wp.x = ev.clientX - canvasRect.left - page.panX;
      wp.y = ev.clientY - canvasRect.top  - page.panY;
      updateConnectionPaths();
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      persist();
    }
    document.addEventListener('mousemove', onMove, { signal });
    document.addEventListener('mouseup', onUp, { signal });
  }

  // ── Context menus ─────────────────────────────────────────────────────────

  let ctxMenu = null;

  function closeContextMenu() {
    if (ctxMenu) { ctxMenu.remove(); ctxMenu = null; }
  }

  function showConnContextMenu(conn, e) {
    closeContextMenu();
    ctxMenu = document.createElement('div');
    ctxMenu.className = 'conn-context-menu';
    ctxMenu.style.left = e.clientX + 'px';
    ctxMenu.style.top  = e.clientY + 'px';
    ctxMenu.innerHTML = `
      <div class="conn-context-item" data-action="delete">SUPPRIMER</div>
      <div class="conn-context-sep"></div>
      <div class="conn-color-row">
        <span class="conn-color-swatch ${!conn.color || conn.color === 'default' ? 'active' : ''}" data-color="default" title="Accent" style="background:var(--color-accent)"></span>
        <span class="conn-color-swatch ${conn.color === 'red' ? 'active' : ''}" data-color="red" title="Rouge" style="background:#ff4444"></span>
        <span class="conn-color-swatch ${conn.color === 'amber' ? 'active' : ''}" data-color="amber" title="Ambre" style="background:#ffaa00"></span>
        <span class="conn-color-swatch ${conn.color === 'blue' ? 'active' : ''}" data-color="blue" title="Bleu" style="background:#4488ff"></span>
        <span class="conn-color-swatch ${conn.color === 'dim' ? 'active' : ''}" data-color="dim" title="Discret" style="background:var(--color-text-dim)"></span>
      </div>
    `;
    document.body.appendChild(ctxMenu);

    ctxMenu.querySelector('[data-action="delete"]').addEventListener('click', () => {
      const page = activePage();
      page.connections = page.connections.filter(c => c.id !== conn.id);
      if (selection.selectedConnId === conn.id) selection.selectedConnId = null;
      soundManager.playBack();
      persist();
      renderConnections();
      closeContextMenu();
    });

    ctxMenu.querySelectorAll('.conn-color-swatch').forEach(sw => {
      sw.addEventListener('click', () => {
        const c = sw.dataset.color;
        conn.color = c === 'default' ? null : c;
        soundManager.playToggle(true);
        persist();
        renderConnections();
        closeContextMenu();
      });
    });

    setTimeout(() => {
      document.addEventListener('click', closeContextMenu, { once: true, signal });
    }, 0);
  }

  function showWaypointContextMenu(conn, wpIdx, e) {
    closeContextMenu();
    ctxMenu = document.createElement('div');
    ctxMenu.className = 'conn-context-menu';
    ctxMenu.style.left = e.clientX + 'px';
    ctxMenu.style.top  = e.clientY + 'px';
    ctxMenu.innerHTML = `<div class="conn-context-item" data-action="delete">SUPPRIMER LE POINT</div>`;
    document.body.appendChild(ctxMenu);

    ctxMenu.querySelector('[data-action="delete"]').addEventListener('click', () => {
      conn.waypoints.splice(wpIdx, 1);
      soundManager.playBack();
      persist();
      renderConnections();
      closeContextMenu();
    });

    setTimeout(() => {
      document.addEventListener('click', closeContextMenu, { once: true, signal });
    }, 0);
  }

  // ── Connect mode indicator ────────────────────────────────────────────────


  signal.addEventListener('abort', closeContextMenu, { once: true });
  return { createSvgLayer, renderConnections, updateConnectionPaths, startConnectionDraw,
    closeContextMenu, deselectConnection };
}
