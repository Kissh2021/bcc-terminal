import { storage } from './storage.js';
import { reportError } from '../services/errors.js';

const ACCESS_LEVELS = {
  public:     null,
  agent:      ['agent', 'directeur', 'admin'],
  directeur:  ['directeur', 'admin'],
  admin:      ['admin'],
};

export const ACCESS_OPTIONS = [
  { value: 'public',    label: 'Public' },
  { value: 'agent',     label: 'Agent+' },
  { value: 'directeur', label: 'Directeur+' },
  { value: 'admin',     label: 'Admin uniquement' },
];

export function allowedGroupsFor(accessKey) {
  return ACCESS_LEVELS[accessKey] ?? null;
}

// Local documents created by older clients are still visible alongside the remote catalog.
export function injectCustomDocs(filesystem) {
  const docs = storage.get('custom-docs', []);
  if (!Array.isArray(docs)) return reportError('Liste de documents locaux invalide');
  for (const doc of docs) {
    const folder = filesystem.children[doc?.folder];
    if (!folder?.children || typeof doc.filename !== 'string' || typeof doc.content !== 'string' ||
        Object.hasOwn(folder.children, doc.filename) || doc.filename === '__proto__') {
      reportError('Un document local illisible a été ignoré');
      continue;
    }
    folder.children[doc.filename] = {
      type: 'file', name: doc.filename, content: doc.content, allowedGroups: doc.allowedGroups,
      allowedUsers: null, isMarkdown: doc.isMarkdown, _customId: doc.id,
    };
  }
}
