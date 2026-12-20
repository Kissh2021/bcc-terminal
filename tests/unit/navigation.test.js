import { test, expect, vi } from 'vitest';

test('50 allers-retours ne retiennent ni historique ni ancien propriétaire du clavier', async () => {
  vi.useFakeTimers();
  const element = () => ({
    style: {}, classList: { add() {}, remove() {} },
    appendChild() {}, replaceChildren() {},
  });
  vi.stubGlobal('document', { createElement: element, addEventListener() {}, dispatchEvent() {} });
  try {
    const { router } = await import('../../src/core/router.js');
    const { focusManager } = await import('../../src/core/focusManager.js');
    router.init(element());
    const disposed = vi.fn();
    for (const id of ['main-menu', 'notes']) {
      router.register(id, (_, { signal }) => {
        signal.addEventListener('abort', disposed);
        focusManager.claim({ id });
      });
    }
    const finish = async navigation => {
      await vi.advanceTimersByTimeAsync(200);
      expect(await navigation).toBe(true);
    };
    await finish(router.replace('main-menu'));
    for (let i=0; i<50; i++) {
      await finish(router.push('notes'));
      focusManager.claim({ id:'terminal-bar' });
      focusManager.release('terminal-bar');
      expect(focusManager.current().id).toBe('notes');
      await finish(router.pop());
      expect(focusManager.current().id).toBe('main-menu');
    }
    expect(disposed).toHaveBeenCalledTimes(100);
    expect(await router.pop()).toBe(false);
    focusManager.release();
    expect(focusManager.current()).toBeNull();
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
