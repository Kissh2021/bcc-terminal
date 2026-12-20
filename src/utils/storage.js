import { reportError } from '../services/errors.js';

const PREFIX = 'bcc_';

export const storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      reportError('Lecture locale impossible — ' + key);
      return fallback;
    }
  },

  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      reportError('Enregistrement local impossible — ' + key);
      return false;
    }
  },

  remove(key) {
    try {
      localStorage.removeItem(PREFIX + key);
      return true;
    } catch {
      reportError('Suppression locale impossible — ' + key);
      return false;
    }
  },

  has(key) {
    return this.get(key) !== null;
  },
};
