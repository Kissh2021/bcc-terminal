import { router } from '../core/router.js';
/**
 * Wait for user input in the terminal input field.
 * Uses capture phase to intercept Enter before the terminal's own handler.
 * @param {boolean} mask - If true, switches input to type="password"
 * @returns {Promise<string>} Resolves with trimmed value on Enter
 */
export function promptInput(mask = false) {
  return new Promise(resolve => {
    const inputEl = document.getElementById('terminal-input');
    if (!inputEl) { resolve(''); return; }

    if (mask) inputEl.type = 'password';

    const signal = router.signal();
    const finish = value => {
      inputEl.value = '';
      if (mask) inputEl.type = 'text';
      inputEl.removeEventListener('keydown', onEnter, true);
      signal?.removeEventListener('abort', cancel);
      resolve(value);
    };
    const cancel = () => finish('');
    signal?.addEventListener('abort', cancel, { once: true });
    const onEnter = (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(e.key === 'Enter' ? inputEl.value.trim() : '');
      }
    };
    inputEl.addEventListener('keydown', onEnter, true); // capture phase: fires before terminal's handler
    inputEl.focus();
  });
}
