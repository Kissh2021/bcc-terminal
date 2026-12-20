import { test, expect, vi } from 'vitest';
import { makePage, makeConnection, makeNote, parseBackup, serializeBackup } from '../../src/features/notes/model.js';
import { loadBook, createWriter, hasUnsavedNotes } from '../../src/features/notes/repository.js';

function disk() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

test('migration avec quota dépassé, récupération puis sauvegarde immédiate au départ', () => {
  const store = disk();
  const legacy = JSON.stringify([{id:'a', content:'secret'}]);
  store.setItem('bcc_notes', legacy);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const book = loadBook({ ...store, setItem() { throw Error('quota'); } });
  warn.mockRestore();
  expect(store.getItem('bcc_notes')).toBe(legacy);
  expect(hasUnsavedNotes()).toBe(true);
  expect(loadBook(store)).toBe(book);
  const writer = createWriter(book, vi.fn(), store);
  book.pages[0].notes[0].blocks[0].value = 'modification';
  writer.schedule();
  writer.finish();
  expect(hasUnsavedNotes()).toBe(false);
  expect(loadBook(store)).toEqual(book);
});

test('migration vérifiée et corruption détectée sans écrasement', () => {
  const store = disk();
  store.setItem('bcc_notes', '[{"id":"a","content":"test"}]');
  expect(loadBook(store).pages[0].notes[0].blocks[0].value).toBe('test');
  expect(store.getItem('bcc_notes')).toBeNull();
  store.setItem('bcc_notes-data', '???');
  expect(() => loadBook(store)).toThrow();
  expect(store.getItem('bcc_notes-data')).toEqual('???');
});

test('sauvegarde complète avec liens, image, pages et position', () => {
  const a = makeNote(), b = makeNote();
  b.blocks.push({type:'image', dataUrl:'data:image/png;base64,QQ==', width:21, height:23});
  const conn = makeConnection(a.id,b.id);
  conn.waypoints.push({x:4,y:5});
  const page = makePage('A', { notes:[a,b], connections:[conn], panX:0, panY:0 });
  const book = { pages:[makePage('B'),page], activePageId:page.id };
  expect(parseBackup(serializeBackup(book)).book).toEqual(book);
  expect(parseBackup(serializeBackup([b])).notes).toEqual([b]);
});

test.each(['null','[null]', '{"version":42,"notes":[]}', '[{"id":"a","blocks":[{}]}]',
  '[{"id":"a","content":"b"},{"id":"a","content":"c"}]'])('import refusé %s', text => {
  expect(() => parseBackup(text)).toThrow();
});
