export function makePage(name, overrides = {}) {
  return { id: crypto.randomUUID(), name, notes: [], connections: [], panX: null, panY: null, ...overrides };
}

export function makeConnection(fromId, toId) {
  return { id: crypto.randomUUID(), fromId, toId, color: null, waypoints: [] };
}

export function makeNote(overrides = {}) {
  return {
    id: crypto.randomUUID(),
    blocks: [{ type: 'text', value: '' }],
    x: 60 + Math.random() * 120,
    y: 60 + Math.random() * 80,
    w: 240,
    h: 180,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}


function requireValid(value) {
  if (!value) throw new Error('Données de notes invalides ou incomplètes');
}

function ids(items) {
  const keys = new Set();
  for (const item of items) {
    requireValid(typeof item?.id === 'string' && /^[\w.-]+$/.test(item.id) && !keys.has(item.id));
    keys.add(item.id);
  }
  return keys;
}

export function normalizeNotes(notes) {
  requireValid(Array.isArray(notes));
  ids(notes);
  return notes.map(note => {
    const { content, ...fields } = note;
    if (fields.blocks === undefined) {
      requireValid(typeof content === 'string');
      fields.blocks = [{ type: 'text', value: content }];
    }
    const result = makeNote(fields);
    requireValid([result.x, result.y, result.w, result.h].every(Number.isFinite));
    requireValid(result.w > 0 && result.h > 0 && Array.isArray(result.blocks) && result.blocks.length);
    for (const block of result.blocks) {
      requireValid(block?.type === 'text' ? typeof block.value === 'string' :
        block?.type === 'image' && /^data:image\/[\w.+-]+;base64,/.test(block.dataUrl) &&
        [block.width, block.height].every(n => Number.isFinite(n) && n > 0));
    }
    return result;
  });
}

export function normalizeBook(book) {
  requireValid(Array.isArray(book?.pages) && ids(book.pages).has(book.activePageId));
  const pages = book.pages.map(page => {
    requireValid(typeof page.name === 'string');
    const notes = normalizeNotes(page.notes);
    const keys = new Set(notes.map(note => note.id));
    const { panX = null, panY = null, connections = [] } = page;
    requireValid([panX, panY].every(n => n === null || Number.isFinite(n)) && Array.isArray(connections));
    ids(connections);
    return { ...page, notes, panX, panY, connections: connections.map(link => {
      requireValid(keys.has(link.fromId) && keys.has(link.toId));
      const { waypoints = [] } = link;
      requireValid(Array.isArray(waypoints) && waypoints.every(p => Number.isFinite(p?.x) && Number.isFinite(p.y)));
      return { ...link, waypoints };
    }) };
  });
  return { activePageId: book.activePageId, pages };
}

export function bookFromNotes(notes) {
  const page = makePage('PAGE 1', { notes: normalizeNotes(notes) });
  return { activePageId: page.id, pages: [page] };
}

export function parseBackup(text) {
  const value = JSON.parse(text);
  if (value?.version === 3) return { book: normalizeBook(value) };
  requireValid(Array.isArray(value) || [undefined, 1, 2].includes(value?.version));
  return { notes: normalizeNotes(Array.isArray(value) ? value : value?.notes) };
}

export function serializeBackup(data) {
  const snapshot = Array.isArray(data)
    ? { version: 2, notes: normalizeNotes(data) }
    : { version: 3, ...normalizeBook(data) };
  return JSON.stringify({ ...snapshot, exportedAt: new Date().toISOString() });
}
