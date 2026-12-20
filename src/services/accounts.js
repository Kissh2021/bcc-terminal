import { invoke } from '@tauri-apps/api/core';
import { readFile, snapshot } from '../adapters/github.js';
export { connectAdmin, clearAdminToken, getAdminToken } from '../adapters/github.js';

const USERS = '_users.json';
const groups = ['public', 'agent', 'directeur', 'admin'];

function validate(users) {
  if (!Array.isArray(users) || users.some(user => !user?.id || typeof user.username !== 'string' ||
      !user.username.trim() || !groups.includes(user.group) || !user.passwordHash) ||
      new Set(users.map(u => u.id)).size !== users.length ||
      new Set(users.map(u => u.username.trim().toLowerCase())).size !== users.length) {
    throw new Error('Comptes incomplets ou en double');
  }
  return users;
}

async function change(token, update) {
  const repo = await snapshot(token);
  const users = validate(JSON.parse((await repo.read(USERS)).text));
  update(users);
  const text = JSON.stringify(validate(users), null, 2);
  if (new TextEncoder().encode(text).length > 1048576) throw new Error('Liste trop volumineuse');
  await repo.publish([[USERS, text]], 'accounts: update users');
}

function locate(users, original) {
  const i = users.findIndex(u => u.id === original.id);
  if (i < 0 || JSON.stringify(users[i]) !== JSON.stringify(original)) {
    throw new Error('Compte modifié. Rechargez la liste.');
  }
  return i;
}

export const accounts = {
  async list(token, signal) {
    return validate(JSON.parse((await readFile(USERS, { token, signal })).text));
  },
  async create({ username, group, password }, token) {
    const passwordHash = await invoke('hash_password', { password });
    const user = { id: 'usr-' + crypto.randomUUID(), username: username.trim(), group, passwordHash };
    await change(token, users => users.push(user));
    return user;
  },
  async update(user, { group, password }, token) {
    const fields = { group };
    if (password) fields.passwordHash = await invoke('hash_password', { password });
    await change(token, users => Object.assign(users[locate(users, user)], fields));
  },
  remove(user, token) {
    return change(token, users => users.splice(locate(users, user), 1));
  },
};
