import { readFile, snapshot } from './github.js';
import { allowedGroupsFor, ACCESS_OPTIONS } from '../utils/customDocs.js';

const INDEX = '_index.json';

function pathFor({ folder, filename }) {
  if (!['home', 'archives', 'logs'].includes(folder) || typeof filename !== 'string' ||
      !filename.trim() || /[/\\\x00-\x1f]/.test(filename) || ['.', '..', '__proto__'].includes(filename)) {
    throw new Error('Nom ou dossier invalide');
  }
  return folder + '/' + filename;
}

function parseIndex(text) {
  const docs = JSON.parse(text);
  const paths = new Set(), ids = new Set();
  if (!Array.isArray(docs)) throw new Error('Index invalide');
  for (const doc of docs) {
    if (!doc?.id || typeof doc.id !== 'string' || ids.has(doc.id) || pathFor(doc) !== doc.githubPath ||
        paths.has(doc.githubPath) || !ACCESS_OPTIONS.some(option => option.value === doc.accessKey) ||
        !(doc.allowedGroups === null || Array.isArray(doc.allowedGroups))) {
      throw new Error('Index incohérent ou incomplet');
    }
    paths.add(doc.githubPath);
    ids.add(doc.id);
  }
  return docs;
}

export const githubDocuments = {
  async list(options) { return parseIndex((await readFile(INDEX, options)).text); },
  async read(path, options) { return (await readFile(path, options)).text; },

  async change(input, previous, token) {
    const path = input && pathFor(input);
    if (input && (!input.content?.trim() || !ACCESS_OPTIONS.some(o => o.value === input.accessKey))) {
      throw new Error('Contenu ou niveau d’accès invalide');
    }
    if (input && new TextEncoder().encode(input.content).length > 1048576) {
      throw new Error('Document trop volumineux (1 Mio maximum)');
    }
    const repo = await snapshot(token);
    const docs = parseIndex((await repo.read(INDEX)).text);
    const old = previous && docs.find(item => item.id === previous.id);
    if (previous && (!old || old.githubPath !== previous.githubPath || old.updatedAt !== previous.updatedAt)) {
      throw new Error('Document modifié. Rechargez les archives.');
    }
    const files = await repo.files();
    if (old && !files.has(old.githubPath)) throw new Error('Document source manquant');
    if (input && path !== old?.githubPath && (files.has(path) || docs.some(d => d.githubPath === path))) {
      throw new Error('Destination déjà utilisée');
    }

    const changes = [];
    let doc;
    if (input) {
      const now = new Date().toISOString();
      const { filename, folder, accessKey, isMarkdown, content } = input;
      doc = { ...old, id: old?.id ?? crypto.randomUUID(), filename, folder, accessKey,
        githubPath: path, allowedGroups: allowedGroupsFor(accessKey), isMarkdown,
        createdAt: old?.createdAt ?? now, updatedAt: now };
      changes.push([path, content]);
    }
    if (old && path !== old.githubPath) changes.push([old.githubPath, null]);
    const next = docs.filter(item => item !== old);
    if (doc) next.push(doc);
    const index = JSON.stringify(next, null, 2);
    if (new TextEncoder().encode(index).length > 1048576) throw new Error('Index trop volumineux');
    changes.push([INDEX, index]);
    await repo.publish(changes, input ? 'docs: save ' + path : 'docs: remove ' + old.githubPath);
    return { doc, next };
  },
};
