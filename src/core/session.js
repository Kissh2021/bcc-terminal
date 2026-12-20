import { auth } from '../services/auth.js';
import { clearAdminToken } from '../services/accounts.js';
import { reportError } from '../services/errors.js';
import { storage } from '../utils/storage.js';

let currentUser = null;
let generation = 0;

export const session = {
  async login(username, password, signal) {
    const attempt = ++generation;
    try {
      const user = await auth.login(username, password);
      if (attempt !== generation || signal?.aborted) return { success: false, error: 'Connexion annulée' };
      clearAdminToken();
      currentUser = user;
      if (!storage.set('session', { id: user.id })) storage.remove('session');
      const accounts = this.getSavedAccounts().filter(a => a.username !== user.username);
      storage.set('accounts', [...accounts, { username: user.username, group: user.group }]);
      return { success: true, user };
    } catch (error) {
      return { success: false, error: error?.message ?? String(error) };
    }
  },

  logout() {
    generation++;
    currentUser = null;
    clearAdminToken();
    storage.remove('session');
  },

  async restore() {
    const attempt = ++generation;
    currentUser = null;
    clearAdminToken();
    storage.remove('github-admin-token');
    const saved = storage.get('session');
    if (!saved?.id) return null;
    try {
      const user = await auth.restore(saved.id);
      if (attempt !== generation) return null;
      currentUser = user;
      return user;
    } catch (error) {
      if (attempt !== generation) return null;
      if (auth.expired(error)) storage.remove('session');
      else reportError('Session non vérifiée — mode public. Reconnectez-vous dès que le réseau revient.');
      return null;
    }
  },

  currentUser() {
    return currentUser;
  },

  isLoggedIn() {
    return currentUser !== null;
  },

  hasGroup(group) {
    if (!currentUser) return false;
    const hierarchy = ['public', 'agent', 'directeur', 'admin'];
    const userLevel     = hierarchy.indexOf(currentUser.group);
    const requiredLevel = hierarchy.indexOf(group);
    return requiredLevel >= 0 && userLevel >= requiredLevel;
  },

  hasAccessToNode(node) {
    if (!node.allowedGroups && !node.allowedUsers) return true;

    if (node.allowedUsers && currentUser) {
      if (node.allowedUsers.includes(currentUser.id)) return true;
    }

    if (node.allowedGroups) {
      if (!currentUser) return false;
      return node.allowedGroups.some(g => this.hasGroup(g));
    }

    return false;
  },

  getSavedAccounts() {
    const accounts = storage.get('accounts', []);
    return Array.isArray(accounts) ? accounts.filter(a => typeof a?.username === 'string' && typeof a.group === 'string') : [];
  },

  removeSavedAccount(username) {
    const accounts = this.getSavedAccounts().filter(a => a.username !== username);
    storage.set('accounts', accounts);
  },
};
