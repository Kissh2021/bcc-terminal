import { githubDocuments } from '../adapters/githubDocuments.js';
import { filesystem } from '../data/filesystem.js';
import { reportError } from './errors.js';

export function createDocumentService(adapter, root) {
  let index = [];
  let generation = 0;
  let writing = false;

  function apply(docs) {
    const folders = new Map();
    for (const folder of Object.values(root.children)) {
      folders.set(folder.name, Object.fromEntries(Object.entries(folder.children).filter(([, n]) => !n._githubDoc)));
    }
    for (const doc of docs) {
      const children = folders.get(doc.folder);
      if (!children || Object.hasOwn(children, doc.filename)) throw new Error('Collision avec un document local');
      children[doc.filename] = {
        type: 'file', name: doc.filename, allowedGroups: doc.allowedGroups, allowedUsers: doc.allowedUsers ?? null,
        isMarkdown: doc.isMarkdown, _githubDoc: true, _githubPath: doc.githubPath,
        content: '__GITHUB__:' + doc.githubPath,
      };
    }
    for (const [name, children] of folders) root.children[name].children = children;
    index = docs;
  }

  async function change(input, previous, token) {
    if (writing) return { ok: false, error: 'Écriture déjà en cours' };
    writing = true;
    generation++;
    try {
      if (input) {
        const node = root.children[input.folder]?.children[input.filename];
        if (node && !node._githubDoc) throw new Error('Document local réservé');
      }
      const { next, doc } = await adapter.change(input, previous, token);
      apply(next);
      return { ok: true, doc };
    } catch (error) {
      return { ok: false, error: error.message };
    } finally {
      writing = false;
    }
  }

  return {
    cached: () => index,
    list: options => adapter.list(options),
    read: (path, options) => adapter.read(path, options),
    save: (input, token, previous) => change(input, previous, token),
    remove: (doc, token) => change(null, doc, token),
    async sync(signal) {
      if (writing) return false;
      const current = ++generation;
      try {
        const docs = await adapter.list({ signal });
        if (current !== generation || signal?.aborted) return false;
        apply(docs);
        return true;
      } catch {
        if (current === generation && !signal?.aborted) reportError('Archives indisponibles — dernière liste connue affichée');
        return false;
      }
    },
    resolve: (value, signal) => value.startsWith('__GITHUB__:')
      ? adapter.read(value.slice('__GITHUB__:'.length), { signal }) : Promise.resolve(value),
  };
}

export const documents = createDocumentService(githubDocuments, filesystem);
