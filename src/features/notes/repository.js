import { bookFromNotes, normalizeBook } from './model.js';

// Keep an unsaved book alive across route changes, even when disk writes fail.
let pending;
const KEY = 'bcc_notes-data';
const LEGACY = 'bcc_notes';

export function saveBook(book, disk = localStorage) {
  pending = book;
  const text = JSON.stringify(book);
  disk.setItem(KEY, text);
  if (disk.getItem(KEY) !== text) throw new Error('Échec de vérification des notes');
  pending = undefined;
}

export function loadBook(disk = localStorage) {
  if (pending) return pending;
  const raw = disk.getItem(KEY);
  if (raw !== null) return normalizeBook(JSON.parse(raw));
  const old = disk.getItem(LEGACY);
  if (old === null) return bookFromNotes([]);
  const book = bookFromNotes(JSON.parse(old));
  try {
    saveBook(book, disk);
    disk.removeItem(LEGACY);
  } catch (error) {
    console.warn('Migration des notes incomplète', error);
  }
  return book;
}

export function hasUnsavedNotes() {
  return Boolean(pending);
}

export function createWriter(book, notify, disk = localStorage) {
  let timer;
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    try {
      saveBook(book, disk);
      notify(true);
      return true;
    } catch {
      notify(false);
      return false;
    }
  }
  function schedule() {
    pending = book;
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
  }
  return { flush, schedule, finish() { if (timer || pending === book) flush(); } };
}
