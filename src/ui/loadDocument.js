import { documents } from '../services/documents.js';
import { showGithubLoader, hideGithubLoader } from './GithubLoader.js';

// Shared by the terminal and the archives. The VFS has already checked access.
export async function loadDocument(file, signal) {
  if (!file.remotePath) return file.content;
  showGithubLoader('RÉCUPÉRATION DU DOCUMENT…');
  signal?.addEventListener('abort', hideGithubLoader, { once: true });
  try {
    const [content] = await Promise.all([
      documents.read(file.remotePath, { signal }),
      new Promise(resolve => setTimeout(resolve, 400)),
    ]);
    return content;
  } finally {
    signal?.removeEventListener('abort', hideGithubLoader);
    if (!signal?.aborted) hideGithubLoader();
  }
}
