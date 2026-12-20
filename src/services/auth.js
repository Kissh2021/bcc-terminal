import { invoke } from '@tauri-apps/api/core';

export const auth = {
  login: (username, password) => invoke('login', { username, password }),
  restore: userId => invoke('restore_session', { userId }),
  expired: error => error === 'SESSION_EXPIRED' || String(error).startsWith('SESSION EXPIRÉE'),
};
