import { focusManager } from './focusManager.js';
import { reportError } from '../services/errors.js';

const views = new Map();
const history = [];
let content, overlay, active, transitioning;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function notify() {
  document.dispatchEvent(new CustomEvent('bcc:route-changed', { detail: { view: active.name } }));
}

async function navigate(name, props, mode) {
  if (!views.has(name) || transitioning || active?.name === name) return false;
  transitioning = true;
  const previous = active;
  const controller = new AbortController();
  const { signal } = controller;
  const host = document.createElement('div');
  host.style.display = 'contents';
  overlay.classList.add('active');
  try {
    await delay(180);
    previous?.controller.abort();
    focusManager.reset();
    content.replaceChildren(overlay, host);
    active = { name, controller };
    // A slow view may be left while it loads. It owns only its detached host.
    const mounted = Promise.resolve(views.get(name)(host, { ...props, signal }));
    if (!focusManager.current()) {
      focusManager.claim({
        id: 'loading',
        handleKeydown(e) {
          if (e.key === 'Escape') router.pop();
        },
      });
    }
    transitioning = false;
    overlay.classList.remove('active');
    await mounted;
    if (signal.aborted) return false;
    if (mode === 'push' && previous?.ready) history.push(previous.name);
    if (mode === 'pop') history.pop();
    if (mode === 'replace') history.length = 0;
    active.ready = true;
    notify();
    return true;
  } catch (error) {
    if (signal.aborted) return false;
    controller.abort();
    focusManager.reset();
    active = { name: 'error', controller };
    const button = document.createElement('button');
    button.className = 'menu-item';
    button.textContent = 'Échec du chargement — Retour à l’accueil (Échap)';
    button.onclick = () => router.replace('main-menu');
    host.replaceChildren(button);
    focusManager.claim({ id: 'error', handleKeydown(e) {
      if (e.key === 'Escape') button.click();
    } });
    reportError(error);
    notify();
    return false;
  } finally {
    if (active?.controller === controller) {
      transitioning = false;
      overlay.classList.remove('active');
    }
  }
}

export const router = {
  init(element) {
    content = element;
    overlay = document.createElement('div');
    overlay.className = 'view-transition';
    content.appendChild(overlay);
  },
  register(name, mount) { views.set(name, mount); },
  current() { return active?.name ?? null; },
  signal() { return active?.controller.signal; },
  replace(name, props) { return navigate(name, props, 'replace'); },
  push(name, props) { return navigate(name, props, 'push'); },
  pop() {
    if (active && !active.ready) return this.replace('main-menu');
    return navigate(history.at(-1) ?? 'main-menu', {}, 'pop');
  },
};
