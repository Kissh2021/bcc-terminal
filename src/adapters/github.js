const root = 'https://api.github.com/repos/kissh2021/bcc-docs';
const readToken = import.meta.env.VITE_GITHUB_READONLY_TOKEN ?? '';
let adminToken = null;

export const getAdminToken = () => adminToken;
export const clearAdminToken = () => { adminToken = null; };

export async function connectAdmin(token, signal) {
  await request('', { token, signal });
  if (!signal?.aborted) adminToken = token;
}

export async function request(path, { token = readToken, method = 'GET', body, signal } = {}) {
  const timeout = AbortSignal.timeout(10000);
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(root + path, {
    method, headers, cache: 'no-store', body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) {
    if ([409, 422].includes(response.status)) throw new Error('Conflit ou écriture refusée. Rechargez avant de réessayer.');
    throw new Error('GitHub indisponible ou accès refusé (' + response.status + ')');
  }
  return response.json();
}

export async function readFile(path, { ref, ...options } = {}) {
  const url = '/contents/' + path.split('/').map(encodeURIComponent).join('/');
  const data = await request(url + (ref ? '?ref=' + encodeURIComponent(ref) : ''), options);
  if (!data.sha || data.encoding !== 'base64' || typeof data.content !== 'string') {
    throw new Error('Fichier absent, incomplet ou trop volumineux');
  }
  const bytes = Uint8Array.from(atob(data.content), char => char.charCodeAt(0));
  return { sha: data.sha, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
}

// Build a single Git tree from the snapshot we actually read. The only visible
// change is a non-forced fast-forward. A competing writer prevents publication.
export async function snapshot(token) {
  if (!token) throw new Error('Accès administrateur requis');
  const { default_branch: branch } = await request('', { token });
  if (!branch) throw new Error('Branche manquante');
  const head = await request('/commits/' + encodeURIComponent(branch), { token });
  const base = head.commit?.tree?.sha;
  if (!base || !head.sha) throw new Error('Révision invalide');
  return {
    read: path => readFile(path, { token, ref: head.sha }),
    async files() {
      const result = await request('/git/trees/' + base + '?recursive=1', { token });
      if (result.truncated || !Array.isArray(result.tree)) throw new Error('Arborescence incomplète');
      return new Set(result.tree.map(entry => entry.path));
    },
    async publish(changes, message) {
      const post = (path, body) => request(path, { token, method: 'POST', body });
      const tree = changes.map(([path, content]) => ({
        path, mode: '100644', type: 'blob', ...(content === null ? { sha: null } : { content }),
      }));
      const saved = await post('/git/trees', { base_tree: base, tree });
      if (!saved.sha) throw new Error('Arborescence non enregistrée');
      const commit = await post('/git/commits', { message, tree: saved.sha, parents: [head.sha] });
      if (!commit.sha) throw new Error('Révision non enregistrée');
      await request('/git/refs/heads/' + branch.split('/').map(encodeURIComponent).join('/'), {
        method: 'PATCH', token, body: { sha: commit.sha, force: false },
      });
    },
  };
}
