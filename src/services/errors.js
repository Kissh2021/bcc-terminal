export function reportError(error) {
  const text = error?.message ?? String(error);
  console.warn('[BCC]', text);
  if (typeof document !== 'undefined') {
    document.dispatchEvent(new CustomEvent('bcc:error', { detail: text }));
  }
}

export function mountErrors() {
  const notice = document.createElement('button');
  notice.className = 'start-toast';
  notice.setAttribute('role', 'alert');
  notice.title = 'Fermer';
  notice.onclick = () => notice.remove();
  let timer;
  document.addEventListener('bcc:error', event => {
    notice.textContent = event.detail;
    document.body.appendChild(notice);
    clearTimeout(timer);
    timer = setTimeout(() => notice.remove(), 6000);
  });
}
