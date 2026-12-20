import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { session } from '../../src/core/session.js';
import { auth } from '../../src/services/auth.js';
import { connectAdmin, getAdminToken } from '../../src/services/accounts.js';
import { storage } from '../../src/utils/storage.js';

beforeEach(() => {
  const data = new Map();
  vi.stubGlobal('localStorage', {
    getItem:key => data.get(key) ?? null,
    setItem:(key, value) => data.set(key, value),
    removeItem:key => data.delete(key),
  });
  storage.set('session', {id:'saved'});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('une panne ne donne aucun droit et préserve la possibilité de restauration', async () => {
  vi.spyOn(auth,'restore').mockRejectedValueOnce('offline').mockRejectedValueOnce('SESSION_EXPIRED');
  await session.restore();
  expect(session.isLoggedIn()).toBe(false);
  expect(storage.get('session').id).toBe('saved');
  await session.restore();
  expect(storage.get('session')).toBeNull();
});

test('déconnexion pendant la restauration et oubli du jeton', async () => {
  vi.spyOn(auth,'restore').mockResolvedValue({ id:'saved', group:'admin' });
  const result = session.restore();
  session.logout();
  await result;
  expect(session.currentUser()).toBeNull();
  vi.stubGlobal('fetch', async () => Response.json({}));
  await connectAdmin('test');
  expect(getAdminToken()).toBe('test');
  session.logout();
  expect(getAdminToken()).toBeNull();
});
