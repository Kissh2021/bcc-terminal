import { afterEach, expect, test, vi } from 'vitest';
import { githubDocuments } from '../../src/adapters/githubDocuments.js';
import { createDocumentService } from '../../src/services/documents.js';
import { accounts } from '../../src/services/accounts.js';

const old = { id: 'a', githubPath: 'home/a', filename: 'a', folder: 'home', accessKey: 'public', allowedGroups: null };
const input = { filename: 'b', folder: 'home', content: 'Été', accessKey: 'public', isMarkdown: true };
const user = { id:'1', username:'test', passwordHash:'test', group:'agent' };
const file = obj => ({ encoding:'base64', sha:'blob', content:Buffer.from(JSON.stringify(obj)).toString('base64') });

function setup({ index = [old], files = ['home/a'], conflict = false } = {}) {
  const calls = [];
  const root = { children: { home: { name: 'home', children: { local: { name: 'local' } } } } };
  const api = createDocumentService(githubDocuments, root);
  vi.stubGlobal('fetch', async (url, options) => {
    const path = url.split('bcc-docs')[1];
    calls.push({ path, method:options.method, body:options.body && JSON.parse(options.body) });
    const data = {
      '': { default_branch: 'main' },
      '/commits/main': { sha:'head', commit:{tree:{sha:'base'}} },
      '/contents/_index.json?ref=head': file(index),
      '/contents/_users.json?ref=head': file([user]),
      '/git/trees/base?recursive=1': { tree:files.map(path => ({path})) },
      '/git/trees': { sha:'tree' },
      '/git/commits': { sha:'next' },
      '/git/refs/heads/main': { object:{sha:'next'} },
    };
    if (path.includes('_index') && index === null) throw Error('offline');
    if (!Object.hasOwn(data, path)) throw Error('Unexpected request ' + path);
    if (conflict && options.method === 'PATCH') return new Response('', {status:422});
    return Response.json(data[path]);
  });
  return { calls, api, root };
}

afterEach(() => vi.unstubAllGlobals());

test.each([null, {}, [old,old], [{ id:'incomplet' }]])('lecture invalide %j, aucune écriture', async index => {
  const { calls, api } = setup({ index });
  expect((await api.save(input, 'token')).ok).toBe(false);
  expect(calls.every(c => c.method === 'GET')).toBe(true);
});

test('renommage atomique, identifiant conservé, publication sans forcer', async () => {
  const { calls, api, root } = setup();
  const result = await api.save(input, 'token', old);
  expect(result.ok).toBe(true);
  const { tree, base_tree } = calls.find(c => c.path === '/git/trees').body;
  expect(base_tree).toBe('base');
  expect(tree[0]).toMatchObject({path:'home/b',content:'Été'});
  expect(tree[1]).toMatchObject({path:'home/a',sha:null});
  expect(JSON.parse(tree[2].content)[0]).toMatchObject({id:'a',githubPath:'home/b'});
  expect(calls.at(-2).body.parents).toEqual(['head']);
  expect(calls.at(-1).body).toEqual({sha:'next',force:false});
  expect(Object.keys(root.children.home.children)).toEqual(['local','b']);
});

test('contenu vide, collision et document périmé sans mutation', async () => {
  const { calls, api } = setup({files:['home/a','home/b']});
  expect((await api.save({...input,content:' '}, 'token', old)).ok).toBe(false);
  expect((await api.save(input, 'token', old)).ok).toBe(false);
  expect((await api.remove({...old,updatedAt:'older'}, 'token')).ok).toBe(false);
  expect(calls.every(c => c.method === 'GET')).toBe(true);
});

test('conflit de publication des documents et des comptes, aucune relance forcée', async () => {
  const { calls, api } = setup({conflict:true});
  expect((await api.remove(old, 'token')).error).toMatch(/Conflit/);
  expect(api.cached()).toEqual([]);
  await expect(accounts.update(user,{group:'admin'},'token')).rejects.toThrow(/Conflit/);
  expect(calls.filter(c => c.method === 'PATCH').map(c=>c.body.force)).toEqual([false,false]);
});

test('réconciliation, dernière lecture prioritaire et conservation du cache hors ligne', async () => {
  const { root } = setup();
  let resolve;
  const list = vi.fn().mockResolvedValueOnce([old]).mockRejectedValueOnce(Error('offline'))
    .mockImplementationOnce(() => new Promise(done => { resolve = done; })).mockResolvedValueOnce([]);
  const api = createDocumentService({list}, root);
  await api.sync();
  expect(await api.sync()).toBe(false);
  expect(api.cached()).toEqual([old]);
  const late = api.sync();
  await api.sync();
  resolve([old]);
  await late;
  expect(api.cached()).toEqual([]);
  expect(Object.keys(root.children.home.children)).toEqual(['local']);
});
